// The end-of-game stats: a small "End game" button, and a small pop-up with the round's stats.
// The pop-up opens by itself when the last question is done, and when the player clicks End game.
// Close it with the x, by clicking outside it, or with Escape. Once the round is over the button reads
// "Results" and opens it again.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

function formatTime(ms) {
    const totalSeconds = Math.round(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const labelStyle = { margin: 0 };
const valueStyle = { margin: 0, textAlign: "right", fontWeight: 600 };

// gameLogic: what useGameLogic returns.
// onResult (optional): called with the round's stats each time a round ends (plain data, see Game.final_result
// in game.py: time_ms, wrong_guesses, clean_answers, ...). To save the stats somewhere, pass a function here.
export default function GameResults({ gameLogic, onResult }) {
    const { ready, busy, snapshot, endGame, getResult } = gameLogic;
    const [result, setResult] = useState(null);
    const [open, setOpen] = useState(false);
    const [problem, setProblem] = useState("");
    const alreadyShown = useRef(false);   // the pop-up already opened for this finish
    const status = snapshot?.status;
    const roundOver = status === "finished";

    const showResult = useCallback(async (load, report) => {
        try {
            setProblem("");
            const data = await load();
            setResult(data);
            setOpen(true);
            if (report) onResult?.(data);
        } catch (error) {
            setProblem(error.message);
        }
    }, [onResult]);

    // Opens by itself when the last question gets done. A new round, or an undo after finishing, arms it again.
    useEffect(() => {
        if (status === "playing") {
            alreadyShown.current = false;
            return;
        }
        if (status !== "finished" || alreadyShown.current) return;
        alreadyShown.current = true;
        showResult(getResult, true);
    }, [status, getResult, showResult]);

    useEffect(() => {
        if (!open) return;
        const closeOnEscape = (event) => { if (event.key === "Escape") setOpen(false); };
        window.addEventListener("keydown", closeOnEscape);
        return () => window.removeEventListener("keydown", closeOnEscape);
    }, [open]);

    function onButtonClick() {
        if (roundOver) {
            showResult(getResult, false);      // just looking at the stats again
        } else {
            alreadyShown.current = true;       // this pop-up is the one to show, not the automatic one
            showResult(endGame, true);
        }
    }

    return (
        <>
            <button
                className="btn-hint"
                type="button"
                onClick={onButtonClick}
                disabled={!ready || busy}
                title={ready ? (roundOver ? "Show this round's stats" : "End the round and see your stats") : "Needs the game logic to be running"}
            >
                {roundOver ? "Results" : "End game"}
            </button>
            {problem && <span role="alert" className="feedback-wrong" style={{ fontSize: "0.85rem" }}>{problem}</span>}

            {open && result && createPortal(
                <div className="confirm-overlay" onClick={(event) => {
                    if (event.target === event.currentTarget) setOpen(false);
                }}>
                    <div
                        className="confirm-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="results-title"
                        style={{ width: "min(100%, 560px)", padding: "32px 36px", position: "relative" }}
                    >
                        <button
                            type="button"
                            aria-label="Close"
                            onClick={() => setOpen(false)}
                            style={{ position: "absolute", top: 10, right: 16, background: "transparent", border: "none", color: "inherit", fontSize: "1.8rem", lineHeight: 1, cursor: "pointer" }}
                        >
                            &times;
                        </button>
                        <h2 id="results-title" style={{ fontSize: "1.7rem", margin: "0 0 22px" }}>
                            {result.completed ? "Puzzle Complete!" : "Round Stats"}
                        </h2>
                        {result.completed && (
                            <p style={{ margin: "-8px 0 22px", fontSize: "1.1rem" }}>
                                You solved every question. Great job!
                            </p>
                        )}
                        <dl style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "14px 24px", margin: 0, textAlign: "left", fontSize: "1.15rem" }}>
                            <dt style={labelStyle}>Solve Time</dt>
                            <dd style={valueStyle}>{formatTime(result.time_ms)}</dd>
                            <dt style={labelStyle}>Accuracy</dt>
                            <dd style={valueStyle}>{result.clean_answers} of {result.total_questions} ({result.accuracy_percent}%)</dd>
                            <dt style={labelStyle}>Wrong Answers</dt>
                            <dd style={valueStyle}>{result.wrong_guesses}</dd>
                            <dt style={labelStyle}>Hints</dt>
                            <dd style={valueStyle}>{result.letter_hints}</dd>
                            <dt style={labelStyle}>Reveals</dt>
                            <dd style={valueStyle}>{result.answers_shown}</dd>
                        </dl>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
}
