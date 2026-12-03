import type { Module } from '../../types';
import { md } from './md';

const PYDOCS = 'Python Software Foundation';

export const m2RobustPrograms: Module = {
  id: 'p2-m2-robust-programs',
  title: 'Writing Robust Python Programs',
  summary:
    'Model data with classes and dataclasses, fail loudly and helpfully with exceptions, handle files safely with pathlib and context managers, and organise code into typed modules inside reproducible environments.',
  objectives: [
    'Model records with dataclasses and favour composition over inheritance',
    'Raise, catch and chain exceptions, and define custom exception types for pipeline errors',
    'Read and write files safely with pathlib, context managers and explicit encodings',
    'Structure code as modules and packages and run it inside a virtual environment managed by uv or pip',
    'Add type hints that document intent and can be checked by a type checker',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p2-oop-dataclasses',
      title: 'Classes, dataclasses and composition',
      summary:
        'Why grouping data with behaviour helps, how dataclasses remove boilerplate, and why data teams compose small objects instead of building deep inheritance trees.',
      minutes: 55,
      objectives: [
        'Define a class with __init__, attributes, methods and properties',
        'Replace hand-written boilerplate with @dataclass, including defaults, frozen and __post_init__ validation',
        'Explain composition vs inheritance and choose composition by default',
        'Recognise when a plain dict or function is better than a class',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why classes at all?

Up to now Kestrel Goods' orders have been dicts: \`{"order_id": 1, "total": 20.0}\`. Dicts are flexible — and that is the problem. Nothing stops one part of the code from writing \`"Total"\`, another from writing \`"total_amount"\`, and a third from storing the total as a string. Typos become \`KeyError\`s at 3 a.m.

A **class** is a blueprint for objects that bundles a fixed set of attributes (data) with the methods (functions) that operate on it. A class gives you:

- **A single definition of the shape** of a record — editors autocomplete \`order.total\`, type checkers catch \`order.totl\`.
- **A place for invariants** — rules that must always hold, such as "quantity is positive", checked once when the object is created.
- **Behaviour next to data** — \`order.total()\` instead of a helper function in some other file.

**When not to use a class:** if all you have is one function, write a function. If data only passes through (read JSON, write JSON) without rules, a dict can be fine. Classes earn their place when the same record shape is used in many places, or when it has rules.

## A plain class

\`\`\`python
class OrderLine:
    def __init__(self, sku: str, quantity: int, unit_price: float):
        if quantity <= 0:
            raise ValueError(f"quantity must be positive, got {quantity}")
        self.sku = sku
        self.quantity = quantity
        self.unit_price = unit_price

    def subtotal(self) -> float:
        return self.quantity * self.unit_price

    def __repr__(self) -> str:
        return f"OrderLine(sku={self.sku!r}, quantity={self.quantity}, unit_price={self.unit_price})"

line = OrderLine("MUG-01", 2, 9.5)
line.subtotal()      # 19.0
\`\`\`

- \`__init__\` runs when you call \`OrderLine(...)\`; \`self\` is the new object.
- \`self.sku = sku\` creates an **instance attribute**.
- \`__repr__\` controls how the object prints in logs and the debugger. Without it you see \`<__main__.OrderLine object at 0x10f…>\`, which is useless when debugging.
- Methods with double underscores on both sides ("dunder" methods) hook into Python's built-in behaviour: \`__eq__\` for \`==\`, \`__lt__\` for sorting, \`__len__\` for \`len()\`.`,
        },
        {
          type: 'text',
          md: md`## Dataclasses: the same thing, without boilerplate

Writing \`__init__\`, \`__repr__\` and \`__eq__\` by hand for every record type is tedious and error-prone. The standard-library \`dataclasses\` module generates them from **type-annotated class attributes**:

\`\`\`python
from dataclasses import dataclass, field

@dataclass
class OrderLine:
    sku: str
    quantity: int
    unit_price: float
    discount: float = 0.0               # default value

    def __post_init__(self):            # runs right after the generated __init__
        if self.quantity <= 0:
            raise ValueError(f"quantity must be positive, got {self.quantity}")
        if not 0 <= self.discount < 1:
            raise ValueError(f"discount must be in [0, 1), got {self.discount}")

    @property
    def subtotal(self) -> float:        # computed attribute: line.subtotal (no parentheses)
        return round(self.quantity * self.unit_price * (1 - self.discount), 2)

OrderLine("MUG-01", 2, 9.5) == OrderLine("MUG-01", 2, 9.5)   # True — __eq__ compares fields
print(OrderLine("MUG-01", 2, 9.5))  # OrderLine(sku='MUG-01', quantity=2, unit_price=9.5, discount=0.0)
\`\`\`

Useful options:

- \`@dataclass(frozen=True)\` makes instances **immutable** (assigning raises \`FrozenInstanceError\`) and hashable, so they can be dict keys or set members. Great for configuration and for values that must not change once validated.
- \`field(default_factory=list)\` gives each instance its **own** new list — the dataclass version of avoiding the mutable-default trap. \`lines: list = []\` is rejected by dataclasses for exactly that reason.
- \`dataclasses.asdict(obj)\` converts to a dict (recursively), handy before \`json.dumps\`.

### A @property

A property is a method that is read like an attribute. Use it for values **derived** from other fields (subtotal, full name) so they can never get out of sync — there is nothing stored to forget to update.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-dataclass-generated',
              prompt: 'Which methods does a plain `@dataclass` generate for you by default?',
              options: [
                '`__init__` only',
                '`__init__`, `__repr__` and `__eq__`',
                '`__init__`, `__repr__`, `__eq__` and `__hash__` always',
                'None — it only adds type checking',
              ],
              answer: 1,
              explanation:
                'By default you get `__init__`, `__repr__` and `__eq__`. A hash is generated only with `frozen=True` (or `unsafe_hash=True`); a mutable dataclass with `eq=True` is deliberately unhashable. Dataclasses do not check types at run time.',
              tags: ['python-dataclasses'],
            },
            {
              kind: 'truefalse',
              id: 'p2-q-dataclass-mutable-default',
              prompt: 'In a dataclass, `tags: list = field(default_factory=list)` gives every instance its own empty list.',
              answer: true,
              explanation: '`default_factory` is called once per instance. A bare `tags: list = []` would be shared — dataclasses raise `ValueError` to stop you from writing it.',
              tags: ['python-dataclasses'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Composition over inheritance

**Inheritance** says "B *is a* kind of A": \`class CsvSource(Source)\` reuses and overrides the parent's behaviour. **Composition** says "B *has an* A": an \`Order\` *has* order lines; a pipeline *has* a reader, a list of transforms and a writer.

\`\`\`mermaid
classDiagram
  class Order {
    +int order_id
    +str customer_id
    +list~OrderLine~ lines
    +total() float
  }
  class OrderLine {
    +str sku
    +int quantity
    +float unit_price
    +subtotal float
  }
  Order "1" o-- "many" OrderLine : has
\`\`\`

\`\`\`python
@dataclass
class Order:
    order_id: int
    customer_id: str
    lines: list[OrderLine] = field(default_factory=list)

    def add_line(self, line: OrderLine) -> None:
        self.lines.append(line)

    def total(self) -> float:
        return round(sum(line.subtotal for line in self.lines), 2)
\`\`\`

Why data teams prefer composition:

- **Deep hierarchies are rigid.** \`BaseExtractor → HttpExtractor → PaginatedHttpExtractor → AuthenticatedPaginatedHttpExtractor\` — a new source needing auth but not pagination breaks the tree.
- **Composed parts are swappable and testable.** A pipeline object that receives \`reader\`, \`writer\` objects can be tested with an in-memory fake writer — no database needed.
- **Each part stays small** and has one job.

Inheritance is still right for genuine "is-a" relationships with a stable shared interface — most notably **exception hierarchies** (next lesson: \`class MissingColumnError(DataQualityError)\`). For "these classes should all provide a \`.read()\` method", modern Python uses \`typing.Protocol\` (structural typing: anything with the right methods qualifies, no inheritance required).

### Class attributes vs instance attributes

Attributes assigned on the class body without annotations-in-a-dataclass are shared by all instances; \`self.x = ...\` attributes belong to one instance. Keep shared mutable class attributes out of your designs — they have the same shared-state problem as mutable defaults.

### Real-world use

At Kestrel Goods, every API payload is parsed into dataclasses at the edge of the pipeline ("parse, don't validate"): once an \`Order\` object exists, the rest of the code may assume it is valid — quantities are positive, the discount is in range. Validation errors happen in one place, with a clear message, instead of as a strange number in a dashboard two weeks later. In later phases you will meet **Pydantic**, a third-party library that does the same with automatic type conversion and JSON support; dataclasses are the standard-library foundation of the idea.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Forgetting `self`',
          md: md`Every regular method receives the instance as its first parameter, conventionally named \`self\`. \`def total():\` inside a class leads to \`TypeError: Order.total() takes 0 positional arguments but 1 was given\` when called as \`order.total()\`. And inside methods, attributes must be accessed as \`self.lines\`, not \`lines\`.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-order-dataclasses',
            title: 'Model orders with validated dataclasses',
            difficulty: 'intermediate',
            tags: ['python-dataclasses', 'python-oop', 'python-composition'],
            prompt: md`Build the order model for the Kestrel Goods pipeline.

1. A dataclass \`OrderLine\` with fields \`sku: str\`, \`quantity: int\`, \`unit_price: float\`, \`discount: float = 0.0\`.
   - In \`__post_init__\`, raise \`ValueError\` if \`quantity <= 0\`, if \`unit_price < 0\`, or if \`discount\` is not in the range \`0 <= discount < 1\`.
   - A **property** \`subtotal\` = \`quantity * unit_price * (1 - discount)\`, rounded to 2 decimals.
2. A dataclass \`Order\` with \`order_id: int\`, \`customer_id: str\` and \`lines\` — a list of \`OrderLine\` that defaults to a **new empty list per order**.
   - Method \`add_line(line)\` appends a line.
   - Method \`total()\` returns the sum of subtotals rounded to 2 decimals.
3. A function \`build_orders(rows)\` that turns flat dict rows (one per line, with keys \`order_id\`, \`customer_id\`, \`sku\`, \`quantity\`, \`unit_price\`, optional \`discount\`) into a list of \`Order\` objects, **one per \`order_id\`**, in first-seen order.`,
            starter: md`from dataclasses import dataclass, field


@dataclass
class OrderLine:
    sku: str
    quantity: int
    unit_price: float


@dataclass
class Order:
    order_id: int
    customer_id: str


def build_orders(rows):
    return []
`,
            hints: [
              'Add `discount: float = 0.0` to `OrderLine` and a `def __post_init__(self):` that raises `ValueError(...)` for each broken rule.',
              'Decorate a method with `@property` so `line.subtotal` works without parentheses: `return round(self.quantity * self.unit_price * (1 - self.discount), 2)`.',
              'In `Order`, write `lines: list = field(default_factory=list)`. `total()` is `round(sum(l.subtotal for l in self.lines), 2)`.',
              'In `build_orders`, keep a dict `by_id = {}`; create the `Order` the first time you see an id, then `by_id[oid].add_line(OrderLine(r["sku"], r["quantity"], r["unit_price"], r.get("discount", 0.0)))`; return `list(by_id.values())`.',
            ],
            solution: md`from dataclasses import dataclass, field


@dataclass
class OrderLine:
    sku: str
    quantity: int
    unit_price: float
    discount: float = 0.0

    def __post_init__(self):
        if self.quantity <= 0:
            raise ValueError(f"quantity must be positive, got {self.quantity}")
        if self.unit_price < 0:
            raise ValueError(f"unit_price must not be negative, got {self.unit_price}")
        if not 0 <= self.discount < 1:
            raise ValueError(f"discount must be in [0, 1), got {self.discount}")

    @property
    def subtotal(self) -> float:
        return round(self.quantity * self.unit_price * (1 - self.discount), 2)


@dataclass
class Order:
    order_id: int
    customer_id: str
    lines: list = field(default_factory=list)

    def add_line(self, line: OrderLine) -> None:
        self.lines.append(line)

    def total(self) -> float:
        return round(sum(line.subtotal for line in self.lines), 2)


def build_orders(rows):
    by_id = {}
    for r in rows:
        oid = r["order_id"]
        if oid not in by_id:
            by_id[oid] = Order(oid, r["customer_id"])
        by_id[oid].add_line(
            OrderLine(r["sku"], r["quantity"], r["unit_price"], r.get("discount", 0.0))
        )
    return list(by_id.values())
`,
            solutionExplanation: md`Validation lives in \`__post_init__\`, so **an invalid \`OrderLine\` can never exist** — every other part of the program can trust it. \`subtotal\` is a property, so it can never be stale.

\`field(default_factory=list)\` is essential: with a shared default, every order would append into the same list and totals would explode.

\`build_orders\` is the "group rows into parent objects" pattern from Module 1 (a dict keyed by id, which also keeps first-seen order), now producing typed objects through composition: an \`Order\` *has* \`OrderLine\`s.`,
            tests: [
              {
                name: 'OrderLine computes a discounted subtotal',
                code: md`line = OrderLine("MUG-01", 3, 10.0, 0.1)
assert line.subtotal == 27.0, f"expected 27.0, got {line.subtotal!r} (is subtotal a @property?)"
assert OrderLine("A", 1, 2.5).discount == 0.0, "discount should default to 0.0"`,
              },
              {
                name: 'OrderLine rejects invalid values',
                code: md`for bad in [("A", 0, 1.0, 0.0), ("A", 1, -1.0, 0.0), ("A", 1, 1.0, 1.0), ("A", 1, 1.0, -0.1)]:
    try:
        OrderLine(*bad)
    except ValueError:
        pass
    else:
        raise AssertionError(f"OrderLine{bad} should raise ValueError")`,
              },
              {
                name: 'each Order gets its own list of lines',
                code: md`a = Order(1, "c1")
b = Order(2, "c2")
a.add_line(OrderLine("A", 1, 5.0))
assert b.lines == [], "Order 2 sees Order 1's lines — use field(default_factory=list)"
assert a.total() == 5.0, f"got {a.total()!r}"`,
              },
              {
                name: 'build_orders groups rows into orders',
                code: md`rows = [
    {"order_id": 7, "customer_id": "c9", "sku": "A", "quantity": 2, "unit_price": 4.5},
    {"order_id": 8, "customer_id": "c1", "sku": "B", "quantity": 1, "unit_price": 100.0, "discount": 0.25},
    {"order_id": 7, "customer_id": "c9", "sku": "C", "quantity": 1, "unit_price": 0.99},
]
orders = build_orders(rows)
assert [o.order_id for o in orders] == [7, 8], f"got {[o.order_id for o in orders]}"
assert all(isinstance(o, Order) for o in orders), "build_orders must return Order objects"
assert orders[0].total() == 9.99, f"order 7 total should be 9.99, got {orders[0].total()}"
assert orders[1].total() == 75.0, f"order 8 total should be 75.0, got {orders[1].total()}"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-composition',
              prompt:
                'A pipeline needs to read from CSV *or* an API and write to a file *or* a database. Which design is most flexible and easiest to test?',
              options: [
                'Four subclasses: `CsvToFilePipeline`, `CsvToDbPipeline`, `ApiToFilePipeline`, `ApiToDbPipeline`',
                'One `Pipeline` class that receives a reader object and a writer object (composition)',
                'One huge function with `if source == "csv"` branches everywhere',
                'A global variable that selects the source',
              ],
              answer: 1,
              explanation:
                'Composition lets you combine any reader with any writer without a class per combination (which grows multiplicatively), and tests can pass a fake in-memory writer. Branch-heavy functions and globals are hard to test and extend.',
              tags: ['python-composition', 'python-oop'],
            },
            {
              kind: 'fill',
              id: 'p2-q-dataclass-frozen',
              prompt: 'To make dataclass instances immutable (and hashable), use `@dataclass(___=True)`.',
              answers: [['frozen']],
              explanation: '`frozen=True` makes attribute assignment raise `FrozenInstanceError` and generates `__hash__`.',
              tags: ['python-dataclasses'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Forgetting `self` as the first parameter of a method, or writing `lines` instead of `self.lines`.',
        'Using a mutable default (`[]`) for a dataclass field instead of `field(default_factory=list)`.',
        'Storing derived values (like `total`) as fields that can go stale instead of computing them with a property.',
        'Building deep inheritance trees for things that are better composed.',
        'Assuming dataclass type annotations are enforced at run time — they are not; validate in `__post_init__`.',
      ],
      troubleshooting: [
        { problem: '`TypeError: __init__() missing 1 required positional argument`', fix: 'A field without a default was not passed. Fields with defaults must come after fields without defaults in the class body.' },
        { problem: '`ValueError: mutable default <class \'list\'> for field lines is not allowed`', fix: 'Use `lines: list = field(default_factory=list)`.' },
        { problem: '`dataclasses.FrozenInstanceError: cannot assign to field`', fix: 'The dataclass is frozen. Create a modified copy with `dataclasses.replace(obj, field=new_value)`.' },
      ],
      references: [
        { title: 'Classes (tutorial)', url: 'https://docs.python.org/3/tutorial/classes.html', publisher: PYDOCS },
        { title: 'dataclasses — Data Classes', url: 'https://docs.python.org/3/library/dataclasses.html', publisher: PYDOCS },
        { title: 'Built-in Functions — property', url: 'https://docs.python.org/3/library/functions.html#property', publisher: PYDOCS },
        { title: 'typing — Protocols', url: 'https://docs.python.org/3/library/typing.html#typing.Protocol', publisher: PYDOCS },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p2-exceptions-files',
      title: 'Exceptions, custom errors and safe file handling',
      summary:
        'Handle failures deliberately: catch what you can fix, raise clear custom errors for what you cannot, and read and write files with pathlib, context managers and explicit encodings.',
      minutes: 65,
      objectives: [
        'Use try/except/else/finally correctly and catch specific exceptions only',
        'Define a custom exception hierarchy and chain exceptions with `raise ... from`',
        'Work with paths using pathlib instead of string concatenation',
        'Open files with context managers, explicit encodings and correct newline handling',
        'Write output files atomically so readers never see half-written data',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why error handling is a core data-engineering skill

Pipelines run unattended, at night, on data you do not control. Files arrive late or half-written, APIs time out, a supplier switches encodings without telling anyone. The question is never *whether* something fails, but **what happens when it does**:

- **Fail loudly** when the problem means the output would be wrong (missing column, unreadable file). A crashed job that pages someone is far better than a dashboard silently showing half the revenue.
- **Handle and continue** when the problem is expected and local (one malformed row out of a million) — but quarantine and count it, never drop it silently.

Python's tool for both is the **exception**: an object that is *raised* when something goes wrong and travels up the call stack until some code *catches* it — or until it reaches the top and the program stops with a **traceback**.

## try / except / else / finally

\`\`\`python
def read_quantity(text: str) -> int | None:
    try:
        qty = int(text)                 # code that may fail
    except ValueError:                  # handle ONE specific, expected failure
        return None
    else:                               # runs only if no exception happened
        return qty
    finally:                            # always runs — success, failure or return
        pass                            # e.g. close a connection, release a lock
\`\`\`

Rules of thumb:

1. **Catch specific exceptions.** \`except ValueError\` says "I know this can happen and I know what to do". A bare \`except:\` or \`except Exception:\` also swallows typos (\`NameError\`), bugs (\`KeyError\` from a misspelt column) and even Ctrl-C (bare \`except:\` catches \`KeyboardInterrupt\`).
2. **Keep the try block small** — only the line that can fail, so you don't accidentally catch errors from other lines.
3. **Never \`except: pass\`** without at least logging and counting. That is how data silently disappears.

Common built-in exceptions you will meet: \`ValueError\` (right type, bad value: \`int("abc")\`), \`TypeError\` (wrong type: \`"a" + 1\`), \`KeyError\` (missing dict key), \`IndexError\`, \`FileNotFoundError\` and \`PermissionError\` (both subclasses of \`OSError\`), \`UnicodeDecodeError\`, \`ZeroDivisionError\`.

### Raising exceptions

\`\`\`python
def apply_discount(price: float, discount: float) -> float:
    if not 0 <= discount < 1:
        raise ValueError(f"discount must be in [0, 1), got {discount!r}")
    return price * (1 - discount)
\`\`\`

A good error message says **what** was wrong, **with which value**, and ideally **where** (file, row number). "Invalid input" helps nobody.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-except-specific',
              prompt: md`Why is this dangerous in a pipeline?

\`\`\`python
for row in rows:
    try:
        total += float(row["amount"])
    except Exception:
        pass
\`\`\``,
              options: [
                'It is slower than an if-statement',
                'It also hides unexpected errors such as a misspelt column name (KeyError), silently dropping every row',
                'Python does not allow `except Exception`',
                '`float()` never raises, so the try is pointless',
              ],
              answer: 1,
              explanation:
                'If the column is actually called `"Amount"`, every row raises `KeyError`, which is swallowed — the job "succeeds" with a total of 0. Catch only `ValueError` (the expected parse failure) and count/log the skipped rows.',
              tags: ['python-exceptions'],
            },
            {
              kind: 'truefalse',
              id: 'p2-q-finally',
              prompt: 'A `finally` block runs even when the `try` block executes a `return` statement.',
              answer: true,
              explanation: '`finally` always runs when leaving the try statement — normal completion, exception, `return`, `break` or `continue` — which is why it is used for cleanup.',
              tags: ['python-exceptions'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Custom exceptions and exception chaining

Built-in exceptions describe *programming* problems. Your pipeline has *domain* problems: a file is missing a required column, a record breaks a business rule, an upstream API returned garbage. Give them their own types:

\`\`\`python
class PipelineError(Exception):
    """Base class for all errors raised by the Kestrel pipeline."""

class DataFileError(PipelineError):
    """An input file is missing, unreadable or malformed."""

class DataQualityError(PipelineError):
    """Data was read but violates a rule (e.g. negative quantity)."""
\`\`\`

Benefits: callers can catch \`DataQualityError\` to quarantine a batch while letting everything else crash; the orchestrator can catch \`PipelineError\` to mark the run as failed with a clean message; and the class name in the traceback already explains the category.

**Chaining** keeps the original cause when you translate a low-level error into a domain error:

\`\`\`python
def load_config(path):
    try:
        return path.read_text(encoding="utf-8")
    except FileNotFoundError as exc:
        raise DataFileError(f"config file not found: {path}") from exc
\`\`\`

The traceback then shows *both* errors ("The above exception was the direct cause of the following exception"), so whoever debugs it sees the friendly message **and** the root cause. Without \`from exc\`, the context is still printed but labelled as an error that happened *while handling* another — misleading.

\`\`\`mermaid
flowchart TD
  A[read row] --> B{parse OK?}
  B -- "ValueError (expected)" --> Q["quarantine row + count + log"]
  B -- ok --> C{business rule OK?}
  C -- no --> Q
  C -- yes --> D[write to output]
  A -- "FileNotFoundError / missing column" --> F["raise DataFileError from exc<br/>(fail the run loudly)"]
\`\`\``,
        },
        {
          type: 'text',
          md: md`## Paths with pathlib

Building paths by string concatenation (\`folder + "/" + name\`) breaks across operating systems and is easy to get wrong. \`pathlib.Path\` is the modern, object-oriented way:

\`\`\`python
from pathlib import Path

raw_dir = Path("data") / "raw"              # the / operator joins path parts
file = raw_dir / "orders_2026-11-01.csv"
file.name        # 'orders_2026-11-01.csv'
file.stem        # 'orders_2026-11-01'
file.suffix      # '.csv'
file.parent      # Path('data/raw')
file.exists()    # True / False
sorted(raw_dir.glob("orders_*.csv"))        # all matching files, sorted for determinism
out_dir = Path("data") / "clean"
out_dir.mkdir(parents=True, exist_ok=True)  # create, including parents; no error if it exists
text = file.read_text(encoding="utf-8")     # whole file as str (small files only)
\`\`\`

## Files and context managers

The \`with\` statement uses a **context manager**: an object that sets something up and *guarantees* the teardown, even if an exception happens inside the block. For files, the teardown is closing the file (flushing buffered data to disk and releasing the OS handle):

\`\`\`python
with open(file, encoding="utf-8") as f:     # 'r' (read text) is the default mode
    for line_number, line in enumerate(f, start=1):   # streams line by line: low memory
        process(line.rstrip("\n"))
# the file is closed here, no matter what happened inside
\`\`\`

Modes: \`"r"\` read, \`"w"\` write (truncates!), \`"a"\` append, \`"x"\` create (fails if it exists), add \`"b"\` for bytes (\`"rb"\`).

### Encodings: always say which one

A file on disk is bytes; text is decoded from bytes using an **encoding**. UTF-8 is the modern default, but exports from older systems or spreadsheets are often \`cp1252\`/\`latin-1\`, and Excel likes to add a **BOM** (byte-order mark) at the start of UTF-8 files, which shows up as \`\ufeff\` glued to your first column name.

- Always pass \`encoding="utf-8"\` explicitly — the default depends on the operating system and locale.
- Use \`encoding="utf-8-sig"\` to read files that *may* have a BOM (it strips it if present).
- \`UnicodeDecodeError\` means the bytes are not valid in the encoding you chose — find out the real encoding from the producer rather than guessing; \`errors="replace"\` hides corruption and should be a last resort.
- When working with CSV files, open them with \`newline=""\` and let the \`csv\` module handle line endings (Module 3).

### Writing safely: atomic writes

If a job crashes halfway through \`open(path, "w")\`, the next reader sees a truncated file and may load half the data. The professional pattern is to **write to a temporary file next to the target, then rename it** — on the same filesystem a rename is atomic, so readers see either the old file or the complete new one:

\`\`\`python
tmp = target.with_suffix(target.suffix + ".tmp")
tmp.write_text(content, encoding="utf-8")
tmp.replace(target)          # atomic swap (os.replace under the hood)
\`\`\`

You can wrap that in your own context manager with \`contextlib.contextmanager\`:

\`\`\`python
from contextlib import contextmanager

@contextmanager
def atomic_write(target: Path):
    tmp = target.with_name(target.name + ".tmp")
    f = open(tmp, "w", encoding="utf-8")
    try:
        yield f                         # the body of the with-block runs here
        f.close()
        tmp.replace(target)             # only on success
    except BaseException:
        f.close()
        tmp.unlink(missing_ok=True)     # leave no half-written junk behind
        raise                           # re-raise: never hide the failure
\`\`\`

### Real-world use

Kestrel Goods' ingestion job lists \`data/inbox/*.csv\`, processes each file, and writes \`data/clean/<name>.csv\` atomically. Malformed rows go to \`data/quarantine/<name>.rejects.csv\` with a reason column. A missing required column raises \`DataFileError\`, which the orchestrator reports as a failed run. This combination — quarantine expected row problems, fail loudly on structural problems, never leave partial output — is the backbone of reliable batch ingestion.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Paths in browser exercises',
          md: md`The exercises here run in a sandboxed Python in your browser with a small virtual filesystem. Relative paths such as \`data/raw/skus.txt\` work exactly as they would in a project folder on your laptop.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-load-skus-file',
            title: 'Load a supplier file: quarantine bad rows, fail loudly on missing files',
            difficulty: 'intermediate',
            tags: ['python-exceptions', 'python-files', 'python-pathlib'],
            files: {
              'data/raw/skus.txt': 'sku;stock\nMUG-01;12\nTEE-02; 7\nCAP-03;-4\n\nBAG-04;lots\nPEN-05;0\nHAT-06\n',
            },
            prompt: md`The supplier sends \`data/raw/skus.txt\` (semicolon-separated, with a header line \`sku;stock\`).

1. Define \`class DataFileError(Exception)\`.
2. Write \`load_stock(path)\` that returns a tuple \`(stock, rejects)\`:
   - \`stock\` — dict \`sku → int\` for valid rows,
   - \`rejects\` — list of \`(line_number, reason)\` tuples, where \`line_number\` counts the header as line 1.
   - Skip blank lines silently. A row is rejected with reason \`"bad format"\` if it does not have exactly 2 fields, \`"not a number"\` if stock is not an integer, and \`"negative"\` if it is below 0. Strip whitespace around fields.
   - If the file does not exist, raise \`DataFileError\` **chained** from the original \`FileNotFoundError\` (\`raise ... from exc\`).
3. Write \`write_report(stock, path)\` that writes one line per SKU, sorted by SKU, formatted \`SKU=STOCK\`, creating the parent directories if needed. Use a \`with\` block and \`encoding="utf-8"\`.

Run them on \`Path("data/raw/skus.txt")\` and write the report to \`data/clean/stock.txt\`.`,
            starter: md`from pathlib import Path


def load_stock(path):
    stock, rejects = {}, []
    with open(path) as f:
        for line in f:
            sku, qty = line.split(";")
            stock[sku] = int(qty)
    return stock, rejects


def write_report(stock, path):
    pass


stock, rejects = load_stock(Path("data/raw/skus.txt"))
write_report(stock, Path("data/clean/stock.txt"))
`,
            hints: [
              'Open with `with open(path, encoding="utf-8") as f:` and use `enumerate(f, start=1)` to get line numbers. Skip the header with `if n == 1: continue` and blank lines with `if not line.strip(): continue`.',
              'Split with `parts = [p.strip() for p in line.split(";")]`; if `len(parts) != 2`, reject with "bad format". Wrap `int(parts[1])` in `try/except ValueError`.',
              'For the missing file: wrap the `open` in `try: ... except FileNotFoundError as exc: raise DataFileError(f"... {path}") from exc`.',
              'In `write_report`: `path.parent.mkdir(parents=True, exist_ok=True)`, then `with open(path, "w", encoding="utf-8") as f:` and `for sku in sorted(stock): f.write(f"{sku}={stock[sku]}\\n")`.',
            ],
            solution: md`from pathlib import Path


class DataFileError(Exception):
    """An input file is missing or unreadable."""


def load_stock(path):
    path = Path(path)
    stock, rejects = {}, []
    try:
        f = open(path, encoding="utf-8")
    except FileNotFoundError as exc:
        raise DataFileError(f"supplier file not found: {path}") from exc
    with f:
        for n, line in enumerate(f, start=1):
            if n == 1 or not line.strip():
                continue
            parts = [p.strip() for p in line.split(";")]
            if len(parts) != 2:
                rejects.append((n, "bad format"))
                continue
            sku, raw_qty = parts
            try:
                qty = int(raw_qty)
            except ValueError:
                rejects.append((n, "not a number"))
                continue
            if qty < 0:
                rejects.append((n, "negative"))
                continue
            stock[sku] = qty
    return stock, rejects


def write_report(stock, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        for sku in sorted(stock):
            f.write(f"{sku}={stock[sku]}\n")


stock, rejects = load_stock(Path("data/raw/skus.txt"))
write_report(stock, Path("data/clean/stock.txt"))
print(stock, rejects)
`,
            solutionExplanation: md`The \`try\` block wraps **only** the \`open\` call, so a \`FileNotFoundError\` is translated into the domain error \`DataFileError\` with \`from exc\` — the traceback keeps the root cause. The opened file is then managed by \`with f:\` so it is closed no matter what.

Row problems are *expected*, so they are handled locally and recorded with their line number and reason — a reviewer can open the file at exactly that line. Note the order of checks: shape first (2 fields), then type (\`int\`), then business rule (not negative). \`PEN-05;0\` is valid: zero stock is a fact, not an error.

\`write_report\` sorts the keys so that the output is **deterministic** — re-running the job produces a byte-identical file, which makes diffs and tests meaningful.`,
            tests: [
              {
                name: 'valid rows are loaded with stripped fields',
                code: md`stock, rejects = load_stock(Path("data/raw/skus.txt"))
assert stock == {"MUG-01": 12, "TEE-02": 7, "PEN-05": 0}, f"got {stock}"`,
              },
              {
                name: 'bad rows are quarantined with line numbers and reasons',
                code: md`stock, rejects = load_stock(Path("data/raw/skus.txt"))
assert rejects == [(4, "negative"), (6, "not a number"), (8, "bad format")], f"got {rejects}"`,
              },
              {
                name: 'missing file raises DataFileError chained from FileNotFoundError',
                code: md`try:
    load_stock(Path("data/raw/does_not_exist.txt"))
except DataFileError as e:
    assert isinstance(e.__cause__, FileNotFoundError), "use 'raise DataFileError(...) from exc' so the cause is kept"
else:
    raise AssertionError("loading a missing file should raise DataFileError")`,
              },
              {
                name: 'report file is written sorted, one SKU per line',
                code: md`p = Path("data/clean/stock.txt")
assert p.exists(), "data/clean/stock.txt was not created (did you create the parent folder?)"
content = p.read_text(encoding="utf-8")
assert content == "MUG-01=12\nPEN-05=0\nTEE-02=7\n", f"unexpected content: {content!r}"`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-atomic-write',
            title: 'Build an atomic_write context manager',
            difficulty: 'advanced',
            tags: ['python-context-managers', 'python-files', 'python-exceptions'],
            prompt: md`Implement \`atomic_write(target)\` with \`@contextmanager\` so that:

- \`with atomic_write(Path("out/report.txt")) as f: f.write("...")\` writes to a temporary file \`out/report.txt.tmp\` (same folder), and **only when the block finishes without error** replaces the target with it;
- if the block raises, the target is left **unchanged** (or still missing), the \`.tmp\` file is deleted, and the exception is **re-raised**;
- parent directories are created if needed; files use \`encoding="utf-8"\`.`,
            starter: md`from contextlib import contextmanager
from pathlib import Path


@contextmanager
def atomic_write(target):
    target = Path(target)
    with open(target, "w", encoding="utf-8") as f:
        yield f
`,
            hints: [
              'Build the temp path with `tmp = target.with_name(target.name + ".tmp")` and call `target.parent.mkdir(parents=True, exist_ok=True)` first.',
              'Structure: open tmp → `try: yield f` → on success close and `tmp.replace(target)`.',
              'In `except BaseException:` close the file, `tmp.unlink(missing_ok=True)`, then a bare `raise` to re-raise the same exception.',
            ],
            solution: md`from contextlib import contextmanager
from pathlib import Path


@contextmanager
def atomic_write(target):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    f = open(tmp, "w", encoding="utf-8")
    try:
        yield f
    except BaseException:
        f.close()
        tmp.unlink(missing_ok=True)
        raise
    else:
        f.close()
        tmp.replace(target)
`,
            solutionExplanation: md`A generator-based context manager runs everything before \`yield\` as the setup and everything after as the teardown. If the \`with\` body raises, the exception is re-thrown *at the \`yield\`*, so a \`try/except\` around the \`yield\` sees it.

On failure we close and delete the temp file and **re-raise** with a bare \`raise\` — swallowing it would make the caller believe the write succeeded. On success, \`Path.replace\` (which is \`os.replace\`) atomically swaps the new file in. Readers never observe a half-written report. Catching \`BaseException\` (not just \`Exception\`) also cleans up on Ctrl-C.`,
            tests: [
              {
                name: 'successful block writes the target and removes the temp file',
                code: md`target = Path("out/report.txt")
with atomic_write(target) as f:
    f.write("revenue=100\n")
assert target.read_text(encoding="utf-8") == "revenue=100\n", "target content is wrong"
assert not Path("out/report.txt.tmp").exists(), "the .tmp file should be gone after success"`,
              },
              {
                name: 'while writing, the data goes to the .tmp file, not the target',
                code: md`target = Path("out/live.txt")
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text("old", encoding="utf-8")
with atomic_write(target) as f:
    f.write("new")
    f.flush()
    assert target.read_text(encoding="utf-8") == "old", "the target must not change until the block succeeds"
    assert Path("out/live.txt.tmp").exists(), "write into out/live.txt.tmp while the block runs"
assert target.read_text(encoding="utf-8") == "new"`,
              },
              {
                name: 'a failing block keeps the old target, cleans up and re-raises',
                code: md`target = Path("out/keep.txt")
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text("previous good version", encoding="utf-8")
try:
    with atomic_write(target) as f:
        f.write("half a rep")
        raise RuntimeError("crash mid-write")
except RuntimeError:
    pass
else:
    raise AssertionError("the RuntimeError must be re-raised, not swallowed")
assert target.read_text(encoding="utf-8") == "previous good version", "the target was modified by a failed write"
assert not Path("out/keep.txt.tmp").exists(), "the .tmp file must be deleted after a failure"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-bom',
              prompt:
                'After reading a CSV exported from Excel, your first column is named `\\ufeffcustomer_id` instead of `customer_id`. What is the best fix?',
              options: [
                'Rename the column by hand in every script',
                'Open the file with `encoding="utf-8-sig"`',
                'Open the file with `errors="ignore"`',
                'Open the file in binary mode',
              ],
              answer: 1,
              explanation:
                '`\\ufeff` is a UTF-8 byte-order mark. The `utf-8-sig` codec strips it when present and behaves like UTF-8 otherwise. `errors="ignore"` would not remove it (it is a valid character) and can silently drop real data.',
              tags: ['python-files', 'python-encodings'],
            },
            {
              kind: 'fill',
              id: 'p2-q-raise-from',
              prompt: 'To keep the original exception as the cause, write `raise DataFileError("missing") ___ exc`.',
              answers: [['from']],
              explanation: '`raise NewError(...) from exc` sets `__cause__`, and the traceback shows both errors as "direct cause".',
              tags: ['python-exceptions'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Catching `Exception` (or using bare `except:`) and silently passing — data disappears without a trace.',
        'Putting many lines inside one `try`, so unrelated bugs are caught by a handler meant for one parse.',
        'Opening files without an explicit `encoding=` and getting different behaviour on another machine.',
        'Writing output directly to the final path, leaving truncated files when the job crashes.',
        'Raising generic `Exception("error")` with no value or location in the message.',
        'Losing the root cause by raising a new error without `from exc`.',
      ],
      troubleshooting: [
        { problem: "`UnicodeDecodeError: 'utf-8' codec can't decode byte 0xe9 in position 1234`", fix: 'The file is not UTF-8 (0xe9 is "é" in latin-1/cp1252). Ask the producer for the encoding, then pass e.g. `encoding="cp1252"`. Do not paper over it with `errors="ignore"`.' },
        { problem: '`FileNotFoundError` although the file exists', fix: 'Relative paths are resolved from the current working directory, not from the script. Print `Path.cwd()` or build paths from `Path(__file__).parent`.' },
        { problem: 'Output file is empty or missing its last lines', fix: 'The file was not closed/flushed (no `with` block) before the program read it or exited. Use `with open(...)`.' },
      ],
      references: [
        { title: 'Errors and Exceptions (tutorial)', url: 'https://docs.python.org/3/tutorial/errors.html', publisher: PYDOCS },
        { title: 'Built-in Exceptions', url: 'https://docs.python.org/3/library/exceptions.html', publisher: PYDOCS },
        { title: 'pathlib — Object-oriented filesystem paths', url: 'https://docs.python.org/3/library/pathlib.html', publisher: PYDOCS },
        { title: 'contextlib — Utilities for with-statement contexts', url: 'https://docs.python.org/3/library/contextlib.html', publisher: PYDOCS },
        { title: 'Reading and Writing Files (tutorial)', url: 'https://docs.python.org/3/tutorial/inputoutput.html#reading-and-writing-files', publisher: PYDOCS },
        { title: 'codecs — Standard Encodings', url: 'https://docs.python.org/3/library/codecs.html#standard-encodings', publisher: PYDOCS },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p2-modules-envs-typing',
      title: 'Modules, packages, virtual environments (uv/pip) and type hints',
      summary:
        'Split code into importable modules, isolate each project\'s dependencies in a virtual environment with uv or pip, pin versions for reproducibility, and document intent with type hints.',
      minutes: 60,
      tier: 'local',
      objectives: [
        'Explain modules, packages, imports and the `if __name__ == "__main__":` guard',
        'Create and use a virtual environment with uv (and with venv + pip) on macOS and Linux',
        'Read and write a pyproject.toml and understand lock files and version pins',
        'Annotate functions with modern type hints (built-in generics, `X | None`, TypedDict) and run a type checker',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why this lesson exists

Notebook-style code — one file, everything global, packages installed "somewhere" — works until the second person runs it. Then: \`ModuleNotFoundError: No module named 'pandas'\`, or worse, a different pandas version that silently changes a result. Professional data teams treat **reproducibility** as a requirement: the same code with the same inputs must produce the same outputs on a laptop, in CI and on the production server.

Three tools get you there:

1. **Modules and packages** — split code into files with clear responsibilities that import each other.
2. **Virtual environments** — an isolated set of installed packages *per project*, so project A's pandas 2.2 never fights project B's pandas 3.0.
3. **Declared and locked dependencies** — \`pyproject.toml\` says what you need; a lock file records the exact versions that were tested.

Type hints are the fourth: they document what each function expects, and a checker verifies it before anything runs.

> This lesson is **local tier**: environments and installers run on your machine. The exercise at the end runs in the browser.

## Modules and packages

A **module** is any \`.py\` file. A **package** is a directory of modules (traditionally with an \`__init__.py\`). A typical small data project:

\`\`\`text
kestrel-etl/
├── pyproject.toml
├── uv.lock
├── src/
│   └── kestrel_etl/
│       ├── __init__.py
│       ├── extract.py      # read files / call APIs
│       ├── transform.py    # pure functions: clean, validate, aggregate
│       ├── load.py         # write outputs
│       └── cli.py          # entry point: parse arguments, call the others
└── tests/
    └── test_transform.py
\`\`\`

\`\`\`python
# in cli.py
from kestrel_etl.transform import clean_orders     # import a name from a module
import kestrel_etl.load as load                     # import a module under a short name
\`\`\`

Avoid \`from module import *\`: nobody can tell where a name came from, and names collide silently.

### The \`__main__\` guard

When Python **runs** a file, its \`__name__\` is \`"__main__"\`; when the file is **imported**, \`__name__\` is the module's name. So:

\`\`\`python
def main() -> None:
    ...

if __name__ == "__main__":     # only when run as a script, not when imported by tests
    main()
\`\`\`

Without the guard, importing the module in a test would run the whole pipeline.

### How imports are found

\`import x\` searches the directories in \`sys.path\`: the script's directory (or the current directory), then the standard library, then the **site-packages** of the active environment — where installed packages live. That last part is why the active environment decides which pandas you get.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-main-guard',
              prompt: 'Why do scripts end with `if __name__ == "__main__": main()`?',
              options: [
                'It is required for the file to run at all',
                'So that importing the file (for example from a test) does not execute the pipeline',
                'It makes the script run in a virtual environment',
                'It enables type checking',
              ],
              answer: 1,
              explanation: 'When a file is imported, `__name__` is the module name, so the guarded code does not run. When it is executed directly, `__name__` is "__main__" and `main()` runs.',
              tags: ['python-modules'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Virtual environments

A **virtual environment** (venv) is a folder (usually \`.venv/\`) containing a link to a Python interpreter plus its own private \`site-packages\`. "Activating" it just puts its \`bin/\` first on your \`PATH\`.

\`\`\`mermaid
flowchart LR
  subgraph Machine
    PY[System / uv-managed Python 3.12]
    subgraph A["kestrel-etl/.venv"]
      A1[pandas 2.2] --- A2[requests 2.32]
    end
    subgraph B["experiments/.venv"]
      B1[pandas 3.0] --- B2[polars 2.x]
    end
  end
  PY --> A
  PY --> B
\`\`\`

### Option 1 (recommended): uv

[uv](https://docs.astral.sh/uv/) is a fast Python package and project manager written in Rust. It installs Python versions, creates the venv, resolves dependencies and writes a lock file — replacing pip, venv, pip-tools and pyenv in one tool. It is light (a single binary) and very fast even on an old laptop.

**macOS (Apple Silicon or Intel):**

\`\`\`bash
brew install uv                       # or: curl -LsSf https://astral.sh/uv/install.sh | sh
uv --version
\`\`\`

**Linux (Ubuntu/Debian-like):**

\`\`\`bash
curl -LsSf https://astral.sh/uv/install.sh | sh    # installs into ~/.local/bin
source ~/.bashrc                                     # or open a new terminal so PATH updates
uv --version
\`\`\`

**Daily workflow (same on both):**

\`\`\`bash
uv init kestrel-etl && cd kestrel-etl   # creates pyproject.toml, .python-version, main.py
uv python pin 3.12                      # use Python 3.12 for this project (downloads it if missing)
uv add pandas requests                  # add dependencies -> pyproject.toml + uv.lock + .venv
uv add --dev pytest ruff mypy           # development-only tools
uv run python main.py                   # run inside the project environment (auto-syncs)
uv run pytest                           # run tests
uv sync                                 # on another machine: recreate .venv exactly from uv.lock
\`\`\`

You do not even need to activate the environment: \`uv run\` always uses the project's \`.venv\`.

### Option 2: the standard library's venv + pip

Useful when uv is not available (some company servers):

\`\`\`bash
# Ubuntu/Debian may need the venv module first:
sudo apt install python3-venv python3-pip
python3 -m venv .venv
source .venv/bin/activate              # prompt now shows (.venv)
python -m pip install pandas requests
python -m pip freeze > requirements.txt   # snapshot of exact installed versions
deactivate
\`\`\`

Always call pip as \`python -m pip\` so it installs into the interpreter you think it does.

### Resource and cost notes

Everything here is free and offline after the first download. A venv with pandas and NumPy takes ~150–250 MB of disk; the 8 GB Ryzen laptop copes easily. uv keeps a global cache, so a second project reusing the same versions installs in seconds without extra downloads. Delete an environment with \`rm -rf .venv\` — it can always be recreated from the lock file. Never commit \`.venv/\` to git; add it to \`.gitignore\`.

`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-venv-purpose',
              prompt: 'What problem does a virtual environment solve?',
              options: [
                'It makes Python code run faster',
                'It isolates each project\'s installed packages so different projects can use different versions',
                'It encrypts your source code',
                'It replaces the need for git',
              ],
              answer: 1,
              explanation: 'A venv has its own site-packages, so installing or upgrading a package for one project cannot break another. It has no effect on speed, security or version control.',
              tags: ['python-venv'],
            },
          ],
        },
        {
          type: 'text',
          md: md`### pyproject.toml and lock files

\`\`\`toml
[project]
name = "kestrel-etl"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
    "pandas>=2.2,<4",
    "requests>=2.32",
]

[dependency-groups]
dev = ["pytest>=8", "ruff>=0.6", "mypy>=1.11"]
\`\`\`

The \`dependencies\` list states **acceptable ranges** (what your code is compatible with). The **lock file** (\`uv.lock\`, or a fully pinned \`requirements.txt\`) records the **exact** versions — including transitive dependencies — that were actually installed and tested. Commit both. Production deploys install from the lock file so they match what passed CI.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p2-q-lockfile',
              prompt: 'A lock file (such as `uv.lock`) should be committed to git so that CI and production install exactly the versions you tested.',
              answer: true,
              explanation: 'pyproject.toml holds compatible ranges; the lock file pins exact versions of every direct and transitive dependency. Committing it makes installs reproducible.',
              tags: ['python-venv', 'python-packaging'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Type hints

Type hints annotate what a function expects and returns. They are **not enforced at run time**, but they are read by:

- **you and your teammates** — the signature becomes documentation that cannot go stale;
- **editors** — accurate autocompletion and inline errors;
- **type checkers** like **mypy** or **pyright**, which analyse the code without running it and catch whole classes of bugs (passing \`None\` where a string is required, a typo in an attribute name, forgetting a return).

### Modern syntax (Python 3.10+)

\`\`\`python
def parse_qty(text: str) -> int | None: ...                 # union: int or None
def totals(rows: list[dict[str, float]]) -> dict[str, float]: ...   # built-in generics
def first_sku(skus: tuple[str, ...]) -> str: ...            # tuple of any length
from collections.abc import Iterable, Iterator
def stream(lines: Iterable[str]) -> Iterator[str]: ...      # accept any iterable
\`\`\`

Old code uses \`typing.List\`, \`typing.Dict\`, \`Optional[int]\` — those still work but the lowercase built-ins and \`|\` are preferred today.

### Describing record shapes

For dicts with known keys (JSON records), use \`TypedDict\`:

\`\`\`python
from typing import TypedDict, NotRequired

class OrderRow(TypedDict):
    order_id: int
    customer_id: str
    total: float
    coupon: NotRequired[str]   # key may be absent

def revenue(rows: list[OrderRow]) -> float:
    return sum(r["total"] for r in rows)
\`\`\`

Now \`r["totl"]\` is flagged by the type checker before the code ever runs. (Dataclasses from the first lesson are typed records too; \`TypedDict\` is for when the data must stay a plain dict, e.g. straight from \`json.loads\`.)

### Running a type checker

\`\`\`bash
uv add --dev mypy
uv run mypy src/            # "Success: no issues found in 5 source files"
\`\`\`

Start lenient and tighten over time (\`--strict\` on new code). In CI, a failing type check blocks the merge just like a failing test.

### Inspecting hints at run time

Hints are stored on the function object, which some libraries (dataclasses, Pydantic, FastAPI) use:

\`\`\`python
import typing
typing.get_type_hints(parse_qty)   # {'text': <class 'str'>, 'return': int | None}
\`\`\`

### Real-world use

On the Kestrel data team, every new module ships with type hints, and CI runs \`ruff\` (style and lint), \`mypy\` (types) and \`pytest\` (behaviour) on each pull request. The \`pyproject.toml\` pins Python to 3.12 and the lock file guarantees the Airflow workers run exactly the pandas version the tests used. When an upgrade is wanted, someone runs \`uv lock --upgrade-package pandas\`, CI proves nothing broke, and the lock file change is reviewed like code.`,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Parsing TOML without installing anything',
          md: md`Since Python 3.11 the standard library includes \`tomllib\` for reading TOML (it cannot write it). That is all you need to read \`pyproject.toml\` in tooling scripts — for example to check that every dependency has a lower version bound, which is the exercise below.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-pyproject-audit',
            title: 'Audit a pyproject.toml with tomllib and type hints',
            difficulty: 'intermediate',
            tags: ['python-packaging', 'python-typing', 'python-modules'],
            files: {
              'pyproject.toml': '[project]\nname = "kestrel-etl"\nversion = "0.1.0"\nrequires-python = ">=3.12"\ndependencies = [\n    "pandas>=2.2,<4",\n    "requests>=2.32",\n    "python-dateutil",\n    "PyYAML ~= 6.0",\n    "numpy==2.1.3",\n]\n\n[dependency-groups]\ndev = ["pytest>=8", "ruff"]\n',
            },
            prompt: md`Write a small, **fully type-annotated** audit tool for \`pyproject.toml\`:

1. \`load_pyproject(path: Path) -> dict[str, Any]\` — read the file with \`tomllib\` (open it in **binary** mode, \`"rb"\`, as tomllib requires).
2. \`dependency_names(project: dict[str, Any]) -> list[str]\` — the runtime dependency **names** only (e.g. \`"pandas>=2.2,<4"\` → \`"pandas"\`, \`"PyYAML ~= 6.0"\` → \`"pyyaml"\`), lower-cased, in file order.
3. \`unpinned(project: dict[str, Any]) -> list[str]\` — names of runtime dependencies that have **no version specifier at all**.

Every parameter and return value must have a type annotation (the tests inspect them).`,
            starter: md`import tomllib
from pathlib import Path
from typing import Any


def load_pyproject(path):
    with open(path) as f:
        return tomllib.load(f)


def dependency_names(project):
    return []


def unpinned(project):
    return []
`,
            hints: [
              '`tomllib.load` needs a binary file: `with open(path, "rb") as f: return tomllib.load(f)`.',
              'Dependencies are at `project["project"]["dependencies"]`. A name ends at the first character that is not a letter, digit, `-`, `_` or `.`: `re.match(r"[A-Za-z0-9._-]+", spec).group(0)`.',
              'A dependency is unpinned when the text after the name, stripped, is empty: `spec[len(name):].strip() == ""`.',
              'Annotate like `def unpinned(project: dict[str, Any]) -> list[str]:`.',
            ],
            solution: md`import re
import tomllib
from pathlib import Path
from typing import Any

_NAME = re.compile(r"[A-Za-z0-9._-]+")


def load_pyproject(path: Path) -> dict[str, Any]:
    with open(path, "rb") as f:
        return tomllib.load(f)


def _split(spec: str) -> tuple[str, str]:
    """Return (normalised name, version specifier) for a dependency string."""
    spec = spec.strip()
    match = _NAME.match(spec)
    if match is None:
        raise ValueError(f"cannot parse dependency: {spec!r}")
    name = match.group(0)
    return name.lower(), spec[len(name):].strip()


def dependency_names(project: dict[str, Any]) -> list[str]:
    return [_split(d)[0] for d in project["project"]["dependencies"]]


def unpinned(project: dict[str, Any]) -> list[str]:
    return [name for name, version in map(_split, project["project"]["dependencies"]) if not version]


project = load_pyproject(Path("pyproject.toml"))
print(dependency_names(project), unpinned(project))
`,
            solutionExplanation: md`\`tomllib\` parses bytes (TOML must be UTF-8, so the library decodes it itself), hence \`"rb"\`. The result is plain dicts and lists.

A dependency string follows the PEP 508 shape *name + optional specifier*. A regex that matches the leading run of valid name characters splits the two parts robustly, whether or not there is a space before \`~=\`. Names are lower-cased because package names are case-insensitive (\`PyYAML\` and \`pyyaml\` are the same project).

Factoring \`_split\` into one helper guarantees both public functions parse the same way. The annotations (\`dict[str, Any]\`, \`list[str]\`, \`tuple[str, str]\`) cost nothing at run time and let mypy verify every caller.`,
            tests: [
              {
                name: 'load_pyproject parses the file',
                code: md`p = load_pyproject(Path("pyproject.toml"))
assert p["project"]["name"] == "kestrel-etl", "did you open the file in binary mode ('rb')?"`,
              },
              {
                name: 'dependency_names extracts normalised names in order',
                code: md`names = dependency_names(load_pyproject(Path("pyproject.toml")))
assert names == ["pandas", "requests", "python-dateutil", "pyyaml", "numpy"], f"got {names}"`,
              },
              {
                name: 'unpinned finds dependencies without a version specifier',
                code: md`result = unpinned(load_pyproject(Path("pyproject.toml")))
assert result == ["python-dateutil"], f"got {result}"`,
              },
              {
                name: 'all three functions are fully type-annotated',
                code: md`import typing
for fn in (load_pyproject, dependency_names, unpinned):
    hints = typing.get_type_hints(fn)
    params = [p for p in fn.__code__.co_varnames[: fn.__code__.co_argcount]]
    missing = [p for p in params if p not in hints]
    assert not missing, f"{fn.__name__}: parameters without annotation: {missing}"
    assert "return" in hints, f"{fn.__name__} has no return annotation"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Installing packages globally with `pip install` (or `sudo pip`) instead of into a project environment.',
        'Running `pip` that belongs to a different interpreter than `python` — use `python -m pip` or `uv add`.',
        'Committing `.venv/` to git, or forgetting to commit the lock file.',
        'Leaving dependencies completely unpinned in production code.',
        'Naming your own file after a library (`pandas.py`, `json.py`) so imports load your file instead.',
        'Using `from x import *` and losing track of where names come from.',
      ],
      troubleshooting: [
        { problem: "`ModuleNotFoundError: No module named 'pandas'`", fix: 'The active interpreter is not the project environment. Use `uv run python ...`, or activate `.venv` (`source .venv/bin/activate`) and check `which python`.' },
        { problem: '`error: externally-managed-environment` when running pip on Ubuntu/Debian or Homebrew Python', fix: 'The system Python is protected (PEP 668). Create a virtual environment (`uv venv` or `python3 -m venv .venv`) and install there.' },
        { problem: '`uv: command not found` right after installing on Linux', fix: 'The installer put uv in `~/.local/bin`. Open a new terminal or run `source ~/.bashrc` (or add `export PATH="$HOME/.local/bin:$PATH"`).' },
        { problem: 'ImportError: circular import', fix: 'Two modules import each other at the top level. Move shared code into a third module, or import inside the function that needs it.' },
      ],
      references: [
        { title: 'Modules (tutorial)', url: 'https://docs.python.org/3/tutorial/modules.html', publisher: PYDOCS },
        { title: 'venv — Creation of virtual environments', url: 'https://docs.python.org/3/library/venv.html', publisher: PYDOCS },
        { title: 'uv documentation', url: 'https://docs.astral.sh/uv/', publisher: 'Astral' },
        { title: 'Writing your pyproject.toml', url: 'https://packaging.python.org/en/latest/guides/writing-pyproject-toml/', publisher: 'Python Packaging Authority' },
        { title: 'typing — Support for type hints', url: 'https://docs.python.org/3/library/typing.html', publisher: PYDOCS },
        { title: 'tomllib — Parse TOML files', url: 'https://docs.python.org/3/library/tomllib.html', publisher: PYDOCS },
        { title: 'mypy documentation', url: 'https://mypy.readthedocs.io/en/stable/', publisher: 'mypy project' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p2-m2-quiz-1',
      prompt: 'Where should validation of a record\'s invariants (e.g. "quantity must be positive") live in a dataclass?',
      options: ['In `__repr__`', 'In `__post_init__`', 'In a global function called after every use', 'In `__eq__`'],
      answer: 1,
      explanation: '`__post_init__` runs right after the generated `__init__`, so an invalid object can never be created.',
      tags: ['python-dataclasses'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m2-quiz-2',
      prompt: 'A bare `except:` clause also catches `KeyboardInterrupt` (Ctrl-C).',
      answer: true,
      explanation: 'Bare `except:` catches `BaseException`, including `KeyboardInterrupt` and `SystemExit`. Catch specific exceptions instead.',
      tags: ['python-exceptions'],
    },
    {
      kind: 'mcq',
      id: 'p2-m2-quiz-3',
      prompt: 'Which call creates `data/clean/2026/` including any missing parent folders, without failing if it already exists?',
      options: [
        '`Path("data/clean/2026").mkdir()`',
        '`Path("data/clean/2026").mkdir(parents=True, exist_ok=True)`',
        '`Path("data/clean/2026").touch()`',
        '`open("data/clean/2026", "w")`',
      ],
      answer: 1,
      explanation: '`parents=True` creates intermediate directories and `exist_ok=True` suppresses the error when the folder exists. `touch` creates a file, not a directory.',
      tags: ['python-pathlib'],
    },
    {
      kind: 'fill',
      id: 'p2-m2-quiz-4',
      prompt: 'The statement that guarantees a file is closed even if an exception happens is the ___ statement.',
      answers: [['with']],
      explanation: '`with open(...) as f:` uses the file object as a context manager, which closes it on exit from the block.',
      tags: ['python-context-managers'],
    },
    {
      kind: 'mcq',
      id: 'p2-m2-quiz-5',
      prompt: 'What makes writing to `report.tmp` and then calling `Path("report.tmp").replace("report.csv")` safer than writing `report.csv` directly?',
      options: [
        'It compresses the file',
        'Readers see either the old complete file or the new complete file, never a half-written one',
        'It is faster',
        'It sets the file encoding',
      ],
      answer: 1,
      explanation: 'A rename within one filesystem is atomic. If the job crashes while writing the temp file, the previous good report is untouched.',
      tags: ['python-files'],
    },
    {
      kind: 'mcq',
      id: 'p2-m2-quiz-6',
      prompt: 'Which pair correctly describes `pyproject.toml` dependencies vs a lock file?',
      options: [
        'Both pin exact versions',
        'pyproject.toml: compatible ranges for direct dependencies; lock file: exact versions of all (including transitive) dependencies',
        'pyproject.toml: exact versions; lock file: ranges',
        'The lock file lists only development tools',
      ],
      answer: 1,
      explanation: 'You declare what you are compatible with; the resolver records exactly what it installed so installs are reproducible.',
      tags: ['python-packaging'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m2-quiz-7',
      prompt: 'Python refuses to call `def f(x: int)` with `f("5")`.',
      answer: false,
      explanation: 'Annotations are not enforced at run time. A type checker such as mypy would flag the call before running.',
      tags: ['python-typing'],
    },
    {
      kind: 'mcq',
      id: 'p2-m2-quiz-8',
      prompt: 'Which relationship is a good use of inheritance?',
      options: [
        '`class Order(list)` so an order "is a" list of lines',
        '`class MissingColumnError(DataQualityError)`',
        '`class ApiToPostgresPipeline(ApiPipeline, PostgresPipeline)`',
        '`class Customer(Order)`',
      ],
      answer: 1,
      explanation: 'Exception hierarchies are genuine "is-a" relationships with a stable interface, and let callers catch a whole category. The others mix up "has-a" with "is-a" and are better modelled with composition.',
      tags: ['python-oop', 'python-exceptions'],
    },
    {
      kind: 'fill',
      id: 'p2-m2-quiz-9',
      prompt: 'With uv, add pandas as a dependency of the current project with `uv ___ pandas`.',
      answers: [['add']],
      explanation: '`uv add` updates pyproject.toml and uv.lock and installs into the project\'s .venv.',
      tags: ['python-venv'],
    },
    {
      kind: 'mcq',
      id: 'p2-m2-quiz-10',
      prompt: 'The modern annotation for "a list of strings, or None" is:',
      options: ['`List[str] or None`', '`list[str] | None`', '`list(str) | None`', '`[str] | None`'],
      answer: 1,
      explanation: 'Since Python 3.9 built-in collections are generic (`list[str]`) and since 3.10 unions use `|`.',
      tags: ['python-typing'],
    },
    {
      kind: 'mcq',
      id: 'p2-m2-quiz-11',
      prompt: 'Opening a supplier file fails with `UnicodeDecodeError: \'utf-8\' codec can\'t decode byte 0xe9`. What is the most responsible fix?',
      options: [
        'Add `errors="ignore"`',
        'Find out the real encoding (likely cp1252/latin-1) and pass it explicitly',
        'Open in binary mode and skip the rows that fail',
        'Retry until it works',
      ],
      answer: 1,
      explanation: 'The bytes are valid in another encoding (0xe9 is "é" in latin-1/cp1252). Ignoring errors silently corrupts names; the right fix is the correct, explicit encoding agreed with the producer.',
      tags: ['python-encodings'],
    },
  ],
  assignment: {
    title: 'A validated config loader',
    md: md`Pipelines are driven by configuration. Write a loader that turns a JSON config file into a **frozen dataclass**, failing loudly with a custom error when the config is invalid. This is exactly how production jobs avoid running with a typo in a path or a negative batch size.

Requirements:

- \`class ConfigError(Exception)\`.
- \`@dataclass(frozen=True) class JobConfig\` with \`source_dir: Path\`, \`output_dir: Path\`, \`batch_size: int = 500\`, \`dry_run: bool = False\`.
- \`load_config(path)\` reads JSON (UTF-8), converts the two directories to \`Path\`, applies defaults for missing optional keys, and raises \`ConfigError\` (chained with \`from\` where there is an underlying exception) when: the file is missing, the JSON is invalid, a required key is missing, \`batch_size\` is not a positive integer, or \`dry_run\` is not a boolean.`,
    exercise: {
      kind: 'python',
      id: 'p2-m2-assignment',
      title: 'Validated, frozen job configuration',
      difficulty: 'intermediate',
      tags: ['python-dataclasses', 'python-exceptions', 'python-files'],
      files: {
        'config/good.json': '{"source_dir": "data/inbox", "output_dir": "data/clean", "batch_size": 1000}',
        'config/minimal.json': '{"source_dir": "in", "output_dir": "out"}',
        'config/broken.json': '{"source_dir": "in", "output_dir": ',
        'config/missing_key.json': '{"source_dir": "in"}',
        'config/bad_batch.json': '{"source_dir": "in", "output_dir": "out", "batch_size": -5}',
        'config/bad_dry_run.json': '{"source_dir": "in", "output_dir": "out", "dry_run": "yes"}',
      },
      prompt: md`Implement \`ConfigError\`, the frozen \`JobConfig\` dataclass and \`load_config(path)\` as described in the assignment. Config files are in \`config/\`.`,
      starter: md`import json
from dataclasses import dataclass
from pathlib import Path


@dataclass
class JobConfig:
    source_dir: str
    output_dir: str


def load_config(path):
    data = json.loads(open(path).read())
    return JobConfig(**data)
`,
      hints: [
        'Define `class ConfigError(Exception): pass` and decorate `JobConfig` with `@dataclass(frozen=True)`, using `Path` types and defaults `batch_size: int = 500`, `dry_run: bool = False`.',
        'Catch `FileNotFoundError` and `json.JSONDecodeError` separately and `raise ConfigError(...) from exc`.',
        'Check required keys with `missing = [k for k in ("source_dir", "output_dir") if k not in data]`.',
        '`isinstance(True, int)` is True! Validate batch_size with `type(batch) is int and batch > 0` (or exclude bool explicitly), and dry_run with `isinstance(dry, bool)`.',
      ],
      solution: md`import json
from dataclasses import dataclass
from pathlib import Path


class ConfigError(Exception):
    """The job configuration is missing or invalid."""


@dataclass(frozen=True)
class JobConfig:
    source_dir: Path
    output_dir: Path
    batch_size: int = 500
    dry_run: bool = False


def load_config(path):
    path = Path(path)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise ConfigError(f"config file not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise ConfigError(f"invalid JSON in {path}: {exc}") from exc

    missing = [k for k in ("source_dir", "output_dir") if k not in data]
    if missing:
        raise ConfigError(f"{path}: missing required keys {missing}")

    batch = data.get("batch_size", 500)
    if type(batch) is not int or batch <= 0:
        raise ConfigError(f"{path}: batch_size must be a positive integer, got {batch!r}")
    dry = data.get("dry_run", False)
    if not isinstance(dry, bool):
        raise ConfigError(f"{path}: dry_run must be true or false, got {dry!r}")

    return JobConfig(Path(data["source_dir"]), Path(data["output_dir"]), batch, dry)
`,
      solutionExplanation: md`Every failure mode becomes one **domain** error type (\`ConfigError\`) with a message naming the file and the bad value, chained to the low-level cause where one exists. The orchestrator only needs \`except ConfigError\`.

\`type(batch) is not int\` deliberately rejects \`True\` (which *is* an \`int\` subclass) and floats like \`500.0\`. The frozen dataclass means no later code can mutate the config mid-run.`,
      tests: [
        {
          name: 'loads a full config with Path objects',
          code: md`cfg = load_config("config/good.json")
assert cfg.source_dir == Path("data/inbox") and isinstance(cfg.output_dir, Path), f"got {cfg!r}"
assert cfg.batch_size == 1000 and cfg.dry_run is False, f"got {cfg!r}"`,
        },
        {
          name: 'applies defaults and is frozen',
          code: md`import dataclasses
cfg = load_config("config/minimal.json")
assert cfg.batch_size == 500 and cfg.dry_run is False, f"defaults not applied: {cfg!r}"
try:
    cfg.batch_size = 1
except dataclasses.FrozenInstanceError:
    pass
else:
    raise AssertionError("JobConfig must be frozen")`,
        },
        {
          name: 'missing file and invalid JSON raise chained ConfigError',
          code: md`import json
for p, cause in [("config/nope.json", FileNotFoundError), ("config/broken.json", json.JSONDecodeError)]:
    try:
        load_config(p)
    except ConfigError as e:
        assert isinstance(e.__cause__, cause), f"{p}: ConfigError should be chained from {cause.__name__}"
    else:
        raise AssertionError(f"{p} should raise ConfigError")`,
        },
        {
          name: 'invalid values raise ConfigError',
          code: md`for p in ["config/missing_key.json", "config/bad_batch.json", "config/bad_dry_run.json"]:
    try:
        load_config(p)
    except ConfigError:
        pass
    else:
        raise AssertionError(f"{p} should raise ConfigError")`,
        },
      ],
    },
  },
};
