import json
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.auth_db import (
    add_group_member,
    create_group,
    create_session,
    create_share_link,
    get_user_by_token,
    register_user,
    resolve_share_link,
)
from database.gameplay_db import (
    _connect,
    complete_session,
    load_puzzle_questions,
    record_guess,
    save_layout,
    schedule_review,
    start_session,
)
from game.parser import parse_and_save_questions

fastAPICode = FastAPI(title="Crossy Word API")

fastAPICode.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RegisterRequest(BaseModel):
    username: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class CreateGroupRequest(BaseModel):
    name: str
    owner_id: int


class AddGroupMemberRequest(BaseModel):
    user_id: int | None = None
    email: str | None = None
    username: str | None = None
    role: str = "member"


class SharePuzzleRequest(BaseModel):
    group_id: int | None = None
    recipient_user_id: int | None = None
    recipient_email: str | None = None
    recipient_username: str | None = None


class CreateShareLinkRequest(BaseModel):
    puzzle_id: int


class StartSessionRequest(BaseModel):
    puzzle_id: int
    host_id: int
    player_ids: list[int] | None = None


class SaveLayoutRequest(BaseModel):
    seed: str
    question_ids: list[int]
    cells: dict[int, list[list[float]]]
    default_weight: float = 1.0


class RecordGuessRequest(BaseModel):
    user_id: int
    question_id: int
    is_correct: bool
    time_ms: int
    score_delta: int = 0


class ScheduleReviewRequest(BaseModel):
    user_id: int
    question_id: int
    delay_hours: int = 24


class CompleteSessionRequest(BaseModel):
    xp_awarded: int = 0
    user_id: int | None = None


class CreatePuzzleRequest(BaseModel):
    creator_id: int
    title: str
    visibility: str = "public"
    group_id: int | None = None
    questions: list[dict]


