import random
import time

from game.hints import get_hint, get_pattern
from game.layout import (DEFAULT_INTERSECTION_BIAS, build_generator_input,
                         check_intersection_bias, link_layout)
from game.validation import normalize

NOT_STARTED = "not_started"
PLAYING = "playing"
FINISHED = "finished"

GIVE_UP_SCORE = 3

# How many struggled questions are sent to the generator as priority words on regenerate: this share of
# the puzzle, and at least 1. Priority words only stand out when most words are not priority, so the
# number grows with the puzzle instead of staying fixed.
PRIORITY_FRACTION = 0.15

# A question only counts as struggled from this score up. One wrong guess (a score of 1) is often just a typo.
MIN_STRUGGLE_SCORE = 2

# The range used when regenerate picks a random intersection bias (placeholder: confirm with the generator's owner)
RANDOM_BIAS_RANGE = (0.5, 5)

def default_priority_count(question_count):
    """How many priority words to send for a puzzle with this many questions."""
    return max(1, int(question_count * PRIORITY_FRACTION + 0.5))

def check_answer(question, guess):
    """True if the guess matches the question's answer (ignores case, spaces, punctuation)."""
    if not isinstance(guess, str):
        return False
    return normalize(guess) == question["normalized"]

class Game:
    """One round of the game. Expects questions that went through validate_questions."""
    def __init__(self, questions, rng=None, clock=None):
        if not questions:
            raise ValueError("A game needs at least one question")
        self.questions = questions
        self.status = NOT_STARTED
        self.solved = [False] * len(questions)
        # History: kept when the cube is regenerated, so the struggle ranking covers the whole session
        self.wrong_attempts = [0] * len(questions)
        self.hints_used = [0] * len(questions)
        self.give_ups = [0] * len(questions)
        # This round only: cleared when the cube is regenerated
        self.given_up = [False] * len(questions)
        self.round_hints = [0] * len(questions)   # hints given before a layout is set
        self.round_letters = [0] * len(questions)  # letters revealed by hints this round (they stop counting if the whole word ends up revealed)
        self.cells = None        # {question index: [cube positions]} once a layout is set
        self.revealed = set()    # cube positions whose letters are visible (hints and solved words)
        self.hint_cells = set()  # the part of `revealed` that came from hints (kept when a question is un-solved)
        self.round = 1
        self.intersection_bias = DEFAULT_INTERSECTION_BIAS   # the setting used for the current cube
        self.rng = rng or random.Random()
        self.last_priority = []  # the priority questions used for the current cube
        # Round stats for the end-of-game screen: cleared when the cube is regenerated
        self.clock = clock or time.monotonic   # seconds; tests pass a fake clock
        self.round_start = None                # set when the layout is set (building the cube is not the player's time)
        self.round_end = None                  # set when the round finishes
        self.round_wrong = [0] * len(questions)
        self.round_hint_clicks = [0] * len(questions)
        self.round_shown = [False] * len(questions)   # the answer was shown this round (an undo does not clear this)
        self.basic_hints = [0] * len(questions)            # History: rounds in which the page's plain Hint was used on a question
        self.round_basic_hint = [False] * len(questions)   # the plain Hint was already counted for a question this round

    def start(self):
        if self.status != NOT_STARTED:
            raise ValueError("Game has already started")
        self.status = PLAYING
        self.round_start = self.clock()

    def end(self):
        if self.status != PLAYING:
            raise ValueError("Game is not in progress")
        self._finish()

    def _finish(self):
        self.status = FINISHED
        if self.round_end is None:
            self.round_end = self.clock()

    def unsolved(self):
        return [i for i, done in enumerate(self.solved) if not done]

    def set_layout(self, generator_output):
        """Tell the game where each word sits (the generator's output, with a "Words" entry)."""
        if self.revealed:
            raise ValueError("The layout can't change once letters are revealed")
        cells = link_layout(self.questions, generator_output)
        letters = {}
        for i, positions in cells.items():
            word = self.questions[i]["normalized"]
            if len(positions) != len(word):
                raise ValueError(f"Question {i} has {len(positions)} cells for {len(word)} letters")
            for pos, ch in zip(positions, word):
                if letters.setdefault(pos, ch) != ch:
                    raise ValueError(f"Cell {pos} is shared by words with different letters")
        self.cells = cells
        for i in range(len(self.questions)):
            if self.solved[i]:
                self.revealed.update(self.cells[i])
        self.round_start = self.clock()   # the round's clock starts when the cube is ready

    def _show_word(self, index):
        if self.cells is not None:
            self.revealed.update(self.cells[index])

    def _pattern(self, index):
        word = self.questions[index]["normalized"]
        if self.solved[index]:
            return get_pattern(word, [True] * len(word))
        if self.cells is None:
            return get_hint(word, self.round_hints[index])
        return get_pattern(word, [pos in self.revealed for pos in self.cells[index]])

    def submit_answer(self, index, guess):
        self._require_playing()
        self._require_valid_index(index)
        if self.solved[index]:
            raise ValueError(f"Question {index} is already solved")

        correct = check_answer(self.questions[index], guess)
        if correct:
            self.solved[index] = True
            self._show_word(index)
            if all(self.solved):
                self._finish()
        else:
            self.wrong_attempts[index] += 1
            self.round_wrong[index] += 1

        return {"correct": correct, "finished": self.status == FINISHED}

    def use_hint(self, index):
        """Reveal one more letter. Letters already showing (for example from a solved
        crossing word) are skipped, and a hint that reveals nothing is not counted."""
        self._require_playing()
        self._require_valid_index(index)
        if self.solved[index]:
            raise ValueError(f"Question {index} is already solved")

        if self.cells is None:
            answer = self.questions[index]["normalized"]
            if self.round_hints[index] < len(answer):
                self.round_hints[index] += 1
                self.hints_used[index] += 1
                self.round_letters[index] += 1
                self.round_hint_clicks[index] += 1
                if self.round_hints[index] == len(answer):
                    self._reveal_by_letters(index)
            return get_hint(answer, self.round_hints[index])

        for pos in self.cells[index]:
            if pos not in self.revealed:
                self.round_hint_clicks[index] += 1
                if all(other in self.revealed or other == pos for other in self.cells[index]):
                    # this was the last hidden letter, so the whole word is now revealed
                    self._reveal_by_letters(index)
                else:
                    self.revealed.add(pos)
                    self.hint_cells.add(pos)
                    self.hints_used[index] += 1
                    self.round_letters[index] += 1
                break
        return self._pattern(index)

    def _reveal_by_letters(self, index):
        """The player revealed the last hidden letter with hints. That counts as showing the whole
        word: the question is given up (GIVE_UP_SCORE), and this round's hints for it stop counting
        separately, so the question scores GIVE_UP_SCORE in total."""
        self.hints_used[index] -= self.round_letters[index]
        self.round_letters[index] = 0
        if self.round_basic_hint[index]:
            self.basic_hints[index] -= 1
            self.round_basic_hint[index] = False
        self.solved[index] = True
        self.given_up[index] = True
        self.give_ups[index] += 1
        self.round_shown[index] = True
        self._show_word(index)
        if all(self.solved):
            self._finish()

    def note_basic_hint(self, index):
        """The player used the page's plain Hint (the first letter and the length of the answer).
        It shows nothing on the cube, so it is counted here instead: once per question per round, and worth
        one letter's share of the struggle score. Returns True when it was counted, False when this question
        already had it this round."""
        self._require_playing()
        self._require_valid_index(index)
        if self.solved[index]:
            raise ValueError(f"Question {index} is already solved")
        if self.round_basic_hint[index]:
            return False
        self.round_basic_hint[index] = True
        self.basic_hints[index] += 1
        self.round_hint_clicks[index] += 1
        return True

    def reveal(self, index):
        """Show the answer (give up on this question). It counts as solved, but not as earned."""
        self._require_playing()
        self._require_valid_index(index)
        if self.solved[index]:
            raise ValueError(f"Question {index} is already solved")

        self.solved[index] = True
        self.given_up[index] = True
        self.give_ups[index] += 1
        self.round_shown[index] = True
        self._show_word(index)
        if all(self.solved):
            self._finish()
        return {"answer": self.questions[index]["answer"], "finished": self.status == FINISHED}

    def unsolve(self, index):
        """Undo a solved question (for an undo button). The behavior history is kept."""
        if self.status == NOT_STARTED:
            raise ValueError("Game is not in progress")
        self._require_valid_index(index)
        if not self.solved[index]:
            raise ValueError(f"Question {index} is not solved")
        self.solved[index] = False
        self.given_up[index] = False
        self.status = PLAYING
        self.round_end = None   # the round is running again, so the clock runs again
        self._recompute_revealed()

    def _recompute_revealed(self):
        if self.cells is None:
            return
        revealed = set(self.hint_cells)
        for i, done in enumerate(self.solved):
            if done:
                revealed.update(self.cells[i])
        self.revealed = revealed

    def regenerate(self, priority_limit=None, size=None, intersection_bias=None):
        """Start a fresh round on a new layout.

        Clears this round's progress (solved questions, revealed letters, the layout) but
        keeps the behavior history (wrong attempts, hints, give-ups). The questions the
        player struggled with most are sent to the generator as priority words.

        Returns what the page needs to build the new cube:
        {"input": the generator's input, "snapshot": the new round's state}.
        The page then runs the generator and calls set_layout with the result.

        intersection_bias: a number (0 or more) to use for the new cube, "random" to pick one
        from RANDOM_BIAS_RANGE, or None to keep the current setting.
        """
        if self.status == NOT_STARTED:
            raise ValueError("Game has not started")
        limit = default_priority_count(len(self.questions)) if priority_limit is None else priority_limit
        if isinstance(limit, bool) or not isinstance(limit, int) or limit < 0:
            raise ValueError("Priority limit must be a whole number, 0 or more")
        if intersection_bias == "random":
            intersection_bias = round(self.rng.uniform(*RANDOM_BIAS_RANGE), 2)
        elif intersection_bias is not None:
            check_intersection_bias(intersection_bias)

        if intersection_bias is not None:
            self.intersection_bias = intersection_bias
        self.round += 1
        priority = self._next_priority(limit)
        self.last_priority = priority

        count = len(self.questions)
        self.solved = [False] * count
        self.given_up = [False] * count
        self.round_hints = [0] * count
        self.round_letters = [0] * count
        self.round_wrong = [0] * count
        self.round_hint_clicks = [0] * count
        self.round_shown = [False] * count
        self.round_basic_hint = [False] * count
        self.round_start = None
        self.round_end = None
        self.revealed = set()
        self.hint_cells = set()
        self.cells = None
        self.status = PLAYING
        return {
            "input": build_generator_input(self.questions, priority, size or 3, self.intersection_bias),
            "snapshot": self.snapshot(),
        }

    def _next_priority(self, limit):
        if limit == 0:
            return []
        ranked = self.priority_indexes(limit)
        if ranked and ranked != self.last_priority:
            return ranked
        # Nothing new to prioritize (or the same set as last time, which would give the
        # same cube): put a different question first so the layout still changes.
        return [self.round % len(self.questions)]

    def _score(self, index):
        """Wrong guesses, plus the share of the word that hints gave away, plus GIVE_UP_SCORE per shown answer.
        Every hint (a revealed letter, or the page's plain Hint) is worth one letter's share of the word, so the
        whole word revealed by hints is worth GIVE_UP_SCORE, the same as showing the answer. A long word does not
        look like more struggle than a short one just because it has more letters."""
        length = len(self.questions[index]["normalized"])
        hints = self.hints_used[index] + self.basic_hints[index]
        score = self.wrong_attempts[index] + hints * GIVE_UP_SCORE / length
        score += GIVE_UP_SCORE * self.give_ups[index]
        return round(score, 2)

    def struggle_ranking(self):
        """Question indexes the player had trouble with, worst first.
        Score = wrong attempts + the share of the word that hints gave away (the whole word is worth
        GIVE_UP_SCORE) + GIVE_UP_SCORE for each shown answer. See _score.
        Questions below MIN_STRUGGLE_SCORE are left out.
        """
        scored = [(self._score(i), i) for i in range(len(self.questions))]
        scored = [(s, i) for s, i in scored if s >= MIN_STRUGGLE_SCORE]
        scored.sort(key=lambda pair: (-pair[0], pair[1]))
        return [i for _, i in scored]

    def priority_indexes(self, limit=None):
        """The struggled questions to pass to the generator as priority words."""
        ranking = self.struggle_ranking()
        return ranking if limit is None else ranking[:limit]

    def behavior_summary(self):
        """Per-question behavior, plus the ranking (question indexes, worst first)."""
        return {
            "questions": [
                {
                    "number": i + 1,
                    "solved": self.solved[i],
                    "gave_up": self.given_up[i],
                    "wrong_attempts": self.wrong_attempts[i],
                    "hints_used": self.hints_used[i],
                    "score": self._score(i),
                }
                for i in range(len(self.questions))
            ],
            "ranking": self.struggle_ranking(),
        }

    def _elapsed_ms(self):
        if self.round_start is None:
            return 0
        end = self.round_end if self.round_end is not None else self.clock()
        return max(0, int(round((end - self.round_start) * 1000)))

    def final_result(self):
        """The stats for the current round, as plain data (numbers, booleans, no objects).

        Meant for the end-of-game screen, and shaped so a database can take the values as they are:
          time_ms           the round's time in milliseconds (the unit of Answer_Attempts.time_ms)
          wrong_guesses     wrong answers this round (User_Behavior_Stats.times_wrong counts these)
          clean_answers     questions solved with no wrong guess, letter hint or shown answer
          total_questions   how many questions the round has
          accuracy_percent  clean_answers out of total_questions, as a whole percent
          letter_hints      hints used this round: letters revealed, and 1 for each question where the plain Hint was used
          answers_shown     questions whose answer was shown (give up, or every letter revealed)
          unanswered        questions still open (more than 0 when the round was ended early)
          completed         True when every question is done
        Works at any time after the game starts. The clock stops when the round finishes.
        """
        total = len(self.questions)
        clean = sum(
            1 for i in range(total)
            if self.solved[i] and not self.round_shown[i]
            and self.round_wrong[i] == 0 and self.round_hint_clicks[i] == 0
        )
        solved = sum(self.solved)
        return {
            "round": self.round,
            "completed": solved == total,
            "time_ms": self._elapsed_ms(),
            "total_questions": total,
            "clean_answers": clean,
            "accuracy_percent": int(100 * clean / total + 0.5),
            "wrong_guesses": sum(self.round_wrong),
            "letter_hints": sum(self.round_hint_clicks),
            "answers_shown": sum(self.round_shown),
            "unanswered": total - solved,
        }

    def snapshot(self):
        """Plain data the page can display. Unsolved answers are not included."""
        return {
            "status": self.status,
            "round": self.round,
            "intersection_bias": self.intersection_bias,
            "layout_set": self.cells is not None,
            "priority": [i + 1 for i in self.last_priority],   # question numbers sent to the generator for this cube
            "revealed": [list(pos) for pos in sorted(self.revealed)],
            "questions": [
                {
                    "number": i + 1,
                    "question": q["question"],
                    "image_url": q["image_url"],
                    "length": len(q["normalized"]),
                    "solved": self.solved[i],
                    "gave_up": self.given_up[i],
                    "wrong_attempts": self.wrong_attempts[i],
                    "hints_used": self.hints_used[i],
                    "pattern": self._pattern(i),
                }
                for i, q in enumerate(self.questions)
            ],
        }

    def _require_playing(self):
        if self.status != PLAYING:
            raise ValueError("Game is not in progress")

    def _require_valid_index(self, index):
        if isinstance(index, bool) or not isinstance(index, int):
            raise ValueError("Question index must be an integer")
        if not 0 <= index < len(self.questions):
            raise ValueError(f"No question at index {index}")