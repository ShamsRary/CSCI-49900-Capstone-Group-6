import { useEffect, useState, useMemo, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Link, useLocation } from "react-router-dom";

import Voxels from "../components/Voxels"
import { GenerateAsync } from "../components/AlgorInterface.js"
import { useGameLogic } from "../components/useGameLogic.js"  
import GameResults from "../components/GameResults.jsx"
// Keep the original sample puzzle available for the class demonstration at /puzzle.
const sampleQuestions = [
    { question: "What is the capital of France?", answer: "Paris" },
    { question: "What is the powerhouse of the cell?", answer: "Mitochondria" },
    { question: "What is the largest planet in our solar system?", answer: "Jupiter" },
    { question: "What is the chemical symbol for gold?", answer: "Au" },
    { question: "Who wrote Romeo and Juliet?", answer: "Shakespeare" },
    { question: "What process do plants use to make food from sunlight?", answer: "Photosynthesis" },
    { question: "How many sides does a hexagon have?", answer: "Six" },
    { question: "Which ocean is the largest?", answer: "Pacific" },
    { question: "What is the hardest natural substance?", answer: "Diamond" },
    { question: "Which planet is known as the Red Planet?", answer: "Mars" },
    { question: "What is the largest mammal in the world?", answer: "Whale" },
    { question: "What gas do humans need to breathe to survive?", answer: "Oxygen" },
    { question: "What is the capital of Japan?", answer: "Tokyo" },
    { question: "Who painted the Mona Lisa?", answer: "Leonardo" },
    { question: "What is frozen water called?", answer: "Ice" },
    { question: "How many continents are there on Earth?", answer: "Seven" },
    { question: "What is the closest star to Earth?", answer: "Sun" },
    { question: "What is the largest organ in the human body?", answer: "Skin" },
    { question: "What is the chemical symbol for water?", answer: "H2O" },
    { question: "In what country are the pyramids of Giza?", answer: "Egypt" },
    { question: "What force pulls objects toward the Earth?", answer: "Gravity" },
    { question: "How many days are in a leap year?", answer: "366" },
    { question: "What is the smallest prime number?", answer: "Two" },
    { question: "What do bees produce?", answer: "Honey" },
    { question: "What language is spoken in Brazil?", answer: "Portuguese" },
];

function getProgressStorageKey(puzzleId) {
    let userId = "guest";
    try {
        const user = JSON.parse(localStorage.getItem("user") ?? localStorage.getItem("currentUser") ?? "null");
        userId = user?.id ?? user?.user_id ?? userId;
    } catch {
        // Keep guest progress isolated if the stored user data is invalid.
    }
    return `puzzle-progress:${userId}:${puzzleId}`;
}

function readSavedAnswers(puzzleId, questionCount) {
    if (!puzzleId) return [];
    try {
        const progress = JSON.parse(localStorage.getItem(getProgressStorageKey(puzzleId)) ?? "null");
        const savedAnswers = Array.isArray(progress) ? progress : progress?.answeredQuestions;
        if (Array.isArray(savedAnswers)) {
            return savedAnswers.filter((number) => Number.isInteger(number) && number >= 1 && number <= questionCount);
        }

        const puzzles = JSON.parse(localStorage.getItem("puzzles") ?? "[]");
        const puzzle = puzzles.find((item) => item.id === puzzleId);
        if (Array.isArray(puzzle?.answeredQuestions)) {
            return puzzle.answeredQuestions.filter((number) => Number.isInteger(number) && number >= 1 && number <= questionCount);
        }
        return puzzle?.completed === true ? Array.from({ length: questionCount }, (_, index) => index + 1) : [];
    } catch {
        return [];
    }
}

