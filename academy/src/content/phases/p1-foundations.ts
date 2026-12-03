import type { Phase } from '../types';
import { module1HowComputersWork } from './p1/m1-how-computers-work';
import { module2Networking } from './p1/m2-networking';
import { module3LinuxCli } from './p1/m3-linux-cli';
import { module4GitPractices } from './p1/m4-git-practices';

const phase: Phase = {
  id: 'p1-foundations',
  number: 1,
  title: 'Computer Science & Technical Foundations',
  tagline:
    'Master how hardware, networks, Unix systems, and Git power reliable, high-throughput data pipelines.',
  description: `Every high-level data tool—from Python and PostgreSQL to DuckDB, Apache Spark, Kafka, and Airflow—sits directly on top of computer hardware, operating systems, TCP/IP networks, POSIX shells, and Git version control.

In Phase 1, you build the **engineering bedrock** that separates button-clickers from reliable data engineers. Following **Northstar Commerce's** data team through real operational incidents, you will calculate RAM and I/O limits before jobs crash, trace REST API calls across DNS, TLS, and HTTP status codes, wrangle massive logs directly in the terminal with \`grep\`, \`sed\`, \`awk\`, and strict-mode Bash, and ship auditable changes with clean Git histories and Semantic Versioning.

All exercises run cleanly in the browser or with free, lightweight local tools suited for both a 16 GB Apple Silicon MacBook and an 8 GB Ryzen 3 Linux laptop—zero cloud spend required.`,
  objectives: [
    'Estimate hardware I/O times and memory footprints across registers, CPU caches, RAM, NVMe SSDs, and networks before running large data jobs.',
    'Diagnose OS-level pipeline failures including OOM kills (exit code 137), swap thrashing, file-descriptor exhaustion, and process vs. thread concurrency limits.',
    'Choose hash tables, sorted/B-tree structures, and O(N) streaming algorithms over O(N²) patterns for million-row datasets.',
    'Eliminate UTF-8 mojibake, naive timezone bugs, and IEEE-754 monetary errors while selecting optimal serialization formats (NDJSON/Avro/Parquet/Arrow), compression codecs (zstd/snappy/gzip), and SHA-256 checksums.',
    'Troubleshoot TCP/IP, ports, DNS, TLS, REST API auth/pagination/webhooks, HTTP status codes (401/403/429/5xx), curl, and Ed25519 SSH keys.',
    'Navigate POSIX filesystems, enforce least-privilege octal permissions, build zero-RAM Unix text pipelines (`grep`/`sed`/`awk`/`cut`/`sort`/`uniq`), write `set -euo pipefail` Bash scripts, and schedule jobs with `cron` and `launchd`.',
    'Version-control pipelines professionally with `.gitignore`, trunk-based branching, conflict resolution, safe `git revert`/`reflog` recovery, Pull Requests, code reviews, Conventional Commits, READMEs, and SemVer 2.0.0.',
  ],
  prerequisites: [
    'Basic everyday computer literacy (creating folders, installing applications, using a browser)',
    'Willingness to type commands in a terminal—no prior programming or Linux background required',
  ],
  estimatedHours: 38,
  modules: [
    module1HowComputersWork,
    module2Networking,
    module3LinuxCli,
    module4GitPractices,
  ],
  exam: {
    minutes: 60,
    passPercent: 70,
    questions: [
      /* --- Module 1: Hardware, OS & Big-O (5 questions) --- */
      {
        kind: 'mcq',
        id: 'p1-exam-q1',
        prompt:
          'A data script reads 20,000 individual rows one at a time over a remote network link with 25 ms round-trip latency instead of fetching them in 20 bulk batches of 1,000 rows. Roughly how much pure network wait time does batching save?',
        options: [
          'About 5 milliseconds',
          'About 499.5 seconds (~8.3 minutes)',
          'Zero seconds, because CPU L1 cache hides network latency',
          'About 2 seconds',
        ],
        answer: 1,
        explanation:
          '20,000 × 0.025 s = 500 seconds waiting on round-trips, whereas 20 × 0.025 s = 0.5 seconds—saving ~499.5 seconds! Batching amortizes high network latency across thousands of records.',
        tags: ['memory-hierarchy', 'latency-math'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q2',
        prompt:
          'Why can loading a 700 MB compressed Parquet file crash a Python process on an 8 GB Linux laptop with 3 GB of free RAM?',
        options: [
          'Parquet files only open on macOS',
          'Decompression plus in-memory object/buffer expansion can inflate a 700 MB compressed file to 3.5–5+ GB in RAM, triggering swap thrashing or the Linux OOM Killer (exit code 137)',
          'Linux cannot read files larger than 500 MB',
          'CPU registers overflow above 512 MB',
        ],
        answer: 1,
        explanation:
          'On-disk compressed size is much smaller than uncompressed RAM working set. Always multiply compressed file size by a realistic expansion factor (often 4×–8× for Parquet/gzip) and stream or use out-of-core engines when close to RAM limits.',
        tags: ['ram-footprint', 'oom-killer'],
      },
      {
        kind: 'fill',
        id: 'p1-exam-q3',
        prompt:
          'When the Linux OOM Killer terminates a runaway pipeline container via `SIGKILL` (signal 9), the container exits with status code ___ (`128 + 9`).',
        answers: [['137']],
        explanation:
          'Signal-terminated processes exit with `128 + signal_number`. Since `SIGKILL` is signal `9`, OOM kills report exit code `137`.',
        tags: ['oom-killer', 'os-memory'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q4',
        prompt:
          'A Python data-cleaning loop checks `if user_id in blocked_users:` on 500,000 events against 100,000 blocked IDs. Switching `blocked_users` from a `list` to a `set` improves time complexity from:',
        options: [
          'O(N log N) to O(N²)',
          'O(N × M) to O(N + M)',
          'O(1) to O(N)',
          'O(log N) to O(N × M)',
        ],
        answer: 1,
        explanation:
          'Scanning a `list` of length M inside an N-row loop takes O(N × M) operations. Converting `blocked_users` to a `set` once costs O(M), then each of the N hash lookups takes O(1) average time—O(N + M) total.',
        tags: ['big-o', 'hash-tables'],
      },
      {
        kind: 'truefalse',
        id: 'p1-exam-q5',
        prompt:
          'Threads within the same process share heap memory and open file descriptors, whereas separate OS processes maintain isolated virtual address spaces.',
        answer: true,
        explanation:
          'True! Process isolation prevents cross-process memory corruption at the cost of higher RAM per process; threads share heap memory and FDs lightly inside one process.',
        tags: ['processes-vs-threads'],
      },

      /* --- Module 2: Networking (5 questions) --- */
      {
        kind: 'mcq',
        id: 'p1-exam-q6',
        prompt:
          'Your Dockerized FastAPI ingestion receiver prints `Listening on 127.0.0.1:8000` inside the container, and `curl http://localhost:8000` from your laptop fails despite `-p 8000:8000`. What address must the server bind to inside the container?',
        options: ['127.0.0.1', '0.0.0.0', '255.255.255.255', '8.8.8.8'],
        answer: 1,
        explanation:
          '`127.0.0.1` restricts connections strictly to inside the container’s loopback interface. Binding to `0.0.0.0` listens on all container interfaces so Docker’s port-forwarding works.',
        tags: ['loopback-wildcard', 'networking-ip'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q7',
        prompt:
          'When connecting to a remote PostgreSQL warehouse on port `5432`, your pipeline hangs for 45 seconds and throws `Connection timed out` (rather than failing instantly with `Connection refused`). What does this indicate?',
        options: [
          'Packets are being silently dropped by a firewall, security group, or missing VPN route',
          'PostgreSQL instantly rejected your password with HTTP 401',
          'The local CSV file is missing a header',
          'TCP automatically downgraded to UDP',
        ],
        answer: 0,
        explanation:
          'An instant `Connection refused` means the host received `SYN` and sent back TCP `RST` (nothing listening on that port). A 45-second hang/timeout indicates silent packet drops by a firewall, security group, or unreachable private network.',
        tags: ['tcp-udp', 'network-debugging'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q8',
        prompt:
          'An external e-commerce REST API returns `HTTP 401` on `/v1/orders` and `HTTP 429` on `/v1/products`. How should an automated extractor respond to each?',
        options: [
          'Retry both 100 times immediately',
          'Fail fast and refresh/fix credentials on `401`; honor `Retry-After` and retry with exponential backoff on `429`',
          'Pass `curl -k` to bypass both status codes',
          'Ignore `401` and fail permanently on `429`',
        ],
        answer: 1,
        explanation:
          '`401` means your authentication token is invalid/expired—retrying blindly will never succeed. `429` means temporary rate limiting—pausing per `Retry-After` and backing off recovers safely.',
        tags: ['http-status-codes', 'api-ingestion'],
      },
      {
        kind: 'fill',
        id: 'p1-exam-q9',
        prompt:
          'In automated Bash download scripts, passing the `___` flag to `curl` (as in `curl -fsSL ...`) ensures HTTP `4xx` and `5xx` errors return a non-zero exit code instead of silently saving an error page as data.',
        answers: [['-f', '--fail']],
        explanation:
          'Without `-f` (`--fail`), `curl` exits `0` even on `404` or `503` responses, corrupting downstream datasets with HTML error text.',
        tags: ['curl', 'api-ingestion'],
      },
      {
        kind: 'truefalse',
        id: 'p1-exam-q10',
        prompt:
          'On macOS, `lsof -nP -iTCP:5432 -sTCP:LISTEN` reliably identifies which PID is bound to PostgreSQL port 5432, whereas Linux’s `netstat -tulpn` flags are unsupported by macOS BSD `netstat`.',
        answer: true,
        explanation:
          'True! Use `lsof -nP -iTCP:<PORT> -sTCP:LISTEN` on macOS and `ss -tulpn` on Ubuntu/Debian Linux.',
        tags: ['networking-ports', 'macos-linux-diff'],
      },

      /* --- Module 3: Linux, POSIX CLI & Bash (5 questions) --- */
      {
        kind: 'mcq',
        id: 'p1-exam-q11',
        prompt:
          'Which octal mode should you apply to an SSH private key (`~/.ssh/id_ed25519`) or `.env` credential file so only the file owner can read and write it?',
        options: ['`777`', '`755`', '`644`', '`600`'],
        answer: 3,
        explanation:
          '`600` (`rw-------`) restricts read/write strictly to the owner with zero permissions for group or others. OpenSSH rejects more open modes like `644`.',
        tags: ['permissions', 'ssh'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q12',
        prompt:
          'Why did `cut -d"," -f2 orders.csv | uniq -c` report multiple separate counts for the exact same country code `US`?',
        options: [
          '`uniq` only merges adjacent identical lines; `sort` must be piped immediately before `uniq -c`',
          '`cut` cannot parse commas',
          '`uniq -c` only counts the first 10 lines of a file',
          'CSV files must be compressed before running `uniq`',
        ],
        answer: 0,
        explanation:
          '`uniq` compares consecutive lines only. Always sort first: `cut -d"," -f2 orders.csv | sort | uniq -c`.',
        tags: ['cli-sort-uniq', 'cli-pipes'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q13',
        prompt:
          'What does each flag in `set -euo pipefail` enforce inside a production Bash script?',
        options: [
          'Exit on error (`-e`), error on unset variables (`-u`), and propagate the failure exit code of any stage in a pipe (`-o pipefail`)',
          'Enable echo logging, unlock files, and optimize pipes',
          'Ignore all errors, allow empty variables, and silence stderr',
          'Run commands in the background as cron jobs',
        ],
        answer: 0,
        explanation:
          'Together, `-e` (errexit), `-u` (nounset), and `-o pipefail` prevent Bash from silently continuing past failed commands, misspelled variables, or broken upstream pipeline stages.',
        tags: ['bash-strict-mode'],
      },
      {
        kind: 'fill',
        id: 'p1-exam-q14',
        prompt:
          'In 5-field cron syntax (`m h dom mon dow`), the expression `___ 2 * * *` runs every single day at 02:30 AM.',
        answers: [['30']],
        explanation:
          'Field 1 is minute (`30`), field 2 is hour (`2`), and `* * *` means every day of month, every month, every day of week → `30 2 * * *`.',
        tags: ['cron-scheduling'],
      },
      {
        kind: 'truefalse',
        id: 'p1-exam-q15',
        prompt:
          'Redirecting `python3 sync.py >> /var/log/sync.log 2>&1` captures both `stdout` (FD 1) and `stderr` (FD 2) in `/var/log/sync.log`.',
        answer: true,
        explanation:
          'True! `>> /var/log/sync.log` appends FD 1 to the log file, and `2>&1` redirects FD 2 to the same open file descriptor.',
        tags: ['cli-redirection', 'cli-streams'],
      },

      /* --- Module 4: Git & Software Practices (5 questions) --- */
      {
        kind: 'mcq',
        id: 'p1-exam-q16',
        prompt:
          'You accidentally committed `.env` containing a live database password two commits ago and pushed it to GitHub. What is the **only** complete remediation?',
        options: [
          'Add `.env` to `.gitignore` and do nothing else',
          'Immediately rotate/revoke the exposed password, untrack `.env` (`git rm --cached .env`), add `.env` to `.gitignore`, and scrub history if required',
          'Run `chmod 600 .env` locally',
          'Rename `.env` to `.env.txt` and commit again',
        ],
        answer: 1,
        explanation:
          'Once pushed, any secret must be treated as compromised and rotated immediately. `.gitignore` alone does not untrack an already-committed file or erase past commits.',
        tags: ['git-gitignore', 'security-basics'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q17',
        prompt:
          'Which Git command removes a mistakenly staged file from the Staging Area (Index) while preserving your edits in the Working Directory?',
        options: [
          '`git restore <file>`',
          '`git restore --staged <file>`',
          '`git clean -fd`',
          '`git branch -D <file>`',
        ],
        answer: 1,
        explanation:
          '`git restore --staged <file>` unstages cleanly without modifying working-tree contents. Omitting `--staged` overwrites and discards your working-tree edits!',
        tags: ['git-staging'],
      },
      {
        kind: 'truefalse',
        id: 'p1-exam-q18',
        prompt:
          'Rebasing commits that have already been pushed to a shared `main` branch violates the Golden Rule of Rebasing because rewriting shared commit hashes breaks teammates’ repositories.',
        answer: true,
        explanation:
          'True! Only rebase your own local/unpushed feature branches—never rewrite shared history on `main`.',
        tags: ['git-rebasing'],
      },
      {
        kind: 'mcq',
        id: 'p1-exam-q19',
        prompt:
          'Northstar Commerce’s `orders` dataset contract is at `v2.3.1`. Dropping the `legacy_sku` column from the output table requires which Semantic Version bump and Conventional Commit prefix?',
        options: [
          '`v2.3.2` (`fix:`)',
          '`v2.4.0` (`feat:`)',
          '`v3.0.0` (`feat!:` or `BREAKING CHANGE:` footer)',
          '`v2.3.1` (`docs:`)',
        ],
        answer: 2,
        explanation:
          'Dropping an existing published column breaks downstream SQL queries and dashboards—requiring a **MAJOR** bump (`2.3.1 → 3.0.0`) and breaking-change notation (`!:`).',
        tags: ['semver', 'conventional-commits'],
      },
      {
        kind: 'fill',
        id: 'p1-exam-q20',
        prompt:
          'If a messy local rebase or accidental `git reset` appears to lose a committed change, you can inspect Git’s local history of `HEAD` movements and find the old commit SHA using `git ___`.',
        answers: [['reflog']],
        explanation:
          '`git reflog` displays every recent commit `HEAD` has pointed to in your local repo, enabling fast recovery of committed work.',
        tags: ['git-recovery', 'git-rebasing'],
      },
    ],
    exercises: [
      /* --- Exam Exercise 1: Python (Big-O + HTTP Status Triage) --- */
      {
        kind: 'python',
        id: 'p1-exam-ex1',
        title: 'Exam Lab 1: O(N) Order Reconciliation & HTTP Retry Classifier',
        difficulty: 'intermediate',
        tags: ['big-o', 'hash-tables', 'http-status-codes', 'python-logic'],
        xp: 120,
        prompt: `Combine Module 1 algorithmic efficiency with Module 2 HTTP ingestion logic.

Implement two functions:

1. \`reconcile_missing_orders(expected_ids: list[str], landed_ids: list[str]) -> list[str]\`:
   - Return a **sorted** list of \`order_id\` strings that appear in \`expected_ids\` but are **missing** from \`landed_ids\` (deduplicated).
   - Must run in **O(N + M)** time using \`set\` difference (tested on 50,000 IDs under 0.5 seconds!).

2. \`summarize_api_statuses(status_codes: list[int]) -> dict[str, int]\`:
   - Count how many status codes fall into each operational bucket in a single O(N) pass:
     - \`"success"\`: \`200 <= code < 300\`
     - \`"retry"\`: \`code in {429, 500, 502, 503, 504}\`
     - \`"fail_fast"\`: all other codes (e.g., \`400, 401, 403, 404\`)
   - Always return all three keys initialized to \`0\` if absent (e.g. \`{"success": 0, "retry": 0, "fail_fast": 0}\`).`,
        starter: `def reconcile_missing_orders(expected_ids: list[str], landed_ids: list[str]) -> list[str]:
    # TODO: O(N + M) set difference, sorted
    return []


def summarize_api_statuses(status_codes: list[int]) -> dict[str, int]:
    # TODO: count status codes into "success", "retry", and "fail_fast"
    return {"success": 0, "retry": 0, "fail_fast": 0}
`,
        hints: [
          'For `reconcile_missing_orders`, compute `set(expected_ids) - set(landed_ids)` and wrap it in `sorted(...)`.',
          'Using sets automatically deduplicates any duplicate IDs in `expected_ids` and avoids an O(N × M) scan.',
          'For `summarize_api_statuses`, start with `summary = {"success": 0, "retry": 0, "fail_fast": 0}` and iterate through `status_codes` once.',
          'Increment `"success"` for `200 <= code < 300`, `"retry"` for `code in {429, 500, 502, 503, 504}`, and `"fail_fast"` otherwise.',
        ],
        solution: `def reconcile_missing_orders(expected_ids: list[str], landed_ids: list[str]) -> list[str]:
    missing = set(expected_ids) - set(landed_ids)
    return sorted(missing)


def summarize_api_statuses(status_codes: list[int]) -> dict[str, int]:
    summary = {"success": 0, "retry": 0, "fail_fast": 0}
    retry_codes = {429, 500, 502, 503, 504}
    for code in status_codes:
        if 200 <= code < 300:
            summary["success"] += 1
        elif code in retry_codes:
            summary["retry"] += 1
        else:
            summary["fail_fast"] += 1
    return summary
`,
        solutionExplanation: `\`set(expected_ids) - set(landed_ids)\` executes hash-table set difference in linear **O(N + M)** time instead of scanning \`landed_ids\` linearly on every element. \`summarize_api_statuses\` mirrors production API health metrics by routing transient \`429/5xx\` errors separately from non-retryable \`4xx\` errors in a single pass.`,
        tests: [
          {
            name: 'reconcile_missing_orders finds sorted deduplicated missing IDs',
            code: `res = reconcile_missing_orders(["O3", "O1", "O2", "O3", "O4"], ["O2", "O4", "O9"])
assert res == ["O1", "O3"], f"Expected ['O1', 'O3'], got {res}"
assert reconcile_missing_orders(["O1"], ["O1"]) == []`,
          },
          {
            name: 'reconcile_missing_orders runs in O(N + M) on 50,000 IDs',
            code: `import time
exp = [f"ORD-{i}" for i in range(50_000)]
landed = [f"ORD-{i}" for i in range(50_000) if i % 100 != 0]
t0 = time.perf_counter()
missing = reconcile_missing_orders(exp, landed)
elapsed = time.perf_counter() - t0
assert len(missing) == 500, f"Expected 500 missing, got {len(missing)}"
assert elapsed < 0.5, f"Too slow ({elapsed:.2f}s) — use sets instead of list scans!"`,
          },
          {
            name: 'summarize_api_statuses buckets codes accurately including empty input',
            code: `assert summarize_api_statuses([200, 201, 429, 401, 502, 503, 404, 200]) == {
    "success": 3,
    "retry": 3,
    "fail_fast": 2,
}
assert summarize_api_statuses([]) == {"success": 0, "retry": 0, "fail_fast": 0}`,
          },
        ],
      },

      /* --- Exam Exercise 2: CLI (Unix Pipeline + awk + chmod) --- */
      {
        kind: 'cli',
        id: 'p1-exam-ex2',
        title: 'Exam Lab 2: Multi-Stage Log Pipeline, CSV Aggregation & Key Hardening',
        difficulty: 'intermediate',
        tags: ['cli-pipes', 'cli-awk', 'cli-sed', 'permissions'],
        xp: 120,
        cwd: '/home/learner/exam_ops',
        fs: {
          '/home/learner/exam_ops/ingest.log': [
            '2026-11-18T06:00:01Z INFO orders batch_start',
            '2026-11-18T06:00:04Z ERROR billing timeout_504',
            '2026-11-18T06:00:08Z ERROR billing rate_limit_429',
            '2026-11-18T06:00:11Z ERROR warehouse lock_wait',
            '2026-11-18T06:00:15Z INFO orders batch_done',
          ].join('\n') + '\n',
          '/home/learner/exam_ops/txns.csv': [
            'txn_id;status;amount',
            'T1;OK;140',
            'T2;VOID;500',
            'T3;OK;60',
            'T4;OK;200',
          ].join('\n') + '\n',
          '/home/learner/exam_ops/service_key': '-----BEGIN OPENSSH PRIVATE KEY-----\nEXAM_KEY\n-----END OPENSSH PRIVATE KEY-----\n',
        },
        prompt: `Complete three operational CLI tasks inside \`/home/learner/exam_ops\`:

1. Create \`/home/learner/exam_ops/out\` (\`mkdir -p\`) and build a pipeline on \`ingest.log\` that extracts \`ERROR\` lines, slices column 3 (service name), counts errors per service sorted highest first, and writes the result to \`/home/learner/exam_ops/out/error_rank.txt\`.
2. Clean \`txns.csv\` by converting \`;\` to \`,\` (\`sed\`), excluding \`VOID\` rows (\`grep -v\`) into \`/home/learner/exam_ops/out/txns_clean.csv\`, and use \`awk\` (skipping the header \`NR > 1\`) to sum column 3 (\`amount\`) into \`/home/learner/exam_ops/out/ok_total.txt\`.
3. Harden \`/home/learner/exam_ops/service_key\` to octal mode \`600\` (\`rw-------\`).`,
        starter: `# Complete the log pipeline, CSV clean + awk sum, and chmod 600 below
`,
        hints: [
          'Create `out/`: `mkdir -p out`. Then rank failing services: `grep "ERROR" ingest.log | cut -d" " -f3 | sort | uniq -c | sort -rn > out/error_rank.txt`.',
          'Convert delimiters and drop VOID rows: `sed "s/;/,/g" txns.csv | grep -v "VOID" > out/txns_clean.csv`.',
          'Sum column 3 skipping the header: `awk -F"," \'NR > 1 { sum += $3 } END { print sum }\' out/txns_clean.csv > out/ok_total.txt`.',
          'Secure the key with `chmod 600 service_key`.',
        ],
        solution: `mkdir -p out
grep "ERROR" ingest.log | cut -d" " -f3 | sort | uniq -c | sort -rn > out/error_rank.txt
sed 's/;/,/g' txns.csv | grep -v "VOID" > out/txns_clean.csv
awk -F',' 'NR > 1 { sum += $3 } END { print sum }' out/txns_clean.csv > out/ok_total.txt
chmod 600 service_key`,
        solutionExplanation: `The Unix pipeline identifies \`2 billing\` and \`1 warehouse\` errors without temporary files; \`sed\` + \`grep -v\` + \`awk\` clean the CSV and compute the valid sum \`140 + 60 + 200 = 400\`; and \`chmod 600\` enforces least-privilege private key permissions.`,
        checks: [
          {
            type: 'fileContains',
            name: 'error_rank.txt shows 2 billing errors',
            path: '/home/learner/exam_ops/out/error_rank.txt',
            text: '2 billing',
          },
          {
            type: 'fileContains',
            name: 'error_rank.txt shows 1 warehouse error',
            path: '/home/learner/exam_ops/out/error_rank.txt',
            text: '1 warehouse',
          },
          {
            type: 'fileContains',
            name: 'txns_clean.csv converted delimiters cleanly',
            path: '/home/learner/exam_ops/out/txns_clean.csv',
            text: 'txn_id,status,amount',
          },
          {
            type: 'fileContains',
            name: 'ok_total.txt equals 400',
            path: '/home/learner/exam_ops/out/ok_total.txt',
            text: '400',
          },
          {
            type: 'mode',
            name: 'service_key locked down to rw------- (600)',
            path: '/home/learner/exam_ops/service_key',
            mode: 'rw-------',
          },
        ],
      },

      /* --- Exam Exercise 3: CLI (Git Hygiene, Feature Branch & Merge) --- */
      {
        kind: 'cli',
        id: 'p1-exam-ex3',
        title: 'Exam Lab 3: Git Repository Hygiene, Feature Branching & Merge',
        difficulty: 'intermediate',
        tags: ['git-gitignore', 'git-branching', 'git-merging', 'conventional-commits'],
        xp: 120,
        cwd: '/home/learner/exam_repo',
        fs: {
          '/home/learner/exam_repo/README.md': '# Northstar Warehouse Validator\n',
          '/home/learner/exam_repo/.env': 'DB_PASS=secret_exam_password\n',
        },
        prompt: `Deliver a clean Git repository inside \`/home/learner/exam_repo\`:

1. Initialize Git (\`git init\`), create \`.gitignore\` ignoring \`.env\`, stage \`.gitignore\` and \`README.md\`, and commit on \`main\` with \`chore: init validator repo\`.
2. Create and switch to branch \`feat/add-check-script\`.
3. Create script \`check.sh\` containing \`#!/usr/bin/env bash\`, \`set -euo pipefail\`, and \`echo "VALIDATION OK"\`, stage it, and commit with \`feat: add strict check script\`.
4. Switch back to \`main\`, merge \`feat/add-check-script\` into \`main\`, run \`chmod 755 check.sh\`, execute \`bash check.sh\`, and inspect \`git log --oneline\`.`,
        starter: `# Initialize repo with .gitignore, develop check.sh on feat/add-check-script, and merge into main
`,
        hints: [
          'Start on `main`: `git init`, `echo ".env" > .gitignore`, `git add .gitignore README.md`, `git commit -m "chore: init validator repo"`.',
          'Create the feature branch: `git switch -c feat/add-check-script`.',
          'Create `check.sh` with `echo \'#!/usr/bin/env bash\' > check.sh`, `echo \'set -euo pipefail\' >> check.sh`, and `echo \'echo "VALIDATION OK"\' >> check.sh`, then `git add check.sh` and `git commit -m "feat: add strict check script"`.',
          'Return to `main`, merge, harden, and run: `git switch main`, `git merge feat/add-check-script`, `chmod 755 check.sh`, `bash check.sh`, and `git log --oneline`.',
        ],
        solution: `git init
echo ".env" > .gitignore
git add .gitignore README.md
git commit -m "chore: init validator repo"
git switch -c feat/add-check-script
echo '#!/usr/bin/env bash' > check.sh
echo 'set -euo pipefail' >> check.sh
echo 'echo "VALIDATION OK"' >> check.sh
git add check.sh
git commit -m "feat: add strict check script"
git switch main
git merge feat/add-check-script
chmod 755 check.sh
bash check.sh
git log --oneline`,
        solutionExplanation: `This workflow demonstrates end-to-end engineering discipline: protecting \`.env\` before staging, isolating new script work on a \`feat/\` branch, writing strict-mode Bash, merging back cleanly to \`main\`, marking \`check.sh\` executable (\`755\`), verifying its execution (\`VALIDATION OK\`), and leaving readable Conventional Commits in \`git log\`.`,
        checks: [
          {
            type: 'fileContains',
            name: '.gitignore protects .env',
            path: '/home/learner/exam_repo/.gitignore',
            text: '.env',
          },
          {
            type: 'fileExists',
            name: 'feat/add-check-script branch created',
            path: '/home/learner/exam_repo/.git/refs/heads/feat/add-check-script',
          },
          {
            type: 'fileContains',
            name: 'HEAD is back on main',
            path: '/home/learner/exam_repo/.git/HEAD',
            text: 'refs/heads/main',
          },
          {
            type: 'fileContains',
            name: 'check.sh merged onto main with set -euo pipefail',
            path: '/home/learner/exam_repo/check.sh',
            text: 'set -euo pipefail',
          },
          {
            type: 'mode',
            name: 'check.sh has mode rwxr-xr-x (755)',
            path: '/home/learner/exam_repo/check.sh',
            mode: 'rwxr-xr-x',
          },
          {
            type: 'outputContains',
            name: 'check.sh executed cleanly and printed VALIDATION OK',
            text: 'VALIDATION OK',
          },
          {
            type: 'outputContains',
            name: 'git log records chore initial commit',
            text: 'chore: init validator repo',
          },
          {
            type: 'outputContains',
            name: 'git log records feat script commit',
            text: 'feat: add strict check script',
          },
        ],
      },
    ],
  },
  requiredProjects: [],
};

export default phase;
