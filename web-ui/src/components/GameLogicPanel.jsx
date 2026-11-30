import { useState } from "react";

const SHOW_PANEL = false;   // set to true to bring it back


// Extra controls that use the game logic: letter hints that skip revealed letters, give up,
// and a short list of the questions the player is struggling with.
export default function GameLogicPanel({ gameLogic, selectedQuestion, alreadyAnswered, markAnswered }) {
    const [note, setNote] = useState("");
    if (!SHOW_PANEL) return null;
    const { ready, busy, error, snapshot, summary } = gameLogic;

    const canAct = ready && !busy && selectedQuestion && !alreadyAnswered;
    const pattern = selectedQuestion && snapshot ? snapshot.questions[selectedQuestion.number - 1]?.pattern : "";
    const struggling = (summary?.ranking ?? []).slice(0, 3)
        .map((index) => `Q${index + 1} (${summary.questions[index].score})`);

    async function onLetterHint() {
        try {
            setNote("");
            await gameLogic.letterHint(selectedQuestion.number);
        } catch (problem) {
            setNote(problem.message);
        }
    }

    async function onGiveUp() {
        try {
            const answer = await gameLogic.giveUp(selectedQuestion.number);
            markAnswered(selectedQuestion.number);
            setNote("Answer: " + answer);
        } catch (problem) {
            setNote(problem.message);
        }
    }

    return (
    <div className="card game-panel">
        <h2 className="game-panel-title">Game tools</h2>
        {error && <p className="feedback-wrong game-panel-error">{error}</p>}
        {!error && !ready && <p className="game-panel-note">Starting...</p>}
        {ready && (
            <>
                <p className="game-panel-status">
                    Round {snapshot?.round ?? 1}
                    {selectedQuestion && !alreadyAnswered && (
                        <span className="game-panel-pattern">
                            Q{selectedQuestion.number}: {pattern}
                        </span>
                    )}
                </p>
                <div className="game-panel-actions">
                    <button className="btn-hint" disabled={!canAct} onClick={onLetterHint}>Letter hint</button>
                    <button className="btn-hint" disabled={!canAct} onClick={onGiveUp}>Give up</button>
                </div>
                {note && <p className="game-panel-note">{note}</p>}
                {struggling.length > 0 && (
                    <p className="game-panel-note">Struggling with: {struggling.join(", ")}</p>
                )}
            </>
        )}
    </div>
);
}