export default function Scene() {

    const { state } = useLocation();

    //use questions from navigate state if there is a state, if not, use sample questions
    const questions = useMemo(() => ((state?.questions ?? sampleQuestions).map((question, index) => ({ ...question, number: index + 1 }))), [state])

    const [generationError, setGenerationError] = useState("");
    const [isRegenerating, setIsRegenerating] = useState(false);
    const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);
    const [intersectionBias, setIntersectionBias] = useState(10);
    const [cubeTilt, setCubeTilt] = useState([0., 0., 0.]);

    function randomizeIntersectionBias() {
        setIntersectionBias(Math.round((0.5 + Math.random() * 9.5) * 10) / 10);
    }

    /*
        voxels uses the following format:
        {
            Voxels: [
                [x, y, z, character, color],
            ],
            Words: {
                word: [
                    [x, y, z], //voxels constituting each word, from first to last character
                ]
            },
            CoM: [x, y, z],
        }

        voxelToIndexMap uses the following format:
        {
            "x, y, z": index,
        }

        wordToIndicesMap uses the following format:
        {
            "x, y, z": [word1, word2, ...],
        }
    */
    const [voxels, setVoxels] = useState({ Voxels: [[0, 0, 0, "⌛", 0xFFFF00]], Words: {}, CoM: [] });
    const voxelToIndexMap = useRef(new Map()); //maps voxel coords expressed as strings to their index in "Voxels" array
    const voxelToWordsMap = useRef(new Map()); //maps voxel coords expressed as strings to words that uses them
    const currentCoM = useRef([0., 0., 0.]); //center of mass of the puzzle (only count voxels w/ letters)
    const currentFilledVoxels = useRef(0); //how many voxels have letters (used for gravity mechanic)
    const lastPriorityWord = useRef(null);

    //memory 1: which question the player clicked. Null means none yet.
    const [selected, setSelected] = useState(null);

    //memory 2: the text the player typed in answer box
    const [answer, setAnswer] = useState("");

    // Look through the list and grab the question that was clicked.
    // .find() returns the first item where the test is true.
    // If nothing is selected, it returns undefined (meaning "nothing").
    const selectedQuestion = questions.find((q) => q.number === selected);

    const selectedRef = useRef(selected);   // the question being looked at right now (for buttons that answer after a delay)
    useEffect(() => { selectedRef.current = selected; }, [selected]);

    // memory 3: the result message. "" = nothing yet, "correct", or "wrong"
    const [feedback, setFeedback] = useState("");

    // memory 4: the numbers of the questions answered correctly, like [1, 4, 7]
    const [answered, setAnswered] = useState(() => readSavedAnswers(state?.puzzleId, questions.length));
    const [progressChanged, setProgressChanged] = useState(false);
    function prepareGeneratedPuzzle(generated, restoreProgress = true) {
        if (!generated) return;

        voxelToIndexMap.current.clear();
        generated.Voxels.forEach((voxel, index) => {
            voxel[3] = "?"; //hide the answers on the cube by replacing all displayed letters
            voxel[4] = 0x888888;
            voxelToIndexMap.current.set(`${voxel[0]}, ${voxel[1]}, ${voxel[2]}`, index);
        });

        voxelToWordsMap.current.clear();
        for (const [word, wordVoxels] of Object.entries(generated.Words)) {
            wordVoxels.forEach((voxel) => {
                const coords = `${voxel[0]}, ${voxel[1]}, ${voxel[2]}`;
                if (!voxelToWordsMap.current.has(coords)) voxelToWordsMap.current.set(coords, []);
                voxelToWordsMap.current.get(coords).push(word);
            });
        }

        if (restoreProgress) {
            readSavedAnswers(state?.puzzleId, questions.length).forEach((questionNumber) => {
                const question = questions[questionNumber - 1];
                if (!question) return;
                const answer = question.answer.toUpperCase().replace(/[^A-Z0-9]/g, "");
                generated.Words[answer]?.forEach((voxel, index) => {
                    const voxelIndex = voxelToIndexMap.current.get(`${voxel[0]}, ${voxel[1]}, ${voxel[2]}`);
                    if (generated.Voxels[voxelIndex]) {
                        generated.Voxels[voxelIndex][3] = answer[index] ?? "?";
                        generated.Voxels[voxelIndex][4] = answer[index] ? 0xFFFFFF : 0x888888;
                    }
                });
            });
        }

        currentCoM.current = [0, 0, 0];
        setVoxels(generated);
    }

    //regenerate voxels object whenever the set of questions change
    useEffect(() => {
        if (!questions.length) return;
        let cancelled = false;
        const algorInput = {
            Words: questions.map(({ answer }) => answer.toUpperCase().replace(/[^A-Z0-9]/g, "")),
            Priority: [],
            IntersectionBias: 10,
            Size: 3,
        };
        GenerateAsync(algorInput)
            .then((generated) => {
                if (!cancelled) {
                    prepareGeneratedPuzzle(generated);
                }
            })
            .catch((error) => { if (!cancelled) setGenerationError(error.message); });
        return () => {
            cancelled = true;
            GenerateAsync(false); //calling with false will cancel the algorithm
        };
    }, [questions]);

    async function regeneratePuzzle() {
        if (isRegenerating) return;
        setIsRegenerating(true);
        setGenerationError("");
        try {
            const words = questions.map(({ answer }) => answer.toUpperCase().replace(/[^A-Z0-9]/g, ""));
            const candidates = words.filter((word) => word !== lastPriorityWord.current);
            const priorityWord = candidates[Math.floor(Math.random() * candidates.length)];
            lastPriorityWord.current = priorityWord ?? null;
            const generated = await GenerateAsync({
                Words: words,
                Priority: priorityWord ? [priorityWord] : [],
                IntersectionBias: intersectionBias,
                Size: 3,
            });
            if (!generated) return;

            prepareGeneratedPuzzle(generated, false);
            setSelected(null);
            setAnswer("");
            setFeedback("");
            setHint("");
            setProgressChanged(true);
            //progressChanged.current = true;
            setAnswered([]);
            undoStack.current = [];
            redoStack.current = [];
            setCanUndo(false);
            setCanRedo(false);
            setShowRegenerateConfirm(false);
        } catch (error) {
            setGenerationError(error.message || "Could not regenerate the puzzle.");
        } finally {
            setIsRegenerating(false);
        }
    }

    useEffect(() => {
        if (!progressChanged || state?.puzzleId == null || questions.length === 0) return;
        try {
            localStorage.setItem(getProgressStorageKey(state.puzzleId), JSON.stringify(answered));
            const saved = JSON.parse(localStorage.getItem("puzzles") ?? "[]");
            const updated = saved.map((puzzle) => puzzle.id === state.puzzleId
                ? {
                    ...puzzle,
                    answeredQuestions: answered,
                    completed: answered.length === questions.length,
                }
                : puzzle);
            localStorage.setItem("puzzles", JSON.stringify(updated));
        } catch {
            // Keep the game playable if browser storage is unavailable.
        }
    }, [answered, progressChanged, questions.length, state?.puzzleId]);
    const undoStack = useRef([]);
    const redoStack = useRef([]);
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);

    // memory 5: the hint text shown in the top bar. "" means no hint yet.
    const [hint, setHint] = useState("");


    
    // ---- Game logic connection ----

    // A new cube starts a new round, so the page's own progress is cleared (same steps as regeneratePuzzle above).
    function resetPageForNewCube() {
        setSelected(null);
        setAnswer("");
        setFeedback("");
        setHint("");
        setAnswered([]);
        undoStack.current = [];
        redoStack.current = [];
        setCanUndo(false);
        setCanRedo(false);
        setGenerationError("");
        try {
            if (state?.puzzleId != null) {
                localStorage.setItem(getProgressStorageKey(state.puzzleId), JSON.stringify([]));
            }
            // clear this puzzle's saved progress, the way the page saves it
            const saved = JSON.parse(localStorage.getItem("puzzles") ?? "[]");
            localStorage.setItem("puzzles", JSON.stringify(saved.map((puzzle) => puzzle.id === state?.puzzleId
                ? { ...puzzle, answeredQuestions: [], completed: false }
                : puzzle)));
        } catch {
            // Keep the game playable if browser storage is unavailable.
        }
    }

    const gameLogic = useGameLogic({
        questions, voxels, setVoxels, answered, selected, answer, intersectionBias,
        voxelIndexOf: (key) => voxelToIndexMap.current.get(key),
        adoptGeneratedCube: (generated) => prepareGeneratedPuzzle(generated, false),
        resetPageForNewCube,
        closeRegenerateDialog: () => setShowRegenerateConfirm(false),
    });

    // The dialog's Regenerate button uses the game logic's regenerate: the game picks the priority
    // words from the questions the player struggled with, then the new cube is generated and loaded.
    // If the game logic is not available (for example it could not start), fall back to the page's own version.
    const regenerating = isRegenerating || gameLogic.busy;
    // Once the round is over (ended early, or every question done) the page is view-only until a new cube is made.
    const roundOver = gameLogic.snapshot?.status === "finished";
    function saveEndedPuzzle(result) {
        const puzzleIds = [...new Set([state?.dbPuzzleId, state?.puzzleId]
            .filter((puzzleId) => puzzleId != null)
            .map(String))];
        if (!puzzleIds.length) return;
        try {
            const savedRoundState = JSON.parse(localStorage.getItem("puzzleRoundState") ?? "{}");
            for (const puzzleId of puzzleIds) {
                savedRoundState[puzzleId] = { ended: true, lastResult: result };
            }
            localStorage.setItem("puzzleRoundState", JSON.stringify(savedRoundState));

            const savedPuzzles = JSON.parse(localStorage.getItem("puzzles") ?? "[]");
            localStorage.setItem("puzzles", JSON.stringify(savedPuzzles.map((puzzle) =>
                puzzle.id === state?.puzzleId || puzzleIds.includes(String(puzzle.dbPuzzleId))
                    ? { ...puzzle, ended: true, lastResult: result }
                    : puzzle
            )));
        } catch {
            // Keep the game playable if browser storage is unavailable.
        }
    }
    function onRegenerateClick() {
        if (gameLogic.ready) gameLogic.regenerate();
        else regeneratePuzzle();
    }
    // ---- end of the game logic connection ----

    // Updates whenever the puzzle changes. Does a few things:
    // Updates the "currentCoM" ref based on the "voxels", and "cubeTilt" according to that.
    // Only voxels that were answered will contribute weight to the calculation.
    // In addition, it will find the next best question to answer, which will be used to judge CoM balancing.
    useEffect(() => {

        //calculate CoM of the current puzzle state
        let sx, sy, sz, c;
        sx = sy = sz = c = 0.;
        voxels.Voxels.map((v) => {
            if (v[3] != "?") {
                c += 1;
                sx += v[0];
                sy += v[1];
                sz += v[2];
            }
        });
        const hs = voxels.Size / 2.;
        currentCoM.current = c === 0. ? [0., 0., 0.] : [sx / c - hs, sy / c - hs, sz / c - hs];
        currentFilledVoxels.current = c;

        //figure out what is the next best question word to answer
        let candidateCoMDist = Infinity;
        let candidateWord = undefined;
        for (const [word, wv] of Object.entries(voxels.Words)) {
            let emptyVoxelsCount = 0; //count how many of this word's voxels are empty in the puzzle (not answered)
            let wsx, wsy, wsz; //CoM of this word's unanswered voxels
            wsx = wsy = wsz = 0.;
            wv.forEach(v => {
                const vi = voxelToIndexMap.current.get(`${v[0]}, ${v[1]}, ${v[2]}`);
                const voxel = voxels.Voxels[vi] ?? undefined;
                if (voxel && voxel[3] == '?') {
                    emptyVoxelsCount += 1;
                    wsx += voxel[0];
                    wsy += voxel[1];
                    wsz += voxel[2];
                }
            })
            if (emptyVoxelsCount > 0) { //ignore words that are already fully answered
                const nextC = c + emptyVoxelsCount;
                const nextCoM = [(sx + wsx) / nextC - hs, (sy + wsy) / nextC - hs, (sz + wsz) / nextC - hs];
                const dist = (nextCoM[0]**2 + nextCoM[1]**2 + nextCoM[2]**2) ** 0.5;
                if (dist < candidateCoMDist) {
                    candidateCoMDist = dist;
                    candidateWord = word;
                }
            }
        };

        let candidateQuestion = undefined;
        for (const [i, v] of questions.entries()) {
            if (v?.answer?.toUpperCase() === candidateWord?.toUpperCase()) {
                candidateQuestion = i;
                break;
            };
        }
        if (candidateQuestion != undefined) {
            console.log(`Next best question to answer: #${candidateQuestion + 1} (${candidateCoMDist})`);
        }

        const delta = currentCoM.current;
        setCubeTilt(delta);
    }, [questions, voxels]);

    if (!questions.length) {
        return (
            <section>
                <div className="card">
                    <h1>No puzzle selected</h1>
                    <p>Create a puzzle first, then generate it to play.</p>
                    <Link to="/create" className="btn">Create a Puzzle</Link>
                </div>
            </section>
        );
    }

    // Runs when the player chooses a question to answer.
    // Happens when they click on a question in the list or they click on a voxel.
    function chooseQuestion(qNum) {
        const q = questions[qNum - 1];
        if (q == undefined) return;
        setSelected(q.number);
        setAnswer("");
        setFeedback("");
        setHint("");

        //highlight the selected word in the puzzle
        setVoxels(original => {
            const vd = structuredClone(original);
            vd.Voxels.map((v, i) => vd.Voxels[i][4] = vd.Voxels[i][3] == "?" ? 0x888888 : 0xFFFFFF); //restore colors
            const answerWord = q.answer.toUpperCase().replace(/[^A-Z0-9]/g, "");
            vd.Words[answerWord]?.map((hv, ci) => {
                const i = voxelToIndexMap.current.get(`${hv[0]}, ${hv[1]}, ${hv[2]}`);
                vd.Voxels[i] && (vd.Voxels[i][4] = ci == 0 ? 0xFFFF00 : "orange"); //first letter is yellow to mark beginning
            });
            return vd;
        });
    }

    // Callback when the player clicks on a voxel in the puzzle.
    function voxelClicked({ voxel }) {
        const candidates = voxelToWordsMap.current.get(`${voxel[0]}, ${voxel[1]}, ${voxel[2]}`) ?? [];

        //currently, intersection voxels cannot be selected since it's ambiguous which word it refers to
        const word = candidates[0];
        if (word != undefined && candidates.length == 1) {
            //Look for the question that concerns this word
            for (const q of questions) {
                if (q.answer.toUpperCase() == word) {
                    chooseQuestion(q.number);
                    return;
                }
            }
        }
    }

    // Runs when the player clicks "Check".
    function clean(text){
        return text.toUpperCase().replace(/[^A-Z0-9]/g, "");
    }

    function checkAnswer() {
        if(clean(answer) === clean(selectedQuestion.answer)) {
            setFeedback("correct");
            setHint("");

            // save this question as answered, unless it's already in the list
            if (!answered.includes(selectedQuestion.number)) {
                setAnswered([...answered, selectedQuestion.number]);
                undoStack.current.push({ answered, voxels: structuredClone(voxels) });
                redoStack.current = [];
                setCanUndo(true);
                setCanRedo(false);
                setProgressChanged(true);
                //progressChanged.current = true;

                //reveal the answered word in the puzzle
                setVoxels(original => {
                    const vd = structuredClone(original);

                    //determine what voxels need to change
                    const answerWord = selectedQuestion.answer.toUpperCase();
                    vd.Words[answerWord]?.map((v, i) => {
                        const vi = voxelToIndexMap.current.get(`${v[0]}, ${v[1]}, ${v[2]}`);
                        if (vd.Voxels[vi]) {
                            vd.Voxels[vi][3] = answerWord[i] ?? '?';
                            vd.Voxels[vi][4] = answerWord[i] ? 0xFFFFFF : 0x888888;
                        }
                    });

                    return vd;
                })
            }
        } 
        else {
            setFeedback("wrong");
        }
    }

    function undoMove() {
        const previous = undoStack.current.pop();
        if (!previous) return;
        redoStack.current.push({ answered, voxels: structuredClone(voxels) });
        setProgressChanged(true);
        //progressChanged.current = true;
        setAnswered(previous.answered);
        setVoxels(previous.voxels);
        setFeedback("");
        setCanUndo(undoStack.current.length > 0);
        setCanRedo(true);
        // Show the question that was just undone, with its answer ready in the box, and clear the old hint text.
        const undone = answered.find((number) => !previous.answered.includes(number));
        if (undone !== undefined) {
            chooseQuestion(undone);
            setAnswer(questions[undone - 1].answer);
        } else {
            setHint("");
        }
    }

    function redoMove() {
        const next = redoStack.current.pop();
        if (!next) return;
        undoStack.current.push({ answered, voxels: structuredClone(voxels) });
        setProgressChanged(true);
        //progressChanged.current = true;
        setAnswered(next.answered);
        setVoxels(next.voxels);
        setFeedback("");
        setCanUndo(true);
        setCanRedo(redoStack.current.length > 0);
        // Show the question that was just redone, and clear the old hint text.
        const redone = next.answered.find((number) => !answered.includes(number));
        if (redone !== undefined) chooseQuestion(redone);
        else setHint("");
    }


    // Runs when the player clicks "Hint".
    // It gives the first letter and the length of the answer, but not the answer itself.
    function showHint() {
        const targetQuestion = selectedQuestion && !answered.includes(selectedQuestion.number)
            ? selectedQuestion
            : questions.find((question) => !answered.includes(question.number));
        if (!targetQuestion) return;
        if (targetQuestion.number !== selected) chooseQuestion(targetQuestion.number);
        gameLogic.noteHint(targetQuestion.number);
        const word = targetQuestion.answer;
        setHint("Starts with " + word[0].toUpperCase() + " and has " + word.length + " characters");
    }

    // Runs when the player clicks "Reveal letter".
    // Each click shows one more letter of the selected question (on the cube too). Revealing every letter
    // counts as showing the whole word: the game logic gives up on the question, which scores
    // like "Show answer" and feeds the next regenerate.
    async function revealLetter() {
        if (!selectedQuestion || answered.includes(selectedQuestion.number)) return;
        if (!gameLogic.ready || gameLogic.busy) return;
        const number = selectedQuestion.number;
        const before = { answered, voxels: structuredClone(voxels) };   // for Undo, if this click reveals the whole word
                try {
            const pattern = await gameLogic.letterHint(number);
            if (pattern.includes("_")) {
                if (selectedRef.current === number) setHint("Q" + number + ": " + pattern);
                return;
            }
            undoStack.current.push(before);
            redoStack.current = [];
            setCanUndo(true);
            setCanRedo(false);
            setAnswered((current) => (current.includes(number) ? current : [...current, number]));
            setProgressChanged(true);
            setFeedback("");
            if (selectedRef.current === number) setHint("Answer: " + selectedQuestion.answer);
        } catch (problem) {
            if (selectedRef.current === number) setHint(problem.message);
        }
    }

    // Runs when the player clicks "Show answer".
    // The game logic gives up on the question. That counts toward the struggle ranking, so the next
    // regenerate places these questions first. The answer appears on the cube and in the top bar.
    async function showAnswer() {
        if (!selectedQuestion || answered.includes(selectedQuestion.number)) return;
        if (!gameLogic.ready || gameLogic.busy) return;
        const number = selectedQuestion.number;
                try {
            // save the page's state first so Undo can take this back
            undoStack.current.push({ answered, voxels: structuredClone(voxels) });
            redoStack.current = [];
            const revealedAnswer = await gameLogic.giveUp(number);
            setCanUndo(true);
            setCanRedo(false);
            setAnswered((current) => (current.includes(number) ? current : [...current, number]));
            setProgressChanged(true);
            setFeedback("");
            if (selectedRef.current === number) setHint("Answer: " + revealedAnswer);
        } catch (problem) {
            undoStack.current.pop();   // nothing was revealed, so there is nothing to undo
            if (selectedRef.current === number) setHint(problem.message);
        }
    }

    const ringLength = 2 * Math.PI * 22;
    const ringFilled = (answered.length / questions.length) * ringLength;
    // ringFilled is the part of that length to color in, based on how many are answered.

    const alreadyAnswered = selectedQuestion && answered.includes(selectedQuestion.number);

    return (

        <section className="puzzle-page">

            {state?.title && <h1>{state.title}</h1>}
            {generationError && <p role="alert" className="feedback-wrong">Could not generate the puzzle: {generationError}</p>}

            {/* hint button & progress */}
            <div className="puzzle-topbar card">
            
            <div className="topbar-card">
            <div className="progress-summary">
                
                <svg className="progress-ring" viewBox="0 0 56 56" role="img"
                    aria-label={answered.length + " of " + questions.length + " answered"}>
                {/* the grey circle behind */}
                <circle cx="28" cy="28" r="22" className="ring-track" />

                {/* the teal arc. strokeDasharray means "draw this much, then leave a gap".
                    Drawing ringFilled out of ringLength colors in that fraction of the circle.
                    rotate(-90) makes it start at the top instead of the right side. */}
                <circle
                    cx="28" cy="28" r="22"
                    className="ring-fill"
                    style={{ strokeDasharray: ringFilled + " " + ringLength }}
                    transform="rotate(-90 28 28)"
                />

                {/* the number answered, in the middle */}
                <text x="28" y="33" textAnchor="middle" className="ring-text">
                    {answered.length}
                </text>
            </svg>
                <p className="progress-text">{answered.length} of {questions.length} answered</p>
                </div>

            </div>

            <div className="topbar-card hint-card">
                <button className="btn-hint"  onClick={showHint} disabled={answered.length === questions.length || roundOver}>
                    Hint
                </button>
                <button
                    className="btn-hint"
                    onClick={revealLetter}
                    disabled={!selectedQuestion || alreadyAnswered || !gameLogic.ready || gameLogic.busy || roundOver}
                    title={!gameLogic.ready ? "Needs the game logic to be running" : "Pick a question first. Each click shows one more letter."}
                >
                    Reveal letter
                </button>
                <button
                    className="btn-hint"
                    onClick={showAnswer}
                    disabled={!selectedQuestion || alreadyAnswered || !gameLogic.ready || gameLogic.busy || roundOver}
                    title={!gameLogic.ready ? "Needs the game logic to be running" : "Pick a question first. This shows its answer and counts as a give-up."}
                >
                    Show answer
                </button>

                {hint && !roundOver && <p className="hint-text">{hint}</p>}
            </div>
            </div>

            <div className="puzzle-layout">

                {/* cube */}
                <div className="puzzle-cube">
                    <Canvas camera={{ position: [0, 0, 20], fov: 20 }}>
                        <OrbitControls />
                        <ambientLight intensity={10} />
                        <Voxels voxels={voxels} clicked={voxelClicked} tilt={cubeTilt} />
                    </Canvas>
                </div>


                {/* questions list */}

                <div className="puzzle-side">
                    <div className="card undo-redo-bar">
                        <div className="undo-redo-controls">
                            <button className="btn-hint" onClick={undoMove} disabled={!canUndo || roundOver}>Undo</button>
                            <button className="btn-hint" onClick={redoMove} disabled={!canRedo || roundOver}>Redo</button>
                        </div>

                        <div className="puzzle-round-actions">
                            <button className="btn-hint" type="button" onClick={() => setShowRegenerateConfirm(true)}>
                                Regenerate
                            </button>
                            <GameResults gameLogic={gameLogic} onResult={saveEndedPuzzle} />
                        </div>
                    </div>
                    
                    <div className="card questions-card">
                        {/* .map() draws one line for EACH question in the list.
                            "key" is a label React needs to tell the lines apart. */}
                        {questions.map((q) => (
                            <div
                                key={q.number}
                                // add "question-selected" only for the clicked question
                                className={"question-item" +
                                    (selected === q.number ? " question-selected" : "") +
                                    (answered.includes(q.number) ? " question-done" : "")

                                }
                                // clicking saves this question's number and empties the answer box
                                onClick={() => chooseQuestion(q.number)} >

                                {answered.includes(q.number) && "✓ "}
                                <strong>{q.number}.</strong> {q.question}
                            </div>
                        ))}
                    </div>
                    {/* answer  */}
                    {/* The && means: only draw this card if selectedQuestion has something in it.
                        With nothing selected it's undefined, so the card stays hidden. */}
                    {selectedQuestion && !alreadyAnswered && !roundOver && (
                        <div className="card">
                            <h2>Your Answer</h2>
                            <p>{selectedQuestion.number}. {selectedQuestion.question}</p>


                            <div className="answer-row">
                                {/* same loop as the Create page: the box shows what's in memory,
                                    and typing saves back into memory */}
                                <input
                                    type="text"
                                    placeholder="Type your answer"
                                    value={answer}
                                    onChange={(e) => setAnswer(e.target.value)}
                                />
                                <button className="btn-check" onClick={checkAnswer}>Check</button>
                            </div>
                            {/* Each line only appears when feedback holds that exact word */}
                            {feedback === "correct" && <p className="feedback-correct">Correct!</p>}
                            {feedback === "wrong" && <p className="feedback-wrong">Not quite, try again.</p>}

                        </div>
                    )}


                    

                </div>
            </div>


            {showRegenerateConfirm && (
                <div className="confirm-overlay" onClick={(event) => {
                    if (event.target === event.currentTarget) setShowRegenerateConfirm(false);
                }}>
                    <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="regenerate-title">
                        <h2 id="regenerate-title">Regenerate puzzle?</h2>
                        <p>This creates a new layout and resets your answers and progress.</p>
                        <div className="regenerate-bias-control">
                            <div className="regenerate-bias-heading">
                                <label htmlFor="regenerate-bias">Intersection bias: <strong>{intersectionBias}</strong></label>
                                <button className="btn-hint" type="button" onClick={randomizeIntersectionBias}>Randomize</button>
                            </div>
                            <input
                                id="regenerate-bias"
                                type="range"
                                min="0"
                                max="10"
                                step="0.5"
                                value={intersectionBias}
                                onChange={(event) => setIntersectionBias(Number(event.target.value))}
                            />
                        </div>
                        <div className="confirm-actions">
                            <button className="btn-hint" onClick={() => setShowRegenerateConfirm(false)} disabled={regenerating}>Cancel</button>
                            <button className="btn-hint" onClick={onRegenerateClick} disabled={regenerating}>
                                {regenerating ? "Generating..." : "Regenerate"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}