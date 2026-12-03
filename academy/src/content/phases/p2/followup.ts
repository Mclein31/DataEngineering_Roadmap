import type { LessonBlock, Module, Question, Reference, Lesson } from '../../types';
import { deepen } from './deepen';
import {
  closuresText,
  csv_jsonText,
  debuggingText,
  deque_heapqText,
  groupbyText,
  httpText,
  oopText,
  pandas_versionsText,
} from './followup-text';

/**
 * Phase 2 follow-up (2026-12-03): extra teaching blocks for the lessons that were under 1,200 words, plus the
 * extra questions for the two lessons that gained graded exercises (validation / concurrency).
 * Each entry is inserted by `deepen()` right before the lesson's first hands-on exercise.
 */

const PY = 'Python Software Foundation';
const PANDAS = 'pandas development team';

interface Extra {
  blocks: LessonBlock[];
  commonMistakes?: string[];
  references?: Reference[];
  troubleshooting?: { problem: string; fix: string }[];
}

const text = (md: string): LessonBlock => ({ type: 'text', md });
const quiz = (...questions: Question[]): LessonBlock => ({ type: 'quiz', questions });

export const extras: Record<string, Extra> = {
  'p2-functions-scope-comprehensions': {
    blocks: [
      text(closuresText),
      quiz({
        kind: 'mcq',
        id: 'p2-fn-x-late-binding',
        prompt: 'What does `[f() for f in [lambda: i for i in range(3)]]` return?',
        options: ['`[0, 1, 2]`', '`[2, 2, 2]`', '`[3, 3, 3]`', 'A NameError'],
        answer: 1,
        explanation: 'All three lambdas close over the same variable `i`, which is read when each lambda is *called*. By then the loop has ended with `i == 2`. Bind the value at definition time with `lambda i=i: i` or `functools.partial`.',
        tags: ['python-functions', 'python-closures'],
      }),
    ],
    commonMistakes: ['Creating lambdas or inner functions in a loop and expecting each to keep its own loop value (late binding).'],
    references: [{ title: 'functools.partial', url: 'https://docs.python.org/3/library/functools.html#functools.partial', publisher: PY }],
  },

  'p2-data-structures': {
    blocks: [
      text(deque_heapqText),
      quiz({
        kind: 'mcq',
        id: 'p2-ds-x-deque',
        prompt: 'You only ever need the most recent 5 order ids from a stream of millions, and each new id should push the oldest one out. Which structure fits best?',
        options: ['`list` with `pop(0)`', '`set`', '`collections.deque(maxlen=5)`', '`heapq`'],
        answer: 2,
        explanation: 'A `deque` with `maxlen` drops the oldest item automatically and both ends are O(1). `list.pop(0)` is O(n), a `set` has no order, and a heap orders by value, not arrival.',
        tags: ['python-collections', 'python-sets'],
      }),
    ],
    commonMistakes: ['Using `list.pop(0)` as a queue on large lists (O(n) per pop) instead of `collections.deque`.', 'Sorting a whole list to take the top 10 when `heapq.nlargest` needs only 10 items in memory.'],
    references: [
      { title: 'collections — deque', url: 'https://docs.python.org/3/library/collections.html#collections.deque', publisher: PY },
      { title: 'heapq — Heap queue algorithm', url: 'https://docs.python.org/3/library/heapq.html', publisher: PY },
    ],
  },

  'p2-oop-dataclasses': {
    blocks: [
      text(oopText),
      quiz(
        {
          kind: 'mcq',
          id: 'p2-oop-x-classmethod',
          prompt: 'Why put the parsing of a messy CSV row into `@classmethod def from_row(cls, row)` rather than into `__init__`?',
          options: [
            'Classmethods run faster than `__init__`',
            '`__init__` can then stay a plain constructor of clean typed values, and every loader reuses the same parsing',
            '`__init__` cannot receive a dict',
            'Dataclasses forbid custom `__init__`',
          ],
          answer: 1,
          explanation: 'Keeping the constructor simple and giving the class named alternative constructors puts parsing rules in one testable place. `cls` also lets subclasses inherit them.',
          tags: ['python-classes', 'python-dataclasses'],
        },
        {
          kind: 'truefalse',
          id: 'p2-oop-x-slots',
          prompt: 'With `@dataclass(slots=True)`, assigning a misspelled attribute such as `line.discont = 1` quietly creates a new attribute, exactly as for a normal dataclass.',
          answer: false,
          explanation: 'Slotted instances have no `__dict__`, so assigning an unknown attribute raises `AttributeError`, which also catches typos. The fixed layout is what saves memory.',
          tags: ['python-dataclasses', 'python-memory'],
        },
      ),
    ],
    commonMistakes: ['Parsing strings inside `__init__` so that every caller must pass raw text; use an alternative constructor (`from_row`).', 'Assuming `slots=True` makes dataclasses smaller without measuring: it helps for many small instances, not for a few.'],
    references: [{ title: 'dataclasses — dataclass(slots=True, frozen=True)', url: 'https://docs.python.org/3/library/dataclasses.html', publisher: PY }],
  },

  'p2-csv-json': {
    blocks: [
      text(csv_jsonText),
      quiz(
        {
          kind: 'mcq',
          id: 'p2-cj-x-ragged',
          prompt: 'A CSV has the header `a,b,c` and a data line `3,4,5,6`. What does `csv.DictReader` (default arguments) return for it?',
          options: [
            'A ValueError',
            '`{"a": "3", "b": "4", "c": "5"}` and the 6 is dropped',
            '`{"a": "3", "b": "4", "c": "5", None: ["6"]}`',
            '`{"a": "3", "b": "4", "c": "5,6"}`',
          ],
          answer: 2,
          explanation: 'Surplus fields are collected in a list under the key `restkey`, which defaults to `None`. Nothing is raised, so name the key (`restkey="_extra"`) and treat such rows as rejects.',
          tags: ['python-csv', 'data-validation'],
        },
        {
          kind: 'truefalse',
          id: 'p2-cj-x-nan',
          prompt: '`json.dumps({"x": float("nan")})` produces valid JSON that every parser accepts.',
          answer: false,
          explanation: 'Python writes the bare token `NaN`, which is not part of the JSON standard; strict parsers reject it. Use `allow_nan=False` to fail at write time and convert NaN to `None` (null) first.',
          tags: ['python-json'],
        },
      ),
    ],
    commonMistakes: ['Ignoring the `None` key that `DictReader` adds for lines with too many fields, so shifted columns are loaded as valid rows.', 'Writing NaN with `json.dumps` and handing the file to a strict parser.'],
    references: [{ title: 'json — JSON encoder and decoder (default=, allow_nan, ensure_ascii)', url: 'https://docs.python.org/3/library/json.html', publisher: PY }],
  },

  'p2-http-apis': {
    blocks: [
      text(httpText),
      quiz({
        kind: 'mcq',
        id: 'p2-http-x-watermark',
        prompt: 'An incremental job stores `datetime.now()` taken when the run **started** as the next `updated_since`. What can go wrong?',
        options: [
          'Nothing: it is the standard approach',
          'Records updated during the run, or stamped by a lagging server clock, with a timestamp before that value are never fetched',
          'The API rejects timestamps in the future',
          'The job fetches the same pages twice',
        ],
        answer: 1,
        explanation: 'A record committed while you paginate, or timestamped by a server whose clock is behind, can fall before your stored mark yet after the page you already read. Store the largest `updated_at` actually received, start a few minutes earlier, and upsert by id.',
        tags: ['python-api', 'incremental-load'],
      }),
    ],
    commonMistakes: ['Saving the new high-water mark before the pulled data is safely written, so a crash skips a window of changes.', 'Treating a `304 Not Modified` response as an empty result and wiping the cached copy.'],
    references: [{ title: 'MDN: HTTP conditional requests (ETag, If-None-Match, 304)', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Conditional_requests', publisher: 'Mozilla' }],
  },

  'p2-pandas-selection-cleaning': {
    blocks: [
      text(pandas_versionsText),
      quiz({
        kind: 'mcq',
        id: 'p2-pc-x-string-dtype',
        prompt: 'Which check for "this column holds text" gives the right answer on both pandas 2.2 (object strings) and pandas 3 (the `str` dtype)?',
        options: ['`s.dtype == object`', '`pd.api.types.is_string_dtype(s)`', '`s.dtype == "str"`', '`type(s[0]) == str`'],
        answer: 1,
        explanation: '`s.dtype == object` is False for the new `str` dtype and `== "str"` is False on pandas 2.2. `is_string_dtype` understands both. Checking one element is fragile when the column contains missing values.',
        tags: ['python-pandas', 'python-dtypes'],
      }),
    ],
    commonMistakes: ['Testing `dtype == object` to find text columns, which stops working when pandas 3 makes `str` the default string dtype.'],
    references: [{ title: 'pandas 3.0.0 release notes (string dtype, Copy-on-Write)', url: 'https://pandas.pydata.org/docs/whatsnew/v3.0.0.html', publisher: PANDAS }],
  },

  'p2-pandas-groupby-merge-pivot': {
    blocks: [
      text(groupbyText),
      quiz(
        {
          kind: 'mcq',
          id: 'p2-gb-x-dropna',
          prompt: 'A DataFrame has 100 rows, 5 of which have a missing `country`. What does `df.groupby("country")["amount"].sum()` do with those 5 rows?',
          options: [
            'Raises a KeyError',
            'Puts them in a group named "None"',
            'Silently leaves them out, so the totals no longer add up to `df["amount"].sum()`',
            'Fills the missing country from the row above',
          ],
          answer: 2,
          explanation: 'Rows whose key is missing are dropped by default (`dropna=True`). Use `dropna=False` to keep a NaN group, or clean the key first, and reconcile the grand total against the source.',
          tags: ['python-pandas', 'pandas-groupby'],
        },
        {
          kind: 'truefalse',
          id: 'p2-gb-x-size-count',
          prompt: '`g.size()` and `g.count()` return the same numbers because both count the rows in each group.',
          answer: false,
          explanation: '`size()` counts rows; `count()` counts non-missing values per column. A group of two rows with one missing amount has size 2 and count 1.',
          tags: ['python-pandas', 'pandas-groupby'],
        },
      ),
    ],
    commonMistakes: ['Grouping on a key that contains NaN and never reconciling the group totals with the source total.', 'Relying on the version-dependent default of `observed=` for categorical keys instead of passing it explicitly.'],
    references: [{ title: 'pandas: Group by (dropna, observed, as_index)', url: 'https://pandas.pydata.org/docs/user_guide/groupby.html', publisher: PANDAS }],
  },

  'p2-debugging-logging': {
    blocks: [
      text(debuggingText),
      quiz({
        kind: 'mcq',
        id: 'p2-dbg-x-postmortem',
        prompt: 'A nightly script crashed on one bad record and you have no logs of the row. Which command re-runs it and leaves you in the debugger at the failure with the variables still available?',
        options: ['`python -O etl.py`', '`python -m pdb etl.py`', '`python -m compileall etl.py`', '`python -c "import etl"`'],
        answer: 1,
        explanation: 'Run as a module, `pdb` enters post-mortem debugging automatically when the program exits with an exception, so you can print the locals of the failing frame (`p row`, `ll`, `up`).',
        tags: ['python-debugging'],
      }),
    ],
    commonMistakes: ['Letting warnings scroll past in logs instead of running tests with `-W error` so a `SettingWithCopyWarning` or `FutureWarning` fails the build.'],
    references: [
      { title: 'pdb — The Python Debugger (post-mortem debugging)', url: 'https://docs.python.org/3/library/pdb.html', publisher: PY },
      { title: 'pytest: How to handle failures (--pdb, -x, --lf)', url: 'https://docs.pytest.org/en/stable/how-to/failures.html', publisher: 'pytest-dev' },
      { title: 'Python command line: -W and -X dev', url: 'https://docs.python.org/3/using/cmdline.html', publisher: PY },
    ],
  },
};

function apply(m: Module): Module {
  return {
    ...m,
    lessons: m.lessons.map((l): Lesson => {
      const e = extras[l.id];
      return e ? deepen(l, e.blocks, { commonMistakes: e.commonMistakes, references: e.references, troubleshooting: e.troubleshooting }) : l;
    }),
  };
}

/** Applies every entry of `extras` that belongs to the module's lessons. */
export const withFollowup = apply;

/* ---------------------------------------------------------------- */
/* Extra module-quiz questions for the lessons that gained exercises */
/* ---------------------------------------------------------------- */

export const m3ExtraQuiz: Question[] = [
  {
    kind: 'mcq',
    id: 'p2-m3-quiz-12',
    prompt: 'A Pydantic v2 model is declared as `class Order(BaseModel)` with typed fields and no `model_config`. The producer starts adding a new field `coupon`. What happens?',
    options: [
      'Every record fails with `extra_forbidden`',
      'Records validate and `coupon` is silently ignored',
      'Records validate and `coupon` becomes a model attribute',
      'Pydantic raises a TypeError at import time',
    ],
    answer: 1,
    explanation: 'The default is `extra="ignore"`. Set `ConfigDict(extra="forbid")` when schema drift should be a visible reject; `extra="allow"` would keep the field as an attribute.',
    tags: ['pydantic', 'data-validation'],
  },
  {
    kind: 'mcq',
    id: 'p2-m3-quiz-13',
    prompt: 'In a `ValidationError` from Pydantic v2, which part of `exc.errors()` should code branch on (and which is for people to read)?',
    options: [
      'Branch on `msg`; show `type`',
      'Branch on `type`; show `msg`',
      'Branch on `input`; show `loc`',
      'Neither: errors are only available as one string',
    ],
    answer: 1,
    explanation: '`type` is a short identifier such as `int_parsing` or `missing`, intended for programs. `msg` is human wording that may change between versions.',
    tags: ['pydantic'],
  },
  {
    kind: 'truefalse',
    id: 'p2-m3-quiz-14',
    prompt: 'A `@field_validator("country", mode="before")` sees the raw input, so it can turn "de" into "DE" before a `Literal["DE", "FR"]` check runs.',
    answer: true,
    explanation: 'A "before" validator runs ahead of Pydantic\'s own type validation; the default "after" validator only sees a value that already passed it.',
    tags: ['pydantic'],
  },
];

export const m5ExtraQuiz: Question[] = [
  {
    kind: 'mcq',
    id: 'p2-m5-quiz-12',
    prompt: 'An async fetcher retries with `await asyncio.sleep(backoff)` after a 503. Where should the `async with semaphore:` be for the best throughput during an outage?',
    options: [
      'Around the whole retry loop',
      'Around each request attempt only, with the sleep outside',
      'Around the sleep only',
      'Not needed when retries are present',
    ],
    answer: 1,
    explanation: 'A task that is waiting to retry is not using the API, so it should not hold a slot. Holding the slot across the sleep lets sleeping tasks starve the ones that could make progress.',
    tags: ['python-asyncio', 'python-concurrency', 'python-retries'],
  },
  {
    kind: 'mcq',
    id: 'p2-m5-quiz-13',
    prompt: 'Which statement about `asyncio.gather(a(), b())` (default arguments) is correct?',
    options: [
      'If `a()` raises, `b()` is cancelled automatically',
      'If `a()` raises, the exception propagates to the caller while `b()` keeps running',
      'It runs `a()` and `b()` on two threads',
      'It never raises',
    ],
    answer: 1,
    explanation: 'The first exception is re-raised to the awaiting code, but the other awaitables are not cancelled. `return_exceptions=True` collects failures as values; `asyncio.TaskGroup` cancels siblings.',
    tags: ['python-asyncio', 'python-concurrency'],
  },
  {
    kind: 'truefalse',
    id: 'p2-m5-quiz-14',
    prompt: 'Calling `time.sleep(1)` inside one coroutine only delays that coroutine; the other tasks keep running.',
    answer: false,
    explanation: '`time.sleep` blocks the single thread running the event loop, so every task waits. Use `await asyncio.sleep(1)`.',
    tags: ['python-asyncio'],
  },
];
