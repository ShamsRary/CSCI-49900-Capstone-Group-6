import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";

const STORAGE_KEY = "puzzles";
const ROUND_STATE_KEY = "puzzleRoundState";

function getLoggedInUser() {
    try {
        const raw = localStorage.getItem("user") ?? localStorage.getItem("currentUser");
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const id = Number(parsed?.id ?? parsed?.user_id);
        if (!Number.isInteger(id) || id <= 0) return null;
        return { ...parsed, id };
    } catch {
        return null;
    }
}

function readGuestPuzzles() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

function readRoundState() {
    try {
        const saved = JSON.parse(localStorage.getItem(ROUND_STATE_KEY) ?? "{}");
        return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    } catch {
        return {};
    }
}

function getProgressStorageKey(userId, puzzleId) {
    return `puzzle-progress:${userId ?? "guest"}:${puzzleId}`;
}

function findLocalPuzzleForDatabaseId(databaseId) {
    return readGuestPuzzles().find((puzzle) => String(puzzle.dbPuzzleId) === String(databaseId));
}

function Library() {
    const [currentUser, setCurrentUser] = useState(getLoggedInUser);
    // Toggle between the user's own collection ("mine") and public puzzles ("public")
    const [viewMode, setViewMode] = useState("mine");
    const [puzzles, setPuzzles] = useState(() => (getLoggedInUser() ? [] : readGuestPuzzles()));
    const [loading, setLoading] = useState(() => Boolean(getLoggedInUser()));
    const [puzzleToDelete, setPuzzleToDelete] = useState(null);
    const [puzzleToReplay, setPuzzleToReplay] = useState(null);
<<<<<<< HEAD
    const [puzzleToShowResults, setPuzzleToShowResults] = useState(null);
    const [roundState, setRoundState] = useState(readRoundState);
=======

    // State for sharing a puzzle to a single user or a group
    const [puzzleToShare, setPuzzleToShare] = useState(null);
    const [shareTargetType, setShareTargetType] = useState("user"); // "user" | "group"
    const [recipientQuery, setRecipientQuery] = useState("");
    const [userGroups, setUserGroups] = useState([]);
    const [selectedGroupId, setSelectedGroupId] = useState("");
    const [shareError, setShareError] = useState("");
    const [shareMessage, setShareMessage] = useState("");
    const [sharing, setSharing] = useState(false);

>>>>>>> 246d70b (Implement auth, groups, puzzle library sharing, and API cleanup)
    const navigate = useNavigate();

    // Keep currentUser in sync if auth changes in another tab or window regains focus
    useEffect(() => {
        const syncUser = () => setCurrentUser(getLoggedInUser());
        window.addEventListener("storage", syncUser);
        window.addEventListener("focus", syncUser);
        return () => {
            window.removeEventListener("storage", syncUser);
            window.removeEventListener("focus", syncUser);
        };
    }, []);

    useEffect(() => {
        // Public collection tab: show public puzzles from API and public guest puzzles
        if (viewMode === "public") {
            let active = true;
            setLoading(true);
            api.listPuzzles()
                .then((data) => {
                    if (!active) return;
                    const list = Array.isArray(data) ? data : (data?.puzzles ?? []);
                    const publicDbPuzzles = list.filter(
                        (p) => (p.visibility ?? "public").toLowerCase() === "public"
                    );
                    const publicGuestPuzzles = readGuestPuzzles().filter(
                        (p) => (p.visibility ?? "public").toLowerCase() === "public"
                    );
                    setPuzzles([...publicDbPuzzles, ...publicGuestPuzzles]);
                })
                .catch((err) => {
                    console.error("Failed to load public puzzles:", err);
                    if (active) setPuzzles([]);
                })
                .finally(() => {
                    if (active) setLoading(false);
                });

            return () => {
                active = false;
            };
        }

        // Personal / guest collection tab
        if (!currentUser) {
            setPuzzles(readGuestPuzzles());
            setLoading(false);
            return;
        }

        let active = true;
        setLoading(true);
        api.listPuzzles(currentUser.id)
            .then((data) => {
                if (!active) return;
                const list = Array.isArray(data) ? data : (data?.puzzles ?? []);
                setPuzzles(list);
            })
            .catch((err) => {
                console.error("Failed to load user puzzles:", err);
                if (active) setPuzzles([]);
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [currentUser, viewMode]);

    function deletePuzzle(id) {
        const updatedPuzzles = puzzles.filter((puzzle) => (puzzle.id ?? puzzle.puzzle_id) !== id);
        setPuzzles(updatedPuzzles);
        if (!currentUser && viewMode === "mine") {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedPuzzles));
        }
        setPuzzleToDelete(null);
    }

    function replayPuzzle() {
        if (!puzzleToReplay) return;
        const puzzle = puzzleToReplay;
        const puzzleId = puzzle.id ?? puzzle.puzzle_id;
        const localPuzzle = findLocalPuzzleForDatabaseId(puzzle.puzzle_id ?? puzzleId);
        const progressPuzzleId = localPuzzle?.id ?? puzzleId;
        const updatedPuzzles = puzzles.map((savedPuzzle) =>
            (savedPuzzle.id ?? savedPuzzle.puzzle_id) === puzzleId
                ? { ...savedPuzzle, completed: false, ended: false, lastResult: null, answeredQuestions: [] }
                : savedPuzzle
        );
<<<<<<< HEAD
        const updatedRoundState = { ...roundState, [String(puzzleId)]: { ended: false, lastResult: null } };
        localStorage.setItem(ROUND_STATE_KEY, JSON.stringify(updatedRoundState));
        localStorage.setItem(getProgressStorageKey(currentUser?.id, progressPuzzleId), JSON.stringify([]));
        setRoundState(updatedRoundState);
        if (!currentUser) {
=======
        if (!currentUser && viewMode === "mine") {
>>>>>>> 246d70b (Implement auth, groups, puzzle library sharing, and API cleanup)
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedPuzzles));
        }
        setPuzzles(updatedPuzzles);
        setPuzzleToReplay(null);
        navigate("/puzzle", {
            state: {
                puzzleId: progressPuzzleId,
                dbPuzzleId: puzzle.puzzle_id ?? null,
                title: puzzle.title,
                questions: puzzle.questions ?? [],
            },
        });
    }

<<<<<<< HEAD
    function getSavedRoundState(puzzle) {
        const puzzleId = String(puzzle.id ?? puzzle.puzzle_id);
        const directState = roundState[puzzleId];
        if (directState) return directState;

        // Puzzles started from Create use a local ID before the API assigns its database ID.
        const localPuzzle = findLocalPuzzleForDatabaseId(puzzleId);
        return localPuzzle ? roundState[String(localPuzzle.id)] ?? {} : {};
    }

    function formatTime(ms) {
        if (!Number.isFinite(ms)) return "—";
        const seconds = Math.round(ms / 1000);
        return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    }

=======
    async function openShareModal(puzzle) {
        setPuzzleToShare(puzzle);
        setShareTargetType("user");
        setRecipientQuery("");
        setShareError("");
        setShareMessage("");
        setSelectedGroupId("");

        if (currentUser) {
            try {
                const data = await api.listGroups(currentUser.id);
                const groups = Array.isArray(data?.groups) ? data.groups : [];
                setUserGroups(groups);
                if (groups.length > 0) {
                    setSelectedGroupId(String(groups[0].group_id ?? groups[0].id));
                }
            } catch (err) {
                console.error("Failed to load groups for sharing:", err);
            }
        }
    }

    function closeShareModal() {
        setPuzzleToShare(null);
        setShareError("");
        setShareMessage("");
        setRecipientQuery("");
    }

    async function handleShareSubmit(e) {
        e.preventDefault();
        if (!puzzleToShare?.puzzle_id) return;
        setShareError("");
        setShareMessage("");

        if (shareTargetType === "group") {
            if (!selectedGroupId) {
                setShareError("Select a group to share with.");
                return;
            }
            setSharing(true);
            try {
                await api.sharePuzzle(puzzleToShare.puzzle_id, {
                    group_id: Number(selectedGroupId),
                });
                setShareMessage("Shared with group members and added to their collections!");
            } catch (err) {
                setShareError(err.message || "Could not share puzzle with group.");
            } finally {
                setSharing(false);
            }
            return;
        }

        const trimmed = recipientQuery.trim();
        if (!trimmed) {
            setShareError("Enter a recipient user ID, email, or username.");
            return;
        }

        const isNumericId = /^\d+$/.test(trimmed);
        const isEmail = trimmed.includes("@");

        setSharing(true);
        try {
            await api.sharePuzzle(puzzleToShare.puzzle_id, {
                recipient_user_id: isNumericId ? Number(trimmed) : null,
                recipient_email: isEmail ? trimmed : null,
                recipient_username: !isNumericId && !isEmail ? trimmed : null,
            });
            setShareMessage("Shared with user and added to their collection!");
            setRecipientQuery("");
        } catch (err) {
            setShareError(err.message || "Could not share puzzle with user.");
        } finally {
            setSharing(false);
        }
    }

    const isPublicTab = viewMode === "public";

>>>>>>> 246d70b (Implement auth, groups, puzzle library sharing, and API cleanup)
    return (
        <section className="library-page">
            <div className="library-heading">
                <div>
                    <p className="library-eyebrow">{isPublicTab ? "COMMUNITY COLLECTIONS" : "YOUR COLLECTION"}</p>
                    <h1>{isPublicTab ? "Public Puzzles" : "My Puzzles"}</h1>
                    <p className="library-description">
                        {isPublicTab
                            ? "Browse puzzles marked public across the app."
                            : "Your created puzzles, ready whenever you are."}
                    </p>
                </div>

                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                    <button
                        type="button"
                        className="btn-hint"
                        onClick={() => setViewMode(isPublicTab ? "mine" : "public")}
                    >
                        {isPublicTab ? "Back to My Puzzles" : "Public Puzzles"}
                    </button>
                    <Link to="/create" className="btn">+ Create a Puzzle</Link>
                </div>
            </div>

            {isPublicTab ? (
                <div className="guest-library-note" role="note">
                    <p>
                        <strong>Public collection</strong>
                        <br />
                        Showing puzzles with public visibility. Private puzzles stay hidden from this view.
                    </p>
                </div>
            ) : currentUser ? (
                <div className="guest-library-note" role="note">
                    <p>
                        <strong>Signed in as {currentUser.username || currentUser.email}</strong>
                        <br />
                        Showing puzzles linked to your account.
                    </p>
                </div>
            ) : (
                <div className="guest-library-note" role="note">
                    <span className="guest-library-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" focusable="false">
                            <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
                            <path d="M3.5 9h17M7 6.8h.01M10 6.8h.01" />
                        </svg>
                    </span>
                    <p>
                        <strong>Guest mode</strong>
                        <br />
                        Your puzzles are saved in this browser as public puzzles, so you can come back to them on this device.
                    </p>
                </div>
            )}

            <p className="library-count">
                Total: {puzzles.length} {puzzles.length === 1 ? "puzzle" : "puzzles"}
            </p>

            {loading ? (
                <p>Loading puzzles...</p>
            ) : puzzles.length === 0 ? (
                <div className="card library-empty">
                    <div className="library-empty-icon" aria-hidden="true">✦</div>
                    <h2>{isPublicTab ? "No public puzzles yet" : "Your library is waiting"}</h2>
                    <p>
                        {isPublicTab
                            ? "Create a puzzle and set it to Public so others can browse it here."
                            : "Once you create a puzzle, it will show up here so you can play it again anytime."}
                    </p>
                    <Link to="/create" className="btn">Create your first puzzle</Link>
                </div>
            ) : (
                <div className="library-grid">
                    {puzzles.map((puzzle) => {
                        const puzzleId = puzzle.id ?? puzzle.puzzle_id;
                        const questionCount = Array.isArray(puzzle.questions) ? puzzle.questions.length : 0;
<<<<<<< HEAD
                        const localPuzzle = findLocalPuzzleForDatabaseId(puzzle.puzzle_id ?? puzzleId);
                        const progressPuzzleId = localPuzzle?.id ?? puzzleId;
                        const savedRound = getSavedRoundState(puzzle);
                        const canReplay = puzzle.completed === true || puzzle.ended === true || savedRound.ended === true;
                        const result = savedRound.lastResult ?? puzzle.lastResult;
=======
                        const puzzleVisibility = (puzzle.visibility ?? "public").toLowerCase();
>>>>>>> 246d70b (Implement auth, groups, puzzle library sharing, and API cleanup)
                        return (
                            <div className="card library-card" key={puzzleId}>
                                <div className="library-card-topline">
                                    <div
                                        className={
                                            "library-card-icon" +
                                            (canReplay
                                                ? " library-card-icon-complete"
                                                : " library-card-icon-incomplete")
                                        }
                                        role="img"
                                        aria-label={canReplay ? "Puzzle ended" : "Puzzle incomplete"}
                                    >
                                        ✦
                                    </div>

                                    {canReplay && (
                                        <button
                                            className="btn-replay"
                                            type="button"
                                            onClick={() => setPuzzleToReplay(puzzle)}
                                        >
                                            Replay
                                        </button>
                                    )}
                                </div>

                                <h2>{puzzle.title}</h2>
                                <p>
                                    {questionCount} questions · {puzzleVisibility === "private" ? "Private" : "Public"}
                                </p>

                                <p className="library-date">
                                    Created{" "}
                                    {puzzle.createdAt
                                        ? new Date(puzzle.createdAt).toLocaleDateString(undefined, {
                                              month: "short",
                                              day: "numeric",
                                              year: "numeric",
                                          })
                                        : "recently"}
                                </p>

                                <div className="library-card-actions">
                                    {canReplay ? (
                                        <button
                                            className="btn library-play-button"
                                            type="button"
                                            onClick={() => setPuzzleToShowResults({ ...puzzle, lastResult: result })}
                                        >
                                            Results
                                        </button>
                                    ) : (
                                        <button
                                            className="btn library-play-button"
                                            type="button"
                                            onClick={() =>
                                                navigate("/puzzle", {
                                                    state: {
                                                        puzzleId: progressPuzzleId,
                                                        dbPuzzleId: puzzle.puzzle_id ?? puzzleId,
                                                        title: puzzle.title,
                                                        questions: puzzle.questions ?? [],
                                                    },
                                                })
                                            }
                                        >
                                            Play Puzzle
                                        </button>
                                    )}

                                    {currentUser && puzzle.puzzle_id != null && (
                                        <button
                                            type="button"
                                            className="btn-hint"
                                            onClick={() => openShareModal(puzzle)}
                                        >
                                            Share
                                        </button>
                                    )}

                                    {!isPublicTab && (
                                        <button
                                            className="btn-remove"
                                            onClick={() => setPuzzleToDelete(puzzle)}
                                        >
                                            Delete
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {puzzleToShare && (
                <div
                    className="confirm-overlay"
                    onClick={(event) => {
                        if (event.target === event.currentTarget) closeShareModal();
                    }}
                >
                    <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title">
                        <h2 id="share-title">Share: {puzzleToShare.title}</h2>
                        <p>Add this puzzle directly into a user&apos;s or group&apos;s collection.</p>

                        <form onSubmit={handleShareSubmit}>
                            <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                                <button
                                    type="button"
                                    className={shareTargetType === "user" ? "btn" : "btn-hint"}
                                    onClick={() => {
                                        setShareTargetType("user");
                                        setShareError("");
                                        setShareMessage("");
                                    }}
                                >
                                    1 Person
                                </button>
                                <button
                                    type="button"
                                    className={shareTargetType === "group" ? "btn" : "btn-hint"}
                                    onClick={() => {
                                        setShareTargetType("group");
                                        setShareError("");
                                        setShareMessage("");
                                    }}
                                >
                                    Group
                                </button>
                            </div>

                            {shareTargetType === "user" ? (
                                <input
                                    type="text"
                                    placeholder="Recipient user ID, email, or username"
                                    value={recipientQuery}
                                    onChange={(e) => setRecipientQuery(e.target.value)}
                                />
                            ) : userGroups.length === 0 ? (
                                <p className="library-date">
                                    You are not in any groups yet. Go to <Link to="/groups">Groups</Link> to create one.
                                </p>
                            ) : (
                                <select
                                    value={selectedGroupId}
                                    onChange={(e) => setSelectedGroupId(e.target.value)}
                                >
                                    {userGroups.map((g) => {
                                        const gid = g.group_id ?? g.id;
                                        return (
                                            <option key={gid} value={gid}>
                                                {g.name} (ID: {gid})
                                            </option>
                                        );
                                    })}
                                </select>
                            )}

                            {shareError && <p role="alert" className="feedback-wrong">{shareError}</p>}
                            {shareMessage && <p className="feedback-correct">{shareMessage}</p>}

                            <div className="confirm-actions">
                                <button type="button" className="btn-hint" onClick={closeShareModal}>
                                    Close
                                </button>
                                {(shareTargetType === "user" || userGroups.length > 0) && (
                                    <button type="submit" className="btn" disabled={sharing}>
                                        {sharing ? "Sharing..." : "Share Puzzle"}
                                    </button>
                                )}
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {puzzleToDelete && (
                <div
                    className="confirm-overlay"
                    onClick={(event) => {
                        if (event.target === event.currentTarget) setPuzzleToDelete(null);
                    }}
                >
                    <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title">
                        <h2 id="delete-title">Delete puzzle: {puzzleToDelete.title}</h2>
                        <p>Are you sure you want to delete this puzzle?</p>
                        <div className="confirm-actions">
                            <button className="btn-hint" onClick={() => setPuzzleToDelete(null)}>Cancel</button>
                            <button
                                className="btn-remove"
                                onClick={() => deletePuzzle(puzzleToDelete.id ?? puzzleToDelete.puzzle_id)}
                            >
                                Delete
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {puzzleToReplay && (
                <div
                    className="confirm-overlay"
                    onClick={(event) => {
                        if (event.target === event.currentTarget) setPuzzleToReplay(null);
                    }}
                >
                    <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="replay-title">
                        <h2 id="replay-title">Replay {puzzleToReplay.title}?</h2>
                        <p>This will reset your answers and start the puzzle over.</p>
                        <div className="confirm-actions">
                            <button className="btn-hint" onClick={() => setPuzzleToReplay(null)}>Cancel</button>
                            <button className="btn-replay" onClick={replayPuzzle}>Replay</button>
                        </div>
                    </div>
                </div>
            )}

            {puzzleToShowResults && createPortal(
                <div className="confirm-overlay" onClick={(event) => {
                    if (event.target === event.currentTarget) setPuzzleToShowResults(null);
                }}>
                    <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="library-results-title">
                        <h2 id="library-results-title">{puzzleToShowResults.title} Results</h2>
                        {puzzleToShowResults.lastResult ? (
                            <>
                                {puzzleToShowResults.lastResult.completed && <p>Puzzle complete!</p>}
                                <dl className="library-results-list">
                                    <dt>Solve Time</dt><dd>{formatTime(puzzleToShowResults.lastResult.time_ms)}</dd>
                                    <dt>Accuracy</dt><dd>{puzzleToShowResults.lastResult.clean_answers} of {puzzleToShowResults.lastResult.total_questions} ({puzzleToShowResults.lastResult.accuracy_percent}%)</dd>
                                    <dt>Wrong Answers</dt><dd>{puzzleToShowResults.lastResult.wrong_guesses}</dd>
                                    <dt>Hints</dt><dd>{puzzleToShowResults.lastResult.letter_hints}</dd>
                                    <dt>Reveals</dt><dd>{puzzleToShowResults.lastResult.answers_shown}</dd>
                                </dl>
                            </>
                        ) : <p>No saved results are available for this round.</p>}
                        <div className="confirm-actions">
                            <button className="btn-hint" type="button" onClick={() => setPuzzleToShowResults(null)}>Close</button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </section>
    );
}

export default Library;
