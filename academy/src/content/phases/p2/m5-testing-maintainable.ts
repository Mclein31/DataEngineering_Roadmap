import type { Module } from '../../types';
import { md } from './md';
import { lessonTesting, lessonDebuggingLogging } from './m5-lessons';
import { lessonStyleEtl } from './m5-lesson-etl';

export const m5TestingMaintainable: Module = {
  id: 'p2-m5-testing-maintainable',
  title: 'Testing, Debugging and Maintainable Code',
  summary: 'Prove your data code works with tests, find bugs systematically, log like a production job, and shape small ETL scripts so others can change them safely.',
  objectives: [
    'Write assert-based tests in the browser and pytest tests with fixtures and parametrization locally',
    'Debug with a repeatable workflow and structured logging instead of scattered print statements',
    'Apply PEP 8, ruff and docstrings, and structure ETL code as pure functions plus thin I/O',
  ],
  lessons: [lessonTesting, lessonDebuggingLogging, lessonStyleEtl],
  quiz: [
    {
      kind: 'mcq', id: 'p2-m5-quiz-1',
      prompt: 'Why do browser exercises in this course use plain `assert` instead of pytest?',
      options: ['pytest cannot test Python', 'pytest runs locally; in the browser the grader runs assert snippets', 'assert is faster than pytest in production', 'pytest only works for pandas'],
      answer: 1,
      explanation: 'pytest is a local tool you install with uv or pip. The in-browser grader runs assert-based snippets; the testing ideas (arrange, act, assert) are identical.',
      tags: ['python-testing'],
    },
    {
      kind: 'truefalse', id: 'p2-m5-quiz-2',
      prompt: 'A failing `assert` raises `AssertionError`, and its optional message is shown to help locate the problem.',
      answer: true,
      explanation: '`assert condition, "message"` raises `AssertionError("message")` when the condition is false.',
      tags: ['python-assert'],
    },
    {
      kind: 'fill', id: 'p2-m5-quiz-3',
      prompt: 'In pytest, `@pytest.mark.___` runs one test function with many input/expected pairs.',
      answers: [['parametrize']],
      explanation: '`parametrize` generates one test case per tuple of arguments.',
      tags: ['python-pytest'],
    },
    {
      kind: 'mcq', id: 'p2-m5-quiz-4',
      prompt: 'You read a traceback. Where is the actual exception message?',
      options: ['At the top', 'At the bottom (last line)', 'In the middle', 'It is never shown'],
      answer: 1,
      explanation: 'Python prints the call chain first and the exception type and message last; read bottom-to-top.',
      tags: ['python-debugging'],
    },
    {
      kind: 'mcq', id: 'p2-m5-quiz-5',
      prompt: 'Inside an `except` block, which call logs the message together with the traceback?',
      options: ['`logger.info(e)`', '`logger.exception("...")`', '`print(e)`', '`logger.debug("...")`'],
      answer: 1,
      explanation: '`logger.exception` logs at ERROR level and appends the current traceback. The others lose the traceback or log at the wrong level.',
      tags: ['python-logging'],
    },
    {
      kind: 'truefalse', id: 'p2-m5-quiz-6',
      prompt: 'Calling `logging.basicConfig()` inside a reusable library module is good practice.',
      answer: false,
      explanation: 'Configure logging once at the application entry point; libraries should only create loggers with `logging.getLogger(__name__)`.',
      tags: ['python-logging'],
    },
    {
      kind: 'mcq', id: 'p2-m5-quiz-7',
      prompt: 'Which is the best reason to keep transform functions free of file I/O?',
      options: ['It makes the code shorter', 'They can be unit-tested with plain values', 'Python forbids I/O in functions', 'It makes them run in parallel'],
      answer: 1,
      explanation: 'Pure functions need no files or network, so tests are small, fast and reliable.',
      tags: ['python-etl', 'python-testing'],
    },
    {
      kind: 'fill', id: 'p2-m5-quiz-8',
      prompt: 'The idiom `if __name__ == "___":` guards the entry point of a script.',
      answers: [['__main__']],
      explanation: 'The module name is `"__main__"` only when the file is executed directly.',
      tags: ['python-modules', 'python-etl'],
    },
    {
      kind: 'mcq', id: 'p2-m5-quiz-9',
      prompt: 'Which PEP 8 naming is correct for a constant?',
      options: ['`maxRetries`', '`MAX_RETRIES`', '`Max_retries`', '`max-retries`'],
      answer: 1,
      explanation: 'Constants use UPPER_SNAKE_CASE. Hyphens are not valid in Python names.',
      tags: ['python-style'],
    },
    {
      kind: 'truefalse', id: 'p2-m5-quiz-10',
      prompt: 'A good comment explains *why* surprising code exists, not just *what* the line does.',
      answer: true,
      explanation: 'The code already shows what happens; comments earn their place by recording intent, constraints and gotchas.',
      tags: ['python-style'],
    },
    {
      kind: 'mcq', id: 'p2-m5-quiz-11',
      prompt: 'A scheduler needs to know whether your ETL script failed. What should `main()` do?',
      options: ['Print "failed"', 'Return/exit with a non-zero exit code', 'Write nothing', 'Raise nothing and log at DEBUG'],
      answer: 1,
      explanation: 'Schedulers and CI check the process exit code. `raise SystemExit(main())` with a non-zero return signals failure.',
      tags: ['python-etl'],
    },
  ],
  assignment: {
    title: 'Test and harden a row cleaner',
    md: md`You inherit a function that cleans order rows. It has no tests and one subtle bug. Your task: **fix the function so it satisfies the contract** and make it log (not print) how many rows were dropped.

Contract for \`clean_rows(rows)\`: input is a list of dicts with \`order_id\`, \`amount\` (string) and \`currency\`. Return a new list (never mutate the input) of dicts with \`amount\` as float and \`currency\` upper-cased. Drop rows whose amount is not a number or is negative. Log one \`INFO\` message on the logger named \`etl.clean\` of the form \`dropped=N\`.`,
    exercise: {
      kind: 'python',
      id: 'p2-m5-assignment',
      title: 'Fix and log the row cleaner',
      difficulty: 'intermediate',
      tags: ['python-testing', 'python-logging', 'python-debugging'],
      prompt: md`Fix \`clean_rows\` so it follows the contract in the assignment: no mutation of the input, float amounts, upper-case currency, rows with invalid or negative amounts dropped, and a single \`INFO\` log \`dropped=N\` on the logger \`etl.clean\`.`,
      starter: md`import logging

log = logging.getLogger("etl.clean")


def clean_rows(rows):
    out = []
    for row in rows:
        row["currency"] = row["currency"].upper()
        try:
            row["amount"] = float(row["amount"])
        except ValueError:
            continue
        out.append(row)
    print("done")
    return out
`,
      hints: [
        'The starter mutates the input dicts. Build a new dict per row with `{**row, ...}` or `dict(row)`.',
        'Negative amounts must be dropped too, and count every dropped row in a counter.',
        'End with `log.info("dropped=%d", dropped)` instead of `print`.',
      ],
      solution: md`import logging

log = logging.getLogger("etl.clean")


def clean_rows(rows):
    out = []
    dropped = 0
    for row in rows:
        try:
            amount = float(row["amount"])
        except (ValueError, TypeError):
            dropped += 1
            continue
        if amount < 0:
            dropped += 1
            continue
        out.append({**row, "amount": amount, "currency": row["currency"].upper()})
    log.info("dropped=%d", dropped)
    return out
`,
      solutionExplanation: md`Creating a new dict per row (\`{**row, ...}\`) keeps the input untouched, so callers can safely reuse it. Validation covers both unparsable and negative amounts, a counter feeds a single structured-enough log line, and \`print\` is replaced by the module logger so the application decides where messages go.`,
      tests: [
        {
          name: 'cleans and drops invalid rows',
          code: md`rows = [
    {"order_id": "1", "amount": "10.5", "currency": "eur"},
    {"order_id": "2", "amount": "oops", "currency": "eur"},
    {"order_id": "3", "amount": "-4", "currency": "usd"},
]
out = clean_rows(rows)
assert out == [{"order_id": "1", "amount": 10.5, "currency": "EUR"}], f"got {out}"`,
        },
        {
          name: 'does not mutate the input',
          code: md`rows = [{"order_id": "1", "amount": "10.5", "currency": "eur"}]
clean_rows(rows)
assert rows == [{"order_id": "1", "amount": "10.5", "currency": "eur"}], f"input was mutated: {rows}"`,
        },
        {
          name: 'logs dropped=N on etl.clean at INFO',
          code: md`import logging
records = []
class H(logging.Handler):
    def emit(self, record):
        records.append(record)
lg = logging.getLogger("etl.clean")
lg.setLevel(logging.INFO)
h = H()
lg.addHandler(h)
clean_rows([{"order_id": "1", "amount": "x", "currency": "eur"}, {"order_id": "2", "amount": "1", "currency": "eur"}])
lg.removeHandler(h)
msgs = [r.getMessage() for r in records if r.levelno == logging.INFO]
assert msgs == ["dropped=1"], f"expected one INFO 'dropped=1', got {msgs}"`,
        },
      ],
    },
  },
};
