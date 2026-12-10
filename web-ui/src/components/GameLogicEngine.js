import { loadPyodide } from "pyodide";
import init from "../../../game/__init__.py?raw";
import validation from "../../../game/validation.py?raw";
import hints from "../../../game/hints.py?raw";
import game from "../../../game/game.py?raw";
import layout from "../../../game/layout.py?raw";

const ready = loadPyodide().then((py) => {
  py.FS.mkdir("game");
  const files = { __init__: init, validation, hints, game, layout };
  for (const [name, src] of Object.entries(files)) py.FS.writeFile(`game/${name}.py`, src);
  return py;
});

const toJs = (p) => { const r = p.toJs({ dict_converter: Object.fromEntries }); p.destroy?.(); return r; };

async function handle(py, { type, pairs, index, guess, words, limit, size, bias }) {
  if (type === "start") {
    py.globals.set("PAIRS", py.toPy(pairs));
    return toJs(await py.runPythonAsync(`
from game.validation import validate_questions
from game.game import Game
from game.layout import build_generator_input
QS = validate_questions(PAIRS)
GAME = Game(QS)
GAME.start()
{"input": build_generator_input(QS), "snapshot": GAME.snapshot()}
`));
  }

  if (!py.globals.has("GAME")) throw new Error("No game in progress. Call StartGame first.");

  py.globals.set("IDX", index);
  py.globals.set("GUESS", guess ?? "");
  if (type === "answer") return toJs(await py.runPythonAsync(`GAME.submit_answer(IDX, GUESS)`));
  if (type === "hint") return await py.runPythonAsync(`GAME.use_hint(IDX)`);
  if (type === "basichint") return await py.runPythonAsync(`GAME.note_basic_hint(IDX)`);
  if (type === "reveal") return toJs(await py.runPythonAsync(`GAME.reveal(IDX)`));
  if (type === "snapshot") return toJs(await py.runPythonAsync(`GAME.snapshot()`));
  if (type === "summary") return toJs(await py.runPythonAsync(`GAME.behavior_summary()`));
  if (type === "result") return toJs(await py.runPythonAsync(`GAME.final_result()`));
  if (type === "end") {
    await py.runPythonAsync(`GAME.end()`);
    return toJs(await py.runPythonAsync(`GAME.snapshot()`));
  }
  if (type === "layout") {
    if (!words || Object.keys(words).length === 0) throw new Error("No cube layout to use: the generator was cancelled or failed.");
    py.globals.set("WORDS", py.toPy(words));
    return toJs(await py.runPythonAsync(`
GAME.set_layout({"Words": WORDS})
GAME.snapshot()
`));
  }
  if (type === "regenerate") {
    py.globals.set("LIMIT", limit ?? undefined);
    py.globals.set("SIZE", size ?? undefined);
    py.globals.set("BIAS", bias ?? undefined);
    return toJs(await py.runPythonAsync(`GAME.regenerate(LIMIT, SIZE, BIAS)`));
  }
  if (type === "unsolve") {
    await py.runPythonAsync(`GAME.unsolve(IDX)`);
    return toJs(await py.runPythonAsync(`GAME.snapshot()`));
  }
  if (type === "priority") {
    py.globals.set("LIMIT", limit ?? undefined);
    return toJs(await py.runPythonAsync(`GAME.priority_indexes(LIMIT)`));
  }
  throw new Error(`Unknown message type: ${type}`);
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ ok: true, result: await handle(await ready, data) });
  } catch (err) {
    const lines = String(err.message).trim().split("\n");
    const at = lines.findIndex((l) => l.startsWith("ValueError:"));
    self.postMessage({ ok: false, error: (at >= 0 ? lines.slice(at).join("\n").replace("ValueError: ", "") : String(err.message)) });
  }
};