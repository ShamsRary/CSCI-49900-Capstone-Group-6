// Connects the puzzle page to the game logic (Python running in a worker).
import { useCallback, useEffect, useRef, useState } from "react";
import { GenerateAsync } from "./AlgorInterface.js";
import {
  EndGame, GetResult, GetSnapshot, GetSummary, NoteHint, Regenerate, RevealAnswer, SetLayout, StartGame, SubmitAnswer, Unsolve, UseHint,
} from "./GameLogicClient.js";
import { diffAnswered, gamePairs, isWrongGuess, layoutSignature, letterUpdates } from "./gameLogicHelpers.js";

const warn = (error) => console.warn("Game logic:", error?.message ?? error);

export function useGameLogic(page) {
  const { questions, voxels, answered } = page;

  const [status, setStatus] = useState({ forQuestions: null, ready: false, error: "" });
  const [snapshot, setSnapshot] = useState(null);
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);

  const latest = useRef(page);             // the page's newest values, for code that runs later
  const readyRef = useRef(false);
  const mirrored = useRef(new Set());      // question numbers the game has as solved
  const layoutSig = useRef("");            // the layout the game was last given
  const appliedSig = useRef("");           // the layout the newest snapshot belongs to (empty while a new cube is still being set up)
  const pending = useRef(0);               // syncs still running (the snapshot may be out of date)
  const chain = useRef(Promise.resolve()); // keeps the calls to the game in order

  const ready = status.forQuestions === questions && status.ready;
  const error = status.forQuestions === questions ? status.error : "";

  useEffect(() => {
    latest.current = page;
    readyRef.current = ready;
  });

  const enqueue = useCallback((task) => {
    const next = chain.current.then(task);
    chain.current = next.catch(() => {});
    return next;
  }, []);

  const refreshNow = useCallback(async (forLayout) => {
    const snap = await GetSnapshot();
    const sum = await GetSummary();
    if (forLayout !== undefined) appliedSig.current = forLayout;
    setSnapshot(snap);
    setSummary(sum);
  }, []);

  const reportError = useCallback((problem) => {
    setStatus((s) => ({ ...s, error: problem?.message ?? String(problem) }));
  }, []);

  // 1. Start a game for these questions
  useEffect(() => {
    let cancelled = false;
    mirrored.current = new Set();
    layoutSig.current = "";
    appliedSig.current = "";
    StartGame(gamePairs(questions))
      .then(async () => {
        if (cancelled) return;
        await refreshNow();
        if (!cancelled) setStatus({ forQuestions: questions, ready: true, error: "" });
      })
      .catch((problem) => {
        if (!cancelled) setStatus({ forQuestions: questions, ready: false, error: `Game logic is off for this puzzle.\n${problem.message}` });
      });
    return () => { cancelled = true; };
  }, [questions, refreshNow]);

  // 2. Tell the game where each word sits whenever the page builds a new cube
  const words = voxels?.Words;
  useEffect(() => {
    if (!ready) return;
    const sig = layoutSignature(words);
    if (!sig || sig === layoutSig.current) return;
    const pageBuiltNewCube = layoutSig.current !== "";   // a layout was already set, so the page made a new cube on its own
    layoutSig.current = sig;
    appliedSig.current = "";                             // the snapshot on hand is for the old cube, so don't use it on this one
    if (pageBuiltNewCube) mirrored.current = new Set();  // the game starts a new round, so nothing is solved yet
    enqueue(async () => {
      if (pageBuiltNewCube) await Regenerate(undefined, undefined, latest.current.intersectionBias);
      await SetLayout(words);
      await refreshNow(sig);                             // from here on the snapshot matches this cube
    }).catch(reportError);
  }, [ready, words, enqueue, refreshNow, reportError]);

  // 3. Keep the game's solved questions in step with the page's answered list (including undo and redo)
  useEffect(() => {
    if (!ready) return;
    const { adds, removes } = diffAnswered(mirrored.current, answered);
    if (!adds.length && !removes.length) return;
    for (const n of removes) mirrored.current.delete(n);
    for (const n of adds) mirrored.current.add(n);
    pending.current += 1;
    enqueue(async () => {
      try {
        for (const n of removes) await Unsolve(n - 1).catch(warn);
        for (const n of adds) await SubmitAnswer(n - 1, latest.current.questions[n - 1].answer).catch(warn);
      } finally {
        pending.current -= 1;
      }
      await refreshNow();
    }).catch(reportError);
  }, [ready, answered, enqueue, refreshNow, reportError]);

  // 4. Count wrong answers. The page does not tell us about those, so watch for the Check button.
  useEffect(() => {
    const onClick = (event) => {
      if (!readyRef.current || !event.target?.closest?.("button.btn-check")) return;
      const { questions: qs, selected, answer } = latest.current;
      const question = selected == null ? undefined : qs[selected - 1];
      if (!question || !answer.trim() || !isWrongGuess(answer, question.answer)) return;
      enqueue(async () => {
        await SubmitAnswer(selected - 1, answer);
        await refreshNow();
      }).catch(warn);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [enqueue, refreshNow]);

  // 5. Show letters the game says are revealed (letter hints, solved words, crossings) on the cube
  useEffect(() => {
    if (!snapshot || pending.current > 0 || !voxels?.Voxels) return;
    if (layoutSignature(voxels.Words) !== appliedSig.current) return;   // the snapshot is from another cube
    const { questions: qs, voxelIndexOf, setVoxels } = latest.current;
    const isHidden = (key) => {
      const i = voxelIndexOf(key);
      return i !== undefined && voxels.Voxels[i]?.[3] === "?";
    };
    const updates = letterUpdates({ questions: qs, words: voxels.Words, revealed: snapshot.revealed, isHidden });
    if (!updates.length) return;
    queueMicrotask(() => setVoxels((original) => {
      const next = structuredClone(original);
      for (const { key, letter } of updates) {
        const i = voxelIndexOf(key);
        if (i !== undefined && next.Voxels[i]?.[3] === "?") next.Voxels[i][3] = letter;
      }
      return next;
    }));
  }, [snapshot, voxels]);

  // Actions for the panel

  // Reveal one more letter (skips letters already showing). Returns the pattern, like "t o _".
  const letterHint = useCallback((number) => enqueue(async () => {
    const pattern = await UseHint(number - 1);
    if (!pattern.includes("_")) mirrored.current.add(number);   // every letter is showing, so the game has it as solved
    await refreshNow();
    return pattern;
  }), [enqueue, refreshNow]);

  // The page's plain Hint (the first letter and the length) shows nothing on the cube, so tell the game it was used.
  const noteHint = useCallback((number) => {
    if (!readyRef.current) return;
    enqueue(async () => {
      await NoteHint(number - 1);
      await refreshNow();
    }).catch(warn);
  }, [enqueue, refreshNow]);

  // Give up on a question. Returns the answer.
  const giveUp = useCallback((number) => enqueue(async () => {
    const result = await RevealAnswer(number - 1);
    mirrored.current.add(number);   // the game already has it as solved
    await refreshNow();
    return result.answer;
  }), [enqueue, refreshNow]);

  // The stats for the current round (time, accuracy, wrong guesses, letter hints, answers shown).
  const getResult = useCallback(() => enqueue(() => GetResult()), [enqueue]);

  // The player ends the round early. The clock stops, and the stats come back.
  const endGame = useCallback(() => enqueue(async () => {
    await EndGame();
    await refreshNow();
    return GetResult();
  }), [enqueue, refreshNow]);

  // New cube: the game picks the priority words from what the player struggled with.
  const regenerate = useCallback(() => enqueue(async () => {
    setBusy(true);
    try {
      const { intersectionBias, adoptGeneratedCube, resetPageForNewCube, closeRegenerateDialog } = latest.current;
      const { input } = await Regenerate(undefined, undefined, intersectionBias);
      const generated = await GenerateAsync(input);
      if (!generated) throw new Error("The new cube was not generated (it was cancelled).");
      mirrored.current = new Set();
      layoutSig.current = "";
      resetPageForNewCube();
      adoptGeneratedCube(generated);
      closeRegenerateDialog();
      await refreshNow();
    } finally {
      setBusy(false);
    }
  }).catch(reportError), [enqueue, refreshNow, reportError]);

  return { ready, busy, error, snapshot, summary, letterHint, noteHint, giveUp, regenerate, getResult, endGame };
}