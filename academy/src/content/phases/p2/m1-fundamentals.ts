import type { Module } from '../../types';
import { md } from './md';

const PYDOCS = 'Python Software Foundation';

export const m1Fundamentals: Module = {
  id: 'p2-m1-python-fundamentals',
  title: 'Python Fundamentals for Data Work',
  summary:
    'Values and types, control flow, functions, scope, comprehensions and the four core data structures — taught through the everyday work of an e-commerce data team.',
  objectives: [
    'Predict the type and truthiness of any basic Python value and convert between types safely',
    'Write functions with clear parameters, defaults and return values, and explain Python scope (LEGB)',
    'Use list, dict and set comprehensions to transform records',
    'Choose between list, tuple, dict and set based on access pattern and time complexity',
    'Use collections.Counter and defaultdict to count and group records',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p2-values-types-control-flow',
      title: 'Values, types, operators and control flow',
      summary:
        'How Python represents numbers, text, booleans and None, how names point at values, and how if/for/while turn raw records into decisions.',
      minutes: 50,
      objectives: [
        'Explain that Python variables are names bound to objects, not boxes',
        'Distinguish int, float, Decimal, str, bool and None and convert between them',
        'Predict the truthiness of common values and avoid the "0 is falsy" bug',
        'Write if/elif/else, for and while loops, including break and continue',
        'Use f-strings to produce readable log and report lines',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why this lesson exists

Every data pipeline you will ever build does the same three things at the smallest scale: it **reads a value**, it **decides something about it**, and it **produces a new value**. A price arrives as the text \`"19.90"\`, and you must turn it into a number. An order status is \`"cancelled"\`, and you must skip it. A quantity is missing, and you must not crash.

Throughout this phase we follow the data team at **Kestrel Goods**, a fictional online shop. Their warehouse sends CSV exports, their payment provider exposes an API, and analysts want clean daily revenue. Before we can build any of that, we need precise control over Python's basic building blocks — because most production data bugs are not exotic: they are a string that looked like a number, a \`0\` that was treated as "missing", or a float that could not represent \`0.1\` exactly.

**When is plain Python the wrong tool?** For aggregating millions of rows you will use SQL, pandas, Polars or DuckDB (Module 4 and later phases). But even then you write plain Python around them: configuration, file handling, API calls, validation and orchestration. Fluency here pays off everywhere.`,
        },
        {
          type: 'text',
          md: md`## Names point at objects

In many languages a variable is a box that holds a value. In Python a variable is a **name** (a label) that is **bound** to an object living in memory.

\`\`\`python
price = 19.90          # the name "price" now refers to a float object
discounted = price     # a second name for the SAME object
price = 17.50          # "price" is re-bound to a new object; "discounted" still sees 19.90
print(discounted)      # 19.9
\`\`\`

This matters later with **mutable** objects (lists, dicts): two names can point to one list, and changing it through one name is visible through the other. For immutable objects (numbers, strings, tuples) you can never change the object itself — you only re-bind names — so the surprise cannot happen.

Every object has a **type**, which decides what operations make sense:

| Type | Example | Typical data-engineering use |
|---|---|---|
| \`int\` | \`42\`, \`-7\`, \`10_000_000\` | counts, IDs, quantities (arbitrary precision — never overflows) |
| \`float\` | \`19.9\`, \`1e-3\`, \`float("nan")\` | measurements, ratios; **not** money |
| \`decimal.Decimal\` | \`Decimal("19.90")\` | money and anything that must add up exactly |
| \`str\` | \`"DE"\`, \`'order-17'\` | text, codes, raw fields from files and APIs |
| \`bool\` | \`True\`, \`False\` | flags (\`is_active\`) — note \`bool\` is a subclass of \`int\` |
| \`NoneType\` | \`None\` | "no value / unknown", like SQL \`NULL\` |

Use \`type(x)\` to inspect and \`isinstance(x, int)\` to test (it also accepts subclasses, which is usually what you want).`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Floats cannot hold most decimals exactly',
          md: md`\`0.1 + 0.2 == 0.3\` is \`False\` in Python (and in every language using IEEE-754 binary floats): the result is \`0.30000000000000004\`. For money, parse into \`Decimal\` from the **string** (\`Decimal("0.10")\`, not \`Decimal(0.1)\`), or store integer cents. Compare floats with \`math.isclose(a, b)\`.`,
        },
        {
          type: 'text',
          md: md`## Operators you will use daily

- Arithmetic: \`+ - * /\` (true division, always returns float), \`//\` (floor division), \`%\` (remainder), \`**\` (power). \`7 // 2 == 3\`, \`7 % 2 == 1\` — handy for batching: "row \`i\` goes to batch \`i // 1000\`".
- Comparison: \`== != < <= > >=\`. They can be **chained**: \`0 <= discount <= 1\`.
- Boolean: \`and\`, \`or\`, \`not\`. They **short-circuit**: in \`row and row["qty"] > 0\` the second part only runs if \`row\` is truthy, which protects you from errors.
- Identity: \`is\` / \`is not\` checks "same object". Use it **only** for \`None\` (\`if value is None:\`), never to compare numbers or strings.
- Membership: \`in\` — \`status in {"cancelled", "returned"}\`.

### Converting types (parsing)

Data from files and APIs almost always arrives as text. Converting is called **parsing** or **casting**:

\`\`\`python
int("42")          # 42
float("19.90")     # 19.9
int("19.90")       # ValueError — int() refuses a decimal string
int(float("19.90"))# 19 (truncates toward zero!)
str(42)            # "42"
bool("False")      # True  <- any non-empty string is truthy!
\`\`\`

The last line is a classic bug: reading a CSV column \`is_active\` with values \`"True"\`/\`"False"\` and wrapping it in \`bool()\` makes every row active. Compare the text instead: \`value.strip().lower() in {"true", "1", "yes"}\`.

### Truthiness

In a condition, Python asks each object whether it is "truthy". **Falsy** values are: \`False\`, \`None\`, \`0\`, \`0.0\`, \`""\`, and empty containers (\`[]\`, \`{}\`, \`set()\`, \`()\`). Everything else is truthy.

\`\`\`python
quantity = 0
if not quantity:          # BUG if you meant "missing": 0 is a valid quantity!
    print("missing")
if quantity is None:      # correct test for "missing"
    print("missing")
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-truthy-bool-string',
              prompt: 'A CSV column holds the text `"False"`. What does `bool("False")` return?',
              options: ['`False`', '`True`', 'It raises `ValueError`', '`None`'],
              answer: 1,
              explanation:
                '`bool()` on a string only checks whether it is empty. `"False"` is a non-empty string, so it is truthy and `bool("False")` is `True`. Python never interprets the *content* of the string. To parse booleans, compare the normalised text (`s.strip().lower() in {"true","1","yes"}`).',
              tags: ['python-types', 'python-truthiness'],
            },
            {
              kind: 'mcq',
              id: 'p2-q-none-check',
              prompt:
                'A function returns the quantity of an order line, or `None` when the source field was empty. Which condition correctly detects the *missing* case without misclassifying real values?',
              options: ['`if not qty:`', '`if qty == 0:`', '`if qty is None:`', '`if qty == False:`'],
              answer: 2,
              explanation:
                '`qty is None` is true only for the missing case. `not qty` is also true for a legitimate quantity of `0`. `qty == 0` misses `None` entirely, and `qty == False` is true for `0` because `bool` is a subclass of `int`.',
              tags: ['python-truthiness', 'python-none'],
            },
            {
              kind: 'fill',
              id: 'p2-q-floor-div',
              prompt: 'Rows are written in batches of 500. Row number 1234 (counting from 0) goes into batch `1234 ___ 500`, which equals 2.',
              answers: [['//']],
              explanation: '`//` is floor division: `1234 // 500 == 2`. Plain `/` would give `2.468`, a float that is not a batch number.',
              tags: ['python-operators'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Control flow: making decisions

### if / elif / else

Python uses **indentation** (4 spaces by convention) to group statements. The first branch whose condition is truthy runs; the rest are skipped.

\`\`\`python
def shipping_band(weight_kg: float) -> str:
    if weight_kg <= 0:
        return "invalid"
    elif weight_kg < 2:
        return "parcel"
    elif weight_kg < 30:
        return "package"
    else:
        return "freight"
\`\`\`

Order matters: put the most specific / invalid cases first. Since Python 3.10 there is also \`match\` (structural pattern matching), which shines when dispatching on the *shape* of nested data such as API events — we use it sparingly in this course.

### for loops: iterate over things

A \`for\` loop walks over any **iterable** — a list, a string, a file, a dict, a range.

\`\`\`python
statuses = ["placed", "shipped", "cancelled", "delivered"]
for position, status in enumerate(statuses, start=1):
    print(f"{position}: {status}")

for order_id, total in zip([101, 102], [59.0, 12.5]):   # walk two lists in step
    print(order_id, total)

for i in range(0, 10, 3):    # 0, 3, 6, 9 — start, stop (exclusive), step
    ...
\`\`\`

Prefer \`enumerate\` over \`range(len(items))\`, and \`zip\` over indexing two lists by position — it reads better and avoids off-by-one errors.

### while loops: repeat until a condition changes

Use \`while\` when you do **not** know the number of iterations up front — the classic data-engineering case is "keep fetching API pages until there is no next page" (Module 3).

\`\`\`python
attempt = 0
while attempt < 3:
    attempt += 1
    if try_upload():
        break            # leave the loop early
else:
    print("gave up")     # a loop's else runs only if no break happened
\`\`\`

- \`break\` exits the innermost loop.
- \`continue\` skips to the next iteration — perfect for "skip invalid rows".
- Always make sure a \`while\` loop changes something its condition depends on, or it never ends.

### f-strings

Formatted string literals build readable messages:

\`\`\`python
order_id, total, items = 1042, 1234.5, 3
print(f"order {order_id}: {items} items, total {total:,.2f} EUR")
# order 1042: 3 items, total 1,234.50 EUR
print(f"{order_id=}")   # debugging shortcut -> order_id=1042
\`\`\`

The part after \`:\` is a *format spec*: \`,.2f\` means thousands separator, 2 decimals, fixed-point; \`>8\` right-aligns in 8 characters; \`%\` formats a ratio as a percentage.`,
        },
        {
          type: 'text',
          md: md`## Putting it together: classifying raw order lines

Here is the shape of almost every cleaning step you will write: loop over records, skip the bad ones with \`continue\`, convert types, decide, accumulate.

\`\`\`mermaid
flowchart LR
  A[raw text field] --> B{empty or invalid?}
  B -- yes --> C[record as None / skip]
  B -- no --> D[strip & convert type]
  D --> E{business rule}
  E --> F[label / aggregate]
\`\`\`

\`\`\`python
raw_amounts = [" 19.90", "$1,250.00", "", "n/a", "0"]
total = 0.0
skipped = 0
for text in raw_amounts:
    cleaned = text.strip().replace("$", "").replace(",", "")
    if cleaned == "":
        skipped += 1
        continue
    try:
        total += float(cleaned)
    except ValueError:            # "n/a" cannot be parsed
        skipped += 1
print(f"total={total:.2f} skipped={skipped}")   # total=1269.90 skipped=2
\`\`\`

(We look at \`try/except\` properly in Module 2; here it simply catches the failed conversion.)

### How a data team uses this

At Kestrel Goods, the nightly job that loads the warehouse export begins with exactly this kind of code: normalising currency strings, rejecting rows with impossible values (negative quantities), and **counting** what was skipped so that the morning report can say "312 rows rejected" instead of silently losing data. Silent data loss is the worst outcome in data engineering — a count you can alert on is the fix.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Strip first, then test',
          md: md`Fields from CSV files and spreadsheets very often carry invisible leading/trailing spaces or a trailing \`\r\`. Call \`.strip()\` before comparing or converting, and normalise case with \`.lower()\` before comparing categories like \`"Shipped"\` vs \`"shipped"\`.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-parse-amount',
            title: 'Parse messy amounts and size the order',
            difficulty: 'beginner',
            tags: ['python-types', 'python-control-flow', 'python-strings'],
            prompt: md`The payments export contains amounts as text, written by humans and three different systems. Implement two functions:

1. \`parse_amount(text)\` — returns the amount as a \`float\`, or \`None\` if it cannot be parsed. It must:
   - ignore surrounding whitespace,
   - remove a leading \`$\` or \`€\` sign and thousands separators (\`,\`),
   - return \`None\` for an empty string or for text that is not a number (for example \`"n/a"\`).
2. \`order_size(amount)\` — returns \`"invalid"\` if \`amount\` is \`None\` or negative, \`"small"\` if it is below 50, \`"medium"\` if it is below 200, and \`"large"\` otherwise. Note: an amount of exactly \`0\` is a valid (small) order — think about truthiness!`,
            starter: md`def parse_amount(text):
    # 1. strip whitespace  2. remove $ € and ,  3. convert, or return None
    pass


def order_size(amount):
    pass


print(parse_amount(" $1,250.00 "), order_size(parse_amount("0")))
`,
            hints: [
              'Chain string methods: `text.strip().replace("$", "")` and so on, then check for an empty string before converting.',
              'Wrap `float(cleaned)` in `try: ... except ValueError: return None` so text like "n/a" returns None instead of crashing.',
              'In `order_size`, test `amount is None or amount < 0` first. Do NOT use `if not amount`, because 0 is falsy but valid.',
              'Then: `if amount < 50: return "small"`, `elif amount < 200: return "medium"`, `else: return "large"`.',
            ],
            solution: md`def parse_amount(text):
    cleaned = text.strip().replace("$", "").replace("€", "").replace(",", "")
    if cleaned == "":
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def order_size(amount):
    if amount is None or amount < 0:
        return "invalid"
    if amount < 50:
        return "small"
    elif amount < 200:
        return "medium"
    else:
        return "large"


print(parse_amount(" $1,250.00 "), order_size(parse_amount("0")))
`,
            solutionExplanation: md`The function **normalises first** (strip, remove symbols), then handles the empty case explicitly, then lets \`float()\` decide whether the rest is a number, catching \`ValueError\` instead of trying to predict every bad input.

In \`order_size\` the missing/invalid test comes first and uses \`is None\` — so \`0\` correctly becomes \`"small"\`. Because each \`if\` returns, the order of the branches encodes the thresholds: by the time we test \`< 200\` we already know the amount is at least 50.`,
            tests: [
              {
                name: 'parses plain and padded numbers',
                code: md`assert parse_amount("19.90") == 19.9, f"parse_amount('19.90') returned {parse_amount('19.90')!r}"
assert parse_amount("  42 ") == 42.0, "surrounding whitespace must be ignored"`,
              },
              {
                name: 'removes currency signs and thousands separators',
                code: md`assert parse_amount("$1,250.00") == 1250.0, f"got {parse_amount('$1,250.00')!r} for '$1,250.00'"
assert parse_amount("€3,000") == 3000.0, f"got {parse_amount('€3,000')!r} for '€3,000'"`,
              },
              {
                name: 'returns None for empty or non-numeric text',
                code: md`assert parse_amount("") is None, "empty string should give None"
assert parse_amount("   ") is None, "whitespace-only should give None"
assert parse_amount("n/a") is None, "'n/a' should give None, not raise"`,
              },
              {
                name: 'sizes orders, treating 0 as a valid small order',
                code: md`assert order_size(0) == "small", f"order_size(0) returned {order_size(0)!r}; 0 is a valid amount"
assert order_size(49.99) == "small"
assert order_size(50) == "medium", "50 is not below 50, so it is medium"
assert order_size(199.99) == "medium"
assert order_size(200) == "large"`,
              },
              {
                name: 'flags None and negative amounts as invalid',
                code: md`assert order_size(None) == "invalid", "None must be 'invalid'"
assert order_size(-5) == "invalid", "negative amounts must be 'invalid'"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p2-q-while-else',
              prompt: 'The `else` block attached to a `while` loop runs only when the loop finished without hitting `break`.',
              answer: true,
              explanation:
                'Loop `else` means "no break happened". It is useful for retry loops: `break` on success, and the `else` branch handles "all attempts failed".',
              tags: ['python-control-flow'],
            },
            {
              kind: 'mcq',
              id: 'p2-q-decimal-money',
              prompt: 'You need to sum 10,000 payment amounts exactly to the cent. Which approach is correct?',
              options: [
                'Convert each amount with `float()` and round the final sum',
                'Convert each amount with `Decimal(float(text))`',
                'Convert each amount with `Decimal(text)` from the original string (or use integer cents)',
                'Convert each amount with `int()`',
              ],
              answer: 2,
              explanation:
                '`Decimal("19.90")` represents the value exactly. Going through `float` first bakes in the binary rounding error (`Decimal(0.1)` is 0.1000000000000000055…). Rounding only the final float sum can still be off by a cent across many rows, and `int()` drops the cents.',
              tags: ['python-types', 'python-decimal'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Using `bool(text)` to parse "True"/"False" strings — every non-empty string is truthy.',
        'Writing `if not value:` when you mean "is missing" — it also fires for 0, 0.0 and "".',
        'Using floats for money and comparing them with `==`.',
        'Comparing with `is` instead of `==` (e.g. `if status is "shipped"`). Use `is` only for `None`.',
        'Forgetting `.strip()` and `.lower()` before comparing category values from files.',
        'A `while` loop whose condition never changes, producing an infinite loop.',
      ],
      troubleshooting: [
        {
          problem: '`ValueError: invalid literal for int() with base 10: \'19.90\'`',
          fix: '`int()` does not accept decimal text. Use `float()` (or `Decimal`) first, or clean the text. Check for stray spaces, currency signs and thousands separators.',
        },
        {
          problem: '`TypeError: can only concatenate str (not "int") to str`',
          fix: 'You added a number to a string. Use an f-string (`f"total: {n}"`) or convert explicitly with `str(n)`.',
        },
        {
          problem: '`IndentationError: unexpected indent` or `expected an indented block`',
          fix: 'Python uses indentation for blocks. Use 4 spaces consistently and never mix tabs and spaces; most editors can show whitespace.',
        },
      ],
      references: [
        { title: 'The Python Tutorial — An Informal Introduction to Python', url: 'https://docs.python.org/3/tutorial/introduction.html', publisher: PYDOCS },
        { title: 'More Control Flow Tools', url: 'https://docs.python.org/3/tutorial/controlflow.html', publisher: PYDOCS },
        { title: 'Built-in Types (truth value testing, numeric types)', url: 'https://docs.python.org/3/library/stdtypes.html', publisher: PYDOCS },
        { title: 'decimal — Decimal fixed point and floating point arithmetic', url: 'https://docs.python.org/3/library/decimal.html', publisher: PYDOCS },
        { title: 'Floating-Point Arithmetic: Issues and Limitations', url: 'https://docs.python.org/3/tutorial/floatingpoint.html', publisher: PYDOCS },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p2-functions-scope-comprehensions',
      title: 'Functions, scope and comprehensions',
      summary:
        'Package logic into small, testable functions, understand where names live (LEGB), and transform collections in one readable line with comprehensions.',
      minutes: 55,
      objectives: [
        'Define functions with positional, keyword, default and keyword-only parameters',
        'Explain the mutable-default-argument trap and avoid it',
        'Describe the LEGB scope rule and why functions should not depend on globals',
        'Write list, dict and set comprehensions with filters',
        'Know when a comprehension hurts readability and a loop is better',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why functions matter so much in data engineering

A data pipeline is a chain of transformations: *parse → validate → clean → enrich → aggregate → write*. If each step is a **function** with a clear input and output, you can test each one in isolation, reuse it in another pipeline, and rerun it safely. If everything lives in one 400-line script with global variables, a bug anywhere can corrupt everything, and you cannot test anything without running the whole thing.

The goal of this lesson: write functions that are **pure** where possible — the output depends only on the inputs, and nothing outside is modified. Pure functions are trivial to test and safe to retry, which is exactly what pipelines need.

## Defining and calling functions

\`\`\`python
def net_amount(unit_price: float, quantity: int, discount: float = 0.0) -> float:
    """Return the line total after a fractional discount (0.1 = 10 %)."""
    return round(unit_price * quantity * (1 - discount), 2)

net_amount(20.0, 3)                       # 60.0  (discount uses its default)
net_amount(20.0, 3, 0.25)                 # 45.0  positional
net_amount(quantity=3, unit_price=20.0)   # keyword arguments: order no longer matters
\`\`\`

- \`def\` creates a function object and binds it to a name.
- Parameters with defaults must come after those without.
- \`return\` sends a value back; a function without \`return\` returns \`None\`.
- The text in triple quotes is a **docstring** — it shows up in \`help(net_amount)\` and in your editor.
- The \`: float\` / \`-> float\` parts are **type hints**; Python does not enforce them at run time, but tools (and readers) use them. Module 2 covers typing.

### Keyword-only parameters

A bare \`*\` in the signature forces callers to name everything after it. Use it for flags and options, so calls are self-documenting:

\`\`\`python
def load_orders(path, *, skip_cancelled=True, encoding="utf-8"):
    ...

load_orders("orders.csv", skip_cancelled=False)   # clear
load_orders("orders.csv", False)                  # TypeError — good, "False" alone is unreadable
\`\`\`

### *args and **kwargs

\`*args\` collects extra positional arguments into a tuple, \`**kwargs\` collects extra keyword arguments into a dict. You will see them in wrappers and decorators; in your own business functions, explicit parameters are clearer.

\`\`\`python
def log_event(name, **fields):
    print(name, fields)

log_event("row_rejected", row=17, reason="negative quantity")
# row_rejected {'row': 17, 'reason': 'negative quantity'}
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The mutable default argument trap',
          md: md`Default values are evaluated **once**, when the function is defined — not on every call.

\`\`\`python
def add_error(msg, errors=[]):   # one shared list for ALL calls!
    errors.append(msg)
    return errors

add_error("a")   # ['a']
add_error("b")   # ['a', 'b']  <- surprise: state leaked between calls
\`\`\`

Use \`None\` as the default and create the list inside: \`def add_error(msg, errors=None): errors = [] if errors is None else errors\`. In a long-running service this bug slowly leaks data from one request into the next.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-mutable-default',
              prompt: md`What does the second call print?

\`\`\`python
def tag(row, seen=[]):
    seen.append(row)
    return len(seen)

tag("a")
print(tag("b"))
\`\`\``,
              options: ['`1`', '`2`', '`0`', 'It raises `TypeError`'],
              answer: 1,
              explanation:
                'The default list is created once when `def` runs and is shared by every call that does not pass `seen`. After `tag("a")` it holds one item, so `tag("b")` appends a second and returns 2. Fix: default to `None` and create a new list inside.',
              tags: ['python-functions'],
            },
            {
              kind: 'truefalse',
              id: 'p2-q-type-hints-runtime',
              prompt: 'Python raises an error at run time if you pass a `str` to a parameter annotated as `int`.',
              answer: false,
              explanation:
                'Type hints are not enforced by the interpreter. They are read by type checkers (mypy, pyright), editors and libraries such as Pydantic that choose to validate. Without such a tool, the wrong type flows through until some operation fails.',
              tags: ['python-functions', 'python-typing'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Scope: where do names live?

When Python sees a name, it looks it up in four places, in order — the **LEGB** rule:

1. **L**ocal — names assigned inside the current function.
2. **E**nclosing — names in any outer function (for nested functions).
3. **G**lobal — names at the top level of the module (the file).
4. **B**uilt-in — \`len\`, \`print\`, \`sum\`, …

\`\`\`mermaid
flowchart TB
  B["Built-in: len, print, sum"] --> G["Global: module-level names (TAX_RATE)"]
  G --> E["Enclosing: outer function's locals"]
  E --> L["Local: names assigned in this function"]
  L -. "lookup starts here and goes outward" .-> B
\`\`\`

\`\`\`python
TAX_RATE = 0.19                      # global (a constant: fine to read)

def gross(net):
    tax = net * TAX_RATE             # 'tax' is local; TAX_RATE found in global scope
    return net + tax

print(tax)                           # NameError: 'tax' only existed inside gross()
\`\`\`

**Assigning** to a name inside a function makes it local for the whole function. So this fails:

\`\`\`python
counter = 0
def count_row():
    counter += 1      # UnboundLocalError: local 'counter' referenced before assignment
\`\`\`

You *could* write \`global counter\`, but do not: functions that mutate globals are hard to test and break when run twice. Pass values in and return results out instead:

\`\`\`python
def count_valid(rows):
    return sum(1 for r in rows if r["qty"] > 0)
\`\`\`

Reading module-level **constants** (UPPER_CASE names like \`TAX_RATE\`) is fine and common.

### Shadowing built-ins

Naming a variable \`list\`, \`dict\`, \`id\`, \`type\`, \`sum\` or \`input\` hides the built-in for the rest of that scope. \`sum = 0\` followed later by \`sum(values)\` gives \`TypeError: 'int' object is not callable\`. Linters (ruff) warn about this.

### Functions are objects

You can pass a function to another function. This is how \`sorted(..., key=...)\`, \`max(..., key=...)\` and \`map\` work:

\`\`\`python
orders = [{"id": 1, "total": 30.0}, {"id": 2, "total": 120.0}, {"id": 3, "total": 75.5}]
biggest = max(orders, key=lambda o: o["total"])         # {'id': 2, ...}
by_total = sorted(orders, key=lambda o: o["total"], reverse=True)
\`\`\`

A \`lambda\` is a tiny anonymous function made of a single expression. Use it for short \`key=\` functions; for anything longer, write a named \`def\`.`,
        },
        {
          type: 'text',
          md: md`## Comprehensions: transform collections declaratively

A **comprehension** builds a new collection from an iterable in one expression. Compare:

\`\`\`python
# loop version
emails = []
for c in customers:
    if c["email"]:
        emails.append(c["email"].strip().lower())

# comprehension version: [expression for item in iterable if condition]
emails = [c["email"].strip().lower() for c in customers if c["email"]]
\`\`\`

Read it left to right as English: "the cleaned email, for each customer, if they have an email". There are four forms:

\`\`\`python
squares   = [n * n for n in range(5)]                    # list  -> [0, 1, 4, 9, 16]
countries = {c["country"] for c in customers}            # set   -> unique values
price_by_sku = {p["sku"]: p["price"] for p in products}  # dict  -> lookup table
total = sum(o["total"] for o in orders)                  # generator expression (lazy, no list built)
\`\`\`

A conditional **expression** (not a filter) goes in the front part:

\`\`\`python
labels = ["refund" if amt < 0 else "sale" for amt in amounts]
\`\`\`

### When NOT to use a comprehension

- When it needs more than one \`for\` and one \`if\` — nested comprehensions get unreadable fast.
- When you need side effects (printing, writing files, appending to something else). A comprehension is for *building a value*; \`[print(x) for x in rows]\` builds a useless list of \`None\`.
- When you need error handling per item — use a loop with \`try/except\`.

### Real-world use

At Kestrel Goods, the product catalogue arrives as a list of dicts. The first line of the enrichment step is a dict comprehension that turns it into a lookup table — \`{p["sku"]: p for p in products}\` — so each of 50,000 order lines can find its product in constant time instead of scanning the whole list (the next lesson explains why that matters).`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-normalize-customers',
            title: 'Normalise customer records with comprehensions',
            difficulty: 'beginner',
            tags: ['python-comprehensions', 'python-functions'],
            prompt: md`The CRM export below has messy emails and country codes. Write three functions, each using a comprehension:

1. \`clean_emails(customers)\` → a **list** of emails, stripped and lower-cased, skipping customers whose email is missing (\`None\`) or blank. Keep the original order.
2. \`countries(customers)\` → a **set** of country codes, stripped and upper-cased, skipping missing ones.
3. \`email_to_id(customers)\` → a **dict** mapping each cleaned email to the customer's \`id\` (skip missing emails).

Also write \`add_error(message, errors=None)\` that appends \`message\` to \`errors\` and returns the list — **without** the mutable-default bug: two separate calls without an \`errors\` argument must return two independent lists.`,
            starter: md`customers = [
    {"id": 1, "email": "  Ana@Example.com ", "country": "de"},
    {"id": 2, "email": None, "country": " fr "},
    {"id": 3, "email": "bo@example.com", "country": None},
    {"id": 4, "email": "   ", "country": "DE"},
    {"id": 5, "email": "CHLOE@EXAMPLE.COM", "country": "es"},
]


def clean_emails(customers):
    return []


def countries(customers):
    return set()


def email_to_id(customers):
    return {}


def add_error(message, errors=[]):
    errors.append(message)
    return errors


print(clean_emails(customers))
print(countries(customers))
`,
            hints: [
              'A customer is usable when `c["email"]` is truthy AND `c["email"].strip()` is non-empty. `None` and "   " both need to be skipped.',
              'List: `[c["email"].strip().lower() for c in customers if c["email"] and c["email"].strip()]`.',
              'Set: `{c["country"].strip().upper() for c in customers if c["country"]}`. Dict: `{key_expr: c["id"] for c in ...}`.',
              'For `add_error`, use `errors=None` and inside write `if errors is None: errors = []` before appending.',
            ],
            solution: md`customers = [
    {"id": 1, "email": "  Ana@Example.com ", "country": "de"},
    {"id": 2, "email": None, "country": " fr "},
    {"id": 3, "email": "bo@example.com", "country": None},
    {"id": 4, "email": "   ", "country": "DE"},
    {"id": 5, "email": "CHLOE@EXAMPLE.COM", "country": "es"},
]


def _has_email(c):
    return bool(c["email"] and c["email"].strip())


def clean_emails(customers):
    return [c["email"].strip().lower() for c in customers if _has_email(c)]


def countries(customers):
    return {c["country"].strip().upper() for c in customers if c["country"]}


def email_to_id(customers):
    return {c["email"].strip().lower(): c["id"] for c in customers if _has_email(c)}


def add_error(message, errors=None):
    if errors is None:
        errors = []
    errors.append(message)
    return errors


print(clean_emails(customers))
print(countries(customers))
`,
            solutionExplanation: md`Pulling the "has a usable email" rule into a small helper (\`_has_email\`) keeps the comprehensions short and guarantees that \`clean_emails\` and \`email_to_id\` apply **the same** rule — duplicated business rules drift apart over time.

\`c["email"] and c["email"].strip()\` relies on short-circuiting: for \`None\`, the right side is never evaluated, so \`.strip()\` is never called on \`None\`.

The set comprehension deduplicates automatically (\`"de"\` and \`"DE"\` both become \`"DE"\`). For \`add_error\`, \`None\` is the conventional "not provided" sentinel, and the fresh list is created on every call.`,
            tests: [
              {
                name: 'clean_emails strips, lower-cases and skips missing/blank',
                code: md`result = clean_emails(customers)
assert result == ["ana@example.com", "bo@example.com", "chloe@example.com"], f"got {result!r}"`,
              },
              {
                name: 'countries returns a set of normalised codes',
                code: md`result = countries(customers)
assert isinstance(result, set), f"expected a set, got {type(result).__name__}"
assert result == {"DE", "FR", "ES"}, f"got {result!r}"`,
              },
              {
                name: 'email_to_id maps cleaned emails to ids',
                code: md`result = email_to_id(customers)
assert result == {"ana@example.com": 1, "bo@example.com": 3, "chloe@example.com": 5}, f"got {result!r}"`,
              },
              {
                name: 'add_error does not share state between calls',
                code: md`a = add_error("first")
b = add_error("second")
assert a == ["first"], f"first call returned {a!r}"
assert b == ["second"], f"second call returned {b!r} — the default list is being shared"
existing = ["x"]
assert add_error("y", existing) == ["x", "y"], "an explicit list must be appended to"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-comprehension-kind',
              prompt: 'Which expression builds a **dict** from SKU to price?',
              options: [
                '`[p["sku"], p["price"] for p in products]`',
                '`{p["sku"] for p in products}`',
                '`{p["sku"]: p["price"] for p in products}`',
                '`(p["sku"]: p["price"] for p in products)`',
              ],
              answer: 2,
              explanation:
                'Curly braces with `key: value` make a dict comprehension. Curly braces with a single expression make a set. The first option is a syntax error (a tuple must be parenthesised), and the last is invalid syntax.',
              tags: ['python-comprehensions'],
            },
            {
              kind: 'fill',
              id: 'p2-q-legb',
              prompt: 'Python resolves names in the order Local, Enclosing, ___, Built-in.',
              answers: [['Global', 'global', 'module', 'module-level']],
              explanation: 'LEGB: Local → Enclosing → Global (module level) → Built-in.',
              tags: ['python-scope'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Using a mutable default like `[]` or `{}` in a function signature.',
        'Modifying global variables inside functions instead of returning values.',
        'Shadowing built-ins (`list = [...]`, `sum = 0`) and later calling them.',
        'Writing comprehensions with side effects or three levels of nesting.',
        'Forgetting `return` — the function silently returns `None` and the bug appears far away.',
      ],
      troubleshooting: [
        {
          problem: '`UnboundLocalError: cannot access local variable \'x\' where it is not associated with a value`',
          fix: 'You assign to `x` somewhere in the function, which makes it local everywhere in that function, and you read it before the assignment. Pass the value in as a parameter instead of relying on a global.',
        },
        {
          problem: '`TypeError: \'int\' object is not callable`',
          fix: 'A built-in function name was re-bound to a value (often `sum`, `max` or `len`). Rename your variable.',
        },
        {
          problem: '`TypeError: f() takes 1 positional argument but 2 were given`',
          fix: 'The parameter is keyword-only (after `*`) or you passed an extra argument. Pass it by name: `f(x, option=value)`.',
        },
      ],
      references: [
        { title: 'Defining Functions (tutorial)', url: 'https://docs.python.org/3/tutorial/controlflow.html#defining-functions', publisher: PYDOCS },
        { title: 'List Comprehensions (tutorial)', url: 'https://docs.python.org/3/tutorial/datastructures.html#list-comprehensions', publisher: PYDOCS },
        { title: 'Python Scopes and Namespaces', url: 'https://docs.python.org/3/tutorial/classes.html#python-scopes-and-namespaces', publisher: PYDOCS },
        { title: 'Programming FAQ — default values shared between objects', url: 'https://docs.python.org/3/faq/programming.html#why-are-default-values-shared-between-objects', publisher: PYDOCS },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p2-data-structures',
      title: 'Lists, tuples, dicts and sets — choosing the right structure',
      summary:
        'The four core containers, what each is fast and slow at, and the collections helpers (Counter, defaultdict) that do half of a data engineer\'s grouping work.',
      minutes: 60,
      objectives: [
        'Describe list, tuple, dict and set: ordering, mutability, uniqueness and hashability',
        'State the average time complexity of lookup, insert and membership for each',
        'Choose the right structure for a given access pattern',
        'Use dict.get, setdefault, Counter and defaultdict to count and group records',
        'Deduplicate data while preserving order',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why the choice matters

Picking the wrong container is the most common reason a "simple" Python script takes 40 minutes instead of 4 seconds. Checking \`if customer_id in customer_list\` scans the entire list every time; doing that for each of 200,000 orders against 100,000 customers is 20 *billion* comparisons. Turning the list into a set first makes each check effectively instant.

To reason about this we use **Big-O notation**, which describes how work grows with the size \`n\` of the data:

- **O(1)** — constant: the same cost no matter how big the collection is.
- **O(n)** — linear: cost grows in proportion to the size (scanning).
- **O(n log n)** — sorting.

## The four core structures

| | list | tuple | dict | set |
|---|---|---|---|---|
| Literal | \`[1, 2, 2]\` | \`(1, 2)\` | \`{"DE": 3}\` | \`{1, 2}\` |
| Ordered | yes | yes | yes (insertion order, guaranteed since 3.7) | no |
| Mutable | yes | **no** | yes | yes |
| Duplicates | allowed | allowed | unique **keys** | unique values |
| Index by | position | position | key | — (membership only) |
| \`x in c\` | O(n) | O(n) | **O(1)** (keys) | **O(1)** |
| Append / add | O(1) at end | — | O(1) | O(1) |
| Hashable (can be a dict key) | no | yes, if items are | no | no (\`frozenset\` is) |

**Hashable** means Python can compute a fixed fingerprint (a *hash*) of the value, which is how dicts and sets find things in O(1). Only immutable values are hashable — that's why a tuple \`(customer_id, order_date)\` can be a dict key but a list cannot.

\`\`\`mermaid
flowchart TD
  Q{What do you need?} --> A{Look things up by a key?}
  A -- yes --> D[dict]
  A -- no --> B{Only need membership / uniqueness?}
  B -- yes --> S[set]
  B -- no --> C{Fixed record that must not change,<br/>or a composite key?}
  C -- yes --> T[tuple]
  C -- no --> L["list (ordered, growable sequence)"]
\`\`\``,
        },
        {
          type: 'text',
          md: md`## Lists: ordered, growable sequences

\`\`\`python
order_ids = [1042, 1043, 1044]
order_ids.append(1045)         # O(1)
order_ids[0]                   # 1042 — index from the start
order_ids[-1]                  # 1045 — negative index from the end
order_ids[1:3]                 # [1043, 1044] — slice: start inclusive, stop exclusive
order_ids.insert(0, 1000)      # O(n): shifts every element
1044 in order_ids              # O(n): scans
order_ids.sort()               # in place, returns None
newest_first = sorted(order_ids, reverse=True)   # returns a NEW list
\`\`\`

Use a list for "the rows I read, in order". Note that \`list.sort()\` returns \`None\` — \`rows = rows.sort()\` destroys your data.

**Copies vs aliases.** \`b = a\` makes a second name for the same list. \`b = a.copy()\` (or \`list(a)\`, or \`a[:]\`) makes a *shallow* copy: a new outer list whose items are the same objects. For a list of dicts, mutating \`b[0]["qty"]\` still changes \`a[0]\`; use \`copy.deepcopy\` if you truly need independent nested data.

## Tuples: fixed records and composite keys

\`\`\`python
point = (52.52, 13.40)            # (lat, lon)
lat, lon = point                  # unpacking
key = ("DE", "2026-11-01")        # composite dict key
daily_revenue = {key: 1520.0}
\`\`\`

Use a tuple for a small, fixed group of values whose positions have meaning, and whenever you need a composite key. Functions that return several values actually return a tuple: \`return total, count\`.

## Dicts: the data engineer's favourite structure

A dict maps keys to values with O(1) average lookup. JSON objects become dicts, a row from \`csv.DictReader\` is a dict, and lookup tables are dicts.

\`\`\`python
stock = {"SKU-1": 12, "SKU-2": 0}
stock["SKU-3"] = 5                 # insert / overwrite
stock["SKU-9"]                     # KeyError!
stock.get("SKU-9")                 # None
stock.get("SKU-9", 0)              # 0 — default when missing
for sku, qty in stock.items():     # iterate key/value pairs
    ...
"SKU-1" in stock                   # O(1) membership test on KEYS
merged = {**defaults, **overrides} # later keys win (also: defaults | overrides)
\`\`\`

## Sets: uniqueness and fast membership

\`\`\`python
seen = set()
active = {101, 102, 103}
churned = {103, 104}
active & churned    # {103}       intersection — in both
active | churned    # {101, ...}  union
active - churned    # {101, 102}  difference — in active but not churned
\`\`\`

Sets answer questions like "which order IDs are in the export but not in the warehouse?" — a reconciliation check every data team runs. Sets are **unordered**; never rely on their iteration order.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-structure-membership',
              prompt:
                'For each of 500,000 incoming events you must check whether its `user_id` belongs to a list of 80,000 blocked users. What should you do with the blocked IDs before the loop?',
              options: [
                'Keep them in a list and use `in`',
                'Sort the list once, then use `in`',
                'Convert them to a `set` once, then use `in`',
                'Convert them to a tuple, then use `in`',
              ],
              answer: 2,
              explanation:
                'Set membership is O(1) on average, so the loop does ~500,000 cheap checks. `in` on a list or tuple is O(n) — sorting does not change that, because `in` still scans linearly (you would need `bisect` to exploit the order).',
              tags: ['python-sets', 'python-complexity'],
            },
            {
              kind: 'truefalse',
              id: 'p2-q-list-dict-key',
              prompt: 'A list such as `["DE", "2026-11-01"]` can be used as a dictionary key.',
              answer: false,
              explanation:
                'Dict keys must be hashable, and lists are mutable, so they are not hashable (`TypeError: unhashable type: \'list\'`). Use a tuple: `("DE", "2026-11-01")`.',
              tags: ['python-dicts', 'python-tuples'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Counting and grouping: the patterns you will write every week

### Counting

\`\`\`python
from collections import Counter

statuses = ["shipped", "placed", "shipped", "cancelled", "shipped"]
counts = Counter(statuses)
counts["shipped"]          # 3
counts["refunded"]         # 0  (missing keys count as zero, no KeyError)
counts.most_common(2)      # [('shipped', 3), ('placed', 1)]
\`\`\`

### Grouping

"Group orders by customer" by hand:

\`\`\`python
groups = {}
for order in orders:
    groups.setdefault(order["customer_id"], []).append(order["order_id"])
\`\`\`

or with \`defaultdict\`, which creates the default value the first time a key is touched:

\`\`\`python
from collections import defaultdict

revenue_by_country = defaultdict(float)
for o in orders:
    revenue_by_country[o["country"]] += o["total"]
dict(revenue_by_country)   # convert back to a plain dict for output
\`\`\`

This is exactly SQL's \`GROUP BY\` written by hand. In later modules you will hand this job to pandas or SQL, but understanding the dict-of-accumulators pattern helps you understand what those tools do internally (they build a hash table keyed by the group).

### Deduplicating while keeping order

\`set(items)\` deduplicates but loses order. Two order-preserving options:

\`\`\`python
unique = list(dict.fromkeys(items))     # dict keys are unique and ordered

seen = set()
unique = []
for item in items:
    if item not in seen:                # O(1) check thanks to the set
        seen.add(item)
        unique.append(item)
\`\`\`

The explicit loop is the one you need in practice, because you usually deduplicate **records by a key** (keep the first order per \`order_id\`), not whole values.

### Real-world use

Kestrel Goods' API sometimes sends the same order twice when it retries. Before loading, the pipeline deduplicates by \`order_id\` keeping the **latest** version (highest \`updated_at\`) — a dict keyed by \`order_id\`, overwritten whenever a newer version arrives. That single dict replaces a query that previously took minutes in the warehouse.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Prefer `dict.get(key, default)` over try/except for optional keys',
          md: md`JSON from APIs frequently omits optional fields. \`order.get("coupon")\` returns \`None\` instead of raising \`KeyError\`. But for fields that **must** exist, use \`order["order_id"]\`: a loud \`KeyError\` is better than silently loading \`None\` IDs.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p2-ex-group-dedupe',
            title: 'Deduplicate API orders and summarise them',
            difficulty: 'intermediate',
            tags: ['python-dicts', 'python-sets', 'python-collections', 'python-dedup'],
            prompt: md`The orders API delivered the list \`orders\` below. Because of retries, some orders appear more than once with different \`updated_at\` values. Implement:

1. \`latest_orders(orders)\` → list of orders with **one entry per \`order_id\`**, keeping the version with the greatest \`updated_at\` (ISO strings compare correctly as text). The result must be ordered by the position where each \`order_id\` **first** appeared.
2. \`status_counts(orders)\` → a \`dict\` mapping status → number of orders (use \`Counter\`; return a plain \`dict\`).
3. \`revenue_by_customer(orders)\` → dict mapping \`customer_id\` → summed \`total\`, **excluding** cancelled orders, with totals rounded to 2 decimals.
4. \`missing_in_warehouse(orders, warehouse_ids)\` → a **set** of order IDs that are not in \`warehouse_ids\`.

Apply functions 2–4 to the deduplicated orders in your own checks; the tests call them directly.`,
            starter: md`orders = [
    {"order_id": 1, "customer_id": "c1", "status": "placed", "total": 20.0, "updated_at": "2026-11-01T10:00:00"},
    {"order_id": 2, "customer_id": "c2", "status": "shipped", "total": 35.5, "updated_at": "2026-11-01T11:00:00"},
    {"order_id": 1, "customer_id": "c1", "status": "shipped", "total": 20.0, "updated_at": "2026-11-02T09:00:00"},
    {"order_id": 3, "customer_id": "c1", "status": "cancelled", "total": 99.0, "updated_at": "2026-11-02T10:00:00"},
    {"order_id": 4, "customer_id": "c3", "status": "delivered", "total": 12.25, "updated_at": "2026-11-02T12:00:00"},
    {"order_id": 2, "customer_id": "c2", "status": "placed", "total": 35.5, "updated_at": "2026-10-31T08:00:00"},
    {"order_id": 5, "customer_id": "c2", "status": "shipped", "total": 10.1, "updated_at": "2026-11-03T08:00:00"},
]
warehouse_ids = [1, 2, 4]

from collections import Counter, defaultdict


def latest_orders(orders):
    return orders


def status_counts(orders):
    return {}


def revenue_by_customer(orders):
    return {}


def missing_in_warehouse(orders, warehouse_ids):
    return set()
`,
            hints: [
              'Keep a dict `latest = {}` keyed by order_id. Dicts remember the order in which keys were FIRST inserted, even if you overwrite the value later.',
              'For each order: `if o["order_id"] not in latest or o["updated_at"] > latest[o["order_id"]]["updated_at"]: latest[o["order_id"]] = o`, then `return list(latest.values())`.',
              'Use `defaultdict(float)` for revenue and `continue` when `o["status"] == "cancelled"`; round at the end with a dict comprehension.',
              'For the reconciliation: `{o["order_id"] for o in orders} - set(warehouse_ids)`.',
            ],
            solution: md`orders = [
    {"order_id": 1, "customer_id": "c1", "status": "placed", "total": 20.0, "updated_at": "2026-11-01T10:00:00"},
    {"order_id": 2, "customer_id": "c2", "status": "shipped", "total": 35.5, "updated_at": "2026-11-01T11:00:00"},
    {"order_id": 1, "customer_id": "c1", "status": "shipped", "total": 20.0, "updated_at": "2026-11-02T09:00:00"},
    {"order_id": 3, "customer_id": "c1", "status": "cancelled", "total": 99.0, "updated_at": "2026-11-02T10:00:00"},
    {"order_id": 4, "customer_id": "c3", "status": "delivered", "total": 12.25, "updated_at": "2026-11-02T12:00:00"},
    {"order_id": 2, "customer_id": "c2", "status": "placed", "total": 35.5, "updated_at": "2026-10-31T08:00:00"},
    {"order_id": 5, "customer_id": "c2", "status": "shipped", "total": 10.1, "updated_at": "2026-11-03T08:00:00"},
]
warehouse_ids = [1, 2, 4]

from collections import Counter, defaultdict


def latest_orders(orders):
    latest = {}
    for o in orders:
        current = latest.get(o["order_id"])
        if current is None or o["updated_at"] > current["updated_at"]:
            latest[o["order_id"]] = o
    return list(latest.values())


def status_counts(orders):
    return dict(Counter(o["status"] for o in orders))


def revenue_by_customer(orders):
    totals = defaultdict(float)
    for o in orders:
        if o["status"] == "cancelled":
            continue
        totals[o["customer_id"]] += o["total"]
    return {cid: round(t, 2) for cid, t in totals.items()}


def missing_in_warehouse(orders, warehouse_ids):
    return {o["order_id"] for o in orders} - set(warehouse_ids)


clean = latest_orders(orders)
print(status_counts(clean))
print(revenue_by_customer(clean))
print(missing_in_warehouse(clean, warehouse_ids))
`,
            solutionExplanation: md`**Deduplication** uses a dict keyed by \`order_id\`. Overwriting an existing key keeps its original position, so the result is naturally ordered by first appearance — no sorting needed. The comparison \`o["updated_at"] > current["updated_at"]\` works because ISO-8601 timestamps in the same format sort correctly as strings; note that the *older* duplicate of order 2 (which arrives last) is correctly ignored.

**Counting** is one line with \`Counter\` over a generator expression. **Grouping** uses \`defaultdict(float)\` so the first \`+=\` for a customer starts from 0.0. Rounding happens once at the end, not on every addition.

**Reconciliation** is set difference — O(n), and it reads exactly like the business question.`,
            tests: [
              {
                name: 'latest_orders keeps one row per order_id',
                code: md`clean = latest_orders(orders)
ids = [o["order_id"] for o in clean]
assert ids == [1, 2, 3, 4, 5], f"expected ids [1, 2, 3, 4, 5] in first-seen order, got {ids}"`,
              },
              {
                name: 'latest_orders keeps the most recent version',
                code: md`clean = {o["order_id"]: o for o in latest_orders(orders)}
assert clean[1]["status"] == "shipped", "order 1 should keep its 2026-11-02 'shipped' version"
assert clean[2]["status"] == "shipped", "order 2's late-arriving OLDER 'placed' version must not win"`,
              },
              {
                name: 'status_counts counts statuses as a plain dict',
                code: md`clean = latest_orders(orders)
result = status_counts(clean)
assert type(result) is dict, f"return a plain dict, got {type(result).__name__}"
assert result == {"shipped": 3, "cancelled": 1, "delivered": 1}, f"got {result}"`,
              },
              {
                name: 'revenue_by_customer excludes cancelled orders',
                code: md`clean = latest_orders(orders)
result = revenue_by_customer(clean)
assert result == {"c1": 20.0, "c2": 45.6, "c3": 12.25}, f"got {result}"`,
              },
              {
                name: 'missing_in_warehouse finds unreconciled ids',
                code: md`result = missing_in_warehouse(latest_orders(orders), warehouse_ids)
assert result == {3, 5}, f"expected {{3, 5}}, got {result!r}"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p2-q-sort-returns-none',
              prompt: 'After `rows = rows.sort()`, what is `rows`?',
              options: ['The sorted list', 'The original unsorted list', '`None`', 'A generator'],
              answer: 2,
              explanation:
                '`list.sort()` sorts in place and returns `None`, so the name `rows` is re-bound to `None`. Use `rows.sort()` alone, or `rows = sorted(rows)` which returns a new list.',
              tags: ['python-lists'],
            },
            {
              kind: 'fill',
              id: 'p2-q-set-difference',
              prompt: 'Given sets `exported` and `loaded`, the IDs that were exported but never loaded are `exported ___ loaded`.',
              answers: [['-']],
              explanation: 'Set difference `a - b` keeps elements of `a` that are not in `b`. (`exported.difference(loaded)` is equivalent.)',
              tags: ['python-sets'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Testing membership in a large list inside a loop (O(n²) overall) instead of building a set or dict first.',
        'Writing `rows = rows.sort()` and losing the data.',
        'Assuming `b = a` copies a list or dict — it only creates a second name.',
        'Using `set()` to deduplicate when the order of records matters.',
        'Using `d[key]` for optional JSON fields (KeyError) — or `d.get(key)` for required ones (silent None).',
        'Relying on the iteration order of a set.',
      ],
      troubleshooting: [
        { problem: "`TypeError: unhashable type: 'list'` (or 'dict')", fix: 'You used a list/dict as a dict key or put it in a set. Convert it to a tuple (or a frozenset) first.' },
        { problem: '`KeyError: \'coupon\'`', fix: 'The key is missing in at least one record. If the field is optional use `.get("coupon")`; if it is required, the source data is broken — log the record and fail loudly.' },
        { problem: 'Script becomes extremely slow as data grows', fix: 'Look for `in some_list` or nested loops over two collections inside a loop. Build a set or a dict lookup table once, before the loop.' },
      ],
      references: [
        { title: 'Data Structures (tutorial)', url: 'https://docs.python.org/3/tutorial/datastructures.html', publisher: PYDOCS },
        { title: 'collections — Container datatypes', url: 'https://docs.python.org/3/library/collections.html', publisher: PYDOCS },
        { title: 'Mapping Types — dict', url: 'https://docs.python.org/3/library/stdtypes.html#mapping-types-dict', publisher: PYDOCS },
        { title: 'Sorting Techniques', url: 'https://docs.python.org/3/howto/sorting.html', publisher: PYDOCS },
        { title: 'Glossary — hashable', url: 'https://docs.python.org/3/glossary.html#term-hashable', publisher: PYDOCS },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p2-m1-quiz-1',
      prompt: 'What is the value of `0.1 + 0.2 == 0.3` in Python?',
      options: ['`True`', '`False`', 'It raises an error', 'It depends on the platform'],
      answer: 1,
      explanation: 'Binary floats cannot represent 0.1 or 0.2 exactly; the sum is 0.30000000000000004. Use `math.isclose` or `Decimal`.',
      tags: ['python-types'],
    },
    {
      kind: 'mcq',
      id: 'p2-m1-quiz-2',
      prompt: 'Which of these values is **truthy**?',
      options: ['`0`', '`""`', '`[0]`', '`None`'],
      answer: 2,
      explanation: '`[0]` is a non-empty list, so it is truthy regardless of its contents. `0`, the empty string and `None` are falsy.',
      tags: ['python-truthiness'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m1-quiz-3',
      prompt: 'Since Python 3.7, dictionaries preserve insertion order.',
      answer: true,
      explanation: 'Insertion order is a language guarantee from 3.7 on. Overwriting an existing key keeps its original position.',
      tags: ['python-dicts'],
    },
    {
      kind: 'mcq',
      id: 'p2-m1-quiz-4',
      prompt: 'Which structure is best for a lookup table "SKU → product record" used for 1 million order lines?',
      options: ['list of dicts', 'tuple of tuples', 'dict keyed by SKU', 'set of SKUs'],
      answer: 2,
      explanation: 'A dict gives O(1) average lookup by key and returns the full record. A set only answers membership; lists and tuples need an O(n) scan per lookup.',
      tags: ['python-dicts', 'python-complexity'],
    },
    {
      kind: 'fill',
      id: 'p2-m1-quiz-5',
      prompt: 'To make every argument after `path` keyword-only, write `def load(path, ___, skip_cancelled=True):`.',
      answers: [['*']],
      explanation: 'A bare `*` in the parameter list means all following parameters must be passed by name.',
      tags: ['python-functions'],
    },
    {
      kind: 'mcq',
      id: 'p2-m1-quiz-6',
      prompt: md`What does this print?

\`\`\`python
x = 10
def f():
    x = 5
    return x
f()
print(x)
\`\`\``,
      options: ['`5`', '`10`', '`None`', 'UnboundLocalError'],
      answer: 1,
      explanation: 'Assigning `x = 5` inside `f` creates a new *local* name. The global `x` is untouched and still 10.',
      tags: ['python-scope'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m1-quiz-7',
      prompt: '`Counter(["a", "b", "a"])["z"]` raises a `KeyError`.',
      answer: false,
      explanation: 'A `Counter` returns 0 for missing keys instead of raising. (A plain dict would raise.)',
      tags: ['python-collections'],
    },
    {
      kind: 'mcq',
      id: 'p2-m1-quiz-8',
      prompt: 'Which expression deduplicates `ids` **and preserves their first-seen order**?',
      options: ['`set(ids)`', '`sorted(set(ids))`', '`list(dict.fromkeys(ids))`', '`tuple(ids)`'],
      answer: 2,
      explanation: '`dict.fromkeys` keeps the first occurrence of each key in insertion order. `set` loses order, `sorted` imposes a different order, and `tuple` keeps duplicates.',
      tags: ['python-dedup'],
    },
    {
      kind: 'mcq',
      id: 'p2-m1-quiz-9',
      prompt: 'When is a `for` loop preferable to a list comprehension?',
      options: [
        'When transforming every element with one expression',
        'When each item needs try/except error handling or side effects such as logging',
        'When filtering with one simple condition',
        'Never — comprehensions are always faster and clearer',
      ],
      answer: 1,
      explanation: 'Comprehensions are for building a value from a simple expression and filter. Per-item error handling, multi-step logic and side effects belong in an explicit loop.',
      tags: ['python-comprehensions'],
    },
    {
      kind: 'fill',
      id: 'p2-m1-quiz-10',
      prompt: 'The only value you should compare with `is` in everyday code is ___.',
      answers: [['None']],
      explanation: '`is` checks object identity. `None` is a singleton, so `x is None` is the idiomatic test. For numbers and strings, use `==`.',
      tags: ['python-none'],
    },
    {
      kind: 'mcq',
      id: 'p2-m1-quiz-11',
      prompt: 'What is the average time complexity of `key in my_dict`?',
      options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
      answer: 0,
      explanation: 'Dicts are hash tables: the key is hashed to find its slot directly, so membership and lookup are O(1) on average.',
      tags: ['python-complexity', 'python-dicts'],
    },
  ],
  assignment: {
    title: 'Daily sales summary from raw order lines',
    md: md`Kestrel Goods' point-of-sale system exports order lines as a list of dicts with **string** fields. Build a small, function-based summary — no pandas, only what you learned in this module.

Write \`summarise(lines)\` that returns a dict with:

- \`"valid_lines"\`: number of lines that could be used,
- \`"rejected_lines"\`: number of lines rejected (quantity not a positive integer, or price not a number),
- \`"revenue_by_category"\`: dict category → revenue (\`quantity * price\`, rounded to 2 decimals), with category names stripped and lower-cased,
- \`"top_category"\`: the category with the highest revenue.

Design tips: write a \`parse_line(line)\` helper that returns a cleaned dict or \`None\`; keep \`summarise\` free of parsing details.`,
    exercise: {
      kind: 'python',
      id: 'p2-m1-assignment',
      title: 'Daily sales summary',
      difficulty: 'intermediate',
      tags: ['python-functions', 'python-dicts', 'python-control-flow'],
      prompt: md`Implement \`parse_line(line)\` and \`summarise(lines)\` as described in the assignment. A line is valid when \`qty\` parses to an integer greater than 0 and \`price\` parses to a float (surrounding spaces allowed).`,
      starter: md`lines = [
    {"sku": "A1", "category": " Kitchen ", "qty": "2", "price": "9.50"},
    {"sku": "B2", "category": "garden", "qty": "1", "price": "120.00"},
    {"sku": "C3", "category": "KITCHEN", "qty": "0", "price": "4.00"},
    {"sku": "D4", "category": "toys", "qty": "three", "price": "5.00"},
    {"sku": "E5", "category": "Toys", "qty": " 4 ", "price": "7.25"},
    {"sku": "F6", "category": "garden", "qty": "1", "price": "n/a"},
    {"sku": "G7", "category": "kitchen", "qty": "3", "price": " 1.10"},
]


def parse_line(line):
    pass


def summarise(lines):
    pass
`,
      hints: [
        'In `parse_line`, convert inside `try/except ValueError` and return `None` on failure; also return `None` if qty <= 0.',
        'Return a dict like `{"category": ..., "revenue": qty * price}` from `parse_line`.',
        'In `summarise`, loop once: count rejected when `parse_line` returns None, otherwise add revenue to a `defaultdict(float)`.',
        '`top_category = max(revenue, key=revenue.get)` finds the key with the largest value.',
      ],
      solution: md`from collections import defaultdict

lines = [
    {"sku": "A1", "category": " Kitchen ", "qty": "2", "price": "9.50"},
    {"sku": "B2", "category": "garden", "qty": "1", "price": "120.00"},
    {"sku": "C3", "category": "KITCHEN", "qty": "0", "price": "4.00"},
    {"sku": "D4", "category": "toys", "qty": "three", "price": "5.00"},
    {"sku": "E5", "category": "Toys", "qty": " 4 ", "price": "7.25"},
    {"sku": "F6", "category": "garden", "qty": "1", "price": "n/a"},
    {"sku": "G7", "category": "kitchen", "qty": "3", "price": " 1.10"},
]


def parse_line(line):
    try:
        qty = int(line["qty"].strip())
        price = float(line["price"].strip())
    except ValueError:
        return None
    if qty <= 0:
        return None
    return {"category": line["category"].strip().lower(), "revenue": qty * price}


def summarise(lines):
    revenue = defaultdict(float)
    valid = rejected = 0
    for line in lines:
        parsed = parse_line(line)
        if parsed is None:
            rejected += 1
            continue
        valid += 1
        revenue[parsed["category"]] += parsed["revenue"]
    rounded = {cat: round(total, 2) for cat, total in revenue.items()}
    return {
        "valid_lines": valid,
        "rejected_lines": rejected,
        "revenue_by_category": rounded,
        "top_category": max(rounded, key=rounded.get) if rounded else None,
    }


print(summarise(lines))
`,
      solutionExplanation: md`Separating **parsing** (\`parse_line\`) from **aggregating** (\`summarise\`) means each can be tested alone and the rejection rule lives in one place. Note \`valid + rejected == len(lines)\` — a reconciliation you should always be able to state for a pipeline step. \`max(d, key=d.get)\` returns the key whose value is largest; the \`if rounded else None\` guard avoids \`ValueError\` on an empty input.`,
      tests: [
        {
          name: 'parse_line accepts valid lines and rejects bad ones',
          code: md`ok = parse_line({"sku": "x", "category": " Kitchen ", "qty": " 2", "price": "9.50 "})
assert ok is not None and ok["category"] == "kitchen", f"got {ok!r}"
assert abs(ok["revenue"] - 19.0) < 1e-9, f"revenue should be 19.0, got {ok['revenue']}"
assert parse_line({"sku": "x", "category": "a", "qty": "0", "price": "1"}) is None, "qty 0 must be rejected"
assert parse_line({"sku": "x", "category": "a", "qty": "two", "price": "1"}) is None, "non-numeric qty must be rejected"
assert parse_line({"sku": "x", "category": "a", "qty": "1", "price": "n/a"}) is None, "non-numeric price must be rejected"`,
        },
        {
          name: 'summarise counts valid and rejected lines',
          code: md`s = summarise(lines)
assert s["valid_lines"] == 4, f"valid_lines should be 4, got {s['valid_lines']}"
assert s["rejected_lines"] == 3, f"rejected_lines should be 3, got {s['rejected_lines']}"`,
        },
        {
          name: 'summarise computes revenue per normalised category',
          code: md`s = summarise(lines)
assert s["revenue_by_category"] == {"kitchen": 22.3, "garden": 120.0, "toys": 29.0}, f"got {s['revenue_by_category']}"
assert s["top_category"] == "garden", f"got {s['top_category']}"`,
        },
      ],
    },
  },
};
