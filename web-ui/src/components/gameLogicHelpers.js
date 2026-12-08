// Small pure helpers for the game logic connection 

// The same cleanup the puzzle page uses: uppercase letters and digits only.
export const cleanAnswer = (text) => String(text ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// true when the page would mark this guess as wrong
export function isWrongGuess(guess, correctAnswer) {
  return cleanAnswer(guess) !== cleanAnswer(correctAnswer);
}

// The question/answer pairs the game logic expects
export function gamePairs(questions) {
  return questions.map(({ question, answer, image_url }) =>
    image_url ? { question, answer, image_url } : { question, answer });
}

// A short text that changes whenever the cube layout (word -> cells) changes
export function layoutSignature(words) {
  if (!words) return "";
  return Object.keys(words).sort().map((w) => `${w}:${JSON.stringify(words[w])}`).join("|");
}

// Which question numbers were added to / removed from the page's answered list since the last sync
export function diffAnswered(synced, answered) {
  const now = new Set(answered);
  return {
    adds: [...now].filter((n) => !synced.has(n)),
    removes: [...synced].filter((n) => !now.has(n)),
  };
}

// Letters that should be showing on the cube (the game says they are revealed) but are still hidden
export function letterUpdates({ questions, words, revealed, isHidden }) {
  const showing = new Set((revealed ?? []).map(([x, y, z]) => `${x}, ${y}, ${z}`));
  const updates = [];
  for (const q of questions) {
    const word = cleanAnswer(q.answer);
    const cells = words?.[word];
    if (!cells) continue;
    cells.forEach(([x, y, z], i) => {
      const key = `${x}, ${y}, ${z}`;
      if (showing.has(key) && isHidden(key)) updates.push({ key, letter: word[i] });
    });
  }
  return updates;
}