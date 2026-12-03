import type { Lesson } from '../../types';
import { md } from './md';

const PY_DOCS = 'Python Software Foundation';
const PYTEST_DOCS = 'pytest Development Team';
const STRUCTLOG_DOCS = 'structlog';

const BUGGY_ORDERS_CSV = [
  'order_id,order_ts,customer_id,amount,currency,status',
  'ORD-501,2026-03-01T10:15:00Z,C-10,120.50,EUR,paid',
  'ORD-502,2026-03-01T11:20:00Z,C-11,45.00,eur,PAID',
  'ORD-503,2026-03-01T12:05:00Z,C-10,9.50,EUR,paid',
  'ORD-504,2026-03-01T14:30:00Z,C-12,-25.00,EUR,refunded',
  'ORD-505,2026-03-01T15:00:00Z,C-13,80.00,USD,paid',
  'ORD-506,2026-03-02T00:10:00Z,C-10,200.00,EUR,paid',
  'ORD-507,2026-03-02T01:45:00Z,C-14,15.00,EUR,cancelled',
  'ORD-508,2026-03-02T09:00:00Z,C-11,100.00,EUR,paid',
  'ORD-508,2026-03-02T09:00:00Z,C-11,100.00,EUR,paid',
  '',
].join('\n');

/* =========================================================================
 * Lesson 1: Testing Data Code — assert, pytest, Fixtures and Mocking
 * ========================================================================= */

