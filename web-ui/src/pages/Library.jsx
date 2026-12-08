import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";

const STORAGE_KEY = "puzzles";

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

function Library() {
    const [currentUser] = useState(getLoggedInUser);
    const [puzzles, setPuzzles] = useState(() => (getLoggedInUser() ? [] : readGuestPuzzles()));
    const [loading, setLoading] = useState(() => Boolean(getLoggedInUser()));
    const [puzzleToDelete, setPuzzleToDelete] = useState(null);
    const [puzzleToReplay, setPuzzleToReplay] = useState(null);
    const navigate = useNavigate();

    useEffect(() => {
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
    }, [currentUser]);

    function deletePuzzle(id) {
        const updatedPuzzles = puzzles.filter((puzzle) => (puzzle.id ?? puzzle.puzzle_id) !== id);
        setPuzzles(updatedPuzzles);
        if (!currentUser) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedPuzzles));
        }
        setPuzzleToDelete(null);
    }

    function replayPuzzle() {
        if (!puzzleToReplay) return;
        const puzzle = puzzleToReplay;
        const puzzleId = puzzle.id ?? puzzle.puzzle_id;
        const updatedPuzzles = puzzles.map((savedPuzzle) =>
            (savedPuzzle.id ?? savedPuzzle.puzzle_id) === puzzleId
                ? { ...savedPuzzle, completed: false, answeredQuestions: [] }
                : savedPuzzle
        );
        if (!currentUser) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedPuzzles));
        }
        setPuzzles(updatedPuzzles);
        setPuzzleToReplay(null);
        navigate("/puzzle", {
            state: {
                puzzleId,
                dbPuzzleId: puzzle.puzzle_id ?? null,
                title: puzzle.title,
                questions: puzzle.questions ?? [],
            },
        });
    }

    return (
        <section className="library-page">
            <div className="library-heading">
                <div>
                    <p className="library-eyebrow">YOUR COLLECTION</p>
                    <h1>My Puzzles</h1>
                    <p className="library-description">Your created puzzles, ready whenever you are.</p>
                </div>

                <Link to="/create" className="btn">+ Create a Puzzle</Link>
            </div>

            {currentUser ? (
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
                        Your puzzles are saved in this browser, so you can come back to them on this device.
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
                    <h2>Your library is waiting</h2>
                    <p>Once you create a puzzle, it will show up here so you can play it again anytime.</p>
                    <Link to="/create" className="btn">Create your first puzzle</Link>
                </div>
            ) : (
                <div className="library-grid">
                    {puzzles.map((puzzle) => {
                        const puzzleId = puzzle.id ?? puzzle.puzzle_id;
                        const questionCount = Array.isArray(puzzle.questions) ? puzzle.questions.length : 0;
                        return (
                            <div className="card library-card" key={puzzleId}>
                                <div className="library-card-topline">
                                    <div
                                        className={
                                            "library-card-icon" +
                                            (puzzle.completed === true
                                                ? " library-card-icon-complete"
                                                : " library-card-icon-incomplete")
                                        }
                                        role="img"
                                        aria-label={puzzle.completed === true ? "Puzzle complete" : "Puzzle incomplete"}
                                    >
                                        ✦
                                    </div>

                                    {puzzle.completed === true && (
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
                                <p>{questionCount} questions</p>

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
                                    <button
                                        className="btn library-play-button"
                                        onClick={() =>
                                            navigate("/puzzle", {
                                                state: {
                                                    puzzleId,
                                                    dbPuzzleId: puzzle.puzzle_id ?? null,
                                                    title: puzzle.title,
                                                    questions: puzzle.questions ?? [],
                                                },
                                            })
                                        }
                                    >
                                        Play Puzzle
                                    </button>

                                    <button
                                        className="btn-remove"
                                        onClick={() => setPuzzleToDelete(puzzle)}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        );
                    })}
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
        </section>
    );
}

export default Library;