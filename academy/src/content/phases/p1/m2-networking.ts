import type { Module } from '../../types';

export const module2Networking: Module = {
  id: 'p1-m2-networking',
  title: 'Networking for Data Engineers',
  summary:
    'Trace every hop from a pipeline script to a remote database or REST API—covering IP/ports, TCP vs. UDP, DNS, TLS, HTTP status codes, curl, and SSH diagnostics.',
  objectives: [
    'Map common pipeline connectivity failures to the right TCP/IP layer (link, IP, transport, application).',
    'Differentiate loopback (127.0.0.1) from wildcard binding (0.0.0.0), memorize key data ports, and resolve port collisions on macOS and Linux.',
    'Explain TCP handshakes vs. UDP datagrams, DNS resolution, and TLS encryption.',
    'Design resilient REST API ingestion logic using HTTP status codes, idempotency, cursor pagination, curl diagnostics, and Ed25519 SSH keys.',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1                                                            */
    /* ================================================================== */
    {
      id: 'p1-m2-l1-osi-tcp-ip-ports',
      title: 'Networks, IP Addresses, Ports & TCP vs. UDP',
      summary:
        'Master IP addressing, loopback vs. wildcard binding, standard data-engineering ports, and TCP vs. UDP so you can resolve connection bugs fast.',
      minutes: 40,
      tier: 'browser',
      objectives: [
        'Use the 4-layer TCP/IP model (and its OSI equivalents) to isolate networking issues systematically.',
        'Distinguish private RFC 1918 IPs, public IPs, loopback (127.0.0.1), and wildcard bind (0.0.0.0).',
        'Identify default ports for PostgreSQL, Kafka, Redis, SSH, and HTTP/HTTPS, and inspect listening ports on macOS and Linux.',
        'Contrast TCP reliability and its 3-way handshake with UDP’s low-overhead datagrams.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Networking Is a Daily Skill for Data Engineers

Modern data stacks are **distributed by default**. Even on a single laptop, your Python script talks over a network socket to PostgreSQL, DuckDB fetches Parquet files over HTTP(S) from S3 or a local RustFS, and Docker containers talk to each other over virtual bridges.

Every beginner hits these exact error messages within their first month:
- \`psycopg.OperationalError: connection refused (127.0.0.1:5432)\`
- \`Error starting container: Bind for 0.0.0.0:5432 failed: port is already allocated\`
- \`TimeoutError: timed out connecting to 10.0.4.22:9092\`

Without networking fundamentals, these look like random magic spells. With a clear mental model of **layers, IPs, ports, and TCP**, you diagnose them in 30 seconds.

### When NOT to Go Deep Into Network Engineering

You do not need to memorize BGP routing protocols or Ethernet electrical signaling. Focus on layers 3 through 7 (IP, TCP/UDP, DNS, TLS, HTTP)—the exact layers where databases, Docker networks, cloud firewalls, and ingestion APIs live.

---

## The OSI & TCP/IP Mental Model

Network traffic is wrapped in nested envelopes called **layers**. You will hear both the classic **7-layer OSI model** and the practical **4-layer TCP/IP model**. For data engineering, four practical layers explain 99% of issues:

| TCP/IP Layer | OSI Equivalent | Core Unit / Protocol | What It Answers | Typical Data Engineering Bug |
| :--- | :--- | :--- | :--- | :--- |
| **Application** | Layers 5–7 (Session, Presentation, App) | HTTP/HTTPS, TLS, DNS, PostgreSQL wire protocol, SSH | *What data or command are we exchanging?* | HTTP \`401 Unauthorized\`, \`429 Rate Limited\`, expired TLS cert, DNS typo |
| **Transport** | Layer 4 (Transport) | **TCP**, **UDP**, Ports (\`5432\`, \`443\`) | *Which application process on the host gets this traffic, and is delivery guaranteed?* | \`Connection refused\` (nothing listening on port), port conflict |
| **Internet** | Layer 3 (Network) | **IP** (IPv4/IPv6), Routing | *Which machine on the network do packets travel to?* | Wrong private subnet/VPN, firewall silently dropping packets (timeout!) |
| **Network Access** | Layers 1–2 (Physical, Data Link) | Ethernet, Wi-Fi, MAC addresses | *How do bits cross the physical wire or virtual bridge?* | Disconnected Wi-Fi, misconfigured Docker bridge |

---

## IP Addresses, CIDR & the \`127.0.0.1\` vs. \`0.0.0.0\` Distinction

An **IPv4 address** identifies a network interface using four 8-bit numbers (\`0–255\`), such as \`192.168.1.42\`. Cloud VPCs and corporate networks group ranges of IPs using **CIDR notation** like \`10.0.0.0/16\` (where \`/16\` means the first 16 bits are fixed as the network prefix, leaving \`2¹⁶ = 65,536\` addresses for hosts; \`/24\` leaves \`256\` addresses).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m2-l1-q1',
              prompt:
                'You launch a local web dashboard inside a Linux Docker container with `-p 8080:8080`, and the server logs `Listening on 127.0.0.1:8080`, yet your laptop browser gets connection reset/refused. Why?',
              options: [
                'Port 8080 is reserved exclusively for PostgreSQL',
                '`127.0.0.1` binds only to the container’s internal loopback interface; the server needs to bind to `0.0.0.0:8080` so forwarded traffic from the host can enter',
                'Docker does not support TCP connections',
                'You must switch from IPv4 to DNS port 53',
              ],
              answer: 1,
              explanation:
                'Binding a server to `127.0.0.1` restricts it strictly to processes inside that same network namespace (the container). Binding to `0.0.0.0` listens on all interfaces, allowing Docker’s port mapping to forward host requests into the container.',
              tags: ['networking-ip', 'loopback-wildcard'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Four Special IP Categories Every Data Engineer Must Know

1. **Public IPs:** Globally routable on the open internet (e.g., an external REST API endpoint).
2. **Private IPs (RFC 1918):** Reserved exclusively for internal networks, home routers, Docker bridges, and cloud VPCs—never directly reachable from the public internet:
   - \`10.0.0.0/8\` (\`10.x.x.x\`)
   - \`172.16.0.0/12\` (\`172.16.x.x\` – \`172.31.x.x\` — Docker's favorite range!)
   - \`192.168.0.0/16\` (\`192.168.x.x\`)
3. **Loopback (\`127.0.0.1\` / \`localhost\`):** Always means *"this exact machine."* Packets sent to \`127.0.0.1\` never leave the OS kernel. If a service binds **only** to \`127.0.0.1\`, external machines (and even your host machine trying to reach inside a Docker container!) **cannot connect** to it.
4. **Wildcard Bind (\`0.0.0.0\`):** Used when *starting a server* to say *"listen on ALL network interfaces on this host"* (loopback, Wi-Fi, and Docker virtual Ethernet). Inside a Docker container, PostgreSQL or a FastAPI service **must** bind to \`0.0.0.0\` so port forwarding from your laptop works!

---

## Ports: Apartments Inside the Building

If an **IP address** is a building's street address, a **port** (\`0\` to \`65535\`) is the specific apartment number inside that building. A single server at \`10.0.1.50\` can run SSH, PostgreSQL, and Airflow simultaneously because each process claims a different **listening port**.

| Service | Default Port | Transport | Why You Will See It |
| :--- | :--- | :--- | :--- |
| **SSH** | \`22\` | TCP | Remote Linux shell access & bastion tunnels |
| **DNS** | \`53\` | UDP (TCP for large) | Resolving domain names to IPs |
| **HTTP / HTTPS** | \`80\` / \`443\` | TCP (HTTP/3: UDP) | REST APIs, S3/GCS endpoints, web UIs |
| **PostgreSQL** | \`5432\` | TCP | Relational database & local practice warehouse |
| **Redis** | \`6379\` | TCP | Fast key-value caching & task queues |
| **Airflow / Spark UI** | \`8080\` | TCP | Local orchestrator and cluster dashboards |
| **Apache Kafka** | \`9092\` | TCP | Event streaming broker listener |

When your Python client connects to \`db.northstar.internal:5432\`, the OS automatically assigns your client a temporary **ephemeral port** (e.g., \`54912\`) for the return traffic, creating a unique socket pair \`client_ip:54912 <-> server_ip:5432\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m2-l1-q2',
              prompt:
                'The default TCP listening port for PostgreSQL is ___, and the default broker port for Apache Kafka is ___.',
              answers: [['5432'], ['9092']],
              explanation:
                'Memorizing standard data ports saves hours of debugging: PostgreSQL uses `5432`, Kafka uses `9092`, Redis uses `6379`, SSH uses `22`, and HTTPS uses `443`.',
              tags: ['networking-ports'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Inspecting Port Conflicts: macOS vs. Linux

Only **one** process can bind a given \`IP:port\` pair at a time. If local PostgreSQL is already running on port \`5432\` and you try to launch a Docker Postgres container on \`5432\`, Docker fails!

- **On macOS (Apple Silicon & Intel):** Use native \`lsof\` (macOS's BSD \`netstat\` does **not** support Linux's \`-tulpn\` flags!):
  \`\`\`bash
  lsof -nP -iTCP:5432 -sTCP:LISTEN
  \`\`\`
- **On Linux (Ubuntu/Debian):** Use \`ss\` (the modern replacement for legacy \`netstat\`):
  \`\`\`bash
  ss -tulpn | grep 5432
  \`\`\``,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The Classic Docker Loopback Trap (`127.0.0.1` vs `0.0.0.0`)',
          md: `Inside a Docker container, \`127.0.0.1\` refers to **the container itself**, not your laptop! If a server inside Docker binds to \`127.0.0.1:8080\`, your laptop browser cannot reach it even with \`-p 8080:8080\`. Servers inside containers must bind to \`0.0.0.0\`.`,
        },
        {
          type: 'text',
          md: `## TCP vs. UDP: Reliability vs. Raw Speed

Once an IP packet reaches the right host, the **Transport Layer** decides *how* bytes arrive at the destination port.

### TCP (Transmission Control Protocol) — "Registered Mail with Receipts"
TCP establishes a stateful connection before sending a single byte of payload using the **3-way handshake**:

\`\`\`mermaid
sequenceDiagram
  participant C as Pipeline Client (ephemeral :54912)
  participant S as Postgres Server (:5432)
  C->>S: 1. SYN (Can we connect? seq=100)
  S->>C: 2. SYN-ACK (Yes! ack=101, seq=500)
  C->>S: 3. ACK (Handshake complete! ack=501)
  Note over C,S: Reliable, ordered byte stream established
  C->>S: SQL Query Payload
  S->>C: Result Rows + ACKs
\`\`\`

TCP guarantees:
- **No lost data:** Every segment is numbered and acknowledged (\`ACK\`); missing packets are automatically retransmitted.
- **In-order delivery:** Packets arriving out of sequence are reassembled in exact order before your app reads them.
- **Flow & congestion control:** Prevents a fast sender from overwhelming a slow receiver or congested network link.

**When Data Engineers use TCP:** Virtually every database (PostgreSQL, Snowflake, BigQuery), message broker (Kafka), file transfer (S3/HTTP 1.1 & 2), and SSH tunnel uses **TCP**, because dropping even one byte out of a financial transaction or Parquet file corrupts the data!

### UDP (User Datagram Protocol) — "Postcards in the Mail"
UDP skips the handshake, skips acknowledgments, and fires independent packets (**datagrams**) as fast as possible. Packets may arrive out of order—or vanish completely—and UDP will not retransmit them.

**When UDP wins:**
- **DNS lookups** (tiny single-packet question/answer where a 3-way TCP handshake would double latency).
- **Metrics & telemetry** (like StatsD counters—losing 1 metric out of 10,000 is preferable to blocking an application thread!).
- **Real-time video/audio** and **HTTP/3 (QUIC)** (which builds custom modern reliability + encryption on top of UDP for faster connection startup).

---

## Real-World Industry Application: \`Connection Refused\` vs. \`Timeout\`

At Northstar Commerce, this one TCP distinction cuts incident triage time in half:

- **\`Connection refused\` (instant failure in < 5 ms):** Your \`SYN\` packet **reached the host**, and the host's OS immediately replied with a TCP \`RST\` (Reset) packet saying *"Nobody is listening on that port!"*
  - *Fix:* The database/service isn't running, crashed, or is bound to the wrong port/interface (\`127.0.0.1\`).
- **\`Connection timed out\` (hangs for 30–60 seconds):** Your \`SYN\` packet vanished into a black hole—**no \`SYN-ACK\` and no \`RST\` ever came back**.
  - *Fix:* A **firewall / AWS Security Group** is silently dropping your port, the IP address doesn't exist on your network, or you forgot to turn on the company VPN!

### Worked Example: Reading a CIDR Block & Docker Bridge Architecture

When you later run \`docker compose up\` with PostgreSQL and Python on your laptop (or spin up an AWS VPC in Phase 6), Docker creates a virtual private subnet like \`172.20.0.0/16\`:

- **Your laptop (Host):** Reaches mapped ports via \`127.0.0.1:5432\` (when you pass \`ports: ["5432:5432"]\`).
- **PostgreSQL container:** Gets a private bridge IP like \`172.20.0.2\` and listens on \`0.0.0.0:5432\`.
- **Python ETL container:** Gets \`172.20.0.3\`. If Python tries to connect to \`127.0.0.1:5432\`, it connects to **itself** and immediately gets \`Connection refused\`! Instead, it must connect to \`postgres:5432\` (Docker's internal DNS resolves the service name \`postgres\` to \`172.20.0.2\`).

Understanding private subnets (\`10.0.0.0/8\`, \`172.16.0.0/12\`, \`192.168.0.0/16\`), loopback (\`127.0.0.1\`), and wildcard binds (\`0.0.0.0\`) eliminates the #1 source of Docker and cloud database connection headaches before you ever touch a container!`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Fast Diagnostic Rule: Refused = Service Down; Timeout = Firewall / Routing',
          md: `An instant **Connection Refused** means the network path works fine—fix the target process or port! A hanging **Timeout** means packets are being dropped mid-flight—check your firewall rules, VPN, security groups, or IP address.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m2-l1-q3',
              prompt:
                'Your ETL script tries to connect to a cloud PostgreSQL database at `10.20.5.14:5432` and hangs for 30 seconds before failing with `Connection timed out`. What is the most likely cause?',
              options: [
                'The database replied instantly with TCP RST because Postgres is stopped',
                'A firewall rule, security group, or missing VPN route is silently dropping TCP SYN packets before they reach the server',
                'The SQL query had a syntax error in its WHERE clause',
                'PostgreSQL switched from TCP to UDP automatically',
              ],
              answer: 1,
              explanation:
                'A hanging timeout means no TCP `SYN-ACK` (and no `RST`) came back—classic firewall/security-group packet drop or unreachable private route. A stopped Postgres daemon on a reachable host causes an instant `Connection refused`, not a 30-second timeout.',
              tags: ['tcp-udp', 'network-debugging'],
            },
            {
              kind: 'truefalse',
              id: 'p1-m2-l1-q4',
              prompt:
                'Running `netstat -tulpn` works identically on both macOS and Ubuntu Linux to show which PID owns a listening port.',
              answer: false,
              explanation:
                'False! macOS ships BSD `netstat`, which rejects Linux’s `-tulpn` flags. On macOS use `lsof -nP -iTCP:<PORT> -sTCP:LISTEN`; on modern Linux use `ss -tulpn`.',
              tags: ['networking-ports', 'macos-linux-diff'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m2-l1-ex1',
            title: 'Audit Listening Data Ports & Isolate a PostgreSQL Collision',
            difficulty: 'beginner',
            tags: ['networking-ports', 'cli-grep', 'network-debugging'],
            xp: 50,
            cwd: '/home/learner/net',
            fs: {
              '/home/learner/net/sockets.log': [
                'COMMAND   PID USER   TYPE NODE NAME',
                'sshd      412 root   IPv4 TCP  0.0.0.0:22 (LISTEN)',
                'postgres  918 learner IPv4 TCP  127.0.0.1:5432 (LISTEN)',
                'redis-srv 945 learner IPv4 TCP  127.0.0.1:6379 (LISTEN)',
                'docker-pr 1204 root   IPv4 TCP  0.0.0.0:8080 (LISTEN)',
                'kafka     1388 kafka  IPv4 TCP  0.0.0.0:9092 (LISTEN)',
                'python3   1502 learner IPv4 TCP 127.0.0.1:5432 (ESTABLISHED)',
              ].join('\n') + '\n',
              '/home/learner/net/services.env': 'DB_HOST=127.0.0.1\nDB_PORT=5432\nKAFKA_PORT=9092\n',
            },
            prompt: `You tried starting a local Docker PostgreSQL container on port \`5432\` and hit \`port is already allocated\`. A colleague captured the machine's active socket snapshot in \`/home/learner/net/sockets.log\`.

Using the terminal (starting in \`/home/learner/net\`):

1. Filter \`sockets.log\` for lines that contain **both** \`:5432\` and \`LISTEN\` (hint: chain two \`grep\` calls with a pipe \`|\`) and save the result to \`/home/learner/net/pg_conflict.txt\`.
2. Filter \`sockets.log\` for the Kafka broker port (\`:9092\`) and save it to \`/home/learner/net/kafka_listener.txt\`.
3. Print the contents of \`pg_conflict.txt\` with \`cat\` so you can confirm the blocking PID in your terminal output.`,
            starter: `# Filter sockets.log to isolate the LISTEN process on port 5432 and Kafka on 9092
`,
            hints: [
              'Start by viewing `sockets.log` with `cat sockets.log` to see all listening and established sockets.',
              'Pipe two `grep` filters together to match both `:5432` and `LISTEN`: `grep ":5432" sockets.log | grep "LISTEN" > pg_conflict.txt`.',
              'Extract the Kafka listener with `grep ":9092" sockets.log > kafka_listener.txt`.',
              'Finish by running `cat pg_conflict.txt` so the blocking process (`postgres 918`) appears in output.',
            ],
            solution: `grep ":5432" sockets.log | grep "LISTEN" > pg_conflict.txt
grep ":9092" sockets.log > kafka_listener.txt
cat pg_conflict.txt`,
            solutionExplanation: `Piping \`grep ":5432" sockets.log | grep "LISTEN"\` cleanly excludes the \`ESTABLISHED\` client socket (\`python3\`) and isolates only the process actively **binding** port \`5432\` (\`postgres\`, PID \`918\`). On a real MacBook or Linux workstation, you would then either stop that local Postgres service or map Docker to a free host port like \`-p 5433:5432\`.`,
            checks: [
              { type: 'fileExists', name: 'pg_conflict.txt created', path: '/home/learner/net/pg_conflict.txt' },
              {
                type: 'fileContains',
                name: 'pg_conflict.txt identifies postgres PID 918 on :5432 LISTEN',
                path: '/home/learner/net/pg_conflict.txt',
                text: 'postgres  918',
              },
              { type: 'fileExists', name: 'kafka_listener.txt created', path: '/home/learner/net/kafka_listener.txt' },
              {
                type: 'fileContains',
                name: 'kafka_listener.txt identifies kafka on 0.0.0.0:9092',
                path: '/home/learner/net/kafka_listener.txt',
                text: '0.0.0.0:9092',
              },
              { type: 'outputContains', name: 'Output displays the blocking postgres listener', text: '127.0.0.1:5432 (LISTEN)' },
            ],
          },
        },
      ],
      commonMistakes: [
        'Binding a server inside Docker to `127.0.0.1` instead of `0.0.0.0`, making it unreachable from the host machine.',
        'Confusing `Connection refused` (target service down/wrong port) with `Connection timed out` (firewall/VPN dropping packets).',
        'Trying to run Linux `netstat -tulpn` on macOS instead of native `lsof -nP -iTCP:<PORT> -sTCP:LISTEN`.',
        'Forgetting that two processes cannot bind the same `IP:port` combination simultaneously.',
      ],
      troubleshooting: [
        {
          problem: 'Docker says `Bind for 0.0.0.0:5432 failed: port is already allocated`.',
          fix: 'Find the owning PID (`lsof -nP -iTCP:5432 -sTCP:LISTEN` on macOS; `ss -tulpn | grep 5432` on Linux), stop the conflicting service, or remap the container host port to `-p 5433:5432`.',
        },
        {
          problem: 'My laptop cannot connect to a company database at `10.42.0.15:5432` and hangs until timeout.',
          fix: '`10.x.x.x` is a private RFC 1918 IP. Confirm your VPN or SSH tunnel is connected and that your IP is permitted by the database firewall/security group.',
        },
      ],
      references: [
        {
          title: 'IETF RFC 1918 — Address Allocation for Private Internets',
          url: 'https://datatracker.ietf.org/doc/html/rfc1918',
          publisher: 'Internet Engineering Task Force (IETF)',
        },
        {
          title: 'Linux man-pages — ss(8) Socket Statistics',
          url: 'https://man7.org/linux/man-pages/man8/ss.8.html',
          publisher: 'Linux man-pages Project',
        },
        {
          title: 'IETF RFC 9293 — Transmission Control Protocol (TCP)',
          url: 'https://datatracker.ietf.org/doc/html/rfc9293',
          publisher: 'Internet Engineering Task Force (IETF)',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2                                                            */
    /* ================================================================== */
    {
      id: 'p1-m2-l2-dns-http-tls-rest',
      title: 'DNS, HTTP/HTTPS, TLS & How an API Request Travels',
      summary:
        'Follow a real data-ingestion API request end-to-end across DNS, TLS, HTTP methods, status codes, and cursor pagination.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Explain how DNS resolves domain names to IP addresses via A, AAAA, CNAME, and TTL caching.',
        'Describe how TLS protects data in transit using certificates and hybrid asymmetric/symmetric encryption.',
        'Interpret HTTP methods, idempotency, headers, and critical status codes (200, 400, 401, 403, 404, 429, 500, 502, 503, 504).',
        'Implement cursor-based REST API pagination and retry vs. fail-fast status classification.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Every Data Engineer Must Know the Anatomy of an API Call

At **Northstar Commerce**, half of the company's analytical tables start life outside the warehouse—in Stripe (payments), Shopify (orders), Zendesk (support tickets), and ad platforms. Your job as a data engineer is to extract those records reliably every hour or night over **HTTPS REST APIs**.

When an extraction job fails at 3:00 AM, knowing **every step of how a single request travels across the internet** lets you immediately tell whether the problem is DNS, an expired TLS certificate, a revoked API token (\`401\`), missing scope permissions (\`403\`), or an API rate limit (\`429\`).

---

## Step 1: DNS — The Internet's Phonebook

Humans and config files use hostnames like \`api.northstar-commerce.example\`, but routers only understand IP addresses. **DNS (Domain Name System)** translates hostnames into IP addresses.

When your script requests \`https://api.northstar-commerce.example/v1/orders\`:
1. The OS checks its local **cache** and the local override file **\`/etc/hosts\`** (where \`127.0.0.1 localhost\` lives!).
2. If not cached, it queries a **recursive DNS resolver** (your ISP, corporate DNS, or public resolvers like \`1.1.1.1\` / \`8.8.8.8\`).
3. If the resolver doesn't have it cached, it walks the hierarchy: **Root Server → TLD Server (\`.com\`) → Authoritative Nameserver** for that domain.
4. The answer comes back with a **TTL (Time To Live)** in seconds (e.g., \`300\` seconds), telling caches how long to remember the IP before asking again.

### Four DNS Record Types You Will Encounter
- **\`A\` record:** Maps a hostname to an **IPv4** address (\`203.0.113.45\`).
- **\`AAAA\` record:** Maps a hostname to an **IPv6** address.
- **\`CNAME\` record:** An **alias** pointing one hostname to another hostname (for example, \`warehouse.northstar.com → xy12345.us-east-1.snowflakecomputing.com\`).
- **\`TXT\` record:** Arbitrary text used for domain ownership verification and email security.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m2-l2-q1',
              prompt:
                'Northstar’s cloud team pointed `analytics.northstar.example` to a new Snowflake endpoint hostname (`ab12345.us-east-1.snowflakecomputing.com`). Which DNS record type maps one hostname alias to another hostname?',
              options: ['A record', 'CNAME record', 'TXT record', 'TTL record'],
              answer: 1,
              explanation:
                'A `CNAME` (Canonical Name) record aliases one domain name to another domain name. An `A` record maps directly to an IPv4 address, `TXT` holds text verification strings, and `TTL` is a cache duration property rather than a record type.',
              tags: ['dns', 'networking-basics'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Step 2: TLS & HTTPS — Encryption and Identity on the Wire

Plain **HTTP** sends your \`Authorization: Bearer sk_live_...\` API key and customer emails in readable plaintext across every router between you and the server. **HTTPS** wraps HTTP inside **TLS (Transport Layer Security)**, providing three guarantees:

1. **Encryption:** Nobody eavesdropping on Wi-Fi or ISP routers can read the payload.
2. **Integrity:** Nobody can alter bytes in flight without breaking the cryptographic check.
3. **Authentication:** The server proves its identity using a digital **TLS certificate** signed by a trusted **Certificate Authority (CA)** built into your OS trust store.

**How the TLS handshake stays fast:** Public-key (**asymmetric**) cryptography is mathematically expensive, so TLS uses it **only during the initial handshake** to verify the server's certificate and securely agree on a shared secret **symmetric session key** (like AES-256). Once negotiated, all actual data (gigabytes of JSON or Parquet!) is encrypted with ultra-fast symmetric encryption.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m2-l2-q2',
              prompt:
                'HTTPS/TLS uses asymmetric cryptography during the handshake to verify identity and establish a session key, and then switches to faster symmetric encryption for transferring the actual HTTP payload.',
              answer: true,
              explanation:
                'True! Asymmetric (public/private key) crypto solves trust and key exchange without a pre-shared secret, while symmetric crypto encrypts bulk payloads at gigabits per second.',
              tags: ['tls-https'],
            },
          ],
        },
        {
          type: 'text',
          md: `### How a Data Ingestion Request Travels End-to-End

\`\`\`mermaid
sequenceDiagram
  participant E as Northstar ETL Script
  participant DNS as DNS Resolver (:53 UDP)
  participant API as Orders API Server (:443 TCP)
  E->>DNS: 1. Resolve api.northstar.example (A record?)
  DNS-->>E: 203.0.113.45 (TTL 300s)
  E->>API: 2. TCP 3-Way Handshake (SYN / SYN-ACK / ACK)
  E->>API: 3. TLS Handshake (Verify CA Cert + Negotiate Session Key)
  E->>API: 4. HTTP GET /v1/orders?cursor=p2 (Authorization: Bearer ***)
  API-->>E: 5. HTTP 200 OK (Content-Type: application/json + next_cursor)
\`\`\`

Notice how **four distinct steps** happen before a single JSON order arrives! If step 1 fails, you get \`Could not resolve host\`; step 2 gives \`Connection refused\` or \`Timeout\`; step 3 gives \`SSL/TLS certificate verify failed\`; step 4 gives an HTTP status code.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never Disable TLS Verification (`curl -k` or `verify=False`) in Production',
          md: `When beginners hit a TLS certificate error behind a corporate proxy, Stack Overflow often suggests passing \`curl -k\` or Python's \`verify=False\`. **Never put that in production code!** Disabling certificate verification allows any Man-in-the-Middle (MITM) attacker to impersonate the API and steal your Bearer token and customer data. Instead, install the proper CA certificate bundle (\`SSL_CERT_FILE\`).`,
        },
        {
          type: 'text',
          md: `## Step 3: HTTP Anatomy, REST APIs & Idempotency

**REST (Representational State Transfer)** is the dominant architectural style for web APIs. Resources live at predictable URLs (\`/v1/orders\`, \`/v1/customers/42\`), payloads are usually **JSON**, and actions are expressed via **HTTP methods (verbs)**:

\`\`\`http
GET /v1/orders?status=delivered&limit=100 HTTP/1.1
Host: api.northstar.example
Authorization: Bearer nsc_live_token_example
Accept: application/json
\`\`\`

| Method | Purpose | Idempotent? | Data Engineering Relevance |
| :--- | :--- | :--- | :--- |
| **\`GET\`** | Fetch/read a resource | **Yes** (read-only) | 95% of data ingestion extractors! Always safe to retry on network glitch |
| **\`POST\`** | Create a new resource or trigger a job | **No** (retrying may create duplicates!) | Creating webhook subscriptions or triggering remote exports—needs an idempotency key |
| **\`PUT\`** | Replace a resource completely at a known ID | **Yes** | Upserting/overwriting an object at a deterministic key |
| **\`PATCH\`** | Partially update fields of a resource | Usually no | Updating specific metadata fields |
| **\`DELETE\`** | Remove a resource | **Yes** | Purging temporary staging objects |

**Idempotency** means performing the exact same operation once or five times produces the exact same end state. You will see this concept everywhere in data engineering—from REST retries to SQL \`MERGE\` and Airflow backfills!

---

## Step 4: HTTP Status Codes Every Data Engineer Memorizes

The 3-digit HTTP status code tells your pipeline **whether to succeed, fail immediately, or retry with exponential backoff**:

| Code | Name | Meaning | Pipeline Action |
| :--- | :--- | :--- | :--- |
| **\`200\`** | OK | Request succeeded; payload in body | Parse and store data |
| **\`201\` / \`204\`** | Created / No Content | Write succeeded (with or without body) | Mark write successful |
| **\`301\` / \`302\`** | Moved Permanently / Found | Resource relocated to \`Location\` header | Follow redirect (or update endpoint URL) |
| **\`400\`** | Bad Request | Malformed query parameter or JSON body | **Fail fast** — fix your request code! |
| **\`401\`** | **Unauthorized** (Unauthenticated) | Missing, invalid, or expired API key/token | **Fail fast** — refresh credentials/secret |
| **\`403\`** | **Forbidden** | Server knows *who* you are, but you lack permission | **Fail fast** — request IAM/API scope access |
| **\`404\`** | Not Found | Endpoint URL or resource ID does not exist | **Fail fast** — fix URL or treat as deleted |
| **\`429\`** | **Too Many Requests** | You hit the API rate limit! | **Retry** — honor \`Retry-After\` header + exponential backoff |
| **\`500\`** | Internal Server Error | Unhandled crash on the API server | **Retry** (bounded attempts) with backoff |
| **\`502\` / \`503\` / \`504\`** | Bad Gateway / Service Unavailable / Gateway Timeout | Upstream proxy or server temporarily overloaded/restarting | **Retry** with exponential backoff + jitter! |

### Pagination: Why Cursor Pagination Beats Offset Pagination

APIs never return 5 million orders in one HTTP response—they return **pages** of 100 to 1,000 rows:
- **Offset pagination (\`?limit=100&offset=200\`):** Fragile on live tables! If 5 new orders arrive while you fetch page 2, rows shift and you receive **duplicates** or **skip rows**.
- **Cursor pagination (\`?cursor=eyJpZCI6MTAwfQ==\`):** Each response hands you an opaque \`next_cursor\` token pointing directly after the last row you read. You loop until \`next_cursor\` is \`null\`. It stays fast and consistent even on huge, rapidly changing tables!

### Real-World Industry Application: Reading a Full HTTP Response & Designing Backoff

Here is what an actual rate-limited response from Northstar Commerce's partner Orders API looks like on the wire:

\`\`\`http
HTTP/1.1 429 Too Many Requests
Date: Sun, 15 Nov 2026 02:14:09 GMT
Content-Type: application/json
Retry-After: 12
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0

{"error": "rate_limit_exceeded", "message": "Slow down; retry after 12 seconds."}
\`\`\`

A production ingestion worker handles transient \`429\` / \`5xx\` responses using **exponential backoff with jitter**:
1. Check if the response includes a \`Retry-After\` header—if so, wait at least that many seconds.
2. Otherwise wait \`base_delay × 2^attempt\` (e.g., \`1s → 2s → 4s → 8s → 16s\`) **plus a small random jitter** (e.g., \`+ random(0, 0.5s)\`).
3. **Why random jitter matters:** If 20 ingestion workers all hit a server outage at \`02:00:00\` and retry at the exact same second \`02:00:04\`, they slam the recovering server together—a **thundering herd**! Adding random jitter spreads retries smoothly across time.
4. Always cap retries (e.g., \`max_attempts = 5\`) so a broken endpoint alerts on-call instead of hanging forever.

### API Authentication Patterns You Will Wire Up Daily
Before any REST request succeeds, you must prove identity cleanly in HTTP headers (never inside query strings like \`?api_key=...\`, which leak into web server logs, browser histories, and proxies!):
- **Static API Keys (\`X-API-Key: ...\`)**: Simplest pattern for internal or vendor SaaS exports; rotate periodically and store strictly in environment variables or a cloud Secrets Manager.
- **Bearer Tokens & JWTs (\`Authorization: Bearer <token>\`)**: Short-lived signed tokens passed on every request. When a Bearer token expires, the server replies \`401 Unauthorized\`.
- **OAuth 2.0 Client Credentials Flow**: The enterprise standard for machine-to-machine ingestion pipelines. Your extractor sends \`client_id\` + \`client_secret\` to an authorization endpoint (\`POST /oauth/token\`), receives a short-lived \`access_token\` (e.g., valid for 1 hour), attaches it as \`Authorization: Bearer <access_token>\` on data requests, and refreshes it automatically before expiry.

### Pull vs. Push Ingestion: Polling APIs vs. Webhooks
Not all HTTP ingestion is pull-based polling! Comparing the two delivery patterns prevents wasted rate limits and missed events:
- **Pull (Scheduled Polling):** Your pipeline queries \`GET /v1/orders?updated_since=...\` on a schedule (e.g., every 15 minutes). Easy to backfill and works behind private firewalls without exposing a public URL, but adds polling latency and wastes calls when nothing changed.
- **Push (Webhooks):** The source system (Stripe, Shopify, GitHub) immediately sends an HTTP \`POST\` to *your* HTTPS receiver endpoint whenever an order is created or refunded.
  - **Three mandatory webhook rules for data engineers:** (1) **Verify the HMAC signature header** (e.g., \`Stripe-Signature\` computed with a shared webhook secret + SHA-256) before trusting the body so attackers cannot spoof fake payments; (2) **Return \`200 OK\` fast** (< 2 seconds) by queueing the raw event to Kafka/SQS/Bronze before doing heavy transforms; and (3) **Deduplicate idempotently** on \`event_id\`, because every webhook provider guarantees *at-least-once* delivery and will retry on transient timeouts!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Do Not Blindly Retry `401` or `400` Errors!',
          md: `A classic rookie pipeline bug is writing \`if status != 200: retry()\`. Retrying a \`401 Unauthorized\` (expired token) or \`400 Bad Request\` 10 times wastes quota and can even get your IP locked out. **Retry transient failures (\`429\`, \`500\`, \`502\`, \`503\`, \`504\`); fail fast on client/auth bugs (\`400\`, \`401\`, \`403\`, \`404\`).**`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m2-l2-q3',
              prompt:
                'Your ingestion script authenticates with a valid Northstar API Bearer token, but the server returns `HTTP 403 Forbidden` when querying `/v1/admin/refunds`. What is the difference between `401` and `403` here?',
              options: [
                '`401` means rate-limited; `403` means server offline',
                '`401` means authentication failed (missing/invalid/expired identity); `403` means your identity was recognized, but your token lacks permission for that resource',
                '`403` means the DNS lookup failed',
                'They are identical codes and should both be retried 20 times',
              ],
              answer: 1,
              explanation:
                '`401 Unauthorized` really means *unauthenticated* (who are you?); `403 Forbidden` means *unauthorized* (we know who you are, and you are not allowed to access this endpoint/scope).',
              tags: ['http-status-codes', 'rest-apis'],
            },
            {
              kind: 'mcq',
              id: 'p1-m2-l2-q4',
              prompt:
                'Which set of HTTP status codes represents **transient failures** that an automated data extractor should generally retry with exponential backoff?',
              options: [
                '400, 401, 403, 404',
                '200, 201, 204',
                '429, 502, 503, 504',
                '301, 404, 403',
              ],
              answer: 2,
              explanation:
                '`429` (rate limited—check `Retry-After`), `502` (Bad Gateway), `503` (Service Unavailable), and `504` (Gateway Timeout) are classic transient conditions where backing off and retrying succeeds.',
              tags: ['http-status-codes', 'api-ingestion'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p1-m2-l2-ex1',
            title: 'Simulate REST API Status Triage & Cursor Pagination',
            difficulty: 'beginner',
            tags: ['http-status-codes', 'rest-apis', 'pagination', 'python-logic'],
            xp: 75,
            files: {
              'api/page_1.json': JSON.stringify(
                {
                  status: 200,
                  data: [
                    { order_id: 'ORD-501', amount: 45.0 },
                    { order_id: 'ORD-502', amount: 110.5 },
                  ],
                  next_page: 'api/page_2.json',
                },
                null,
                2
              ),
              'api/page_2.json': JSON.stringify(
                {
                  status: 200,
                  data: [
                    { order_id: 'ORD-503', amount: 75.25 },
                    { order_id: 'ORD-504', amount: 22.0 },
                  ],
                  next_page: 'api/page_3.json',
                },
                null,
                2
              ),
              'api/page_3.json': JSON.stringify(
                {
                  status: 200,
                  data: [{ order_id: 'ORD-505', amount: 199.99 }],
                  next_page: null,
                },
                null,
                2
              ),
            },
            prompt: `Because browser Python runs offline, we have placed three simulated JSON API responses in virtual files: \`api/page_1.json\`, \`api/page_2.json\`, and \`api/page_3.json\`. Each file has the shape:

\`\`\`json
{
  "status": 200,
  "data": [{"order_id": "ORD-501", "amount": 45.0}],
  "next_page": "api/page_2.json"
}
\`\`\`

Implement two functions using Python's built-in \`json\` module:

1. \`classify_http_status(status_code: int) -> str\`:
   - Return \`"success"\` for \`200 <= status_code < 300\`.
   - Return \`"retry"\` for \`status_code in {429, 500, 502, 503, 504}\`.
   - Return \`"fail_fast"\` for all other codes (such as \`400\`, \`401\`, \`403\`, \`404\`).

2. \`fetch_all_orders(start_page: str) -> list[dict]\`:
   - Starting from \`start_page\` (e.g. \`"api/page_1.json"\`), open and parse each JSON file in a \`while\` loop.
   - Verify \`classify_http_status(payload["status"]) == "success"\` (raise \`RuntimeError\` otherwise).
   - Extend a combined list with all records from \`payload["data"]\`.
   - Follow \`payload["next_page"]\` until it is \`None\`, then return the full combined list of orders.`,
            starter: `import json


def classify_http_status(status_code: int) -> str:
    # TODO: return "success", "retry", or "fail_fast"
    return ""


def fetch_all_orders(start_page: str) -> list[dict]:
    # TODO: loop through paginated JSON files following "next_page" until None
    return []
`,
            hints: [
              'In `classify_http_status`, check `if 200 <= status_code < 300: return "success"`, then `if status_code in {429, 500, 502, 503, 504}: return "retry"`, else `return "fail_fast"`.',
              'In `fetch_all_orders`, initialize `orders = []` and `current_page = start_page`.',
              'Loop `while current_page is not None:`, open `current_page` with `with open(current_page, "r", encoding="utf-8") as f:` and call `payload = json.load(f)`.',
              'Check `if classify_http_status(payload["status"]) != "success": raise RuntimeError(...)`, then `orders.extend(payload["data"])` and `current_page = payload["next_page"]`.',
            ],
            solution: `import json


def classify_http_status(status_code: int) -> str:
    if 200 <= status_code < 300:
        return "success"
    if status_code in {429, 500, 502, 503, 504}:
        return "retry"
    return "fail_fast"


def fetch_all_orders(start_page: str) -> list[dict]:
    orders: list[dict] = []
    current_page: str | None = start_page

    while current_page is not None:
        with open(current_page, "r", encoding="utf-8") as f:
            payload = json.load(f)

        if classify_http_status(payload["status"]) != "success":
            raise RuntimeError(f"Non-success HTTP status: {payload['status']}")

        orders.extend(payload["data"])
        current_page = payload["next_page"]

    return orders
`,
            solutionExplanation: `This exercise mirrors the exact control loop of every production REST API extractor:
- \`classify_http_status\` separates healthy \`2xx\` responses, transient retryable failures (\`429\` and \`5xx\`), and non-retryable client/auth errors (\`400/401/403/404\`).
- \`fetch_all_orders\` walks the cursor chain (\`next_page\`) dynamically until the API signals the final page with \`null\` (\`None\` in Python), collecting all records without hard-coding the number of pages.`,
            tests: [
              {
                name: 'classify_http_status routes 2xx, transient 429/5xx, and 4xx properly',
                code: `assert classify_http_status(200) == "success"
assert classify_http_status(201) == "success"
assert classify_http_status(204) == "success"
for code in (429, 500, 502, 503, 504):
    assert classify_http_status(code) == "retry", f"Code {code} should be 'retry'"
for code in (400, 401, 403, 404):
    assert classify_http_status(code) == "fail_fast", f"Code {code} should be 'fail_fast'"`,
              },
              {
                name: 'fetch_all_orders traverses all 3 simulated pages in order',
                code: `all_orders = fetch_all_orders("api/page_1.json")
assert len(all_orders) == 5, f"Expected 5 orders across 3 pages, got {len(all_orders)}"
ids = [o["order_id"] for o in all_orders]
assert ids == ["ORD-501", "ORD-502", "ORD-503", "ORD-504", "ORD-505"], f"Unexpected order IDs: {ids}"
total = round(sum(o["amount"] for o in all_orders), 2)
assert total == 452.74, f"Expected total 452.74, got {total}"`,
              },
              {
                name: 'fetch_all_orders raises RuntimeError on non-2xx API page',
                code: `import json
with open("api/error_page.json", "w", encoding="utf-8") as f:
    json.dump({"status": 429, "data": [], "next_page": None}, f)
raised = False
try:
    fetch_all_orders("api/error_page.json")
except RuntimeError:
    raised = True
assert raised, "Expected RuntimeError when encountering status 429"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Confusing `401 Unauthorized` (authentication missing/expired) with `403 Forbidden` (authenticated, but lacks permission/scope).',
        'Retrying non-idempotent `POST` requests blindly or retrying `400/401/403` client bugs in a tight loop.',
        'Passing `verify=False` or `curl -k` to silence a TLS error instead of fixing the root CA trust store.',
        'Using `offset` pagination on live high-write tables where new rows shift offsets, causing missed or duplicated rows.',
      ],
      troubleshooting: [
        {
          problem: 'My extractor fails with `HTTP 429 Too Many Requests` after 60 requests.',
          fix: 'Read the response’s `Retry-After` header (in seconds), sleep for at least that duration, add exponential backoff with random jitter, and lower your concurrency.',
        },
        {
          problem: 'My script gets `Could not resolve host: api.northstar.internal`.',
          fix: 'DNS lookup failed. Verify the hostname spelling, confirm you are connected to the private VPN if it is an internal domain, and test resolution with `dig` or `nslookup`.',
        },
      ],
      references: [
        {
          title: 'MDN Web Docs — HTTP Response Status Codes',
          url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status',
          publisher: 'Mozilla',
        },
        {
          title: 'IETF RFC 9110 — HTTP Semantics',
          url: 'https://datatracker.ietf.org/doc/html/rfc9110',
          publisher: 'Internet Engineering Task Force (IETF)',
        },
        {
          title: 'MDN Web Docs — DNS (Domain Name System)',
          url: 'https://developer.mozilla.org/en-US/docs/Glossary/DNS',
          publisher: 'Mozilla',
        },
        {
          title: 'IETF RFC 1035 — Domain Names: Implementation and Specification',
          url: 'https://datatracker.ietf.org/doc/html/rfc1035',
          publisher: 'Internet Engineering Task Force (IETF)',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3                                                            */
    /* ================================================================== */
    {
      id: 'p1-m2-l3-curl-ssh-diagnostics',
      title: 'API Inspection with curl, SSH Key Security & Troubleshooting',
      summary:
        'Test REST APIs directly from the terminal with curl, generate secure Ed25519 SSH keys, and follow a repeatable network debugging ladder on macOS and Linux.',
      minutes: 35,
      tier: 'local',
      objectives: [
        'Inspect HTTP headers, status codes, TLS handshakes, and authenticated JSON endpoints using `curl`.',
        'Use `curl -fsSL` safely in automation scripts so HTTP 4xx/5xx failures do not silently pass as exit code 0.',
        'Generate Ed25519 SSH keypairs, enforce `600` private-key permissions, and configure `~/.ssh/config` aliases.',
        'Apply a structured 5-step network troubleshooting checklist on both macOS Apple Silicon and Ubuntu/Debian Linux.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Terminal Network Diagnostics Beat Blind Coding

Before writing a 150-line Python ingestion module, senior data engineers spend **60 seconds in the terminal with \`curl\`**. One command proves that DNS resolves, TLS succeeds, your Bearer token is accepted, and the JSON schema matches the API documentation.

And when your company's PostgreSQL warehouse or Linux server lives inside a private cloud subnet, **SSH (Secure Shell)** with cryptographic keys—not passwords—is how you log in safely and forward local ports through a bastion host.

### Local Setup, Hardware Needs & Cost Control

All tools in this lesson are **100% free, native, and require zero cloud spend** (under 20 MB RAM—runs effortlessly on an 8 GB Ryzen 3 Linux laptop and a 16 GB MacBook Air M5):

- **macOS (Apple Silicon & Intel):** \`curl\`, \`ssh\`, \`ssh-keygen\`, \`lsof\`, and \`dig\` are **pre-installed natively**. Optional modern upgrades via Homebrew: \`brew install curl\`.
- **Linux (Ubuntu / Debian):** Install the standard diagnostic suite once:
  \`\`\`bash
  sudo apt update && sudo apt install -y curl openssh-client iproute2 dnsutils
  \`\`\`

---

## Mastering \`curl\` for Data Ingestion

\`curl\` transfers data over HTTP, HTTPS, and dozens of other protocols right from your shell. These seven flags cover 95% of data engineering work:

| Flag | Meaning | Why Data Engineers Use It |
| :--- | :--- | :--- |
| \`-I\` | Send a \`HEAD\` request (headers only) | Quickly inspect HTTP status, \`Content-Length\`, and \`Retry-After\` without downloading a 2 GB file |
| \`-sS\` | Silent progress bar (\`-s\`), still show errors (\`-S\`) | Clean logs in cron/Airflow pipelines without messy progress meters |
| \`-f\` | **Fail with non-zero exit code** on HTTP \`4xx\`/\`5xx\` | **CRITICAL!** By default, \`curl\` exits \`0\` even on a \`404\` or \`500\` and saves the HTML error page as your "CSV"! |
| \`-L\` | Follow \`301\`/\`302\` redirects | Required for signed S3/GitHub download links |
| \`-v\` | Verbose trace | Displays resolved IP, TLS cert details, request headers, and response headers |
| \`-H\` | Add a custom header | Pass \`Authorization: Bearer \$API_TOKEN\` or \`Accept: application/json\` |
| \`-o <file>\` | Write response body to disk | Download datasets cleanly into a staging path |

### Worked \`curl\` Examples

\`\`\`bash
# 1. Inspect ONLY the HTTP status and headers of an endpoint
curl -I -sS https://api.northstar.example/v1/health

# 2. Fetch paginated orders safely in a script (fails non-zero on 4xx/5xx!)
curl -fsSL \\
  -H "Authorization: Bearer \${NORTHSTAR_API_TOKEN}" \\
  -H "Accept: application/json" \\
  "https://api.northstar.example/v1/orders?limit=100" \\
  -o /tmp/orders_page1.json

# 3. Print ONLY the HTTP status code (great for health checks)
curl -s -o /dev/null -w "%{http_code}\\n" https://api.northstar.example/v1/health
\`\`\`

### Production-Grade \`curl\`: Timeouts, Retries, Error Bodies and Where the Time Went

A script that calls an API on a schedule needs four more habits than a one-off terminal command:

\`\`\`bash
curl --fail-with-body -sS \\
  --connect-timeout 5 --max-time 60 \\
  --retry 4 --retry-max-time 120 \\
  -H @/run/secrets/api_headers.txt \\
  "https://api.northstar.example/v1/orders?limit=100" \\
  -o /tmp/orders_page1.json
\`\`\`

- **Timeouts.** With no limits, a hung connection can block your cron job or Airflow task forever. \`--connect-timeout\` bounds the TCP/TLS setup and \`--max-time\` bounds the whole transfer.
- **Retries that respect the server.** \`--retry N\` retries only *transient* failures (timeouts and HTTP 408, 429, 500, 502, 503, 504, 522, 524), waits one second and then doubles the delay, and honours a \`Retry-After\` header if the server sends one. Write to a file with \`-o\` rather than a shell redirect: the manual warns that a retry after a half-received body can duplicate data on stdout or in a pipe, whereas curl deletes the partial output *file* before retrying.
- **Keep the error body.** Plain \`-f\` discards the response body, so the JSON explaining a \`400\` ("column \`foo\` unknown") never reaches your logs. \`--fail-with-body\` still exits non-zero but saves the body. The curl manual also says \`-f\` is *not fail-safe*, especially for authentication responses (401 and 407), so for auth-sensitive calls also record \`-w "%{http_code}"\` and check it explicitly.
- **Keep tokens out of \`ps\` and shell history.** A header typed as \`-H "Authorization: Bearer abc..."\` is visible to other users in the process list and stored in your history. \`-H @file\` reads headers from a file whose permissions you control (\`chmod 600\`).

When a call is slow, \`-w\` can split the latency by network layer instead of guessing:

\`\`\`bash
curl -sS -o /dev/null https://api.northstar.example/v1/health \\
  -w "dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} first_byte=%{time_starttransfer} total=%{time_total}\\n"
# dns=0.012 tcp=0.034 tls=0.071 first_byte=1.840 total=1.852
\`\`\`

Each value is cumulative seconds *from the start*, so subtract neighbours: DNS took 12 ms, TCP 22 ms, TLS 37 ms, but the server needed about 1.77 s between the finished handshake and its first byte. The network is fine; the API itself is slow (or rate-limiting you), so tuning your client will not help and the right move is to ask the API owner or add backoff.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The Silent `curl` Bug That Corrupts Data Lakes',
          md: `Without \`-f\` (\`--fail\`), running \`curl -s https://api.example.com/daily.csv -o daily.csv\` when the server returns **\`503 Service Unavailable\`** STILL exits with code \`0\` (success!)—and silently writes an HTML error page into \`daily.csv\`! Always use \`curl -fsSL\` (or \`--fail-with-body\` to keep the error JSON) in scripts, and check the status code explicitly for authenticated calls.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m2-l3-q1',
              prompt:
                'Why is the `-f` (`--fail`) flag essential when using `curl` inside an automated Bash ingestion script?',
              options: [
                'It forces `curl` to download faster using UDP',
                'Without `-f`, `curl` exits with status `0` even on HTTP 404 or 500 errors, silently saving an error page as if the download succeeded',
                'It automatically ignores expired TLS certificates',
                'It formats JSON responses into CSV automatically',
              ],
              answer: 1,
              explanation:
                'By default `curl` considers any completed HTTP exchange a success (`exit 0`), even a `404` or `503`. Adding `-f` makes `curl` exit with code 22 on HTTP 4xx/5xx responses so `set -e` or Airflow catches the failure. (The curl manual notes `-f` is not fail-safe for some authentication responses such as 401/407, so for authenticated calls also check the status code with `-w`.)',
              tags: ['curl', 'api-ingestion'],
            },
          ],
        },
        {
          type: 'text',
          md: `## SSH Keys & Bastion Config (\`~/.ssh/config\`)

Password logins over SSH are vulnerable to brute-force attacks and disabled on almost every cloud host. Instead, data engineers use **Ed25519 asymmetric keypairs** (faster, shorter, and more secure than legacy RSA):

\`\`\`bash
# Generate an Ed25519 keypair (creates ~/.ssh/id_ed25519 and ~/.ssh/id_ed25519.pub)
ssh-keygen -t ed25519 -C "engineer@northstar.example"

# Lock down the PRIVATE key so ONLY your user can read/write it (octal 600)
chmod 600 ~/.ssh/id_ed25519
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p1-m2-l3-q2',
              prompt:
                'To generate a modern, secure SSH keypair recommended for GitHub and cloud bastions, run `ssh-keygen -t ___`.',
              answers: [['ed25519']],
              explanation:
                '`ed25519` generates an elliptic-curve Ed25519 keypair, which is faster, shorter, and cryptographically stronger than legacy RSA defaults.',
              tags: ['ssh', 'security-basics'],
            },
          ],
        },
        {
          type: 'text',
          md: `- **Public key (\`.pub\`):** Safe to upload to GitHub or a remote server's \`~/.ssh/authorized_keys\`.
- **Private key (no extension):** **NEVER** share, email, or commit to Git! OpenSSH refuses to use a private key if group/other users can read it (e.g., \`644\`), throwing \`UNPROTECTED PRIVATE KEY FILE!\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p1-m2-l3-q3',
              prompt:
                'You copy your SSH private key to a new Linux laptop and `ssh` aborts with `WARNING: UNPROTECTED PRIVATE KEY FILE! Permissions 0644 are too open.` Which command fixes it?',
              options: [
                '`chmod 777 ~/.ssh/id_ed25519`',
                '`chmod 600 ~/.ssh/id_ed25519`',
                '`chmod 644 ~/.ssh/id_ed25519`',
                '`curl -k ~/.ssh/id_ed25519`',
              ],
              answer: 1,
              explanation:
                'OpenSSH insists that private keys be readable/writable ONLY by their owner (`600` = `rw-------`), rejecting keys readable by group or other users (`644` or `777`).',
              tags: ['ssh', 'permissions'],
            },
          ],
        },
        {
          type: 'text',
          md: `To avoid typing \`ssh -i ~/.ssh/id_ed25519 ubuntu@203.0.113.10\` every time, define clean aliases in \`~/.ssh/config\`:

\`\`\`sshconfig
Host northstar-bastion
    HostName 203.0.113.10
    User data-eng
    IdentityFile ~/.ssh/id_ed25519
    ServerAliveInterval 60
\`\`\`

Now \`ssh northstar-bastion\` connects cleanly—and you can even tunnel a private VPC Postgres database securely to local port \`15432\` with:
\`\`\`bash
ssh -N -L 15432:warehouse.internal:5432 northstar-bastion
\`\`\`

### Reaching a Private Host in One Hop: \`ProxyJump\`

Tunnels (\`-L\`) forward a single port. To log in to a private host that is only reachable *through* the bastion, add a jump directive and let SSH chain the two connections for you:

\`\`\`sshconfig
Host warehouse-host
    HostName warehouse.internal
    User ubuntu
    ProxyJump northstar-bastion      # same as: ssh -J northstar-bastion ubuntu@warehouse.internal
\`\`\`

\`ssh warehouse-host\` now authenticates to the bastion and then to the inner host, and your private key never leaves your laptop (unlike agent forwarding, which exposes your agent to the bastion). To avoid retyping the key passphrase all day, add \`AddKeysToAgent yes\` to your \`Host *\` block so \`ssh-agent\` keeps the unlocked key in memory for the session.

### Worked Walkthrough: Reading \`curl -v\` Output Like an On-Call Engineer

When an API ingestion script fails mysteriously, running \`curl -v\` (verbose) reveals every single networking layer in chronological order:

\`\`\`text
*   Trying 203.0.113.45:443...            <-- 1. DNS resolved & TCP SYN sent
* Connected to api.northstar.example      <-- 2. TCP 3-way handshake succeeded!
* TLSv1.3 (OUT), TLS handshake, Client hello
* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384  <-- 3. TLS verified!
> GET /v1/orders?limit=2 HTTP/2           <-- 4. Request line & headers sent ('>')
> Host: api.northstar.example
> Authorization: Bearer ***
> Accept: application/json
< HTTP/2 401                              <-- 5. Server response status ('<')
< content-type: application/json
< www-authenticate: Bearer error="invalid_token"
\`\`\`

In **five seconds**, \`curl -v\` proves DNS, TCP, and TLS are 100% healthy and pinpoints the exact bug: the Bearer token expired (\`HTTP/2 401\`).

### Sending JSON Payloads with \`curl -X POST\`

Occasionally data pipelines trigger remote webhooks, Airflow REST DAG runs, or Slack alerts via \`POST\`:

\`\`\`bash
# Trigger an internal alert webhook cleanly with JSON body & strict -f flag
curl -fsS -X POST \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer \${ALERT_TOKEN}" \\
  -d '{"pipeline": "orders_daily", "status": "succeeded", "rows": 14820}' \\
  https://hooks.northstar.example/v1/pipeline-events
\`\`\`

### Dual-OS Quick Diagnostic Reference (macOS vs. Ubuntu/Debian Linux)

Keep this side-by-side cheat sheet handy when switching between your MacBook Air and Linux workstation:

| Diagnostic Question | macOS (Apple Silicon & Intel) | Linux (Ubuntu / Debian) |
| :--- | :--- | :--- |
| **Who owns port 5432?** | \`lsof -nP -iTCP:5432 -sTCP:LISTEN\` | \`ss -tulpn \| grep 5432\` |
| **Test DNS resolution** | \`dig +short api.northstar.example\` | \`dig +short api.northstar.example\` |
| **Test raw TCP port reachability** | \`nc -zv -G 3 10.0.1.50 5432\` | \`nc -zv -w 3 10.0.1.50 5432\` |
| **Inspect HTTP headers only** | \`curl -I -sS https://example.com\` | \`curl -I -sS https://example.com\` |
| **Lock down SSH private key** | \`chmod 600 ~/.ssh/id_ed25519\` | \`chmod 600 ~/.ssh/id_ed25519\` |

Notice even \`nc\` (netcat) has a small BSD vs. GNU flag difference (\`-G 3\` timeout on macOS vs. \`-w 3\` on Linux)—knowing these platform quirks saves frustration when moving between laptops and cloud servers!

### Real-World Industry Application: How SSH Bastion Tunnels Keep Warehouses Off the Public Internet

Production PostgreSQL and Snowflake/Redshift private endpoints are almost never exposed directly to the public internet (\`0.0.0.0/0\` on port \`5432\` is a critical security failure). Instead, Northstar places its database inside a private subnet reachable **only** from a hardened jump server (**bastion host**) listening on SSH port \`22\` with Ed25519 key authentication.

When you run \`ssh -N -L 15432:warehouse.internal:5432 northstar-bastion\`:
- \`-N\` tells SSH not to open an interactive shell—just hold the encrypted tunnel open.
- \`-L 15432:warehouse.internal:5432\` binds your laptop's local port \`15432\` and forwards all packets securely inside the encrypted SSH channel to \`warehouse.internal:5432\`.
- Your local \`psql\` or Python script then connects to \`localhost:15432\` as if the private cloud database were running locally!

---

## The 5-Step Network Troubleshooting Ladder

When a pipeline cannot reach a remote host, climb the layers from bottom to top instead of guessing:

\`\`\`mermaid
flowchart TD
  S1["1. DNS: Does hostname resolve? (dig / nslookup)"] -->|"Fails"| F1["Fix typo, VPN, or DNS resolver"]
  S1 -->|"Resolves IP"| S2["2. TCP/Port: Can socket connect? (lsof / ss / nc -zv)"]
  S2 -->|"Timeout"| F2["Check Firewall / Security Group / VPN"]
  S2 -->|"Refused"| F3["Start target service or check 0.0.0.0 bind"]
  S2 -->|"Connected"| S3["3. TLS: Valid certificate? (curl -v)"]
  S3 -->|"Cert error"| F4["Fix system clock or CA bundle (never -k!)"]
  S3 -->|"TLS OK"| S4["4. HTTP Auth & Status: 200 vs 401/403/429/5xx?"]
  S4 -->|"401/403"| F5["Check Bearer token / IAM scopes"]
  S4 -->|"429/5xx"| F6["Backoff + Retry-After"]
  S4 -->|"200 OK"| S5["5. Payload: Valid JSON/CSV schema?"]
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p1-m2-l3-q4',
              prompt:
                'When troubleshooting a failing API call, checking DNS resolution and TCP reachability before debugging your JSON parsing code prevents wasting time on the wrong layer.',
              answer: true,
              explanation:
                'True! Working up the stack (DNS → TCP → TLS → HTTP status → Payload) isolates the exact failing boundary in seconds.',
              tags: ['network-debugging'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p1-m2-l3-ex1',
            title: 'Harden SSH Key Permissions, Write SSH Config & Filter Retryable API Logs',
            difficulty: 'beginner',
            tags: ['ssh', 'permissions', 'http-status-codes', 'cli-grep'],
            xp: 75,
            cwd: '/home/learner',
            fs: {
              '/home/learner/.ssh/id_ed25519': '-----BEGIN OPENSSH PRIVATE KEY-----\nDEMO_KEY_MATERIAL\n-----END OPENSSH PRIVATE KEY-----\n',
              '/home/learner/logs/api_http.log': [
                '2026-11-15T01:00:01Z GET /v1/orders?page=1 status=200 latency_ms=112',
                '2026-11-15T01:00:02Z GET /v1/orders?page=2 status=429 retry_after=15',
                '2026-11-15T01:00:18Z GET /v1/orders?page=2 status=200 latency_ms=135',
                '2026-11-15T01:00:19Z GET /v1/refunds?page=1 status=403 error=missing_scope',
                '2026-11-15T01:00:20Z GET /v1/orders?page=3 status=503 error=upstream_overloaded',
                '2026-11-15T01:00:35Z GET /v1/orders?page=3 status=200 latency_ms=141',
              ].join('\n') + '\n',
            },
            prompt: `Prepare your workstation for Northstar Commerce's API diagnostics and bastion access (you start in \`/home/learner\`):

1. Restrict permissions on \`/home/learner/.ssh/id_ed25519\` to \`600\` (\`rw-------\`) so OpenSSH accepts the key.
2. Create \`/home/learner/.ssh/config\` containing at least:
   - \`Host northstar-bastion\`
   - \`IdentityFile ~/.ssh/id_ed25519\`
3. Extract all **retryable** \`status=429\` and \`status=503\` lines from \`/home/learner/logs/api_http.log\` into \`/home/learner/logs/retry_queue.txt\` (make sure \`status=403\` and \`status=200\` are NOT included).`,
            starter: `# 1. chmod 600 on the SSH key
# 2. write ~/.ssh/config
# 3. extract status=429 and status=503 lines into logs/retry_queue.txt
`,
            hints: [
              'Lock down the key with `chmod 600 /home/learner/.ssh/id_ed25519`.',
              'Write the SSH config lines using `echo`: `echo "Host northstar-bastion" > /home/learner/.ssh/config` and `echo "  IdentityFile ~/.ssh/id_ed25519" >> /home/learner/.ssh/config`.',
              'To capture both `status=429` and `status=503` without relying on special regex flags, use two commands (`>` then `>>`): `grep "status=429" logs/api_http.log > logs/retry_queue.txt` and `grep "status=503" logs/api_http.log >> logs/retry_queue.txt`.',
              'You can verify your file with `cat logs/retry_queue.txt`.',
            ],
            solution: `chmod 600 /home/learner/.ssh/id_ed25519
echo "Host northstar-bastion" > /home/learner/.ssh/config
echo "  HostName 203.0.113.10" >> /home/learner/.ssh/config
echo "  User data-eng" >> /home/learner/.ssh/config
echo "  IdentityFile ~/.ssh/id_ed25519" >> /home/learner/.ssh/config
grep "status=429" /home/learner/logs/api_http.log > /home/learner/logs/retry_queue.txt
grep "status=503" /home/learner/logs/api_http.log >> /home/learner/logs/retry_queue.txt
cat /home/learner/logs/retry_queue.txt`,
            solutionExplanation: `We hardened the private SSH key to \`600\` (\`rw-------\`), created a reusable \`~/.ssh/config\` host alias pointing to that key, and cleanly separated transient retryable API failures (\`429\` rate limit and \`503\` overload) into \`retry_queue.txt\` while leaving \`403\` (permission bug) and \`200\` (success) out of the retry queue.`,
            checks: [
              { type: 'mode', name: 'Private key mode is rw------- (600)', path: '/home/learner/.ssh/id_ed25519', mode: 'rw-------' },
              { type: 'fileExists', name: '~/.ssh/config created', path: '/home/learner/.ssh/config' },
              {
                type: 'fileContains',
                name: '~/.ssh/config defines Host northstar-bastion',
                path: '/home/learner/.ssh/config',
                text: 'Host northstar-bastion',
              },
              {
                type: 'fileContains',
                name: '~/.ssh/config references IdentityFile ~/.ssh/id_ed25519',
                path: '/home/learner/.ssh/config',
                text: 'IdentityFile ~/.ssh/id_ed25519',
              },
              { type: 'fileExists', name: 'retry_queue.txt created', path: '/home/learner/logs/retry_queue.txt' },
              {
                type: 'fileContains',
                name: 'retry_queue.txt contains 429 rate-limit entry',
                path: '/home/learner/logs/retry_queue.txt',
                text: 'status=429',
              },
              {
                type: 'fileContains',
                name: 'retry_queue.txt contains 503 overload entry',
                path: '/home/learner/logs/retry_queue.txt',
                text: 'status=503',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Forgetting `curl -f` in pipelines so HTTP 404/500 responses silently overwrite target CSV/JSON files with HTML error bodies.',
        'Leaving SSH private keys at `644` permissions or accidentally staging `~/.ssh/id_ed25519` inside a Git repository.',
        'Hardcoding Bearer tokens directly inside shell scripts instead of reading them from environment variables.',
      ],
      troubleshooting: [
        {
          problem: '`ssh` fails with `Permissions 0644 for ~/.ssh/id_ed25519 are too open`.',
          fix: 'Run `chmod 600 ~/.ssh/id_ed25519` and `chmod 700 ~/.ssh`.',
        },
        {
          problem: '`curl` exits 0 but my downloaded JSON file starts with `<html><body>502 Bad Gateway`.',
          fix: 'Add `-f` (`curl -fsSL`) so curl exits non-zero on HTTP 4xx/5xx responses instead of writing error pages as data.',
        },
      ],
      references: [
        {
          title: 'curl Official Documentation — Everything curl',
          url: 'https://curl.se/docs/manpage.html',
          publisher: 'curl Project',
        },
        {
          title: 'OpenSSH Manual — ssh_config(5)',
          url: 'https://man.openbsd.org/ssh_config',
          publisher: 'OpenBSD / OpenSSH',
        },
        {
          title: 'GitHub Docs — Generating a New SSH Key (Ed25519)',
          url: 'https://docs.github.com/en/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent',
          publisher: 'GitHub',
        },
      ],
    },
  ],

  /* ================================================================== */
  /* MODULE 2 QUIZ (10 mixed questions)                                  */
  /* ================================================================== */
  quiz: [
    {
      kind: 'mcq',
      id: 'p1-m2-q1',
      prompt: 'Which IPv4 address always points back to the **same host** (loopback interface)?',
      options: ['0.0.0.0', '127.0.0.1', '10.0.0.1', '255.255.255.255'],
      answer: 1,
      explanation:
        '`127.0.0.1` is the IPv4 loopback address (`localhost`). `0.0.0.0` is the wildcard server bind address, and `10.0.0.1` is a private RFC 1918 LAN/VPC IP.',
      tags: ['networking-ip', 'loopback-wildcard'],
    },
    {
      kind: 'mcq',
      id: 'p1-m2-q2',
      prompt: 'Why do databases like PostgreSQL and message brokers like Kafka use **TCP** rather than **UDP**?',
      options: [
        'UDP cannot carry numbers or JSON',
        'TCP guarantees ordered, lossless delivery via sequence numbers, acknowledgments, and automatic retransmission',
        'TCP skips all handshakes so it has zero latency',
        'UDP only works on Windows machines',
      ],
      answer: 1,
      explanation:
        'Dropping or reordering packets inside SQL results or Kafka event batches would corrupt data. TCP ensures complete, ordered byte streams.',
      tags: ['tcp-udp'],
    },
    {
      kind: 'fill',
      id: 'p1-m2-q3',
      prompt:
        'A TCP connection begins with a 3-way handshake exchanging the flags `SYN`, `___`, and `ACK`.',
      answers: [['SYN-ACK', 'SYN/ACK', 'SYN ACK']],
      explanation:
        'The client sends `SYN`, the server replies `SYN-ACK`, and the client completes the handshake with `ACK`.',
      tags: ['tcp-udp'],
    },
    {
      kind: 'mcq',
      id: 'p1-m2-q4',
      prompt:
        'Which command is the native, reliable way to check which process is listening on port `5432` on **macOS**?',
      options: [
        '`netstat -tulpn | grep 5432`',
        '`lsof -nP -iTCP:5432 -sTCP:LISTEN`',
        '`curl -I localhost:5432`',
        '`chmod 5432 /etc/hosts`',
      ],
      answer: 1,
      explanation:
        'macOS’s BSD `netstat` does not accept `-tulpn`; `lsof -nP -iTCP:5432 -sTCP:LISTEN` is the standard macOS command (while Linux uses `ss -tulpn`).',
      tags: ['networking-ports', 'macos-linux-diff'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m2-q5',
      prompt:
        'A DNS `A` record maps a domain name to an IPv4 address, and its `TTL` specifies how many seconds resolvers may cache that answer.',
      answer: true,
      explanation:
        'True! `A` records hold IPv4 addresses (whereas `AAAA` holds IPv6 and `CNAME` aliases another hostname), and `TTL` controls cache lifetime.',
      tags: ['dns'],
    },
    {
      kind: 'mcq',
      id: 'p1-m2-q6',
      prompt:
        'Your data extraction script receives `HTTP 429 Too Many Requests` with header `Retry-After: 30`. What is the right engineering response?',
      options: [
        'Immediately spawn 10 more parallel workers to finish faster',
        'Pause for at least 30 seconds and retry using exponential backoff with jitter',
        'Disable TLS certificate checks with `curl -k`',
        'Permanently delete the destination table',
      ],
      answer: 1,
      explanation:
        '`429` signals you exceeded the API’s rate limit. Respecting `Retry-After` and backing off prevents IP bans and recovers cleanly.',
      tags: ['http-status-codes', 'api-ingestion'],
    },
    {
      kind: 'mcq',
      id: 'p1-m2-q7',
      prompt:
        'Which HTTP method is **NOT** idempotent by default, meaning blindly retrying after a network drop can create duplicate records?',
      options: ['GET', 'PUT', 'POST', 'DELETE'],
      answer: 2,
      explanation:
        '`POST` creates a new resource each time it is processed unless the API supports an explicit idempotency key. `GET`, `PUT`, and `DELETE` are defined as idempotent.',
      tags: ['rest-apis', 'idempotency'],
    },
    {
      kind: 'fill',
      id: 'p1-m2-q8',
      prompt:
        'HTTP status code `401` means your request is unauthenticated (missing or invalid token), whereas status code `___` means your identity was accepted but you lack permission for the requested resource.',
      answers: [['403']],
      explanation:
        '`403 Forbidden` indicates an authorization/permission denial for an authenticated caller.',
      tags: ['http-status-codes'],
    },
    {
      kind: 'truefalse',
      id: 'p1-m2-q9',
      prompt:
        'Using `curl -k` in production ingestion scripts is recommended because it speeds up HTTPS downloads by skipping certificate verification.',
      answer: false,
      explanation:
        'False! `curl -k` disables TLS certificate validation, exposing your Bearer tokens and data to Man-in-the-Middle attacks.',
      tags: ['tls-https', 'curl'],
    },
    {
      kind: 'mcq',
      id: 'p1-m2-q10',
      prompt:
        'Why is **cursor pagination** preferred over **offset pagination** when extracting live e-commerce order APIs?',
      options: [
        'Cursor pagination avoids skipping or duplicating records when new rows are inserted during extraction, and stays fast deep into large datasets',
        'Offset pagination cannot return JSON',
        'Cursor pagination works over UDP without TCP',
        'Offset pagination only supports 10 rows total',
      ],
      answer: 0,
      explanation:
        'When rows are inserted or deleted mid-crawl, fixed numeric offsets drift—causing duplicates or gaps. Cursor tokens anchor cleanly to the last seen item.',
      tags: ['pagination', 'rest-apis'],
    },
  ],

  /* ================================================================== */
  /* MODULE 2 ASSIGNMENT                                                 */
  /* ================================================================== */
  assignment: {
    title: 'Assignment: Nightly API Ingestion Incident Triage',
    md: `### Scenario
Northstar Commerce's 02:00 AM API extractor failed while pulling orders and payments from external partners. The on-call engineer dumped the raw HTTP trace log to \`/home/learner/incident/http_access.log\` and also noticed a leaked SSH deploy key (\`/home/learner/incident/deploy_key\`) with unsafe permissions.

Your mission:
1. Isolate every **non-200** line from \`http_access.log\` into \`/home/learner/incident/errors_only.log\`.
2. Separate **authentication failures** (\`401\`) into \`/home/learner/incident/auth_failures.log\` so the security team can rotate the expired token.
3. Separate **transient gateway/rate-limit failures** (\`429\` and \`502\`) into \`/home/learner/incident/transient_failures.log\` for the retry queue.
4. Harden \`/home/learner/incident/deploy_key\` to octal mode \`600\` (\`rw-------\`).`,
    exercise: {
      kind: 'cli',
      id: 'p1-m2-assign-ex',
      title: 'Triage API Failure Logs & Secure Deploy Key',
      difficulty: 'beginner',
      tags: ['http-status-codes', 'cli-grep', 'permissions', 'network-debugging'],
      xp: 100,
      cwd: '/home/learner/incident',
      fs: {
        '/home/learner/incident/http_access.log': [
          '2026-11-16T02:00:01Z GET /v1/orders 200 94ms',
          '2026-11-16T02:00:02Z GET /v1/orders 200 102ms',
          '2026-11-16T02:00:03Z GET /v1/orders 429 18ms',
          '2026-11-16T02:00:04Z GET /v1/payments 401 11ms',
          '2026-11-16T02:00:05Z GET /v1/orders 502 3001ms',
          '2026-11-16T02:00:06Z GET /v1/customers 200 88ms',
          '2026-11-16T02:00:07Z GET /v1/payments 401 14ms',
          '2026-11-16T02:00:08Z GET /v1/orders 200 99ms',
        ].join('\n') + '\n',
        '/home/learner/incident/deploy_key': '-----BEGIN OPENSSH PRIVATE KEY-----\nNORTHSTAR_DEPLOY_KEY\n-----END OPENSSH PRIVATE KEY-----\n',
      },
      prompt: `Work inside \`/home/learner/incident\` to complete all four incident-response steps:

1. Create \`/home/learner/incident/errors_only.log\` containing all lines from \`http_access.log\` that do **NOT** contain \` 200 \` (use \`grep -v\`).
2. Create \`/home/learner/incident/auth_failures.log\` containing all \`401\` lines from \`errors_only.log\`.
3. Create \`/home/learner/incident/transient_failures.log\` containing all \`429\` and \`502\` lines from \`errors_only.log\`.
4. Lock down \`/home/learner/incident/deploy_key\` to mode \`600\` (\`rw-------\`) and print the total number of error lines in \`errors_only.log\` using \`wc -l\`.`,
      starter: `# Triage http_access.log and harden deploy_key below
`,
      hints: [
        'Use `grep -v " 200 " http_access.log > errors_only.log` to exclude healthy 200 OK lines.',
        'Extract 401 auth errors with `grep " 401 " errors_only.log > auth_failures.log`.',
        'Collect both 429 and 502 errors with `grep " 429 " errors_only.log > transient_failures.log` followed by `grep " 502 " errors_only.log >> transient_failures.log`.',
        'Finish with `chmod 600 deploy_key` and `wc -l errors_only.log`.',
      ],
      solution: `grep -v " 200 " http_access.log > errors_only.log
grep " 401 " errors_only.log > auth_failures.log
grep " 429 " errors_only.log > transient_failures.log
grep " 502 " errors_only.log >> transient_failures.log
chmod 600 deploy_key
wc -l errors_only.log`,
      solutionExplanation: `Using \`grep -v\` strips out noisy \`200 OK\` traffic so you focus strictly on the 4 failing requests. Separating \`401\` (token expired—must fail fast and rotate secret) from \`429\`/\`502\` (rate limit and bad gateway—safe to retry with backoff) reflects real-world API operations, and \`chmod 600\` prevents OpenSSH from rejecting the private deploy key.`,
      checks: [
        { type: 'fileExists', name: 'errors_only.log created', path: '/home/learner/incident/errors_only.log' },
        {
          type: 'fileContains',
          name: 'errors_only.log includes 429 error',
          path: '/home/learner/incident/errors_only.log',
          text: ' 429 ',
        },
        {
          type: 'fileContains',
          name: 'errors_only.log includes 502 error',
          path: '/home/learner/incident/errors_only.log',
          text: ' 502 ',
        },
        { type: 'fileExists', name: 'auth_failures.log created', path: '/home/learner/incident/auth_failures.log' },
        {
          type: 'fileContains',
          name: 'auth_failures.log captures /v1/payments 401',
          path: '/home/learner/incident/auth_failures.log',
          text: '/v1/payments 401',
        },
        {
          type: 'fileExists',
          name: 'transient_failures.log created',
          path: '/home/learner/incident/transient_failures.log',
        },
        {
          type: 'fileContains',
          name: 'transient_failures.log captures 429 and 502',
          path: '/home/learner/incident/transient_failures.log',
          text: ' 502 ',
        },
        { type: 'mode', name: 'deploy_key locked down to rw------- (600)', path: '/home/learner/incident/deploy_key', mode: 'rw-------' },
        { type: 'outputContains', name: 'wc -l printed 4 error lines', text: '4' },
      ],
    },
  },
};
