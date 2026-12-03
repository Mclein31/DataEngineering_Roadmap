import type { Module } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* Module 1 — Containers with Docker                                    */
/* ------------------------------------------------------------------ */

export const m1Containers: Module = {
  id: 'p7-m1-containers',
  title: 'Containers for Data Engineering',
  summary:
    'Package pipelines so they run the same on a MacBook, an old Linux laptop and a production server: images, layers, production Dockerfiles, and a Docker Compose stack with Postgres, health checks and memory limits.',
  objectives: [
    'Explain what a container is (a process isolated with namespaces and limited with cgroups) and how it differs from a virtual machine.',
    'Predict which Dockerfile steps the build cache reuses, and order instructions so dependency installs stay cached.',
    'Write a multi-stage, slim, non-root Dockerfile with a .dockerignore that keeps secrets and data out of the image.',
    'Run a Postgres + pipeline stack with Docker Compose using named volumes, service DNS, health checks, secrets and memory limits.',
    'Choose a container runtime for macOS (Docker Desktop, Colima, OrbStack) and Linux (docker.io / Docker CE, Podman) and budget memory on an 8 GB machine.',
  ],
  lessons: [
    /* ================================================================ */
    /* L1 — Why containers, images vs containers, layers and the cache  */
    /* ================================================================ */
    {
      id: 'p7-m1-l1-containers-images-layers',
      title: 'Why Containers: Images, Containers, Layers and the Build Cache',
      summary:
        'Learn what problem containers solve for data teams, what an image and a container really are, how layers and the build cache work, and how to run Docker on macOS and Linux within a small memory budget.',
      minutes: 55,
      tier: 'container',
      objectives: [
        'Describe the "works on my machine" problem and how containers solve it for data pipelines.',
        'Explain namespaces, cgroups and the shared kernel, and compare containers with virtual machines.',
        'Distinguish an image (read-only layers) from a container (a running process plus a writable layer).',
        'Predict build-cache hits and misses and order Dockerfile steps for fast rebuilds.',
        'Install and size a container runtime on macOS (Apple Silicon) and Linux.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The problem: "it works on my machine"

ShopFlow is a mid-sized e-commerce company, and you have just joined its data team. Every night a Python job called the **orders loader** reads yesterday's orders from the shop's API, cleans them with pandas and writes them into a PostgreSQL warehouse. It runs fine on Priya's MacBook. On the team's old Linux build server it crashes with:

\`\`\`text
ImportError: libpq.so.5: cannot open shared object file: No such file or directory
\`\`\`

The server has a different Python version, no PostgreSQL client library, and an older pandas that someone installed globally two years ago for another job. Nobody wrote any of this down. This is the classic **"works on my machine"** problem, and data teams hit it constantly because pipelines depend on a long chain of things outside the code:

- an **interpreter version** (Python 3.12, not 3.9),
- **Python packages** pinned to versions that agree with each other (pandas, psycopg, pyarrow),
- **system libraries** (libpq for Postgres, a C compiler for some wheels, CA certificates for HTTPS),
- **configuration** (environment variables, time zone, locale),
- **neighbouring services** (a Postgres 17 database, an object store, maybe Airflow).

Virtual environments (\`uv venv\`, \`python -m venv\`) solve only the second item. A **container** packages *all* of the first four into one artefact, an **image**, that starts the same way on a MacBook Air, an 8 GB Ryzen laptop, a CI runner and a cloud server. For the fifth item, Docker Compose (lesson 3) starts the neighbouring services next to it.

### What containers give a data team

1. **Reproducibility.** The image digest \`sha256:3f1c...\` identifies exactly the bytes that ran last night. You can re-run a backfill six months later with the same code and libraries.
2. **Isolation.** The orders loader can use pandas 2.2 while the marketing job uses pandas 1.5, on the same server, without fighting.
3. **Portability.** Orchestrators (Airflow's \`DockerOperator\` and \`KubernetesPodOperator\`), serverless batch services (AWS Batch, Cloud Run jobs, Azure Container Apps jobs) and Kubernetes all run *images*. Build once, run anywhere that speaks the OCI image format.
4. **Disposable infrastructure.** You can start a real PostgreSQL 17 for a test in two seconds and delete it afterwards, instead of installing a database on your laptop forever.

### When NOT to reach for a container

- **Quick exploration.** A notebook against a CSV is faster with a local virtual environment. Containerize when something needs to run *unattended* or *somewhere else*.
- **Desktop GUI tools.** DBeaver or Obsidian in a container is pain without benefit.
- **When the platform already isolates you.** Managed services (BigQuery, Snowflake, AWS Glue) run your SQL or code in their own sandbox; you do not ship them an image.
- **As a security boundary on its own.** Containers share the host kernel. They are good isolation for *your own* code, not a sandbox for untrusted code.
`,
        },
        {
          type: 'text',
          md: md`
## What a container actually is

A container is **not** a small virtual machine. It is an ordinary Linux **process** that the kernel lies to:

- **Namespaces** give the process its own view of the system: its own process tree (it thinks it is PID 1), its own network interfaces and ports, its own hostname, its own mount table (so it sees the image's filesystem as \`/\`), and its own user IDs.
- **Control groups (cgroups)** put limits on what the process may consume: at most 512 MB of RAM, at most 1.5 CPUs, at most N processes. If it exceeds the memory limit, the kernel's OOM killer stops it.
- **The kernel is shared.** There is only one kernel: the host's. That is why a container starts in milliseconds and costs almost no memory beyond what the program itself uses.

\`\`\`mermaid
flowchart TB
  subgraph VM["Virtual machines"]
    direction TB
    A1["App A + libs"] --> G1["Guest OS kernel"]
    A2["App B + libs"] --> G2["Guest OS kernel"]
    G1 --> H1["Hypervisor"]
    G2 --> H1
    H1 --> HW1["Hardware"]
  end
  subgraph CT["Containers"]
    direction TB
    C1["orders-loader<br/>python 3.12 + pandas"] --> K["One shared Linux kernel<br/>(namespaces + cgroups)"]
    C2["postgres:17"] --> K
    K --> HW2["Hardware"]
  end
\`\`\`

| | Virtual machine | Container |
|---|---|---|
| Boots | A full guest OS kernel | Just your process |
| Start time | 10–60 s | well under 1 s |
| Memory overhead | hundreds of MB per VM | a few MB per container |
| Isolation | Strong (separate kernel) | Good, but the kernel is shared |
| Runs a different OS kernel? | Yes (Windows on Linux, etc.) | No: Linux containers need a Linux kernel |

That last row matters on a Mac. macOS does not have a Linux kernel, so **every container runtime on macOS runs one small Linux VM** and starts your containers inside it. Docker Desktop, Colima and OrbStack all do this; they differ in how that VM is managed and how much memory it reserves. On Linux there is no VM: containers run directly on your kernel, which is why the old Ryzen laptop is actually a very efficient Docker host.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m1-l1-q1',
              prompt: 'Which Linux kernel feature enforces "this container may use at most 512 MB of RAM"?',
              options: ['Namespaces', 'Control groups (cgroups)', 'The union filesystem', 'The image digest'],
              answer: 1,
              explanation:
                'cgroups limit and account for resources (memory, CPU, PIDs). Namespaces control what a process can *see* (PIDs, network, mounts), not how much it may *use*. The union filesystem stacks image layers, and a digest identifies image content.',
              tags: ['docker-fundamentals'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m1-l1-q2',
              prompt:
                'On an Apple Silicon MacBook, Docker containers run directly on the macOS kernel without any virtual machine.',
              answer: false,
              explanation:
                'Linux containers need a Linux kernel. Docker Desktop, Colima and OrbStack all run a lightweight Linux VM on macOS and start containers inside it. That VM\'s memory setting is the main thing to tune on a Mac.',
              tags: ['docker-fundamentals', 'docker-macos'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Images vs containers

Two words get mixed up all the time:

- An **image** is a read-only template: a stack of filesystem **layers** plus metadata (default command, environment variables, user, exposed ports). Think of it as a class, or a frozen snapshot.
- A **container** is a running (or stopped) instance of an image: a process, plus a thin **writable layer** on top of the image layers. Think of it as an object created from the class.

You can start ten containers from one image; they share the read-only layers on disk and each gets its own writable layer. When you delete a container, its writable layer is gone. **Anything you need to keep must go to a volume** (lesson 3) or to an external system such as your warehouse or object store.

### Layers

Each filesystem-changing instruction in a Dockerfile (\`FROM\`, \`COPY\`, \`ADD\`, \`RUN\`) produces a **layer**: a tarball of the files that step added, changed or deleted. Layers are content-addressed (identified by a SHA-256 hash of their contents), so two images built on \`python:3.12-slim\` store that base only once, and pulling an image only downloads the layers you do not already have.

Deleting a file in a later layer does **not** shrink the image: the earlier layer still contains it, and the later layer just hides it. This is why \`RUN apt-get install ... && rm -rf /var/lib/apt/lists/*\` must be *one* \`RUN\`, and why a secret copied in one layer and deleted in the next is still recoverable from the image.

### Tags and digests

\`postgres:17-alpine\` is a **tag**: a movable, human-friendly label. The maintainers re-point it when they ship 17.2, 17.3 and so on. \`postgres@sha256:…\` is a **digest**: the immutable hash of one exact image. Production pipelines pin at least a specific version tag (\`python:3.12-slim\`, never \`latest\`), and teams that need bit-for-bit reproducibility pin the digest too.

### Your first commands

\`\`\`bash
# Download an image (layers are cached locally afterwards)
docker pull postgres:17-alpine

# Run a throwaway Postgres: -d detached, --rm delete on stop, -e env var, -p host:container port
docker run -d --rm --name pg-scratch \\
  -e POSTGRES_PASSWORD=devonly \\
  -p 127.0.0.1:5432:5432 \\
  postgres:17-alpine

docker ps                         # running containers
docker logs -f pg-scratch          # follow its logs (Ctrl+C to stop following)
docker exec -it pg-scratch psql -U postgres -c 'select version();'
docker stats --no-stream           # memory/CPU per container right now
docker stop pg-scratch             # --rm deletes it (and its writable layer) on stop

docker images                      # local images and their sizes
docker system df                   # disk used by images, containers, volumes, build cache
docker image prune                 # delete dangling images; add -a to delete all unused images
\`\`\`

Notice \`-p 127.0.0.1:5432:5432\`. Without the \`127.0.0.1:\` prefix Docker publishes the port on **all** network interfaces, so anyone on the café Wi-Fi could try to log in to your database. Bind to localhost unless you really mean to share it.
`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Treat containers as disposable',
          md: md`
If you ever find yourself running \`docker exec\` to \`pip install\` something into a running container "just to fix it", stop. That change lives in the writable layer and disappears with the container. Put the fix in the Dockerfile, rebuild, and replace the container. Containers are cattle, not pets.
`,
        },
        {
          type: 'text',
          md: md`
## The build cache: why instruction order matters

\`docker build\` executes the Dockerfile top to bottom. Before running each step it asks: *have I run exactly this step, on exactly this parent layer, before?* If yes, it reuses the stored layer and prints \`CACHED\`. The rules are:

1. A step can only be cached if **every step before it was cached** (its parent layer must be identical).
2. The **instruction text** must be identical. Changing \`python:3.12-slim\` to \`python:3.13-slim\`, or adding a flag to a \`RUN\`, is a miss.
3. For \`COPY\` and \`ADD\`, the **content of the copied files** must be unchanged. Docker checksums the files; timestamps do not matter.
4. \`RUN\` steps are cached on their text alone. Docker does not know that \`apt-get update\` would fetch newer packages today, which is why you use \`--no-cache\` or \`--pull\` for periodic clean rebuilds.
5. **Once one step misses, every later step re-runs.**

Rule 5 is the one that wastes hours. Look at this naive Dockerfile for the orders loader:

\`\`\`dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY . .                                   # copies code AND requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
CMD ["python", "-m", "loader"]
\`\`\`

Change one line in \`loader/main.py\` and \`COPY . .\` misses (a copied file changed), so \`pip install\` re-runs and downloads pandas, pyarrow and psycopg again: two minutes on a good connection, much longer on a slow laptop. The fix is to copy the dependency manifest first, install, and only then copy the code that changes often:

\`\`\`dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .                    # changes rarely
RUN pip install --no-cache-dir -r requirements.txt
COPY loader/ ./loader/                     # changes on every commit
CMD ["python", "-m", "loader"]
\`\`\`

Now a code change misses only at \`COPY loader/\`. The expensive install is \`CACHED\` and the rebuild takes a second. **Order instructions from least to most frequently changing.** The exercise below makes you implement the cache rules so you can predict this without running Docker.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-layer-cache',
            title: 'Simulate the Docker build cache',
            difficulty: 'intermediate',
            tags: ['docker-build-cache', 'python-functions'],
            prompt: md`
Implement \`plan_build(previous, current, changed_files)\` so it predicts, for every step of a Dockerfile, whether \`docker build\` will print **CACHED** or will **BUILD** the step again.

- \`previous\`: list of instruction strings from the last successful build, in order (\`[]\` means there is no cache yet).
- \`current\`: list of dicts \`{"instruction": str, "copies": list[str]}\`. \`copies\` lists the build-context paths a \`COPY\`/\`ADD\` reads: a file (\`"requirements.txt"\`), a directory ending in \`/\` (\`"loader/"\`), or \`"."\` for the whole context. Other instructions have \`"copies": []\`.
- \`changed_files\`: set of context file paths whose content changed since the previous build.

Rules (the real ones, simplified):

1. Step \`i\` can be \`"CACHED"\` only if every earlier step was cached, \`i < len(previous)\`, and its instruction text equals \`previous[i]\`.
2. A step with copies is additionally a miss if any changed file is matched: \`"."\` matches every file, \`"dir/"\` matches files starting with \`dir/\`, anything else must be equal to the file path.
3. After the first \`"BUILD"\`, every later step is \`"BUILD"\`.

Return a list with one \`"CACHED"\` or \`"BUILD"\` per step in \`current\`. The tests compare the naive and the cache-friendly Dockerfiles from the lesson.
`,
            starter: md`
def copies_changed(copies, changed_files):
    """True if any path in changed_files is matched by one of the COPY sources in copies."""
    # Your code here
    return False


def plan_build(previous, current, changed_files):
    # Your code here: walk the steps in order and apply the three rules.
    return ["BUILD" for _ in current]


naive = [
    {"instruction": "FROM python:3.12-slim", "copies": []},
    {"instruction": "WORKDIR /app", "copies": []},
    {"instruction": "COPY . .", "copies": ["."]},
    {"instruction": "RUN pip install --no-cache-dir -r requirements.txt", "copies": []},
    {"instruction": 'CMD ["python", "-m", "loader"]', "copies": []},
]
previous = [s["instruction"] for s in naive]
print(plan_build(previous, naive, {"loader/main.py"}))
`,
            solution: md`
def copies_changed(copies, changed_files):
    """True if any path in changed_files is matched by one of the COPY sources in copies."""
    for src in copies:
        for path in changed_files:
            if src == ".":
                return True
            if src.endswith("/") and path.startswith(src):
                return True
            if path == src:
                return True
    return False


def plan_build(previous, current, changed_files):
    plan = []
    cache_ok = True
    for i, step in enumerate(current):
        if cache_ok:
            same_text = i < len(previous) and previous[i] == step["instruction"]
            if not same_text or copies_changed(step.get("copies", []), changed_files):
                cache_ok = False
        plan.append("CACHED" if cache_ok else "BUILD")
    return plan


naive = [
    {"instruction": "FROM python:3.12-slim", "copies": []},
    {"instruction": "WORKDIR /app", "copies": []},
    {"instruction": "COPY . .", "copies": ["."]},
    {"instruction": "RUN pip install --no-cache-dir -r requirements.txt", "copies": []},
    {"instruction": 'CMD ["python", "-m", "loader"]', "copies": []},
]
previous = [s["instruction"] for s in naive]
print(plan_build(previous, naive, {"loader/main.py"}))
`,
            tests: [
              {
                name: 'Naive Dockerfile: a code change re-runs pip install',
                code: md`
_naive = [
    {"instruction": "FROM python:3.12-slim", "copies": []},
    {"instruction": "WORKDIR /app", "copies": []},
    {"instruction": "COPY . .", "copies": ["."]},
    {"instruction": "RUN pip install --no-cache-dir -r requirements.txt", "copies": []},
    {"instruction": 'CMD ["python", "-m", "loader"]', "copies": []},
]
_prev = [s["instruction"] for s in _naive]
_got = plan_build(_prev, _naive, {"loader/main.py"})
assert _got == ["CACHED", "CACHED", "BUILD", "BUILD", "BUILD"], f"COPY . . sees the changed file, so it and everything after it rebuild. Got {_got}"
`,
              },
              {
                name: 'Cache-friendly Dockerfile: only the code layer rebuilds',
                code: md`
_good = [
    {"instruction": "FROM python:3.12-slim", "copies": []},
    {"instruction": "WORKDIR /app", "copies": []},
    {"instruction": "COPY requirements.txt .", "copies": ["requirements.txt"]},
    {"instruction": "RUN pip install --no-cache-dir -r requirements.txt", "copies": []},
    {"instruction": "COPY loader/ ./loader/", "copies": ["loader/"]},
    {"instruction": 'CMD ["python", "-m", "loader"]', "copies": []},
]
_prev = [s["instruction"] for s in _good]
_got = plan_build(_prev, _good, {"loader/main.py"})
assert _got == ["CACHED", "CACHED", "CACHED", "CACHED", "BUILD", "BUILD"], f"Only COPY loader/ and later should rebuild. Got {_got}"
_got2 = plan_build(_prev, _good, {"requirements.txt"})
assert _got2 == ["CACHED", "CACHED", "BUILD", "BUILD", "BUILD", "BUILD"], f"A changed requirements.txt invalidates the install. Got {_got2}"
_got3 = plan_build(_prev, _good, {"README.md"})
assert _got3 == ["CACHED"] * 6, f"README.md is not copied by any step, so everything is cached. Got {_got3}"
`,
              },
              {
                name: 'Changed instruction text or no cache at all',
                code: md`
_steps = [
    {"instruction": "FROM python:3.13-slim", "copies": []},
    {"instruction": "WORKDIR /app", "copies": []},
]
_got = plan_build(["FROM python:3.12-slim", "WORKDIR /app"], _steps, set())
assert _got == ["BUILD", "BUILD"], f"A new base image invalidates every step. Got {_got}"
_got = plan_build([], _steps, set())
assert _got == ["BUILD", "BUILD"], f"With no previous build nothing can be cached. Got {_got}"
_got = plan_build(["FROM python:3.13-slim"], _steps, set())
assert _got == ["CACHED", "BUILD"], f"A step that did not exist in the previous build is a miss. Got {_got}"
`,
              },
              {
                name: 'Directory matching is by prefix, not substring',
                code: md`
assert copies_changed(["loader/"], {"loader/io/read.py"}) is True, "loader/ must match nested files"
assert copies_changed(["loader/"], {"tests/loader/test_x.py"}) is False, "tests/loader/... is not inside loader/"
assert copies_changed(["requirements.txt"], {"requirements-dev.txt"}) is False, "file sources match exact paths only"
assert copies_changed(["."], {"anything.txt"}) is True, "'.' matches the whole build context"
`,
              },
            ],
            hints: [
              'Keep a boolean `cache_ok` that starts as True and can only ever flip to False.',
              'For each step: if `cache_ok` is still True, check the instruction text against `previous[i]` (guard `i < len(previous)`) and call `copies_changed`; if either fails, set `cache_ok = False`.',
              'In `copies_changed`, loop over sources and changed files: `src == "."`, `src.endswith("/") and path.startswith(src)`, or `path == src` means changed.',
              'Append `"CACHED" if cache_ok else "BUILD"` after updating the flag, so the first miss is itself a BUILD.',
            ],
            solutionExplanation: md`
The function walks the steps once with a single flag. The flag models rule 3: a layer's cache key includes its **parent layer**, so once one layer changes, every child's key changes too. That is why the naive file's \`COPY . .\` (which sees every file) drags the expensive \`pip install\` along with it, while the cache-friendly file isolates the code change at the last \`COPY\`.

\`copies_changed\` uses a prefix check for directories (\`"loader/"\` must not match \`"tests/loader/..."\`) and exact equality for files. Real Docker checksums file contents and also honours \`.dockerignore\`, which is why ignored files can never invalidate the cache. You will write one in the next lesson.
`,
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m1-l1-q3',
              prompt: md`
A Dockerfile has \`COPY requirements.txt .\` → \`RUN pip install ...\` → \`COPY src/ ./src/\`. You edit only \`src/etl.py\`. Which steps re-run?
`,
              options: [
                'All of them, because the image changed',
                'Only `COPY src/ ./src/` and the steps after it',
                '`RUN pip install` and everything after it',
                'None, Docker caches by timestamp',
              ],
              answer: 1,
              explanation:
                'The first miss is the COPY whose source contains the changed file; earlier steps stay cached and later ones rebuild. Docker compares file contents (checksums), not timestamps, and a changed image does not invalidate earlier layers.',
              tags: ['docker-build-cache'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m1-l1-q4',
              prompt: md`Writing \`RUN rm secrets.txt\` in a later step removes the file's bytes from the final image, so it is safe to have copied it earlier.`,
              answer: false,
              explanation:
                'The earlier layer still contains the file; the later layer only hides it. Anyone with the image can extract older layers. Never copy secrets into an image; use build secrets or runtime environment variables and a .dockerignore.',
              tags: ['docker-layers', 'docker-security'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Running containers on your machines

You will practise on two machines: a **MacBook Air (Apple Silicon, 16 GB)** and an **old Linux laptop (Ryzen 3 3250U, 8 GB)**. Both are fine for this phase if you control memory.

### macOS (Apple Silicon): pick one runtime

| Runtime | Cost | Notes |
|---|---|---|
| **Docker Desktop** | Free for personal use, education, open source and small businesses (fewer than 250 employees *and* under USD 10 million revenue); paid subscription otherwise | Official GUI, includes Compose and BuildKit. Set the VM memory explicitly in *Settings → Resources*. |
| **Colima** | Free, open source | Command-line only; uses the regular \`docker\` CLI. Very light. |
| **OrbStack** | Free for personal use, paid for commercial use | Fast start-up and low idle memory; drop-in \`docker\` CLI. |

A light, free setup with Colima:

\`\`\`bash
brew install colima docker docker-compose
# 2 CPUs and 4 GB is plenty for Postgres + a Python job; raise to 6 GB for Airflow later
colima start --cpu 2 --memory 4 --disk 30
docker context ls          # "colima" should be the active context
docker run --rm hello-world
colima stop                # frees the VM's memory when you are done studying
\`\`\`

Homebrew's \`docker-compose\` installs the Compose plugin binary (Compose v2 and v5 are both current and behave the same; the latest release in December 2026 is 5.8); follow the caveat it prints (adding \`cliPluginsExtraDirs\` to \`~/.docker/config.json\`) so that \`docker compose\` (with a space) works.

**Architecture note:** Apple Silicon is \`arm64\`. Most official images (python, postgres, apache/airflow) are multi-architecture, so the right variant is pulled automatically. If an image is amd64-only you will see a platform warning; \`--platform linux/amd64\` runs it under emulation, slowly.

### Linux (Ubuntu / Debian-like): no VM needed

\`\`\`bash
# Option A: Ubuntu's own packages (simple, slightly older versions)
sudo apt update
sudo apt install -y docker.io docker-compose-v2
# Option B: Docker's official repository for the latest Docker CE:
#   https://docs.docker.com/engine/install/ubuntu/

sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"   # log out and back in afterwards
docker run --rm hello-world
\`\`\`

**Podman** is a daemonless, rootless alternative with a Docker-compatible CLI (\`sudo apt install podman\`, then \`podman run ...\`). It is a good choice if you would rather not have a root-owned daemon; \`podman compose\` delegates to a Compose provider.

### The memory budget

| Item | 8 GB Linux laptop | 16 GB MacBook |
|---|---|---|
| OS, browser with this academy, editor | ~3 GB | ~5 GB |
| Container VM overhead | none (native) | ~0.5 GB |
| Postgres 17 (idle, small data) | 50–150 MB | 50–150 MB |
| Python pipeline with pandas | 200 MB – 1 GB | 200 MB – 1 GB |
| Airflow (Compose, several containers) | 3–4 GB: tight, use standalone instead | 4 GB: fine |

Rules of thumb for the 8 GB laptop: close the browser tabs you do not need, run **one stack at a time**, give every container a memory limit (lesson 3), and stop stacks when you finish (\`docker compose down\`). \`docker stats\` and \`free -h\` tell you where the memory went.
`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The docker group is root',
          md: md`
Adding yourself to the \`docker\` group on Linux saves typing \`sudo\`, but any member of that group can start a container that mounts \`/\` and edits any file on the host. On a personal study laptop that trade-off is acceptable; on shared servers use rootless Docker or Podman instead.
`,
        },
        {
          type: 'text',
          md: md`
## How data teams use this at work

At ShopFlow, every scheduled job is a container image built by CI and pushed to a registry (Amazon ECR, Google Artifact Registry, GitHub Container Registry). A job is defined as *image + command + environment*, for example \`registry/shopflow/orders-loader:2026.11.30-a1b2c3d\` with \`python -m loader --date 2026-11-29\`. Airflow (module 2) does not install pandas on its workers; it asks Kubernetes or a batch service to run that image. When a run fails at 03:00, the on-call engineer pulls the *same tag* on a laptop and reproduces it with the same inputs.

Locally, the team never installs databases by hand. A \`compose.yaml\` in each repository starts Postgres, an S3-compatible object store and whatever else the tests need, and \`docker compose down -v\` wipes it all. New joiners are productive on day one because "set up your machine" is now "install a container runtime and run one command".
`,
        },
      ],
      commonMistakes: [
        'Thinking a container is a lightweight VM and expecting it to keep files after it is removed. Only volumes and external systems persist data.',
        'Copying the whole project before installing dependencies, so every code change re-runs a multi-minute `pip install`.',
        'Publishing database ports on all interfaces (`-p 5432:5432`) instead of `127.0.0.1:5432:5432` on laptops.',
        'Using `latest` tags, so the same Dockerfile builds a different image next month.',
        'Leaving stopped containers, dangling images and build cache around until the disk is full; check `docker system df` regularly.',
      ],
      troubleshooting: [
        {
          problem: '`Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?`',
          fix: 'On macOS start the runtime (`colima start`, or open Docker Desktop / OrbStack). On Linux run `sudo systemctl start docker` and check that your user is in the `docker` group (`groups`), logging out and in after `usermod`.',
        },
        {
          problem: '`permission denied while trying to connect to the Docker daemon socket` on Linux',
          fix: 'Run `sudo usermod -aG docker "$USER"`, then log out and back in (or run `newgrp docker` in the current shell). Alternatively use Podman rootless.',
        },
        {
          problem: 'A container exits immediately with status 137',
          fix: '137 = killed by signal 9, usually the out-of-memory killer. Check `docker inspect <name> --format "{{.State.OOMKilled}}"`, raise the memory limit or the Colima/Docker Desktop VM memory, or process data in smaller chunks.',
        },
        {
          problem: '`no matching manifest for linux/arm64/v8` on Apple Silicon',
          fix: 'The image has no arm64 variant. Look for a multi-arch alternative, or run it with `--platform linux/amd64` (emulated and slower).',
        },
      ],
      references: [
        { title: 'Docker overview', url: 'https://docs.docker.com/get-started/docker-overview/', publisher: 'Docker' },
        { title: 'Docker build cache', url: 'https://docs.docker.com/build/cache/', publisher: 'Docker' },
        { title: 'Install Docker Engine on Ubuntu', url: 'https://docs.docker.com/engine/install/ubuntu/', publisher: 'Docker' },
        { title: 'Linux post-installation steps for Docker Engine', url: 'https://docs.docker.com/engine/install/linux-postinstall/', publisher: 'Docker' },
        { title: 'Colima: container runtimes on macOS', url: 'https://github.com/abiosoft/colima', publisher: 'Colima project' },
        { title: 'namespaces(7) — Linux manual page', url: 'https://man7.org/linux/man-pages/man7/namespaces.7.html', publisher: 'man7.org' },
        { title: 'cgroups(7) — Linux manual page', url: 'https://man7.org/linux/man-pages/man7/cgroups.7.html', publisher: 'man7.org' },
      ],
    },

    /* ================================================================ */
    /* L2 — Production Dockerfiles                                       */
    /* ================================================================ */
    {
      id: 'p7-m1-l2-production-dockerfiles',
      title: 'Production Dockerfiles: Multi-Stage, Slim, Non-Root',
      summary:
        'Write Dockerfiles that are small, fast to rebuild, secure by default and free of secrets: base image choice, multi-stage builds with uv, non-root users, .dockerignore, exec-form commands and linting.',
      minutes: 60,
      tier: 'container',
      objectives: [
        'Choose between full, slim, Alpine and distroless base images for Python data jobs.',
        'Write a multi-stage Dockerfile that builds dependencies in one stage and ships only the runtime.',
        'Run containers as a non-root user and keep secrets out of image layers with .dockerignore and build secrets.',
        'Explain exec form vs shell form for CMD/ENTRYPOINT and why PID 1 must receive signals.',
        'Build a Dockerfile linter that flags the most common production problems.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why the Dockerfile deserves care

Lesson 1 showed that instruction order decides rebuild speed. In production, three more things matter:

- **Size.** A 1.2 GB image takes minutes to pull on every new node and every CI run, and costs registry storage and network egress. A 150 MB image pulls in seconds.
- **Attack surface.** Every package in the image is something a vulnerability scanner will flag and an attacker might use. A full Debian image ships compilers, \`curl\`, \`git\` and hundreds of libraries your loader never calls.
- **Privilege.** By default a container's process runs as **root** (UID 0) inside the container. If the process is compromised, or a bug writes to the wrong path, root makes it worse.

The goal is an image that contains your code, its runtime dependencies, and nothing else, running as an unprivileged user.

## Anatomy of a Dockerfile

| Instruction | What it does |
|---|---|
| \`FROM image AS name\` | Starts a **stage** from a base image; \`AS name\` lets later stages refer to it. |
| \`WORKDIR /app\` | Sets (and creates) the working directory for later steps and for the container. |
| \`COPY src dest\` | Copies files from the build context (or \`--from=stage\`) into the image. |
| \`ADD src dest\` | Like COPY, but can also fetch URLs and auto-extract tar archives. Prefer COPY for local files: it does exactly one thing. |
| \`RUN cmd\` | Runs a command at **build** time and stores the result as a layer. |
| \`ENV KEY=value\` | Sets an environment variable at build time *and* at run time. Visible to anyone with the image. |
| \`ARG KEY=default\` | A build-time variable (\`--build-arg\`); also recorded in image history. Not for secrets. |
| \`USER app\` | The user that later RUN steps and the container's process run as. |
| \`EXPOSE 8080\` | Documents a port; does not publish it. |
| \`HEALTHCHECK CMD ...\` | A command Docker runs periodically to mark the container healthy/unhealthy. |
| \`ENTRYPOINT [...]\` / \`CMD [...]\` | What runs when the container starts. CMD supplies default arguments that \`docker run image args\` can override. |

## Choosing a base image

| Base | Approx. size | Good for | Watch out |
|---|---|---|---|
| \`python:3.12\` | ~1 GB | Building wheels that need compilers | Far too big to ship |
| \`python:3.12-slim\` | ~120–150 MB | **Default for data jobs** | Add only the system libraries you need |
| \`python:3.12-alpine\` | ~50–60 MB | Tiny pure-Python tools | Uses musl libc: many wheels (pandas, pyarrow, psycopg binary) have no musl build or compile slowly from source. Usually *slower to build* and not smaller in the end. |
| distroless / chiselled images | small | Hardened production runtimes | No shell, so debugging needs a separate debug image |

For pandas/pyarrow/psycopg pipelines, start from **slim**. Alpine is a common beginner trap for Python data work.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m1-l2-q1',
              prompt:
                'Your loader uses pandas, pyarrow and psycopg. Which base image is usually the best starting point?',
              options: ['`python:3.12` (full)', '`python:3.12-slim`', '`python:3.12-alpine`', '`ubuntu:latest` with Python installed by apt'],
              answer: 1,
              explanation:
                'Slim is Debian-based (glibc), so prebuilt manylinux wheels install directly, and it omits compilers and docs. Full is ~1 GB; Alpine\'s musl libc forces many data libraries to compile from source; and ubuntu:latest is both unpinned and larger.',
              tags: ['dockerfile-best-practices'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m1-l2-q2',
              prompt: md`\`ARG DB_PASSWORD\` with \`docker build --build-arg DB_PASSWORD=...\` is a safe way to pass a password into an image.`,
              answer: false,
              explanation:
                'Build arguments are recorded in the image history (`docker history`) and can be read by anyone with the image. Use BuildKit secret mounts at build time, and environment variables or secret files at run time.',
              tags: ['docker-security'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Multi-stage builds

A **multi-stage** Dockerfile has several \`FROM\` lines. Earlier stages can contain compilers, caches and build tools; the final stage copies only the finished artefacts out of them. Everything left behind in earlier stages is not part of the shipped image.

Here is ShopFlow's orders-loader Dockerfile, using **uv** (the fast Python package manager you met in phase 2) and a lock file:

\`\`\`dockerfile
# syntax=docker/dockerfile:1

############################
# Stage 1: build the virtualenv
############################
FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
WORKDIR /app

# Dependencies first (cache-friendly): only the manifests are copied
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \\
    uv sync --frozen --no-dev --no-install-project

# Then the code, which changes often
COPY loader/ ./loader/
RUN --mount=type=cache,target=/root/.cache/uv \\
    uv sync --frozen --no-dev

############################
# Stage 2: the runtime image
############################
FROM python:3.12-slim AS runtime
RUN useradd --create-home --uid 10001 app
WORKDIR /app
COPY --from=build --chown=app:app /app /app
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
USER app
ENTRYPOINT ["python", "-m", "loader"]
CMD ["--help"]
\`\`\`

Things to notice:

- **\`--mount=type=cache\`** (a BuildKit feature) keeps uv's download cache *between builds* without putting it in a layer. You get fast rebuilds and a small image.
- **\`--frozen\`** installs exactly what \`uv.lock\` says. The image is reproducible: the same lock file gives the same packages.
- The pinning is deliberate: \`python:3.12-slim\` is pinned to a minor version. (\`uv:latest\` is acceptable for a build tool that does not ship in the runtime stage, but many teams pin it too.)
- The runtime stage creates a user with a fixed UID (\`10001\`) and switches to it with \`USER app\` **after** copying files, so files are owned by \`app\` via \`--chown\`.
- \`PYTHONUNBUFFERED=1\` makes \`print\` and logging appear immediately in \`docker logs\`, which matters when a job is killed and you need its last lines.

If you use plain pip and a \`requirements.txt\` instead of uv, the shape is the same: in the build stage run \`python -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r requirements.txt\`, then copy \`/opt/venv\` into the runtime stage.

\`\`\`mermaid
flowchart LR
  ctx["Build context<br/>(filtered by .dockerignore)"] --> b["Stage build<br/>python:3.12-slim + uv<br/>download cache, compilers"]
  b -- "COPY --from=build /app" --> r["Stage runtime<br/>python:3.12-slim<br/>.venv + code, USER app"]
  b -. "left behind" .-> x["uv cache, build tools"]
  r --> img["Shipped image ~200 MB"]
\`\`\`

## Keep secrets and junk out: .dockerignore

When you run \`docker build .\`, the CLI sends the **build context** (the directory) to the builder. Without a \`.dockerignore\` that includes your \`.git\` history, your \`.venv\`, gigabytes of sample data, and your \`.env\` file with real passwords. A careless \`COPY . .\` then bakes all of it into a layer, and changes to any of those files bust the cache.

A good starting \`.dockerignore\` for a Python data project:

\`\`\`text
.git
.venv
__pycache__
*.pyc
.env
data/
target/
logs/
.pytest_cache
\`\`\`

Patterns follow Go's \`filepath.Match\` rules with \`**\` support. \`.env\` excludes exactly the file \`.env\` (not \`.env.example\`); a line starting with \`!\` re-includes something an earlier pattern excluded.

For a secret that is genuinely needed **during the build** (for example a token for a private package index), use a BuildKit secret mount. The secret is available to that one \`RUN\` and never stored in a layer:

\`\`\`dockerfile
RUN --mount=type=secret,id=pypi_token \\
    PIP_INDEX_URL="https://__token__:$(cat /run/secrets/pypi_token)@pypi.example.com/simple" \\
    pip install --no-cache-dir -r requirements.txt
\`\`\`

\`\`\`bash
docker build --secret id=pypi_token,src=$HOME/.secrets/pypi_token -t orders-loader:dev .
\`\`\`

Runtime secrets (the warehouse password) are passed when the container *starts*: environment variables from a secret manager, or files mounted by Compose/Kubernetes. Never \`ENV PG_PASSWORD=...\` in a Dockerfile.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p7-ex-dockerignore',
            title: 'Prepare a clean build context',
            difficulty: 'beginner',
            tags: ['docker-security', 'dockerignore', 'cli-redirection'],
            prompt: md`
The \`orders-loader\` project in your home directory is about to get a Dockerfile, but its build context is full of things that must never reach an image. Using the shell:

1. \`cd\` into \`orders-loader\`.
2. Create a \`.dockerignore\` that excludes, one pattern per line: \`.git\`, \`.venv\`, \`__pycache__\`, \`*.pyc\`, \`.env\` and \`data/\`.
3. Teammates still need to know which variables the loader expects. Create \`.env.example\` containing the same variable **names** as \`.env\` but with **empty values** (for example \`PG_PASSWORD=\`). Generate it from \`.env\` with \`sed\` instead of typing it, so it never drifts.
4. Print the finished \`.dockerignore\` with \`cat\` so you can check it.

Tip: \`printf 'a\nb\n' > file\` writes several lines at once; \`>>\` appends one more.
`,
            fs: {
              'orders-loader/loader/__init__.py': '',
              'orders-loader/loader/main.py': 'import os\n\nprint("loading orders for", os.environ.get("RUN_DATE", "yesterday"))\n',
              'orders-loader/requirements.txt': 'pandas==2.2.3\npsycopg[binary]==3.2.3\n',
              'orders-loader/.env': 'PG_HOST=postgres\nPG_USER=shopflow\nPG_PASSWORD=s3cr3t-dev-only\nPG_DB=shopflow\n',
              'orders-loader/data/raw/orders_2026-11-29.json': '[{"order_id": 1, "amount": 19.99}]\n',
              'orders-loader/.venv/pyvenv.cfg': 'home = /usr/bin\nversion = 3.12.7\n',
              'orders-loader/loader/__pycache__/main.cpython-312.pyc': 'compiled-bytes',
            },
            starter: md`
cd orders-loader
ls -a
cat .env
`,
            solution: md`
cd orders-loader
printf '.git\n.venv\n__pycache__\n*.pyc\n.env\ndata/\n' > .dockerignore
sed 's/=.*/=/' .env > .env.example
cat .dockerignore
cat .env.example
`,
            checks: [
              { type: 'fileContains', name: '.dockerignore excludes .git', path: '/home/learner/orders-loader/.dockerignore', text: '.git' },
              { type: 'fileContains', name: '.dockerignore excludes .venv', path: '/home/learner/orders-loader/.dockerignore', text: '.venv' },
              { type: 'fileContains', name: '.dockerignore excludes __pycache__', path: '/home/learner/orders-loader/.dockerignore', text: '__pycache__' },
              { type: 'fileContains', name: '.dockerignore excludes *.pyc', path: '/home/learner/orders-loader/.dockerignore', text: '*.pyc' },
              { type: 'fileContains', name: '.dockerignore excludes .env', path: '/home/learner/orders-loader/.dockerignore', text: '.env' },
              { type: 'fileContains', name: '.dockerignore excludes data/', path: '/home/learner/orders-loader/.dockerignore', text: 'data/' },
              { type: 'fileContains', name: '.env.example keeps the variable names', path: '/home/learner/orders-loader/.env.example', text: 'PG_HOST=\nPG_USER=' },
              { type: 'fileContains', name: '.env.example has an empty password', path: '/home/learner/orders-loader/.env.example', text: 'PG_PASSWORD=\nPG_DB=' },
              { type: 'outputContains', name: 'You printed the .dockerignore', text: '__pycache__\n*.pyc' },
            ],
            hints: [
              'Start with `cd orders-loader`, then `ls -a` to see the hidden files and folders you need to exclude.',
              'Write all six patterns with one command: `printf \'.git\\n.venv\\n__pycache__\\n*.pyc\\n.env\\ndata/\\n\' > .dockerignore`. Quote the pattern so `*.pyc` is not expanded by the shell.',
              'For the example file, replace everything after the first `=` on each line with nothing: `sed \'s/=.*/=/\' .env > .env.example`.',
              'Finish with `cat .dockerignore` so the grader sees the patterns in your output.',
            ],
            solutionExplanation: md`
\`printf\` with \`\\n\` writes all patterns in one go, and the single quotes stop the shell from expanding \`*.pyc\` into matching file names. The \`sed\` expression \`s/=.*/=/\` matches the first \`=\` and everything after it, and replaces it with just \`=\`, so names survive and values (including the password) are gone.

\`.env.example\` is committed to git as living documentation of required configuration; \`.env\` stays ignored by both git and Docker. Because \`.dockerignore\` pattern \`.env\` matches only that exact name, \`.env.example\` would still be included in the context, which is harmless because it contains no secrets.
`,
          },
        },
        {
          type: 'text',
          md: md`
## ENTRYPOINT, CMD and PID 1

There are two ways to write \`CMD\` and \`ENTRYPOINT\`:

\`\`\`dockerfile
CMD python -m loader                  # shell form: runs /bin/sh -c "python -m loader"
CMD ["python", "-m", "loader"]        # exec form: runs python directly
\`\`\`

In the **shell form**, PID 1 inside the container is \`/bin/sh\`, and your Python program is its child. When Docker, Airflow or Kubernetes stops the container it sends \`SIGTERM\` to PID 1. The shell does not forward it, so Python never hears it, cannot close its database transaction cleanly, and is killed with \`SIGKILL\` after the grace period (10 s by default). In the **exec form** Python *is* PID 1 and receives \`SIGTERM\` directly. Use the exec form (JSON array) for both \`ENTRYPOINT\` and \`CMD\`.

A common pattern is \`ENTRYPOINT\` for the program and \`CMD\` for default arguments:

\`\`\`bash
docker run orders-loader:dev                         # runs: python -m loader --help
docker run orders-loader:dev --date 2026-11-29       # runs: python -m loader --date 2026-11-29
\`\`\`

## Health checks inside the image

\`HEALTHCHECK\` lets Docker mark a long-running container *healthy* or *unhealthy*. For a batch job that exits when done it adds little; for a service (an API, a database, a metrics exporter) it is how Compose and orchestrators know it is *ready*, not just *started*:

\`\`\`dockerfile
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \\
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8080/health', timeout=2)"]
\`\`\`

## Lint and scan before you ship

Two tools catch most problems automatically, and both run in CI (module 5):

- **hadolint** lints Dockerfiles: unpinned base images, missing \`--no-install-recommends\`, apt lists not removed, shell-form commands, and more. \`docker run --rm -i hadolint/hadolint < Dockerfile\`.
- **Vulnerability scanners** (\`docker scout cves\`, Trivy, Grype) list known CVEs in the image's packages, so you can rebuild on a patched base.

To understand how linters work (and to practise parsing a real file format), you will now build a small Dockerfile linter yourself.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-dockerfile-linter',
            title: 'Build a Dockerfile linter',
            difficulty: 'intermediate',
            tags: ['dockerfile-best-practices', 'docker-security', 'python-strings'],
            prompt: md`
Implement \`lint_dockerfile(text)\`. It returns a **sorted list of \`(line_number, rule)\` tuples**. The starter already gives you \`logical_lines(text)\`, which yields \`(first_line_number, instruction_text)\` with backslash continuations joined and comments skipped.

Rules to implement:

| rule | Flag when | Line reported |
|---|---|---|
| \`pin-base-image\` | A \`FROM\` image has no tag and no digest, or its tag is \`latest\`. Skip \`scratch\` and names of earlier stages (\`FROM build\`). Ignore flags such as \`--platform=...\`. A tag is a \`:\` in the **last** \`/\`-separated part (\`localhost:5000/base\` has no tag); a digest contains \`@sha256:\`. | the FROM |
| \`no-root-user\` | The **final** stage has no \`USER\`, or its last \`USER\` is \`root\` or \`0\` (also \`root:root\`, \`0:0\`). | the final FROM |
| \`apt-lists-not-cleaned\` | A \`RUN\` contains \`apt-get install\` but not \`rm -rf /var/lib/apt/lists\` | the RUN |
| \`pip-cache\` | A \`RUN\` contains \`pip install\` but neither \`--no-cache-dir\` nor \`--mount=type=cache\` | the RUN |
| \`prefer-copy\` | An \`ADD\` whose source does not start with \`http://\`/\`https://\` and does not end with \`.tar\`, \`.tar.gz\` or \`.tgz\` | the ADD |
| \`secret-in-env\` | An \`ENV\` or \`ARG\` sets a **non-empty** value for a key containing \`PASSWORD\`, \`SECRET\`, \`TOKEN\` or \`API_KEY\` (case-insensitive). Handle \`KEY=value\` pairs (several per line) and the legacy \`ENV KEY value\` form. \`ARG KEY\` without a default is fine. | the ENV/ARG |
| \`shell-form-cmd\` | \`CMD\` or \`ENTRYPOINT\` whose arguments do not start with \`[\` | the CMD/ENTRYPOINT |

Instruction keywords are case-insensitive (\`from\` = \`FROM\`).
`,
            starter: md`
def logical_lines(text):
    """Yield (first_line_number, instruction) with continuations joined and comments skipped."""
    start, buf = None, ""
    for no, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if start is None:
            if not line or line.startswith("#"):
                continue
            start = no
        elif line.startswith("#"):
            continue
        if line.endswith("\\"):
            buf += line[:-1].strip() + " "
            continue
        buf += line
        yield start, buf.strip()
        start, buf = None, ""
    if start is not None and buf.strip():
        yield start, buf.strip()


def lint_dockerfile(text):
    findings = []
    # Your code here: walk logical_lines(text), look at the keyword
    # (first word, upper-cased) and apply the rules from the table.
    return sorted(findings)


bad = """FROM python:latest
RUN apt-get update && \\
    apt-get install -y gcc
ENV PG_PASSWORD=supersecret
CMD python -m loader
"""
print(lint_dockerfile(bad))
`,
            solution: md`
def logical_lines(text):
    """Yield (first_line_number, instruction) with continuations joined and comments skipped."""
    start, buf = None, ""
    for no, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if start is None:
            if not line or line.startswith("#"):
                continue
            start = no
        elif line.startswith("#"):
            continue
        if line.endswith("\\"):
            buf += line[:-1].strip() + " "
            continue
        buf += line
        yield start, buf.strip()
        start, buf = None, ""
    if start is not None and buf.strip():
        yield start, buf.strip()


SECRET_WORDS = ("PASSWORD", "SECRET", "TOKEN", "API_KEY")


def image_is_pinned(image):
    if "@sha256:" in image:
        return True
    last = image.split("/")[-1]
    if ":" not in last:
        return False
    return last.split(":", 1)[1] != "latest"


def secret_pairs(args):
    """Yield (key, value) pairs from ENV/ARG arguments."""
    parts = args.split()
    if parts and "=" not in parts[0]:
        # legacy "ENV KEY value" form, or "ARG KEY" without default
        yield parts[0], " ".join(parts[1:])
        return
    for part in parts:
        key, _, value = part.partition("=")
        yield key, value.strip("\"'")


def lint_dockerfile(text):
    findings = []
    stages = set()
    last_from_line = None
    final_user = None
    for line_no, instr in logical_lines(text):
        keyword, _, args = instr.partition(" ")
        keyword = keyword.upper()
        args = args.strip()
        if keyword == "FROM":
            tokens = [t for t in args.split() if not t.startswith("--")]
            image = tokens[0]
            if image.lower() != "scratch" and image.lower() not in stages and not image_is_pinned(image):
                findings.append((line_no, "pin-base-image"))
            if len(tokens) >= 3 and tokens[1].upper() == "AS":
                stages.add(tokens[2].lower())
            last_from_line = line_no
            final_user = None
        elif keyword == "USER":
            final_user = args.split()[0]
        elif keyword == "RUN":
            if "apt-get install" in args and "rm -rf /var/lib/apt/lists" not in args:
                findings.append((line_no, "apt-lists-not-cleaned"))
            if "pip install" in args and "--no-cache-dir" not in args and "--mount=type=cache" not in args:
                findings.append((line_no, "pip-cache"))
        elif keyword == "ADD":
            tokens = [t for t in args.split() if not t.startswith("--")]
            src = tokens[0] if tokens else ""
            remote = src.startswith("http://") or src.startswith("https://")
            archive = src.endswith((".tar", ".tar.gz", ".tgz"))
            if not remote and not archive:
                findings.append((line_no, "prefer-copy"))
        elif keyword in ("ENV", "ARG"):
            for key, value in secret_pairs(args):
                if value and any(word in key.upper() for word in SECRET_WORDS):
                    findings.append((line_no, "secret-in-env"))
                    break
        elif keyword in ("CMD", "ENTRYPOINT"):
            if not args.startswith("["):
                findings.append((line_no, "shell-form-cmd"))
    if last_from_line is not None and (final_user is None or final_user in ("root", "0", "root:root", "0:0")):
        findings.append((last_from_line, "no-root-user"))
    return sorted(findings)


bad = """FROM python:latest
RUN apt-get update && \\
    apt-get install -y gcc
ENV PG_PASSWORD=supersecret
CMD python -m loader
"""
print(lint_dockerfile(bad))
`,
            tests: [
              {
                name: 'A production-grade multi-stage Dockerfile has no findings',
                code: md`
_good = """# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.5.11 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \\
    uv sync --frozen --no-dev
RUN apt-get update && apt-get install -y --no-install-recommends libpq5 \\
    && rm -rf /var/lib/apt/lists/*
FROM python:3.12-slim AS runtime
RUN useradd --create-home --uid 10001 app
COPY --from=build /app /app
ENV PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH"
ARG API_TOKEN
USER app
ENTRYPOINT ["python", "-m", "loader"]
CMD ["--help"]
"""
_got = lint_dockerfile(_good)
assert _got == [], f"Expected no findings for the good Dockerfile, got {_got}"
`,
              },
              {
                name: 'The classic bad Dockerfile is fully reported',
                code: md`
_bad = """FROM python:latest
# install system deps
RUN apt-get update && \\
    apt-get install -y gcc
ENV PG_PASSWORD=supersecret
ARG BUILD_TOKEN
ADD requirements.txt /app/
RUN pip install -r /app/requirements.txt
COPY . /app
CMD python /app/main.py
"""
_expected = [
    (1, "no-root-user"), (1, "pin-base-image"), (3, "apt-lists-not-cleaned"),
    (5, "secret-in-env"), (7, "prefer-copy"), (8, "pip-cache"), (10, "shell-form-cmd"),
]
_got = lint_dockerfile(_bad)
assert _got == _expected, f"Expected {_expected}\n got {_got}"
`,
              },
              {
                name: 'Stages, registries with ports, digests and USER root',
                code: md`
_multi = """FROM python:3.12-slim AS build
RUN pip install --no-cache-dir build
FROM build AS test
FROM localhost:5000/shopflow/base
FROM localhost:5000/shopflow/base:1.4
FROM python@sha256:0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0
from ubuntu
USER root
entrypoint ["python"]
"""
_got = lint_dockerfile(_multi)
_expected = [(4, "pin-base-image"), (7, "no-root-user"), (7, "pin-base-image")]
assert _got == _expected, f"FROM build is a stage, a port is not a tag, a digest is pinned, USER root does not count. Expected {_expected}, got {_got}"
`,
              },
              {
                name: 'ENV legacy form, several pairs per line, remote ADD',
                code: md`
_env = """FROM python:3.12-slim
ENV TZ=UTC SNOWFLAKE_API_KEY="abc123"
ENV DB_SECRET hunter2
ENV APP_NAME loader
ADD https://example.com/certs.pem /etc/ssl/certs/
ADD vendor.tar.gz /opt/
USER 10001
"""
_got = lint_dockerfile(_env)
assert _got == [(2, "secret-in-env"), (3, "secret-in-env")], f"Got {_got}"
`,
              },
            ],
            hints: [
              'Split each logical line once: `keyword, _, args = instr.partition(" ")`, then upper-case the keyword. Dispatch with if/elif on FROM, USER, RUN, ADD, ENV/ARG, CMD/ENTRYPOINT.',
              'For FROM, drop tokens that start with `--`; the first remaining token is the image and `tokens[1].upper() == "AS"` means `tokens[2]` is a stage name to remember. Reset the "final user" every time you see a FROM.',
              'Pinned means `"@sha256:" in image`, or the last `/` part contains `:` and the tag after it is not `latest`.',
              'For ENV/ARG: if the first token has no `=`, it is the legacy `KEY value` form (value = the rest, possibly empty); otherwise split every token on the first `=`. After the loop, check the user of the final stage and report it at the last FROM line.',
            ],
            solutionExplanation: md`
A linter is a small **state machine** over a stream of instructions. Most rules look at one instruction at a time (RUN, ADD, ENV, CMD), but two need state: the set of **stage names** (so \`FROM build\` is not mistaken for an unpinned Docker Hub image called \`build\`) and the **user of the final stage**, which is reset at every \`FROM\` because each stage starts again as root.

Real linters such as hadolint do the same with a proper parser and dozens more rules (and they parse the shell inside \`RUN\`). The value of these rules in production: pinned images make builds reproducible, a non-root user limits damage, cleaned apt lists and pip caches keep layers small, exec-form commands receive \`SIGTERM\`, and the secret rule stops the most common way credentials leak into registries.
`,
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m1-l2-q3',
              prompt: md`Airflow stops a container running \`CMD python -m loader\` (shell form). What happens to the Python process?`,
              options: [
                'It receives SIGTERM and shuts down cleanly',
                'The shell (PID 1) does not forward SIGTERM, so Python is killed with SIGKILL after the grace period',
                'Docker restarts it automatically',
                'Nothing: containers cannot be stopped while a process is running',
              ],
              answer: 1,
              explanation:
                'With shell form, /bin/sh is PID 1 and does not forward signals to its child. After the stop timeout (10 s by default) Docker sends SIGKILL, so the program cannot commit or roll back cleanly. Exec form makes Python PID 1.',
              tags: ['dockerfile-best-practices'],
            },
            {
              kind: 'fill',
              id: 'p7-m1-l2-q4',
              prompt: md`The Dockerfile instruction that makes the container's process run as an unprivileged account is \`___\`.`,
              answers: [['USER']],
              explanation:
                'USER sets the user (name or UID) for later RUN steps and for the running container. Create the user first (useradd), copy files with --chown, then switch with USER.',
              tags: ['docker-security'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Build, tag and run it locally

\`\`\`bash
# From the project directory (same commands on macOS and Linux)
docker build -t orders-loader:dev .
docker image ls orders-loader              # check the size
docker history orders-loader:dev           # one row per layer, with sizes
docker run --rm \\
  -e PG_HOST=host.docker.internal \\
  -e PG_PASSWORD="$PG_PASSWORD" \\
  orders-loader:dev --date 2026-11-29
\`\`\`

\`host.docker.internal\` resolves to your Mac from inside a container on Docker Desktop and OrbStack. On Linux add \`--add-host=host.docker.internal:host-gateway\` to get the same name. In lesson 3 you will avoid this entirely by putting the database in the same Compose network.

To build for another CPU architecture (for example an amd64 cloud server from an arm64 Mac), use buildx: \`docker buildx build --platform linux/amd64 -t ... .\`. Cross-builds use emulation and are slower; CI usually builds on the target architecture.

## How it looks at work

ShopFlow's CI pipeline (module 5) runs hadolint on every pull request that touches a Dockerfile, builds the image with the commit SHA as the tag, runs the unit tests *inside* the image (so tests see exactly what production sees), scans it for critical CVEs, and only then pushes it. The platform team publishes a hardened internal base image (\`shopflow/python-base:3.12\`) rebuilt weekly with security patches, and every job's Dockerfile starts \`FROM\` it. When a CVE lands in OpenSSL, one base-image rebuild and a re-deploy fixes every pipeline.
`,
        },
      ],
      commonMistakes: [
        'Using `python:3.12-alpine` for pandas/pyarrow jobs and waiting 20 minutes for wheels to compile from source.',
        'Running `apt-get update` and `apt-get install` in separate RUN steps (stale package lists get cached) or forgetting to remove `/var/lib/apt/lists` in the same step.',
        'Putting credentials in ENV or ARG, or copying `.env` into the image with `COPY . .` and no `.dockerignore`.',
        'Writing CMD in shell form, so the program never receives SIGTERM and cannot shut down cleanly.',
        'Switching to `USER app` before copying files, then failing with permission errors because the files belong to root; use `COPY --chown`.',
      ],
      troubleshooting: [
        {
          problem: '`failed to solve: failed to compute cache key: "/requirements.txt": not found`',
          fix: 'The file is not in the build context: you ran `docker build` from the wrong directory, or `.dockerignore` excludes it. Paths in COPY are relative to the context directory (the `.` at the end of `docker build`).',
        },
        {
          problem: '`the --mount option requires BuildKit`',
          fix: 'BuildKit is the default builder in current Docker and Docker Desktop. On an old docker.io package set `DOCKER_BUILDKIT=1` or install `docker-buildx`, and keep `# syntax=docker/dockerfile:1` as the first line.',
        },
        {
          problem: '`PermissionError: [Errno 13] Permission denied` when the job writes a file',
          fix: 'The non-root user cannot write to a root-owned directory. Write to a directory owned by the user (create it and `chown` it in the Dockerfile) or to a mounted volume, rather than going back to root.',
        },
      ],
      references: [
        { title: 'Dockerfile reference', url: 'https://docs.docker.com/reference/dockerfile/', publisher: 'Docker' },
        { title: 'Multi-stage builds', url: 'https://docs.docker.com/build/building/multi-stage/', publisher: 'Docker' },
        { title: 'Building best practices', url: 'https://docs.docker.com/build/building/best-practices/', publisher: 'Docker' },
        { title: 'Build context and .dockerignore files', url: 'https://docs.docker.com/build/concepts/context/', publisher: 'Docker' },
        { title: 'Build secrets', url: 'https://docs.docker.com/build/building/secrets/', publisher: 'Docker' },
        { title: 'Using uv in Docker', url: 'https://docs.astral.sh/uv/guides/integration/docker/', publisher: 'Astral' },
        { title: 'hadolint — Dockerfile linter', url: 'https://github.com/hadolint/hadolint', publisher: 'hadolint project' },
      ],
    },

    /* ================================================================ */
    /* L3 — Docker Compose: volumes, networks, health, limits            */
    /* ================================================================ */
    {
      id: 'p7-m1-l3-compose-local-stack',
      title: 'Docker Compose: a Local Postgres + Pipeline Stack',
      summary:
        'Describe a multi-container stack in one file: named volumes that survive restarts, a private network with service DNS, health-checked start-up order, secrets that are not plain text, and memory limits that fit an 8 GB laptop.',
      minutes: 60,
      tier: 'container',
      objectives: [
        'Write a compose.yaml with services, named volumes, networks, health checks and depends_on conditions.',
        'Explain service-name DNS and why `localhost` inside a container is the container itself.',
        'Pass credentials with environment interpolation and secret files instead of plain text.',
        'Set memory and CPU limits and add up a memory budget for a small machine.',
        'Implement a Compose configuration checker for limits, health checks, secrets and image pinning.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why Compose

The orders loader is useless without a database. You could start Postgres with one long \`docker run\`, create a network with another, remember which volume holds the data, and start the loader with a third command that repeats the passwords. Nobody remembers all of that, and nobody's version matches anyone else's.

**Docker Compose** describes the whole stack declaratively in \`compose.yaml\` (older projects call it \`docker-compose.yml\`). One command starts it, one stops it, and the file lives in git next to the code, so the stack is reviewed and versioned like everything else.

Compose is for **one machine**: your laptop, a CI runner, a small server. It is not a cluster scheduler. When ShopFlow needs many machines, high availability and autoscaling, the same images run on Kubernetes or a managed container service; the concepts (services, volumes, health, limits) carry over.

## A first stack

\`\`\`yaml
# compose.yaml
name: shopflow

services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: shopflow
      POSTGRES_DB: shopflow
      POSTGRES_PASSWORD_FILE: /run/secrets/pg_password
    secrets: [pg_password]
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./sql/init:/docker-entrypoint-initdb.d:ro
    ports:
      - "127.0.0.1:5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U shopflow -d shopflow"]
      interval: 5s
      timeout: 3s
      retries: 10
    deploy:
      resources:
        limits:
          memory: 512m
          cpus: "1.0"

  loader:
    build: .
    image: shopflow/orders-loader:dev
    environment:
      PG_HOST: postgres
      PG_USER: shopflow
      PG_DB: shopflow
      PG_PASSWORD: \${PG_PASSWORD:?set PG_PASSWORD in .env}
      RUN_DATE: \${RUN_DATE:-2026-11-29}
    depends_on:
      postgres:
        condition: service_healthy
    deploy:
      resources:
        limits:
          memory: 768m

volumes:
  pgdata:

secrets:
  pg_password:
    file: ./secrets/pg_password.txt
\`\`\`

\`\`\`mermaid
flowchart LR
  subgraph host["Your laptop"]
    you["psql / DBeaver<br/>127.0.0.1:5432"]
    subgraph net["network shopflow_default"]
      loader["loader<br/>orders-loader:dev<br/>limit 768m"] -- "postgres:5432" --> pg["postgres<br/>postgres:17-alpine<br/>limit 512m, healthcheck"]
    end
    vol[("named volume<br/>pgdata")]
  end
  pg --- vol
  you -- "published port" --> pg
\`\`\`

## Volumes: where data lives

A container's writable layer dies with the container. Two kinds of mounts keep data:

- **Named volumes** (\`pgdata:/var/lib/postgresql/data\`) are managed by Docker. They survive \`docker compose down\` and are the right home for database files. They are also fast on macOS, because they live inside the Linux VM.
- **Bind mounts** (\`./sql/init:/docker-entrypoint-initdb.d:ro\`) map a host directory into the container. Use them for code and config you edit on the host. \`:ro\` makes the mount read-only, a cheap safety net.

The official Postgres image runs every \`*.sql\` and \`*.sh\` file in \`/docker-entrypoint-initdb.d\` **only when the data directory is empty**, so schema-creation scripts run on first start and not on later ones. If you change them, you must recreate the volume.

| Command | Containers | Network | Named volumes |
|---|---|---|---|
| \`docker compose stop\` | stopped, kept | kept | kept |
| \`docker compose down\` | removed | removed | **kept** |
| \`docker compose down -v\` | removed | removed | **deleted (your data is gone)** |

## Networks: service names are host names

Compose puts every service on a private network (\`shopflow_default\`) and runs an internal DNS server, so **each service name is a host name**. The loader connects to \`postgres:5432\`, not \`localhost:5432\`.

Inside a container, **\`localhost\` is the container itself**. "Connection refused on localhost:5432" from the loader is the most common Compose mistake there is: the loader is looking for a Postgres inside its own container.

\`ports: "127.0.0.1:5432:5432"\` is only for *you*, on the host, to reach Postgres with psql or DBeaver. Containers on the same network do not need published ports at all.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m1-l3-q1',
              prompt:
                'Inside the `loader` container, which connection string reaches the `postgres` service from the stack above?',
              options: [
                '`postgresql://shopflow@localhost:5432/shopflow`',
                '`postgresql://shopflow@postgres:5432/shopflow`',
                '`postgresql://shopflow@127.0.0.1:5432/shopflow`',
                '`postgresql://shopflow@host.docker.internal:6543/shopflow`',
              ],
              answer: 1,
              explanation:
                'Compose\'s internal DNS resolves service names, so `postgres` is the host name on the shared network. localhost and 127.0.0.1 point at the loader container itself, and port 6543 is not used anywhere.',
              tags: ['docker-compose', 'docker-networking'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m1-l3-q2',
              prompt: md`\`docker compose down\` (without \`-v\`) deletes the \`pgdata\` named volume and therefore the database contents.`,
              answer: false,
              explanation:
                '`down` removes containers and the network but keeps named volumes. Only `down -v` (or `docker volume rm`) deletes them, which is exactly what you want for a clean reset and exactly what you do not want by accident.',
              tags: ['docker-compose', 'docker-volumes'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Start-up order: started is not ready

Postgres takes a few seconds after its container starts before it accepts connections (it initialises the data directory, runs init scripts, replays the WAL). A plain list,

\`\`\`yaml
depends_on: [postgres]
\`\`\`

only waits for the postgres container to **start**, so the loader often connects too early and crashes. The long form waits for the **health check** to pass:

\`\`\`yaml
depends_on:
  postgres:
    condition: service_healthy
\`\`\`

That only works if \`postgres\` defines a \`healthcheck\`; \`pg_isready\` is the standard probe. Other conditions are \`service_started\` and \`service_completed_successfully\` (useful for a one-off migration container that must finish before the app starts). Your application should still retry its first connection a few times, because databases can restart later too.

## Configuration and secrets

Compose reads a \`.env\` file in the project directory and substitutes \`\${VAR}\` in the YAML:

- \`\${PG_PASSWORD}\`: the value, or an empty string with a warning.
- \`\${RUN_DATE:-2026-11-29}\`: a default if unset or empty.
- \`\${PG_PASSWORD:?message}\`: fail with an error if unset. Use this for required secrets.

That keeps passwords out of \`compose.yaml\` (which is committed) and in \`.env\` (which is git-ignored). Even better are **secret files**: Compose mounts them at \`/run/secrets/<name>\` and many official images accept a \`*_FILE\` variable (\`POSTGRES_PASSWORD_FILE\`) that reads the value from the file, so the password does not appear in \`docker inspect\` output or the process environment.

A password typed directly into compose.yaml (\`POSTGRES_PASSWORD: shopflow123\`) ends up in git history forever. It is the first thing a security review flags.

## Resource limits and the memory budget

Without limits, one runaway container (a pandas \`read_csv\` of a 6 GB file) can eat all the memory and freeze the whole laptop. With a limit, the kernel kills only that container (exit code 137), and everything else keeps running.

\`\`\`yaml
deploy:
  resources:
    limits:
      memory: 512m    # hard cap; exceeding it gets the container OOM-killed
      cpus: "1.0"     # at most one CPU's worth of time
    reservations:
      memory: 256m    # a soft guarantee used for scheduling
\`\`\`

Docker Compose v2 and v5 apply \`deploy.resources.limits\` on a single machine. Older files use \`mem_limit: 512m\` at the service level, which still works.

Add up the limits and compare them with what your machine can spare:

| Service | Limit | Notes |
|---|---|---|
| postgres | 512m | Plenty for a learning warehouse of a few GB |
| loader | 768m | pandas needs roughly 2–5× the file size in RAM; read in chunks if bigger |
| adminer (optional) | 128m | Tiny web UI for Postgres |
| **Total** | **1408m** | Fits easily on the 8 GB laptop (keep ~2–3 GB for the OS and browser) |

Optional tools go behind a **profile** so they only start when asked for: add \`profiles: [tools]\` to the adminer service and run \`docker compose --profile tools up -d\`.

## Running the stack

The commands are identical on macOS and Linux:

\`\`\`bash
mkdir -p secrets && printf 'devonly-change-me' > secrets/pg_password.txt
printf 'PG_PASSWORD=devonly-change-me\n' > .env
docker compose config            # validate and print the fully-resolved file
docker compose up -d --build     # build images and start in the background
docker compose ps                # STATUS should show "healthy" for postgres
docker compose logs -f loader    # watch the job
docker compose run --rm loader --date 2026-11-28   # run the job again for another date
docker stats --no-stream         # memory per container vs its limit
docker compose down              # stop and remove containers, keep data
docker compose down -v           # full reset, deletes pgdata
\`\`\`

On the 8 GB laptop, run \`docker compose down\` when you finish a session. On the Mac, also \`colima stop\` (or quit Docker Desktop / OrbStack) to give the VM's memory back.
`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'JSON is valid Compose',
          md: md`
YAML is a superset of JSON, so \`docker compose -f compose.json up\` works. Tools that check Compose files usually load the YAML into a dictionary and work on that, which is what you will do next. One YAML quirk to remember: unquoted \`yes\`, \`no\`, \`on\` and \`off\` can be parsed as booleans by YAML 1.1 parsers, so quote such values (\`"on"\`).
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-compose-checker',
            title: 'Check a Compose stack before you start it',
            difficulty: 'intermediate',
            tags: ['docker-compose', 'docker-security', 'python-dicts'],
            prompt: md`
ShopFlow wants a pre-commit check for \`compose.yaml\`. The file has already been loaded into a Python dict (as \`yaml.safe_load\` would return it). Implement:

**\`parse_mem(value)\`** → megabytes as a float. Accept a number of bytes (int) or a string like \`"512m"\`, \`"512M"\`, \`"1g"\`, \`"1.5G"\`, \`"1gb"\`, \`"524288k"\`, \`"1073741824b"\` or \`"1073741824"\` (no unit = bytes). Units are binary: 1k = 1024 bytes, 1m = 1024 k, 1g = 1024 m. An optional trailing \`b\` after k/m/g is allowed.

**\`check_compose(compose, host_memory_mb, reserve_mb=2048)\`** → \`{"errors": [...], "warnings": [...], "total_memory_mb": int}\` with sorted, de-duplicated lists:

- \`no-memory-limit:<service>\` (error) when a service has neither \`deploy.resources.limits.memory\` nor \`mem_limit\`. Otherwise add its limit to the total.
- \`over-budget\` (error) when the total exceeds \`host_memory_mb - reserve_mb\`.
- \`plaintext-secret:<service>:<KEY>\` (error) when an environment key contains \`PASSWORD\`, \`SECRET\` or \`TOKEN\` (case-insensitive), does **not** end with \`_FILE\`, and has a non-empty value that does not start with \`\${\`. \`environment\` may be a dict or a list of \`"KEY=VALUE"\` strings; a bare \`"KEY"\` in the list (passed through from the shell) is fine.
- \`missing-healthcheck:<dependency>\` (error) when some service waits for \`condition: service_healthy\` on a dependency that has no \`healthcheck\`.
- \`start-order-only:<service>\` (warning) when \`depends_on\` is a plain list.
- \`unpinned-image:<service>\` (warning) when \`image\` has no tag (no \`:\` in its last \`/\` part, and no \`@sha256:\`) or the tag is \`latest\`.

\`total_memory_mb\` is the rounded sum of the limits that exist.
`,
            starter: md`
import re


def parse_mem(value):
    """Return megabytes (binary units) as a float."""
    # Your code here
    return 0.0


def check_compose(compose, host_memory_mb, reserve_mb=2048):
    errors, warnings = set(), set()
    total = 0.0
    services = compose.get("services", {})
    for name, svc in services.items():
        pass  # Your code here: limits, secrets, depends_on, image
    return {"errors": sorted(errors), "warnings": sorted(warnings), "total_memory_mb": round(total)}


stack = {
    "services": {
        "postgres": {"image": "postgres:17-alpine",
                     "environment": {"POSTGRES_PASSWORD": "shopflow123"}},
    }
}
print(check_compose(stack, 8192))
`,
            solution: md`
import re

UNITS = {"": 1 / (1024 * 1024), "b": 1 / (1024 * 1024), "k": 1 / 1024, "m": 1.0, "g": 1024.0}
SECRET_WORDS = ("PASSWORD", "SECRET", "TOKEN")


def parse_mem(value):
    """Return megabytes (binary units) as a float."""
    if isinstance(value, (int, float)):
        return value / (1024 * 1024)
    match = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*([bkmg]?)b?\s*", str(value).lower())
    if not match:
        raise ValueError(f"cannot parse memory value {value!r}")
    number, unit = match.groups()
    return float(number) * UNITS[unit]


def env_items(environment):
    if isinstance(environment, dict):
        for key, value in environment.items():
            yield key, "" if value is None else str(value)
    else:
        for item in environment or []:
            key, _, value = str(item).partition("=")
            yield key, value


def image_pinned(image):
    if "@sha256:" in image:
        return True
    last = image.split("/")[-1]
    return ":" in last and last.split(":", 1)[1] != "latest"


def check_compose(compose, host_memory_mb, reserve_mb=2048):
    errors, warnings = set(), set()
    total = 0.0
    services = compose.get("services", {})
    for name, svc in services.items():
        limit = svc.get("deploy", {}).get("resources", {}).get("limits", {}).get("memory", svc.get("mem_limit"))
        if limit is None:
            errors.add(f"no-memory-limit:{name}")
        else:
            total += parse_mem(limit)

        for key, value in env_items(svc.get("environment")):
            upper = key.upper()
            if any(w in upper for w in SECRET_WORDS) and not upper.endswith("_FILE"):
                if value and not value.startswith("\${"):
                    errors.add(f"plaintext-secret:{name}:{key}")

        deps = svc.get("depends_on")
        if isinstance(deps, list):
            warnings.add(f"start-order-only:{name}")
        elif isinstance(deps, dict):
            for dep, cfg in deps.items():
                if (cfg or {}).get("condition") == "service_healthy" and "healthcheck" not in services.get(dep, {}):
                    errors.add(f"missing-healthcheck:{dep}")

        image = svc.get("image")
        if image and not image_pinned(image):
            warnings.add(f"unpinned-image:{name}")

    if total > host_memory_mb - reserve_mb:
        errors.add("over-budget")
    return {"errors": sorted(errors), "warnings": sorted(warnings), "total_memory_mb": round(total)}


stack = {
    "services": {
        "postgres": {"image": "postgres:17-alpine",
                     "environment": {"POSTGRES_PASSWORD": "shopflow123"}},
    }
}
print(check_compose(stack, 8192))
`,
            tests: [
              {
                name: 'parse_mem understands Compose memory strings',
                code: md`
for _raw, _mb in [("512m", 512), ("512M", 512), ("1g", 1024), ("1.5G", 1536), ("1gb", 1024),
                  ("524288k", 512), ("1073741824b", 1024), ("1073741824", 1024), (268435456, 256)]:
    _got = parse_mem(_raw)
    assert abs(_got - _mb) < 1e-6, f"parse_mem({_raw!r}) should be {_mb} MB, got {_got}"
`,
              },
              {
                name: 'A well-built stack passes cleanly',
                code: md`
_good = {"services": {
    "postgres": {
        "image": "postgres:17-alpine",
        "environment": {"POSTGRES_USER": "shopflow", "POSTGRES_PASSWORD_FILE": "/run/secrets/pg_password"},
        "healthcheck": {"test": ["CMD-SHELL", "pg_isready -U shopflow"]},
        "deploy": {"resources": {"limits": {"memory": "512m", "cpus": "1.0"}}},
    },
    "loader": {
        "build": ".",
        "environment": ["PG_HOST=postgres", "PG_PASSWORD=\${PG_PASSWORD}", "API_TOKEN"],
        "depends_on": {"postgres": {"condition": "service_healthy"}},
        "mem_limit": "256m",
    },
}}
_r = check_compose(_good, 8192)
assert _r == {"errors": [], "warnings": [], "total_memory_mb": 768}, f"Expected a clean result with 768 MB, got {_r}"
`,
              },
              {
                name: 'A careless stack reports every problem',
                code: md`
_bad = {"services": {
    "postgres": {
        "image": "postgres",
        "environment": {"POSTGRES_PASSWORD": "shopflow123", "POSTGRES_DB": "shopflow"},
        "deploy": {"resources": {"limits": {"memory": "512m"}}},
    },
    "loader": {
        "image": "registry.example.com:5000/shopflow/loader:1.2.0",
        "environment": ["PG_HOST=postgres", "DB_SECRET=hunter2"],
        "depends_on": {"postgres": {"condition": "service_healthy"}},
        "deploy": {"resources": {"limits": {"memory": "1g"}}},
    },
    "airflow": {"image": "apache/airflow:latest", "depends_on": ["postgres"]},
}}
_r = check_compose(_bad, 8192)
_errors = ["missing-healthcheck:postgres", "no-memory-limit:airflow",
           "plaintext-secret:loader:DB_SECRET", "plaintext-secret:postgres:POSTGRES_PASSWORD"]
_warnings = ["start-order-only:airflow", "unpinned-image:airflow", "unpinned-image:postgres"]
assert _r["errors"] == _errors, f"errors: expected {_errors}, got {_r['errors']}"
assert _r["warnings"] == _warnings, f"warnings: expected {_warnings}, got {_r['warnings']}"
assert _r["total_memory_mb"] == 1536, f"512m + 1g = 1536 MB, got {_r['total_memory_mb']}"
`,
              },
              {
                name: 'The memory budget is enforced',
                code: md`
_heavy = {"services": {
    f"svc{i}": {"image": "python:3.12-slim", "deploy": {"resources": {"limits": {"memory": "2g"}}}}
    for i in range(3)
}}
assert check_compose(_heavy, 8192)["errors"] == [], "6144 MB exactly fits 8192 - 2048 = 6144 MB"
assert check_compose(_heavy, 8000)["errors"] == ["over-budget"], "6144 MB does not fit 8000 - 2048 = 5952 MB"
assert check_compose(_heavy, 16384, reserve_mb=4096)["total_memory_mb"] == 6144
`,
              },
            ],
            hints: [
              'For `parse_mem`, a regular expression such as `r"\\s*(\\d+(?:\\.\\d+)?)\\s*([bkmg]?)b?\\s*"` on the lower-cased string gives you the number and the unit; map the unit to a multiplier in MB.',
              'Normalise `environment` with a small generator: for a dict yield `(key, value)`; for a list split each item with `item.partition("=")`.',
              'The memory limit is `svc.get("deploy", {}).get("resources", {}).get("limits", {}).get("memory", svc.get("mem_limit"))`.',
              'For `depends_on`, `isinstance(deps, list)` means a start-order-only warning; for a dict, check `cfg.get("condition") == "service_healthy"` and whether `services[dep]` has a `"healthcheck"`. Collect into sets and sort at the end.',
            ],
            solutionExplanation: md`
The checker turns the lesson's rules into code, the way a pre-commit hook or CI step would. Every rule maps to a production risk:

- **No memory limit / over budget**: one container can starve the laptop or the CI runner.
- **Plain-text secrets**: committed credentials. References (\`\${VAR}\`), pass-through names (\`"API_TOKEN"\`) and \`*_FILE\` paths are fine because the value lives elsewhere.
- **Missing health check**: \`service_healthy\` on a service without a health check makes \`docker compose up\` fail with a dependency error.
- **List-form depends_on**: only waits for *start*, which is why loaders crash on a cold database.
- **Unpinned images**: tomorrow's \`latest\` is a different image.

Note the image rule looks only at the **last** path segment, so \`registry.example.com:5000/...:1.2.0\` is pinned while \`localhost:5000/base\` is not: the colon in \`:5000\` is a port, not a tag.
`,
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m1-l3-q3',
              prompt:
                'The loader crashes with "connection refused" on start, but works if you run it again ten seconds later. What is the best fix?',
              options: [
                'Add `sleep 10` at the start of the loader',
                'Add a `pg_isready` healthcheck to postgres and `depends_on: {postgres: {condition: service_healthy}}` to the loader, plus a small connection retry in code',
                'Publish port 5432 on 0.0.0.0',
                'Run both services in one container',
              ],
              answer: 1,
              explanation:
                'Wait for readiness, not for a fixed time: a sleep is either too long or too short on another machine. Publishing ports does not affect container-to-container traffic, and one container per service keeps images, limits and restarts independent.',
              tags: ['docker-compose'],
            },
            {
              kind: 'fill',
              id: 'p7-m1-l3-q4',
              prompt: md`A container that exceeds its memory limit is killed by the kernel and exits with status code \`___\`.`,
              answers: [['137']],
              explanation:
                '137 = 128 + 9: the process was killed by signal 9 (SIGKILL), sent by the out-of-memory killer. `docker inspect` shows OOMKilled: true.',
              tags: ['docker-resource-limits'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## How data teams use Compose at work

- **Local development:** each repository has a \`compose.yaml\` that starts the services its code needs (Postgres, an S3-compatible store, a Kafka broker). The README says \`docker compose up -d\` and nothing else.
- **Integration tests in CI:** GitHub Actions starts the same stack (or uses \`services:\`, module 5) so tests hit a real Postgres 17 instead of mocks. SQL that works on SQLite but fails on Postgres is caught before review.
- **Small production deployments:** a single VM running Compose with \`restart: unless-stopped\` is a legitimate setup for an internal Metabase or a nightly job at a small company. When you need several machines, move the same images to Kubernetes or a managed container service.
- **Reproducing incidents:** pin the image tags from the failing run in an override file (\`compose.override.yaml\`), load a sample of the input, and debug locally.

In the module assignment you will build the ShopFlow stack for real on your machine and prove it survives a restart.
`,
        },
      ],
      commonMistakes: [
        'Connecting to `localhost` from one container to reach another; use the service name.',
        'Using `depends_on: [postgres]` and assuming the database is ready when the loader starts.',
        'Typing passwords into compose.yaml instead of `${VAR:?}` interpolation from a git-ignored .env or secret files.',
        'Running `docker compose down -v` to "restart" and losing the database volume.',
        'Not setting memory limits, so a single pandas job freezes the whole 8 GB laptop.',
        'Editing init scripts in `/docker-entrypoint-initdb.d` and expecting them to re-run on an existing volume.',
      ],
      troubleshooting: [
        {
          problem: '`Bind for 127.0.0.1:5432 failed: port is already allocated`',
          fix: 'Another Postgres (Homebrew `postgresql@17`, an old container) already uses the port. Stop it (`brew services stop postgresql@17`, `docker ps` then `docker stop`) or publish a different host port such as `127.0.0.1:5433:5432`.',
        },
        {
          problem: '`dependency failed to start: container shopflow-postgres-1 is unhealthy`',
          fix: 'Read `docker compose logs postgres`. Usually the healthcheck uses the wrong user/database name, or the init script failed. Run the probe yourself: `docker compose exec postgres pg_isready -U shopflow -d shopflow`.',
        },
        {
          problem: '`required variable PG_PASSWORD is missing a value`',
          fix: 'The `${PG_PASSWORD:?...}` guard worked: create `.env` next to compose.yaml with `PG_PASSWORD=...` or export the variable in your shell.',
        },
        {
          problem: 'Postgres ignores the new password after you changed it in .env',
          fix: 'POSTGRES_PASSWORD is applied only when the data directory is first initialised. Change it with `ALTER USER ... PASSWORD ...` or reset the volume with `docker compose down -v` (deleting the data).',
        },
      ],
      references: [
        { title: 'Docker Compose overview', url: 'https://docs.docker.com/compose/', publisher: 'Docker' },
        { title: 'Compose file reference', url: 'https://docs.docker.com/reference/compose-file/', publisher: 'Docker' },
        { title: 'Control startup order in Compose', url: 'https://docs.docker.com/compose/how-tos/startup-order/', publisher: 'Docker' },
        { title: 'Volumes', url: 'https://docs.docker.com/engine/storage/volumes/', publisher: 'Docker' },
        { title: 'Networking overview', url: 'https://docs.docker.com/engine/network/', publisher: 'Docker' },
        { title: 'Resource constraints', url: 'https://docs.docker.com/engine/containers/resource_constraints/', publisher: 'Docker' },
        { title: 'postgres — Docker Official Image', url: 'https://hub.docker.com/_/postgres', publisher: 'Docker Hub' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p7-m1-quiz-q1',
      prompt: 'What is the most accurate description of a container?',
      options: [
        'A small virtual machine with its own kernel',
        'A process isolated by kernel namespaces and limited by cgroups, sharing the host kernel',
        'A compressed archive of a Python virtual environment',
        'A Docker-only feature that does not exist on Linux without Docker',
      ],
      answer: 1,
      explanation:
        'Containers are regular processes with namespace isolation and cgroup limits. VMs have their own kernel; a venv only isolates Python packages; and Podman, containerd and others run containers without Docker.',
      tags: ['docker-fundamentals'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m1-quiz-q2',
      prompt: 'Ten containers started from the same image each store their own full copy of the image layers on disk.',
      answer: false,
      explanation: 'Image layers are read-only and shared. Each container only adds its own thin writable layer.',
      tags: ['docker-layers'],
    },
    {
      kind: 'mcq',
      id: 'p7-m1-quiz-q3',
      prompt: 'Which Dockerfile ordering gives the fastest rebuild after a code-only change?',
      options: [
        '`COPY . .` then `RUN pip install -r requirements.txt`',
        '`COPY requirements.txt .`, `RUN pip install ...`, then `COPY src/ ./src/`',
        '`RUN pip install pandas` with no requirements file at all',
        'Any order: Docker rebuilds only the changed files',
      ],
      answer: 1,
      explanation:
        'Copy the rarely changing manifest first so the expensive install layer stays cached; the code copy comes last. Unpinned installs are not reproducible, and Docker invalidates every step after the first miss.',
      tags: ['docker-build-cache'],
    },
    {
      kind: 'fill',
      id: 'p7-m1-quiz-q4',
      prompt: md`The file that stops \`.git\`, \`.venv\` and \`.env\` from being sent to the builder is called \`___\`.`,
      answers: [['.dockerignore', 'dockerignore']],
      explanation:
        '.dockerignore filters the build context. It speeds up builds, avoids cache busting by irrelevant files and keeps secrets out of images.',
      tags: ['dockerignore'],
    },
    {
      kind: 'mcq',
      id: 'p7-m1-quiz-q5',
      prompt: 'What does a multi-stage build primarily achieve?',
      options: [
        'It runs several containers at once',
        'It lets build tools and caches live in earlier stages while the final image contains only runtime artefacts',
        'It makes the image run on several CPU architectures',
        'It replaces the need for a .dockerignore',
      ],
      answer: 1,
      explanation:
        'Only what you COPY --from earlier stages reaches the final image. Multi-architecture images come from buildx --platform, and .dockerignore still controls the build context.',
      tags: ['dockerfile-best-practices'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m1-quiz-q6',
      prompt: 'By default, the process in a container built from `python:3.12-slim` runs as root inside the container.',
      answer: true,
      explanation: 'Unless the Dockerfile has a USER instruction (or you pass --user), the process runs as UID 0. Production images should switch to an unprivileged user.',
      tags: ['docker-security'],
    },
    {
      kind: 'mcq',
      id: 'p7-m1-quiz-q7',
      prompt: 'Where should a Postgres container keep its data so it survives `docker compose down`?',
      options: ['In the container\'s writable layer', 'In a named volume', 'In an environment variable', 'In /tmp'],
      answer: 1,
      explanation:
        'Named volumes outlive containers (only `down -v` removes them). The writable layer and /tmp inside the container disappear with it.',
      tags: ['docker-volumes'],
    },
    {
      kind: 'mcq',
      id: 'p7-m1-quiz-q8',
      prompt: 'On a MacBook with Colima, which setting most directly controls how much memory all your containers can use together?',
      options: [
        'The `--memory` value of the Colima VM (e.g. `colima start --memory 4`)',
        'The `EXPOSE` instruction',
        'The number of image layers',
        'macOS swap settings only',
      ],
      answer: 0,
      explanation:
        'On macOS all containers run inside one Linux VM, so its memory is the ceiling. Per-container limits then divide that budget. EXPOSE only documents ports, and layers affect disk use.',
      tags: ['docker-macos', 'docker-resource-limits'],
    },
    {
      kind: 'fill',
      id: 'p7-m1-quiz-q9',
      prompt: md`In Compose, to make the loader wait until Postgres passes its health check, set \`depends_on: {postgres: {condition: ___}}\`.`,
      answers: [['service_healthy']],
      explanation: 'service_healthy waits for the healthcheck to pass. service_started (the list form) only waits for the container to start.',
      tags: ['docker-compose'],
    },
    {
      kind: 'mcq',
      id: 'p7-m1-quiz-q10',
      prompt: 'Which way of supplying the Postgres password in Compose is safest?',
      options: [
        '`POSTGRES_PASSWORD: shopflow123` in compose.yaml',
        '`ENV POSTGRES_PASSWORD=shopflow123` in the Dockerfile',
        '`POSTGRES_PASSWORD_FILE: /run/secrets/pg_password` with a Compose secret file that is git-ignored',
        '`ARG POSTGRES_PASSWORD` with --build-arg',
      ],
      answer: 2,
      explanation:
        'A secret file keeps the value out of git, out of image layers and out of the container environment. The other three put the password in git or in image history.',
      tags: ['docker-security', 'docker-compose'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m1-quiz-q11',
      prompt: 'Alpine-based Python images are always the best choice for pandas pipelines because they are the smallest.',
      answer: false,
      explanation:
        'Alpine uses musl libc, so many scientific wheels must be compiled from source: slow builds and often no size win. python:3.12-slim is the usual default.',
      tags: ['dockerfile-best-practices'],
    },
  ],
  assignment: {
    title: 'Containerize the ShopFlow orders loader',
    md: md`
Build the stack from this module **on your own machine** and prove it works. This is the core of the \`dockerized-processing\` project.

**Setup**
- macOS: \`brew install colima docker docker-compose && colima start --cpu 2 --memory 4\` (or Docker Desktop / OrbStack with 4 GB in Resources).
- Linux: \`sudo apt install -y docker.io docker-compose-v2\`, add yourself to the \`docker\` group, log out and in.
- Resources: about 1.5 GB of RAM for the whole stack, 2 GB of disk. Cost: zero.

**Tasks**
1. Write a small loader (\`loader/main.py\`) that reads \`data/orders.json\` (create a few rows) and inserts them into a \`raw_orders\` table, using \`PG_HOST\`, \`PG_USER\`, \`PG_PASSWORD\`, \`PG_DB\` from the environment and retrying the first connection 5 times.
2. Write a **multi-stage, non-root** Dockerfile with exec-form \`ENTRYPOINT\`, plus a \`.dockerignore\`. Mount \`data/\` into the container at run time instead of copying it into the image.
3. Write \`compose.yaml\` with \`postgres:17-alpine\` (named volume, \`pg_isready\` healthcheck, secret file for the password, port bound to 127.0.0.1) and the loader (\`depends_on\` with \`service_healthy\`). Give **every** service a memory limit and keep the total under 1.5 GB.
4. Run \`docker compose up --build\`, then \`docker compose down\` and \`up\` again: the rows must still be there. Then run \`down -v\` and show they are gone.
5. Run your Dockerfile through hadolint (\`docker run --rm -i hadolint/hadolint < Dockerfile\`) and fix every warning, or explain in a comment why you keep one.

**Deliverables** (commit to your portfolio repository): Dockerfile, .dockerignore, compose.yaml, a README with the commands, the output of \`docker image ls\` (image size) and \`docker stats --no-stream\` during a run.

**Teardown:** \`docker compose down -v\`, \`docker image prune\`, and \`colima stop\` on macOS.
`,
  },
};