export const lessonTesting: Lesson = {
  id: 'p2-testing-pytest-asserts',
  title: 'Testing Data Code: assert, pytest, Fixtures and Mocking',
  summary:
    'Catch silent data bugs before they reach dashboards using plain assert checks in the browser and pytest fixtures, parametrization and mocks locally.',
  minutes: 65,
  tier: 'local',
  objectives: [
    'Explain why untested data transformations fail silently and choose which logic deserves unit tests',
    'Write self-contained Arrange–Act–Assert tests with plain Python assert statements and informative failure messages',
    'Set up and run pytest with coverage locally on macOS (Apple Silicon) and Linux (including 8 GB laptops)',
    'Use pytest parametrize, fixtures (tmp_path), pytest.raises and mocks to test edge cases without touching live APIs or databases',
  ],
  blocks: [
    {
      type: 'text',
      md: md`## Why data pipelines need automated tests

A web button that crashes is obvious within seconds. A data pipeline bug is far more dangerous: the script exits with code \`0\`, Airflow turns green, and the revenue dashboard quietly overcounts European sales by 14 % for three weeks until Finance spots the discrepancy during month-end close.

At **Kestrel Goods**, a teammate once changed a currency normaliser so \`"eur"\` worked alongside \`"EUR"\`. They tested it manually on one sample order in the terminal and shipped it. Nobody noticed that the change broke orders with \`amount = 0.00\` (promotional vouchers), turning them into \`None\` and crashing the downstream billing export at 02:00 on a Sunday.

Automated tests turn "I ran it once and it looked okay" into a **repeatable safety net** that runs in under a second every time you touch the code.

### When NOT to write a unit test

Good engineers do not chase 100 % test coverage blindly. Skip tests that:

- **Test Python or a library itself** — you do not need to verify that \`str.strip()\` removes spaces or that \`json.loads()\` parses JSON. Test *your* rules and edge cases.
- **Hit live production APIs or databases** — network calls are slow, flaky, and can mutate real data or burn rate limits. Mock external boundaries in unit tests, and run integration tests against local files or ephemeral test containers.
- **Mirror the implementation line-by-line** — if renaming a private helper breaks 12 tests even though the output is identical, your tests are too tightly coupled. Test **observable inputs and outputs**.

## Starting simple: plain \`assert\` and Arrange–Act–Assert

Every Python test framework is built on one humble built-in statement: \`assert\`.

\`\`\`python
assert condition, "optional message explaining what went wrong"
\`\`\`

If \`condition\` is truthy, Python does nothing and moves on. If \`condition\` is falsy, Python raises \`AssertionError\` with your message.

> **Browser vs. local testing:** Inside this academy's browser runner (Pyodide), \`pytest\` is not installed by default — you write plain \`test_*()\` functions using \`assert\` (the exact same assertions \`pytest\` runs!). Locally on your laptop, \`pytest\` discovers every \`test_*.py\` file and \`test_*()\` function automatically, runs them all, reports every failure in one pass, and prints rich diffs showing the exact values that disagreed.

Notice the **Arrange–Act–Assert** structure in a clean unit test:

\`\`\`python
def normalize_sku(raw: str) -> str:
    cleaned = raw.strip().upper()
    if not cleaned:
        raise ValueError("SKU cannot be empty")
    return cleaned


def test_normalize_sku_trims_and_uppercases():
    # Arrange: set up the input
    raw = "  mug-01 \n"
    # Act: call the function under test
    result = normalize_sku(raw)
    # Assert: check the exact contract
    assert result == "MUG-01", f"expected 'MUG-01', got {result!r}"


def test_normalize_sku_rejects_blank():
    try:
        normalize_sku("   ")
    except ValueError:
        pass
    else:
        raise AssertionError("blank SKU should raise ValueError")
\`\`\`

### What to test in data engineering code

Most data bugs live at the boundaries, not the happy path. Whenever you write a transformation function, walk through this checklist:

| Category | Examples to test |
| --- | --- |
| **Happy path** | Normal order, clean strings, positive amount |
| **Empty & null** | Empty list \`[]\`, empty file (header only), \`None\`, \`""\`, whitespace-only \`"   "\` |
| **Boundary values** | \`0\`, \`-0.01\`, exact discount threshold (\`50.00\` vs \`49.99\`), midnight UTC |
| **Dirty text** | Mixed case (\`"eur"\`, \`"Paid"\`), extra spaces, commas in numbers, UTF-8 accents |
| **Duplicates & ordering** | Repeated \`order_id\`, out-of-order timestamps, stable tie-breaking |
| **Invalid input** | Corrupt amount \`"N/A"\`, unknown currency, missing required key → raises expected error or routes to rejects |

\`\`\`mermaid
flowchart LR
    U["Unit Tests (fast, pure Python)"] -->|"milliseconds, run on every save"| C["Contract & File Tests (tmp_path fixtures)"]
    C -->|"seconds, run before commit"| I["Mocked Boundary Tests (fake API / DB responses)"]
    I -->|"CI / pre-merge"| E["End-to-End Smoke Test (sample dataset)"]
\`\`\``,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Never use assert for runtime data validation in production',
      md: md`Python removes all \`assert\` statements when run with the optimise flag (\`python -O\`). Use \`assert\` inside **tests** (and internal programmer invariants). For validating untrusted input data in production code, always use explicit \`if ...: raise ValueError(...)\` checks.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-test-boundary',
          prompt:
            'You wrote a function `apply_tier_discount(amount)` that gives 10 % off when `amount >= 100.0`. Which test case catches an accidental `>` instead of `>=` bug?',
          options: [
            'amount = 150.0 (expects 135.0)',
            'amount = 100.0 (expects 90.0)',
            'amount = 50.0 (expects 50.0)',
            'amount = 0.0 (expects 0.0)',
          ],
          answer: 1,
          explanation:
            'Only the exact boundary `100.0` distinguishes `>= 100.0` (discounted to `90.0`) from `> 100.0` (unchanged `100.0`). Both `150.0` and `50.0` behave identically under either operator.',
          tags: ['python-testing'],
        },
        {
          kind: 'truefalse',
          id: 'p2-q-assert-prod',
          prompt:
            'It is safe to rely on `assert amount > 0` inside production ETL code to reject negative rows from partner CSVs.',
          answer: false,
          explanation:
            'Running Python with `-O` strips all `assert` statements, silently disabling validation. Always raise an explicit exception (`ValueError`) or route bad records to a dead-letter/reject list in production code.',
          tags: ['python-testing'],
        },
      ],
    },
    {
      type: 'text',
      md: md`## Scaling up locally with \`pytest\`

Writing \`if __name__ == "__main__": test_a(); test_b()\` works for one file, but breaks down quickly: the first failing \`assert\` stops the whole script, you cannot see which other tests failed, and setting up temporary files gets repetitive.

**\`pytest\`** is the Python standard for testing data pipelines. You write plain \`assert\` statements — no verbose \`self.assertEqual\` boilerplate — and \`pytest\` handles discovery, isolation, rich diff output, fixtures, and coverage.

### Local setup (macOS Apple Silicon & Linux 8 GB laptop)

\`pytest\` is pure Python, tiny (~5 MB installed), uses virtually no RAM (well under 80 MB even on medium suites), and costs nothing. Add it as a **development dependency** (so production containers stay slim):

**macOS (Apple Silicon) & Linux (Ubuntu / Debian):**

\`\`\`bash
# Inside your project folder (already initialised with uv init)
uv add --dev pytest pytest-cov

# Run the entire test suite with verbose output
uv run pytest -v

# Run a single file or one test by name substring
uv run pytest tests/test_orders.py -k "discount"

# Measure which lines of src/ your tests actually execute
uv run pytest --cov=src --cov-report=term-missing
\`\`\`

If you are using standard \`venv\` + \`pip\` instead of \`uv\`:

\`\`\`bash
python3 -m venv .venv
source .venv/bin/activate
pip install pytest pytest-cov
pytest -v
\`\`\`

> **Hardware note:** On an 8 GB Ryzen 3 Linux laptop or a 16 GB MacBook Air, \`uv run pytest\` starts in ~0.2 seconds and finishes hundreds of unit tests in under 2 seconds. Keep test fixture CSVs small (5–50 rows) so the suite stays instant.

### Three \`pytest\` features every data engineer uses daily

#### 1. \`@pytest.mark.parametrize\` — test many edge cases cleanly

Instead of copy-pasting five near-identical test functions, declare a table of \`(input, expected)\` cases. Each row runs as an independent test case so one failure does not hide the others:

\`\`\`python
import pytest
from kestrel.clean import is_valid_order_id

@pytest.mark.parametrize(
    "raw_id,expected",
    [
        ("ORD-1001", True),
        ("ORD-0", True),
        ("ord-1001", False),   # wrong case
        ("", False),           # empty
        ("INV-1001", False),   # wrong prefix
        ("ORD-12A", False),    # non-digits
    ],
)
def test_order_id_validation(raw_id: str, expected: bool) -> None:
    assert is_valid_order_id(raw_id) is expected
\`\`\`

#### 2. Fixtures & \`tmp_path\` — clean, isolated test files

A **fixture** is a reusable setup function decorated with \`@pytest.fixture\`. Even better, \`pytest\` ships with a built-in \`tmp_path\` fixture: a fresh, unique \`pathlib.Path\` directory created for each test and cleaned up automatically. Never write test files into your repo directory or hard-code \`/tmp/test.csv\` (parallel tests would collide!).

\`\`\`python
from pathlib import Path
import pytest
from kestrel.extract import load_orders

@pytest.fixture
def sample_orders_csv(tmp_path: Path) -> Path:
    path = tmp_path / "orders.csv"
    path.write_text(
        "order_id,amount,status\\n"
        "ORD-1,25.00,paid\\n"
        "ORD-2,-5.00,refunded\\n",
        encoding="utf-8",
    )
    return path

def test_load_orders_skips_refunds(sample_orders_csv: Path) -> None:
    rows = load_orders(sample_orders_csv)
    assert len(rows) == 1
    assert rows[0]["order_id"] == "ORD-1"
\`\`\`

#### 3. \`pytest.raises\` and mocking external boundaries

To verify error handling cleanly, use \`with pytest.raises(ValueError, match="..."):\`. And to test an HTTP extractor or clock-dependent function without making real network calls, replace the dependency using \`monkeypatch\` or \`unittest.mock.patch\` (or even better, **dependency injection**: pass a \`fetch_page\` function as a parameter, just as we did in Module 3!).

\`\`\`python
from unittest.mock import Mock
import pytest

def test_fetch_raises_on_500(monkeypatch):
    fake_response = Mock(status_code=500)
    fake_response.raise_for_status.side_effect = RuntimeError("HTTP 500")
    monkeypatch.setattr("kestrel.api.requests.get", lambda *a, **kw: fake_response)

    with pytest.raises(RuntimeError, match="500"):
        fetch_orders_page("https://api.kestrel.example/orders")
\`\`\`

### How a data team uses this at work

At Kestrel Goods, every pull request triggers GitHub Actions to run \`uv run pytest --cov=src\` on a small synthetic dataset checked into \`tests/fixtures/\`. A pure transformation function (currency conversion, tax calculation, deduplication) is tested in 20 milliseconds with parametrized edge cases; file readers are tested against \`tmp_path\`; API clients are tested by injecting fake page functions that simulate 429 rate limits and pagination cursors. When a real partner file breaks production, the engineer first writes a **regression test** containing that exact broken row, watches it fail, fixes the code, and watches it pass — guaranteeing that specific bug can never return.`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Prefer dependency injection over heavy mocking',
      md: md`If a function accepts a \`path: Path\` or a \`fetch_fn: Callable\` as an argument instead of hard-coding \`requests.get(...)\` inside a 60-line function, testing it takes 3 lines of plain Python — no complex \`monkeypatch\` paths to break when you rename a module.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-pytest-fixture',
          prompt:
            'Why should file-based pytest tests use the built-in `tmp_path` fixture instead of writing to `"test_output.csv"` in the repository folder?',
          options: [
            '`tmp_path` compresses CSV files automatically',
            'Each test gets an isolated `Path` directory that is cleaned up automatically, preventing tests from polluting Git or clashing with each other',
            '`pathlib.Path` only works inside `tmp_path`',
            '`pytest` refuses to run if a test creates files outside `tmp_path`',
          ],
          answer: 1,
          explanation:
            '`tmp_path` gives every test invocation its own clean temporary `Path` directory, preventing state leakage between tests and keeping the Git working tree clean.',
          tags: ['python-pytest', 'python-testing'],
        },
        {
          kind: 'fill',
          id: 'p2-q-pytest-parametrize',
          prompt:
            'To run one pytest test function across a table of multiple input/expected pairs as separate test cases, decorate it with `@pytest.mark.___`.',
          answers: [['parametrize']],
          explanation:
            '`@pytest.mark.parametrize("arg1,arg2", [...])` generates one test case per tuple (note the spelling without an extra "e": `parametrize`).',
          tags: ['python-pytest', 'python-testing'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-write-pipeline-tests',
        title: 'Write a bug-catching test suite for a pricing rule',
        difficulty: 'intermediate',
        tags: ['python-testing', 'python-assert'],
        prompt: md`In data engineering, a test suite is only valuable if it **passes** on a correct implementation and **fails** when a subtle bug is introduced.

Below is the contract for Kestrel's \`net_order_total(amount, discount_pct, tax_rate=0.20)\` function:

1. \`amount\` must be \`>= 0\` (otherwise raise \`ValueError\`).
2. \`discount_pct\` must be between \`0\` and \`100\` inclusive (otherwise raise \`ValueError\`).
3. Apply the discount first: \`discounted = amount * (1 - discount_pct / 100)\`.
4. Apply tax to the discounted subtotal: \`total = discounted * (1 + tax_rate)\`.
5. Return \`round(total, 2)\`.

Write a test function \`run_suite(fn)\` that accepts **any** implementation \`fn(amount, discount_pct, tax_rate=0.20)\` and uses \`assert\` statements (and \`try/except ValueError\`) to verify all five rules above.

Your \`run_suite\` will be graded by running it against:
- the **correct** reference implementation (your suite must pass without raising), AND
- **five buggy variants** (wrong order of tax vs rounding/discount, off-by-one boundary on \`discount_pct=100\` or \`amount=0\`, missing \`ValueError\` on negative amount, missing \`ValueError\` on \`discount_pct > 100\`, and broken custom \`tax_rate\`). Your suite must catch **every** buggy variant with an \`AssertionError\`!`,
        starter: md`def net_order_total(amount, discount_pct, tax_rate=0.20):
    """Reference implementation for local sanity-checking."""
    if amount < 0:
        raise ValueError("amount must be non-negative")
    if not (0 <= discount_pct <= 100):
        raise ValueError("discount_pct must be between 0 and 100")
    discounted = amount * (1 - discount_pct / 100)
    return round(discounted * (1 + tax_rate), 2)


def run_suite(fn):
    # TODO: write assert-based checks that pass on a correct fn
    # and raise AssertionError on buggy implementations!
    assert fn(100.0, 0) == 120.0, "basic tax calculation failed"


run_suite(net_order_total)
print("Suite passed on reference implementation!")
`,
        hints: [
          'Think about every boundary in the spec: `amount == 0`, `discount_pct == 0`, `discount_pct == 100`, a non-zero discount with default tax (e.g. `fn(100.0, 10)` → `108.0`), a custom `tax_rate` (e.g. `fn(100.0, 20, tax_rate=0.0)` → `80.0`), and a value requiring rounding to 2 decimals (e.g. `fn(19.99, 15, 0.0825)` → `18.39`).',
          'To check that invalid inputs raise `ValueError`, wrap the call in `try: fn(-1.0, 0)` / `except ValueError: pass` / `else: raise AssertionError("negative amount must raise ValueError")`. Do the same for `discount_pct < 0` and `discount_pct > 100`.',
          'Also make sure valid boundaries do NOT raise: `assert fn(0.0, 0) == 0.0` and `assert fn(50.0, 100) == 0.0` catch buggy strict `< 100` or `<= 0` checks!',
        ],
        solution: md`def net_order_total(amount, discount_pct, tax_rate=0.20):
    """Reference implementation for local sanity-checking."""
    if amount < 0:
        raise ValueError("amount must be non-negative")
    if not (0 <= discount_pct <= 100):
        raise ValueError("discount_pct must be between 0 and 100")
    discounted = amount * (1 - discount_pct / 100)
    return round(discounted * (1 + tax_rate), 2)


def _assert_raises_value_error(fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except ValueError:
        return
    raise AssertionError(f"Expected ValueError for args={args}, kwargs={kwargs}")


def run_suite(fn):
    # 1. Happy path with default tax rate (20%) and discount
    assert fn(100.0, 10) == 108.0, f"expected 108.0, got {fn(100.0, 10)}"
    assert fn(100.0, 0) == 120.0, f"expected 120.0, got {fn(100.0, 0)}"

    # 2. Custom tax_rate parameter and rounding to 2 decimals
    assert fn(100.0, 20, tax_rate=0.0) == 80.0, "custom tax_rate=0.0 failed"
    assert fn(19.99, 15, 0.0825) == 18.39, "rounding to 2 decimals failed"

    # 3. Valid boundary values (must NOT raise)
    assert fn(0.0, 0) == 0.0, "amount=0.0 should be allowed"
    assert fn(50.0, 100) == 0.0, "discount_pct=100 should give 0.0"

    # 4. Invalid inputs must raise ValueError
    _assert_raises_value_error(fn, -0.01, 10)
    _assert_raises_value_error(fn, 100.0, -5)
    _assert_raises_value_error(fn, 100.0, 100.01)


run_suite(net_order_total)
print("Suite passed on reference implementation!")
`,
        solutionExplanation: md`This exercise demonstrates **mutation testing** — the gold standard for measuring whether your tests actually protect you.

- Checking \`fn(100.0, 10) == 108.0\` catches formulas that apply discount incorrectly (for example, adding tax before subtracting the raw discount percentage instead of applying the percentage to the subtotal).
- Checking \`fn(19.99, 15, 0.0825) == 18.39\` verifies both custom \`tax_rate\` handling and 2-decimal rounding.
- Checking \`fn(0.0, 0) == 0.0\` and \`fn(50.0, 100) == 0.0\` catches off-by-one validation bugs (\`amount <= 0\` or \`discount_pct >= 100\`).
- Helper \`_assert_raises_value_error\` is the exact pattern \`pytest.raises(ValueError)\` gives you locally: if no \`ValueError\` is raised, it explicitly fails with \`AssertionError\`.`,
        tests: [
          {
            name: 'passes on a correct reference implementation',
            code: md`def _good(amount, discount_pct, tax_rate=0.20):
    if amount < 0:
        raise ValueError("negative amount")
    if not (0 <= discount_pct <= 100):
        raise ValueError("bad discount")
    return round(amount * (1 - discount_pct / 100) * (1 + tax_rate), 2)

run_suite(_good)`,
          },
          {
            name: 'catches wrong discount/tax math or missing rounding',
            code: md`def _bug_math(amount, discount_pct, tax_rate=0.20):
    if amount < 0 or not (0 <= discount_pct <= 100):
        raise ValueError("invalid")
    return round(amount * (1 + tax_rate) - discount_pct, 2)

def _bug_no_round(amount, discount_pct, tax_rate=0.20):
    if amount < 0 or not (0 <= discount_pct <= 100):
        raise ValueError("invalid")
    return amount * (1 - discount_pct / 100) * (1 + tax_rate)

for name, buggy in [("wrong discount formula", _bug_math), ("missing round()", _bug_no_round)]:
    try:
        run_suite(buggy)
    except AssertionError:
        pass
    else:
        raise AssertionError(f"Your test suite did not catch: {name}")`,
          },
          {
            name: 'catches ignored custom tax_rate',
            code: md`def _bug_hardcoded_tax(amount, discount_pct, tax_rate=0.20):
    if amount < 0 or not (0 <= discount_pct <= 100):
        raise ValueError("invalid")
    return round(amount * (1 - discount_pct / 100) * 1.20, 2)

try:
    run_suite(_bug_hardcoded_tax)
except AssertionError:
    pass
else:
    raise AssertionError("Your test suite did not test a non-default tax_rate")`,
          },
          {
            name: 'catches missing ValueError on negative amount or discount > 100',
            code: md`def _bug_allow_neg(amount, discount_pct, tax_rate=0.20):
    if not (0 <= discount_pct <= 100):
        raise ValueError("invalid")
    return round(amount * (1 - discount_pct / 100) * (1 + tax_rate), 2)

def _bug_allow_over100(amount, discount_pct, tax_rate=0.20):
    if amount < 0 or discount_pct < 0:
        raise ValueError("invalid")
    return round(amount * (1 - discount_pct / 100) * (1 + tax_rate), 2)

for name, buggy in [("negative amount not rejected", _bug_allow_neg), ("discount > 100 not rejected", _bug_allow_over100)]:
    try:
        run_suite(buggy)
    except AssertionError:
        pass
    else:
        raise AssertionError(f"Your test suite did not catch: {name}")`,
          },
          {
            name: 'catches broken valid boundaries (amount=0 or discount_pct=100)',
            code: md`def _bug_reject_zero(amount, discount_pct, tax_rate=0.20):
    if amount <= 0 or not (0 <= discount_pct <= 100):
        raise ValueError("invalid")
    return round(amount * (1 - discount_pct / 100) * (1 + tax_rate), 2)

def _bug_reject_100(amount, discount_pct, tax_rate=0.20):
    if amount < 0 or not (0 <= discount_pct < 100):
        raise ValueError("invalid")
    return round(amount * (1 - discount_pct / 100) * (1 + tax_rate), 2)

for name, buggy in [("amount=0 wrongly rejected", _bug_reject_zero), ("discount_pct=100 wrongly rejected", _bug_reject_100)]:
    try:
        run_suite(buggy)
    except (AssertionError, ValueError):
        pass
    else:
        raise AssertionError(f"Your test suite did not exercise boundary: {name}")`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Writing tests that only check the happy path and skip empty inputs, zero/negative values, and exact boundary thresholds.',
    'Using `assert` inside production validation logic instead of `if ...: raise ValueError(...)`.',
    'Hard-coding real file paths in the repo instead of using pytest `tmp_path`, causing dirty Git diffs and flaky runs.',
    'Making real HTTP or database calls inside unit tests instead of injecting fake functions or fixtures.',
    'Writing tests without helpful failure messages (or hiding failures behind bare `try/except`).',
  ],
  troubleshooting: [
    {
      problem: 'pytest says "collected 0 items"',
      fix: 'pytest only discovers files named `test_*.py` (or `*_test.py`) and functions starting with `test_`. Rename the file or function and re-run `uv run pytest`.',
    },
    {
      problem: 'ModuleNotFoundError when running pytest on a src/ layout',
      fix: 'Run `uv run pytest` (which uses the project virtualenv) or install your package in editable mode (`uv pip install -e .`). Also make sure `pythonpath = ["src"]` is set in `[tool.pytest.ini_options]` if you do not install the package.',
    },
    {
      problem: 'Floating-point assertion fails: 0.30000000000000004 != 0.3',
      fix: 'Use `pytest.approx(0.3)` locally, or `round(val, 2)` / `math.isclose(val, 0.3)` in plain Python asserts.',
    },
  ],
  references: [
    { title: 'pytest Documentation', url: 'https://docs.pytest.org/en/stable/', publisher: PYTEST_DOCS },
    { title: 'pytest: Fixtures and tmp_path', url: 'https://docs.pytest.org/en/stable/how-to/tmp_path.html', publisher: PYTEST_DOCS },
    { title: 'pytest: Parametrizing tests', url: 'https://docs.pytest.org/en/stable/how-to/parametrize.html', publisher: PYTEST_DOCS },
    { title: 'Python unittest.mock', url: 'https://docs.python.org/3/library/unittest.mock.html', publisher: PY_DOCS },
  ],
};

/* =========================================================================
 * Lesson 2: Debugging Strategies and Structured Logging
 * ========================================================================= */

export const lessonDebuggingLogging: Lesson = {
  id: 'p2-debugging-logging',
  title: 'Debugging Strategies and Structured Logging',
  summary:
    'Replace guesswork and stray print statements with systematic debugging, Python logging levels, exception tracebacks and machine-readable JSON logs.',
  minutes: 60,
  tier: 'browser',
  objectives: [
    'Apply a systematic debugging workflow: read tracebacks bottom-to-top, isolate a minimal failing input, and verify hypotheses',
    'Use Python’s logging module with proper levels (DEBUG through CRITICAL), module-scoped loggers, and logger.exception',
    'Explain why print() fails in scheduled production pipelines and emit structured JSON logs with run context',
    'Diagnose and fix common data-pipeline bugs without introducing regressions',
  ],
  blocks: [
    {
      type: 'text',
      md: md`## Why random edits and \`print()\` fail in production

When a scheduled job crashes at 03:15 a.m., you are not sitting in front of an interactive terminal. All you have is the log output from that run.

Compare what happens when a script uses \`print()\` versus structured logging:

\`\`\`text
# Unstructured print() output — almost useless at 3 a.m.
starting job
loaded rows
bad row skipped
done
\`\`\`

Which run was this? When did it start? How many rows were loaded? *Which* row was skipped and *why*? Did the job succeed or partially fail? Can Datadog, CloudWatch, or \`jq\` alert when rejected rows exceed 5 %? No — it is just flat prose.

Now compare a **structured JSON log** from the same job:

\`\`\`json
{"ts": "2026-03-02T03:15:01Z", "level": "WARNING", "logger": "kestrel.orders", "run_id": "run-8492", "event": "row_rejected", "order_id": "ORD-504", "reason": "negative_amount"}
{"ts": "2026-03-02T03:15:04Z", "level": "INFO", "logger": "kestrel.orders", "run_id": "run-8492", "event": "batch_complete", "rows_read": 12480, "rows_loaded": 12477, "rows_rejected": 3, "duration_ms": 2840}
\`\`\`

Every field is machine-parseable. Operations teams can filter \`level == "ERROR"\`, chart \`rows_rejected\` over time, or trace every line belonging to \`run_id == "run-8492"\`.

## A systematic debugging workflow

Before you change a single line of broken code, stop guessing and follow four repeatable steps:

1. **Read the traceback from bottom to top.** The *last* line tells you the exception type and message (e.g., \`KeyError: 'order_date'\`). Move upward until you hit the **first frame in your own code** — that is where the unexpected value crossed your boundary.
2. **Build a minimal reproduction.** Shrink a 500,000-row CSV down to the **3 rows** that still trigger the bug. If you can reproduce the failure in 0.1 seconds, you can fix it in minutes instead of hours.
3. **Inspect, do not assume.** Check both the *value* and the *type* (\`repr(x), type(x)\`). Classic surprises: \`"100"\` (string) compared to \`"20"\` (string) says \`"100" < "20"\` is \`True\`! Trailing spaces (\`"paid "\` != \`"paid"\`) disappear in \`print(x)\` but jump out in \`repr(x)\`.
4. **Bisect the pipeline.** If extract → clean → aggregate produces the wrong total, check the output right after *extract*, then right after *clean*. In two checks you know which stage owns the bug.

\`\`\`mermaid
flowchart TD
    F["Pipeline fails or wrong numbers"] --> T["1. Read traceback bottom-to-top"]
    T --> R["2. Shrink to 3-row minimal repro"]
    R --> B["3. Bisect stages (extract / transform / load)"]
    B --> H["4. Inspect repr() + type() or step in pdb"]
    H --> X["5. Write a regression test, then fix"]
\`\`\`

### Interactive debugging locally: \`breakpoint()\` and \`pdb\`

When inspecting a tricky bug locally (macOS or Linux), insert \`breakpoint()\` on the suspicious line and run your script in the terminal. Python pauses right there in the built-in debugger \`pdb\`:

| \`pdb\` command | What it does |
| --- | --- |
| \`n\` (next) | Execute the current line and move to the next line in this function |
| \`s\` (step) | Step *into* a function call on the current line |
| \`c\` (continue) | Resume until the next breakpoint or end of script |
| \`p expr\` | Print the value of any Python expression (e.g., \`p repr(row)\`) |
| \`ll\` (longlist) | Show the surrounding source code |
| \`q\` (quit) | Abort the debugging session |

(Do not leave \`breakpoint()\` in browser exercises or committed production code — linters like \`ruff\` flag stray breakpoints automatically.)`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'The silent exception trap: except Exception: pass',
      md: md`The single fastest way to turn a 5-minute bug into a 3-day outage is writing \`except Exception: pass\`. If you catch an error to skip a bad row, **always** catch the narrowest exception (\`ValueError\`, \`KeyError\`) and log the record ID and reason so the failure is visible.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-debug-traceback',
          prompt:
            'A script crashes with a 25-line Python traceback spanning your script and three standard-library files. Where should you look first?',
          options: [
            'Line 1 of the traceback',
            'The bottom line (exception type & message), then upward to the most recent frame in your own code',
            'Alphabetically by module name',
            'Only at the standard-library lines',
          ],
          answer: 1,
          explanation:
            'Python prints the oldest call at the top and the failure site + error message at the bottom. Reading from the bottom tells you *what* failed and points straight to the line in your code that triggered it.',
          tags: ['python-debugging'],
        },
        {
          kind: 'truefalse',
          id: 'p2-q-debug-repr',
          prompt:
            'Printing `repr(value)` is better than `print(value)` when debugging string bugs because `repr` reveals hidden quotes, whitespace, newlines, and non-string types.',
          answer: true,
          explanation:
            '`print("paid ")` and `print("paid")` look identical on screen, and `print(42)` looks identical to `print("42")`. `repr()` makes both differences obvious immediately: `\'paid \'` vs `\'paid\'`, and `42` vs `\'42\'`.',
          tags: ['python-debugging'],
        },
      ],
    },
    {
      type: 'text',
      md: md`## Python's \`logging\` module — built for production

Python's standard library includes \`logging\`, which separates **what happened** (your code emitting a log record) from **where and how it is formatted** (handlers and formatters configured once at the program's entrypoint).

### The five severity levels

| Level | Numeric | When a data engineer uses it |
| --- | --- | --- |
| \`DEBUG\` | 10 | Detailed diagnostics: individual URLs, chunk shapes, SQL parameters (off by default in prod) |
| \`INFO\` | 20 | Normal milestones: job started, 12,480 rows loaded, file written in 2.8 s |
| \`WARNING\` | 30 | Unexpected but recoverable: 3 malformed rows quarantined, API returned 429 and retried |
| \`ERROR\` | 40 | A task or partition failed and needs attention (always include context or traceback) |
| \`CRITICAL\` | 50 | Whole pipeline cannot continue (missing credentials, corrupted state store) |

### Three golden rules of Python logging

1. **Create one module-level logger per file with \`logging.getLogger(__name__)\`.** Never call \`logging.basicConfig()\` inside a library module — only the top-level entrypoint (\`cli.py\` / \`main()\`) configures handlers and log levels.
2. **Use lazy \`%s\` formatting (or structured fields), not f-strings inside \`logger.debug(...)\`.** \`logger.debug("Parsed %d rows from %s", n, path)\` skips string formatting completely when \`DEBUG\` is disabled — critical inside hot loops over millions of rows.
3. **Use \`logger.exception("...")\` inside an \`except\` block.** It logs at \`ERROR\` level and automatically attaches the full exception traceback (\`exc_info=True\`).

### Emitting structured JSON logs with the standard library

You do not need an external library to emit clean JSON logs. Subclass \`logging.Formatter\` and override \`format(self, record)\`:

\`\`\`python
import json
import logging
from datetime import datetime, timezone

class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        # Include any structured fields attached via extra={"fields": {...}}
        fields = getattr(record, "fields", None)
        if isinstance(fields, dict):
            payload.update(fields)
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload)
\`\`\`

And when you graduate to larger local or containerised projects, **\`structlog\`** (\`uv add structlog\`) builds on this exact idea with **context binding**:

\`\`\`python
import structlog

structlog.configure(
    processors=[
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.add_log_level,
        structlog.processors.JSONRenderer(),
    ]
)
log = structlog.get_logger().bind(pipeline_run_id="run-8492")
log.info("batch_processed", records_ingested=5000, duration_ms=1240)
\`\`\`

### When NOT to over-log

Never log once per row at \`INFO\` level on a 10-million-row job: you will drown your disk and burn cloud log-ingestion bills. Log **batch summaries** at \`INFO\`, **sampled or quarantined anomalies** at \`WARNING\`, and never log secrets (API keys, passwords, raw credit-card numbers, or personal PII like emails/addresses).`,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Never log secrets or PII',
      md: md`Log aggregators are readable by many engineers and retained for months. Never emit API tokens, database passwords, or customer emails/phone numbers in log messages — log opaque IDs (\`customer_id="C-10"\`) and counts instead.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-logging-level',
          prompt:
            'Your extraction script hits an HTTP 429 rate limit, sleeps 2 seconds, and succeeds on the retry. Which log level fits that retry event best?',
          options: ['DEBUG', 'INFO', 'WARNING', 'CRITICAL'],
          answer: 2,
          explanation:
            '`WARNING` signals something unexpected happened that the job recovered from. `CRITICAL` is for unrecoverable shutdowns, `INFO` is normal progress, and `DEBUG` is verbose developer detail.',
          tags: ['python-logging'],
        },
        {
          kind: 'fill',
          id: 'p2-q-logging-getlogger',
          prompt:
            'Inside a reusable Python module, obtain a logger named after the module with `logger = logging.getLogger(___)`.',
          answers: [['__name__']],
          explanation:
            '`logging.getLogger(__name__)` creates a hierarchical logger matching your package path (e.g. `kestrel.extract`), letting the entrypoint filter or route logs per module.',
          tags: ['python-logging'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-debug-etl-bugs',
        title: 'Debug a broken daily-revenue pipeline',
        difficulty: 'intermediate',
        tags: ['python-debugging', 'python-data-cleaning'],
        files: { 'data/orders_buggy.csv': BUGGY_ORDERS_CSV },
        prompt: md`A teammate wrote \`daily_eur_revenue(path, seen=set())\` to compute total **paid EUR** revenue per UTC date (\`YYYY-MM-DD\`) from \`data/orders_buggy.csv\`, deduplicated by \`order_id\`.

Right now the function has **four classic bugs**:
1. A **mutable default argument** (\`seen=set()\`) causes a second call to the function to skip every order it saw in the first call!
2. Case-sensitive comparisons miss \`"eur"\` and \`"PAID"\` (e.g., \`ORD-502\`).
3. \`amount\` is compared as a string or summed inaccurately instead of filtering \`float(row["amount"]) > 0\` and rounding each day's total to 2 decimals.
4. \`ORD-508\` appears twice in the CSV — it must be counted only **once** per call.

Fix \`daily_eur_revenue(path)\` (keep the function name; you may drop the buggy \`seen\` default) so it returns a \`dict[str, float]\` mapping each \`YYYY-MM-DD\` UTC date to its rounded total paid EUR revenue, and works identically if called twice in a row!`,
        starter: md`import csv


def daily_eur_revenue(path, seen=set()):
    totals = {}
    with open(path, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            oid = row["order_id"]
            if oid in seen:
                continue
            seen.add(oid)
            if row["currency"] != "EUR" or row["status"] != "paid":
                continue
            if row["amount"] <= "0":
                continue
            day = row["order_ts"][:10]
            totals[day] = totals.get(day, 0.0) + float(row["amount"])
    return totals


print("First call :", daily_eur_revenue("data/orders_buggy.csv"))
print("Second call:", daily_eur_revenue("data/orders_buggy.csv"))
`,
        hints: [
          'Run the starter code and look at the printed output: why is the second call `{}`? Because `seen=set()` is created once at function-definition time and mutated across calls. Create `seen = set()` *inside* the function body instead.',
          'Normalise text fields before comparing: `row["currency"].strip().upper() != "EUR"` and `row["status"].strip().lower() != "paid"`.',
          'Convert `amount = float(row["amount"])` *before* checking `amount <= 0`, and round the per-day totals to 2 decimals at the end (`{day: round(val, 2) for day, val in totals.items()}`).',
        ],
        solution: md`import csv


def daily_eur_revenue(path):
    seen = set()
    totals = {}
    with open(path, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            oid = row["order_id"].strip()
            if oid in seen:
                continue
            seen.add(oid)
            currency = row["currency"].strip().upper()
            status = row["status"].strip().lower()
            if currency != "EUR" or status != "paid":
                continue
            amount = float(row["amount"])
            if amount <= 0:
                continue
            day = row["order_ts"].strip()[:10]
            totals[day] = totals.get(day, 0.0) + amount
    return {day: round(val, 2) for day, val in totals.items()}


print("First call :", daily_eur_revenue("data/orders_buggy.csv"))
print("Second call:", daily_eur_revenue("data/orders_buggy.csv"))
`,
        solutionExplanation: md`All four bugs are common in real data pipelines:

1. **Mutable default argument:** \`seen=set()\` lived on the function object itself, making the function non-idempotent. Initialising \`seen = set()\` inside the function makes every call independent.
2. **Case/whitespace drift:** \`ORD-502\` had \`eur\` and \`PAID\`, so naive \`== "EUR"\` silently dropped €45.00.
3. **String vs numeric comparison:** \`row["amount"] <= "0"\` compared ASCII characters instead of numbers (for example, \`"-25.00" <= "0"\` happens to be True only because \`'-' < '0'\`, while \`"100" < "20"\` would also be True!). Always parse numbers first.
4. **Deduplication & rounding:** \`ORD-508\` appears twice and is counted once; rounding at the end prevents binary floating-point tails like \`175.00000000000003\`.

Expected totals: \`2026-03-01\` → \`120.50 + 45.00 + 9.50 = 175.0\`, \`2026-03-02\` → \`200.00 + 100.00 = 300.0\`.`,
        tests: [
          {
            name: 'computes exact paid EUR totals per day with case normalisation and dedupe',
            code: md`res = daily_eur_revenue("data/orders_buggy.csv")
assert res == {"2026-03-01": 175.0, "2026-03-02": 300.0}, f"expected {{'2026-03-01': 175.0, '2026-03-02': 300.0}}, got {res}"`,
          },
          {
            name: 'is idempotent across repeated calls (no mutable default leak)',
            code: md`first = daily_eur_revenue("data/orders_buggy.csv")
second = daily_eur_revenue("data/orders_buggy.csv")
assert first == second == {"2026-03-01": 175.0, "2026-03-02": 300.0}, f"second call differed: {second}"`,
          },
          {
            name: 'handles small fractional amounts and numeric comparisons accurately',
            code: md`from pathlib import Path
Path("data/edge.csv").write_text(
    "order_id,order_ts,customer_id,amount,currency,status\n"
    "E1,2026-04-01T01:00:00Z,C1,0.10,EUR,paid\n"
    "E2,2026-04-01T02:00:00Z,C2,0.20,EUR,paid\n"
    "E3,2026-04-01T03:00:00Z,C3,0.00,EUR,paid\n"
    "E4,2026-04-01T04:00:00Z,C4,-10.00,EUR,paid\n",
    encoding="utf-8",
)
res = daily_eur_revenue("data/edge.csv")
assert res == {"2026-04-01": 0.3}, f"expected {{'2026-04-01': 0.3}}, got {res}"`,
          },
        ],
      },
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-structured-json-logger',
        title: 'Build a structured JSON logger for a pipeline run',
        difficulty: 'intermediate',
        tags: ['python-logging', 'python-json'],
        prompt: md`Write two pieces using Python's standard \`logging\` and \`json\` modules:

1. \`JsonFormatter(logging.Formatter)\` — overrides \`format(self, record)\` to return a **single-line JSON string** with:
   - \`"level"\`: \`record.levelname\` (e.g. \`"INFO"\`, \`"WARNING"\`, \`"ERROR"\`),
   - \`"logger"\`: \`record.name\`,
   - \`"message"\`: \`record.getMessage()\`,
   - any key/value pairs passed in \`extra={"fields": {...}}\` merged at the top level of the JSON object,
   - \`"exception"\`: \`self.formatException(record.exc_info)\` **only** when \`record.exc_info\` is present.
2. \`make_logger(name, stream, level=logging.INFO)\` — returns a configured \`logging.Logger\` with:
   - its level set to \`level\`,
   - \`propagate = False\` (so logs do not duplicate to the root logger),
   - existing handlers cleared before attaching a single \`logging.StreamHandler(stream)\` using \`JsonFormatter()\`.

Do not call \`logging.basicConfig()\`.`,
        starter: md`import io
import json
import logging


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        # TODO: return a single-line JSON string with level, logger, message, fields, and optional exception
        return record.getMessage()


def make_logger(name: str, stream, level: int = logging.INFO) -> logging.Logger:
    # TODO: configure and return the logger with JsonFormatter writing to stream
    return logging.getLogger(name)


buf = io.StringIO()
log = make_logger("kestrel.orders", buf)
log.info("batch_complete", extra={"fields": {"run_id": "run-42", "rows": 120}})
print(buf.getvalue())
`,
        hints: [
          'In `JsonFormatter.format(self, record)`, build a dict `payload = {"level": record.levelname, "logger": record.name, "message": record.getMessage()}`.',
          'Read extra fields with `fields = getattr(record, "fields", None)` and if `isinstance(fields, dict): payload.update(fields)`. For exceptions, `if record.exc_info: payload["exception"] = self.formatException(record.exc_info)`. Return `json.dumps(payload)`.',
          'In `make_logger`, call `logger = logging.getLogger(name)`, `logger.setLevel(level)`, `logger.propagate = False`, `logger.handlers.clear()`, attach `handler = logging.StreamHandler(stream)` with `handler.setFormatter(JsonFormatter())`, and `logger.addHandler(handler)`.',
        ],
        solution: md`import io
import json
import logging


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        fields = getattr(record, "fields", None)
        if isinstance(fields, dict):
            payload.update(fields)
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload)


def make_logger(name: str, stream, level: int = logging.INFO) -> logging.Logger:
    logger = logging.getLogger(name)
    logger.setLevel(level)
    logger.propagate = False
    logger.handlers.clear()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    logger.addHandler(handler)
    return logger


buf = io.StringIO()
log = make_logger("kestrel.orders", buf)
log.info("batch_complete", extra={"fields": {"run_id": "run-42", "rows": 120}})
print(buf.getvalue())
`,
        solutionExplanation: md`Subclassing \`logging.Formatter\` is the idiomatic stdlib way to emit structured JSON logs without any third-party packages.

- \`record.getMessage()\` resolves lazy \`%s\` formatting automatically, so \`log.info("loaded %d rows", 50)\` produces \`"loaded 50 rows"\`.
- \`getattr(record, "fields", None)\` safely merges optional structured metadata (\`run_id\`, \`rows\`, \`duration_ms\`) at the top level of the JSON object.
- \`logger.handlers.clear()\` and \`logger.propagate = False\` prevent the classic Python logging bug where calling setup twice emits every log line twice.
- When \`log.exception("...")\` is called inside an \`except\` block, \`record.exc_info\` is populated and \`self.formatException(record.exc_info)\` serialises the full traceback inside the \`"exception"\` JSON string instead of scattering multi-line stack traces across log lines.`,
        tests: [
          {
            name: 'emits valid single-line JSON with level, logger, message and extra fields',
            code: md`import io, json, logging
stream = io.StringIO()
lg = make_logger("test.json.basic", stream, level=logging.INFO)
lg.info("loaded %d rows", 25, extra={"fields": {"run_id": "r1", "source": "s3"}})
lines = [ln for ln in stream.getvalue().splitlines() if ln.strip()]
assert len(lines) == 1, f"expected 1 JSON log line, got {len(lines)}"
obj = json.loads(lines[0])
assert obj["level"] == "INFO" and obj["logger"] == "test.json.basic", f"got {obj}"
assert obj["message"] == "loaded 25 rows", f"expected formatted message, got {obj['message']!r}"
assert obj["run_id"] == "r1" and obj["source"] == "s3", f"extra fields missing: {obj}"
assert "exception" not in obj, "exception key should only appear when exc_info is set"`,
          },
          {
            name: 'respects log level filtering',
            code: md`import io, json, logging
stream = io.StringIO()
lg = make_logger("test.json.level", stream, level=logging.WARNING)
lg.debug("too verbose")
lg.info("normal info")
lg.warning("quarantined", extra={"fields": {"row": 7}})
lines = [ln for ln in stream.getvalue().splitlines() if ln.strip()]
assert len(lines) == 1, f"only WARNING should pass level=WARNING, got {lines}"
obj = json.loads(lines[0])
assert obj["level"] == "WARNING" and obj["row"] == 7, f"got {obj}"`,
          },
          {
            name: 'serializes tracebacks cleanly on logger.exception()',
            code: md`import io, json, logging
stream = io.StringIO()
lg = make_logger("test.json.exc", stream)
try:
    1 / 0
except ZeroDivisionError:
    lg.exception("division_failed", extra={"fields": {"step": "transform"}})
lines = [ln for ln in stream.getvalue().splitlines() if ln.strip()]
assert len(lines) == 1, f"exception log must still be 1 JSON line, got {len(lines)}"
obj = json.loads(lines[0])
assert obj["level"] == "ERROR" and obj["step"] == "transform", f"got {obj}"
assert "ZeroDivisionError" in obj.get("exception", ""), f"traceback missing: {obj}"`,
          },
          {
            name: 're-configuring the same logger does not duplicate handlers',
            code: md`import io, logging
s1, s2 = io.StringIO(), io.StringIO()
make_logger("test.json.dedupe", s1)
lg = make_logger("test.json.dedupe", s2)
lg.info("once")
assert len(s2.getvalue().splitlines()) == 1 and s1.getvalue() == "", "old handlers should be cleared"`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Using `print()` for operational logs, losing timestamps, severity levels, and machine-parseable fields.',
    'Calling `logging.basicConfig()` inside a reusable library module instead of the application entrypoint.',
    'Calling `make_logger` repeatedly without clearing handlers, causing duplicate log lines.',
    'Writing `except Exception: pass` and hiding broken rows or schema changes.',
    'Using mutable defaults (`def f(seen=set()):`) that leak state from one pipeline run into the next.',
    'Logging raw secrets, API keys, or customer PII (emails, addresses) into shared log streams.',
  ],
  troubleshooting: [
    {
      problem: 'Every log line is printed twice (once in JSON, once as plain text)',
      fix: 'Set `logger.propagate = False` on your configured logger so records do not bubble up to a root logger that also has a handler.',
    },
    {
      problem: 'logger.debug() prints nothing even though the code ran',
      fix: 'Python loggers default to `WARNING` unless configured. Set the logger level to `logging.DEBUG` at the entrypoint (e.g., via a `--verbose` flag).',
    },
    {
      problem: 'My JSON logs split across multiple lines when an exception happens',
      fix: 'Always serialize `self.formatException(record.exc_info)` inside a JSON string field via `json.dumps(...)`, which escapes embedded newlines as `\\n`.',
    },
  ],
  references: [
    { title: 'Python Logging HOWTO', url: 'https://docs.python.org/3/howto/logging.html', publisher: PY_DOCS },
    { title: 'Python logging module reference', url: 'https://docs.python.org/3/library/logging.html', publisher: PY_DOCS },
    { title: 'Python pdb — The Python Debugger', url: 'https://docs.python.org/3/library/pdb.html', publisher: PY_DOCS },
    { title: 'structlog Documentation', url: 'https://www.structlog.org/en/stable/', publisher: STRUCTLOG_DOCS },
  ],
};
