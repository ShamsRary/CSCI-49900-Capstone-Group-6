import { useState } from "react";

// Extra controls that use the game logic: letter hints that skip revealed letters, give up,
// and a short list of the questions the player is struggling with.
export default function GameLogicPanel({ gameLogic, selectedQuestion, alreadyAnswered, markAnswered }) {
    const [note, setNote] = useState("");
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
        <div className="card">
            <h2>Game logic</h2>
            {error && <p className="feedback-wrong" style={{ whiteSpace: "pre-line" }}>{error}</p>}
            {!error && !ready && <p>Starting the game logic...</p>}
            {ready && (
                <>
                    <p>
                        Round {snapshot?.round ?? 1}
                        {selectedQuestion && !alreadyAnswered ? ` · Question ${selectedQuestion.number}: ${pattern || ""}` : ""}
                    </p>
                    <div className="answer-row">
                        <button className="btn-hint" disabled={!canAct} onClick={onLetterHint}>Letter hint</button>
                        <button className="btn-hint" disabled={!canAct} onClick={onGiveUp}>Give up</button>
                    </div>
                    {note && <p className="hint-text">{note}</p>}
                    {struggling.length > 0 && <p className="hint-text">Struggling with: {struggling.join(", ")}</p>}
                </>
            )}
        </div>
    );
}