def get_current_user(authorization: str | None = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")
    raw_token = authorization.removeprefix("Bearer ").strip()
    user = get_user_by_token(raw_token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session token")
    return user


def _resolve_user_id(cursor, *, user_id=None, email=None, username=None) -> int:
    if user_id is not None:
        cursor.execute("SELECT user_id FROM Users WHERE user_id = %s;", (user_id,))
        row = cursor.fetchone()
        if row:
            return row["user_id"]
    if email and email.strip():
        cursor.execute("SELECT user_id FROM Users WHERE LOWER(email) = LOWER(%s);", (email.strip(),))
        row = cursor.fetchone()
        if row:
            return row["user_id"]
    if username and username.strip():
        cursor.execute("SELECT user_id FROM Users WHERE LOWER(username) = LOWER(%s);", (username.strip(),))
        row = cursor.fetchone()
        if row:
            return row["user_id"]
    raise HTTPException(status_code=404, detail="Target user not found")


@fastAPICode.get("/health")
def health():
    conn = _connect()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT 1 AS ok;")
            row = cursor.fetchone()
        return {"status": "ok", "db": row["ok"] == 1}
    finally:
        conn.close()


@fastAPICode.post("/auth/register")
def api_register(req: RegisterRequest):
    try:
        return register_user(req.username, req.email, req.password)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@fastAPICode.post("/auth/login")
def api_login(req: LoginRequest):
    session = create_session(req.email, req.password)
    if not session:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return session


@fastAPICode.get("/auth/me")
def api_me(current_user: dict = Depends(get_current_user)):
    return current_user


@fastAPICode.get("/groups")
def api_list_groups(user_id: int):
    conn = _connect()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT DISTINCT g.group_id, g.name, g.owner_id
                FROM `Groups` g
                LEFT JOIN Group_Members gm ON g.group_id = gm.group_id
                WHERE g.owner_id = %s OR gm.user_id = %s
                ORDER BY g.group_id DESC;
                """,
                (user_id, user_id),
            )
            groups = cursor.fetchall()

            result = []
            for g in groups:
                cursor.execute(
                    """
                    SELECT gm.user_id, gm.role, u.username, u.email
                    FROM Group_Members gm
                    JOIN Users u ON gm.user_id = u.user_id
                    WHERE gm.group_id = %s
                    ORDER BY gm.user_id ASC;
                    """,
                    (g["group_id"],),
                )
                members = cursor.fetchall()
                result.append({
                    "group_id": g["group_id"],
                    "name": g["name"],
                    "owner_id": g["owner_id"],
                    "members": members,
                })
        return {"groups": result}
    finally:
        conn.close()


@fastAPICode.post("/groups")
def api_create_group(req: CreateGroupRequest):
    try:
        return create_group(req.name, req.owner_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@fastAPICode.post("/groups/{group_id}/members")
def api_add_group_member(group_id: int, req: AddGroupMemberRequest):
    conn = _connect()
    try:
        with conn.cursor() as cursor:
            target_user_id = _resolve_user_id(
                cursor,
                user_id=req.user_id,
                email=req.email,
                username=req.username,
            )
        conn.commit()
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()

    try:
        add_group_member(group_id, target_user_id, req.role)
        return {"group_id": group_id, "user_id": target_user_id, "role": req.role}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@fastAPICode.post("/share-links")
def api_create_share_link(req: CreateShareLinkRequest):
    try:
        return create_share_link(req.puzzle_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@fastAPICode.get("/share-links/{token}")
def api_get_share_link(token: str):
    link_info = resolve_share_link(token)
    if not link_info:
        raise HTTPException(status_code=404, detail="Share link not found")
    return link_info


@fastAPICode.get("/puzzles/{puzzle_id}/questions")
def get_questions(puzzle_id: int):
    return {"puzzle_id": puzzle_id, "questions": load_puzzle_questions(puzzle_id)}


@fastAPICode.post("/puzzles")
def create_puzzle(req: CreatePuzzleRequest):
    conn = _connect()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO Puzzles (creator_id, group_id, title, visibility)
                VALUES (%s, %s, %s, %s);
                """,
                (req.creator_id, req.group_id, req.title.strip(), req.visibility),
            )
            puzzle_id = cursor.lastrowid
            cursor.execute(
                """
                INSERT IGNORE INTO User_Library (user_id, puzzle_id)
                VALUES (%s, %s);
                """,
                (req.creator_id, puzzle_id),
            )
            if req.group_id is not None:
                cursor.execute(
                    "SELECT user_id FROM Group_Members WHERE group_id = %s;",
                    (req.group_id,),
                )
                for member in cursor.fetchall():
                    cursor.execute(
                        """
                        INSERT IGNORE INTO User_Library (user_id, puzzle_id)
                        VALUES (%s, %s);
                        """,
                        (member["user_id"], puzzle_id),
                    )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()

    try:
        raw_questions = (
            json.dumps(req.questions)
            if isinstance(req.questions, (list, dict))
            else req.questions
        )
        saved = parse_and_save_questions(
            raw_questions,
            creator_id=req.creator_id,
            puzzle_id=puzzle_id,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {"puzzle_id": puzzle_id, "saved_questions": saved}


@fastAPICode.post("/puzzles/{puzzle_id}/share")
def api_share_puzzle(puzzle_id: int, req: SharePuzzleRequest):
    conn = _connect()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT puzzle_id FROM Puzzles WHERE puzzle_id = %s;", (puzzle_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Puzzle not found")

            added_user_ids = []

            if req.group_id is not None:
                cursor.execute(
                    "SELECT user_id FROM Group_Members WHERE group_id = %s;",
                    (req.group_id,),
                )
                member_rows = cursor.fetchall()
                for m in member_rows:
                    cursor.execute(
                        """
                        INSERT IGNORE INTO User_Library (user_id, puzzle_id)
                        VALUES (%s, %s);
                        """,
                        (m["user_id"], puzzle_id),
                    )
                    added_user_ids.append(m["user_id"])
            else:
                recipient_id = _resolve_user_id(
                    cursor,
                    user_id=req.recipient_user_id,
                    email=req.recipient_email,
                    username=req.recipient_username,
                )
                cursor.execute(
                    """
                    INSERT IGNORE INTO User_Library (user_id, puzzle_id)
                    VALUES (%s, %s);
                    """,
                    (recipient_id, puzzle_id),
                )
                added_user_ids.append(recipient_id)

        conn.commit()
        return {
            "puzzle_id": puzzle_id,
            "shared_with_user_ids": added_user_ids,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()


@fastAPICode.post("/sessions/start")
def api_start_session(req: StartSessionRequest):
    session_id = start_session(
        puzzle_id=req.puzzle_id,
        host_id=req.host_id,
        player_ids=req.player_ids,
    )
    return {"session_id": session_id}


@fastAPICode.post("/sessions/{session_id}/layout")
def api_save_layout(session_id: int, req: SaveLayoutRequest):
    typed_cells = {
        int(k): [tuple(pt) for pt in v]
        for k, v in req.cells.items()
    }
    layout_id = save_layout(
        session_id=session_id,
        seed=req.seed,
        question_ids=req.question_ids,
        cells=typed_cells,
        default_weight=req.default_weight,
    )
    return {"layout_id": layout_id}


@fastAPICode.post("/sessions/{session_id}/guess")
def api_record_guess(session_id: int, req: RecordGuessRequest):
    record_guess(
        session_id=session_id,
        user_id=req.user_id,
        question_id=req.question_id,
        is_correct=req.is_correct,
        time_ms=req.time_ms,
        score_delta=req.score_delta,
    )
    return {"recorded": True}


@fastAPICode.post("/sessions/{session_id}/review")
def api_schedule_review(session_id: int, req: ScheduleReviewRequest):
    schedule_review(
        user_id=req.user_id,
        question_id=req.question_id,
        delay_hours=req.delay_hours,
    )
    return {"session_id": session_id, "scheduled": True}


@fastAPICode.post("/sessions/{session_id}/complete")
def api_complete_session(session_id: int, req: CompleteSessionRequest):
    complete_session(
        session_id=session_id,
        xp_awarded=req.xp_awarded,
        user_id=req.user_id,
    )
    return {"session_id": session_id, "status": "completed"}


@fastAPICode.get("/puzzles")
def list_puzzles(user_id: int | None = None):
    conn = _connect()
    try:
        with conn.cursor() as cursor:
            if user_id is not None:
                cursor.execute(
                    """
                    SELECT DISTINCT p.puzzle_id, p.creator_id, p.group_id, p.title, p.visibility
                    FROM Puzzles p
                    LEFT JOIN User_Library ul ON p.puzzle_id = ul.puzzle_id
                    WHERE p.creator_id = %s OR ul.user_id = %s
                    ORDER BY p.puzzle_id DESC;
                    """,
                    (user_id, user_id),
                )
            else:
                cursor.execute(
                    """
                    SELECT puzzle_id, creator_id, group_id, title, visibility
                    FROM Puzzles
                    ORDER BY puzzle_id DESC;
                    """
                )
            rows = cursor.fetchall()

        puzzles = []
        for row in rows:
            pid = row["puzzle_id"]
            puzzles.append({
                "id": pid,
                "puzzle_id": pid,
                "creator_id": row["creator_id"],
                "group_id": row["group_id"],
                "title": row["title"],
                "visibility": row["visibility"],
                "questions": load_puzzle_questions(pid),
            })
        return {"puzzles": puzzles}
    finally:
        conn.close()