import type { Module } from '../../types';

export const module1HowComputersWork: Module = {
  id: 'p1-m1-computer-architecture',
  title: 'How Computers Work & Algorithmic Thinking',
  summary:
    'Build the hardware, operating-system, algorithmic, and binary data-representation mental models that explain why data pipelines run fast, run out of memory, or corrupt numbers and text at scale.',
  objectives: [
    'Trace how data moves across CPU registers, L1/L2/L3 caches, RAM, NVMe SSDs, and networks using real latency numbers.',
    'Explain why sequential I/O, batching, and columnar layouts dramatically outperform row-by-row random access.',
    'Distinguish OS processes from threads, diagnose virtual-memory thrashing and exit code 137 (OOM kills), and avoid file-descriptor leaks.',
    'Apply Big-O complexity and core data structures (arrays, hash tables, B-trees) to prevent O(N²) bottlenecks on million-row datasets.',
    'Eliminate UTF-8 mojibake, naive timezone bugs, and IEEE-754 float errors while choosing the right serialization format (CSV/NDJSON/Avro/Parquet/Arrow), compression codec (gzip/snappy/zstd), and SHA-256 checksums.',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1                                                            */
    /* ================================================================== */
    {
      id: 'p1-m1-l1-cpu-memory-storage',
      title: 'Inside the Machine: CPU, Memory Hierarchy & Storage',
      summary:
        'Understand how CPUs, caches, RAM, and disks move bytes so you can reason about pipeline speed and memory limits with simple math.',
      minutes: 35,
      tier: 'browser',
      objectives: [
        'Describe the fetch-decode-execute cycle and the difference between clock speed, CPU cores, and SIMD vectorization.',
        'Order the memory hierarchy from CPU registers to network storage by latency, bandwidth, and capacity.',
        'Explain why sequential reads and columnar layouts align with hardware blocks and CPU cache lines.',
        'Perform back-of-the-envelope calculations to predict transfer times and detect when a dataset will spill out of RAM.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Hardware Fundamentals Matter to Data Engineers

Imagine you just joined the data team at **Northstar Commerce**, an online retailer processing millions of customer orders. On your first week, an analyst asks why a Python script summarizing a 6 GB order file takes **42 minutes** on a modern laptop, while a colleague's query over the exact same data finishes in **1.8 seconds**.

Both programs compute the same sums and averages. The difference is not magic—it is **mechanical sympathy**: how well the software cooperates with the physical machine running it. One script forced random reads across disk and triggered millions of Python object lookups scattered across RAM; the other read contiguous columns sequentially straight into CPU cache.

Before writing your first SQL query or Spark job, you need an accurate mental model of what happens inside a computer when it reads a CSV file, filters rows, or writes a Parquet table. Hardware physics sets hard speed limits that no framework can cheat.

### When NOT to Optimize for Hardware

Knowing hardware does **not** mean hand-tuning CPU cache lines for every script you write:

- If a job processes 5,000 rows once a day and finishes in 0.4 seconds, clean readable code beats micro-optimization every time.
- Measure first, optimize second. Hardware math is most valuable during **capacity planning** (will this 4 GB file crash my 8 GB laptop?) and when a pipeline is visibly slow or expensive.

---

## The CPU: The Kitchen Chef

The **Central Processing Unit (CPU)** executes instructions—adding two integers, comparing a timestamp, or branching on an \`if\` statement. Inside each CPU **core**, work repeats in a continuous loop called the **fetch-decode-execute cycle**:

1. **Fetch:** Grab the next machine instruction from memory (usually already sitting in the ultra-fast instruction cache).
2. **Decode:** Interpret what operation to perform (for example, add two 64-bit numbers).
3. **Execute:** Perform the math or logic inside the **ALU (Arithmetic Logic Unit)** using tiny, lightning-fast scratchpad slots right inside the core called **registers**.

Three CPU concepts show up constantly in data engineering:

- **Clock Speed (GHz):** How many cycles per second a single core ticks. A 3.5 GHz core ticks 3.5 billion times per second—one clock cycle is roughly **0.3 nanoseconds (ns)**.
- **Multi-Core Processors:** Modern laptops (like an Apple Silicon M-series MacBook or a Ryzen Linux laptop) pack multiple independent cores on one chip. One core can parse file A while another compresses file B.
- **SIMD (Single Instruction, Multiple Data):** Special wide CPU registers can apply the *same* operation—such as adding tax to eight 64-bit numbers—in a **single** instruction. Modern analytical engines (DuckDB, Polars, Apache Arrow, NumPy) store numbers contiguously so the CPU can run SIMD instructions across whole batches at once. This is called **vectorized execution**.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m1-l1-q2',
              prompt:
                'When a CPU core applies a single arithmetic instruction to multiple contiguous values packed into a wide register at once, this hardware capability is called ___ (four-letter acronym).',
              answers: [['SIMD']],
              explanation:
                'SIMD stands for Single Instruction, Multiple Data. Engines like DuckDB, Polars, and NumPy lay out columns contiguously in memory so CPUs can process batches using SIMD vectorized instructions.',
              tags: ['cpu-architecture', 'vectorization'],
            },
          ],
        },
        {
          type: 'text',
          md: `## The Memory Hierarchy: Why Locality Is Everything

A CPU core can execute billions of instructions per second, yet fetching a single byte from main memory (RAM) takes hundreds of cycles—and fetching from an SSD or network takes **thousands to millions** of cycles. While waiting for data, the CPU sits completely idle (a **stall**).

To hide this speed gap, computers arrange storage in a **memory hierarchy**: small, blazing-fast memory sits right next to the CPU, while larger, slower, cheaper storage sits farther away.

\`\`\`mermaid
flowchart TD
  REG["CPU Registers (~0.3 ns | < 1 KB)"] --> L1["L1 Cache (~1 ns | 64–192 KB per core)"]
  L1 --> L2["L2 Cache (~4 ns | 512 KB–16 MB)"]
  L2 --> L3["L3 Cache (~15 ns | 8–64 MB shared)"]
  L3 --> RAM["Main Memory / RAM (~100 ns | 8–64 GB)"]
  RAM --> SSD["NVMe SSD (~20–100 µs | 256 GB–4 TB)"]
  SSD --> HDD["Spinning Disk / HDD (~5–10 ms | Multi-TB)"]
  HDD --> NET["Cloud Storage / Cross-Region Network (~10–150 ms | Virtually Unlimited)"]
\`\`\`

### Latency Numbers Every Data Engineer Should Know

Raw nanoseconds are hard to feel intuitively. The table below pairs approximate modern hardware latencies with a **human-scale analogy** where **1 nanosecond = 1 second**:

| Storage Layer | Typical Latency | Typical Bandwidth | Human Scale (1 ns = 1 sec) | Data Engineering Consequence |
| :--- | :--- | :--- | :--- | :--- |
| **CPU Register** | ~0.3 ns | Terabytes/s | 0.3 seconds (a blink) | Active arithmetic values inside a core |
| **L1 Cache** | ~1 ns | ~1,000+ GB/s | 1 second | Hot loop counters and current 64-byte cache line |
| **L2 / L3 Cache** | ~4–15 ns | 200–600 GB/s | 4–15 seconds | Small lookup tables and vectorized column batches |
| **Main Memory (RAM)** | ~100 ns | 50–150 GB/s | ~1.7 minutes | Active DataFrames, hash tables, DB buffer pools |
| **NVMe SSD (random 4 KB)** | ~50 µs (50,000 ns) | 3–7 GB/s (seq) | ~14 hours | Local DuckDB/Postgres files, disk spill scratch space |
| **Spinning HDD (seek)** | ~8 ms (8,000,000 ns) | 0.15–0.25 GB/s | ~3 months | Cold archival storage; catastrophic for random seeks |
| **Same-Region Cloud / S3** | ~10–30 ms | 0.1–2+ GB/s | ~4–11 months | First-byte overhead dominates tiny files! |
| **Cross-Continent Network** | ~100–150 ms | Varies | ~3–5 years | Never chat row-by-row with a remote database |

Look at that bottom row: **one** round-trip over a cross-continent network takes ~1,000,000× longer than reading from RAM. That single fact explains why sending 10,000 individual \`INSERT\` queries across a network takes minutes, whereas sending **one** batched bulk \`COPY\` takes half a second!`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Cache Lines: The CPU Never Fetches Just One Byte',
          md: `When a CPU misses in cache and fetches an integer from RAM, the memory controller actually pulls a contiguous **64-byte block** (or 128 bytes on Apple Silicon) called a **cache line**. If the next value your loop needs sits right beside the first value in memory (like elements in a contiguous array or column), it is *already* in L1 cache for free! This principle is called **spatial locality**.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l1-q1',
              prompt:
                'Northstar Commerce has a Python script that sends 50,000 individual `INSERT` statements over the network to a remote PostgreSQL database (20 ms round-trip each), instead of batching them into 50 bulk requests. Roughly how much time is spent **just waiting on network round-trips** in the unbatched version?',
              options: [
                'About 1 second',
                'About 16 minutes (1,000 seconds)',
                'About 10 milliseconds',
                'Zero time, because RAM caches network packets automatically',
              ],
              answer: 1,
              explanation:
                '50,000 sequential round-trips × 0.02 seconds = 1,000 seconds (~16.7 minutes) spent purely waiting on network latency! Batching into 50 requests drops the round-trip wait to 50 × 0.02 s = 1 second. RAM does not eliminate network round-trips for unbatched remote writes.',
              tags: ['memory-hierarchy', 'latency-math'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Storage Mechanics: Blocks, Sequential vs. Random I/O & Columnar Intuition

When your pipeline reads or writes files on disk, the operating system and storage controller do not read one character at a time. They transfer fixed-size chunks called **blocks** or **pages** (commonly **4 KB** at the OS/SSD level, and **8 KB–16 KB** inside databases like PostgreSQL and MySQL).

### Sequential vs. Random I/O

- **Sequential I/O** reads adjacent blocks one after another (Block 100, 101, 102, …). Both the SSD controller and the OS kernel notice the pattern and **prefetch** upcoming blocks ahead of time. A laptop NVMe SSD easily sustains **3,000–5,000 MB/s** sequentially.
- **Random I/O** jumps to unpredictable block addresses all over the disk (Block 9182, Block 14, Block 77412). Prefetching fails, every jump incurs latency, and throughput drops dramatically—especially on spinning HDDs where a mechanical arm must physically move!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m1-l1-q3',
              prompt:
                'Because NVMe SSDs have no spinning mechanical platters, reading 1 GB as 250,000 tiny random 4 KB files is just as fast as reading one contiguous 1 GB file sequentially.',
              answer: false,
              explanation:
                'False! Even on NVMe SSDs, 250,000 separate tiny files trigger massive filesystem metadata lookups, system-call overhead, and break OS prefetching. Sequential reads of large contiguous files are still orders of magnitude faster—this is the famous "small files problem" in data lakes.',
              tags: ['storage-io', 'sequential-vs-random'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Why File Layout Matters: Row vs. Columnar Storage

Suppose Northstar Commerce's \`orders\` table has **40 columns** (customer email, shipping address, notes, timestamps, amounts) and **10 million rows**. An analyst runs a query that only needs **two columns**: \`country\` and \`order_total\`.

- In a **row-oriented format** (CSV, JSON Lines, or PostgreSQL's heap table), all 40 columns of row 1 sit side by side, followed by all 40 columns of row 2. To read \`country\` and \`order_total\`, the machine must read **all 40 columns** off disk and discard 95% of the bytes!
- In a **columnar format** (Apache Parquet, Apache ORC), all 10 million values of \`country\` are stored contiguously together, and all 10 million values of \`order_total\` sit contiguously together. The engine reads **only those 2 column chunks** sequentially, skips the other 38 columns completely, compresses identical values tightly, and feeds contiguous arrays straight into CPU cache lines and SIMD registers.

---

## Real-World Industry Application: Back-of-the-Envelope Capacity Math

Before running any job on your local laptop (say an 8 GB Linux machine or a 16 GB MacBook Air) or sizing a cloud worker, experienced data engineers do a **30-second math check**:

### Worked Example: Will Northstar's Daily Export Fit in RAM?

Suppose Northstar exports **8,000,000 order rows** to CSV. Each row averages **220 bytes** on disk.

1. **Raw disk size:**
   \`8,000,000 rows × 220 bytes = 1,760,000,000 bytes ≈ 1.64 GB\`
2. **In-memory expansion:**
   Raw text files expand when parsed into in-memory structures (string headers, Python object wrappers, hash indexes, intermediate copies during transformations). A common safe rule of thumb is **2× to 4×** raw CSV size (and **4× to 8×** for compressed Parquet files!).
   - With a conservative \`2.5×\` expansion factor: \`1.64 GB × 2.5 ≈ 4.1 GB\` of RAM.
3. **Will it fit?**
   - On a **16 GB MacBook** (with ~10 GB free RAM): Yes, comfortably fits in memory!
   - On an **8 GB Ryzen laptop** (where the OS + browser already use ~4.5 GB, leaving only ~3.5 GB free): **No!** Loading the whole file at once into Pandas risks swapping to disk or getting killed by the OS. Instead, you switch to **streaming/chunked processing** or an out-of-core engine like DuckDB.
4. **Sequential read time on an NVMe SSD (~2,500 MB/s realistic throughput):**
   \`1,678 MB / 2,500 MB/s ≈ 0.67 seconds\` (670 ms).
   Over a 50 MB/s corporate VPN connection, that *exact same file* takes:
   \`1,678 MB / 50 MB/s ≈ 33.6 seconds\`.

\`\`\`python
# Quick capacity check you can run in Python before loading a big file
rows = 8_000_000
avg_row_bytes = 220
raw_mb = (rows * avg_row_bytes) / (1024 * 1024)
estimated_ram_mb = raw_mb * 2.5
nvme_read_ms = (raw_mb / 2500) * 1000

print(f"Raw size: {raw_mb:.1f} MB | Est. RAM: {estimated_ram_mb:.1f} MB | NVMe read: {nvme_read_ms:.1f} ms")
\`\`\`

Notice how **four lines of arithmetic** immediately tell you whether a job needs streaming, how long disk I/O should take, and whether a 20-minute runtime indicates a terrible bug in your code!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Trap: Compressed File Size ≠ RAM Footprint',
          md: `A **500 MB gzipped CSV** or **Parquet** file looks tiny in \`ls -lh\`, so beginners load it straight into memory on an 8 GB laptop and wonder why their machine freezes. Compression often shrinks text and repetitive columns by **5× to 10×**—meaning that innocent 500 MB file can balloon to **3–5 GB** once decompressed into RAM!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l1-q4',
              prompt:
                'You have an 8 GB RAM laptop with 3 GB currently free. You need to aggregate a 600 MB `.csv.gz` file whose compression ratio is 6:1. What is the safest approach?',
              options: [
                'Load the entire uncompressed file into a single Python list of dictionaries, because 600 MB is much smaller than 3 GB',
                'Process the file in streaming chunks (or use an out-of-core engine like DuckDB), because decompressing 600 MB at 6:1 yields ~3.6 GB before object overhead',
                'Move the file into CPU L1 cache manually first',
                'Split the file into 600,000 1 KB files so each file is tiny',
              ],
              answer: 1,
              explanation:
                '600 MB × 6 = 3.6 GB of raw uncompressed text, and Python object overhead makes it even larger—far exceeding your 3 GB of free RAM! Streaming/chunking keeps memory usage bounded and tiny. Splitting into 600,000 tiny files creates severe I/O overhead, and software cannot manually pin files in L1 cache.',
              tags: ['capacity-math', 'ram-footprint'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p1-m1-l1-ex1',
            title: 'Build a Hardware Transfer & RAM Spill Estimator',
            difficulty: 'beginner',
            tags: ['capacity-math', 'latency-math', 'ram-footprint'],
            xp: 50,
            prompt: `Northstar Commerce's data platform team wants a lightweight Python helper to sanity-check ingestion jobs before running them on developer laptops (8 GB or 16 GB RAM).

Implement three functions:

1. \`estimate_transfer_ms(size_mb, bandwidth_mb_s)\`:
   - Returns the transfer duration in **milliseconds** rounded to 2 decimal places (\`round(..., 2)\`).
   - Raises \`ValueError\` if \`size_mb < 0\` or \`bandwidth_mb_s <= 0\`.
2. \`fits_in_ram(num_rows, avg_row_bytes, available_ram_mb, expansion_factor=2.5)\`:
   - Calculates estimated memory in bytes as \`num_rows * avg_row_bytes * expansion_factor\`.
   - Compares it against \`available_ram_mb * 1024 * 1024\` (using binary MiB = 1,048,576 bytes).
   - Returns \`True\` if estimated memory is \`<=\` available RAM, else \`False\`.
3. \`choose_strategy(num_rows, avg_row_bytes, available_ram_mb)\`:
   - Uses \`fits_in_ram\` (with default \`expansion_factor=2.5\`).
   - Returns \`"in-memory"\` if the dataset fits, otherwise returns \`"streaming"\`.`,
            starter: `def estimate_transfer_ms(size_mb: float, bandwidth_mb_s: float) -> float:
    # TODO: validate inputs and return milliseconds rounded to 2 decimals
    return 0.0


def fits_in_ram(
    num_rows: int,
    avg_row_bytes: int,
    available_ram_mb: float,
    expansion_factor: float = 2.5,
) -> bool:
    # TODO: compare expanded byte size against available_ram_mb * 1024 * 1024
    return False


def choose_strategy(num_rows: int, avg_row_bytes: int, available_ram_mb: float) -> str:
    # TODO: return "in-memory" or "streaming"
    return ""
`,
            hints: [
              'For `estimate_transfer_ms`, time in seconds is `size_mb / bandwidth_mb_s`. Multiply by `1000` to convert seconds to milliseconds, then wrap with `round(..., 2)`.',
              'Remember to guard invalid inputs in `estimate_transfer_ms`: `if size_mb < 0 or bandwidth_mb_s <= 0: raise ValueError(...)`.',
              'In `fits_in_ram`, compute `estimated_bytes = num_rows * avg_row_bytes * expansion_factor` and `available_bytes = available_ram_mb * 1024 * 1024`, then return `estimated_bytes <= available_bytes`.',
              'In `choose_strategy`, simply call `fits_in_ram(num_rows, avg_row_bytes, available_ram_mb)` and return `"in-memory"` when `True` or `"streaming"` when `False`.',
            ],
            solution: `def estimate_transfer_ms(size_mb: float, bandwidth_mb_s: float) -> float:
    if size_mb < 0 or bandwidth_mb_s <= 0:
        raise ValueError("size_mb must be >= 0 and bandwidth_mb_s must be > 0")
    seconds = size_mb / bandwidth_mb_s
    return round(seconds * 1000, 2)


def fits_in_ram(
    num_rows: int,
    avg_row_bytes: int,
    available_ram_mb: float,
    expansion_factor: float = 2.5,
) -> bool:
    estimated_bytes = num_rows * avg_row_bytes * expansion_factor
    available_bytes = available_ram_mb * 1024 * 1024
    return estimated_bytes <= available_bytes


def choose_strategy(num_rows: int, avg_row_bytes: int, available_ram_mb: float) -> str:
    if fits_in_ram(num_rows, avg_row_bytes, available_ram_mb):
        return "in-memory"
    return "streaming"
`,
            solutionExplanation: `Each helper codifies a core back-of-the-envelope capacity check:
- \`estimate_transfer_ms\` converts MB and MB/s into milliseconds while rejecting impossible inputs (zero or negative bandwidth would cause division by zero or nonsensical negative durations).
- \`fits_in_ram\` converts MiB into bytes (\`1024 * 1024\`) and applies an \`expansion_factor\` (default \`2.5\`) to account for in-memory parsing overhead.
- \`choose_strategy\` translates hardware math directly into an engineering decision: load into RAM when safe, or stream chunk-by-chunk when the working set exceeds free memory.`,
            tests: [
              {
                name: 'estimate_transfer_ms calculates NVMe and network durations accurately',
                code: `assert estimate_transfer_ms(1000, 2500) == 400.0, f"Expected 400.0 ms, got {estimate_transfer_ms(1000, 2500)}"
assert estimate_transfer_ms(500, 50) == 10000.0, f"Expected 10000.0 ms, got {estimate_transfer_ms(500, 50)}"
assert estimate_transfer_ms(0, 1000) == 0.0, "Zero MB should take 0.0 ms"
assert estimate_transfer_ms(100, 300) == 333.33, f"Expected 333.33 ms, got {estimate_transfer_ms(100, 300)}"`,
              },
              {
                name: 'estimate_transfer_ms rejects invalid bandwidth or negative size',
                code: `for bad_args in [(-5, 100), (100, 0), (100, -10)]:
    raised = False
    try:
        estimate_transfer_ms(*bad_args)
    except ValueError:
        raised = True
    assert raised, f"Expected ValueError for args {bad_args}"`,
              },
              {
                name: 'fits_in_ram accounts for binary MiB and expansion_factor',
                code: `assert fits_in_ram(1_000_000, 200, 1024) is True, "1M x 200B x 2.5 (~477 MiB) should fit in 1024 MiB"
assert fits_in_ram(8_000_000, 220, 3500) is False, "8M x 220B x 2.5 (~4196 MiB) should NOT fit in 3500 MiB"
assert fits_in_ram(1024 * 1024, 1, 2.5, expansion_factor=2.5) is True, "Exact boundary should return True"
assert fits_in_ram(1_000_000, 200, 500, expansion_factor=4.0) is False, "Custom expansion_factor=4.0 should spill"`,
              },
              {
                name: 'choose_strategy switches between in-memory and streaming correctly',
                code: `assert choose_strategy(500_000, 150, 2048) == "in-memory", "Small dataset should choose in-memory"
assert choose_strategy(20_000_000, 300, 3072) == "streaming", "Large dataset on 3 GB free RAM should choose streaming"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Assuming disk file size equals RAM consumption—compressed CSVs and Parquet files often expand 3×–10× when loaded into memory.',
        'Sending thousands of small row-by-row queries or HTTP calls across a network instead of batching, letting network round-trip latency dominate runtime.',
        'Confusing latency (how long one operation waits to start/finish) with bandwidth (how many megabytes per second flow once streaming starts).',
        'Writing millions of tiny 1 KB files to SSD or S3, destroying sequential throughput with metadata overhead.',
      ],
      troubleshooting: [
        {
          problem: 'My Python script reads a 1 GB CSV at only ~5 MB/s even though I have a fast NVMe SSD.',
          fix: 'The bottleneck is almost certainly CPU parsing/Python object creation rather than disk I/O. Profile with `time` and switch from row-by-row pure Python loops to vectorized readers (DuckDB, Polars, or chunked `csv` processing).',
        },
        {
          problem: 'My laptop freezes and the fan spins up loudly while loading a dataset.',
          fix: 'Your process exceeded physical RAM and is thrashing swap space on disk. Interrupt the script (`Ctrl+C`), estimate the uncompressed memory footprint, and switch to streaming or chunked reads.',
        },
      ],
      references: [
        {
          title: 'Apache Parquet — Overview & Columnar Storage Motivation',
          url: 'https://parquet.apache.org/docs/overview/motivation/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Python sys — System-Specific Parameters and getsizeof()',
          url: 'https://docs.python.org/3/library/sys.html',
          publisher: 'Python Software Foundation',
        },
        {
          title: 'Linux Programmer’s Manual (man7.org)',
          url: 'https://man7.org/linux/man-pages/',
          publisher: 'Linux man-pages Project',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2                                                            */
    /* ================================================================== */
    {
      id: 'p1-m1-l2-os-processes-threads',
      title: 'Operating Systems, Processes, Threads & Virtual Memory',
      summary:
        'Learn how the OS kernel isolates processes, schedules threads, manages virtual memory, and why pipelines die with OOM exit code 137.',
      minutes: 35,
      tier: 'browser',
      objectives: [
        'Explain the role of the OS kernel, user space vs. kernel space, and system calls.',
        'Diagnose virtual memory exhaustion, swap thrashing, and Linux OOM kills (exit code 137).',
        'Explain file descriptors and how unclosed files or sockets cause production failures.',
        'Contrast processes and threads in memory isolation, overhead, concurrency, and parallelism.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Data Engineers Must Understand the Operating System

When you run a Python ETL script, a Docker container, or a PostgreSQL database, your code never touches the CPU scheduler, RAM chips, or SSD controller directly. Instead, it asks the **Operating System (OS)**—Linux on servers/containers, macOS on your MacBook—to manage hardware safely across dozens of competing programs.

When pipelines fail mysteriously in production, the error message almost always comes straight from the OS:
- \`Killed\` (exit code \`137\`)
- \`OSError: [Errno 24] Too many open files\`
- \`BrokenPipeError: [Errno 32] Broken pipe\`
- \`PermissionError: [Errno 13] Permission denied\`

Understanding **kernel space**, **virtual memory**, **file descriptors**, and **processes vs. threads** turns those cryptic crashes into immediate, actionable diagnoses.

### When NOT to Worry About OS Internals

You rarely need to write custom OS-level C code or tune kernel scheduler parameters as a Junior/Mid-level Data Engineer. Focus on the operational boundaries your pipelines actually hit: memory limits, open file descriptors, process isolation, and CPU vs. I/O concurrency.

---

## Kernel Space, User Space & System Calls

An operating system splits execution into two privilege rings:

- **User Space:** Where your applications run (Python, Bash, PostgreSQL, your browser). User-space code is restricted—if your Python script crashes, it cannot corrupt the rest of the machine.
- **Kernel Space:** The privileged core of the OS (**Linux kernel** on Ubuntu/Debian/containers, **XNU kernel** on macOS). The kernel owns CPU scheduling, RAM allocation, disk drivers, and network sockets.

Whenever your script opens a CSV file, writes a log line, or calls a REST API, it makes a **system call (syscall)** such as \`open()\`, \`read()\`, \`write()\`, or \`socket()\`, asking the kernel to do the privileged work and return the result. Switching between user space and kernel space takes microseconds—cheap once, expensive if you accidentally make 10 million tiny 1-byte \`write()\` syscalls without buffering!

---

## Virtual Memory, Swap & the Dreaded OOM Killer (Exit Code 137)

If you run five programs at once, how do they avoid overwriting each other's bytes in RAM?

The kernel gives every process its own private illusion of contiguous memory called **virtual memory**, sliced into fixed-size **pages** (usually 4 KB on x86_64 Linux, 16 KB on Apple Silicon macOS). Behind the scenes, the CPU's Memory Management Unit (MMU) translates each virtual address to a real physical RAM frame using a **page table**.

Here is what happens when your data pipeline allocates more memory than physical RAM can hold:

1. **Page Fault:** Your program accesses a virtual page not currently in physical RAM, so the kernel pauses the process briefly to map or load it.
2. **Swapping / Thrashing:** When physical RAM fills up, the OS evicts "cold" pages to a reserved slice of disk called **swap space**. Because SSDs are ~500× slower than RAM, a pipeline that constantly reads swapped-out pages stalls completely—a meltdown called **thrashing**.
3. **The OOM Killer (Linux & Containers):** When both RAM and swap (or a container's memory limit) run dry, the Linux kernel invokes the **Out-Of-Memory (OOM) Killer**. It picks the largest memory hog (almost always your data script!) and terminates it instantly with \`SIGKILL\` (signal \`9\`). Because Unix reports signal-killed exits as \`128 + signal_number\`, your orchestrator logs **\`exit code 137\`** (\`128 + 9\`).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l2-q1',
              prompt:
                'Your nightly Python ETL job inside a Linux container stops abruptly with no Python traceback and reports `exit code 137`. What is the most likely root cause?',
              options: [
                'A syntax error on line 137 of the script',
                'The Linux OOM Killer terminated the process with SIGKILL (signal 9) because it exceeded available memory',
                'The remote API returned HTTP 137',
                'The CPU overheated and shut down the kernel',
              ],
              answer: 1,
              explanation:
                'Unix shells encode signal termination as `128 + signal`. Signal 9 is `SIGKILL`, which the Linux OOM Killer sends when a process or container exceeds its memory ceiling (`128 + 9 = 137`). Because `SIGKILL` terminates immediately at the kernel level, Python never gets a chance to print a traceback.',
              tags: ['os-memory', 'oom-killer'],
            },
          ],
        },
        {
          type: 'text',
          md: `### File Descriptors: Everything Is a File

In Unix (Linux and macOS), open files, terminal streams, pipes, and even network connections are all represented by small non-negative integers called **file descriptors (FDs)**:
- \`0\` = standard input (\`stdin\`)
- \`1\` = standard output (\`stdout\`)
- \`2\` = standard error (\`stderr\`)
- \`3, 4, 5, …\` = files and sockets your program opens.

The kernel enforces a per-process cap on open FDs (check yours with \`ulimit -n\`, often 1,024 or 4,096). If an ingestion loop opens thousands of partition files or HTTP sockets without closing them (for example, skipping Python's \`with open(...) as f:\`), it exhausts the limit and crashes with \`Too many open files\`.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Exit Code 137 Means OOM Killed — Not a Syntax Bug',
          md: `Whenever Airflow, Docker, or GitHub Actions reports \`Command exited with status 137\` (or your terminal prints just \`Killed\`), **stop searching your code for typos**. Exit code \`137 = 128 + 9 (SIGKILL)\` almost always means the OS or container runtime killed your process for exceeding its memory limit. Check your dataset size, reduce batch size, or stream the data.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m1-l2-q2',
              prompt:
                'On Linux and macOS, every open file, pipe, and network socket consumes a file descriptor from the process’s kernel limit.',
              answer: true,
              explanation:
                'True! Unix follows the "everything is a file" abstraction. Leaving files or database connections unclosed leaks file descriptors until the process hits its `ulimit -n` ceiling and fails with `Too many open files`.',
              tags: ['os-fundamentals', 'file-descriptors'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Processes vs. Threads

Once you know what a single running program looks like to the OS, the next question is: **how do we run multiple tasks at once?** Operating systems offer two fundamental units of execution: **processes** and **threads**.

\`\`\`mermaid
flowchart LR
  subgraph P1["Process A (PID 4102)"]
    direction TB
    M1["Isolated Virtual Memory (Heap + Code + FDs)"]
    T1["Thread 1 (Own Stack + Registers)"]
    T2["Thread 2 (Own Stack + Registers)"]
    M1 --- T1
    M1 --- T2
  end
  subgraph P2["Process B (PID 4109)"]
    direction TB
    M2["Separate Isolated Memory (Heap + Code + FDs)"]
    T3["Main Thread (Own Stack + Registers)"]
    M2 --- T3
  end
\`\`\`

| Dimension | Process | Thread |
| :--- | :--- | :--- |
| **Memory** | Completely **isolated** virtual address space | **Shares** heap memory & file descriptors with sibling threads; own call stack |
| **Crash Blast Radius** | If Process A crashes, Process B keeps running | If one thread corrupts shared memory or segfaults, the whole process dies |
| **Startup & RAM Cost** | Heavier (copies/maps separate memory structures) | Lightweight (fast to spawn, minimal extra RAM) |
| **Communication** | Needs explicit IPC (pipes, sockets, queues, files) | Direct shared variables—which risks **race conditions** without locks |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l2-q3',
              prompt:
                'How do threads inside the same process differ from separate OS processes?',
              options: [
                'Threads share the process’s heap memory and file descriptors, whereas separate processes have isolated virtual address spaces',
                'Threads cannot run on Linux; they only exist on macOS',
                'Separate processes share all global variables automatically without IPC',
                'Threads always consume 10× more RAM than separate processes',
              ],
              answer: 0,
              explanation:
                'Threads within a single process share the same heap and open file descriptors (each thread keeps its own stack and registers). Separate processes have isolated virtual memory, requiring IPC (pipes, sockets, queues) to communicate.',
              tags: ['processes-vs-threads', 'os-fundamentals'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Concurrency vs. Parallelism (and Python's GIL Preview)

Beginners constantly mix these two terms up, so lock in the distinction now:

- **Concurrency** is about **structure**—dealing with many tasks in overlapping time periods (for example, sending 10 HTTP API requests and reading whichever response arrives first while the others wait on the network). Even a **single CPU core** can be concurrent!
- **Parallelism** is about **simultaneous hardware execution**—running calculations on **multiple CPU cores at the exact same instant** (for example, compressing 4 Parquet partitions simultaneously across 4 cores).

In **data engineering**, match the tool to the bottleneck:

1. **I/O-bound workloads** (waiting on REST APIs, S3 downloads, database queries): **Threads** or **async I/O** shine because while one task waits on the network, another submits its request. Memory stays low!
2. **CPU-bound workloads** (parsing JSON, regex cleaning, calculating aggregations): You want true **parallelism** across cores. Standard CPython has a **Global Interpreter Lock (GIL)** that lets only one thread execute Python bytecode at a time—so pure-Python CPU work uses **multiple processes** (or better yet, delegates to compiled C/Rust engines like **Polars**, **DuckDB**, or **PyArrow**, which release the GIL and run multi-threaded across all cores natively!).

---

## Real-World Industry Application: Right-Sizing Workers on Modest Hardware

At Northstar Commerce, a junior engineer configured an ingestion runner with \`WORKERS=16\` (16 separate Python processes) to speed up CSV parsing. On a 16-core 64 GB cloud VM it worked fine. When another teammate pulled the repo and ran it locally on an **8 GB Ryzen 3 laptop (2 cores / 4 threads)**, each Python worker loaded ~600 MB of libraries and buffers—\`16 × 600 MB = 9.6 GB\`—immediately triggering the OOM Killer!

**The rule of thumb for process pools:**
- For CPU-bound process pools, set workers to **at most the number of physical CPU cores** (e.g., \`2\` on an 8 GB Ryzen 3 laptop, \`4–8\` on a MacBook Air).
- Multiply \`workers × peak_memory_per_worker\` to verify you stay well below free RAM before launching!

### Worked Diagnostic Walkthrough: Reading Memory Metrics Before an OOM Kill

Before a process crashes with exit code \`137\`, you can inspect how much physical RAM it is actually consuming using two key OS metrics:

- **VSS / VSZ (Virtual Size):** Total address space mapped by the process (including shared libraries and uncommitted reservations). This number often looks huge and misleading—do **not** panic over VSZ!
- **RSS (Resident Set Size):** Actual physical RAM frames currently occupied by this process. **RSS is the number that triggers swap thrashing and the OOM Killer.**

\`\`\`bash
# Inspect RSS memory (in KB) of your Python processes on macOS or Linux
ps -o pid,rss,vsz,comm -p $(pgrep -d, python3)

# Linux quick summary of total / used / available RAM (and swap!) in megabytes
free -m

# macOS quick memory pressure check
memory_pressure | head -n 5
\`\`\`

### Protecting Pipelines Against File-Descriptor Leaks

Consider two versions of a Northstar partition-writer script that writes 1,500 daily region files:

\`\`\`python
# BAD: Leaks 1,500 open file descriptors! Crashes with Errno 24 when ulimit -n is 1024.
files = {}
for row in orders:
    region = row["region"]
    if region not in files:
        files[region] = open(f"out/{region}.csv", "a")  # Never closed on exception!
    files[region].write(f"{row['order_id']}\\n")

# GOOD: Deterministic context manager closes every FD immediately after writing
from collections import defaultdict

grouped = defaultdict(list)
for row in orders:
    grouped[row["region"]].append(row["order_id"])

for region, order_ids in grouped.items():
    with open(f"out/{region}.csv", "a", encoding="utf-8") as f:
        for oid in order_ids:
            f.write(f"{oid}\\n")
    # Kernel closes the file descriptor here — only 1 FD open at a time!
\`\`\`

Look at the hardware difference: the buggy version holds up to 1,500 OS kernel file descriptors open simultaneously and loses buffered rows if an exception fires mid-loop. The second version holds **exactly 1 file descriptor** open at a time and flushes deterministically on exit.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Spawning Too Many Processes Hurts Performance Even Before OOM',
          md: `Running 32 CPU-heavy processes on a 4-core machine forces the OS scheduler to constantly pause and swap processes (**context switching**), flushing CPU caches each time. More workers than CPU cores for CPU-bound tasks actually makes pipelines **slower**.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m1-l2-q4',
              prompt:
                'Dealing with multiple overlapping tasks (such as waiting on several API responses at once, even on one CPU core) is called ___, whereas executing multiple computations at the exact same instant across multiple CPU cores is called ___.',
              answers: [['concurrency'], ['parallelism']],
              explanation:
                'Concurrency is structuring work to make progress on multiple tasks over overlapping time windows (ideal for I/O-bound work). Parallelism is literal simultaneous execution on multiple hardware cores (ideal for CPU-bound work).',
              tags: ['concurrency-parallelism', 'processes-vs-threads'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m1-l2-ex1',
            title: 'Triage OS OOM & File-Descriptor Crash Logs',
            difficulty: 'beginner',
            tags: ['oom-killer', 'file-descriptors', 'cli-grep'],
            xp: 50,
            cwd: '/home/learner/system',
            fs: {
              '/home/learner/system/kernel_events.log': [
                '2026-11-14T02:00:01Z INFO scheduler started worker pid=4101 job=orders_sync',
                '2026-11-14T02:01:12Z WARN worker pid=4101 rss_mb=3200 approaching memory limit',
                '2026-11-14T02:01:45Z ERROR kernel Out of memory: Killed process 4101 (python3) exit_code=137',
                '2026-11-14T02:05:00Z INFO scheduler started worker pid=4210 job=clickstream_sync',
                '2026-11-14T02:06:19Z ERROR worker pid=4210 OSError: [Errno 24] Too many open files',
                '2026-11-14T02:10:00Z INFO scheduler started worker pid=4305 job=payments_sync',
                '2026-11-14T02:11:30Z ERROR kernel Out of memory: Killed process 4305 (python3) exit_code=137',
                '2026-11-14T02:12:00Z INFO scheduler heartbeat ok',
              ].join('\n') + '\n',
              '/home/learner/system/workers.conf': 'WORKERS=16\nMAX_MEM_MB=4096\n',
            },
            prompt: `Northstar Commerce's overnight ingestion jobs failed on the staging Linux host. The system log has been collected in \`/home/learner/system/kernel_events.log\`.

Using the terminal (you start inside \`/home/learner/system\`):

1. Filter \`kernel_events.log\` for all lines containing \`Killed process\` and save them to \`/home/learner/system/oom_kills.txt\`.
2. Filter \`kernel_events.log\` for all lines containing \`Too many open files\` and save them to \`/home/learner/system/fd_errors.txt\`.
3. Display the line count of \`oom_kills.txt\` using \`wc -l\` so it appears in your terminal output.`,
            starter: `# Inspect kernel_events.log and save the OOM and FD error reports below
`,
            hints: [
              'Use `cat kernel_events.log` first if you want to see the raw log entries.',
              'To filter lines matching a phrase and redirect to a file, use `grep "Killed process" kernel_events.log > oom_kills.txt`.',
              'Repeat with `grep "Too many open files" kernel_events.log > fd_errors.txt`.',
              'Run `wc -l oom_kills.txt` to print the count of OOM kills to stdout.',
            ],
            solution: `grep "Killed process" kernel_events.log > oom_kills.txt
grep "Too many open files" kernel_events.log > fd_errors.txt
wc -l oom_kills.txt`,
            solutionExplanation: `We used \`grep\` to isolate the two distinct OS-level failure modes in \`kernel_events.log\` without modifying the original log:
1. \`grep "Killed process" kernel_events.log > oom_kills.txt\` captures both \`exit_code=137\` OOM events (\`pid=4101\` and \`pid=4305\`).
2. \`grep "Too many open files" kernel_events.log > fd_errors.txt\` isolates the file-descriptor leak in \`clickstream_sync\`.
3. \`wc -l oom_kills.txt\` confirms exactly \`2\` OOM kills occurred during the batch window.`,
            checks: [
              { type: 'fileExists', name: 'oom_kills.txt created', path: '/home/learner/system/oom_kills.txt' },
              {
                type: 'fileContains',
                name: 'oom_kills.txt contains PID 4101 OOM event',
                path: '/home/learner/system/oom_kills.txt',
                text: 'Killed process 4101',
              },
              {
                type: 'fileContains',
                name: 'oom_kills.txt contains PID 4305 OOM event',
                path: '/home/learner/system/oom_kills.txt',
                text: 'Killed process 4305',
              },
              { type: 'fileExists', name: 'fd_errors.txt created', path: '/home/learner/system/fd_errors.txt' },
              {
                type: 'fileContains',
                name: 'fd_errors.txt contains Errno 24 line',
                path: '/home/learner/system/fd_errors.txt',
                text: 'Too many open files',
              },
              { type: 'outputContains', name: 'Terminal printed count 2 from wc -l', text: '2' },
            ],
          },
        },
      ],
      commonMistakes: [
        'Ignoring exit code 137 or searching for a Python bug when the Linux OOM Killer actually terminated the process.',
        'Opening files or HTTP sessions inside a loop without `with` context managers, exhausting `ulimit -n` file descriptors.',
        'Configuring 16+ multiprocessing workers on a 2-core or 4-core laptop, multiplying memory usage and causing swap thrashing.',
        'Using Python threads to speed up pure-Python CPU math without realizing the GIL serializes Python bytecode execution.',
      ],
      troubleshooting: [
        {
          problem: 'My pipeline throws `OSError: [Errno 24] Too many open files`.',
          fix: 'Audit every `open()` call and network client so it uses a `with` statement or shared session pool. You can check your shell limit with `ulimit -n`.',
        },
        {
          problem: 'My container exits silently with code 137.',
          fix: 'The container hit its memory limit. Profile peak RAM usage, read files in chunks/streams instead of all at once, or lower the number of concurrent worker processes.',
        },
      ],
      references: [
        {
          title: 'Linux Kernel Documentation — Out of Memory Management',
          url: 'https://docs.kernel.org/admin-guide/mm/concepts.html',
          publisher: 'The Linux Kernel Organization',
        },
        {
          title: 'Python Documentation — multiprocessing vs threading',
          url: 'https://docs.python.org/3/library/multiprocessing.html',
          publisher: 'Python Software Foundation',
        },
        {
          title: 'Linux man-pages — signal(7) Standard Signals',
          url: 'https://man7.org/linux/man-pages/man7/signal.7.html',
          publisher: 'Linux man-pages Project',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3                                                            */
    /* ================================================================== */
    {
      id: 'p1-m1-l3-algorithms-complexity',
      title: 'Programming Logic, Data Structures & Big-O for Data Volumes',
      summary:
        'Master problem decomposition, hash tables, B-trees, and Big-O growth math so your pipelines scale smoothly from 1,000 test rows to 100 million production rows.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Decompose data transformation problems into inputs, invariants, and edge cases before coding.',
        'Choose between arrays/lists, hash tables (dicts/sets), and sorted/B-tree structures based on access patterns.',
        'Estimate operation counts for O(1), O(log N), O(N), O(N log N), and O(N²) algorithms at 1M–100M row scales.',
        'Spot and eliminate hidden O(N²) traps while balancing time complexity against memory footprint.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Algorithms & Big-O Matter in Data Engineering

Many beginners think Big-O notation is only for software engineering whiteboard interviews. In data engineering, **Big-O is the difference between a 2-second job and an 11-day outage**.

Here is a true-to-life scenario from **Northstar Commerce**: a developer wrote a script to flag orders belonging to suspicious accounts. In unit tests with **100 orders** and **20 fraud IDs**, the script ran in **0.001 seconds**. Deployed to production on **500,000 orders** and **100,000 fraud IDs**, it ran for **6 hours** and timed out.

Why? Because inside a loop over all orders, the code wrote \`if order["customer_id"] in fraud_list:\`. Checking membership in a plain Python \`list\` scans from start to finish—an **O(N × M)** (effectively **O(N²)**) nested scan doing **50 billion comparisons**! Changing ONE line—converting \`fraud_list\` into a \`set\`—dropped the runtime from **6 hours to 0.15 seconds**.

### When NOT to Over-Engineer Algorithms

- Do not invent a complex custom data structure when Python's built-in \`dict\` / \`set\`, PostgreSQL's B-tree index, or DuckDB's vectorized hash join already implements it in battle-tested C/Rust.
- When \`N\` is guaranteed tiny (for example, 12 months of the year or 50 US states), clarity wins over shaving microseconds.

---

## Step 1: Programming Logic & Problem Decomposition

Before touching the keyboard, break any data problem into four pieces:

1. **Input Contract:** What shape are the records? Can fields be \`None\`, empty strings, mixed-case, or duplicated?
2. **Output Contract:** What exact structure, ordering, and data types must you emit?
3. **Invariant:** What statement stays true after processing every single row? (For example: *"After row \`i\`, \`seen_ids\` contains every unique \`order_id\` seen in rows \`0..i\`."*)
4. **Edge Cases:** Always test your logic mentally against:
   - An **empty input** (0 rows)
   - A **single row**
   - **Duplicate keys** or missing matches
   - **Massive scale** (what happens if rows grow 1,000×?)

---

## Step 2: Three Data Structures That Power All of Data Engineering

Almost every database, file format, and ETL script rests on three core structures:

### 1. Contiguous Arrays / Lists (\`list\`)
Elements sit side by side in memory.
- **Read by index (\`arr[42]\`):** **O(1)** — instant pointer arithmetic!
- **Append to end:** **O(1)** amortized.
- **Search by value (\`x in arr\`):** **O(N)** — must scan element by element until found.
- *DE Use Case:* Storing ordered batches or columnar chunks you intend to scan sequentially.

### 2. Hash Tables (\`dict\` and \`set\`)
A **hash function** converts a key (like \`"cust_94812"\`) into an array bucket index in constant time.
- **Lookup / Insert / Delete by exact key:** **O(1)** average! Whether the set holds 100 items or 10,000,000 items, looking up a key takes roughly **one** hop.
- **Limitation:** Hash tables do **not** keep keys sorted, so they cannot answer range queries like *"find all orders between March 1 and March 7"* without scanning everything.
- *DE Use Case:* Deduplicating IDs, counting frequencies (\`GROUP BY\`), and **Hash Joins** in SQL and Spark.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l3-q1',
              prompt:
                'You need to check whether each incoming `customer_id` from a stream of 2 million orders exists in a blocklist of 200,000 IDs. Which Python container should store the blocklist?',
              options: [
                'A Python `list`, because lists use less memory and support `in` in O(1) time',
                'A Python `set`, because hash-table membership lookup (`id in blocklist`) is O(1) average time',
                'A single comma-separated `str`, checked with substring search',
                'A nested list of lists so each ID has two indices',
              ],
              answer: 1,
              explanation:
                'Checking `x in a_set` computes a hash and checks one bucket in O(1) average time. Checking `x in a_list` or substring search scans linearly in O(M) time—turning 2M × 200K into 400 billion operations!',
              tags: ['data-structures', 'hash-tables'],
            },
          ],
        },
        {
          type: 'text',
          md: `### 3. Sorted Structures & B-Trees
When keys are kept in sorted order, **binary search** compares your target to the middle element and discards **half** of the remaining data on every step.
- **Lookup & Range Scans:** **O(log N)**. Searching **1,000,000,000** (one billion!) sorted items takes only **~30 comparisons** (\`log₂(10⁹) ≈ 30\`).
- Databases generalize binary search trees into wide, disk-friendly **B-Trees** (hundreds of keys per 8 KB page) so finding any row among a billion records takes just **3 to 4 disk page reads**!
- *DE Use Case:* PostgreSQL primary-key indexes, time-range lookups (\`WHERE order_ts BETWEEN ...\`), and sorted Parquet row groups.

\`\`\`mermaid
flowchart TD
  Q["What access pattern does your pipeline need?"] -->|"Exact key match / deduplication / GROUP BY"| HASH["Hash Table (dict / set) — O(1) avg lookup"]
  Q -->|"Range query (BETWEEN, >=, ORDER BY)"| BTREE["Sorted Array / B-Tree Index — O(log N) lookup"]
  Q -->|"Full sequential scan / batch math"| ARR["Contiguous Array / Column — O(N) cache-friendly scan"]
\`\`\`
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m1-l3-q2',
              prompt:
                'Binary search eliminates half of the remaining sorted elements at every step, giving it a worst-case time complexity of O(___).',
              answers: [['log N', 'log(N)', 'log n', 'log(n)', 'log2 N', 'log2(N)']],
              explanation:
                'Halving N repeatedly takes at most log₂(N) steps, written as O(log N). For 1,000,000 sorted rows, that is at most ~20 comparisons!',
              tags: ['big-o', 'binary-search'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Step 3: Big-O Growth at Real Data Engineering Scale

**Big-O notation** describes how the number of operations (time) or bytes (space) grows as the input size \`N\` gets large—ignoring constant multipliers so the dominant scaling shape stands out.

Look at how brutally different complexity classes behave when your dataset grows from a **dev sample (1,000 rows)** to **production (100,000,000 rows)**—assuming a fast engine executes ~100 million simple operations per second:

| Complexity | Name | N = 1,000 | N = 1,000,000 | N = 100,000,000 | Typical Data Operation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **O(1)** | Constant | 1 op (< 1 µs) | 1 op (< 1 µs) | 1 op (< 1 µs) | Array index lookup, hash table lookup |
| **O(log N)** | Logarithmic | ~10 ops | ~20 ops | ~27 ops | B-Tree index lookup, binary search |
| **O(N)** | Linear | 1,000 ops | 1M ops (~10 ms) | 100M ops (~1 s) | Single-pass CSV filter, streaming sum, hash join |
| **O(N log N)** | Linearithmic | ~10,000 ops | ~20M ops (~0.2 s) | ~2.7B ops (~27 s) | Sorting (\`ORDER BY\`), sort-merge join |
| **O(N²)** | Quadratic | 1,000,000 ops (~10 ms) | **1 Trillion ops (~2.8 hours!)** | **10¹⁶ ops (~3.1 YEARS!)** | Nested loop join, \`x in list\` inside a loop |

Pause and stare at the **O(N²)** row! At \`N = 1,000\`, quadratic code feels instant (~10 milliseconds), lulling you into a false sense of security. At \`N = 1,000,000\`, it explodes by a factor of **one million** (not one thousand!).

### Worked Example: Fixing a Hidden O(N²) Bottleneck

Here is the exact anti-pattern that bites beginners in Python:

\`\`\`python
# BAD: O(N * M) — scanning fraud_ids (a list) inside a loop over orders!
def slow_flag(orders: list[dict], fraud_ids: list[str]) -> list[str]:
    flagged = []
    for order in orders:                     # N iterations
        if order["customer_id"] in fraud_ids: # O(M) linear scan EVERY time!
            flagged.append(order["order_id"])
    return flagged

# GOOD: O(N + M) — build a hash set ONCE, then O(1) lookups!
def fast_flag(orders: list[dict], fraud_ids: list[str]) -> list[str]:
    fraud_set = set(fraud_ids)               # O(M) one-time cost
    return [
        order["order_id"]
        for order in orders                  # N iterations
        if order["customer_id"] in fraud_set # O(1) hash lookup!
    ]
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l3-q3',
              prompt:
                'An O(N²) pipeline step takes 0.5 seconds on 10,000 rows. Roughly how long will it take on 100,000 rows (10× more data)?',
              options: [
                'About 5 seconds (10× slower)',
                'About 50 seconds (100× slower)',
                'About 0.5 seconds (unchanged)',
                'About 1 second (2× slower)',
              ],
              answer: 1,
              explanation:
                'With O(N²) scaling, multiplying input size N by 10 multiplies work by 10² = 100×! So 0.5 seconds × 100 = ~50 seconds. On 1,000,000 rows (100× more data), it becomes 10,000× slower (~1.4 hours).',
              tags: ['big-o', 'scaling-math'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Time vs. Space Trade-Offs (Critical on an 8 GB Laptop)

Every hash table trades **memory (space)** for **speed (time)**:
- Streaming a running total (\`total += amount\`) takes **O(N) time** and **O(1) space**—it can process a 500 GB file using a few kilobytes of RAM!
- Grouping revenue by 50 countries takes **O(N) time** and **O(K) space**, where \`K = 50\` distinct keys (still tiny!).
- Deduplicating **100 million distinct UUIDs** in a Python \`set\` takes **O(N) time** and **O(N) space**—roughly **8–10 GB of RAM**, which crashes an 8 GB laptop! When \`K\` doesn't fit in RAM, data systems switch to **external merge sort** (sort RAM-sized chunks, spill to disk, merge sequentially) or probabilistic structures like Bloom filters / HyperLogLog.

---

## Real-World Industry Application: How Databases Use These Exact Ideas

When you write a SQL \`JOIN\` in Phase 3, PostgreSQL's query planner automatically picks between the algorithms you just learned:
- **Nested Loop Join** — O(N × M), fast only when one table is tiny or the inner side has an O(log M) B-tree index!
- **Hash Join** — O(N + M), builds an in-memory hash table on the smaller table and probes it once per row of the larger table.
- **Sort-Merge Join** — O(N log N + M log M), sorts both sides (spilling cleanly to disk if needed) and scans sequentially.

Because you understand Big-O and hash tables today, SQL execution plans will make immediate intuitive sense when you reach Phase 3!

### Worked Problem Decomposition: Detecting Late & Duplicate Shipments

Let's walk through how a senior data engineer decomposes a brand-new requirement **before writing a single line of code**.

**Request from Operations:** *"Given 1,000,000 shipment rows (\`shipment_id\`, \`warehouse\`, \`hours_late\`), find the single worst average delay per warehouse while ignoring duplicate \`shipment_id\` rows."*

1. **Input Contract:** Stream of dicts/rows. Could \`hours_late\` be \`0\` or missing? Could the input be empty? Could a \`shipment_id\` repeat twice?
2. **Invariant:** Maintain \`seen = set()\` (O(1) dedup) and \`stats[warehouse] = [total_hours, count]\` (O(1) running accumulation per warehouse—no need to store a giant list of all 1,000,000 floats!).
3. **Complexity Check:**
   - **Time:** One single scan → **O(N)**.
   - **Space:** \`seen\` stores unique IDs (O(N)); \`stats\` stores only ~20 warehouses (**O(W)**, negligible!).
4. **Edge Cases:** Empty stream returns \`None\`; duplicate IDs skipped immediately without touching \`stats\`.

\`\`\`python
def worst_warehouse_delay(shipments: list[dict]) -> tuple[str, float] | None:
    seen: set[str] = set()
    # Map warehouse -> [sum_of_hours, valid_count]
    totals: dict[str, list[float]] = {}

    for row in shipments:
        sid = row["shipment_id"]
        if sid in seen:
            continue
        seen.add(sid)

        wh = row["warehouse"]
        hours = float(row["hours_late"])
        if wh not in totals:
            totals[wh] = [0.0, 0]
        totals[wh][0] += hours
        totals[wh][1] += 1

    if not totals:
        return None

    worst_wh, (sum_h, cnt) = max(
        totals.items(),
        key=lambda item: item[1][0] / item[1][1],
    )
    return worst_wh, round(sum_h / cnt, 2)
\`\`\`

Notice how storing \`[sum, count]\` instead of keeping every raw number in memory avoids unnecessary allocations and solves the problem in one crisp **O(N)** pass without ever sorting all 1,000,000 rows!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Watch Out for Hidden O(N²) Operations in Python',
          md: `Quadratic bugs rarely look like two obvious nested \`for\` loops. The sneakiest culprits are:
- \`if x in seen_list:\` inside a loop (use a \`set\`)
- \`list.pop(0)\` inside a loop (shifting every remaining item left is O(N); use \`collections.deque\`)
- Repeated string concatenation \`s = s + chunk\` in huge loops (collect chunks in a list and call \`"".join(chunks)\` once).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m1-l3-q4',
              prompt:
                'A hash table (`dict`/`set`) is ideal for SQL range queries like `WHERE order_date BETWEEN \'2026-01-01\' AND \'2026-01-31\'` because hash functions preserve chronological order.',
              answer: false,
              explanation:
                'False! Hash functions intentionally scramble keys uniformly across buckets to minimize collisions, destroying sort order. Range queries require an ordered structure like a B-Tree index (O(log N) to find the start of the range, then sequential scan).',
              tags: ['hash-tables', 'b-trees'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p1-m1-l3-ex1',
            title: 'Eliminate an O(N²) Fraud-Detection Bottleneck',
            difficulty: 'beginner',
            tags: ['big-o', 'hash-tables', 'python-logic'],
            xp: 75,
            prompt: `Northstar Commerce's fraud-screening job is timing out in production because it scans a list inside a loop.

Implement two O(N) functions:

1. \`flag_fraudulent_orders(orders, fraud_customer_ids)\`:
   - \`orders\` is a list of dicts, each containing \`"order_id"\`, \`"customer_id"\`, and \`"status"\`.
   - \`fraud_customer_ids\` is a list of suspicious \`customer_id\` strings.
   - Return a list of \`order_id\` strings for every order whose \`customer_id\` appears in \`fraud_customer_ids\`, preserving the original order from \`orders\`.
   - **Performance requirement:** Must run in **O(N + M)** time using a \`set\`. The grading suite tests 40,000 orders against 10,000 fraud IDs and asserts it finishes well under 0.5 seconds!

2. \`count_orders_by_status(orders)\`:
   - In a **single O(N) pass**, return a dictionary mapping each \`status\` string to its integer count (for example, \`{"delivered": 3, "cancelled": 1}\`). Return \`{}\` for an empty list.`,
            starter: `def flag_fraudulent_orders(orders: list[dict], fraud_customer_ids: list[str]) -> list[str]:
    # TODO: convert fraud_customer_ids to a set for O(1) lookup, then filter orders
    return []


def count_orders_by_status(orders: list[dict]) -> dict[str, int]:
    # TODO: count statuses in a single O(N) pass using a dictionary
    return {}
`,
            hints: [
              'Start `flag_fraudulent_orders` with `fraud_set = set(fraud_customer_ids)` so membership checks run in O(1) time instead of O(M).',
              'Iterate through `orders` once: if `order["customer_id"] in fraud_set`, append `order["order_id"]` to your result list.',
              'In `count_orders_by_status`, initialize `counts: dict[str, int] = {}` and loop through `orders`.',
              'For each order, update `status = order["status"]` with `counts[status] = counts.get(status, 0) + 1`.',
            ],
            solution: `def flag_fraudulent_orders(orders: list[dict], fraud_customer_ids: list[str]) -> list[str]:
    fraud_set = set(fraud_customer_ids)
    return [
        order["order_id"]
        for order in orders
        if order["customer_id"] in fraud_set
    ]


def count_orders_by_status(orders: list[dict]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for order in orders:
        status = order["status"]
        counts[status] = counts.get(status, 0) + 1
    return counts
`,
            solutionExplanation: `Converting \`fraud_customer_ids\` to a \`set\` costs O(M) once up front, turning every membership check inside the list comprehension into an O(1) hash lookup—giving **O(N + M)** total time instead of **O(N × M)**. Similarly, \`count_orders_by_status\` builds a hash map in one single pass over \`orders\` in **O(N)** time and **O(K)** space (where \`K\` is the small number of distinct order statuses).`,
            tests: [
              {
                name: 'flag_fraudulent_orders finds matching orders and preserves order',
                code: `sample_orders = [
    {"order_id": "O1", "customer_id": "C10", "status": "placed"},
    {"order_id": "O2", "customer_id": "C99", "status": "shipped"},
    {"order_id": "O3", "customer_id": "C42", "status": "delivered"},
    {"order_id": "O4", "customer_id": "C99", "status": "placed"},
]
res = flag_fraudulent_orders(sample_orders, ["C99", "C77", "C10"])
assert res == ["O1", "O2", "O4"], f"Expected ['O1', 'O2', 'O4'], got {res}"
assert flag_fraudulent_orders([], ["C99"]) == [], "Empty orders should return []"
assert flag_fraudulent_orders(sample_orders, []) == [], "Empty fraud list should return []"`,
              },
              {
                name: 'flag_fraudulent_orders scales in O(N + M) time on 40,000 orders',
                code: `import time
big_orders = [
    {"order_id": f"O{i}", "customer_id": f"C{i % 25000}", "status": "placed"}
    for i in range(40_000)
]
big_fraud = [f"C{i}" for i in range(15_000, 25_000)]
t0 = time.perf_counter()
flagged = flag_fraudulent_orders(big_orders, big_fraud)
elapsed = time.perf_counter() - t0
assert len(flagged) == 10_000, f"Expected 10000 flagged orders, got {len(flagged)}"
assert elapsed < 0.5, f"Too slow ({elapsed:.2f}s)! Make sure you convert fraud_customer_ids into a set first."`,
              },
              {
                name: 'count_orders_by_status counts statuses in one pass and handles empty input',
                code: `sample = [
    {"order_id": "O1", "customer_id": "C1", "status": "delivered"},
    {"order_id": "O2", "customer_id": "C2", "status": "cancelled"},
    {"order_id": "O3", "customer_id": "C3", "status": "delivered"},
    {"order_id": "O4", "customer_id": "C4", "status": "shipped"},
    {"order_id": "O5", "customer_id": "C5", "status": "delivered"},
]
counts = count_orders_by_status(sample)
assert counts == {"delivered": 3, "cancelled": 1, "shipped": 1}, f"Unexpected counts: {counts}"
assert count_orders_by_status([]) == {}, "Empty input must return {}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Writing `if key in my_list:` inside a loop over large datasets—creating a silent O(N²) bottleneck that passes small unit tests and times out in production.',
        'Forgetting to handle empty datasets, duplicate keys, or missing/null values before deploying transformation logic.',
        'Assuming O(N) memory is always safe—deduplicating tens of millions of unique high-cardinality strings in a Python `set` can easily exhaust an 8 GB machine.',
        'Sorting an entire dataset in O(N log N) just to find a minimum, maximum, or top-1 value that could be found in a single O(N) pass.',
      ],
      troubleshooting: [
        {
          problem: 'My script runs fast on 1,000 test rows but seems to hang forever on 500,000 rows.',
          fix: 'Look for O(N²) patterns: membership tests against a `list`, repeated `list.pop(0)`, or nested loops over two datasets. Replace list lookups with `set` or `dict` hash tables.',
        },
        {
          problem: 'My dictionary-based aggregation runs out of memory on a large file.',
          fix: 'Check the cardinality (number of unique keys). If there are millions of unique keys, pre-sort or partition the data by key prefix, or use an out-of-core SQL engine like DuckDB.',
        },
      ],
      references: [
        {
          title: 'Python Wiki — TimeComplexity of Built-in Operations',
          url: 'https://wiki.python.org/moin/TimeComplexity',
          publisher: 'Python Software Foundation',
        },
        {
          title: 'Python Documentation — Data Structures',
          url: 'https://docs.python.org/3/tutorial/datastructures.html',
          publisher: 'Python Software Foundation',
        },
        {
          title: 'PostgreSQL Documentation — Index Types (B-Tree vs Hash)',
          url: 'https://www.postgresql.org/docs/current/indexes-types.html',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 4                                                            */
    /* ================================================================== */
    {
      id: 'p1-m1-l4-encodings-formats-compression',
      title: 'Data Representation: Encodings, Timezones, Formats & Compression',
      summary:
        'Eliminate UTF-8 mojibake, timezone drift, and floating-point pennies bugs while choosing between CSV, NDJSON, Avro, Parquet, Arrow, compression codecs, and SHA-256 checksums.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Diagnose and prevent UTF-8 vs. Latin-1/Windows-1252 encoding corruption (mojibake) and UTF-8 BOM header traps.',
        'Standardize timestamps to timezone-aware UTC ISO-8601 (RFC 3339) strings so Daylight Saving Time and mixed regional clocks never scramble event order.',
        'Explain why IEEE-754 binary floats silently lose pennies on financial data and use Decimal or integer minor units instead.',
        'Compare CSV, JSON/NDJSON, Apache Avro, Apache Parquet, and Apache Arrow across ingestion, streaming, analytical scans, and in-memory interchange.',
        'Select between gzip, Snappy, LZ4, and Zstandard (zstd) based on compression ratio, CPU speed, and distributed splittability, and verify payload integrity with SHA-256 checksums.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Data Representation Bugs Are the Most Expensive Bugs in Data Engineering

A pipeline that crashes with an unhandled exception gets fixed in 20 minutes. A pipeline that **succeeds with exit code 0** while silently mangling customer names into \`CafÃ©\`, shifting midnight revenue into the wrong fiscal day during Daylight Saving Time, or dropping \`$0.01\` on every thousandth invoice can poison executive dashboards and tax filings for months before Finance notices.

Every file on disk and every message on a wire is ultimately a sequence of **raw bytes** (\`0x00\` through \`0xFF\`). **Data representation** is the contract that tells a reader how to interpret those bytes as human text, exact timestamps, exact money, structured rows or columns, and compressed blocks.

### When NOT to Over-Optimize File Formats
- **Small human-edited lookups (< 1 MB, e.g., 50 country codes):** Keep them as plain UTF-8 CSV or JSON so teammates can read diffs in Git without specialized viewers.
- **One-off exploratory scrapes:** Do not spend two hours registering Avro schemas for a 10-row prototype. Standardize formats once data crosses a team boundary or exceeds tens of megabytes.

---

## Pillar 1: Character Encodings — UTF-8, Mojibake & BOM Traps

Computers do not store letters; they store numbers mapped by a **character encoding**:
- **ASCII (1963):** 7 bits (128 characters: English A–Z, digits, basic punctuation). Cannot represent \`é\`, \`€\`, \`日本語\`, or emoji.
- **Latin-1 (ISO-8859-1) & Windows-1252:** Single-byte 8-bit encodings still emitted by legacy ERP systems and older Excel exports. They represent Western European accents (\`é\` = \`0xE9\`), but collide violently with UTF-8.
- **UTF-8 (The Universal Modern Standard):** Variable-width Unicode encoding (1 to 4 bytes per character). Every ASCII character is identical in UTF-8 (1 byte), while \`é\` takes 2 bytes (\`0xC3 0xA9\`), \`€\` takes 3 bytes, and emoji take 4 bytes.

### How Mojibake Happens (Worked Byte Trace)
Suppose Northstar Commerce's Paris store exports a CSV containing \`Café\` encoded in **UTF-8**: the letter \`é\` is stored on disk as the two bytes \`0xC3 0xA9\`. If a downstream script opens that file assuming **Latin-1** (1 byte per character), it decodes \`0xC3\` as \`Ã\` and \`0xA9\` as \`©\` — turning \`Café\` into **\`CafÃ©\`** (*mojibake*!).

Even worse, Microsoft Excel frequently saves "CSV UTF-8" with an invisible 3-byte **Byte Order Mark (BOM)** (\`0xEF 0xBB 0xBF\`) prepended to the very first column name. When Python's \`csv.DictReader\` opens a BOM file with plain \`encoding="utf-8"\`, the first column key becomes \`"\\ufefforder_id"\` instead of \`"order_id"\`, throwing an instant \`KeyError: 'order_id'\`!

\`\`\`python
# BAD: Fails with KeyError on Excel UTF-8-with-BOM exports
with open("eu_orders.csv", encoding="utf-8") as f: ...

# GOOD: 'utf-8-sig' strips an optional BOM automatically AND reads plain UTF-8 cleanly
with open("eu_orders.csv", encoding="utf-8-sig") as f: ...
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l4-q1',
              prompt:
                'Northstar Commerce’s finance CSV exported from Excel causes `KeyError: \'order_id\'` in Python even though `order_id` is visibly the first header column. What is the most likely root cause and clean fix?',
              options: [
                'Excel encrypted the header with SHA-256; disable TLS',
                'Excel prepended an invisible UTF-8 Byte Order Mark (`\\ufeff`) to the first header; open the file with `encoding="utf-8-sig"`',
                'Python’s `csv` module only supports ASCII column names shorter than 5 letters',
                'CSV headers must be converted to IEEE-754 floats before reading',
              ],
              answer: 1,
              explanation:
                'Excel’s "CSV UTF-8" option writes a 3-byte UTF-8 BOM (`0xEF 0xBB 0xBF`) before column 1, turning `"order_id"` into `"\\ufefforder_id"`. Opening with `encoding="utf-8-sig"` strips the BOM seamlessly while still working on normal UTF-8 files.',
              tags: ['encodings-utf8'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Pillar 2: Timezones, ISO-8601 & Daylight Saving Time Traps

Never store or transmit **naive timestamps** (strings with no timezone offset, like \`2026-11-01 01:30:00\`). Why?
1. **Ambiguous DST fall-back hours:** On the night clocks fall back in New York or Berlin, \`01:30:00\` happens **twice** — sixty minutes apart! Two events in reverse causal order can carry identical local timestamps.
2. **Non-existent DST spring-forward hours:** \`02:30:00\` literally never existed on spring-forward Sunday; strict parsers crash on it.
3. **Broken string sorting:** \`03/15/2026 09:00\` (US format) sorts alphabetically *after* \`02/28/2027\`!

### The Golden Rule of Data Engineering Timestamps
- **Store and exchange everything in UTC** using **ISO-8601 / RFC 3339** format: \`2026-11-01T05:30:00Z\` (where \`Z\` means \`+00:00\` UTC).
- **Convert to local business timezone ONLY at the final BI / presentation layer** (e.g., \`AT TIME ZONE 'America/New_York'\` in a reporting view).
- **Bonus property:** Fixed-width UTC ISO-8601 strings (\`YYYY-MM-DDTHH:MM:SSZ\`) sort in **exact chronological order** even as plain text, making S3/Parquet min-max statistics and filename prefixes work automatically.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m1-l4-q2',
              prompt:
                'Storing transaction timestamps in UTC ISO-8601 format (`2026-11-01T05:30:00Z`) eliminates Daylight Saving Time ambiguity and preserves exact chronological order under lexicographical string sorting.',
              answer: true,
              explanation:
                'True! UTC never observes Daylight Saving Time, and fixed-width `YYYY-MM-DDTHH:MM:SSZ` strings sort identically as text or timestamps.',
              tags: ['timezones-iso8601'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Pillar 3: Numeric Precision — Why IEEE-754 Floats Lose Money

Standard \`float\` (Python) and \`DOUBLE PRECISION\` / \`FLOAT8\` (SQL) use **IEEE-754 binary64 floating point**. Just as \`1/3\` cannot terminate in base 10 (\`0.3333...\`), simple decimal fractions like \`0.1\` and \`0.2\` cannot terminate in base 2!

\`\`\`python
>>> 0.1 + 0.2
0.30000000000000004
>>> (0.1 + 0.2) == 0.3
False

# Exact base-10 arithmetic for finance, prices, taxes & ledger balances:
from decimal import Decimal
>>> Decimal("0.10") + Decimal("0.20") == Decimal("0.30")
True
\`\`\`

- **Use \`float\` / \`DOUBLE\`** for scientific measurements, sensor readings, coordinates, ML features, and approximate ratios.
- **Use \`Decimal\` (Python), \`NUMERIC(12, 2)\` / \`DECIMAL\` (SQL/Parquet), or integer minor units (\`amount_cents: int\`)** for **every monetary amount, invoice, tax rate, and accounting balance**. Crucially, always construct \`Decimal\` from a **string** (\`Decimal("19.99")\`), never from a float (\`Decimal(19.99)\` inherits the binary approximation error!).`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Never Construct `Decimal(0.1)` From a Float!',
          md: `Calling \`Decimal(0.1)\` passes the already-imprecise binary float into \`Decimal\`, producing \`Decimal('0.1000000000000000055511151231257827021181583404541015625')\`. Always parse straight from the raw string (\`Decimal("0.1")\`) or integer cents!`,
        },
        {
          type: 'text',
          md: `## Pillar 4: Row vs. Columnar Serialization Formats

Choosing a file format shapes **storage cost, query latency, schema safety, and streaming memory**. Every data engineer must know five formats cold:

\`\`\`mermaid
flowchart TB
  subgraph ROW["Row-Oriented (Fast Append / Streaming / Single-Record Lookup)"]
    CSV["CSV<br/>Text, no types, no nesting"]
    NDJSON["NDJSON (JSON Lines)<br/>Text, nested, streaming-friendly"]
    AVRO["Apache Avro<br/>Compact binary + embedded schema<br/>Splittable, Kafka/CDC favorite"]
  end
  subgraph COL["Column-Oriented (Fast Analytical Scans & Heavy Compression)"]
    PARQUET["Apache Parquet (On Disk)<br/>Row groups + column chunks + min/max stats<br/>Warehouse & Lakehouse standard"]
    ARROW["Apache Arrow (In Memory)<br/>Zero-copy columnar buffers<br/>Powers DuckDB, Polars & PySpark Arrow UDFs"]
  end
  ROW -->|"Batch / Lakehouse Ingestion"| PARQUET
  PARQUET -->|"Zero-Copy Read into RAM"| ARROW
\`\`\`

| Format | Layout | Binary or Text? | Schema Built-In? | Splittable? | Best Production Use Case |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **CSV** | Row | Text | No (everything is string!) | Yes (when uncompressed) | External partner exports, small human-readable lookups |
| **JSON** (single array) | Row | Text | No | **No** (must parse whole array) | Small REST API responses (< 10 MB) |
| **NDJSON / JSONL** | Row (1 JSON/line) | Text | No | **Yes** (line-delimited!) | Streaming logs, webhook dumps, Bronze landing zones |
| **Apache Avro** | Row | Binary | **Yes** (JSON schema + evolution) | **Yes** (sync markers) | Kafka messages, Schema Registry, write-heavy CDC streams |
| **Apache Parquet** | **Columnar** | Binary | **Yes** (rich types in footer) | **Yes** (row groups) | Analytical lakes, S3/GCS, DuckDB, Spark, Athena, Iceberg/Delta |
| **Apache Arrow** | **Columnar** | Binary (RAM) | **Yes** | N/A (in-memory IPC/Flight) | Zero-copy data exchange between DuckDB, Polars, Pandas, and Spark |

**Why NDJSON crushes a giant JSON array:** A 4 GB JSON file wrapped in \`[ {...}, {...} ]\` cannot be split across workers or streamed easily without a stateful streaming parser. Replacing the outer array with **one compact JSON object per newline** (NDJSON / JSON Lines) lets \`grep\`, \`wc -l\`, Python \`for line in f:\`, and distributed Spark workers process each line independently in O(1) memory!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l4-q4',
              prompt:
                'Which combination of formats best matches (1) a high-throughput Kafka event topic requiring compact row serialization with schema evolution, and (2) an analytical S3 lakehouse table queried by DuckDB and Athena?',
              options: [
                '(1) Single-array JSON; (2) Uncompressed CSV',
                '(1) Apache Avro; (2) Apache Parquet with zstd compression',
                '(1) Apache Parquet; (2) Windows-1252 CSV',
                '(1) Excel `.xlsx`; (2) Standalone `.csv.gz`',
              ],
              answer: 1,
              explanation:
                'Apache Avro excels at row-oriented streaming with compact binary encoding and Schema Registry evolution; Apache Parquet with `zstd` excels at columnar analytical scans with predicate/projection pushdown.',
              tags: ['data-formats', 'compression-codecs'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Pillar 5: Compression Codecs & Checksum Integrity

Compression trades cheap CPU cycles to save expensive disk I/O, object storage dollars, and network bandwidth. For data pipelines, three properties matter: **compression ratio**, **decompression speed**, and **splittability** (whether 16 Spark/Athena workers can read 16 slices of one compressed file in parallel).

| Codec | Typical Ratio (Text/Parquet) | Speed (Compress / Decompress) | Standalone File Splittable? | Production Sweet Spot |
| :--- | :--- | :--- | :--- | :--- |
| **\`gzip\`** | High (~4×–6× on JSON/CSV) | Slow compress / Medium decompress | **No!** (1 worker reads entire \`.csv.gz\`!) | Cold archives, HTTP transfer, small partner drops (< 100 MB) |
| **\`snappy\`** | Moderate (~2×–3×) | Very fast | No standalone — **Yes inside Parquet/Avro blocks!** | Legacy Spark/Parquet default for low-CPU hot analytics |
| **\`lz4\`** | Moderate (~2×–2.5×) | Fastest (multi-GB/s) | No standalone — **Yes inside container blocks** | Ultra-low-latency streaming, Kafka wire transport, hot caches |
| **\`zstd\` (Zstandard)** | **High** (beats gzip at similar/faster speed!) | **Fast** (tunable levels 1–22; level 3 is default) | No standalone — **Yes inside Parquet/Avro blocks!** | **Modern 2026 default** for Parquet, Iceberg, Kafka & backups |

> **Why Parquet + \`zstd\` IS splittable while \`.csv.gz\` is NOT:** A single 2 GB \`orders.csv.gz\` file is one continuous gzip stream — Spark or Athena cannot jump to byte 1,000,000,000 without decompressing from byte 0, stranding 15 of 16 workers idle! By contrast, **Parquet compresses each column page inside independent Row Groups (128 MB each)** and stores byte offsets in the file footer, so 16 workers jump straight to different row groups in parallel even with \`zstd\` or \`gzip\` inside Parquet!

### Payload Integrity: Cryptographic Checksums (\`SHA-256\`)
How does Northstar Commerce prove a 500 MB daily export downloaded from a partner SFTP server was not silently truncated mid-transfer? The producer publishes a **SHA-256 manifest** (\`orders_2026-11-18.csv.sha256\`). Even flipping **a single bit** in a 10 GB file completely changes its 64-character hex SHA-256 digest!

\`\`\`bash
# macOS: compute SHA-256 checksum
shasum -a 256 orders_2026-11-18.parquet

# Linux (Ubuntu/Debian): compute and verify checksum manifest
sha256sum orders_2026-11-18.parquet > manifest.sha256
sha256sum -c manifest.sha256
\`\`\`

### Real-World Industry Application: Northstar's Multi-Stage Format Pipeline
At Northstar Commerce, a single checkout event changes representation deliberately as it travels across the lifecycle:
1. **API / Kafka wire:** **JSON or Avro** compressed with \`lz4\`/\`zstd\` (row-oriented for fast single-event writes + UTC RFC 3339 timestamps + \`amount_cents\` integers).
2. **Bronze landing zone (S3):** **NDJSON** (with \`utf-8\` + SHA-256 manifest) or **Parquet (\`zstd\`)** for immutable audit replay.
3. **Silver/Gold Lakehouse (Iceberg):** **Apache Parquet** with **\`zstd\`** compression and strict \`DECIMAL(12, 2)\` monetary columns.
4. **In-memory analytics (DuckDB / Polars / PySpark):** **Apache Arrow** zero-copy buffers feeding SIMD CPU registers directly.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: '2026 Best Practice: Default to Parquet + Zstandard (`zstd`)',
          md: `For years, Spark and Parquet defaulted to **Snappy** because older \`gzip\` was too slow. Today, **Zstandard (\`zstd\`)** is supported natively by DuckDB, Polars, PyArrow, Apache Spark 4.x, Snowflake, BigQuery, and Apache Iceberg — delivering **20%–40% smaller files than Snappy** at near-Snappy decompression speeds, directly lowering both S3 storage and network scan costs.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m1-l4-q3',
              prompt:
                'A partner uploads a single 4 GB `events.csv.gz` file to S3 every night. Why does a 16-core Spark cluster take almost the exact same time to read `events.csv.gz` as a single core?',
              options: [
                'Spark cannot read CSV files on S3',
                'A standalone `.gz` stream is non-splittable, so a single worker task must sequentially decompress the entire 4 GB stream from byte 0 while the other 15 cores sit idle',
                'Gzip automatically deletes columns 2 through 10',
                'SHA-256 checksums lock all 16 cores',
              ],
              answer: 1,
              explanation:
                'Standalone gzip has no internal seek index, so distributed engines cannot split one `.csv.gz` file across multiple tasks. Split large exports into multiple files (~128 MB each) or write block-splittable Parquet/Avro with `zstd` instead.',
              tags: ['compression-codecs', 'data-formats'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p1-m1-l4-ex1',
            title: 'Normalize Encodings, UTC Timestamps, Exact Decimals & SHA-256 Compression Manifest',
            difficulty: 'intermediate',
            tags: ['encodings-utf8', 'timezones-iso8601', 'numeric-decimal', 'compression-codecs', 'checksums-sha256'],
            xp: 100,
            files: {
              'data/eu_orders_bom.csv':
                '\ufefforder_id,city,event_ts,amount_usd\n' +
                'ORD-1,Caf\u00e9 Paris,2026-11-01T02:30:00+01:00,19.99\n' +
                'ORD-2,M\u00fcnchen,2026-11-01T00:15:00-04:00,0.10\n' +
                'ORD-3,Z\u00fcrich,2026-11-01T03:00:00Z,0.20\n',
            },
            prompt: `Northstar Commerce received an Excel-exported UTF-8-with-BOM CSV (\`data/eu_orders_bom.csv\`) containing accented European city names, mixed timezone offsets, and decimal prices.

Implement \`package_verified_ndjson(csv_path: str) -> dict\` using Python's standard library (\`csv\`, \`json\`, \`datetime\`, \`decimal.Decimal\`, \`zlib\`, \`hashlib\`):

1. Open \`csv_path\` with \`encoding="utf-8-sig"\` so the invisible UTF-8 BOM does **not** corrupt the \`order_id\` header, and read all rows with \`csv.DictReader\`.
2. For each row:
   - Parse \`event_ts\` via \`datetime.fromisoformat(...)\`, convert to UTC (\`.astimezone(timezone.utc)\`), and format strictly as \`YYYY-MM-DDTHH:MM:SSZ\` (e.g. \`"2026-11-01T01:30:00Z"\`).
   - Parse \`amount_usd\` with \`Decimal(row["amount_usd"].strip())\` (never \`float\`!) and accumulate exact \`total_amount\`.
   - Build a normalized record dict: \`{"order_id": ..., "city": ..., "event_ts_utc": ..., "amount_usd": str(amt)}\`.
3. Serialize the normalized records as **NDJSON** (one \`json.dumps(rec, ensure_ascii=False, sort_keys=True)\` per line joined by \`"\\n"\`), encoded as UTF-8 bytes (\`raw_bytes\`).
4. Compress \`raw_bytes\` using \`zlib.compress(raw_bytes, level=6)\` to produce \`compressed_bytes\`.
5. Compute the 64-character hex **SHA-256** digest of \`raw_bytes\` using \`hashlib.sha256(raw_bytes).hexdigest()\`.

Return:
\`\`\`python
{
    "record_count": int,
    "total_amount_usd": str,       # exact 2-decimal string, e.g. "20.29"
    "utc_timestamps": list[str],   # in input order
    "raw_bytes": int,
    "compressed_bytes": int,
    "sha256": str,
}
\`\`\``,
            starter: `import csv
import hashlib
import json
import zlib
from datetime import datetime, timezone
from decimal import Decimal


def package_verified_ndjson(csv_path: str) -> dict:
    # TODO: read with utf-8-sig, normalize timestamps to UTC Z, sum exact Decimals,
    # encode NDJSON, compress with zlib, and compute SHA-256 digest
    return {}
`,
            hints: [
              'Open with `with open(csv_path, "r", encoding="utf-8-sig") as f:` and iterate `csv.DictReader(f)`.',
              'Convert each timestamp with `dt = datetime.fromisoformat(row["event_ts"].strip()).astimezone(timezone.utc)` and format via `dt.strftime("%Y-%m-%dT%H:%M:%SZ")`.',
              'Accumulate exact money with `total = Decimal("0.00")` and `amt = Decimal(row["amount_usd"].strip())`; format final string as `f"{total:.2f}"`.',
              'Join lines with `"\\n".join(json.dumps(r, ensure_ascii=False, sort_keys=True) for r in records).encode("utf-8")`, compress with `zlib.compress(raw, level=6)`, and hash with `hashlib.sha256(raw).hexdigest()`.',
            ],
            solution: `import csv
import hashlib
import json
import zlib
from datetime import datetime, timezone
from decimal import Decimal


def package_verified_ndjson(csv_path: str) -> dict:
    records: list[dict] = []
    utc_timestamps: list[str] = []
    total = Decimal("0.00")

    with open(csv_path, "r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            dt_utc = datetime.fromisoformat(row["event_ts"].strip()).astimezone(timezone.utc)
            ts_str = dt_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
            amt = Decimal(row["amount_usd"].strip())
            total += amt
            utc_timestamps.append(ts_str)
            records.append(
                {
                    "order_id": row["order_id"].strip(),
                    "city": row["city"].strip(),
                    "event_ts_utc": ts_str,
                    "amount_usd": f"{amt:.2f}",
                }
            )

    ndjson_str = "\\n".join(
        json.dumps(rec, ensure_ascii=False, sort_keys=True) for rec in records
    )
    raw_bytes = ndjson_str.encode("utf-8")
    compressed_bytes = zlib.compress(raw_bytes, level=6)
    digest = hashlib.sha256(raw_bytes).hexdigest()

    return {
        "record_count": len(records),
        "total_amount_usd": f"{total:.2f}",
        "utc_timestamps": utc_timestamps,
        "raw_bytes": len(raw_bytes),
        "compressed_bytes": len(compressed_bytes),
        "sha256": digest,
    }
`,
            solutionExplanation: `Opening with \`utf-8-sig\` strips the invisible BOM while preserving UTF-8 accents (\`Café Paris\`, \`München\`, \`Zürich\`). Converting every offset (\`+01:00\`, \`-04:00\`, \`Z\`) into canonical UTC \`Z\` strings eliminates timezone ambiguity, \`Decimal\` prevents the \`0.10 + 0.20 = 0.30000000000000004\` binary float bug, NDJSON keeps every record independently streamable, and SHA-256 lets downstream loaders prove bit-for-bit transfer integrity.`,
            tests: [
              {
                name: 'Strips UTF-8 BOM, converts mixed offsets to UTC Z, and sums exact Decimal money',
                code: `res = package_verified_ndjson("data/eu_orders_bom.csv")
assert res["record_count"] == 3, f"Expected 3 records, got {res.get('record_count')}"
assert res["total_amount_usd"] == "20.29", f"Expected exact Decimal '20.29', got {res.get('total_amount_usd')}"
assert res["utc_timestamps"] == [
    "2026-11-01T01:30:00Z",
    "2026-11-01T04:15:00Z",
    "2026-11-01T03:00:00Z",
], f"Unexpected UTC timestamps: {res.get('utc_timestamps')}"`,
              },
              {
                name: 'Produces valid compressed payload and deterministic 64-hex SHA-256 digest',
                code: `res = package_verified_ndjson("data/eu_orders_bom.csv")
assert res["raw_bytes"] > 100, f"raw_bytes too small: {res.get('raw_bytes')}"
assert 0 < res["compressed_bytes"] < res["raw_bytes"], f"Expected compression: raw={res.get('raw_bytes')} comp={res.get('compressed_bytes')}"
assert len(res["sha256"]) == 64 and all(c in "0123456789abcdef" for c in res["sha256"]), f"Invalid SHA-256: {res.get('sha256')}"
# Deterministic across repeated runs
res2 = package_verified_ndjson("data/eu_orders_bom.csv")
assert res["sha256"] == res2["sha256"], "SHA-256 must be deterministic"`,
              },
              {
                name: 'Avoids IEEE-754 float drift on 0.10 + 0.20 test input',
                code: `with open("data/float_trap.csv", "w", encoding="utf-8") as f:
    f.write("order_id,city,event_ts,amount_usd\\n")
    f.write("F1,Tokyo,2026-06-01T09:00:00+09:00,0.10\\n")
    f.write("F2,Tokyo,2026-06-01T10:00:00+09:00,0.20\\n")
r = package_verified_ndjson("data/float_trap.csv")
assert r["total_amount_usd"] == "0.30", f"Float precision bug! Got {r['total_amount_usd']}"
assert r["utc_timestamps"] == ["2026-06-01T00:00:00Z", "2026-06-01T01:00:00Z"], f"Got {r['utc_timestamps']}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Opening Excel-generated UTF-8 CSVs with `encoding="utf-8"` instead of `encoding="utf-8-sig"`, leaving an invisible `\\ufeff` BOM glued to the first column header.',
        'Storing local naive timestamps without timezone offsets, causing duplicate or invalid timestamps during Daylight Saving Time transitions.',
        'Using IEEE-754 `float` (or calling `Decimal(0.1)` on a float) for currency amounts, introducing cumulative penny discrepancies in financial reconciliations.',
        'Writing a single giant 5 GB `.csv.gz` file to S3 and expecting Spark or Athena to read it in parallel (standalone gzip streams are non-splittable!).',
      ],
      troubleshooting: [
        {
          problem: 'Accented customer names like `Café` or `München` appear as `CafÃ©` or `MÃ¼nchen` in our warehouse.',
          fix: 'The file was encoded as UTF-8 but decoded as Latin-1/Windows-1252. Explicitly pass `encoding="utf-8-sig"` (or verify source encoding with `file -I` on macOS / `file -i` on Linux) at every ingestion step.',
        },
        {
          problem: 'A downloaded partner Parquet or CSV file fails with `Unexpected EOF` partway through ingestion.',
          fix: 'Require a `.sha256` checksum manifest alongside every file drop and verify `sha256sum -c` (Linux) / `shasum -a 256 -c` (macOS) before triggering downstream transformations.',
        },
      ],
      references: [
        {
          title: 'Apache Parquet Official Documentation',
          url: 'https://parquet.apache.org/docs/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Arrow Columnar Format Specification',
          url: 'https://arrow.apache.org/docs/format/Columnar.html',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Avro Specification',
          url: 'https://avro.apache.org/docs/1.12.0/specification/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'IETF RFC 3339 — Date and Time on the Internet: Timestamps',
          url: 'https://datatracker.ietf.org/doc/html/rfc3339',
          publisher: 'Internet Engineering Task Force (IETF)',
        },
        {
          title: 'Python Documentation — decimal (Decimal fixed-point and floating-point arithmetic)',
          url: 'https://docs.python.org/3/library/decimal.html',
          publisher: 'Python Software Foundation',
        },
      ],
    },
  ],

  /* ================================================================== */
  /* MODULE 1 QUIZ (10 mixed questions)                                  */
  /* ================================================================== */
  quiz: [
    {
      kind: 'mcq',
      id: 'p1-m1-q1',
      prompt: 'Which ordering correctly ranks storage layers from **fastest (lowest latency)** to **slowest (highest latency)**?',
      options: [
        'RAM → L1 Cache → CPU Registers → NVMe SSD → Network',
        'CPU Registers → L1 Cache → RAM → NVMe SSD → Cross-Region Network',
        'L1 Cache → CPU Registers → NVMe SSD → RAM → Network',
        'NVMe SSD → RAM → L3 Cache → L1 Cache → CPU Registers',
      ],
      answer: 1,
      explanation:
        'Registers sit directly inside the CPU core (~0.3 ns), followed by L1/L2/L3 caches (~1–15 ns), RAM (~100 ns), NVMe SSD (~20–100 µs), and cross-region network (~50–150 ms).',
      tags: ['memory-hierarchy'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m1-q2',
      prompt:
        'A 1 GB compressed `.parquet` or `.csv.gz` file on disk is guaranteed to take no more than 1 GB of RAM when loaded into a Python DataFrame.',
      answer: false,
      explanation:
        'False! Compressed files decompress to many times their on-disk size, and in-memory object headers/buffers add further overhead—often 3× to 10× the compressed size.',
      tags: ['ram-footprint', 'capacity-math'],
    },
    {
      kind: 'mcq',
      id: 'p1-m1-q3',
      prompt:
        'Why do analytical queries that select 3 columns out of a 60-column table run dramatically faster on columnar Parquet files than on CSV files?',
      options: [
        'Parquet bypasses the CPU completely',
        'Columnar layouts allow reading only the 3 needed columns sequentially while skipping the other 57 columns, improving cache locality and enabling SIMD vectorization',
        'CSV files cannot be stored on NVMe SSDs',
        'Parquet always stores data in CPU registers',
      ],
      answer: 1,
      explanation:
        'Columnar formats group values of each column contiguously, letting engines skip unneeded columns entirely (projection pushdown), compress homogeneous types tightly, and feed dense numeric arrays into SIMD CPU pipelines.',
      tags: ['storage-io', 'vectorization'],
    },
    {
      kind: 'fill',
      id: 'p1-m1-q4',
      prompt:
        'When the Linux Out-Of-Memory (OOM) Killer terminates a process using `SIGKILL` (signal 9), the shell reports exit code ___ (`128 + 9`).',
      answers: [['137']],
      explanation:
        'Unix shells report signal terminations as `128 + signal_number`. Because `SIGKILL` is signal 9, an OOM-killed process exits with code `137`.',
      tags: ['oom-killer', 'os-memory'],
    },
    {
      kind: 'mcq',
      id: 'p1-m1-q5',
      prompt:
        'What is **swap thrashing**?',
      options: [
        'Sorting a dataset using swap operations in Python',
        'When a system exceeds physical RAM and constantly shuttles memory pages back and forth to much slower disk swap space, causing performance to collapse',
        'Deleting temporary files from `/tmp`',
        'Switching between two Git branches rapidly',
      ],
      answer: 1,
      explanation:
        'Because disk I/O is hundreds to thousands of times slower than RAM, constantly evicting and reloading pages from disk swap brings progress nearly to a standstill.',
      tags: ['os-memory'],
    },
    {
      kind: 'mcq',
      id: 'p1-m1-q6',
      prompt:
        'Northstar’s ingestion script makes 200 concurrent HTTP API calls that spend 98% of their time waiting on remote servers. Which concurrency model uses the least RAM while keeping throughput high?',
      options: [
        'Spawning 200 separate OS Python processes',
        'Using threads or async I/O inside a single process, since waiting on network I/O does not require separate address spaces or multi-core Python bytecode execution',
        'Running one request at a time in a synchronous loop',
        'Writing each request to swap space first',
      ],
      answer: 1,
      explanation:
        'For I/O-bound workloads, threads or async I/O inside a single process avoid multiplying interpreter memory by 200× while overlapping all network waits concurrently.',
      tags: ['processes-vs-threads', 'concurrency-parallelism'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m1-q7',
      prompt:
        'Each OS process has its own isolated virtual address space, whereas threads inside the same process share heap memory and open file descriptors.',
      answer: true,
      explanation:
        'True! Process isolation prevents one program from corrupting another’s memory; threads trade isolation for lightweight startup and direct shared-memory access.',
      tags: ['processes-vs-threads'],
    },
    {
      kind: 'mcq',
      id: 'p1-m1-q8',
      prompt:
        'Which time complexity best describes looking up a key in a Python `dict` or `set` on average?',
      options: ['O(1)', 'O(log N)', 'O(N)', 'O(N²)'],
      answer: 0,
      explanation:
        'Hash tables compute a hash bucket index directly from the key, yielding O(1) average lookup regardless of whether the table holds 100 or 10 million entries.',
      tags: ['hash-tables', 'big-o'],
    },
    {
      kind: 'fill',
      id: 'p1-m1-q9',
      prompt:
        'To support fast ordered range queries such as `WHERE created_at BETWEEN ...`, databases typically use a disk-friendly balanced tree called a ___-Tree index.',
      answers: [['B', 'B+', 'B-Tree']],
      explanation:
        'B-Trees (and B+Trees) maintain sorted keys across wide disk pages, enabling O(log N) lookups and fast sequential range scans.',
      tags: ['b-trees', 'data-structures'],
    },
    {
      kind: 'mcq',
      id: 'p1-m1-q10',
      prompt:
        'A script checks `if order_id in processed_list:` inside a loop over 200,000 incoming orders, where `processed_list` grows up to 200,000 items. What is the overall time complexity of this loop?',
      options: ['O(1)', 'O(N)', 'O(N log N)', 'O(N²)'],
      answer: 3,
      explanation:
        'Each `in processed_list` performs an O(N) linear scan inside an O(N) loop, resulting in O(N²) total comparisons (~20 billion operations!). Replacing `processed_list` with a `set` reduces the entire loop to O(N).',
      tags: ['big-o', 'hash-tables'],
    },
  ],

  /* ================================================================== */
  /* MODULE 1 ASSIGNMENT                                                 */
  /* ================================================================== */
  assignment: {
    title: 'Assignment: Streaming Order Auditor (O(N) Time, Bounded State)',
    md: `### Scenario
Northstar Commerce receives an overnight CSV export (\`data/orders_stream.csv\`) from an upstream e-commerce storefront. Because the upstream webhook occasionally retries, some \`order_id\` values appear **twice**, and some orders have status \`cancelled\`.

Your laptop only has 8 GB of RAM, so you must write a clean, single-pass **streaming** auditor that:
1. Opens the CSV file and iterates line-by-line (never loading all rows into a nested scan).
2. Tracks seen \`order_id\` values in a \`set\` (O(1) duplicate detection).
3. Ignores duplicate rows (recording each duplicate \`order_id\` once in a sorted list) and ignores \`cancelled\` orders from revenue totals.
4. Accumulates total revenue per \`region\` (rounded to 2 decimals) and counts total valid non-duplicate, non-cancelled orders.`,
    exercise: {
      kind: 'python',
      id: 'p1-m1-assign-ex',
      title: 'Streaming Order CSV Auditor',
      difficulty: 'beginner',
      tags: ['big-o', 'hash-tables', 'streaming', 'python-logic'],
      xp: 100,
      files: {
        'data/orders_stream.csv': [
          'order_id,region,status,amount',
          'ORD-1001,US-WEST,delivered,120.50',
          'ORD-1002,EU-CENTRAL,placed,85.00',
          'ORD-1001,US-WEST,delivered,120.50',
          'ORD-1003,US-WEST,cancelled,250.00',
          'ORD-1004,APAC,shipped,49.99',
          'ORD-1005,EU-CENTRAL,delivered,215.25',
          'ORD-1004,APAC,shipped,49.99',
          'ORD-1006,US-WEST,delivered,79.50',
        ].join('\n') + '\n',
      },
      prompt: `Implement \`audit_order_stream(filepath: str) -> dict\` that reads a CSV file with columns \`order_id,region,status,amount\` in a **single O(N) streaming pass** and returns a dictionary with three keys:

- \`"revenue_by_region"\`: \`dict[str, float]\` mapping each region to its total revenue (rounded to 2 decimal places) from **unique, non-cancelled** orders.
- \`"duplicate_order_ids"\`: sorted \`list[str]\` of unique \`order_id\`s that appeared more than once in the file.
- \`"valid_order_count"\`: \`int\` count of unique, non-cancelled orders included in revenue.

**Rules:**
- If an \`order_id\` has already been seen earlier in the stream, treat subsequent rows with that same \`order_id\` as duplicates (do **not** add their amount to revenue or increment \`valid_order_count\`).
- If an order's \`status\` is \`"cancelled"\` (case-insensitive), mark its \`order_id\` as seen (so a duplicate cancelled row is still detected), but do **not** add its amount to revenue or increment \`valid_order_count\`.`,
      starter: `import csv


def audit_order_stream(filepath: str) -> dict:
    # TODO: stream through filepath with csv.DictReader in a single O(N) pass
    return {
        "revenue_by_region": {},
        "duplicate_order_ids": [],
        "valid_order_count": 0,
    }
`,
      hints: [
        'Use `with open(filepath, "r", encoding="utf-8") as f:` and `csv.DictReader(f)` so the file is streamed lazily and its file descriptor closes automatically.',
        'Maintain `seen_ids = set()` and `duplicates = set()`. On each row, if `oid in seen_ids`, add `oid` to `duplicates` and `continue`. Otherwise `seen_ids.add(oid)`.',
        'Next, check `if row["status"].strip().lower() == "cancelled": continue`.',
        'For valid orders, increment `valid_count += 1` and accumulate `revenue[region] = revenue.get(region, 0.0) + float(row["amount"])`. Round each region total to 2 decimals at the end and return `sorted(duplicates)`.',
      ],
      solution: `import csv


def audit_order_stream(filepath: str) -> dict:
    seen_ids: set[str] = set()
    duplicates: set[str] = set()
    revenue_by_region: dict[str, float] = {}
    valid_order_count = 0

    with open(filepath, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            order_id = row["order_id"].strip()
            if order_id in seen_ids:
                duplicates.add(order_id)
                continue
            seen_ids.add(order_id)

            status = row["status"].strip().lower()
            if status == "cancelled":
                continue

            region = row["region"].strip()
            amount = float(row["amount"])
            revenue_by_region[region] = revenue_by_region.get(region, 0.0) + amount
            valid_order_count += 1

    rounded_revenue = {region: round(total, 2) for region, total in revenue_by_region.items()}
    return {
        "revenue_by_region": rounded_revenue,
        "duplicate_order_ids": sorted(duplicates),
        "valid_order_count": valid_order_count,
    }
`,
      solutionExplanation: `This solution combines every concept from Module 1:
- **OS hygiene:** \`with open(...)\` guarantees the file descriptor is closed promptly.
- **Streaming I/O:** Iterating over \`csv.DictReader(f)\` reads line-by-line sequentially instead of buffering the entire file as an in-memory list of rows.
- **O(1) hash lookups:** \`seen_ids\` and \`duplicates\` are \`set\`s, and \`revenue_by_region\` is a \`dict\`, keeping total runtime strictly **O(N)**.`,
      tests: [
        {
          name: 'Computes accurate revenue_by_region excluding duplicates and cancellations',
          code: `res = audit_order_stream("data/orders_stream.csv")
assert res["revenue_by_region"] == {
    "US-WEST": 200.0,
    "EU-CENTRAL": 300.25,
    "APAC": 49.99,
}, f"Unexpected revenue_by_region: {res['revenue_by_region']}"`,
        },
        {
          name: 'Detects all duplicate order_ids in sorted order',
          code: `res = audit_order_stream("data/orders_stream.csv")
assert res["duplicate_order_ids"] == ["ORD-1001", "ORD-1004"], f"Unexpected duplicates: {res['duplicate_order_ids']}"`,
        },
        {
          name: 'Counts valid non-duplicate, non-cancelled orders accurately',
          code: `res = audit_order_stream("data/orders_stream.csv")
assert res["valid_order_count"] == 5, f"Expected 5 valid orders, got {res['valid_order_count']}"`,
        },
        {
          name: 'Handles a custom edge-case file with triple duplicates and header-only empty CSV',
          code: `with open("data/edge.csv", "w", encoding="utf-8") as f:
    f.write("order_id,region,status,amount\\n")
    f.write("X1,US,cancelled,99.00\\n")
    f.write("X1,US,cancelled,99.00\\n")
    f.write("X2,US,placed,10.00\\n")
    f.write("X2,US,placed,10.00\\n")
    f.write("X2,US,placed,10.00\\n")
r = audit_order_stream("data/edge.csv")
assert r["revenue_by_region"] == {"US": 10.0}, f"Got {r}"
assert r["duplicate_order_ids"] == ["X1", "X2"], f"Got {r}"
assert r["valid_order_count"] == 1, f"Got {r}"

with open("data/empty.csv", "w", encoding="utf-8") as f:
    f.write("order_id,region,status,amount\\n")
r_empty = audit_order_stream("data/empty.csv")
assert r_empty == {"revenue_by_region": {}, "duplicate_order_ids": [], "valid_order_count": 0}, f"Got {r_empty}"`,
        },
      ],
    },
  },
};
