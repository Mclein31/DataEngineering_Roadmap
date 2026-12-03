import type { Lesson } from '../../types';
import { md } from './md';

const ORDERS_CSV = [
  'order_id,customer,amount,status',
  'ORD-1,ana@example.com,120.50,paid',
  'ORD-2,BEN@example.com,45.00,PAID',
  'ORD-3,,30.00,paid',
  'ORD-4,cy@example.com,abc,paid',
  'ORD-5,dee@example.com,80.00,cancelled',
  'ORD-6,eli@example.com,15.25,paid',
  '',
].join('\n');

export const lessonStyleEtl: Lesson = {
  id: 'p2-code-style-etl-structure',
  title: 'Maintainable Code: PEP 8, Docstrings and the Shape of a Small ETL Script',
  summary:
    'Write code a teammate can read at 2 a.m.: PEP 8 and ruff, useful docstrings, and a small extract-transform-load script with pure functions and a thin main().',
  minutes: 55,
  tier: 'browser',
  objectives: [
    'Apply PEP 8 naming and layout rules and explain what ruff checks and formats',
    'Write docstrings that state the contract (inputs, outputs, errors) rather than repeating the code',
    'Structure an ETL script as pure transform functions plus a thin I/O shell and a main() entry point',
    'Separate extract, transform and load so each part can be tested on its own',
  ],
  blocks: [
    {
      type: 'text',
      md: md`## Why maintainability is a data-engineering skill

Kestrel Goods' nightly order job was written in a hurry by someone who has since left. It is 400 lines in one file, runs at import time, mixes file reading with business rules, and uses names like \`d2\` and \`tmp_final\`. Nobody dares touch it. When the finance team asks for a new refund rule, the change takes three days instead of one hour because every edit risks breaking something unseen.

Code is read far more often than it is written. Maintainable code is not about elegance; it is about **lowering the cost of the next change**. Three habits do most of the work:

1. **Consistent style**, so the eye can skip layout and focus on logic.
2. **Docstrings that state the contract**, so you can use a function without reading its body.
3. **A shape that separates I/O from logic**, so the logic can be tested without files or networks.

## PEP 8 in five minutes

PEP 8 is Python's community style guide. The rules you will use every day:

- \`snake_case\` for functions, variables and modules; \`PascalCase\` for classes; \`UPPER_SNAKE\` for constants.
- 4 spaces per indent level, never tabs mixed with spaces.
- Imports at the top, grouped: standard library, third party, your own, separated by blank lines.
- Two blank lines between top-level functions, one between methods.
- Spaces around operators (\`x = a + b\`), none inside brackets (\`f(x)\`, not \`f( x )\`), none around \`=\` in keyword arguments (\`f(x=1)\`).
- Compare to \`None\` with \`is\`, not \`==\`. Prefer \`if items:\` over \`if len(items) > 0:\`.
- Names should say what a thing *is*: \`paid_orders\`, not \`lst2\`.

You do not have to remember these. **ruff** is a very fast linter and formatter written in Rust that checks them for you. Locally you run:

\`\`\`bash
uv add --dev ruff          # or: pip install ruff
ruff check .               # report problems (unused imports, undefined names, style)
ruff check . --fix         # auto-fix the safe ones
ruff format .              # reformat code consistently, like black
\`\`\`

Run \`ruff\` in your editor on save and in CI (continuous integration, the server that runs checks on every push) so style is never debated in code review. A formatter ends those arguments; the team agrees once and the tool enforces it.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-m5-l3-q1',
          prompt: 'Which names follow PEP 8?',
          options: [
            '`def LoadOrders():` and `class order_row:`',
            '`def load_orders():` and `class OrderRow:`',
            '`def loadOrders():` and `class orderRow:`',
            '`def Load_Orders():` and `class Order_Row:`',
          ],
          answer: 1,
          explanation: 'Functions and variables are `snake_case`; classes are `PascalCase`. The other options mix up the two conventions.',
          tags: ['python-style'],
        },
        {
          kind: 'fill',
          id: 'p2-m5-l3-q2',
          prompt: 'The tool `ruff` can both lint (`ruff check`) and ___ (`ruff format`) code.',
          answers: [['format', 'reformat']],
          explanation: '`ruff format` rewrites layout consistently, like black; `ruff check` reports problems such as unused imports.',
          tags: ['python-style'],
        },
      ],
    },
    {
      type: 'text',
      md: md`## Docstrings: document the contract

A **docstring** is a string literal placed first in a function, class or module. Tools and editors show it on hover and \`help(fn)\` prints it. A good docstring answers what a caller needs without reading the body:

\`\`\`python
def parse_amount(raw: str) -> float | None:
    """Convert a raw CSV amount to a float.

    Args:
        raw: Text such as "120.50". Surrounding whitespace is ignored.

    Returns:
        The amount, or None when the text is not a valid number.
    """
    try:
        return float(raw.strip())
    except ValueError:
        return None
\`\`\`

What to write: the **purpose in one line**, units and formats the type hints cannot express ("amount in EUR, two decimals"), what is returned for edge cases, and which exceptions can be raised. What *not* to write: a line-by-line narration (\`# add one to i\`). Comments explain **why** something surprising is done ("the API returns cents, not euros"); the code already says what.

Type hints (from the typing lesson) and docstrings complement each other: hints are checked by tools, docstrings carry meaning.

## The shape of a small ETL script

ETL means **Extract, Transform, Load**: read data from a source, change it, write it to a destination. A well-shaped script keeps those three apart:

\`\`\`mermaid
flowchart LR
    A[extract: read rows from CSV] --> B[transform: pure functions]
    B --> C[load: write clean CSV]
    B --> D[rejects: bad rows with a reason]
    M[main: wires the steps, logs counts] --> A
\`\`\`

The rules that make it testable:

- **Transform functions are pure**: they take values and return values; no file reads, no printing, no global state. \`clean_row(row)\` can be tested with a dict.
- **I/O lives at the edges**: \`extract(path)\` yields rows, \`load(rows, path)\` writes them. They are thin and boring.
- **\`main()\` wires them together** and is the only place that knows paths and logs a summary.
- **Guard the entry point** with \`if __name__ == "__main__":\` so importing the module (as a test does) does not run the job.
- **Bad rows are data, not exceptions that kill the run**: collect them with a reason and report the count, so a single typo does not stop 10 million good rows, and nothing is silently dropped.

\`\`\`python
def main(argv: list[str] | None = None) -> int:
    rows = extract("data/orders.csv")
    good, rejects = transform(rows)
    load(good, "out/orders_clean.csv")
    logging.info("loaded=%d rejected=%d", len(good), len(rejects))
    return 0 if good else 1      # exit code lets schedulers detect failure

if __name__ == "__main__":
    raise SystemExit(main())
\`\`\`

**When not to over-structure:** a 15-line one-off analysis does not need classes and layers. The structure pays off the moment a script is scheduled, shared or tested.`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Work at import time',
      md: md`A script that reads files and writes output at the top level runs the moment anything imports it, including your test runner. Put work inside functions and guard the entry point with \`if __name__ == "__main__":\`.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'truefalse',
          id: 'p2-m5-l3-q3',
          prompt: 'A pure transform function should read its input from a file path so it is self-contained.',
          answer: false,
          explanation: 'Pure functions take values and return values. Reading files is I/O and belongs at the edges, so the transform can be tested with a plain dict or list.',
          tags: ['python-etl', 'python-testing'],
        },
        {
          kind: 'mcq',
          id: 'p2-m5-l3-q4',
          prompt: 'What does `if __name__ == "__main__":` protect against?',
          options: [
            'Syntax errors in the file',
            'The job running automatically when another module (or a test) imports the file',
            'Using global variables',
            'Missing type hints',
          ],
          answer: 1,
          explanation: '`__name__` equals `"__main__"` only when the file is run directly. On import it is the module name, so the guarded block is skipped.',
          tags: ['python-etl', 'python-modules'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-small-etl',
        title: 'Build a small ETL with rejects',
        difficulty: 'intermediate',
        tags: ['python-etl', 'python-style', 'python-files'],
        files: { 'data/orders.csv': ORDERS_CSV },
        prompt: md`Implement the three ETL steps for \`data/orders.csv\`:

- \`extract(path)\` returns a list of dict rows (use \`csv.DictReader\`, UTF-8).
- \`transform(rows)\` returns \`(good, rejects)\`. A row is **rejected** when \`customer\` is empty (reason \`"missing customer"\`), when \`amount\` is not a number (reason \`"bad amount"\`), or when \`status\` is not \`paid\` after lower-casing (reason \`"not paid"\`). Checks are applied in that order and the first failing one is the reason. Each reject is a dict \`{"order_id": ..., "reason": ...}\`. A good row becomes \`{"order_id", "customer" (lower-cased), "amount" (float)}\`.
- \`load(rows, path)\` writes the good rows to a CSV with header \`order_id,customer,amount\`, creating parent folders, and returns the number of rows written.

Then \`main()\` should wire them to \`out/orders_clean.csv\` and return the tuple \`(loaded, rejected)\` counts.`,
        starter: md`import csv
from pathlib import Path


def extract(path):
    pass


def transform(rows):
    pass


def load(rows, path):
    pass


def main():
    pass
`,
        hints: [
          'Open the file with `newline="", encoding="utf-8"` and pass it to `csv.DictReader`; `list(reader)` gives the rows.',
          'In transform, loop over rows and use `continue` after appending a reject, so only the first failing rule counts. Convert with `float(row["amount"])` inside `try/except ValueError`.',
          'In load use `Path(path).parent.mkdir(parents=True, exist_ok=True)` then `csv.DictWriter(f, fieldnames=["order_id","customer","amount"])`. `main` is `extract` → `transform` → `load` returning `(loaded, len(rejects))`.',
        ],
        solution: md`import csv
from pathlib import Path


def extract(path):
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def transform(rows):
    good, rejects = [], []
    for row in rows:
        oid = row["order_id"]
        customer = (row["customer"] or "").strip()
        if not customer:
            rejects.append({"order_id": oid, "reason": "missing customer"})
            continue
        try:
            amount = float(row["amount"])
        except ValueError:
            rejects.append({"order_id": oid, "reason": "bad amount"})
            continue
        if row["status"].strip().lower() != "paid":
            rejects.append({"order_id": oid, "reason": "not paid"})
            continue
        good.append({"order_id": oid, "customer": customer.lower(), "amount": amount})
    return good, rejects


def load(rows, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["order_id", "customer", "amount"])
        writer.writeheader()
        writer.writerows(rows)
    return len(rows)


def main():
    good, rejects = transform(extract("data/orders.csv"))
    loaded = load(good, "out/orders_clean.csv")
    return loaded, len(rejects)
`,
        solutionExplanation: md`Each step does one job. \`transform\` is pure: you can test it with a list of dicts and no files. Rejects carry a reason so nothing disappears silently, and the order of the checks is explicit (\`continue\` after the first failure). \`load\` creates the folder itself so the job works on a fresh machine. \`main\` only wires the steps together and reports counts, which is what a scheduler or log line needs.`,
        tests: [
          {
            name: 'extract reads all rows as dicts',
            code: md`rows = extract("data/orders.csv")
assert len(rows) == 6, f"expected 6 rows, got {len(rows)}"
assert rows[0]["order_id"] == "ORD-1", f"first row: {rows[0]}"`,
          },
          {
            name: 'transform splits good rows and rejects with reasons',
            code: md`good, rejects = transform(extract("data/orders.csv"))
assert [g["order_id"] for g in good] == ["ORD-1", "ORD-2", "ORD-6"], f"good: {good}"
assert good[1]["customer"] == "ben@example.com", "customer must be lower-cased"
assert good[0]["amount"] == 120.5 and isinstance(good[0]["amount"], float), "amount must be a float"
assert rejects == [
    {"order_id": "ORD-3", "reason": "missing customer"},
    {"order_id": "ORD-4", "reason": "bad amount"},
    {"order_id": "ORD-5", "reason": "not paid"},
], f"rejects: {rejects}"`,
          },
          {
            name: 'transform is pure (does not modify its input)',
            code: md`rows = [{"order_id": "X", "customer": "A@B.C", "amount": "1", "status": "PAID"}]
before = [dict(r) for r in rows]
transform(rows)
assert rows == before, "transform must not mutate the input rows"`,
          },
          {
            name: 'load writes the CSV and main wires everything',
            code: md`n = load([{"order_id": "A", "customer": "x", "amount": 1.5}], "out/deep/t.csv")
assert n == 1, f"load must return the row count, got {n}"
text = Path("out/deep/t.csv").read_text(encoding="utf-8").splitlines()
assert text[0] == "order_id,customer,amount", f"header: {text[0]}"
assert text[1] == "A,x,1.5", f"row: {text[1]}"
assert main() == (3, 3), f"main() returned {main()}"
assert len(Path("out/orders_clean.csv").read_text().splitlines()) == 4, "header + 3 rows expected"`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Mixing reading, business rules and writing in one long function that cannot be tested without real files.',
    'Running the job at import time instead of behind `if __name__ == "__main__":`.',
    'Docstrings that restate the code ("loops over rows") instead of the contract (inputs, outputs, errors).',
    'Silently dropping bad rows; always count and report rejects with a reason.',
    'Arguing style by hand instead of letting `ruff format` decide.',
  ],
  troubleshooting: [
    {
      problem: '`ruff: command not found`',
      fix: 'Install it into your project environment (`uv add --dev ruff` or `pip install ruff`) and run it via `uv run ruff check .` so the right environment is used.',
    },
    {
      problem: 'Importing my script in a test starts the whole job',
      fix: 'Move top-level work into `main()` and guard the call with `if __name__ == "__main__":`.',
    },
  ],
  references: [
    { title: 'PEP 8 — Style Guide for Python Code', url: 'https://peps.python.org/pep-0008/', publisher: 'Python Software Foundation' },
    { title: 'PEP 257 — Docstring Conventions', url: 'https://peps.python.org/pep-0257/', publisher: 'Python Software Foundation' },
    { title: 'Ruff documentation', url: 'https://docs.astral.sh/ruff/', publisher: 'Astral' },
    { title: '__main__ — Top-level code environment', url: 'https://docs.python.org/3/library/__main__.html', publisher: 'Python Software Foundation' },
  ],
};
