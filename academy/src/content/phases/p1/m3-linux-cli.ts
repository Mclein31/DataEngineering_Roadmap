import type { Module } from '../../types';

export const module3LinuxCli: Module = {
  id: 'p1-m3-linux-cli',
  title: 'Linux, macOS POSIX & the Command Line',
  summary:
    'Operate confidently in Unix shells: master filesystem permissions, process signals, environment variables, zero-RAM streaming pipelines with grep/sed/awk, strict-mode Bash scripting, and cron/launchd scheduling.',
  objectives: [
    'Navigate POSIX filesystems, organize data directories, and enforce least-privilege octal permissions (`755`, `750`, `644`, `600`).',
    'Manage running processes and signals (`SIGTERM` vs. `SIGKILL`), configure `$PATH` and environment variables, and install tools cleanly via `apt` (Linux) and Homebrew (macOS).',
    'Inspect, clean, filter, and aggregate multi-gigabyte log and CSV files directly in the terminal using standard streams, pipes, `grep`, `cut`, `sort`, `uniq`, `sed`, and `awk`.',
    'Author resilient Bash scripts using `set -euo pipefail`, proper quoting, exit codes, and `trap` cleanup, and automate recurring runs with cron expressions and `launchd`.',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1                                                            */
    /* ================================================================== */
    {
      id: 'p1-m3-l1-filesystem-navigation-permissions',
      title: 'Filesystem Hierarchy, Navigation & POSIX Permissions',
      summary:
        'Navigate Linux and macOS directory trees effortlessly and lock down scripts, datasets, and secrets using POSIX octal permissions.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Explain standard POSIX root directories (`/`, `/etc`, `/var/log`, `/tmp`, `/dev/null`, `/home` vs. `/Users`).',
        'Use absolute and relative paths with `pwd`, `cd`, `ls`, `mkdir -p`, `cp`, `mv`, `rm`, `find`, `head`, `tail`, and `wc`.',
        'Calculate POSIX octal permissions (`4=r`, `2=w`, `1=x`) for owner, group, and others without consulting a chart.',
        'Explain file ownership (`chown`/`chgrp`) and why directory execute (`x`) permissions matter.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why the Command Line Is the Data Engineer's Universal Workbench

Almost every production data system on Earth—Docker containers, AWS/GCP virtual machines, Kubernetes pods, Airflow workers, Spark clusters, and GitHub Actions runners—runs **Linux**. Meanwhile, macOS is a certified **POSIX** (Unix-family) operating system sharing the same core shell utilities, filesystem semantics, and permissions model.

Graphical file managers cannot inspect a 4 GB CSV on a remote headless server, cannot chain five transformations reproducibly, and cannot be committed into version control. Mastering the POSIX command line lets you work seamlessly across your **MacBook Air (Zsh/Bash)**, your **Linux laptop (Bash)**, and every production server you will ever touch.

### When NOT to Stay in Raw Shell File Commands

For moving files, inspecting headers, verifying row counts, and tightening permissions, shell tools are unbeatable. Once logic requires nested JSON parsing, multi-table joins, or typed schema validation, switch to Python or SQL (Phases 2 & 3).

---

## The POSIX Filesystem Hierarchy

Unlike Windows drive letters (\`C:\\\`, \`D:\\\`), Unix systems mount every disk and folder under a single tree rooted at **\`/\`** (the **root directory**):

\`\`\`mermaid
flowchart TD
  ROOT["/ (Filesystem Root)"] --> BIN["/bin & /usr/bin (Core executables: ls, grep, python3)"]
  ROOT --> ETC["/etc (System config files: hosts, crontab)"]
  ROOT --> HOME["/home/learner (Linux) or /Users/name (macOS)"]
  ROOT --> VAR["/var/log (System & service log files)"]
  ROOT --> TMP["/tmp (Temporary scratch files — cleared on reboot)"]
  ROOT --> DEV["/dev/null (The black hole that discards unwanted output)"]
\`\`\`

### Absolute vs. Relative Paths & Dotfiles
- **Absolute path:** Starts with \`/\` (e.g., \`/home/learner/data/orders.csv\`). Means the exact same location no matter what directory you are currently in—**always prefer absolute paths inside cron jobs and production scripts!**
- **Relative path:** Interpreted relative to your current working directory (\`pwd\`):
  - \`.\` = current directory
  - \`..\` = parent directory
  - \`~\` = your home directory (\`/home/learner\` on Linux, \`/Users/<you>\` on macOS)
- **Hidden files (dotfiles):** Any filename beginning with \`.\` (like \`.env\`, \`.gitignore\`, \`.zshrc\`) is hidden from plain \`ls\`; reveal them with \`ls -la\`.

### Essential File Navigation & Inspection Commands

| Command | Purpose | Data Engineering Example |
| :--- | :--- | :--- |
| \`pwd\` | Print current working directory | Confirm where a script is running |
| \`cd <dir>\` | Change directory (\`cd -\` jumps to previous dir) | \`cd /home/learner/data\` |
| \`ls -lah\` | List all files (including dotfiles), long format, human sizes | Inspect file sizes and permissions |
| \`mkdir -p a/b/c\` | Create nested directories without failing if they exist | Build \`raw/2026/11/15\` landing folders |
| \`cp -r src dst\` | Copy files (or directories with \`-r\`) | Back up config before editing |
| \`mv old new\` | Move or rename files atomically on the same filesystem | Promote staged CSV to \`processed/\` |
| \`rm file\` / \`rm -rf dir\` | Permanently delete (no Recycle Bin!) | Clean scratch folders—double-check paths! |
| \`head -n 5 file.csv\` | Preview first 5 lines without loading whole file | Inspect CSV header on a 10 GB file instantly |
| \`tail -n 20 app.log\` | Inspect last 20 lines (\`tail -f\` follows live logs!) | Watch a running pipeline log |
| \`wc -l file.csv\` | Count lines (fast row count check!) | Verify 1,000,001 lines (header + 1M rows) |
| \`find . -name "*.csv"\` | Recursively locate files matching criteria | Find all stale temporary files |`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'There Is No Undo for `rm -rf`',
          md: `Command-line \`rm\` unlinks files straight from the filesystem—they do **not** go to Trash. Never run \`rm -rf\` with an unquoted or potentially empty variable like \`rm -rf $BUILD_DIR/*\` (if \`BUILD_DIR\` is empty, that expands to \`rm -rf /*\`!). Always inspect with \`ls\` first and quote variables.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l1-q1',
              prompt:
                'You need to preview the header and first 5 rows of an 8 GB CSV file on an 8 GB RAM Linux laptop without running out of memory. Which command does this instantaneously?',
              options: [
                '`cat huge_orders.csv`',
                '`head -n 6 huge_orders.csv`',
                '`cp huge_orders.csv /tmp/copy.csv`',
                '`ls -la huge_orders.csv`',
              ],
              answer: 1,
              explanation:
                '`head -n 6` reads only the first 6 lines and exits immediately using kilobytes of RAM. `cat` streams all 8 GB into your terminal, `cp` duplicates 8 GB on disk, and `ls` only shows metadata.',
              tags: ['cli-navigation', 'streaming'],
            },
            {
              kind: 'fill',
              id: 'p1-m3-l1-q2',
              prompt:
                'To create the nested directory path `data/raw/2026-11` in a single command without failing if parent directories do not exist yet (or already exist), run `mkdir ___ data/raw/2026-11`.',
              answers: [['-p', '--parents']],
              explanation:
                '`mkdir -p` creates any missing parent directories automatically and succeeds silently if the directory already exists—making setup scripts idempotent.',
              tags: ['cli-navigation'],
            },
          ],
        },
        {
          type: 'text',
          md: `## POSIX Permissions & Ownership

Every file and directory on Linux and macOS is backed by a metadata record called an **inode**, storing its owner **UID (User ID)**, group **GID (Group ID)**, size, timestamps, and a 9-bit **permission bitmask** split into three triads:

\`\`\`text
-  rwx  r-x  ---   1 learner  dataeng  1420 Nov 15 08:00 run_etl.sh
│   │    │    │         │       │
│   │    │    │         │       └── Group owner (g)
│   │    │    │         └────────── User owner (u)
│   │    │    └──────────────────── Others / World (o): no access (0)
│   │    └───────────────────────── Group (g): read + execute (5)
│   └────────────────────────────── User / Owner (u): read + write + execute (7)
└────────────────────────────────── File type ('-' regular file, 'd' directory, 'l' symlink)
\`\`\`

### Octal Permission Math (Zero Memorization Needed!)

Each triad is just a 3-bit binary sum:
- **\`r\` (Read) = \`4\`**
- **\`w\` (Write) = \`2\`**
- **\`x\` (Execute) = \`1\`**
- **\`-\` (None) = \`0\`**

Add the numbers inside each triad:

| Octal Digit | Binary | Symbolic | Meaning on a Regular File | Meaning on a Directory |
| :--- | :--- | :--- | :--- | :--- |
| \`7\` (\`4+2+1\`) | \`111\` | \`rwx\` | Read, edit, and run as program | List, create/delete files inside, and \`cd\` into |
| \`6\` (\`4+2+0\`) | \`110\` | \`rw-\` | Read and edit (not runnable) | Rare—can list/modify names, cannot \`cd\` inside! |
| \`5\` (\`4+0+1\`) | \`101\` | \`r-x\` | Read and run (cannot modify) | List files and \`cd\` inside (read-only) |
| \`4\` (\`4+0+0\`) | \`100\` | \`r--\` | Read-only | List filenames only (cannot read metadata or \`cd\`) |
| \`0\` (\`0+0+0\`) | \`000\` | \`---\` | No access | No access |

### The Four Permission Modes Every Data Engineer Uses Daily

1. **\`chmod 755 script.sh\` (\`rwxr-xr-x\`):** Standard for shared executable scripts and directories—owner can edit/run; everyone else can read/run.
2. **\`chmod 750 run_etl.sh\` (\`rwxr-x---\`):** Preferred for internal team pipeline scripts—owner edits/runs, \`dataeng\` group can read/run, outsiders have zero access.
3. **\`chmod 644 config.yaml\` (\`rw-r--r--\`):** Standard for normal non-executable text, CSV, SQL, and documentation files.
4. **\`chmod 600 .env\` or \`chmod 600 ~/.ssh/id_ed25519\` (\`rw-------\`):** **Mandatory for secrets and SSH private keys**—strictly owner read/write only!

Use \`chown user:group file\` (often with \`sudo\` on Linux servers) to change ownership, and \`chgrp group file\` to change only the group.

---

## Real-World Industry Application: Landing Zone Hygiene at Northstar Commerce

On Northstar's ingestion server, raw CSV drops arrive in \`/data/inbox/\`, get validated and moved into dated folders \`/data/raw/2026-11/\`, while pipeline scripts run under mode \`750\` and API credential files under \`600\`. If a developer forgets \`chmod +x\` (or \`chmod 750\`) on a newly deployed script, the scheduler immediately fails with \`Permission denied\`.

### Worked Examples: Symbolic Links, \`find\` & Inspecting Inodes

Three commands show up constantly when auditing disk space and automating file retention on data servers:

\`\`\`bash
# 1. Create a symbolic link (shortcut) pointing 'latest.csv' to today's dated file
ln -sf /data/raw/2026-11/orders_2026_11_15.csv /data/raw/latest.csv

# 2. Find all CSV files larger than 100 MB modified more than 7 days ago
find /data/raw -type f -name "*.csv" -size +100M -mtime +7

# 3. Check total disk space by partition (df -h) and folder size breakdown (du -sh)
df -h
du -sh /data/raw/*

# 4. Inspect raw inode metadata (owner, octal mode, byte size, timestamps)
# Linux (GNU stat):  stat -c "%a %U:%G %s %n" run_etl.sh
# macOS (BSD stat):  stat -f "%Lp %Su:%Sg %z %N" run_etl.sh
\`\`\`

Notice that \`stat\`—just like \`sed -i\` and \`netstat\`—differs slightly between GNU Linux and BSD macOS, while \`ls -la\`, \`chmod\`, \`find\`, \`df -h\`, and \`du -sh\` behave identically across both workstations!

### Symbolic \`chmod\` vs. Octal \`chmod\`
Besides octal (\`chmod 750 script.sh\`), POSIX supports **symbolic mode** edits when you only want to toggle one bit without changing the rest:
- \`chmod u+x script.sh\` — add execute (\`+x\`) for the **user** owner
- \`chmod go-rwx .env\` — strip read, write, and execute (\`-rwx\`) from **group** and **others**
- \`chmod a+r README.md\` — grant read (\`+r\`) to **all** (\`u\`, \`g\`, \`o\`)

Use octal when setting a known security baseline from scratch (\`600\`, \`644\`, \`750\`, \`755\`) and symbolic flags for quick incremental adjustments.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Never Run `chmod 777` to "Fix" a Permission Error!',
          md: `When something says \`Permission denied\`, panicking and running \`chmod 777\` grants **every user and service on the machine** full read, write, and execute rights—a major security vulnerability (and OpenSSH will outright refuse to use a \`777\` key!). Always pick the narrowest mode that fits: \`600\` for secrets, \`644\` for docs/data, \`750\` or \`755\` for executable scripts.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l1-q3',
              prompt:
                'What symbolic permission string corresponds to `chmod 750 run_pipeline.sh`?',
              options: [
                '`rwxr-xr-x`',
                '`rwxr-x---`',
                '`rw-r--r--`',
                '`rw-------`',
              ],
              answer: 1,
              explanation:
                '`7` = `4+2+1` = `rwx` (owner), `5` = `4+1` = `r-x` (group), `0` = `---` (others) → `rwxr-x---`. `755` is `rwxr-xr-x`, `644` is `rw-r--r--`, and `600` is `rw-------`.',
              tags: ['permissions', 'cli-chmod'],
            },
            {
              kind: 'truefalse',
              id: 'p1-m3-l1-q4',
              prompt:
                'On a Unix directory, the execute (`x`) permission bit is required to `cd` into the directory and access files inside it.',
              answer: true,
              explanation:
                'True! On directories, `r` lets you list filenames, `w` lets you create/delete entries, and `x` grants traversal permission to enter the directory or open files inside it.',
              tags: ['permissions'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m3-l1-ex1',
            title: 'Organize Northstar’s Ingestion Directory Tree',
            difficulty: 'beginner',
            tags: ['cli-navigation', 'filesystem'],
            xp: 50,
            cwd: '/home/learner/northstar',
            fs: {
              '/home/learner/northstar/inbox/orders_2026_11_15.csv': 'order_id,amount\n101,45.00\n102,89.50\n',
              '/home/learner/northstar/inbox/stale.tmp': 'corrupted partial download\n',
              '/home/learner/northstar/inbox/README.txt': 'Northstar landing zone instructions\n',
            },
            prompt: `Northstar Commerce's landing folder \`/home/learner/northstar/inbox\` has a fresh CSV drop mixed with a corrupted temp file. Organize the workspace (you start in \`/home/learner/northstar\`):

1. Create the nested directory \`/home/learner/northstar/raw/2026-11\` using \`mkdir -p\`.
2. Move \`inbox/orders_2026_11_15.csv\` into \`raw/2026-11/orders_2026_11_15.csv\`.
3. Copy \`inbox/README.txt\` into \`raw/2026-11/README.txt\`.
4. Delete the corrupted temporary file \`inbox/stale.tmp\`.
5. Change your current working directory (\`cd\`) into \`/home/learner/northstar/raw/2026-11\`.`,
            starter: `# Organize the landing zone directories and files below
`,
            hints: [
              'Create nested folders in one step: `mkdir -p raw/2026-11`.',
              'Move the CSV with `mv inbox/orders_2026_11_15.csv raw/2026-11/`.',
              'Copy the README with `cp inbox/README.txt raw/2026-11/` and remove the temp file with `rm inbox/stale.tmp`.',
              'Finish by changing directory: `cd /home/learner/northstar/raw/2026-11` (or `cd raw/2026-11`).',
            ],
            solution: `mkdir -p raw/2026-11
mv inbox/orders_2026_11_15.csv raw/2026-11/orders_2026_11_15.csv
cp inbox/README.txt raw/2026-11/README.txt
rm inbox/stale.tmp
cd /home/learner/northstar/raw/2026-11`,
            solutionExplanation: `\`mkdir -p\` idempotently creates the dated raw partition directory, \`mv\` relocates the CSV cleanly without leaving a duplicate behind in \`inbox/\`, \`cp\` duplicates the reference README, \`rm\` purges the corrupted \`.tmp\` file, and \`cd\` positions your shell inside the target partition folder.`,
            checks: [
              {
                type: 'fileExists',
                name: 'CSV moved to raw/2026-11/orders_2026_11_15.csv',
                path: '/home/learner/northstar/raw/2026-11/orders_2026_11_15.csv',
              },
              {
                type: 'fileMissing',
                name: 'CSV no longer in inbox/',
                path: '/home/learner/northstar/inbox/orders_2026_11_15.csv',
              },
              {
                type: 'fileExists',
                name: 'README copied to raw/2026-11/README.txt',
                path: '/home/learner/northstar/raw/2026-11/README.txt',
              },
              {
                type: 'fileMissing',
                name: 'Corrupted stale.tmp deleted',
                path: '/home/learner/northstar/inbox/stale.tmp',
              },
              {
                type: 'cwd',
                name: 'Working directory is /home/learner/northstar/raw/2026-11',
                path: '/home/learner/northstar/raw/2026-11',
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m3-l1-ex2',
            title: 'Apply Least-Privilege POSIX Octal Permissions',
            difficulty: 'beginner',
            tags: ['permissions', 'cli-chmod'],
            xp: 50,
            cwd: '/home/learner/deploy',
            fs: {
              '/home/learner/deploy/run_etl.sh': '#!/usr/bin/env bash\necho "Running ETL"\n',
              '/home/learner/deploy/schema.md': '# Orders Schema\norder_id, amount\n',
              '/home/learner/deploy/.env': 'API_SECRET=northstar_demo_token\n',
            },
            prompt: `Before deploying Northstar's ingestion bundle in \`/home/learner/deploy\`, set strict least-privilege permissions on all three files:

1. \`run_etl.sh\` → \`750\` (\`rwxr-x---\`) — owner full access, team group can read/execute, others denied.
2. \`schema.md\` → \`644\` (\`rw-r--r--\`) — owner read/write, everyone else read-only, non-executable.
3. \`.env\` → \`600\` (\`rw-------\`) — owner read/write only (secrets protection).
4. Run \`ls -la\` so you inspect the updated permissions in terminal output.`,
            starter: `# Apply chmod to run_etl.sh, schema.md, and .env, then inspect with ls -la
`,
            hints: [
              'Use `chmod 750 run_etl.sh` to grant `rwxr-x---`.',
              'Use `chmod 644 schema.md` for `rw-r--r--`.',
              'Use `chmod 600 .env` for `rw-------`.',
              'Run `ls -la` at the end so hidden dotfiles like `.env` and all permission strings are shown.',
            ],
            solution: `chmod 750 run_etl.sh
chmod 644 schema.md
chmod 600 .env
ls -la`,
            solutionExplanation: `Each file gets the exact minimum rights it needs: executable team scripts get \`750\`, non-executable documentation gets \`644\`, and secret environment files get \`600\`. Running \`ls -la\` reveals dotfiles (including \`.env\`) and visually confirms all three mode bitmasks.`,
            checks: [
              { type: 'mode', name: 'run_etl.sh is rwxr-x--- (750)', path: '/home/learner/deploy/run_etl.sh', mode: 'rwxr-x---' },
              { type: 'mode', name: 'schema.md is rw-r--r-- (644)', path: '/home/learner/deploy/schema.md', mode: 'rw-r--r--' },
              { type: 'mode', name: '.env is rw------- (600)', path: '/home/learner/deploy/.env', mode: 'rw-------' },
              { type: 'outputContains', name: 'ls -la displayed hidden .env permissions', text: 'rw-------' },
            ],
          },
        },
      ],
      commonMistakes: [
        'Running `chmod 777` instead of choosing `750`, `755`, `644`, or `600`.',
        'Forgetting `-a` in `ls -la`, causing hidden `.env` or `.gitignore` files to go unnoticed.',
        'Using relative paths in scripts that get launched from a different working directory by cron or Airflow.',
        'Deleting files with `rm -rf` before verifying the target path with `ls`.',
      ],
      troubleshooting: [
        {
          problem: 'Running `./run_etl.sh` fails with `Permission denied`.',
          fix: 'The file lacks the execute (`x`) bit. Run `chmod 750 run_etl.sh` (or `chmod +x run_etl.sh`) and verify with `ls -la`.',
        },
        {
          problem: '`mkdir raw/2026/11` fails with `No such file or directory`.',
          fix: 'Parent folder `raw/2026` does not exist yet. Add `-p`: `mkdir -p raw/2026/11`.',
        },
      ],
      references: [
        {
          title: 'Linux man-pages — chmod(1)',
          url: 'https://man7.org/linux/man-pages/man1/chmod.1.html',
          publisher: 'Linux man-pages Project',
        },
        {
          title: 'Linux man-pages — hier(7) Description of the Filesystem Hierarchy',
          url: 'https://man7.org/linux/man-pages/man7/hier.7.html',
          publisher: 'Linux man-pages Project',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2                                                            */
    /* ================================================================== */
    {
      id: 'p1-m3-l2-processes-env-packages',
      title: 'Processes, Signals, Environment Variables & Package Managers',
      summary:
        'Control running jobs safely with Unix signals, manage `$PATH` and secrets via environment variables, and install tooling cleanly on both macOS and Linux.',
      minutes: 40,
      tier: 'browser',
      objectives: [
        'Inspect running processes with `ps aux` and `top`, and manage background jobs (`&`, `jobs`, `fg`, `bg`).',
        'Choose `SIGTERM (15)` over `SIGKILL (9)` when stopping data pipelines and databases to prevent corruption.',
        'Configure exported environment variables, resolve `$PATH` issues, and distinguish `~/.zshrc` (macOS) from `~/.bashrc` (Linux).',
        'Install and maintain CLI packages cleanly using Homebrew (`brew`) on macOS and APT (`apt`) on Ubuntu/Debian Linux.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Process & Environment Mastery Prevents Silent Outages

Two situations happen constantly on a data engineer's laptop and production servers:
1. A runaway Python ETL script or stuck database worker eats 100% CPU or holds a port lock, and you need to **stop it cleanly without corrupting half-written files**.
2. A tool you *just* installed works in one terminal window but fails with \`command not found\` in a new shell or cron job—because of **\`$PATH\`** and **shell environment variables**.

---

## Processes, Job Control & Unix Signals

Every running command gets a unique **PID (Process ID)** and a **PPID (Parent Process ID)** linking back to the shell or service that spawned it.

\`\`\`bash
# List all processes with CPU%, MEM%, PID, and full command line
ps aux | grep python3

# Live interactive resource monitor (press 'q' to quit)
top
# macOS visual tip: open -a "Activity Monitor"
\`\`\`

### Job Control Inside Your Terminal
- Append **\`&\`** to launch a long command in the background: \`python3 backfill.py &\`
- View background jobs in the current shell: \`jobs -l\`
- Bring job #1 back to the foreground: \`fg %1\` (or resume a paused \`Ctrl+Z\` job in the background with \`bg %1\`).
- **Surviving Terminal Disconnects (\`nohup\` & \`tmux\`):** When you close an SSH session or terminal tab, the kernel sends **\`SIGHUP\` (signal 1 — Hangup)** to every child process owned by that shell, killing running backfills mid-flight! Wrap long ad-hoc commands in \`nohup python3 backfill.py > backfill.log 2>&1 &\` (or run them inside a persistent \`tmux\` session) so they keep running cleanly even if your laptop Wi-Fi drops.

### Process States & Inspecting Open Sockets / Files
When \`ps aux\` prints the \`STAT\` column, four letters tell you immediately what a data job is doing:
- **\`R\` (Running / Runnable):** Actively burning CPU cores (e.g., parsing JSON or compressing Parquet).
- **\`S\` (Interruptible Sleep):** Waiting normally on network I/O, disk I/O, or a database response.
- **\`D\` (Uninterruptible Disk Sleep):** Blocked deep inside a kernel I/O call (common during extreme swap thrashing or hanging NFS mounts — even \`kill -9\` waits until the kernel call returns!).
- **\`Z\` (Zombie / Defunct):** The child process already exited, but its parent hasn't collected its exit status yet. Zombies consume zero RAM, only a tiny process-table slot; restarting or fixing the parent process reaps them.

To inspect *which files or TCP sockets* a stuck pipeline process holds open right now:
\`\`\`bash
# macOS & Linux: list every open file & network socket for PID 8412
lsof -p 8412

# macOS: find which process is bound to PostgreSQL port 5432
lsof -nP -iTCP:5432 -sTCP:LISTEN

# Linux (Ubuntu/Debian): inspect listening TCP sockets and owning PIDs
ss -tulpn | grep 5432
\`\`\`

### Signals: \`SIGTERM (15)\` vs. \`SIGKILL (9)\`

\`kill\` does **not** necessarily mean "destroy"—it sends a numbered **kernel signal** to a PID:

\`\`\`mermaid
flowchart LR
  K15["kill -15 PID (SIGTERM — Default)"] --> APP["Process catches signal"]
  APP --> CLEAN["Flush output buffers, close DB sockets, delete temp lockfile"]
  CLEAN --> EXIT0["Clean Graceful Exit"]
  K9["kill -9 PID (SIGKILL — Last Resort!)"] --> KERNEL["OS Kernel terminates immediately"]
  KERNEL --> DIRTY["No cleanup! Risk of half-written CSVs & stale locks"]
\`\`\`

| Signal | Number | Shortcut / Command | Can Process Catch & Clean Up? | When to Use |
| :--- | :--- | :--- | :--- | :--- |
| **\`SIGINT\`** | \`2\` | \`Ctrl+C\` | Yes | Stopping an interactive foreground script you launched |
| **\`SIGTERM\`** | \`15\` | \`kill <PID>\` or \`kill -15 <PID>\` | **Yes!** | **Always try this first** to stop hung pipelines, Postgres, or Kafka cleanly |
| **\`SIGKILL\`** | \`9\` | \`kill -9 <PID>\` | **No** (kernel instant kill) | **Last resort only** when a frozen process ignores \`SIGTERM\` |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l2-q1',
              prompt:
                'A local data ingestion writer is hung and needs to be stopped. Why should you send `kill -15 <PID>` (`SIGTERM`) before ever resorting to `kill -9 <PID>` (`SIGKILL`)?',
              options: [
                '`kill -15` deletes the binary file permanently',
                '`SIGTERM (15)` lets the process trap the signal, flush open output buffers, close database connections, and clean up lockfiles before exiting',
                '`SIGKILL (9)` only works on macOS and is ignored on Linux',
                '`kill -15` pauses the process indefinitely without stopping it',
              ],
              answer: 1,
              explanation:
                '`SIGTERM` asks the process to shut down gracefully, allowing cleanup handlers (`try/finally`, `trap`) to run. `SIGKILL` terminates immediately at the kernel level, leaving corrupted partial files and orphaned locks behind.',
              tags: ['processes-signals'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Environment Variables & \`$PATH\`

**Environment variables** are key-value strings inherited by every child process a shell launches—used both for system settings (\`HOME\`, \`USER\`, \`PATH\`) and application configuration (\`DATABASE_URL\`, \`PIPELINE_ENV\`, \`NORTHSTAR_API_KEY\`).

\`\`\`bash
# Shell-local variable (NOT inherited by child scripts like python3!)
BATCH_SIZE=1000

# Exported environment variable (inherited by child processes!)
export BATCH_SIZE=1000
export PIPELINE_ENV="staging"

# Print a single variable or inspect all exported variables
echo "Running in \${PIPELINE_ENV} with batch \${BATCH_SIZE}"
env | grep PIPELINE
\`\`\`

### How \`$PATH\` Works (and Why \`command not found\` Happens)
When you type \`python3\` or \`git\`, your shell does **not** search your whole hard drive! It scans the colon-separated directories listed in **\`$PATH\`** from left to right and executes the **first** matching executable it finds:

\`\`\`bash
echo "$PATH"
# macOS Apple Silicon example:
# /opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin

# Confirm which exact binary will run:
which python3
\`\`\`

### Shell Startup Profiles: macOS vs. Linux
- **macOS (Catalina through modern Sequoia/Tahoe):** Default login shell is **Zsh** (\`/bin/zsh\`), so persistent \`export PATH=...\` and aliases belong in **\`~/.zshrc\`**. Reload changes without restarting your terminal via \`source ~/.zshrc\`.
- **Ubuntu / Debian Linux:** Default interactive shell is **Bash** (\`/bin/bash\`), so persistent exports belong in **\`~/.bashrc\`** (reload via \`source ~/.bashrc\`).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m3-l2-q2',
              prompt:
                'On modern macOS (where Zsh is the default shell), persistent environment exports like `export PATH="/opt/homebrew/bin:$PATH"` are placed in `~/___`.',
              answers: [['.zshrc', '.zprofile']],
              explanation:
                'macOS uses Zsh by default, reading `~/.zshrc` for interactive shells (whereas Ubuntu/Debian Linux uses Bash and `~/.bashrc`).',
              tags: ['env-vars', 'macos-linux-diff'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Package Managers: Homebrew (macOS) vs. APT (Ubuntu/Debian Linux)

Never download random tool binaries manually from websites when a package manager handles cryptographic checksums, dependencies, and upgrades cleanly!

| Task | macOS (Apple Silicon & Intel) — Homebrew | Linux (Ubuntu / Debian) — APT |
| :--- | :--- | :--- |
| **Refresh catalog** | \`brew update\` | \`sudo apt update\` |
| **Install a CLI tool** | \`brew install jq git uv\` | \`sudo apt install -y jq git curl\` |
| **Upgrade packages** | \`brew upgrade\` | \`sudo apt upgrade -y\` |
| **Remove a package** | \`brew uninstall jq\` | \`sudo apt remove jq\` |
| **Default binary location** | \`/opt/homebrew/bin\` (Apple Silicon) / \`/usr/local/bin\` (Intel) | \`/usr/bin\` |

*Hardware note:* Both Homebrew CLI tools and APT utilities consume virtually zero background RAM—ideal for running side-by-side on a 16 GB MacBook Air and an 8 GB Ryzen 3 Linux laptop at **$0 cost**.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l2-q3',
              prompt:
                'You install a tool with Homebrew on an Apple Silicon MacBook Air, and `brew` puts the binary in `/opt/homebrew/bin`, yet running the command prints `command not found`. What is the cause?',
              options: [
                'Homebrew does not support Apple Silicon CPUs',
                '`/opt/homebrew/bin` is missing from your shell’s `$PATH` environment variable',
                'The binary needs `chmod 600` to run',
                'You must reboot macOS after every `brew install`',
              ],
              answer: 1,
              explanation:
                'Your shell only searches directories listed in `$PATH`. Adding `/opt/homebrew/bin` to `$PATH` in `~/.zshrc` (and running `source ~/.zshrc`) lets the shell locate Homebrew binaries immediately.',
              tags: ['env-vars', 'package-managers'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Real-World Industry Application: Debugging Environment Drift & Hung Workers

At Northstar Commerce, two real-world operational habits save hours every week:

### 1. Safely Stopping a Runaway Backfill Process

Suppose a local Python backfill loop gets stuck retrying a dead endpoint. Instead of guessing or rebooting:

\`\`\`bash
# Step 1: Locate the exact PID and confirm its command line
ps aux | grep backfill.py
# learner  8412  98.2  3.1 ... python3 scripts/backfill.py --date 2026-11-15

# Step 2: Send SIGTERM (15) so the script traps the signal and closes DB cursors
kill -15 8412

# Step 3: Verify it exited (wait 3–5 seconds)
ps -p 8412

# Step 4: ONLY if still frozen and ignoring SIGTERM, escalate to SIGKILL (9)
kill -9 8412
\`\`\`

### 2. Twelve-Factor Configuration & \`.env\` Hygiene

Production pipelines never hardcode \`staging\` vs. \`production\` hostnames or API tokens inside code. Instead, the exact same script runs in dev, staging, and production purely by swapping environment variables:

\`\`\`bash
# Load local development variables from a git-ignored .env file in Bash/Zsh:
set -a
source .env
set +a

# Verify key non-secret settings (NEVER echo production passwords into CI logs!)
echo "Target env: \${PIPELINE_ENV} | Batch size: \${BATCH_SIZE}"
\`\`\`

### 3. Understanding Login vs. Non-Interactive Shells

Why does an \`export\` placed in \`~/.zshrc\` work in Terminal, yet fail inside \`cron\`, SSH non-interactive commands, or GitHub Actions?
- **Interactive login shells** read startup profiles (\`~/.zprofile\` / \`~/.zshrc\` on macOS; \`~/.profile\` / \`~/.bashrc\` on Linux).
- **Non-interactive execution** (Airflow workers, cron daemons, Docker \`CMD\`) skips interactive dotfiles completely! Always pass required environment variables explicitly via the orchestrator, Docker \`--env-file\`, or full paths inside scripts.

### 4. Reproducible Tooling Across Mac & Linux
When you work on both an Apple Silicon MacBook Air and an Ubuntu Linux laptop, pin versions of your core data tooling (\`python3\`, \`uv\`, \`git\`, \`jq\`, \`duckdb\`) and keep a short setup table in every repository's \`README.md\` with both \`brew install ...\` and \`sudo apt install ...\` commands so either machine can bootstrap in under two minutes!

### 5. Security Rule: Never Pass Secrets as Command-Line Arguments!
Why do production engineers pass credentials via **environment variables** or **mounted secret files (\`chmod 600\`)** instead of flags like \`python3 load.py --db-password=SuperSecret123\`?
1. **\`ps aux\` broadcasts CLI arguments to EVERY user on the server!** Any process monitor, crash reporter, or teammate running \`ps aux\` sees \`--db-password=SuperSecret123\` in plain text.
2. **Shell history persists your command forever** inside \`~/.zsh_history\` or \`~/.bash_history\` in plain text on disk!
3. **Subshell scoping sanity check:** Remember that commands run inside parentheses \`(export FOO=bar; ...)\` or piped subshells execute in a **child subshell** — any variable modified inside that subshell vanishes the instant the subshell exits. Always run \`export\` in the parent shell (or \`set -a; source .env; set +a\`) when downstream commands must inherit the configuration.

### Worked Incident Walkthrough: Why Northstar's Staging Backfill Wrote to Production
At Northstar Commerce, an engineer ran:
\`\`\`bash
PIPELINE_ENV=staging
python3 scripts/load_orders.py
\`\`\`
Because they omitted \`export\`, \`PIPELINE_ENV\` stayed a shell-local variable. Inside \`load_orders.py\`, \`os.environ.get("PIPELINE_ENV", "production")\` saw \`None\` and silently defaulted to \`"production"\`! The team prevented this class of outage permanently with two rules: (1) **never default destructive scripts to \`production\`** — fail fast with exit code 1 if \`PIPELINE_ENV\` is unset — and (2) verify exported variables with \`env | grep PIPELINE_\` (or pass inline \`PIPELINE_ENV=staging python3 scripts/load_orders.py\`).`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Forgetting `export` Makes Variables Invisible to Child Scripts',
          md: `Writing \`API_TOKEN=abc123\` sets a **shell-local** variable—if you immediately run \`python3 ingest.py\`, \`os.environ.get("API_TOKEN")\` returns \`None\`! Always prefix with \`export API_TOKEN=abc123\` (or pass inline for a single command: \`API_TOKEN=abc123 python3 ingest.py\`).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m3-l2-q4',
              prompt:
                'Setting `DATA_ENV=prod` without `export` makes `DATA_ENV` automatically available inside `os.environ` of a child Python script launched from that shell.',
              answer: false,
              explanation:
                'False! Without `export`, `DATA_ENV` is only a shell-local variable. You must run `export DATA_ENV=prod` (or pass `DATA_ENV=prod python3 script.py`) for child processes to inherit it.',
              tags: ['env-vars'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m3-l2-ex1',
            title: 'Export Pipeline Environment Variables & Generate a Runtime Manifest',
            difficulty: 'beginner',
            tags: ['env-vars', 'cli-redirection'],
            xp: 50,
            cwd: '/home/learner/config',
            fs: {
              '/home/learner/config/README.txt': 'Runtime config directory for Northstar ETL\n',
            },
            prompt: `Configure the environment variables for Northstar Commerce's staging run inside \`/home/learner/config\`:

1. Export \`PIPELINE_ENV=staging\`.
2. Export \`BATCH_SIZE=2500\`.
3. Write both expanded key-value lines into \`/home/learner/config/runtime.env\` using \`echo\` and variable expansion (\`$PIPELINE_ENV\` and \`$BATCH_SIZE\`) so the file contains:
   - \`PIPELINE_ENV=staging\`
   - \`BATCH_SIZE=2500\`
4. Run \`env | grep PIPELINE_ENV\` to verify \`PIPELINE_ENV=staging\` is exported in the session output.`,
            starter: `# Export PIPELINE_ENV and BATCH_SIZE, write runtime.env, and verify with env
`,
            hints: [
              'Export both variables first: `export PIPELINE_ENV=staging` and `export BATCH_SIZE=2500`.',
              'Use double quotes (NOT single quotes!) so variables expand: `echo "PIPELINE_ENV=$PIPELINE_ENV" > runtime.env`.',
              'Append the second line with `>>`: `echo "BATCH_SIZE=$BATCH_SIZE" >> runtime.env`.',
              'Finish with `env | grep PIPELINE_ENV` to prove the variable is exported.',
            ],
            solution: `export PIPELINE_ENV=staging
export BATCH_SIZE=2500
echo "PIPELINE_ENV=$PIPELINE_ENV" > runtime.env
echo "BATCH_SIZE=$BATCH_SIZE" >> runtime.env
env | grep PIPELINE_ENV`,
            solutionExplanation: `\`export\` promotes both variables into the process environment inherited by child programs. Double quotes in \`echo "PIPELINE_ENV=$PIPELINE_ENV"\` expand the variable's value (whereas single quotes would write the literal characters \`$PIPELINE_ENV\`), and \`env | grep PIPELINE_ENV\` confirms the export succeeded.`,
            checks: [
              { type: 'fileExists', name: 'runtime.env created', path: '/home/learner/config/runtime.env' },
              {
                type: 'fileContains',
                name: 'runtime.env contains PIPELINE_ENV=staging',
                path: '/home/learner/config/runtime.env',
                text: 'PIPELINE_ENV=staging',
              },
              {
                type: 'fileContains',
                name: 'runtime.env contains BATCH_SIZE=2500',
                path: '/home/learner/config/runtime.env',
                text: 'BATCH_SIZE=2500',
              },
              { type: 'outputContains', name: 'env output confirmed PIPELINE_ENV=staging', text: 'PIPELINE_ENV=staging' },
            ],
          },
        },
      ],
      commonMistakes: [
        'Immediately running `kill -9` on a running database or pipeline writer instead of giving `kill -15` (`SIGTERM`) a few seconds to flush and exit cleanly.',
        'Using single quotes `\'$MY_VAR\'` when you wanted variable expansion (single quotes prevent expansion; double quotes allow expansion).',
        'Editing `~/.bashrc` on macOS when the login shell is Zsh (`~/.zshrc`), then wondering why changes never take effect.',
        'Forgetting `export` before launching a Python or Node script that reads `os.environ`.',
      ],
      troubleshooting: [
        {
          problem: 'I installed a CLI tool with Homebrew on Apple Silicon, but my terminal says `command not found`.',
          fix: 'Verify `/opt/homebrew/bin` is on `$PATH` (`echo $PATH`). If not, add `eval "$(/opt/homebrew/bin/brew shellenv)"` to `~/.zshrc` and run `source ~/.zshrc`.',
        },
        {
          problem: 'A process ignores `kill -15 <PID>` even after 30 seconds.',
          fix: 'Verify the PID still exists with `ps -p <PID>`. If it is genuinely deadlocked, escalate to `kill -9 <PID>` and inspect any partial output files or lockfiles before restarting.',
        },
      ],
      references: [
        {
          title: 'Linux man-pages — kill(1) & signal(7)',
          url: 'https://man7.org/linux/man-pages/man1/kill.1.html',
          publisher: 'Linux man-pages Project',
        },
        {
          title: 'Homebrew Official Documentation',
          url: 'https://docs.brew.sh/',
          publisher: 'Homebrew',
        },
        {
          title: 'Debian / Ubuntu APT User Manual',
          url: 'https://manpages.debian.org/stable/apt/apt.8.en.html',
          publisher: 'Debian Project',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3                                                            */
    /* ================================================================== */
    {
      id: 'p1-m3-l3-streams-pipes-text-processing',
      title: 'Standard Streams, Pipes & Text Wrangling (grep, sed, awk)',
      summary:
        'Chain Unix streams to filter, transform, deduplicate, and aggregate massive log and CSV files in constant RAM without ever opening Python.',
      minutes: 50,
      tier: 'browser',
      objectives: [
        'Control `stdin` (0), `stdout` (1), and `stderr` (2) using `>`, `>>`, `2>`, `2>&1`, `/dev/null`, and `tee`.',
        'Chain streaming utilities with Unix pipes (`|`) to process large text datasets with near-zero RAM overhead.',
        'Filter logs and slice CSV columns using `grep`, `cut`, `sort`, and `uniq -c`.',
        'Perform stream substitutions with `sed` (noting macOS BSD vs. Linux GNU `-i` differences) and column math with `awk`.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Unix Streams Are a Data Engineer's Secret Superpower

Suppose Northstar Commerce's web servers dump a **12 GB** access log (\`access.log\`), and your team lead asks: *"What are the top 5 URL paths returning HTTP 500 errors right now?"*

If you try to load 12 GB into Pandas on an **8 GB Ryzen 3 laptop**, your machine runs out of memory and dies. Yet a **single 1-line Unix pipeline** answers that question in seconds while using **less than 5 MB of RAM**!

How? Because of **standard streams** and **pipes**: each small Unix tool reads one line at a time from its input stream, transforms it, and passes it straight to the next tool through an in-memory kernel buffer—never loading the whole file into memory and never writing giant temporary files to disk!

---

## Standard POSIX Streams & Redirection

Every Unix process starts life connected to three standard file descriptors:

| File Descriptor | Name | Default Connection | Purpose |
| :--- | :--- | :--- | :--- |
| **\`0\`** | \`stdin\` | Keyboard | Input stream read by the command |
| **\`1\`** | \`stdout\` | Terminal screen | Normal data output |
| **\`2\`** | \`stderr\` | Terminal screen | Diagnostics, warnings, and error messages |

Keeping \`stdout\` and \`stderr\` separate is brilliant engineering: you can pipe clean CSV rows on \`stdout\` straight into a downstream database loader while sending error warnings on \`stderr\` to a log file!

### Redirection Cheat Sheet

\`\`\`bash
# Overwrite (>) vs Append (>>) stdout to a file
grep "ERROR" app.log > errors.log
echo "=== End of run ===" >> errors.log

# Redirect ONLY stderr (FD 2) to a separate error log
python3 pipeline.py > output.csv 2> errors.log

# Silence noisy stderr warnings by sending FD 2 into the black hole /dev/null
find /var/log -name "*.log" 2>/dev/null

# Merge stderr INTO stdout (order matters: > file FIRST, then 2>&1!)
python3 pipeline.py > combined.log 2>&1

# Split a stream with tee: write to disk AND keep passing downstream!
grep "ERROR" app.log | tee errors_raw.log | wc -l
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l3-q1',
              prompt:
                'What does the redirection `python3 etl.py > run.log 2>&1` do?',
              options: [
                'Runs `etl.py` twice and compares outputs',
                'Sends `stdout` (FD 1) to `run.log` and redirects `stderr` (FD 2) to the same destination as `stdout`, capturing both normal output and errors in `run.log`',
                'Discards all errors to `/dev/null` and prints `stdout` to the screen',
                'Appends `run.log` as input to `stdin`',
              ],
              answer: 1,
              explanation:
                '`> run.log` points FD 1 (`stdout`) to `run.log`, and `2>&1` points FD 2 (`stderr`) to wherever FD 1 currently points—so both streams land together in `run.log`.',
              tags: ['cli-streams', 'cli-redirection'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Unix Pipes (\`|\`) & Core Wrangling Tools

A **pipe (\`|\`)** connects the \`stdout\` (FD 1) of the left command directly into the \`stdin\` (FD 0) of the right command through an anonymous in-memory FIFO buffer. Both processes run **concurrently**!

\`\`\`mermaid
flowchart LR
  IN["access.log (Disk)"] --> G["grep -v ' 200 '"]
  G -->|"Only error lines"| C["cut -d' ' -f3"]
  C -->|"Endpoint paths"| S1["sort"]
  S1 -->|"Grouped alphabetically"| U["uniq -c"]
  U -->|"Counts + paths"| S2["sort -rn"]
  S2 -->|"Highest first"| H["head -n 5"]
\`\`\`

### 1. \`grep\` — Pattern Filtering
- \`grep "ERROR" app.log\` — print matching lines
- \`grep -i "timeout" app.log\` — case-insensitive match
- \`grep -v " 200 " access.log\` — **invert** match (keep lines that do NOT match)
- \`grep -c "429" access.log\` — print only the count of matching lines
- \`grep -E "429|503" access.log\` — Extended Regular Expressions (\`|\` alternation)
- Strip commented and blank lines from a config file: \`grep -E -v '^#|^$' pipeline.conf\`

### 2. \`cut\`, \`sort\`, and \`uniq\` — Slicing & Frequency Counts
- **\`cut\`** slices columns by delimiter (\`-d\`) and field number (\`-f\`, 1-indexed):
  \`cut -d',' -f1,4 orders.csv\` (extracts column 1 and column 4 of a CSV)
- **\`sort\`** orders lines alphabetically, numerically (\`-n\`), reversed (\`-r\`), or by column (\`-t',' -k4 -n\`).
- **\`uniq\`** collapses **adjacent** duplicate lines (\`-c\` adds counts!).
  - **CRITICAL RULE:** \`uniq\` ONLY compares neighboring lines! Always run **\`sort | uniq -c\`**, NEVER \`uniq\` on unsorted data!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Always `sort` Before `uniq`!',
          md: `Running \`cut -d',' -f2 orders.csv | uniq -c\` on unsorted input (\`US\`, \`EU\`, \`US\`) outputs **two separate rows for \`US\`** because \`uniq\` only checks consecutive lines. Always pipe \`sort | uniq -c\`!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m3-l3-q2',
              prompt:
                'A Unix pipeline (`cmd1 | cmd2 | cmd3`) must finish writing all output of `cmd1` into a temporary file on disk before `cmd2` can begin reading.',
              answer: false,
              explanation:
                'False! Unix pipes connect processes concurrently via an in-memory kernel FIFO buffer. `cmd2` processes lines immediately as `cmd1` emits them, avoiding temporary disk files and keeping RAM usage tiny.',
              tags: ['cli-pipes', 'streaming'],
            },
          ],
        },
        {
          type: 'text',
          md: `### 3. \`sed\` — Stream Editor (Find, Replace & Delete Lines)

\`sed\` applies lightweight edits to every line flowing through a stream:

\`\`\`bash
# Replace every occurrence of 'USD' with 'usd' (g = global on each line)
sed 's/USD/usd/g' prices.csv

# Delete every line matching a pattern (/pattern/d)
sed '/CANCELLED/d' orders.csv

# Replace semicolons with commas to standardize a European CSV
sed 's/;/,/g' raw_eu.csv > clean_eu.csv
\`\`\`

> **macOS vs. Linux Critical Gotcha (\`sed -i\`):**
> macOS ships **BSD \`sed\`**, which requires an explicit backup suffix (empty quotes \`''\` for no backup) after \`-i\`, whereas Linux ships **GNU \`sed\`**, which forbids a space-separated \`''\`:
> \`\`\`bash
> # macOS (BSD sed):
> sed -i '' 's/old_host/new_host/g' config.env
>
> # Linux (GNU sed):
> sed -i 's/old_host/new_host/g' config.env
> \`\`\`
> *Portable pro tip:* To write scripts that work identically on **both** macOS and Linux without \`-i\` incompatibilities, redirect to a temp file and atomically replace: \`sed 's/old/new/g' config.env > config.env.tmp && mv config.env.tmp config.env\` (or on macOS, \`brew install gnu-sed\` and invoke \`gsed\`).

---

### 4. \`awk\` — Column-Aware Pattern Scanning & Instant Math

While \`grep\` filters whole lines and \`cut\` slices raw fields, **\`awk\`** is a tiny column-aware programming language built specifically for delimited logs and CSVs!

Key \`awk\` variables:
- \`-F','\` — set the input field separator to comma (default is whitespace)
- \`$1, $2, $3, ...\` — columns 1, 2, 3 (\`$0\` = entire line; \`$NF\` = last column)
- \`NR\` — current row/line number (\`NR > 1\` skips a CSV header row!)
- \`BEGIN { ... }\` / \`END { ... }\` — run once before the first line / once after the last line

### Worked \`awk\` Examples on Northstar Commerce CSVs

\`\`\`bash
# 1. Print order_id ($1) and amount ($4) for every row where amount > 100 (skip header NR > 1)
awk -F',' 'NR > 1 && $4 > 100 { print $1, $4 }' orders.csv

# 2. Compute total revenue and average order value across column 4 without Python!
awk -F',' 'NR > 1 { sum += $4; count++ } END { printf "Total: %.2f | Avg: %.2f\\n", sum, sum/count }' orders.csv

# 3. Group-by sum in pure awk: total revenue per region ($2)!
awk -F',' 'NR > 1 { rev[$2] += $4 } END { for (r in rev) printf "%s: %.2f\\n", r, rev[r] }' orders.csv
\`\`\`

Look at example #3: **one line of \`awk\`** computes a SQL \`GROUP BY region\` sum over millions of CSV rows in constant memory per distinct region—built right into every Linux server and MacBook on Earth!

### Real-World Industry Application: Quick Pre-Ingestion Data Quality Profiling

Before writing a 200-line Python loader for an unfamiliar 3 GB vendor drop (\`vendor_orders.csv\`), run a **30-second terminal profiling checklist** using pure streaming tools:

\`\`\`bash
# 1. Count total rows (subtract 1 for header)
wc -l vendor_orders.csv

# 2. Inspect header + first 3 rows + last 3 rows (catches truncated footers!)
head -n 4 vendor_orders.csv
tail -n 3 vendor_orders.csv

# 3. Verify every row has the exact expected number of comma-separated columns (e.g., 6)
awk -F',' 'NF != 6 { print "Malformed line " NR ": " NF " fields" }' vendor_orders.csv | head -n 10

# 4. Check distinct values & distribution of the 'status' column (column 3)
cut -d',' -f3 vendor_orders.csv | tail -n +2 | sort | uniq -c | sort -rn

# 5. Split a stream with tee: save raw errors to disk AND count them in one single pass!
grep "ERROR" pipeline.log | tee errors_snapshot.log | wc -l
\`\`\`

That five-command workflow catches malformed rows, unexpected status strings (like \`"Cancelled"\` vs. \`"CANCELLED"\`), and truncated files **before** they poison your production database—all while using under 10 MB of RAM on an 8 GB Ryzen 3 laptop!`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Know When Simple Delimited Tools Break on CSVs',
          md: `\`cut\`, \`sed\`, and \`awk -F','\` split strictly on every literal comma—so they work great on clean logs and unquoted CSVs, but will misalign columns if a field contains an embedded quoted comma like \`"123 Main St, Apt 4"\`. When a CSV has quoted commas or multi-line fields, switch to Python’s \`csv\` module or DuckDB!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l3-q3',
              prompt:
                'Which command safely sums column 3 of a comma-delimited CSV file `payments.csv` **skipping the header row**?',
              options: [
                '`awk -F\',\' \'NR > 1 { sum += $3 } END { print sum }\' payments.csv`',
                '`cut -d\',\' -f3 payments.csv | uniq -c`',
                '`sed \'s/$3/sum/g\' payments.csv`',
                '`grep -c "," payments.csv`',
              ],
              answer: 0,
              explanation:
                'In `awk`, `-F\',\'` splits fields on commas, `NR > 1` skips the header row (line 1), `{ sum += $3 }` accumulates column 3 across all data rows, and `END { print sum }` prints the final total once at EOF.',
              tags: ['cli-awk', 'text-processing'],
            },
            {
              kind: 'fill',
              id: 'p1-m3-l3-q4',
              prompt:
                'To count how many times each unique IP address appears in column 1 of a space-separated log, you must pipe `cut -d\' \' -f1 access.log | ___ | uniq -c` so identical IPs become adjacent before counting.',
              answers: [['sort']],
              explanation:
                '`uniq -c` only collapses consecutive identical lines, so `sort` must always come immediately before `uniq`.',
              tags: ['cli-sort-uniq', 'cli-pipes'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m3-l3-ex1',
            title: 'Unix Pipeline: Rank Top Failing API Endpoints',
            difficulty: 'beginner',
            tags: ['cli-pipes', 'cli-grep', 'cli-cut', 'cli-sort-uniq'],
            xp: 75,
            cwd: '/home/learner',
            fs: {
              '/home/learner/logs/access.log': [
                '2026-11-15T10:00:01Z /api/orders 200',
                '2026-11-15T10:00:02Z /api/payments 500',
                '2026-11-15T10:00:03Z /api/checkout 502',
                '2026-11-15T10:00:04Z /api/payments 500',
                '2026-11-15T10:00:05Z /api/orders 200',
                '2026-11-15T10:00:06Z /api/payments 503',
                '2026-11-15T10:00:07Z /api/search 429',
                '2026-11-15T10:00:08Z /api/checkout 500',
                '2026-11-15T10:00:09Z /api/orders 200',
              ].join('\n') + '\n',
            },
            prompt: `Northstar Commerce's web access log is at \`/home/learner/logs/access.log\` (space-separated columns: \`timestamp endpoint status\`).

Build a streaming pipeline from \`/home/learner\`:

1. Create the directory \`/home/learner/reports\` (using \`mkdir -p\`).
2. Using a single pipeline with \`grep -v\`, \`cut\`, \`sort\`, \`uniq -c\`, and \`sort -rn\`, exclude \`200\` lines, extract column 2 (the endpoint path), count occurrences of each failing endpoint, sort highest-count first, and write the result to \`/home/learner/reports/top_errors.txt\`.
3. Count the total number of non-200 error lines and save that number to \`/home/learner/reports/error_count.txt\` (e.g., \`grep -v " 200" logs/access.log | wc -l > reports/error_count.txt\`).`,
            starter: `# Build your streaming Unix pipeline to rank failing endpoints and count total errors
`,
            hints: [
              'Create the output folder first: `mkdir -p reports`.',
              'Exclude healthy requests with `grep -v " 200" logs/access.log`, then slice field 2 with `cut -d" " -f2`.',
              'Sort before counting, then reverse-numeric sort: `grep -v " 200" logs/access.log | cut -d" " -f2 | sort | uniq -c | sort -rn > reports/top_errors.txt`.',
              'Count total error lines with `grep -v " 200" logs/access.log | wc -l > reports/error_count.txt`.',
            ],
            solution: `mkdir -p reports
grep -v " 200" logs/access.log | cut -d" " -f2 | sort | uniq -c | sort -rn > reports/top_errors.txt
grep -v " 200" logs/access.log | wc -l > reports/error_count.txt
cat reports/top_errors.txt`,
            solutionExplanation: `The pipeline streams every line once without creating intermediate temp files: \`grep -v " 200"\` keeps only the 6 failing requests, \`cut -d" " -f2\` isolates the endpoint column, \`sort | uniq -c\` groups and counts each endpoint (\`3 /api/payments\`, \`2 /api/checkout\`, \`1 /api/search\`), and \`sort -rn\` ranks the worst offender at the top!`,
            checks: [
              { type: 'fileExists', name: 'reports/top_errors.txt created', path: '/home/learner/reports/top_errors.txt' },
              {
                type: 'fileContains',
                name: 'top_errors.txt shows 3 failures for /api/payments',
                path: '/home/learner/reports/top_errors.txt',
                text: '3 /api/payments',
              },
              {
                type: 'fileContains',
                name: 'top_errors.txt shows 2 failures for /api/checkout',
                path: '/home/learner/reports/top_errors.txt',
                text: '2 /api/checkout',
              },
              {
                type: 'fileContains',
                name: 'top_errors.txt shows 1 failure for /api/search',
                path: '/home/learner/reports/top_errors.txt',
                text: '1 /api/search',
              },
              { type: 'fileExists', name: 'reports/error_count.txt created', path: '/home/learner/reports/error_count.txt' },
              {
                type: 'fileContains',
                name: 'error_count.txt records 6 total error lines',
                path: '/home/learner/reports/error_count.txt',
                text: '6',
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m3-l3-ex2',
            title: 'Clean Delimiters with sed & Sum CSV Revenue with awk',
            difficulty: 'intermediate',
            tags: ['cli-sed', 'cli-awk', 'cli-grep', 'text-processing'],
            xp: 75,
            cwd: '/home/learner/data',
            fs: {
              '/home/learner/data/eu_orders_raw.csv': [
                'order_id;region;status;amount',
                'EU-101;DE;DELIVERED;100',
                'EU-102;FR;CANCELLED;250',
                'EU-103;DE;DELIVERED;150',
                'EU-104;NL;SHIPPED;50',
                'EU-105;FR;CANCELLED;90',
              ].join('\n') + '\n',
            },
            prompt: `Northstar's European storefront exported a semicolon-delimited file \`/home/learner/data/eu_orders_raw.csv\` containing both valid and \`CANCELLED\` rows.

From \`/home/learner/data\`:

1. Convert all semicolons (\`;\`) to commas (\`,\`) using \`sed\` AND filter out all \`CANCELLED\` rows using \`grep -v\`, saving the cleaned comma-delimited CSV (including its header row!) to \`/home/learner/data/eu_orders_clean.csv\`.
2. Use \`awk\` on \`eu_orders_clean.csv\` (skipping the header row with \`NR > 1\`) to compute the sum of column 4 (\`amount\`) and save the result into \`/home/learner/data/eu_revenue.txt\`.`,
            starter: `# 1. Replace ';' with ',' and drop CANCELLED rows -> eu_orders_clean.csv
# 2. Sum column 4 (excluding header) with awk -> eu_revenue.txt
`,
            hints: [
              'Replace semicolons with commas using `sed "s/;/,/g" eu_orders_raw.csv`.',
              'Pipe that straight into `grep -v "CANCELLED"` and redirect to `eu_orders_clean.csv`.',
              'To sum column 4 with `awk`, pass `-F","` and skip line 1: `awk -F"," \'NR > 1 { sum += $4 } END { print sum }\' eu_orders_clean.csv > eu_revenue.txt`.',
              'The valid amounts are 100 + 150 + 50 = 300.',
            ],
            solution: `sed 's/;/,/g' eu_orders_raw.csv | grep -v "CANCELLED" > eu_orders_clean.csv
awk -F',' 'NR > 1 { sum += $4 } END { print sum }' eu_orders_clean.csv > eu_revenue.txt
cat eu_revenue.txt`,
            solutionExplanation: `\`sed 's/;/,/g'\` standardizes the delimiter to commas without mutating the raw input file (staying 100% portable across BSD macOS and GNU Linux!), \`grep -v "CANCELLED"\` removes cancelled records while keeping the header row intact, and \`awk\` accumulates \`$4\` across \`NR > 1\` to produce \`300\`.`,
            checks: [
              { type: 'fileExists', name: 'eu_orders_clean.csv created', path: '/home/learner/data/eu_orders_clean.csv' },
              {
                type: 'fileContains',
                name: 'eu_orders_clean.csv has comma-delimited header',
                path: '/home/learner/data/eu_orders_clean.csv',
                text: 'order_id,region,status,amount',
              },
              {
                type: 'fileContains',
                name: 'eu_orders_clean.csv contains cleaned EU-103 row',
                path: '/home/learner/data/eu_orders_clean.csv',
                text: 'EU-103,DE,DELIVERED,150',
              },
              { type: 'fileExists', name: 'eu_revenue.txt created', path: '/home/learner/data/eu_revenue.txt' },
              {
                type: 'fileContains',
                name: 'eu_revenue.txt contains exact sum 300',
                path: '/home/learner/data/eu_revenue.txt',
                text: '300',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Piping straight into `uniq -c` without running `sort` first, producing fragmented duplicate counts.',
        'Using GNU `sed -i \'s/a/b/g\' file` inside a script run on macOS (BSD `sed` expects an argument after `-i`, corrupting or failing!).',
        'Writing `2>&1 > file.log` in the wrong order—which sends `stderr` to the old terminal `stdout` instead of `file.log`. Always write `> file.log 2>&1`!',
        'Forgetting `NR > 1` in `awk` aggregations so the CSV header row inflates `count` by 1 and distorts averages.',
      ],
      troubleshooting: [
        {
          problem: '`sed -i \'s/foo/bar/g\' config.env` fails on macOS with `extra characters at the end of c command`.',
          fix: 'macOS uses BSD `sed`, requiring `sed -i \'\' \'s/foo/bar/g\' config.env`—or stay OS-agnostic by writing to a temp file and running `mv`.',
        },
        {
          problem: '`cut -d"," -f3 data.csv` splits a street address in the wrong column.',
          fix: 'The file contains commas inside quoted strings. Switch to Python’s `csv` module or DuckDB’s `read_csv_auto()`.',
        },
      ],
      references: [
        {
          title: 'GNU Grep Manual',
          url: 'https://www.gnu.org/software/grep/manual/grep.html',
          publisher: 'Free Software Foundation',
        },
        {
          title: 'GNU Awk (gawk) User’s Guide',
          url: 'https://www.gnu.org/software/gawk/manual/gawk.html',
          publisher: 'Free Software Foundation',
        },
        {
          title: 'GNU Sed Manual',
          url: 'https://www.gnu.org/software/sed/manual/sed.html',
          publisher: 'Free Software Foundation',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 4                                                            */
    /* ================================================================== */
    {
      id: 'p1-m3-l4-bash-scripting-scheduling',
      title: 'Production Bash Scripting & Job Scheduling (cron & launchd)',
      summary:
        'Write defensive, strict-mode Bash scripts with `set -euo pipefail` and error traps, and schedule reliable jobs using cron syntax across Linux, macOS `launchd`, and cloud orchestrators.',
      minutes: 50,
      tier: 'local',
      objectives: [
        'Explain each flag in `set -euo pipefail` and prevent silent pipeline corruption in Bash scripts.',
        'Use variables with double quotes, defaults (`${1:-default}`), conditionals, loops, functions, exit codes (`$?`), and `trap` cleanup.',
        'Construct and decode 5-field `cron` expressions (`m h dom mon dow`) and avoid the stripped `$PATH` cron pitfall.',
        'Compare local scheduling on Linux (`cron` / `systemd`) and macOS (`cron` Full Disk Access & `launchd` `.plist`) and recognize how cron syntax transfers to Airflow and cloud schedulers.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Defensive Bash Scripting Matters in Data Engineering

Even when your core transformations live in Python and SQL, **Bash scripts are the glue** holding data infrastructure together: CI/CD build steps, Docker entrypoints, database backup scripts, log rotation, and local automation wrappers.

By default, Bash is shockingly permissive: if line 4 fails to download a file, Bash cheerfully keeps running line 5 and loads an **empty file** into your data warehouse, then exits \`0\` (success)! That is why production Bash starts with **strict mode**.

### When NOT to Write a Bash Script

If a script grows past ~100 lines, needs JSON/YAML parsing, complex floating-point math, retry logic, or unit tests—**stop and write Python**. Use Bash for orchestrating CLI tools, moving files, and wiring short pipelines.

---

## Anatomy of a Production Bash Script

Every production script at Northstar Commerce opens with two non-negotiable lines:

\`\`\`bash
#!/usr/bin/env bash
set -euo pipefail
\`\`\`

1. **\`#!/usr/bin/env bash\` (Shebang):** Tells the OS kernel to find \`bash\` via \`$PATH\` rather than hardcoding \`/bin/bash\`, making the script portable across Linux and macOS (including newer Homebrew Bash).
2. **\`-e\` (\`errexit\`):** Immediately abort the script with a non-zero exit code if any command fails—no more silently continuing after a broken step!
3. **\`-u\` (\`nounset\`):** Treat referencing an undefined variable (like a typo \`$TAGRET_DIR\` instead of \`$TARGET_DIR\`) as an immediate fatal error instead of silently expanding to an empty string \`""\`!
4. **\`-o pipefail\`:** Normally a pipeline \`broken_cmd | grep foo\` returns the exit code of ONLY the **last** command (\`grep\`), hiding upstream failures! \`pipefail\` makes the entire pipeline fail if **any** command inside it fails.

### Variables, Quoting, Conditionals, Loops, Functions & \`trap\`

\`\`\`mermaid
flowchart TD
  START["1. #!/usr/bin/env bash + set -euo pipefail"] --> ARGS["2. Validate Positional Args ($1, $#)"]
  ARGS -->|"Missing arg"| ERR["Print usage to stderr >&2 & exit 1"]
  ARGS -->|"Valid"| TMP["3. Create scratch dir + register trap cleanup EXIT"]
  TMP --> WORK["4. Run pipeline functions / loops with quoted variables"]
  WORK -->|"Success or Crash!"| CLEAN["5. Trap fires automatically: rm -rf scratch dir"]
\`\`\`

Study this complete, idiomatic Bash template:

\`\`\`bash
#!/usr/bin/env bash
set -euo pipefail

# Validate required argument $1 (or supply a safe default with \${2:-default})
if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <input_log> [output_dir]" >&2
  exit 1
fi

INPUT_LOG="$1"
OUTPUT_DIR="\${2:-./reports}"
SCRATCH_DIR="$(mktemp -d)"

# Guaranteed cleanup on normal EXIT, error, or Ctrl+C (SIGINT)
cleanup() {
  rm -rf "\${SCRATCH_DIR}"
}
trap cleanup EXIT INT TERM

mkdir -p "\${OUTPUT_DIR}"

count_level() {
  local level="$1"
  local file="$2"
  grep -c "\${level}" "\${file}" || true
}

for level in ERROR WARN; do
  n="$(count_level "\${level}" "\${INPUT_LOG}")"
  echo "\${level}=\${n}" >> "\${OUTPUT_DIR}/counts.txt"
done

echo "Done! Exit status of last command was: $?"
\`\`\`

Notice four essential details:
- **Double-quote every variable** (\`"\${INPUT_LOG}"\`) so filenames with spaces don't split into two broken arguments.
- **Send errors to \`stderr\`** using \`>&2\` and return a non-zero **exit code** (\`exit 1\`). In POSIX, \`0\` means success; \`1–255\` means failure; \`$?\` holds the exit code of the most recent command.
- **\`|| true\` with \`grep -c\` under \`set -e\`:** \`grep\` exits \`1\` when it finds zero matches! Appending \`|| true\` prevents \`set -e\` from killing your script when a healthy log has zero errors.
- **\`trap cleanup EXIT\`:** Guarantees temporary scratch files are deleted even if the script crashes halfway through.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The `set -u` Lifesaver: Preventing `rm -rf /` Disasters',
          md: `Imagine writing \`rm -rf "\${STAGING_DIR}/"\` after misspelling \`STAGING_DIR\` as \`STAGNG_DIR\`. Without \`set -u\`, Bash silently expands \`"\${STAGNG_DIR}/"\` to \`"/"\`! With \`set -u\`, Bash aborts immediately with \`unbound variable\`. Never skip \`set -euo pipefail\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l4-q1',
              prompt:
                'Inside a Bash script, you run `curl -fsSL https://bad-url | grep "order_id" > out.txt`. Without `-o pipefail`, what happens if `curl` fails with exit code 22 while `grep` exits 0 or is masked?',
              options: [
                'Bash automatically retries `curl` three times',
                'Without `-o pipefail`, a pipeline only checks the exit code of its last command—hiding upstream command failures inside pipes',
                '`-o pipefail` disables all Unix pipes in the script',
                'Without `-o pipefail`, Bash always reboots the host',
              ],
              answer: 1,
              explanation:
                'By default Bash reports only the exit status of the rightmost command in a pipeline. Adding `set -o pipefail` forces a pipeline to return the exit code of the rightmost failing command (non-zero if ANY stage fails).',
              tags: ['bash-strict-mode', 'cli-pipes'],
            },
            {
              kind: 'fill',
              id: 'p1-m3-l4-q2',
              prompt:
                'In Bash, the special variable `___` expands to the numeric exit status code of the most recently executed command (`0` for success, non-zero for failure).',
              answers: [['$?']],
              explanation:
                '`$?` stores the exit code of the last executed command, while `$#` stores the count of positional arguments and `$1` stores the first argument.',
              tags: ['bash-scripting', 'exit-codes'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Deterministic Scheduling: \`cron\` & macOS \`launchd\`

Once a script works manually, you need it to run automatically at 06:00 every weekday. The universal language for time-based schedules across Linux, **Apache Airflow**, **AWS EventBridge**, **GCP Cloud Scheduler**, and **Kubernetes CronJobs** is the **5-field cron expression**:

\`\`\`text
┌───────────── minute (0 - 59)
│ ┌───────────── hour (0 - 23)
│ │ ┌───────────── day of month (1 - 31)
│ │ │ ┌───────────── month (1 - 12)
│ │ │ │ ┌───────────── day of week (0 - 6, Sunday = 0 or 7)
│ │ │ │ │
* * * * *  /absolute/path/to/command >> /absolute/path/to/job.log 2>&1
\`\`\`

### Real-World Cron Patterns to Know by Heart

| Cron Expression | Schedule Meaning | Data Engineering Use Case |
| :--- | :--- | :--- |
| \`0 6 * * 1-5\` | 06:00 AM, Monday through Friday | Weekday morning executive dashboard refresh |
| \`*/15 9-17 * * 1-5\` | Every 15 minutes from 9:00 AM–5:59 PM on weekdays | Business-hours order sync |
| \`30 2 * * *\` | Every day at 02:30 AM | Nightly full warehouse snapshot |
| \`0 0 1 * *\` | Midnight on the 1st of every month | Monthly billing archive |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m3-l4-q3',
              prompt:
                'Which 5-field cron expression executes a job **every 15 minutes between 9:00 AM and 5:59 PM, Monday through Friday**?',
              options: [
                '`15 9-17 * * 1-5`',
                '`*/15 9-17 * * 1-5`',
                '`0 9-17/15 * * 1-5`',
                '`*/15 * 9-17 * 1-5`',
              ],
              answer: 1,
              explanation:
                '`*/15` in field 1 means every 15 minutes (0, 15, 30, 45); `9-17` in field 2 covers hours 9 through 17; `* *` means every day of month and every month; `1-5` in field 5 means Monday through Friday. Option 0 (`15 9-17`) runs only once per hour at `:15`.',
              tags: ['cron-scheduling'],
            },
          ],
        },
        {
          type: 'text',
          md: `### The #1 Cron Bug: Stripped \`$PATH\`!

When \`cron\` runs your script, it does **NOT** load your \`~/.zshrc\` or \`~/.bashrc\`! Its default \`$PATH\` is usually just \`/usr/bin:/bin\`. A script that works interactively when you type \`uv run etl.py\` fails silently in cron with \`uv: command not found\`.

**Three mandatory rules for every crontab entry:**
1. Use **absolute paths** for BOTH the executable (\`/opt/homebrew/bin/uv\`, \`/usr/bin/python3\`) AND every input/output file.
2. Redirect **both \`stdout\` and \`stderr\`** to a persistent log file (\`>> /path/to/cron_etl.log 2>&1\`).
3. List your current user crontab with \`crontab -l\` and edit it safely with \`crontab -e\`.

### Local Setup: macOS (\`launchd\` + \`cron\`) vs. Linux (\`cron\` + \`systemd\`)

Both setups are **100% built-in, free ($0), and consume < 5 MB RAM** (effortless on an 8 GB Ryzen 3 laptop and a 16 GB MacBook Air M5):

- **Linux (Ubuntu / Debian):**
  - Check cron daemon: \`systemctl status cron\` (if missing: \`sudo apt update && sudo apt install -y cron\`).
  - Schedule via \`crontab -e\` (or modern \`systemd\` user timers in \`~/.config/systemd/user/\` for missed-run catchup when a laptop wakes from sleep!).
- **macOS (Apple Silicon & Intel):**
  - \`crontab\` works natively, **but** on macOS Sonoma/Sequoia you must grant \`/usr/sbin/cron\` **Full Disk Access** (*System Settings → Privacy & Security → Full Disk Access → + → Cmd+Shift+G → \`/usr/sbin/cron\`*) so it can read files in \`~/Documents\`.
  - macOS's preferred native scheduler is **\`launchd\`** (controlled with \`launchctl\`), using XML Property List (\`.plist\`) files stored in \`~/Library/LaunchAgents/\`. Bonus: if your MacBook was asleep at 06:00 AM, \`launchd\` automatically runs the missed job when you open the lid—whereas classic \`cron\` simply skips it!

### Worked Example: macOS \`launchd\` \`.plist\` vs. Linux \`crontab\` Entry

Compare scheduling the exact same 06:00 AM daily pipeline script on both platforms:

**Linux (\`crontab -e\`):**
\`\`\`cron
0 6 * * 1-5 /usr/bin/bash /home/learner/scripts/daily_triage.sh >> /home/learner/logs/daily_triage.log 2>&1
\`\`\`

**macOS Native \`launchd\` (\`~/Library/LaunchAgents/com.northstar.triage.plist\`):**
\`\`\`xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.northstar.triage</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>/Users/learner/scripts/daily_triage.sh</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key><integer>6</integer>
    <key>Minute</key><integer>0</integer>
  </dict>
  <key>StandardOutPath</key><string>/Users/learner/logs/triage.out.log</string>
  <key>StandardErrorPath</key><string>/Users/learner/logs/triage.err.log</string>
</dict>
</plist>
\`\`\`

Load it once with \`launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.northstar.triage.plist\` (and unload with \`launchctl bootout\`).

### Cross-OS Portability Trap: BSD (macOS) vs. GNU (Linux) \`date\` & \`sed\`
Two flags break more cross-platform Bash ETL scripts than any others when moving between a MacBook Air and a Linux CI runner:
- **Computing yesterday's partition date:**
  - **Linux (GNU \`date\`):** \`date -d "yesterday" +%Y-%m-%d\`
  - **macOS (BSD \`date\`):** \`date -v-1d +%Y-%m-%d\` (GNU \`-d\` throws \`illegal option\` on macOS!)
  - **Portable fix in data pipelines:** Either check \`uname -s\` or delegate date math to one line of Python: \`python3 -c 'from datetime import date, timedelta; print(date.today() - timedelta(days=1))'\`!
- **In-place edits with \`sed -i\`:** GNU Linux uses \`sed -i 's/;/,/g' file.csv\`, whereas macOS BSD requires an explicit empty backup extension \`sed -i '' 's/;/,/g' file.csv\` — or even better, avoid in-place edits and stream \`sed 's/;/,/g' in.csv > out.csv\` cleanly!

### Real-World Industry Application: Passing Arguments & Safe Dry-Runs

Production Bash scripts always support safe argument checking and clear exit codes so orchestrators like Airflow or GitHub Actions know immediately whether a step succeeded (\`0\`) or failed (non-zero). Whenever your script validates inputs, prints help text, or cleans up temporary files via \`trap\`, you eliminate an entire class of flaky 3:00 AM operational failures.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Why Learn Cron Syntax Even If macOS Uses `launchd`?',
          md: `Every cloud and modern orchestration tool speaks 5-field cron syntax: **Apache Airflow** (\`schedule="0 6 * * 1-5"\`), **GitHub Actions** (\`on: schedule: - cron:\`), **AWS EventBridge**, **GCP Cloud Scheduler**, and **Kubernetes CronJobs**. Learning cron once pays dividends for your entire data engineering career.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m3-l4-q4',
              prompt:
                'When `cron` executes a scheduled job, it automatically loads `~/.zshrc` and `~/.bashrc` so you never need absolute binary paths like `/opt/homebrew/bin/python3`.',
              answer: false,
              explanation:
                'False! `cron` runs in a minimal non-interactive environment with a stripped `$PATH` (`/usr/bin:/bin`) and does NOT source user dotfiles. Always specify absolute paths for binaries, scripts, and log files.',
              tags: ['cron-scheduling', 'env-vars'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m3-l4-ex1',
            title: 'Author & Execute a Strict-Mode Log-Filtering Bash Script',
            difficulty: 'intermediate',
            tags: ['bash-scripting', 'bash-strict-mode', 'permissions'],
            xp: 75,
            cwd: '/home/learner',
            fs: {
              '/home/learner/logs/etl.log': [
                '2026-11-16T03:00:01Z INFO Starting Northstar nightly load',
                '2026-11-16T03:01:10Z WARN Retrying API page 4 after 429',
                '2026-11-16T03:02:44Z CRITICAL Database connection lost on warehouse_prod',
                '2026-11-16T03:03:05Z INFO Fallback write to local staging succeeded',
                '2026-11-16T03:04:12Z CRITICAL Schema mismatch detected in orders_raw',
              ].join('\n') + '\n',
            },
            prompt: `Create and run a strict-mode Bash script that extracts critical alerts from \`/home/learner/logs/etl.log\`:

1. Create directories \`/home/learner/scripts\` and \`/home/learner/output\` (\`mkdir -p\`).
2. Create \`/home/learner/scripts/filter_critical.sh\` containing:
   - Shebang \`#!/usr/bin/env bash\`
   - Strict mode \`set -euo pipefail\`
   - A command that extracts all \`CRITICAL\` lines from \`/home/learner/logs/etl.log\` into \`/home/learner/output/critical.log\`
3. Mark \`/home/learner/scripts/filter_critical.sh\` executable with \`chmod 755\`.
4. Run the script via \`bash /home/learner/scripts/filter_critical.sh\` and confirm \`/home/learner/output/critical.log\` was generated!`,
            starter: `# 1. Create scripts/ and output/ directories
# 2. Write /home/learner/scripts/filter_critical.sh with shebang + set -euo pipefail
# 3. chmod 755 and execute it with bash
`,
            hints: [
              'Start with `mkdir -p /home/learner/scripts /home/learner/output`.',
              'Write the script lines cleanly using `echo`: `echo \'#!/usr/bin/env bash\' > /home/learner/scripts/filter_critical.sh` and `echo \'set -euo pipefail\' >> /home/learner/scripts/filter_critical.sh`.',
              'Add the filtering command: `echo \'grep "CRITICAL" /home/learner/logs/etl.log > /home/learner/output/critical.log\' >> /home/learner/scripts/filter_critical.sh`.',
              'Set permissions and execute: `chmod 755 /home/learner/scripts/filter_critical.sh` and `bash /home/learner/scripts/filter_critical.sh`.',
            ],
            solution: `mkdir -p /home/learner/scripts /home/learner/output
echo '#!/usr/bin/env bash' > /home/learner/scripts/filter_critical.sh
echo 'set -euo pipefail' >> /home/learner/scripts/filter_critical.sh
echo 'grep "CRITICAL" /home/learner/logs/etl.log > /home/learner/output/critical.log' >> /home/learner/scripts/filter_critical.sh
chmod 755 /home/learner/scripts/filter_critical.sh
bash /home/learner/scripts/filter_critical.sh
cat /home/learner/output/critical.log`,
            solutionExplanation: `Using single-quoted \`echo\` writes exact literal lines (preserving \`#!/usr/bin/env bash\` and \`set -euo pipefail\`) into the script file. Setting \`chmod 755\` (\`rwxr-xr-x\`) marks the script executable, and running \`bash /home/learner/scripts/filter_critical.sh\` produces \`/home/learner/output/critical.log\` containing both \`CRITICAL\` incidents using absolute paths—making it cron-ready!`,
            checks: [
              { type: 'fileExists', name: 'filter_critical.sh created', path: '/home/learner/scripts/filter_critical.sh' },
              {
                type: 'fileContains',
                name: 'Script includes portable bash shebang',
                path: '/home/learner/scripts/filter_critical.sh',
                text: '#!/usr/bin/env bash',
              },
              {
                type: 'fileContains',
                name: 'Script enforces set -euo pipefail',
                path: '/home/learner/scripts/filter_critical.sh',
                text: 'set -euo pipefail',
              },
              {
                type: 'mode',
                name: 'filter_critical.sh has mode rwxr-xr-x (755)',
                path: '/home/learner/scripts/filter_critical.sh',
                mode: 'rwxr-xr-x',
              },
              { type: 'fileExists', name: 'output/critical.log generated by script', path: '/home/learner/output/critical.log' },
              {
                type: 'fileContains',
                name: 'critical.log contains Database connection lost alert',
                path: '/home/learner/output/critical.log',
                text: 'Database connection lost',
              },
              {
                type: 'fileContains',
                name: 'critical.log contains Schema mismatch alert',
                path: '/home/learner/output/critical.log',
                text: 'Schema mismatch',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Omitting `set -euo pipefail`, allowing broken upstream commands in pipes or undefined variables to proceed silently.',
        'Forgetting to quote variables (`"$FILE"`), causing scripts to crash or misbehave on paths with spaces.',
        'Using relative paths or bare tool names (`uv`, `python3`) inside crontab entries without absolute paths.',
        'Forgetting `>> /path/to/job.log 2>&1` on cron jobs, leaving failures completely invisible.',
      ],
      troubleshooting: [
        {
          problem: 'My cron job works in my macOS Terminal, but fails silently when scheduled via `crontab -e`.',
          fix: '1) Replace relative paths and bare commands with absolute paths (`which python3`). 2) Redirect `>> /tmp/cron.log 2>&1` to capture the real error. 3) Grant `/usr/sbin/cron` Full Disk Access in macOS System Settings.',
        },
        {
          problem: 'My strict-mode script exits unexpectedly on a `grep` line even when the input log is completely healthy!',
          fix: '`grep` returns exit code `1` when zero lines match, which triggers `set -e`. Use `grep "ERROR" app.log || true` when zero matches is an acceptable outcome.',
        },
      ],
      references: [
        {
          title: 'GNU Bash Reference Manual — The Set Builtin',
          url: 'https://www.gnu.org/software/bash/manual/html_node/The-Set-Builtin.html',
          publisher: 'Free Software Foundation',
        },
        {
          title: 'Linux man-pages — crontab(5) Tables for Driving Cron',
          url: 'https://man7.org/linux/man-pages/man5/crontab.5.html',
          publisher: 'Linux man-pages Project',
        },
        {
          title: 'Apple Developer Documentation — Scheduling Timed Jobs with launchd',
          url: 'https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/ScheduledJobs.html',
          publisher: 'Apple Inc.',
        },
      ],
    },
  ],

  /* ================================================================== */
  /* MODULE 3 QUIZ (12 mixed questions)                                  */
  /* ================================================================== */
  quiz: [
    {
      kind: 'mcq',
      id: 'p1-m3-q1',
      prompt: 'Which POSIX directory conventionally holds temporary scratch files that may be cleared on system reboot?',
      options: ['/etc', '/bin', '/tmp', '/var/log'],
      answer: 2,
      explanation:
        '`/tmp` is designated for temporary scratch files. `/etc` stores system configs, `/bin` stores core binaries, and `/var/log` stores logs.',
      tags: ['filesystem'],
    },
    {
      kind: 'mcq',
      id: 'p1-m3-q2',
      prompt: 'What octal permission value matches `rw-r--r--`?',
      options: ['755', '750', '644', '600'],
      answer: 2,
      explanation:
        '`rw-` = 4+2 = 6, `r--` = 4, `r--` = 4 → `644`.',
      tags: ['permissions'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m3-q3',
      prompt: '`kill -9 <PID>` (`SIGKILL`) allows a database process to catch the signal and flush dirty write buffers cleanly before exiting.',
      answer: false,
      explanation:
        'False! `SIGKILL (9)` cannot be caught, blocked, or ignored—the kernel terminates the process immediately. Use `SIGTERM (15)` (`kill -15`) first for graceful shutdown.',
      tags: ['processes-signals'],
    },
    {
      kind: 'fill',
      id: 'p1-m3-q4',
      prompt:
        'When you type a command name like `git` without a path, the shell searches the colon-separated list of directories stored in the `___` environment variable.',
      answers: [['PATH', '$PATH']],
      explanation:
        'The `$PATH` environment variable tells the shell which directories to search (in left-to-right order) for executable binaries.',
      tags: ['env-vars'],
    },
    {
      kind: 'mcq',
      id: 'p1-m3-q5',
      prompt:
        'Which package manager command installs `jq` on an Ubuntu/Debian Linux laptop vs. an Apple Silicon MacBook Air?',
      options: [
        'Linux: `brew install jq`; macOS: `apt install jq`',
        'Linux: `sudo apt install -y jq`; macOS: `brew install jq`',
        'Both platforms use `chmod install jq`',
        'Both platforms require compiling C source code by hand',
      ],
      answer: 1,
      explanation:
        'Ubuntu/Debian Linux uses APT (`sudo apt update && sudo apt install -y jq`), while macOS uses Homebrew (`brew install jq`).',
      tags: ['package-managers', 'macos-linux-diff'],
    },
    {
      kind: 'mcq',
      id: 'p1-m3-q6',
      prompt: 'Which file descriptor numbers correspond to `stdin`, `stdout`, and `stderr` in POSIX?',
      options: [
        'stdin=1, stdout=2, stderr=3',
        'stdin=0, stdout=1, stderr=2',
        'stdin=2, stdout=1, stderr=0',
        'stdin=0, stdout=2, stderr=1',
      ],
      answer: 1,
      explanation:
        'POSIX defines FD `0` = `stdin`, FD `1` = `stdout`, and FD `2` = `stderr`. That is why `2>/dev/null` suppresses `stderr`!',
      tags: ['cli-streams'],
    },
    {
      kind: 'mcq',
      id: 'p1-m3-q7',
      prompt:
        'You want to strip all commented lines starting with `#` AND all completely empty lines from `pipeline.conf`. Which `grep` invocation does this?',
      options: [
        '`grep -E "^#|^$" pipeline.conf`',
        '`grep -E -v "^#|^$" pipeline.conf`',
        '`grep -i "#" pipeline.conf`',
        '`grep -c "^$" pipeline.conf`',
      ],
      answer: 1,
      explanation:
        '`-E` enables extended regex alternation (`|`), `^#|^$` matches comment lines or empty lines, and `-v` inverts the match to keep only active configuration lines.',
      tags: ['cli-grep', 'text-processing'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m3-q8',
      prompt:
        'Because `sed -i \'s/a/b/g\' file.txt` works identically on GNU Linux and BSD macOS, it is the safest in-place edit syntax for cross-platform scripts.',
      answer: false,
      explanation:
        'False! macOS ships BSD `sed`, which requires an explicit backup suffix (`sed -i \'\' \'s/a/b/g\' file.txt`), whereas GNU `sed` rejects a space-separated `\'\'`. For portable scripts, redirect to a temp file and `mv`.',
      tags: ['cli-sed', 'macos-linux-diff'],
    },
    {
      kind: 'mcq',
      id: 'p1-m3-q9',
      prompt: 'In `awk -F\',\' \'NR > 1 { total += $3 } END { print total }\' orders.csv`, what does `NR > 1` ensure?',
      options: [
        'Only rows where column 1 is greater than 1 are summed',
        'The header row (record number 1) is skipped before accumulating column 3',
        'Only the first line is printed',
        'The file is sorted in reverse order',
      ],
      answer: 1,
      explanation:
        '`NR` stands for Number of Record (current 1-based line number). `NR > 1` skips the CSV header on line 1.',
      tags: ['cli-awk'],
    },
    {
      kind: 'mcq',
      id: 'p1-m3-q10',
      prompt: 'In `set -euo pipefail`, what specific bug does the `-u` flag prevent?',
      options: [
        'Ignoring errors in piped commands',
        'Silently expanding undefined/misspelled variable names into empty strings',
        'Running scripts without a shebang',
        'Printing stdout to `/dev/null`',
      ],
      answer: 1,
      explanation:
        '`-u` (`nounset`) immediately aborts the script if you reference an unset variable, preventing catastrophic bugs like `rm -rf "${TYPO_VAR}/"`.',
      tags: ['bash-strict-mode'],
    },
    {
      kind: 'fill',
      id: 'p1-m3-q11',
      prompt:
        'To guarantee a Bash script removes its temporary scratch directory even when aborted with `Ctrl+C` or an error, register a cleanup function using the Bash builtin `___ cleanup EXIT INT TERM`.',
      answers: [['trap']],
      explanation:
        '`trap` intercepts shell exit and kernel signals (`EXIT`, `INT`, `TERM`) to execute cleanup code deterministically.',
      tags: ['bash-scripting'],
    },
    {
      kind: 'mcq',
      id: 'p1-m3-q12',
      prompt: 'When does the cron expression `0 6 * * 1-5` run?',
      options: [
        'Every 6 minutes on the 1st through 5th of every month',
        'At 06:00 AM every weekday (Monday through Friday)',
        'At 00:06 AM on Sundays only',
        'Every hour from 1:00 AM to 5:00 AM on June 1st',
      ],
      answer: 1,
      explanation:
        'Field 1 (`0`) = minute 0, Field 2 (`6`) = 06:00, Field 3 (`*`) = any day of month, Field 4 (`*`) = any month, Field 5 (`1-5`) = Monday through Friday.',
      tags: ['cron-scheduling'],
    },
  ],

  /* ================================================================== */
  /* MODULE 3 ASSIGNMENT                                                 */
  /* ================================================================== */
  assignment: {
    title: 'Assignment: Production Log-Analysis & Data Triage Bash Script',
    md: `### Scenario
Northstar Commerce's overnight checkout batch produced two raw artifacts inside \`/home/learner/prod/\`:
- \`checkout.log\` — space-separated operational log (\`timestamp level service message\`)
- \`orders.csv\` — comma-separated order feed (\`order_id,region,status,amount\`) containing some \`INVALID\` corrupted rows

Your team lead wants a **repeatable, strict-mode Bash script** (\`/home/learner/prod/triage.sh\`) that can run manually or via cron without relying on Python:
1. Opens with \`#!/usr/bin/env bash\` and \`set -euo pipefail\`.
2. Creates \`/home/learner/prod/reports\` with \`mkdir -p\`.
3. Extracts all \`ERROR\` lines from \`/home/learner/prod/checkout.log\` into \`/home/learner/prod/reports/errors.log\`.
4. Counts how many \`ERROR\` entries each service (column 3 of \`checkout.log\`) generated, sorted highest first, saving into \`/home/learner/prod/reports/service_error_counts.txt\`.
5. Removes \`INVALID\` rows from \`/home/learner/prod/orders.csv\` into \`/home/learner/prod/reports/valid_orders.csv\`.
6. Sums column 4 (\`amount\`) of \`valid_orders.csv\` (excluding the header!) using \`awk\`, writing the total into \`/home/learner/prod/reports/valid_revenue.txt\`.
7. Sets \`triage.sh\` permissions to \`750\` (\`rwxr-x---\`) and executes it!`,
    exercise: {
      kind: 'cli',
      id: 'p1-m3-assign-ex',
      title: 'Build & Run Northstar’s Strict-Mode Log & CSV Triage Script',
      difficulty: 'intermediate',
      tags: ['bash-scripting', 'bash-strict-mode', 'cli-pipes', 'cli-awk', 'permissions'],
      xp: 125,
      cwd: '/home/learner/prod',
      fs: {
        '/home/learner/prod/checkout.log': [
          '2026-11-16T01:00:01Z INFO cart loaded_session',
          '2026-11-16T01:00:04Z ERROR payments gateway_timeout',
          '2026-11-16T01:00:09Z ERROR inventory stock_lock_failed',
          '2026-11-16T01:00:12Z WARN shipping slow_quote',
          '2026-11-16T01:00:18Z ERROR payments card_declined_502',
          '2026-11-16T01:00:25Z ERROR payments gateway_timeout',
          '2026-11-16T01:00:31Z INFO checkout batch_complete',
        ].join('\n') + '\n',
        '/home/learner/prod/orders.csv': [
          'order_id,region,status,amount',
          'ORD-901,US,VALID,120',
          'ORD-902,EU,INVALID,999',
          'ORD-903,US,VALID,80',
          'ORD-904,APAC,VALID,50',
          'ORD-905,EU,INVALID,400',
        ].join('\n') + '\n',
      },
      prompt: `Create, harden (\`chmod 750\`), and execute \`/home/learner/prod/triage.sh\` so it generates all four report files under \`/home/learner/prod/reports/\`:

- \`/home/learner/prod/reports/errors.log\` (all \`ERROR\` lines from \`checkout.log\`)
- \`/home/learner/prod/reports/service_error_counts.txt\` (sorted error count per service—column 3—highest count first)
- \`/home/learner/prod/reports/valid_orders.csv\` (\`orders.csv\` with \`INVALID\` rows removed, header preserved)
- \`/home/learner/prod/reports/valid_revenue.txt\` (sum of column 4 from \`valid_orders.csv\`, excluding header = \`250\`)

Make sure \`triage.sh\` includes \`#!/usr/bin/env bash\` and \`set -euo pipefail\`, has mode \`750\` (\`rwxr-x---\`), and actually runs cleanly with \`bash /home/learner/prod/triage.sh\`!`,
      starter: `# Write /home/learner/prod/triage.sh, chmod 750, and run it
`,
      hints: [
        'Start writing `/home/learner/prod/triage.sh` with `echo \'#!/usr/bin/env bash\' > /home/learner/prod/triage.sh` and `echo \'set -euo pipefail\' >> /home/learner/prod/triage.sh`.',
        'Inside the script, add `mkdir -p /home/learner/prod/reports` and `grep "ERROR" /home/learner/prod/checkout.log > /home/learner/prod/reports/errors.log`.',
        'Count errors per service (field 3) with: `cut -d" " -f3 /home/learner/prod/reports/errors.log | sort | uniq -c | sort -rn > /home/learner/prod/reports/service_error_counts.txt`.',
        'Clean orders and sum revenue with: `grep -v "INVALID" /home/learner/prod/orders.csv > /home/learner/prod/reports/valid_orders.csv` and `echo "awk -F, \'NR > 1 { sum += \\$4 } END { print sum }\' /home/learner/prod/reports/valid_orders.csv > /home/learner/prod/reports/valid_revenue.txt" >> /home/learner/prod/triage.sh`, then `chmod 750 /home/learner/prod/triage.sh` and `bash /home/learner/prod/triage.sh`.',
      ],
      solution: `echo '#!/usr/bin/env bash' > /home/learner/prod/triage.sh
echo 'set -euo pipefail' >> /home/learner/prod/triage.sh
echo 'mkdir -p /home/learner/prod/reports' >> /home/learner/prod/triage.sh
echo 'grep "ERROR" /home/learner/prod/checkout.log > /home/learner/prod/reports/errors.log' >> /home/learner/prod/triage.sh
echo 'cut -d" " -f3 /home/learner/prod/reports/errors.log | sort | uniq -c | sort -rn > /home/learner/prod/reports/service_error_counts.txt' >> /home/learner/prod/triage.sh
echo 'grep -v "INVALID" /home/learner/prod/orders.csv > /home/learner/prod/reports/valid_orders.csv' >> /home/learner/prod/triage.sh
echo "awk -F, 'NR > 1 { sum += \\$4 } END { print sum }' /home/learner/prod/reports/valid_orders.csv > /home/learner/prod/reports/valid_revenue.txt" >> /home/learner/prod/triage.sh
chmod 750 /home/learner/prod/triage.sh
bash /home/learner/prod/triage.sh
cat /home/learner/prod/reports/service_error_counts.txt
cat /home/learner/prod/reports/valid_revenue.txt`,
      solutionExplanation: `\`triage.sh\` applies every Module 3 production practice together:
- Portable shebang + \`set -euo pipefail\` + absolute paths (safe for \`cron\` or Airflow BashOperator).
- Team-only executable permissions (\`750\` / \`rwxr-x---\`).
- Pure streaming Unix utilities (\`grep\`, \`cut\`, \`sort | uniq -c | sort -rn\`, \`awk\`) isolating 3 \`payments\` errors, 1 \`inventory\` error, removing \`INVALID\` orders, and summing valid order revenue (\`120 + 80 + 50 = 250\`) in constant RAM.`,
      checks: [
        { type: 'fileExists', name: 'triage.sh created', path: '/home/learner/prod/triage.sh' },
        { type: 'fileContains', name: 'triage.sh has bash shebang', path: '/home/learner/prod/triage.sh', text: '#!/usr/bin/env bash' },
        { type: 'fileContains', name: 'triage.sh enables set -euo pipefail', path: '/home/learner/prod/triage.sh', text: 'set -euo pipefail' },
        { type: 'mode', name: 'triage.sh has mode rwxr-x--- (750)', path: '/home/learner/prod/triage.sh', mode: 'rwxr-x---' },
        { type: 'fileExists', name: 'reports/errors.log generated', path: '/home/learner/prod/reports/errors.log' },
        {
          type: 'fileContains',
          name: 'service_error_counts.txt ranks 3 payments errors',
          path: '/home/learner/prod/reports/service_error_counts.txt',
          text: '3 payments',
        },
        {
          type: 'fileContains',
          name: 'service_error_counts.txt includes 1 inventory error',
          path: '/home/learner/prod/reports/service_error_counts.txt',
          text: '1 inventory',
        },
        {
          type: 'fileContains',
          name: 'valid_orders.csv keeps header and valid rows',
          path: '/home/learner/prod/reports/valid_orders.csv',
          text: 'ORD-901,US,VALID,120',
        },
        {
          type: 'fileContains',
          name: 'valid_revenue.txt equals 250',
          path: '/home/learner/prod/reports/valid_revenue.txt',
          text: '250',
        },
      ],
    },
  },
};
