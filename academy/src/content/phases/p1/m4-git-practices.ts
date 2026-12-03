import type { Module } from '../../types';

export const module4GitPractices: Module = {
  id: 'p1-m4-git-practices',
  title: 'Git, GitHub & Software Engineering Practices',
  summary:
    'Version-control data pipelines like a software engineer: master Git’s object model, clean branching and merging, conflict resolution, Pull Requests, `.gitignore`, Conventional Commits, documentation, and Semantic Versioning.',
  objectives: [
    'Explain Git’s content-addressable object model (blobs, trees, commits) and the Three Trees (Working Directory, Index, HEAD).',
    'Protect secrets and raw datasets with `.gitignore` and manage daily changes cleanly using `add`, `diff`, `commit`, `log`, and `restore`.',
    'Collaborate using short-lived trunk-based branches, merge and rebase workflows, conflict resolution, and `git reflog` recovery.',
    'Ship maintainable team repositories with Pull Requests, effective code reviews, Conventional Commits, pipeline READMEs, and SemVer 2.0.0 schema versioning.',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1                                                            */
    /* ================================================================== */
    {
      id: 'p1-m4-l1-git-internals-staging',
      title: 'Git Internals, Staging Area & .gitignore Hygiene',
      summary:
        'Demystify what happens inside `.git/`, master the Three Trees workflow, and prevent leaked secrets and raw CSV dumps with `.gitignore`.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Describe Git’s four core object types (blobs, trees, commits, annotated tags) inside `.git/objects`.',
        'Trace files across the Working Directory, Staging Area (Index), and Commit History (`HEAD`).',
        'Use `git init`, `status`, `add`, `diff`, `commit`, `log`, and `restore --staged` vs. `restore` confidently.',
        'Author a data-engineering `.gitignore` that blocks credentials, caches, and large raw data files from ever entering Git history.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Git Is Non-Negotiable for Data Teams

At **Northstar Commerce**, a single line edit to a SQL revenue model can shift reported quarterly sales by millions of dollars. Without version control, teams end up with folders full of \`orders_v2.sql\`, \`orders_v2_FIXED.sql\`, and \`orders_FINAL_USE_THIS.sql\`—with zero audit trail of *who* changed a calculation, *when*, or *why*.

**Git** solves this completely by recording immutable, cryptographically verifiable snapshots of your entire repository over time. If a Friday afternoon pipeline deployment breaks the executive dashboard, one Git command shows the exact diff and rolls production back in seconds.

### When NOT to Put Something in Git

Git is engineered for **source code and small text configs** (Python, SQL, Bash, YAML, Markdown, Terraform). **Never commit:**
- **Secrets** (\`.env\`, API tokens, database passwords, \`.pem\` / SSH private keys)—once pushed, assume they are permanently compromised!
- **Large raw datasets or binaries** (multi-MB/GB \`.csv\`, \`.parquet\`, \`.sqlite\`, \`.zip\`)—Git stores full history snapshots inside \`.git/\`, so committing a 200 MB CSV bloats the repo permanently for every teammate who clones it! Store data in object storage (S3/GCS/RustFS) or databases, and keep tiny synthetic test fixtures (< 50 KB) in Git.

---

## Inside \`.git/\`: Git's Simple Object Model

Git feels mysterious until you realize it is fundamentally a **content-addressable key-value database** stored in the hidden \`.git/objects/\` folder. Every object is hashed (SHA-1 / SHA-256) from its exact contents:

1. **Blob (Binary Large Object):** Stores the exact raw bytes of a single file (no filename—just content!). Two identical files share one blob.
2. **Tree:** Like a directory—maps filenames and permissions (\`100644\`, \`100755\`) to blob hashes and child subtree hashes.
3. **Commit:** Points to one **root tree** (the snapshot of the whole project), zero or more **parent commit** hashes, plus author, timestamp, and commit message.
4. **Annotated Tag:** A named, signed/annotated pointer to a specific commit (commonly used for releases like \`v1.2.0\`).

You can inspect these raw objects anytime on a real machine with Git's "plumbing" commands:
\`\`\`bash
git cat-file -t HEAD      # Prints "commit"
git cat-file -p HEAD      # Prints tree hash, parent hash, author, and message
git ls-tree HEAD          # Lists all files/blobs in the commit's root tree
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l1-q1',
              prompt:
                'In Git’s internal object model (`.git/objects`), which object stores the raw contents of a single file (without storing its filename)?',
              options: ['Commit', 'Tree', 'Blob', 'Branch'],
              answer: 2,
              explanation:
                'A **Blob** stores pure file content bytes. A **Tree** maps filenames and permissions to blob/subtree hashes, and a **Commit** points to a root tree plus parent commits and metadata.',
              tags: ['git-internals'],
            },
          ],
        },
        {
          type: 'text',
          md: `## The Three Trees Mental Model

Every daily Git command moves or compares snapshots between **three areas**:

\`\`\`mermaid
flowchart LR
  WD["1. Working Directory (Files on disk you edit)"] -->|"git add <file>"| IDX["2. Staging Area / Index (Next commit draft)"]
  IDX -->|"git commit -m '...'"| HEAD["3. Commit History / HEAD (Immutable snapshots in .git/)"]
  IDX -.->|"git restore --staged <file> (unstage safely)"| WD
  HEAD -.->|"git restore <file> (discard local edits!)"| WD
\`\`\`

| Area | What Lives There | How to Inspect |
| :--- | :--- | :--- |
| **Working Directory** | Your live editable files on disk | \`git status\`, \`git diff\` (unstaged changes vs. Index) |
| **Staging Area (Index)** | Exact snapshot queued for your *next* commit | \`git status\`, \`git diff --staged\` (staged changes vs. HEAD) |
| **Commit History (\`HEAD\`)** | Permanent chain of committed snapshots | \`git log --oneline\`, \`git show <sha>\` |

### Why Have a Staging Area at All?
Suppose while fixing a bug in \`transform.py\`, you also edit a messy experimental scratch file \`notes.txt\`. Because of the **Staging Area**, you can run \`git add transform.py && git commit -m "fix: handle null discounts"\` to create a laser-focused commit—leaving \`notes.txt\` out cleanly!

### Staging Part of a File, and the Four \`git diff\` Views

The index works at **hunk** level, not only file level. If one file holds a real fix and a leftover debug line, \`git add -p\` walks you through each changed hunk and lets you stage only the good one:

\`\`\`text
$ git add -p transform.py
@@ -12,6 +12,7 @@ def clean(df):
+    df = df.dropna(subset=["order_id"])
Stage this hunk [y,n,q,a,d,s,e,?]? y
@@ -40,3 +41,4 @@ def main():
+    print("DEBUG", df.shape)
Stage this hunk [y,n,q,a,d,s,e,?]? n
\`\`\`

Answer \`y\` to stage, \`n\` to skip, \`s\` to split a large hunk into smaller ones, \`e\` to edit the patch by hand. The commit now contains the null-handling fix, and the \`print\` stays in your working tree (where \`git diff\` still shows it) until you delete it. This is the practical payoff of the staging area: your commits can be cleaner than your working directory.

The most common beginner confusion is **"git diff shows nothing, but I changed things!"**, and it comes from not knowing which two snapshots each form compares:

| Command | Compares | Empty output means |
| :--- | :--- | :--- |
| \`git diff\` | Working directory vs. **index** | Nothing *unstaged* (you may have staged everything) |
| \`git diff --staged\` | **Index** vs. \`HEAD\` | Nothing is staged for the next commit |
| \`git diff HEAD\` | Working directory vs. \`HEAD\` | No changes at all since the last commit |
| \`git diff <commit-a> <commit-b>\` | Two commits | The two snapshots are identical |

Right after \`git add transform.py\`, plain \`git diff\` is empty because the working copy and the index now match; \`git diff --staged\` is where the change appears.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l1-q3',
              prompt:
                'Which command shows line-by-line differences between what you have **already staged** (`git add`) and the previous commit (`HEAD`)?',
              options: [
                '`git diff`',
                '`git diff --staged`',
                '`git status --all`',
                '`git init`',
              ],
              answer: 1,
              explanation:
                'Plain `git diff` compares Working Directory vs. Staging Area. Adding `--staged` (or `--cached`) compares Staging Area vs. `HEAD`—letting you review exactly what your next commit will record.',
              tags: ['git-staging'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Safe Undo: \`git restore --staged\` vs. \`git restore\`
- **\`git restore --staged file.py\`:** Removes \`file.py\` from the Staging Area **without touching your edits on disk** (100% safe!).
- **\`git restore file.py\`:** Overwrites your Working Directory file with the last staged/committed copy, **permanently discarding unsaved local edits**!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m4-l1-q2',
              prompt:
                'Running `git restore --staged transform.py` removes `transform.py` from the staging area while keeping your latest edits intact in the working directory.',
              answer: true,
              explanation:
                'True! `--staged` unstages the file safely without losing working-tree changes. By contrast, `git restore transform.py` (without `--staged`) discards local working-tree modifications.',
              tags: ['git-staging'],
            },
          ],
        },
        {
          type: 'text',
          md: `## \`.gitignore\`: Protecting Secrets & Repo Health

Place a plain-text **\`.gitignore\`** file at the root of every repository *before* your very first \`git add\`:

\`\`\`gitignore
# Secrets — NEVER commit credentials!
.env
.env.*
*.pem
*.key

# Large raw data files & local databases
*.csv
*.parquet
*.db
*.duckdb
data/raw/
reports/

# Python & OS artifacts
__pycache__/
*.pyc
.venv/
.DS_Store
\`\`\`

**Important nuance:** \`.gitignore\` only prevents **untracked** files from being staged. If someone *already* committed \`.env\` in an earlier commit, adding \`.env\` to \`.gitignore\` later does **not** untrack it—you must untrack it (\`git rm --cached .env\`) AND immediately rotate the leaked secret!

---

### Debugging \`.gitignore\`: Why Is (or Isn't) This File Ignored?

When a pattern does not behave, ask Git instead of guessing:

\`\`\`bash
git check-ignore -v data/raw/orders.csv
# .gitignore:12:data/raw/        data/raw/orders.csv     <- file:line:pattern that matched
git ls-files -ci --exclude-standard    # tracked files that your ignore rules say should NOT be tracked
\`\`\`

Two rules cause most surprises. First, **you cannot re-include a file whose parent directory is excluded**. This is documented in \`gitignore\`, and it breaks the common "ignore all data but keep one sample" attempt:

\`\`\`gitignore
# BROKEN: the directory itself is ignored, so Git never looks inside it
data/
!data/sample_orders.csv

# WORKS: ignore the directory's *contents*, then re-include one file
data/*
!data/sample_orders.csv
\`\`\`

Second, machine-specific junk such as macOS's \`.DS_Store\` does not belong in every project's \`.gitignore\`. Put it in a personal global file once (\`git config --global core.excludesFile ~/.gitignore_global\`) and every repository on that machine ignores it.

### Why a Deleted 200 MB File Still Weighs 200 MB

Committing a large file and then deleting it in the next commit removes it from the *latest* snapshot only; every clone still downloads the old blob because history is permanent. You can see the cost directly:

\`\`\`bash
git count-objects -vH     # look at size-pack: the compressed size of all history
\`\`\`

Shrinking it means rewriting history (for example with the separate \`git-filter-repo\` tool) and force-pushing, which is disruptive for a team. That asymmetry is the real reason for the rule "decide what belongs in Git *before* the first \`git add\`".`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m4-l1-q4',
              prompt:
                'To prevent Git from tracking local secret files (`.env`), Python caches (`__pycache__/`), and raw CSV dumps (`*.csv`), list those patterns in a root file named `___`.',
              answers: [['.gitignore']],
              explanation:
                '`.gitignore` tells Git which untracked paths and file patterns to ignore automatically in `git status` and `git add`.',
              tags: ['git-gitignore'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Worked Walkthrough: Tracing a Commit Inside \`.git/objects\`

On your own MacBook or Linux workstation, you can verify Git's object model firsthand in 60 seconds:

\`\`\`bash
mkdir git-plumbing-demo && cd git-plumbing-demo
git init
echo "SELECT count(*) FROM orders;" > query.sql
git add query.sql
git commit -m "feat: add baseline order count query"

# 1. Inspect the commit object pointed to by HEAD
git cat-file -p HEAD
# tree 9a21f4c7b0e83e1...
# author Data Learner <learner@northstar.example> 1763251200 +0000
# feat: add baseline order count query

# 2. Inspect the root tree referenced by that commit
git ls-tree HEAD
# 100644 blob 4f8a1c3d9b2e...    query.sql

# 3. Inspect the raw file bytes stored inside that blob
git cat-file -p 4f8a1c3d9b2e
# SELECT count(*) FROM orders;
\`\`\`

Notice two remarkable facts:
- Because commit hashes depend on the tree hash, parent hash, author, and message, **silently tampering with an old commit without changing its SHA hash is cryptographically impossible**.
- Because two commits that didn't modify \`query.sql\` both point to the exact same blob hash \`4f8a1c3d...\`, Git stores zero redundant copies of unchanged files!

---

## Real-World Industry Application: Atomic Commits for Data Pipelines

At Northstar Commerce, senior engineers follow the **Atomic Commit Rule**: *every commit does one logical thing and leaves tests green.*

Compare two commit histories for the exact same afternoon's work:

| Bad History ("Save-Button Commits") | Good Atomic History |
| :--- | :--- |
| \`a1b2c3d wip\` | \`f9e8d7c feat(ingest): add cursor pagination loop\` |
| \`d4e5f6a fixed typo + updated readme + broke sql\` | \`c6b5a49 fix(dedup): preserve earliest order timestamp\` |
| \`9876543 actually works now\` | \`1234abc docs: document retry env vars in README\` |

When a production bug appears three weeks later, an atomic history lets you pinpoint the exact commit with \`git log -S\` or \`git bisect\` and cleanly revert ONLY the buggy change (\`git revert c6b5a49\`) without accidentally undoing unrelated documentation or schema fixes!

### Quick Daily Inspection Habits Before Every Commit
1. **\`git status\`** — Confirm no unexpected untracked files (\`.env\`, \`.csv\`, \`.DS_Store\`) crept in.
2. **\`git diff\`** — Read every modified line in your working tree for stray \`print()\` debug lines or hardcoded paths.
3. **\`git add <specific files>\`** — Stage intentionally.
4. **\`git diff --staged\`** — Final review of the exact patch entering history.
5. **\`git commit -m "<type>: <why/what>"\`** — Record clear, searchable intent.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never Run `git add .` Blindly Without Checking `git status` First!',
          md: `Running \`git add .\` without inspecting \`git status\` is the #1 way beginners accidentally commit \`.env\` API keys, \`.DS_Store\` junk, or 500 MB CSV exports. Always run \`git status\` first, verify your \`.gitignore\`, and stage intentionally.`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m4-l1-ex1',
            title: 'Initialize a Data Repo with .gitignore & Clean First Commit',
            difficulty: 'beginner',
            tags: ['git-staging', 'git-gitignore'],
            xp: 75,
            cwd: '/home/learner/northstar-etl',
            fs: {
              '/home/learner/northstar-etl/README.md': '# Northstar ETL\nDaily order ingestion pipeline.\n',
              '/home/learner/northstar-etl/ingest.py': 'print("Ingesting orders...")\n',
              '/home/learner/northstar-etl/.env': 'API_KEY=super_secret_do_not_commit\n',
              '/home/learner/northstar-etl/sample_dump.csv': 'order_id,amount\n1,50.00\n',
            },
            prompt: `You are setting up version control inside \`/home/learner/northstar-etl\`, which contains source files (\`README.md\`, \`ingest.py\`) alongside a secret \`.env\` file and a raw \`sample_dump.csv\` export.

Complete the initial repository setup safely:

1. Initialize a Git repository with \`git init\`.
2. Create \`/home/learner/northstar-etl/.gitignore\` ignoring BOTH \`.env\` and \`*.csv\`.
3. Stage \`.gitignore\`, \`README.md\`, and \`ingest.py\` (confirming \`.env\` and \`sample_dump.csv\` are ignored!).
4. Commit the staged files with message \`feat: initialize northstar etl pipeline\`.
5. Run \`git log --oneline\` so your commit appears in terminal output.`,
            starter: `# 1. git init
# 2. create .gitignore for .env and *.csv
# 3. git add and git commit
# 4. verify with git log --oneline
`,
            hints: [
              'Start with `git init`.',
              'Create `.gitignore` with two echo commands: `echo ".env" > .gitignore` and `echo "*.csv" >> .gitignore`.',
              'Check `git status` to verify `.env` and `sample_dump.csv` do not appear as untracked, then stage with `git add .gitignore README.md ingest.py`.',
              'Commit with `git commit -m "feat: initialize northstar etl pipeline"` and inspect with `git log --oneline`.',
            ],
            solution: `git init
echo ".env" > .gitignore
echo "*.csv" >> .gitignore
git status
git add .gitignore README.md ingest.py
git commit -m "feat: initialize northstar etl pipeline"
git log --oneline`,
            solutionExplanation: `Creating \`.gitignore\` *before* running \`git add\` keeps \`.env\` secrets and raw \`.csv\` files completely out of Git history. Staging the three intended files and checking \`git log --oneline\` verifies a clean, reproducible initial commit.`,
            checks: [
              { type: 'fileExists', name: 'Git repository initialized (.git/HEAD)', path: '/home/learner/northstar-etl/.git/HEAD' },
              { type: 'fileExists', name: '.gitignore created', path: '/home/learner/northstar-etl/.gitignore' },
              {
                type: 'fileContains',
                name: '.gitignore ignores .env',
                path: '/home/learner/northstar-etl/.gitignore',
                text: '.env',
              },
              {
                type: 'fileContains',
                name: '.gitignore ignores *.csv',
                path: '/home/learner/northstar-etl/.gitignore',
                text: '*.csv',
              },
              {
                type: 'outputContains',
                name: 'git log confirms initial commit message',
                text: 'feat: initialize northstar etl pipeline',
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m4-l1-ex2',
            title: 'Selective Staging, Unstaging & Reviewing Diffs',
            difficulty: 'beginner',
            tags: ['git-staging'],
            xp: 75,
            cwd: '/home/learner/pipeline-fix',
            fs: {
              '/home/learner/pipeline-fix/transform.py': 'def clean(v):\n    return v.strip()\n',
              '/home/learner/pipeline-fix/scratch_notes.txt': 'WIP debug notes - do not commit yet\n',
            },
            prompt: `Practice selective staging and \`git restore --staged\` inside \`/home/learner/pipeline-fix\`:

1. Initialize the repo (\`git init\`), stage \`transform.py\`, and make a baseline commit: \`chore: add initial transform\`.
2. Update \`transform.py\` so it also handles uppercase normalization by appending \`# normalized\` (e.g., \`echo "# normalized" >> transform.py\`).
3. Stage BOTH \`transform.py\` and \`scratch_notes.txt\` (\`git add transform.py scratch_notes.txt\`), then realize \`scratch_notes.txt\` shouldn't be committed—**unstage** it cleanly with \`git restore --staged scratch_notes.txt\`.
4. Commit ONLY the staged \`transform.py\` change with message \`fix: normalize whitespace in transform\`.
5. Run \`git status\` and \`git log --oneline\` to verify \`scratch_notes.txt\` remains untracked and both commits are recorded.`,
            starter: `# Practice baseline commit, selective staging, git restore --staged, and clean second commit
`,
            hints: [
              'Baseline setup: `git init`, `git add transform.py`, `git commit -m "chore: add initial transform"`.',
              'Modify `transform.py`: `echo "# normalized" >> transform.py`.',
              'Stage both files (`git add transform.py scratch_notes.txt`), then unstage the scratch file with `git restore --staged scratch_notes.txt`.',
              'Commit the fix: `git commit -m "fix: normalize whitespace in transform"`, then run `git status` and `git log --oneline`.',
            ],
            solution: `git init
git add transform.py
git commit -m "chore: add initial transform"
echo "# normalized" >> transform.py
git add transform.py scratch_notes.txt
git restore --staged scratch_notes.txt
git commit -m "fix: normalize whitespace in transform"
git status
git log --oneline`,
            solutionExplanation: `\`git restore --staged scratch_notes.txt\` cleanly pulled the accidental file back out of the Staging Area while keeping \`scratch_notes.txt\` intact on disk—allowing your second commit to contain exclusively the focused \`transform.py\` fix.`,
            checks: [
              {
                type: 'fileContains',
                name: 'transform.py contains the # normalized update',
                path: '/home/learner/pipeline-fix/transform.py',
                text: '# normalized',
              },
              {
                type: 'fileExists',
                name: 'scratch_notes.txt still exists on disk',
                path: '/home/learner/pipeline-fix/scratch_notes.txt',
              },
              {
                type: 'outputContains',
                name: 'git log contains baseline commit',
                text: 'chore: add initial transform',
              },
              {
                type: 'outputContains',
                name: 'git log contains focused fix commit',
                text: 'fix: normalize whitespace in transform',
              },
              {
                type: 'outputContains',
                name: 'git status still lists scratch_notes.txt as untracked',
                text: 'scratch_notes.txt',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Committing `.env` credentials or raw multi-hundred-MB `.csv`/`.parquet` dumps into Git.',
        'Confusing `git restore <file>` (which destroys local uncommitted edits) with `git restore --staged <file>` (which only unstages).',
        'Assuming adding an already-committed secret to `.gitignore` removes it from Git history—you must untrack it AND rotate the secret immediately.',
        'Lumping 15 unrelated edits into one giant commit with message `"wip"` or `"updates"`.',
      ],
      troubleshooting: [
        {
          problem: 'I added `.env` to `.gitignore`, but `git status` still shows `.env` as modified!',
          fix: '`.env` was committed before `.gitignore` was added. Untrack it without deleting your local copy via `git rm --cached .env`, commit that removal, and immediately rotate any credentials inside `.env`.',
        },
        {
          problem: 'I ran `git diff` right after `git add` and got empty output.',
          fix: 'Plain `git diff` compares working tree to staging area (which now match!). Run `git diff --staged` to view staged changes against `HEAD`.',
        },
      ],
      references: [
        {
          title: 'Pro Git (2nd Edition) — Chapter 10: Git Internals (Git Objects)',
          url: 'https://git-scm.com/book/en/v2/Git-Internals-Git-Objects',
          publisher: 'Scott Chacon & Ben Straub (git-scm.com)',
        },
        {
          title: 'Git Reference Manual — git-restore(1)',
          url: 'https://git-scm.com/docs/git-restore',
          publisher: 'Git Project',
        },
        {
          title: 'Git Reference Manual — gitignore(5)',
          url: 'https://git-scm.com/docs/gitignore',
          publisher: 'Git Project',
        },
        {
          title: 'Git Reference Manual — git-add(1) (interactive and patch mode)',
          url: 'https://git-scm.com/docs/git-add',
          publisher: 'Git Project',
        },
        {
          title: 'Git Reference Manual — git-check-ignore(1)',
          url: 'https://git-scm.com/docs/git-check-ignore',
          publisher: 'Git Project',
        },
        {
          title: 'Git Reference Manual — git-count-objects(1)',
          url: 'https://git-scm.com/docs/git-count-objects',
          publisher: 'Git Project',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2                                                            */
    /* ================================================================== */
    {
      id: 'p1-m4-l2-branching-merging-rebasing',
      title: 'Branching, Merging, Rebasing & Conflict Resolution',
      summary:
        'Work safely in parallel on short-lived feature branches, understand fast-forward merges vs. rebases, resolve conflict markers without dropping code, and recover mistakes with `git reflog`.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Explain why Git branches are lightweight commit pointers and how `HEAD` tracks the active branch.',
        'Apply Trunk-Based Development with short-lived branches (`feat/`, `fix/`) instead of long-lived diverging branches.',
        'Contrast fast-forward merges, 3-way merge commits, and `git rebase`—and follow the Golden Rule of Rebasing.',
        'Resolve merge conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`) cleanly and recover lost commits via `git reflog`.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Branching Strategy Matters on a Data Team

Imagine three engineers at Northstar Commerce working on the same warehouse repository on Monday morning:
- **Engineer A** is adding a new \`promo_code\` extractor.
- **Engineer B** is fixing an urgent bug in daily refund totals.
- **Engineer C** is upgrading dbt macros.

If everyone committed directly to \`main\`, Engineer A's half-finished code would crash Engineer B's hotfix deployment! **Branches** let each engineer work in complete isolation—and in Git, creating a branch takes **milliseconds** because a branch is literally just a tiny 41-byte file inside \`.git/refs/heads/\` storing a single commit hash!

---

## Trunk-Based Development vs. GitFlow for Data Engineering

Older teams used heavy **GitFlow** (long-lived \`develop\`, \`release\`, and 3-week feature branches). In data engineering, long-lived branches cause painful **schema drift** and giant merge conflicts across SQL models and configs.

Modern data teams overwhelmingly prefer **Trunk-Based Development**:
- **\`main\`** is always healthy, tested, and deployable.
- Every task uses a **short-lived branch (< 1–2 days)** with clear naming prefixes:
  - \`feat/add-parquet-extractor\`
  - \`fix/dedup-null-order-id\`
  - \`chore/bump-python-312\`
  - \`docs/update-oncall-runbook\`
- Larger multi-week features are merged incrementally behind **feature flags** (e.g., \`ENABLE_V2_SCORING=false\`) so code integrates continuously without turning on incomplete behavior in production!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l2-q1',
              prompt:
                'Why do modern data engineering teams favor **Trunk-Based Development** (short-lived branches merged quickly into `main`) over multi-week long-lived branches?',
              options: [
                'Git only allows creating 2 branches total',
                'Short-lived branches drastically reduce schema drift, giant SQL/config merge conflicts, and delayed integration bugs',
                'Trunk-Based Development forbids using Pull Requests or automated tests',
                'Long-lived branches cannot run Python scripts',
              ],
              answer: 1,
              explanation:
                'Merging small, tested increments frequently (using feature flags when larger features take several days) keeps `main` continuously integrated and avoids painful multi-week merge conflicts.',
              tags: ['git-branching'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Core Branching & Merging Commands

\`\`\`bash
# Create and switch to a new feature branch (modern git switch -c OR classic git checkout -b)
git switch -c feat/add-log-parser
# Equivalent classic form:
# git checkout -b feat/add-log-parser

# List all local branches (* marks active branch)
git branch

# Switch back to main and merge your feature branch
git switch main
git merge feat/add-log-parser

# Delete the merged local branch to stay tidy
git branch -d feat/add-log-parser
\`\`\`

### Fast-Forward vs. 3-Way Merge vs. Rebase

- **Fast-Forward Merge:** If nobody else committed to \`main\` while you worked on your branch, Git simply moves the \`main\` pointer forward to your latest commit—no extra merge commit needed! (\`git merge --ff-only\`).
- **3-Way Merge Commit:** If \`main\` ALSO advanced with someone else's commits, \`git merge\` combines both histories by creating a new **merge commit** with **two parents**.
- **Rebase (\`git rebase main\`):** Replays your branch's commits *one by one* on top of the latest \`main\` commit, producing a clean, straight **linear history** (no zig-zag merge commits!). You can even clean up 4 messy local WIP commits into 1 crisp commit before opening a PR using **interactive rebase**: \`git rebase -i HEAD~4\` (\`pick\`, \`reword\`, \`squash\`, \`fixup\`, \`drop\`).

\`\`\`mermaid
flowchart LR
  subgraph MERGE["3-Way Merge (Preserves branch diamond)"]
    direction LR
    C1["C1"] --> C2["C2 (main)"]
    C1 --> F1["F1 (feat)"]
    C2 --> M["Merge Commit (2 parents)"]
    F1 --> M
  end
  subgraph REBASE["Rebase (Clean linear history)"]
    direction LR
    R1["C1"] --> R2["C2 (main)"]
    R2 --> F1P["F1' (replayed onto C2)"]
  end
\`\`\`

Configure Git once on your MacBook and Linux laptop so pulling remote updates stays linear instead of creating noisy merge commits:
\`\`\`bash
git config --global pull.rebase true
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The Golden Rule of Rebasing: Never Rebase Shared/Pushed `main`!',
          md: `\`git rebase\` creates **brand-new commit hashes**. Rebasing your own unpushed local feature branch is fantastic and safe. **NEVER rebase commits that have already been pushed to \`main\` or a branch teammates share**—rewriting shared history forces everyone else's repositories out of sync and risks silently overwriting teammates' work!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m4-l2-q2',
              prompt:
                'A Git branch is a full copy of every file in the repository stored in a duplicate directory inside `.git/`.',
              answer: false,
              explanation:
                'False! A Git branch is just a tiny 41-byte pointer referencing a single commit SHA. That is why creating and switching branches takes milliseconds regardless of repository size.',
              tags: ['git-internals', 'git-branching'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Resolving Merge Conflicts & Rescuing Mistakes with \`git reflog\`

When two branches edit the **exact same line** of the same file (for instance, both \`main\` and \`feat/retry-tuning\` changed \`TIMEOUT_SEC\` in \`pipeline.conf\`), Git refuses to guess. It pauses the merge or rebase and inserts standard **conflict markers** right into the file:

\`\`\`text
<<<<<<< HEAD
TIMEOUT_SEC=30
MAX_RETRIES=3
=======
TIMEOUT_SEC=15
MAX_RETRIES=5
>>>>>>> feat/retry-tuning
\`\`\`

How to read and resolve this calmly every single time:
1. Everything between **\`<<<<<<< HEAD\`** and **\`=======\`** is what your current branch (\`HEAD\`) has.
2. Everything between **\`=======\`** and **\`>>>>>>> feat/retry-tuning\`** is what the incoming branch has.
3. Decide what the correct combined result should be (e.g., keep \`TIMEOUT_SEC=30\` from \`HEAD\` AND \`MAX_RETRIES=5\` from the incoming branch!), **delete all three conflict marker lines** (\`<<<<<<<\`, \`=======\`, \`>>>>>>>\`), save the file, run tests, then stage & commit:
   \`\`\`bash
   git add pipeline.conf
   git commit -m "fix: resolve timeout and retry config conflict"
   # (Or if inside a rebase: git rebase --continue)
   \`\`\`
4. **Panic button:** If a merge or rebase goes sideways halfway through, abort cleanly back to the exact state before you started:
   \`\`\`bash
   git merge --abort
   # or:
   git rebase --abort
   \`\`\`

### Your Ultimate Safety Net: \`git reflog\`

Even if you accidentally reset a branch or botch a local rebase, Git quietly keeps a local journal of every commit \`HEAD\` has ever pointed to for ~90 days called the **reflog** (\`git reflog\`):

\`\`\`bash
git reflog
# 8a3f21c HEAD@{0}: reset: moving to HEAD~2
# e41b902 HEAD@{1}: commit: feat: finish complex SQL migration   <-- Still alive!

# Restore the "lost" commit instantly:
git checkout -b recovered-work e41b902
\`\`\`

Knowing \`git reflog\` takes all the fear out of Git: anything you have **committed** locally is almost never truly lost!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m4-l2-q4',
              prompt:
                'If you accidentally reset a local branch and appear to "lose" a previously committed change, you can locate its old commit hash using `git ___`.',
              answers: [['reflog']],
              explanation:
                '`git reflog` records every movement of `HEAD` in your local repository, letting you recover any previously committed snapshot before garbage collection.',
              tags: ['git-rebasing', 'git-recovery'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Safe Shared-Branch Rollback: \`git revert\` vs. \`git reset\` vs. \`git restore\`
What if a buggy SQL migration was **already merged and pushed to \`main\`**, and it is breaking the 06:00 AM production dbt run right now?
- **NEVER run \`git reset --hard HEAD~1 && git push --force\` on \`main\`!** That rewrites shared history and breaks every teammate's checkout and CI audit trail.
- **ALWAYS run \`git revert <bad-commit-sha>\` on shared branches!** \`git revert\` does **not** erase history; instead, it creates a **brand-new commit** that applies the exact inverse diff of the broken commit, preserving an immutable audit trail of both the bug and the rollback:

\`\`\`bash
# Roll back bad commit a1b2c3d safely on shared main (no history rewrite!)
git revert a1b2c3d
git push origin main
\`\`\`

| Undo Goal | Scope | Safe Command | Rewrites History? |
| :--- | :--- | :--- | :--- |
| Discard uncommitted working-tree edits | Local file | \`git restore <file>\` | No |
| Unstage a file without losing edits | Local index | \`git restore --staged <file>\` | No |
| Undo local unpushed commits cleanly | Private branch | \`git reset --soft HEAD~1\` | Yes (local only — safe!) |
| Roll back a commit already pushed to \`main\` | **Shared branch** | **\`git revert <sha>\`** | **No** (creates inverse commit) |

---

## Worked Walkthrough: Cleaning Up 4 Messy Commits with Interactive Rebase

Before opening a Pull Request on GitHub, Northstar engineers tidy up messy local exploration commits (\`wip\`, \`fix typo\`, \`try again\`) using **interactive rebase** (\`git rebase -i\`):

\`\`\`bash
# Suppose your unpushed local feature branch has 4 commits ahead of main:
git log --oneline -n 4
# e71a209 fix typo in column name
# c40f91b add unit tests for null discounts
# b19d32e wip trying filter
# 902c11a feat(orders): parse discount field

# Launch interactive rebase for the last 4 commits:
git rebase -i HEAD~4
\`\`\`

Git opens your text editor listing commits oldest-to-newest:

\`\`\`text
pick 902c11a feat(orders): parse discount field
fixup b19d32e wip trying filter
squash c40f91b add unit tests for null discounts
fixup e71a209 fix typo in column name
\`\`\`

What each interactive rebase verb does:
- **\`pick\`:** Keep the commit as-is.
- **\`reword\`:** Keep the changes, pause so you can improve the commit message.
- **\`squash\`:** Fold into the previous commit and combine both commit messages.
- **\`fixup\`:** Fold into the previous commit and **discard** this commit's noisy message (ideal for \`fix typo\` and \`wip\`!).
- **\`drop\`:** Completely remove an experimental commit.

Save and close the editor, and those four noisy commits collapse into **one crisp, review-ready commit**—all cleanly replayed on top of \`main\`!

---

## Real-World Industry Application: Handling Divergent Schema Migrations

Suppose you and a teammate both edit \`models/orders.sql\` on Monday. Your teammate merges their PR to \`main\` first, adding \`shipping_tax\`. When you prepare your PR adding \`promo_discount\`:

1. Fetch the latest \`main\`: \`git fetch origin\`
2. Replay your unpushed feature branch onto the updated \`origin/main\`: \`git rebase origin/main\`
3. Git pauses at the exact conflicting lines in \`models/orders.sql\`, showing \`<<<<<<< HEAD\` (teammate's \`shipping_tax\`) and \`>>>>>>>\` (your \`promo_discount\`).
4. Keep **both** columns, delete all three conflict markers, run your SQL tests to prove both work together, then run \`git add models/orders.sql && git rebase --continue\`.
5. Push your clean branch with \`git push --force-with-lease\` (NEVER bare \`--force\`! \`--force-with-lease\` refuses to overwrite the remote branch if someone else pushed commits you haven't seen yet!).`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Leaving Conflict Markers Inside Code Files',
          md: `Never run \`git add\` on a conflicted file without verifying zero \`<<<<<<<\`, \`=======\`, or \`>>>>>>>\` lines remain! Run \`grep -rn "<<<<<<" .\` before committing—leaving even one marker breaks Python, SQL, and Bash parsers immediately.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l2-q3',
              prompt:
                'Which rule is the **Golden Rule of Rebasing**?',
              options: [
                'Always rebase inside `.gitignore` first',
                'Never rebase commits that have already been pushed to a shared branch like `main`',
                'Never rebase a local unpushed feature branch',
                'Always delete `.git/objects` before rebasing',
              ],
              answer: 1,
              explanation:
                'Rebasing rewrites commit hashes. Doing it on your private unpushed feature branch keeps history crisp; doing it on shared/pushed branches breaks every teammate’s clone.',
              tags: ['git-rebasing'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m4-l2-ex1',
            title: 'Execute a Clean Feature-Branch & Merge Workflow',
            difficulty: 'beginner',
            tags: ['git-branching', 'git-merging'],
            xp: 75,
            cwd: '/home/learner/branch-lab',
            fs: {
              '/home/learner/branch-lab/README.md': '# Northstar Log Tools\n',
            },
            prompt: `Practice a complete Trunk-Based feature-branch workflow inside \`/home/learner/branch-lab\`:

1. Initialize Git (\`git init\`), stage \`README.md\`, and create the initial commit on \`main\`: \`chore: init log tools repo\`.
2. Create and switch to a feature branch named \`feat/add-log-parser\` (\`git switch -c feat/add-log-parser\` or \`git checkout -b feat/add-log-parser\`).
3. Create \`parser.sh\` containing \`#!/usr/bin/env bash\` and \`echo "Parsing logs"\`, stage it, and commit with \`feat: add log parser script\`.
4. Switch back to \`main\` (\`git switch main\` or \`git checkout main\`) and merge \`feat/add-log-parser\` into \`main\`.
5. Run \`git log --oneline\` to confirm both commits are now on \`main\`.`,
            starter: `# 1. git init + initial commit on main
# 2. branch feat/add-log-parser + commit parser.sh
# 3. switch back to main + merge feat/add-log-parser
`,
            hints: [
              'Start on `main`: `git init`, `git add README.md`, `git commit -m "chore: init log tools repo"`.',
              'Branch cleanly: `git switch -c feat/add-log-parser` (or `git checkout -b feat/add-log-parser`).',
              'Write and commit `parser.sh`: `echo \'#!/usr/bin/env bash\' > parser.sh`, `echo \'echo "Parsing logs"\' >> parser.sh`, `git add parser.sh`, `git commit -m "feat: add log parser script"`.',
              'Return to `main` and merge: `git switch main`, `git merge feat/add-log-parser`, then `git log --oneline`.',
            ],
            solution: `git init
git add README.md
git commit -m "chore: init log tools repo"
git switch -c feat/add-log-parser
echo '#!/usr/bin/env bash' > parser.sh
echo 'echo "Parsing logs"' >> parser.sh
git add parser.sh
git commit -m "feat: add log parser script"
git switch main
git merge feat/add-log-parser
git log --oneline`,
            solutionExplanation: `Isolating \`parser.sh\` on \`feat/add-log-parser\` keeps \`main\` untouched while developing. Switching back to \`main\` and running \`git merge feat/add-log-parser\` performs a clean fast-forward merge, bringing \`parser.sh\` and its commit onto \`main\`.`,
            checks: [
              {
                type: 'fileContains',
                name: 'HEAD is back on main branch',
                path: '/home/learner/branch-lab/.git/HEAD',
                text: 'refs/heads/main',
              },
              {
                type: 'fileExists',
                name: 'feat/add-log-parser branch ref exists',
                path: '/home/learner/branch-lab/.git/refs/heads/feat/add-log-parser',
              },
              { type: 'fileExists', name: 'parser.sh exists on main after merge', path: '/home/learner/branch-lab/parser.sh' },
              {
                type: 'fileContains',
                name: 'parser.sh has bash shebang',
                path: '/home/learner/branch-lab/parser.sh',
                text: '#!/usr/bin/env bash',
              },
              {
                type: 'outputContains',
                name: 'git log on main includes feature commit',
                text: 'feat: add log parser script',
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m4-l2-ex2',
            title: 'Resolve Merge Conflict Markers in a Pipeline Config',
            difficulty: 'intermediate',
            tags: ['git-conflicts', 'git-merging'],
            xp: 75,
            cwd: '/home/learner/conflict-lab',
            fs: {
              '/home/learner/conflict-lab/pipeline.conf': [
                'PIPELINE_NAME=northstar_orders',
                '<<<<<<< HEAD',
                'TIMEOUT_SEC=30',
                'MAX_RETRIES=3',
                '=======',
                'TIMEOUT_SEC=15',
                'MAX_RETRIES=5',
                '>>>>>>> feat/retry-tuning',
                'LOG_LEVEL=INFO',
              ].join('\n') + '\n',
            },
            prompt: `A merge left conflict markers inside \`/home/learner/conflict-lab/pipeline.conf\`. Inspect it first with \`cat pipeline.conf\`.

Your team agreed on the merged values: keep \`PIPELINE_NAME=northstar_orders\`, \`TIMEOUT_SEC=30\` (from \`HEAD\`), \`MAX_RETRIES=5\` (from \`feat/retry-tuning\`), and \`LOG_LEVEL=INFO\`, with **all conflict markers completely removed**.

1. Initialize Git (\`git init\`) in \`/home/learner/conflict-lab\`.
2. Rewrite \`/home/learner/conflict-lab/pipeline.conf\` cleanly with those four resolved lines and zero \`<<<<<<<\`, \`=======\`, or \`>>>>>>>\` markers.
3. Stage \`pipeline.conf\` and commit it with message \`fix: resolve pipeline timeout and retry conflict\`.
4. Print the resolved \`pipeline.conf\` and \`git log --oneline\`.`,
            starter: `# Inspect pipeline.conf, resolve the conflict cleanly, stage, and commit
`,
            hints: [
              'View the current conflicted file with `cat pipeline.conf`.',
              'Rewrite `pipeline.conf` cleanly using `echo` (`>` for the first line, `>>` for the remaining three lines).',
              'Verify no conflict markers remain (`cat pipeline.conf`), then run `git init`, `git add pipeline.conf`, and `git commit -m "fix: resolve pipeline timeout and retry conflict"`.',
              'Confirm history with `git log --oneline`.',
            ],
            solution: `git init
echo "PIPELINE_NAME=northstar_orders" > pipeline.conf
echo "TIMEOUT_SEC=30" >> pipeline.conf
echo "MAX_RETRIES=5" >> pipeline.conf
echo "LOG_LEVEL=INFO" >> pipeline.conf
git add pipeline.conf
git commit -m "fix: resolve pipeline timeout and retry conflict"
cat pipeline.conf
git log --oneline`,
            solutionExplanation: `Resolving a conflict properly means combining the right intent from both branches (\`TIMEOUT_SEC=30\` + \`MAX_RETRIES=5\`), stripping every conflict marker (\`<<<<<<<\`, \`=======\`, \`>>>>>>>\`), staging the clean file, and recording a clear commit message explaining the resolution.`,
            checks: [
              {
                type: 'fileContains',
                name: 'Resolved config merges TIMEOUT_SEC=30 and MAX_RETRIES=5 adjacently without conflict markers',
                path: '/home/learner/conflict-lab/pipeline.conf',
                text: 'TIMEOUT_SEC=30\nMAX_RETRIES=5',
              },
              {
                type: 'fileContains',
                name: 'Resolved config links PIPELINE_NAME directly to TIMEOUT_SEC=30 (no <<<<<<< marker)',
                path: '/home/learner/conflict-lab/pipeline.conf',
                text: 'PIPELINE_NAME=northstar_orders\nTIMEOUT_SEC=30',
              },
              {
                type: 'fileContains',
                name: 'Resolved config links MAX_RETRIES=5 directly to LOG_LEVEL=INFO (no >>>>>>> marker)',
                path: '/home/learner/conflict-lab/pipeline.conf',
                text: 'MAX_RETRIES=5\nLOG_LEVEL=INFO',
              },
              {
                type: 'outputContains',
                name: 'Commit recorded conflict resolution',
                text: 'fix: resolve pipeline timeout and retry conflict',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Rebasing commits that were already pushed to `main`, forcing teammates into broken diverged histories.',
        'Committing unresolved conflict markers (`<<<<<<< HEAD`, `=======`, `>>>>>>>`) into SQL or Python files.',
        'Keeping feature branches open for weeks, guaranteeing massive merge conflicts when finally merging back to `main`.',
        'Panicking after a mistaken `git reset` instead of recovering the commit hash from `git reflog`.',
      ],
      troubleshooting: [
        {
          problem: 'I started a `git rebase` and hit 12 confusing conflicts—I just want to undo it!',
          fix: 'Run `git rebase --abort` immediately. Git restores your branch to the exact commit it was on before the rebase began.',
        },
        {
          problem: 'I ran `git pull` and Git created an ugly automatic merge commit on my feature branch.',
          fix: 'Run `git config --global pull.rebase true` so future `git pull` commands replay your unpushed local commits cleanly on top of upstream changes.',
        },
      ],
      references: [
        {
          title: 'Pro Git (2nd Edition) — Chapter 3: Git Branching',
          url: 'https://git-scm.com/book/en/v2/Git-Branching-Branching-Workflows',
          publisher: 'Scott Chacon & Ben Straub (git-scm.com)',
        },
        {
          title: 'Pro Git (2nd Edition) — Chapter 7.6: Rewriting History',
          url: 'https://git-scm.com/book/en/v2/Git-Tools-Rewriting-History',
          publisher: 'Scott Chacon & Ben Straub (git-scm.com)',
        },
        {
          title: 'Git Reference Manual — git-reflog(1)',
          url: 'https://git-scm.com/docs/git-reflog',
          publisher: 'Git Project',
        },
        {
          title: 'Git Reference Manual — git-revert(1)',
          url: 'https://git-scm.com/docs/git-revert',
          publisher: 'Git Project',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3                                                            */
    /* ================================================================== */
    {
      id: 'p1-m4-l3-github-prs-semver-docs',
      title: 'Remotes, Pull Requests, Code Review, Docs & Semantic Versioning',
      summary:
        'Collaborate cleanly via GitHub remotes and Pull Requests, conduct high-signal data code reviews, enforce Conventional Commits, write pipeline READMEs, and version schemas with SemVer 2.0.0.',
      minutes: 45,
      tier: 'local',
      objectives: [
        'Distinguish `git fetch`, `git pull`, and `git push -u origin <branch>` when synchronizing with GitHub.',
        'Follow professional Pull Request and data-engineering code review checklists (idempotency, schema contracts, secrets, cost).',
        'Format commits using Conventional Commits 1.0.0 (`feat:`, `fix:`, `docs:`, `feat!:`) and classify pipeline/schema changes under Semantic Versioning (`MAJOR.MINOR.PATCH`).',
        'Write concise, actionable pipeline `README.md` documentation and set up Git + GitHub CLI cleanly on macOS and Linux.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## From Solo Repo to Team Engineering System

Everything you practiced in Lessons 1 and 2 worked locally inside your laptop's \`.git/\` folder. Real data engineering happens across teams on hosted Git platforms like **GitHub** (or GitLab / Bitbucket), where **Pull Requests**, **Code Reviews**, **Conventional Commits**, **READMEs**, and **Semantic Versioning** keep pipelines reliable as teams scale from 2 engineers to 50.

### Local Setup: macOS & Linux (Free, Lightweight, $0 Cost)

Git and GitHub's free tier cost **$0** and use negligible RAM (< 50 MB)—running smoothly on an 8 GB Ryzen 3 Linux laptop and a 16 GB MacBook Air M5:

- **macOS (Apple Silicon & Intel):**
  \`\`\`bash
  brew install git gh
  git config --global init.defaultBranch main
  git config --global pull.rebase true
  \`\`\`
- **Linux (Ubuntu / Debian):**
  \`\`\`bash
  sudo apt update && sudo apt install -y git gh
  git config --global init.defaultBranch main
  git config --global pull.rebase true
  \`\`\`

---

## Remotes, Pull Requests & Code Review

A **remote** (usually named \`origin\`) is the URL of the shared repository hosted on GitHub.

- **\`git fetch origin\`:** Downloads new commits and branches from GitHub into your local \`.git/\` **without touching** your working files—100% safe to inspect first!
- **\`git pull\`:** Runs \`git fetch\` followed immediately by integrating (\`merge\` or \`rebase\`) into your current branch.
- **\`git push -u origin feat/add-schema-check\`:** Uploads your feature branch to GitHub and sets up upstream tracking (\`-u\`).

\`\`\`mermaid
flowchart LR
  DEV["1. Local Feature Branch (feat/add-coupon-col)"] -->|"git push -u origin ..."| PR["2. Open Pull Request on GitHub"]
  PR --> CI["3. Automated CI (lint + pytest + SQL checks)"]
  PR --> REV["4. Peer Code Review (Idempotency, Schema, Secrets)"]
  CI --> MERGE["5. Squash & Merge into protected main"]
  REV --> MERGE
  MERGE --> TAG["6. Annotated Release Tag (v1.1.0)"]
\`\`\`

### Inspect Before You Integrate (and Force-Push Safely)

Because \`fetch\` changes nothing in your working files, make it a habit before you rebase or merge, and look at what arrived:

\`\`\`bash
git fetch origin
git log --oneline HEAD..origin/main     # commits on main that you do not have yet
git diff --stat HEAD...origin/main      # files changed on main since your branch diverged
\`\`\`

The three-dot form (\`A...B\`) compares \`B\` against the **merge base** of the two, so you see only what the other side did, not your own work in reverse. If you then rebase your feature branch onto \`origin/main\`, your local history no longer matches the copy on GitHub and a plain \`git push\` is rejected. Use \`git push --force-with-lease\` rather than \`--force\`: it refuses to overwrite the remote branch if someone pushed to it since your last fetch, so you cannot silently destroy a teammate's commit. Both are for **your own feature branch only**, never for a shared \`main\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l3-q1',
              prompt:
                'How does `git fetch origin` differ from `git pull origin main`?',
              options: [
                '`git fetch` downloads remote commits/refs into `.git/` without modifying your working files or current branch, whereas `git pull` fetches AND immediately merges/rebases into your current branch',
                '`git fetch` pushes your local commits to GitHub',
                '`git pull` deletes `.gitignore` automatically',
                'There is no difference; they are exact aliases',
              ],
              answer: 0,
              explanation:
                '`git fetch` is completely non-destructive—it updates remote-tracking refs (`origin/main`) so you can inspect incoming changes (`git log HEAD..origin/main`) before integrating them.',
              tags: ['git-remotes'],
            },
          ],
        },
        {
          type: 'text',
          md: `### The Data Engineer's Code Review Checklist

Whether you are opening a Pull Request (keep PRs focused—ideally **< 300 lines changed**) or reviewing a teammate's PR, check these five data-specific risks before clicking **Approve**:

1. **Breaking Schema Contracts:** Did this PR rename or drop a column downstream BI dashboards depend on?
2. **Idempotency:** If this pipeline reruns twice for the same date (a backfill!), will it duplicate rows or safely overwrite/upsert?
3. **NULL & Edge Cases:** What happens when an API field is \`null\`, empty string \`""\`, or a CSV has 0 rows?
4. **Performance & Cost:** Did an innocent SQL \`SELECT *\` or O(N²) Python loop slip in that will spike warehouse bills or OOM?
5. **Security:** Are any API tokens, passwords, or customer PII hardcoded or logged in plaintext?

### Worked Review: Spot the Blockers in a Ten-Line Diff

A teammate "simplifies" the daily load. The PR is small, CI is green, and the author asks for a quick approval:

\`\`\`diff
--- a/sql/load_orders_daily.sql
+++ b/sql/load_orders_daily.sql
-INSERT INTO analytics.orders_raw (order_id, amt, created_at)
-SELECT order_id, amt, created_at
-FROM   staging.orders
-WHERE  created_at >= DATE '{{ ds }}' AND created_at < DATE '{{ ds }}' + 1;
+INSERT INTO analytics.orders_raw
+SELECT *
+FROM   staging.orders
+WHERE  created_at >= CURRENT_DATE - 1;
\`\`\`

Walk the five-point checklist and two real blockers appear. **Idempotency / backfill (checklist 2):** \`CURRENT_DATE - 1\` ties the load to the wall clock, so rerunning for last Tuesday is impossible, and a plain \`INSERT\` appends duplicates on any retry. **Schema contract (checklist 1):** \`INSERT\` with no column list plus \`SELECT *\` maps columns by position, so the day an upstream team adds or reorders a column the load either fails or writes values into the wrong fields. A good review comment names the risk, gives the evidence and proposes the fix ("restore the \`{{ ds }}\` window and replace the insert with delete-then-insert for that date in one transaction; list the columns explicitly"), rather than just writing "please revert". Green CI proved only that the SQL runs, which is exactly why these checks need a human.

`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l3-q5',
              prompt:
                'A PR changes a daily load from `WHERE created_at >= DATE \'{{ ds }}\' ...` with an explicit column list to `INSERT INTO analytics.orders_raw SELECT * FROM staging.orders WHERE created_at >= CURRENT_DATE - 1`. CI is green. Which TWO problems should block approval?',
              options: [
                '`CURRENT_DATE - 1` ties the load to the wall clock, so a rerun or backfill for another date is impossible, and a plain `INSERT` duplicates rows on retry',
                '`INSERT` without a column list plus `SELECT *` maps columns by position, so an added or reordered upstream column corrupts or breaks the load',
                'The SQL keywords are written in uppercase',
                'The diff is only a few lines long, so it cannot contain a real defect',
              ],
              answer: [0, 1],
              explanation:
                'The first two are the data-specific risks from the checklist: idempotency/backfill and schema-contract drift. Passing CI shows the statement runs, not that it is safe to rerun or robust to upstream changes. Keyword case is a style nit, and small diffs are often the riskiest because they get rubber-stamped.',
              tags: ['code-review', 'git-remotes'],
            },
          ],
        },
        {
          type: 'text',
          md: `---

## Conventional Commits 1.0.0 & Semantic Versioning 2.0.0

Vague commit histories (\`update\`, \`fix stuff\`, \`final\`) make debugging and automated release notes impossible. **Conventional Commits** enforce a tiny, machine-readable structure:

\`\`\`text
<type>[optional scope]: <short imperative description>

[optional body explaining WHY]

[optional footer: BREAKING CHANGE: ...]
\`\`\`

| Type | Meaning | SemVer Impact | Example |
| :--- | :--- | :--- | :--- |
| **\`fix:\`** | Bug fix without changing external contract | **PATCH** (\`1.0.0 → 1.0.1\`) | \`fix(dedup): handle duplicate webhook IDs\` |
| **\`feat:\`** | Backward-compatible new capability or nullable column | **MINOR** (\`1.0.1 → 1.1.0\`) | \`feat(orders): add nullable coupon_code column\` |
| **\`feat!:\`** or \`BREAKING CHANGE:\` | Incompatible contract/schema change | **MAJOR** (\`1.1.0 → 2.0.0\`) | \`feat(orders)!: rename total_amt to gross_usd\` |
| **\`docs:\` / \`test:\` / \`refactor:\` / \`chore:\`** | Docs, tests, internal cleanup, tooling | None (internal) | \`docs: add overnight triage runbook\` |

### Applying SemVer (\`MAJOR.MINOR.PATCH\`) to Data Schemas & Pipelines

When Northstar Commerce publishes its \`orders\` data pipeline package (or table schema contract):
- **\`PATCH\` (1.2.0 → 1.2.1):** Fixed an off-by-one retry bug or sped up a SQL join; output schema and semantics are unchanged.
- **\`MINOR\` (1.2.1 → 1.3.0):** Added a **new optional/nullable column** (\`coupon_code\`) or a new optional CLI flag. Existing downstream consumers keep working untouched!
- **\`MAJOR\` (1.3.0 → 2.0.0):** **Dropped or renamed a column**, changed a column type incompatibly (\`INT → TEXT\`), or changed grain from 1 row per order to 1 row per line item. Downstream dashboards WILL break unless migrated!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l3-q3',
              prompt:
                'Adding a brand-new **nullable** column `coupon_code` to an analytical table without changing or removing existing columns corresponds to which SemVer bump from `v2.1.0`?',
              options: [
                'PATCH (`v2.1.1`)',
                'MINOR (`v2.2.0`)',
                'MAJOR (`v3.0.0`)',
                'No version change allowed',
              ],
              answer: 1,
              explanation:
                'Adding a backward-compatible new capability (like an optional/nullable column) increments the **MINOR** version (`2.1.0 → 2.2.0`) and uses the `feat:` Conventional Commit type.',
              tags: ['semver', 'conventional-commits'],
            },
          ],
        },
        {
          type: 'text',
          md: `On a real Git host, mark releases with an **annotated tag** (never a bare lightweight tag for production releases):
\`\`\`bash
git tag -a v1.3.0 -m "Release v1.3.0: add nullable coupon_code column"
git push origin v1.3.0
\`\`\`

### Renaming a Column Without a Flag Day: Expand, Migrate, Contract

A MAJOR version tells consumers "this will break you", but mature teams still avoid breaking everyone on the same morning. The standard pattern splits one risky rename into three safe releases:

\`\`\`sql
-- 1. EXPAND (v1.4.0, feat:)  new name appears next to the old one; nothing breaks
ALTER TABLE analytics.orders ADD COLUMN order_total_usd NUMERIC(12,2);
UPDATE analytics.orders SET order_total_usd = amt WHERE order_total_usd IS NULL;

-- 2. MIGRATE (no release)  consumers move their queries; announce a removal date
-- 3. CONTRACT (v2.0.0, feat!:)  only after nobody reads the old name
ALTER TABLE analytics.orders DROP COLUMN amt;
\`\`\`

The MAJOR bump still happens, but only when the removal is real, and by then the owners of the dashboards have had weeks to move. How do you know nobody reads \`amt\`? Query logs and lineage tools list the readers of a column; "I did not see any complaints" is not evidence.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m4-l3-q2',
              prompt:
                'Northstar Commerce’s `orders_pipeline` is at version `v1.4.2`. You **rename** an existing warehouse output column from `amt` to `order_total_usd`, which will break downstream BI queries until updated. Under Semantic Versioning 2.0.0 and Conventional Commits, what version bump and commit header apply?',
              options: [
                '`v1.4.3` with `fix: rename amt column`',
                '`v1.5.0` with `feat: rename amt column`',
                '`v2.0.0` with `feat(orders)!: rename amt to order_total_usd`',
                '`v1.4.2` with `chore: rename column`',
              ],
              answer: 2,
              explanation:
                'Renaming or dropping a published column is a **breaking change** to downstream consumers—requiring a **MAJOR** bump (`1.4.2 → 2.0.0`) and `!` (or `BREAKING CHANGE:` footer) in Conventional Commits.',
              tags: ['semver', 'conventional-commits'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Writing a Pipeline \`README.md\` That Your Future Self Loves

Every pipeline repository—including your portfolio projects—needs a crisp \`README.md\` answering six questions in under 2 minutes:
1. **What it does & why** (1 paragraph + Mermaid architecture diagram)
2. **Inputs & Output Contract** (source API/tables, destination tables, key schema columns)
3. **Prerequisites & Setup** (exact macOS + Linux setup commands, required \`.env.example\` variables)
4. **How to Run & Test** (copy-pasteable commands)
5. **Schedule & Ownership** (cron expression / Airflow DAG name + team channel)
6. **Troubleshooting / Runbook** (common failures like \`429\` or exit \`137\` and how to backfill safely)

### Worked Example: Production Data-Pipeline \`README.md\` Skeleton

Use this reusable template on every capstone and workplace pipeline you build:

\`\`\`markdown
# Northstar Orders Ingestion Pipeline

Extracts daily orders from the storefront REST API, validates schemas, and loads
idempotent daily partitions into \`analytics.orders_raw\`.

## Inputs & Outputs
- **Source:** \`GET https://api.northstar.example/v1/orders\` (cursor paginated)
- **Target:** \`analytics.orders_raw\` (partitioned by \`order_date\`)
- **Contract Version:** \`v1.3.0\` (see \`CHANGELOG.md\`)

## Local Setup (macOS & Linux)
1. Copy \`.env.example\` to \`.env\` and populate \`NORTHSTAR_API_TOKEN\`.
2. Install dependencies (\`uv sync\`).

## Run & Test
- Run for a single date: \`uv run python -m ingest --date 2026-11-15\`
- Run test suite: \`uv run pytest -q\`

## Schedule & On-Call Runbook
- **Schedule:** \`0 6 * * *\` (06:00 UTC daily via Airflow DAG \`orders_daily_ingest\`)
- **HTTP 429:** Automatic exponential backoff up to 5 attempts; safe to rerun idempotently.
- **Exit 137 (OOM):** Lower \`BATCH_SIZE\` env var from \`5000\` to \`1000\`.
\`\`\`

### SemVer Decision Matrix for Real Data Engineering Changes

When unsure whether a PR warrants a \`PATCH\`, \`MINOR\`, or \`MAJOR\` release, check this table:

| Change Made in Pull Request | SemVer Level | Conventional Commit Header | Why? |
| :--- | :--- | :--- | :--- |
| Fix duplicate rows when webhook fires twice | **PATCH** (\`1.2.0 → 1.2.1\`) | \`fix(orders): deduplicate retried order_id\` | Output schema & contract unchanged; corrects bug |
| Add new nullable column \`coupon_code\` | **MINOR** (\`1.2.1 → 1.3.0\`) | \`feat(orders): add nullable coupon_code\` | Existing queries continue working; new capability added |
| Rename \`amt\` to \`gross_usd\` or drop \`legacy_id\` | **MAJOR** (\`1.3.0 → 2.0.0\`) | \`feat(orders)!: rename amt to gross_usd\` | Breaks downstream SQL & BI dashboards until migrated |
| Change \`order_id\` from \`INTEGER\` to \`UUID\` string | **MAJOR** (\`2.0.0 → 3.0.0\`) | \`refactor(orders)!: migrate order_id to UUID\` | Incompatible type change breaks downstream joins |
| Update \`README.md\` or refactor internal helper | **None** | \`docs:\` / \`refactor:\` / \`chore:\` | Zero user-facing contract impact |

### Writing High-Signal Pull Request Descriptions
Never open an empty PR with title \`updates\`. A 10-line PR description covering **What changed**, **Why**, **Schema/Backfill impact**, and **How it was verified** cuts review turnaround from 2 days to 15 minutes—and builds immediate credibility with senior engineers!

\`\`\`markdown
## What
Add nullable \`coupon_code\` to \`analytics.orders_raw\` (feat, releases as v1.3.0).

## Why
Marketing needs coupon attribution for the Q4 campaign report (ticket DATA-212).

## Schema / backfill impact
Additive only; existing queries are unaffected. Backfill from 2026-10-01 fills the new column (about 2 minutes).

## How verified
\`uv run pytest -q\` (42 passed). Ran the load twice for 2026-11-14: row count identical (18,204) both times.
\`\`\`
`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Commit `.env.example`, Never `.env`!',
          md: `Because \`.env\` is listed in \`.gitignore\`, teammates cloning your repo won't know which environment variables the pipeline requires. Commit a placeholder template called **\`.env.example\`** (e.g., \`NORTHSTAR_API_TOKEN=your_token_here\`) and document \`cp .env.example .env\` in your \`README.md\`!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m4-l3-q4',
              prompt:
                'Committing a `.env.example` template with placeholder keys (while keeping the real `.env` in `.gitignore`) is a recommended practice for documenting required pipeline configuration.',
              answer: true,
              explanation:
                'True! `.env.example` documents every required variable name safely with dummy placeholders so teammates can run `cp .env.example .env` without leaking real secrets.',
              tags: ['documentation', 'git-gitignore'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m4-l3-ex1',
            title: 'Author a Pipeline README, Conventional Commits & SemVer Bump',
            difficulty: 'beginner',
            tags: ['conventional-commits', 'semver', 'documentation'],
            xp: 75,
            cwd: '/home/learner/orders-release',
            fs: {
              '/home/learner/orders-release/VERSION': '1.0.0\n',
              '/home/learner/orders-release/schema.sql': 'CREATE TABLE orders (order_id TEXT, amount NUMERIC);\n',
            },
            prompt: `Practice Conventional Commits, pipeline documentation, and Semantic Versioning inside \`/home/learner/orders-release\`:

1. Initialize Git (\`git init\`), stage \`VERSION\` and \`schema.sql\`, and create the baseline commit: \`chore: import v1.0.0 orders schema\`.
2. Create \`README.md\` containing at least the headings \`## Setup\` and \`## Usage\`, and commit it using the Conventional Commit message \`docs: add pipeline readme and runbook\`.
3. Add a backward-compatible nullable column line \`-- added nullable coupon_code\` to \`schema.sql\`, bump \`VERSION\` from \`1.0.0\` to \`1.1.0\` (MINOR bump!), stage both files, and commit with \`feat(schema): add nullable coupon_code column\`.
4. Run \`git log --oneline\` to verify all three Conventional Commits.`,
            starter: `# Record baseline commit, add README.md (docs:), and bump MINOR version to 1.1.0 (feat:)
`,
            hints: [
              'Baseline commit: `git init`, `git add VERSION schema.sql`, `git commit -m "chore: import v1.0.0 orders schema"`.',
              'Write `README.md` with `echo "# Orders Pipeline" > README.md`, `echo "## Setup" >> README.md`, `echo "## Usage" >> README.md`, then `git add README.md` and `git commit -m "docs: add pipeline readme and runbook"`.',
              'Update `schema.sql` (`echo "-- added nullable coupon_code" >> schema.sql`) and overwrite `VERSION` with `echo "1.1.0" > VERSION`.',
              'Stage and commit: `git add schema.sql VERSION`, `git commit -m "feat(schema): add nullable coupon_code column"`, then inspect `git log --oneline`.',
            ],
            solution: `git init
git add VERSION schema.sql
git commit -m "chore: import v1.0.0 orders schema"
echo "# Orders Pipeline" > README.md
echo "## Setup" >> README.md
echo "Copy .env.example to .env before running." >> README.md
echo "## Usage" >> README.md
echo "Run daily ingestion at 06:00 UTC." >> README.md
git add README.md
git commit -m "docs: add pipeline readme and runbook"
echo "-- added nullable coupon_code" >> schema.sql
echo "1.1.0" > VERSION
git add schema.sql VERSION
git commit -m "feat(schema): add nullable coupon_code column"
git log --oneline`,
            solutionExplanation: `Notice how each commit has one clear purpose and follows Conventional Commits: \`chore:\` for initial import, \`docs:\` for the pipeline README (zero version bump), and \`feat(schema):\` paired with a **MINOR** SemVer bump (\`1.0.0 → 1.1.0\`) for the backward-compatible nullable column addition.`,
            checks: [
              { type: 'fileExists', name: 'README.md created', path: '/home/learner/orders-release/README.md' },
              {
                type: 'fileContains',
                name: 'README.md documents ## Setup',
                path: '/home/learner/orders-release/README.md',
                text: '## Setup',
              },
              {
                type: 'fileContains',
                name: 'README.md documents ## Usage',
                path: '/home/learner/orders-release/README.md',
                text: '## Usage',
              },
              {
                type: 'fileContains',
                name: 'VERSION bumped to 1.1.0 (MINOR)',
                path: '/home/learner/orders-release/VERSION',
                text: '1.1.0',
              },
              {
                type: 'outputContains',
                name: 'git log records docs Conventional Commit',
                text: 'docs: add pipeline readme and runbook',
              },
              {
                type: 'outputContains',
                name: 'git log records feat(schema) Conventional Commit',
                text: 'feat(schema): add nullable coupon_code column',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Opening massive 1,500-line Pull Requests mixing refactoring, schema changes, and formatting edits—making thorough code review impossible.',
        'Treating a column rename or column deletion as a PATCH or MINOR release instead of a breaking MAJOR SemVer bump.',
        'Shipping a pipeline repository with an empty `README.md` and no `.env.example`, forcing every teammate to reverse-engineer setup.',
        'Using `git pull` blindly without checking `git status` or `git fetch` first when uncommitted work is sitting in the working tree.',
      ],
      troubleshooting: [
        {
          problem: '`git push` fails with `[rejected] (fetch first)` because a teammate merged another PR to `main`.',
          fix: 'Run `git pull --rebase origin main` to fetch their commits and replay yours cleanly on top, verify tests pass, then `git push`.',
        },
        {
          problem: 'After rebasing my feature branch, `git push` is rejected with `non-fast-forward` even though nobody else touched it.',
          fix: 'Rebasing rewrote your commits, so your history legitimately differs from the remote copy. Run `git fetch` and confirm nobody else pushed to the branch, then `git push --force-with-lease` (never plain `--force`, and never on a shared `main`).',
        },
        {
          problem: 'I accidentally typed a typo in my last unpushed commit message.',
          fix: 'Run `git commit --amend -m "feat: corrected message"` (only on unpushed local commits!).',
        },
      ],
      references: [
        {
          title: 'Conventional Commits 1.0.0 Specification',
          url: 'https://www.conventionalcommits.org/en/v1.0.0/',
          publisher: 'Conventional Commits Working Group',
        },
        {
          title: 'Semantic Versioning 2.0.0 Specification',
          url: 'https://semver.org/',
          publisher: 'SemVer.org',
        },
        {
          title: 'GitHub Docs — Pull Requests Reference',
          url: 'https://docs.github.com/en/pull-requests/reference/pull-requests',
          publisher: 'GitHub',
        },
        {
          title: 'Git Reference Manual — git-push(1) (--force-with-lease)',
          url: 'https://git-scm.com/docs/git-push',
          publisher: 'Git Project',
        },
        {
          title: 'Git Reference Manual — git-diff(1) (two-dot vs. three-dot ranges)',
          url: 'https://git-scm.com/docs/git-diff',
          publisher: 'Git Project',
        },
      ],
    },
  ],

  /* ================================================================== */
  /* MODULE 4 QUIZ (12 mixed questions)                                  */
  /* ================================================================== */
  quiz: [
    {
      kind: 'mcq',
      id: 'p1-m4-q1',
      prompt: 'Which Git object type maps filenames and file modes to blob hashes (acting like a directory snapshot)?',
      options: ['Blob', 'Tree', 'Commit', 'Reflog'],
      answer: 1,
      explanation:
        'A **Tree** maps filenames and modes to Blobs and child Trees. Blobs hold raw file bytes; Commits point to a root Tree plus parents and metadata.',
      tags: ['git-internals'],
    },
    {
      kind: 'mcq',
      id: 'p1-m4-q2',
      prompt: 'What are Git’s **Three Trees**?',
      options: [
        'Local, Remote, and Cloud',
        'Working Directory, Staging Area (Index), and Commit History (HEAD)',
        'Main, Develop, and Hotfix',
        'Stdin, Stdout, and Stderr',
      ],
      answer: 1,
      explanation:
        'Git manages files across the Working Directory (editable files on disk), Staging Area / Index (next commit snapshot), and Commit History (`HEAD`).',
      tags: ['git-staging'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m4-q3',
      prompt:
        'Adding `.env` to `.gitignore` automatically erases an `.env` file that was already committed three commits ago.',
      answer: false,
      explanation:
        'False! `.gitignore` only ignores untracked files. An already-committed `.env` stays tracked AND remains in Git history—you must untrack it (`git rm --cached .env`) and immediately rotate every leaked credential.',
      tags: ['git-gitignore'],
    },
    {
      kind: 'mcq',
      id: 'p1-m4-q4',
      prompt: 'You accidentally staged `debug.log` with `git add`. Which command removes it from the Staging Area **without deleting your local copy**?',
      options: [
        '`rm -f debug.log`',
        '`git restore --staged debug.log`',
        '`git restore debug.log`',
        '`git commit -m "undo"`',
      ],
      answer: 1,
      explanation:
        '`git restore --staged <file>` unstages a file safely while leaving the working-directory file untouched.',
      tags: ['git-staging'],
    },
    {
      kind: 'fill',
      id: 'p1-m4-q5',
      prompt:
        'In a merge conflict, lines between `<<<<<<< HEAD` and `=======` come from your current branch, while lines between `=======` and `___` come from the incoming branch.',
      answers: [['>>>>>>>', '>>>>>>> branch']],
      explanation:
        'Git marks the end of the incoming branch’s block with seven `>` characters followed by the incoming branch or commit name (`>>>>>>>`).',
      tags: ['git-conflicts'],
    },
    {
      kind: 'mcq',
      id: 'p1-m4-q6',
      prompt: 'When does Git perform a **fast-forward merge** instead of creating a 3-way merge commit?',
      options: [
        'When both branches have diverged with conflicting edits',
        'When the target branch (`main`) has received no new commits since the feature branch diverged, so Git simply advances the branch pointer',
        'Only when `--force` is passed',
        'Only on macOS',
      ],
      answer: 1,
      explanation:
        'If `main` is a direct ancestor of your feature branch with zero intervening commits, Git simply moves the `main` ref forward—no merge commit needed.',
      tags: ['git-merging'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m4-q7',
      prompt:
        'Running `git rebase` on commits that have already been pushed to a shared `main` branch is safe and recommended for keeping shared history tidy.',
      answer: false,
      explanation:
        'False! That violates the Golden Rule of Rebasing: rebasing rewrites commit SHAs and breaks everyone else’s synchronized repository. Only rebase local/unpushed branches.',
      tags: ['git-rebasing'],
    },
    {
      kind: 'mcq',
      id: 'p1-m4-q8',
      prompt: 'Which interactive rebase action combines a commit into the previous commit **and discards** the squashed commit’s redundant message?',
      options: ['pick', 'reword', 'fixup', 'drop'],
      answer: 2,
      explanation:
        '`fixup` merges changes into the preceding commit while discarding the redundant commit message (unlike `squash`, which lets you combine both messages, or `drop`, which deletes the changes completely).',
      tags: ['git-rebasing'],
    },
    {
      kind: 'mcq',
      id: 'p1-m4-q9',
      prompt: 'Which Git command downloads updates from `origin` without modifying your working directory or local branches?',
      options: ['`git pull`', '`git fetch`', '`git push`', '`git merge`'],
      answer: 1,
      explanation:
        '`git fetch` safely updates remote-tracking references (`origin/main`) without touching your checked-out working tree.',
      tags: ['git-remotes'],
    },
    {
      kind: 'mcq',
      id: 'p1-m4-q10',
      prompt: 'Under Semantic Versioning (`MAJOR.MINOR.PATCH`), fixing a deduplication bug in an ETL script without changing any table columns or contracts warrants which version bump from `v1.2.3`?',
      options: ['`v2.0.0` (MAJOR)', '`v1.3.0` (MINOR)', '`v1.2.4` (PATCH)', '`v1.2.3` (no change)'],
      answer: 2,
      explanation:
        'Backward-compatible bug fixes that preserve external contracts increment the **PATCH** version (`1.2.3 → 1.2.4`) and pair with the `fix:` Conventional Commit type.',
      tags: ['semver'],
    },
    {
      kind: 'fill',
      id: 'p1-m4-q11',
      prompt:
        'In Conventional Commits 1.0.0, appending a `___` character right before the colon (as in `feat(orders)!: drop legacy_id`) signals a breaking change that triggers a MAJOR SemVer bump.',
      answers: [['!']],
      explanation:
        'Adding `!` after the type/scope (e.g., `feat!:` or `refactor(api)!:`)—or including a `BREAKING CHANGE:` footer—explicitly marks an incompatible breaking release.',
      tags: ['conventional-commits', 'semver'],
    },
    {
      kind: 'mcq',
      id: 'p1-m4-q12',
      prompt: 'During a data engineering code review of a teammate’s ingestion Pull Request, which check catches the highest-impact operational bug?',
      options: [
        'Checking whether they use tabs vs. spaces by hand',
        'Verifying idempotency on reruns/backfills, backward-compatible schema changes, NULL edge cases, and absence of hardcoded secrets',
        'Insisting they commit the 2 GB raw sample CSV so everyone can inspect it in GitHub',
        'Disabling CI checks so the PR merges faster',
      ],
      answer: 1,
      explanation:
        'High-value data engineering reviews protect production contracts: idempotent reruns, safe schema evolution, edge-case NULL handling, query/memory efficiency, and zero committed secrets or raw dumps.',
      tags: ['code-review'],
    },
  ],

  /* ================================================================== */
  /* MODULE 4 CAPSTONE PRACTICAL ASSIGNMENT (Bash Log Script + Git!)     */
  /* ================================================================== */
  assignment: {
    title: 'Phase 1 Practical Capstone: Version-Controlled Log-Analysis Script & Clean Git History',
    md: `### Scenario
This capstone practical assignment combines **Module 3 (Unix Pipelines & Strict-Mode Bash Scripting)** and **Module 4 (Git Hygiene, Branching, Merging, Conventional Commits & Documentation)** into one realistic deliverable for **Northstar Commerce**.

Inside \`/home/learner/northstar-audit\`, you are given:
- \`data/api_events.log\` — space-separated operational log (\`timestamp level service detail\`)
- \`.env\` — local API secret that **MUST NEVER** be committed to Git!

### Requirements
1. **Initialize Git & Protect Secrets:** Run \`git init\` and create \`.gitignore\` ignoring \`.env\` and \`reports/\`.
2. **Build the Strict-Mode Log-Analysis Script:** Create \`scripts/analyze_api.sh\` starting with \`#!/usr/bin/env bash\` and \`set -euo pipefail\`. The script must:
   - Create \`/home/learner/northstar-audit/reports\` with \`mkdir -p\`.
   - Extract all \`ERROR\` lines from \`/home/learner/northstar-audit/data/api_events.log\` into \`/home/learner/northstar-audit/reports/errors.log\`.
   - Count errors per service (column 3) sorted highest first (\`cut -d" " -f3 ... | sort | uniq -c | sort -rn\`) into \`/home/learner/northstar-audit/reports/error_summary.txt\`.
   - Mark \`scripts/analyze_api.sh\` executable with \`chmod 755\` (\`rwxr-xr-x\`).
3. **First Conventional Commit on \`main\`:** Stage \`.gitignore\` and \`scripts/analyze_api.sh\` (NOT \`.env\`!) and commit with \`feat: add api log analysis script\`.
4. **Feature Branch & Merge for Documentation:** Create branch \`docs/add-runbook\`, write \`README.md\` with \`## Usage\` documenting how to run \`scripts/analyze_api.sh\`, commit with \`docs: add log analysis runbook\`, switch back to \`main\`, and merge \`docs/add-runbook\` into \`main\`.
5. **Execute & Verify:** Run \`bash scripts/analyze_api.sh\` to generate the ignored \`reports/\` outputs and run \`git log --oneline\` to verify your clean Conventional Commit history!`,
    exercise: {
      kind: 'cli',
      id: 'p1-m4-assign-ex',
      title: 'Build a Strict-Mode Log Analyzer & Ship Clean Git History',
      difficulty: 'intermediate',
      tags: ['bash-scripting', 'bash-strict-mode', 'cli-pipes', 'git-branching', 'conventional-commits', 'git-gitignore'],
      xp: 150,
      cwd: '/home/learner/northstar-audit',
      fs: {
        '/home/learner/northstar-audit/data/api_events.log': [
          '2026-11-17T04:00:01Z INFO orders sync_started',
          '2026-11-17T04:00:05Z ERROR payments status_502_bad_gateway',
          '2026-11-17T04:00:08Z ERROR orders status_429_rate_limit',
          '2026-11-17T04:00:12Z WARN shipping slow_response',
          '2026-11-17T04:00:15Z ERROR payments status_503_unavailable',
          '2026-11-17T04:00:19Z ERROR payments status_502_bad_gateway',
          '2026-11-17T04:00:25Z INFO orders sync_finished',
        ].join('\n') + '\n',
        '/home/learner/northstar-audit/.env': 'NORTHSTAR_SECRET_KEY=do_not_commit_me\n',
      },
      prompt: `Work inside \`/home/learner/northstar-audit\` to complete all five capstone milestones:

1. \`git init\` and create \`.gitignore\` ignoring \`.env\` and \`reports/\`.
2. Create \`scripts/analyze_api.sh\` (\`#!/usr/bin/env bash\` + \`set -euo pipefail\`, \`chmod 755\`) that creates \`reports/\`, writes all \`ERROR\` lines from \`data/api_events.log\` into \`reports/errors.log\`, and writes per-service error counts (column 3, sorted descending) into \`reports/error_summary.txt\`.
3. Commit \`.gitignore\` and \`scripts/analyze_api.sh\` on \`main\` with \`feat: add api log analysis script\`.
4. Create branch \`docs/add-runbook\`, add \`README.md\` (including \`## Usage\`), commit with \`docs: add log analysis runbook\`, switch back to \`main\`, and merge \`docs/add-runbook\`.
5. Run \`bash scripts/analyze_api.sh\`, inspect \`reports/error_summary.txt\`, and run \`git log --oneline\`.`,
      starter: `# Complete the Phase 1 Capstone: Git hygiene + strict Bash log script + feature branch merge
`,
      hints: [
        'Start with `git init`, `echo ".env" > .gitignore`, `echo "reports/" >> .gitignore`, and `mkdir -p scripts`.',
        'Write `scripts/analyze_api.sh` line-by-line with single-quoted `echo`: shebang, `set -euo pipefail`, `mkdir -p /home/learner/northstar-audit/reports`, `grep "ERROR" /home/learner/northstar-audit/data/api_events.log > /home/learner/northstar-audit/reports/errors.log`, and `cut -d" " -f3 /home/learner/northstar-audit/reports/errors.log | sort | uniq -c | sort -rn > /home/learner/northstar-audit/reports/error_summary.txt`.',
        'Run `chmod 755 scripts/analyze_api.sh`, then `git add .gitignore scripts/analyze_api.sh` and `git commit -m "feat: add api log analysis script"`.',
        'Branch for docs: `git switch -c docs/add-runbook`, write `README.md` with `## Usage`, `git add README.md`, `git commit -m "docs: add log analysis runbook"`, `git switch main`, `git merge docs/add-runbook`, then run `bash scripts/analyze_api.sh` and `git log --oneline`.',
      ],
      solution: `git init
echo ".env" > .gitignore
echo "reports/" >> .gitignore
mkdir -p scripts
echo '#!/usr/bin/env bash' > scripts/analyze_api.sh
echo 'set -euo pipefail' >> scripts/analyze_api.sh
echo 'mkdir -p /home/learner/northstar-audit/reports' >> scripts/analyze_api.sh
echo 'grep "ERROR" /home/learner/northstar-audit/data/api_events.log > /home/learner/northstar-audit/reports/errors.log' >> scripts/analyze_api.sh
echo 'cut -d" " -f3 /home/learner/northstar-audit/reports/errors.log | sort | uniq -c | sort -rn > /home/learner/northstar-audit/reports/error_summary.txt' >> scripts/analyze_api.sh
chmod 755 scripts/analyze_api.sh
git add .gitignore scripts/analyze_api.sh
git commit -m "feat: add api log analysis script"
git switch -c docs/add-runbook
echo "# Northstar API Log Auditor" > README.md
echo "## Usage" >> README.md
echo "Run: bash scripts/analyze_api.sh" >> README.md
git add README.md
git commit -m "docs: add log analysis runbook"
git switch main
git merge docs/add-runbook
bash scripts/analyze_api.sh
cat reports/error_summary.txt
git log --oneline`,
      solutionExplanation: `This capstone ties together the entire foundation layer:
- **Security & Git Hygiene:** \`.env\` and generated \`reports/\` are ignored by \`.gitignore\`.
- **Production Bash & Streaming CLI:** \`scripts/analyze_api.sh\` enforces \`set -euo pipefail\`, carries mode \`755\`, and streams \`api_events.log\` through \`grep\` → \`cut\` → \`sort\` → \`uniq -c\` → \`sort -rn\` to surface \`3 payments\` and \`1 orders\` errors cleanly.
- **Team Git Workflow:** Documentation was developed on a dedicated \`docs/add-runbook\` branch, committed with Conventional Commits, and merged cleanly back into \`main\`.`,
      checks: [
        { type: 'fileExists', name: '.gitignore exists', path: '/home/learner/northstar-audit/.gitignore' },
        { type: 'fileContains', name: '.gitignore protects .env', path: '/home/learner/northstar-audit/.gitignore', text: '.env' },
        { type: 'fileContains', name: '.gitignore ignores reports/', path: '/home/learner/northstar-audit/.gitignore', text: 'reports/' },
        { type: 'fileExists', name: 'scripts/analyze_api.sh exists', path: '/home/learner/northstar-audit/scripts/analyze_api.sh' },
        {
          type: 'fileContains',
          name: 'analyze_api.sh uses set -euo pipefail',
          path: '/home/learner/northstar-audit/scripts/analyze_api.sh',
          text: 'set -euo pipefail',
        },
        {
          type: 'mode',
          name: 'analyze_api.sh is executable rwxr-xr-x (755)',
          path: '/home/learner/northstar-audit/scripts/analyze_api.sh',
          mode: 'rwxr-xr-x',
        },
        {
          type: 'fileExists',
          name: 'docs/add-runbook branch created',
          path: '/home/learner/northstar-audit/.git/refs/heads/docs/add-runbook',
        },
        {
          type: 'fileContains',
          name: 'HEAD returned to main branch',
          path: '/home/learner/northstar-audit/.git/HEAD',
          text: 'refs/heads/main',
        },
        {
          type: 'fileContains',
          name: 'README.md merged onto main with ## Usage',
          path: '/home/learner/northstar-audit/README.md',
          text: '## Usage',
        },
        {
          type: 'fileContains',
          name: 'reports/error_summary.txt shows 3 payments errors',
          path: '/home/learner/northstar-audit/reports/error_summary.txt',
          text: '3 payments',
        },
        {
          type: 'fileContains',
          name: 'reports/error_summary.txt shows 1 orders error',
          path: '/home/learner/northstar-audit/reports/error_summary.txt',
          text: '1 orders',
        },
        {
          type: 'outputContains',
          name: 'git log confirms feat Conventional Commit',
          text: 'feat: add api log analysis script',
        },
        {
          type: 'outputContains',
          name: 'git log confirms docs Conventional Commit',
          text: 'docs: add log analysis runbook',
        },
      ],
    },
  },
};
