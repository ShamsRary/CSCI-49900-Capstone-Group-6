import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";

// Returns the active logged-in user's ID, or null when in guest mode
function getActiveUserId() {
    try {
        const rawUser = localStorage.getItem("user") ?? localStorage.getItem("currentUser");
        if (rawUser) {
            const parsed = JSON.parse(rawUser);
            const id = Number(parsed?.id ?? parsed?.user_id);
            if (Number.isInteger(id) && id > 0) {
                return id;
            }
        }
    } catch {
        // ignore storage parse errors and treat session as logged out
    }
    return null;
}

function Create() {
    const navigate = useNavigate();
    const activeUserId = getActiveUserId();
    const isLoggedIn = activeUserId != null;

    const [title, setTitle] = useState("");
        //a variable 'title', a function 'setTitle' to update the title
        //initialize the title state variable to an empty string

    // Guest puzzles are always public; logged-in users can pick public or private
    const [visibility, setVisibility] = useState("public");

    const [pairs, setPairs] = useState([
        //a state variable for the question-answer pairs
        // initialized to an array with two empty objects
        //each pair object has a 'question' and an 'answer' property
        { question: "", answer: "" },
        { question: "", answer: "" },
    ]);

    //error message
    const [error, setError] = useState("");

    function updatePair(index, field, value) {
        //create a function to update a specific question-answer pair
        //runs everytime user types in question/answer box
        //takes 3 parameters: index of the pair, field to update, new value

        const newPairs = [...pairs];
        //make copy of the current pairs array
        newPairs[index] = { ...newPairs[index], [field]: value };
        //update the specific field of the pair at the given index with the new value
        setPairs(newPairs);
        //update the state with the new pairs array

    }

    function addPair() {
        //create a function to add a new question-answer pair
        setPairs([...pairs, { question: "", answer: "" }]);
        //add a new empty pair to the end of the pairs array
    }

    function removePair(index) {
        if (pairs.length ===2) {
            return;
        }
        //create a function to remove a specific question-answer pair
        // .filter() goes through the list one row at a time and KEEPS only
        // the rows where the answer is true.
        //   "_" is the row itself (we don't need it, so it gets a placeholder name)
        //   "i"  is that row's position in the list
        // "i !== index" means "keep every row EXCEPT the one we're removing".
        const newPairs = pairs.filter((_, i) => i !== index);
        setPairs(newPairs);
    }

    async function generatePuzzle() {
        //trims off any extra spaces
        const questions = pairs.map(({ question, answer }) => ({
            question: question.trim(),
            answer: answer.trim(),
        }));

        //require user to enter title, all questions and answers, answer must be at least 3 characters/numbers
        if (!title.trim()) {
            setError("Enter a title for your puzzle.");
            return;
        }
        if (questions.some(({ question, answer }) => !question || !answer)) {
            setError("Fill in both the question and answer for every row.");
            return;
        }

        // Check for duplicate questions (case-insensitive, ignoring spaces)
        const normalizedQuestions = questions.map(({ question }) =>
            question.toLowerCase().replace(/\s+/g, " ")
        );
        if (new Set(normalizedQuestions).size !== normalizedQuestions.length) {
            setError("Each question must be different.");
            return;
        }

        const normalizedAnswers = questions.map(({ answer }) => answer.toUpperCase().replace(/[^A-Z0-9]/g, ""));
        if (normalizedAnswers.some((answer) => answer.length < 3)) {
            setError("Each answer must contain at least three letters or numbers.");
            return;
        }

        // Check for duplicate answers (case-insensitive, ignoring spaces and punctuation)
        if (new Set(normalizedAnswers).size !== normalizedAnswers.length) {
            setError("Each question must have a different answer.");
            return;
        }
        setError("");

        const effectiveVisibility = isLoggedIn ? visibility : "public";

        // create a puzzle object with a unique id, title, visibility, questions, and creation date
        const puzzle = {
            id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`,
            title: title.trim(),
            visibility: effectiveVisibility,
            questions,
            createdAt: new Date().toISOString(),
        };

<<<<<<< HEAD
=======
        let dbPuzzleId = null;

        if (isLoggedIn) {
            // Logged-in puzzles are stored in MySQL under activeUserId rather than shared guest localStorage
            try {
                const created = await api.createPuzzle({
                    creator_id: activeUserId,
                    title: puzzle.title,
                    visibility: effectiveVisibility,
                    questions: puzzle.questions,
                });
                dbPuzzleId = created?.puzzle_id ?? created?.id ?? null;
            } catch (err) {
                console.warn("Failed to sync puzzle to API:", err);
                setError("Could not save puzzle to your account database. Check that the backend is running.");
                return;
            }
        } else {
            // Guest puzzles are saved locally in browser storage as public
            try {
                const savedPuzzles = JSON.parse(localStorage.getItem("puzzles") ?? "[]");
                localStorage.setItem("puzzles", JSON.stringify([puzzle, ...savedPuzzles]));
            } catch {
                setError("This puzzle could not be saved in this browser. Check your browser storage settings.");
                return;
            }
        }

>>>>>>> 246d70b (Implement auth, groups, puzzle library sharing, and API cleanup)
        //tells react router to open puzzle page and carry the title and questions pairs over
        navigate("/puzzle", {
            state: {
                title: puzzle.title,
                questions: puzzle.questions,
                visibility: effectiveVisibility,
                puzzleId: puzzle.id,
            },
        });

        // Keep the backend sync, but don't make opening the local puzzle wait for it.
        api.createPuzzle({
            creator_id: getCreatorId(),
            title: puzzle.title,
            questions: puzzle.questions,
        }).then((created) => {
            const dbPuzzleId = created?.puzzle_id ?? created?.id;
            if (dbPuzzleId == null) return;
            const savedPuzzles = JSON.parse(localStorage.getItem("puzzles") ?? "[]");
            localStorage.setItem("puzzles", JSON.stringify(savedPuzzles.map((savedPuzzle) =>
                savedPuzzle.id === puzzle.id ? { ...savedPuzzle, dbPuzzleId } : savedPuzzle
            )));
        }).catch((err) => {
            console.warn("Failed to sync puzzle to API; localStorage copy preserved:", err);
        });
    }

    return (
        <section>
            <h1>Create a Puzzle</h1>

            <div className="card">
                <h2>Puzzle Title</h2>

                {/* input field for the puzzle title */}
                <input
                    type="text"
                    placeholder="e.g. Biology Chapter 3"
                    value={title}

                    onChange={(e) => setTitle(e.target.value)}
                    /* update the title state variable whenever the user types in the input field */
                />

                {/* Let signed-in users choose whether the puzzle is public or private */}
                {isLoggedIn ? (
                    <div style={{ marginTop: "16px" }}>
                        <label htmlFor="puzzle-visibility"><strong>Visibility</strong></label>
                        <select
                            id="puzzle-visibility"
                            value={visibility}
                            onChange={(e) => setVisibility(e.target.value)}
                            style={{ marginLeft: "10px" }}
                        >
                            <option value="public">Public (visible in public puzzles)</option>
                            <option value="private">Private (only you can see it)</option>
                        </select>
                    </div>
                ) : (
                    <p className="library-date" style={{ marginTop: "12px" }}>
                        Guest puzzles are saved in this browser as <strong>Public</strong>. Log in to save private puzzles to your account.
                    </p>
                )}

            </div>

            <div className="card">
                <h2>Questions and Answers</h2>

                {pairs.map((pair, index) => (
                    /* .map() goes through the list one row at a time and draws */
                    /* a question box and an answer box for EACH row. */
                    <div key={index} className="pair-row">
                        <input
                            type="text"
                            placeholder="Question"
                            value={pair.question}
                            onChange={(e) => updatePair(index, "question", e.target.value)}
                        />
                        <input
                            type="text"
                            placeholder="Answer"
                            value={pair.answer}
                            onChange={(e) => updatePair(index, "answer", e.target.value)}
                        />

                         <button className="btn-remove" onClick={() => removePair(index)}>  Delete </button>

                    </div>
                ))}

                <button className="btn-add" onClick={addPair}>+ Add </button>


                {error && <p role="alert" className="feedback-wrong">{error}</p>}
                <div style={{ marginTop: "30px" }}>
                    <button className="btn" onClick={generatePuzzle}>Generate Puzzle</button>
                </div>



            </div>

        <div className="footer">

        </div>


        </section>




    );
}

export default Create;