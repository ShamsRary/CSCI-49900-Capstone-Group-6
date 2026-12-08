import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from database.gameplay_db import _connect


def _hash_password(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return f"{salt}${derived.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, expected_hex = stored_hash.split("$", 1)
    except ValueError:
        return False
    actual = _hash_password(password, salt=salt).split("$", 1)[1]
    return secrets.compare_digest(actual, expected_hex)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def register_user(username: str, email: str, password: str, db_config=None) -> dict:
    password_hash = _hash_password(password)
    conn = _connect(db_config)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO Users (username, email, password_hash)
                VALUES (%s, %s, %s);
                """,
                (username.strip(), email.strip().lower(), password_hash),
            )
            user_id = cursor.lastrowid
        conn.commit()
        return {
            "user_id": user_id,
            "username": username.strip(),
            "email": email.strip().lower(),
            "xp": 0,
            "skill_level": 1,
        }
    finally:
        conn.close()


def create_session(email: str, password: str, ttl_hours: int = 72, db_config=None) -> dict | None:
    conn = _connect(db_config)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id, username, email, password_hash, xp, skill_level
                FROM Users
                WHERE email = %s;
                """,
                (email.strip().lower(),),
            )
            user = cursor.fetchone()
            if not user or not _verify_password(password, user["password_hash"]):
                return None

            raw_token = secrets.token_urlsafe(32)
            token_hash = _hash_token(raw_token)
            expires_at = (datetime.now(timezone.utc) + timedelta(hours=ttl_hours)).replace(tzinfo=None)

            cursor.execute(
                """
                INSERT INTO Auth_Sessions (token_hash, user_id, expires_at)
                VALUES (%s, %s, %s);
                """,
                (token_hash, user["user_id"], expires_at),
            )
        conn.commit()
        return {
            "token": raw_token,
            "expires_at": expires_at.isoformat(),
            "user": {
                "user_id": user["user_id"],
                "username": user["username"],
                "email": user["email"],
                "xp": user["xp"],
                "skill_level": user["skill_level"],
            },
        }
    finally:
        conn.close()


def get_user_by_token(raw_token: str, db_config=None) -> dict | None:
    token_hash = _hash_token(raw_token)
    conn = _connect(db_config)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT u.user_id, u.username, u.email, u.xp, u.skill_level, s.expires_at
                FROM Auth_Sessions s
                JOIN Users u ON s.user_id = u.user_id
                WHERE s.token_hash = %s AND s.expires_at > UTC_TIMESTAMP();
                """,
                (token_hash,),
            )
            return cursor.fetchone()
    finally:
        conn.close()


def create_group(name: str, owner_id: int, db_config=None) -> dict:
    conn = _connect(db_config)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO `Groups` (name, owner_id)
                VALUES (%s, %s);
                """,
                (name.strip(), int(owner_id)),
            )
            group_id = cursor.lastrowid
            cursor.execute(
                """
                INSERT INTO Group_Members (group_id, user_id, role)
                VALUES (%s, %s, 'admin');
                """,
                (group_id, int(owner_id)),
            )
        conn.commit()
        return {"group_id": group_id, "name": name.strip(), "owner_id": int(owner_id)}
    finally:
        conn.close()


def add_group_member(group_id: int, user_id: int, role: str = "member", db_config=None):
    conn = _connect(db_config)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO Group_Members (group_id, user_id, role)
                VALUES (%s, %s, %s)
                ON DUPLICATE KEY UPDATE role = VALUES(role);
                """,
                (int(group_id), int(user_id), role),
            )
        conn.commit()
    finally:
        conn.close()


def create_share_link(puzzle_id: int, db_config=None) -> dict:
    token = secrets.token_urlsafe(12)
    conn = _connect(db_config)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO Share_Links (puzzle_id, token)
                VALUES (%s, %s);
                """,
                (int(puzzle_id), token),
            )
            link_id = cursor.lastrowid
        conn.commit()
        return {"link_id": link_id, "puzzle_id": int(puzzle_id), "token": token}
    finally:
        conn.close()


def resolve_share_link(token: str, db_config=None) -> dict | None:
    conn = _connect(db_config)
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT sl.link_id, sl.token, p.puzzle_id, p.creator_id, p.group_id, p.title, p.visibility
                FROM Share_Links sl
                JOIN Puzzles p ON sl.puzzle_id = p.puzzle_id
                WHERE sl.token = %s;
                """,
                (token,),
            )
            return cursor.fetchone()
    finally:
        conn.close()