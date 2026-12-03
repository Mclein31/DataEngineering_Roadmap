# Local & Cloud Setup Guide

This guide covers setting up the tools needed for **`local`**, **`container`**, and **`cloud`** lessons and projects in the Data Engineering Academy (see [`EXECUTION_TIERS.md`](./EXECUTION_TIERS.md)).

All commands are written for both primary study machines:

- **macOS (Apple Silicon)** — e.g., MacBook Air M5 (16 GB RAM)
- **Linux (Debian / Ubuntu-based)** — e.g., Ryzen 3 3250U (8 GB RAM), with brief notes for **Fedora** and **Arch Linux**

> **8 GB Linux laptop tip:** Never run Spark, Kafka, and Airflow at the same time on an 8 GB machine. Close unused browser tabs/containers between modules, and prefer DuckDB / Redpanda / `airflow standalone` over multi-container Compose stacks.

---

## 1. Python 3.12 + `uv`

[`uv`](https://docs.astral.sh/uv/) is an extremely fast Python package and environment manager that installs standalone Python 3.12 builds without interfering with your system Python.

### macOS (Apple Silicon)

```bash
# Official standalone installer (recommended)
curl -LsSf https://astral.sh/uv/install.sh | sh

# Or via Homebrew
brew install uv
```

### Linux (Debian / Ubuntu / Fedora / Arch)

```bash
# Official standalone installer (works across Ubuntu, Debian, Fedora, Arch)
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Restart your shell (or run `source ~/.local/bin/env` / `source ~/.zshrc` / `source ~/.bashrc`), then install Python 3.12 and verify:

```bash
uv --version
uv python install 3.12
uv python pin 3.12

# Create and activate a project virtual environment
uv venv .venv --python 3.12
source .venv/bin/activate
python --version   # Python 3.12.x
```

**Official docs:**
- [uv Installation](https://docs.astral.sh/uv/getting-started/installation/)
- [uv Installing Python](https://docs.astral.sh/uv/guides/install-python/)

---

## 2. PostgreSQL 17 + `psql`

### macOS (Apple Silicon)

Choose **Postgres.app** (easiest GUI menu-bar server) or **Homebrew**.

**Option A: Postgres.app**
1. Download from [postgresapp.com](https://postgresapp.com/) and drag **Postgres.app** into `/Applications`.
2. Open it and click **Initialize** for **PostgreSQL 17**.
3. Add its CLI tools (`psql`, `pg_dump`) to your `PATH`:

```bash
sudo mkdir -p /etc/paths.d && echo /Applications/Postgres.app/Contents/Versions/latest/bin | sudo tee /etc/paths.d/postgresapp
```

**Option B: Homebrew**

```bash
brew install postgresql@17
echo 'export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc

brew services start postgresql@17
psql --version
psql postgres
```

### Linux (Debian / Ubuntu — Official PGDG Repository)

Default distro repositories often ship older PostgreSQL versions. Use the official PostgreSQL Global Development Group (PGDG) repository to get **PostgreSQL 17**:

```bash
sudo apt-get update
sudo apt-get install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh

sudo apt-get update
sudo apt-get install -y postgresql-17

# Verify service & client
sudo systemctl status postgresql
psql --version
sudo -u postgres psql
```

* **Fedora:** `sudo dnf install -y https://download.postgresql.org/pub/repos/yum/reporpms/F-$(rpm -E %fedora)-x86_64/pgdg-fedora-repo-latest.noarch.rpm && sudo dnf install -y postgresql17-server && sudo /usr/pgsql-17/bin/postgresql-17-setup initdb && sudo systemctl enable --now postgresql-17`
* **Arch Linux:** `sudo pacman -S postgresql` (check version in Arch `extra`, initialize with `sudo -iu postgres initdb -D /var/lib/postgres/data`, then `sudo systemctl enable --now postgresql`).

**Official docs:**
- [PostgreSQL Ubuntu Downloads (PGDG)](https://www.postgresql.org/download/linux/ubuntu/)
- [PostgreSQL macOS Downloads](https://www.postgresql.org/download/macosx/)
- [Postgres.app](https://postgresapp.com/)

---

## 3. Docker & Compose

### macOS (Apple Silicon)

**OrbStack** or **Colima** are strongly recommended over Docker Desktop because they use far less idle RAM and battery on Apple Silicon.

**Option A: OrbStack (dynamic memory, fastest)**

```bash
brew install --cask orbstack
open -a OrbStack

# Cap memory (MiB) if needed; e.g., 6 GB on a 16 GB Mac
orb config set memory_mib 6144
docker version
docker compose version
```

**Option B: Colima (open-source, Lima-based)**

```bash
brew install colima docker docker-compose

# Allocate 4 CPUs and 4 GB RAM (adjust up to 6–8 GB for Airflow Compose)
colima start --cpu 4 --memory 4
docker version
```

**Option C: Docker Desktop**
- Download from [docs.docker.com/desktop/install/mac-install/](https://docs.docker.com/desktop/install/mac-install/).
- Open **Settings → Resources** and set **Memory limit** to **4–6 GB** (raise to **6–8 GB** only when running Airflow Compose).

### Linux (Debian / Ubuntu)

**Option A: Official Docker Engine + Compose Plugin (recommended)**

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
# Log out and back in, then verify:
docker run --rm hello-world
docker compose version
```

*(On Debian, replace `/linux/ubuntu` with `/linux/debian` and `VERSION_CODENAME`. On Ubuntu 24.04+, `sudo apt-get install -y docker.io docker-compose-v2` is a quick distro-packaged alternative, though the official Docker repo receives newer releases.)*

**Rootless Docker notes (optional security hardening on Linux):**
1. Install prerequisites: `sudo apt-get install -y uidmap dbus-user-daemon`.
2. Disable the system daemon if you only want rootless: `sudo systemctl disable --now docker.service docker.socket`.
3. Run `dockerd-rootless-setuptool.sh install` as your regular user and export `DOCKER_HOST=unix://$XDG_RUNTIME_DIR/docker.sock`.
4. Caveats: binding ports `< 1024` is disallowed by default, `overlay2` requires kernel ≥ 5.11, and `/var/run/docker.sock` mounts (like LocalStack Lambda execution) must instead mount `$XDG_RUNTIME_DIR/docker.sock`.

* **Fedora:** Add Docker CE repo via `dnf config-manager` and install `docker-ce docker-ce-cli containerd.io docker-compose-plugin` (`https://docs.docker.com/engine/install/fedora/`).
* **Arch Linux:** `sudo pacman -S docker docker-compose && sudo systemctl enable --now docker`.

**8 GB Linux laptop rule:** Stop idle containers after finishing an exercise (`docker compose down`) and prune unused images periodically (`docker system prune`).

**Official docs:**
- [Docker Engine on Ubuntu](https://docs.docker.com/engine/install/ubuntu/)
- [Docker Rootless Mode](https://docs.docker.com/engine/security/rootless/)
- [OrbStack Docs](https://docs.orbstack.dev/) & [OrbStack Settings](https://docs.orbstack.dev/settings)
- [Colima](https://github.com/abiosoft/colima)

---

## 4. Java 17 + PySpark (Local Mode)

Apache Spark 4.0 requires **Java 17** (or Java 21) and drops Java 8/11 support.

### macOS (Apple Silicon)

```bash
brew install --cask temurin@17
echo 'export JAVA_HOME=$(/usr/libexec/java_home -v 17)' >> ~/.zshrc
source ~/.zshrc
java -version
```

### Linux (Debian / Ubuntu)

```bash
sudo apt-get update
sudo apt-get install -y openjdk-17-jdk
echo 'export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64' >> ~/.bashrc
source ~/.bashrc
java -version
```

* **Fedora:** `sudo dnf install -y java-17-openjdk-devel`
* **Arch Linux:** `sudo pacman -S jdk17-openjdk`

### Installing PySpark in a `uv` venv

```bash
uv venv spark-env --python 3.12
source spark-env/bin/activate
uv pip install pyspark
```

### Memory Settings for an 8 GB Machine (`local[2]`)

When running in client/local mode, `spark.driver.memory` **must** be set before the JVM starts (via `SparkSession.builder` before `getOrCreate()`, `spark-submit --driver-memory 2g`, or `conf/spark-defaults.conf`), not after initialization:

```python
from pyspark.sql import SparkSession

spark = (
    SparkSession.builder
    .master("local[2]")
    .appName("academy-local")
    .config("spark.driver.memory", "2g")
    .config("spark.sql.shuffle.partitions", "4")
    .getOrCreate()
)
```

Or via CLI:

```bash
spark-submit --master "local[2]" --driver-memory 2g your_job.py
```

On the 16 GB MacBook Air M5, you can bump to `local[4]` and `spark.driver.memory=4g` when processing larger Parquet benchmarks.

**Official docs:**
- [PySpark Installation](https://spark.apache.org/docs/latest/api/python/getting_started/install.html)
- [Spark Configuration (`spark.driver.memory`)](https://spark.apache.org/docs/latest/configuration.html)
- [Eclipse Temurin (Adoptium)](https://adoptium.net/)

---

## 5. Apache Kafka 4.x KRaft Single Node (and Redpanda)

Apache Kafka 4.0 removed ZooKeeper completely; **KRaft** is mandatory. For local exercises, run a single container in combined `broker,controller` mode with a capped JVM heap (`KAFKA_HEAP_OPTS`) so it runs comfortably on 8 GB RAM.

### Option A: Official `apache/kafka:4.0.0` (512 MB heap cap)

```bash
docker run -d \
  --name kafka-kraft \
  -p 9092:9092 \
  -e KAFKA_HEAP_OPTS="-Xmx512m -Xms512m" \
  -e KAFKA_NODE_ID=0 \
  -e KAFKA_PROCESS_ROLES=broker,controller \
  -e KAFKA_LISTENERS=PLAINTEXT://0.0.0.0:9092,CONTROLLER://0.0.0.0:9093 \
  -e KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://localhost:9092 \
  -e KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER \
  -e KAFKA_CONTROLLER_QUORUM_VOTERS=0@localhost:9093 \
  -e KAFKA_INTER_BROKER_LISTENER_NAME=PLAINTEXT \
  -e KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=PLAINTEXT:PLAINTEXT,CONTROLLER:PLAINTEXT \
  -e KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_MIN_ISR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR=1 \
  -e CLUSTER_ID=Mk3OEYBSD34-XT2W4-2w3g \
  apache/kafka:4.0.0
```

Verify topics & produce/consume:

```bash
docker exec -it kafka-kraft /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server localhost:9092 --create --topic events --partitions 1 --replication-factor 1
docker exec -it kafka-kraft /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server localhost:9092 --list
```

Stop and clean up when done: `docker rm -f kafka-kraft`.

### Option B: Redpanda (Lighter C++ Kafka-Compatible Alternative)

Redpanda speaks the Kafka wire protocol without a JVM and includes a built-in Schema Registry on port `18081`. On an 8 GB laptop, cap its CPU shards and memory with `--mode dev-container`:

```bash
docker run -d \
  --name redpanda-dev \
  -p 18081:18081 \
  -p 18082:18082 \
  -p 19092:19092 \
  -p 19644:9644 \
  docker.redpanda.com/redpandadata/redpanda:latest \
  redpanda start \
  --mode=dev-container \
  --smp=1 \
  --memory=512M \
  --kafka-addr=internal://0.0.0.0:9092,external://0.0.0.0:19092 \
  --advertise-kafka-addr=internal://redpanda-dev:9092,external://localhost:19092 \
  --pandaproxy-addr=internal://0.0.0.0:8082,external://0.0.0.0:18082 \
  --advertise-pandaproxy-addr=internal://redpanda-dev:8082,external://localhost:18082 \
  --schema-registry-addr=internal://0.0.0.0:8081,external://0.0.0.0:18081 \
  --rpc-addr=redpanda-dev:33145 \
  --advertise-rpc-addr=redpanda-dev:33145
```

Test with `rpk`: `docker exec -it redpanda-dev rpk topic create events`.

**Official docs:**
- [Apache Kafka Quickstart](https://kafka.apache.org/documentation/#quickstart)
- [`apache/kafka` Docker Hub](https://hub.docker.com/r/apache/kafka)
- [Redpanda Docker Quickstart](https://docs.redpanda.com/current/get-started/quick-start/)

---

## 6. Apache Airflow 3

> **Memory warning:** The official Airflow 3 Docker Compose stack runs PostgreSQL, Redis, API Server, Scheduler, DAG Processor, Triggerer, and Celery Worker containers and requires **at least 4 GB of RAM allocated to Docker (8 GB recommended)**. On the **8 GB Ryzen 3 Linux laptop**, use the **lightweight venv `airflow standalone`** path below instead of Docker Compose.

### Lightweight Path: `airflow standalone` in a Python 3.12 `uv` venv (Recommended for 8 GB RAM)

Always install Airflow with its official **constraints file** matching your Python minor version:

```bash
uv venv airflow-env --python 3.12
source airflow-env/bin/activate

AIRFLOW_VERSION=3.4.0   # current stable on 2026-12-03; check the release notes for newer
PYTHON_VERSION="$(python -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')"
CONSTRAINT_URL="https://raw.githubusercontent.com/apache/airflow/constraints-${AIRFLOW_VERSION}/constraints-${PYTHON_VERSION}.txt"

uv pip install "apache-airflow==${AIRFLOW_VERSION}" --constraint "${CONSTRAINT_URL}"

# Start scheduler + DAG processor + triggerer + API server on SQLite
export AIRFLOW_HOME="$PWD/airflow_home"
airflow standalone
```

In Airflow 3, `airflow standalone` auto-generates an admin password instead of using `admin/admin`. Read it from:

```bash
cat "${AIRFLOW_HOME}/simple_auth_manager_passwords.json.generated"
```

Then open `http://localhost:8080`.

### Container Path: Official Docker Compose (16 GB Mac / ≥ 6 GB allocated to Docker)

Requires **Docker Compose v2.14.0+**:

```bash
mkdir -p airflow-docker && cd airflow-docker
curl -LfO 'https://airflow.apache.org/docs/apache-airflow/stable/docker-compose.yaml'
mkdir -p ./dags ./logs ./plugins ./config
echo -e "AIRFLOW_UID=$(id -u)" > .env

docker compose up airflow-init
docker compose up -d
```

Shut down cleanly when finished: `docker compose down`.

**Official docs:**
- [Airflow Quick Start (`airflow standalone`)](https://airflow.apache.org/docs/apache-airflow/stable/start.html)
- [Airflow Docker Compose Guide](https://airflow.apache.org/docs/apache-airflow/stable/howto/docker-compose/index.html)

---

## 7. `dbt-core` with `dbt-duckdb` & `dbt-postgres`

`dbt-duckdb` runs transformations directly in-process against local Parquet/CSV/DuckDB files with **zero background servers**—ideal on an 8 GB machine. `dbt-postgres` connects to your local PostgreSQL 17 server.

```bash
uv venv dbt-env --python 3.12
source dbt-env/bin/activate

# Install dbt-core + DuckDB adapter + Postgres adapter
uv pip install dbt-core dbt-duckdb dbt-postgres

dbt --version
```

Initialize a sample project with `dbt init my_warehouse` and configure `~/.dbt/profiles.yml` for `duckdb` or `postgres`.

**Official docs:**
- [Install dbt Core with pip](https://docs.getdbt.com/docs/core/pip-install)
- [`dbt-duckdb` adapter](https://github.com/duckdb/dbt-duckdb)

---

## 8. OpenTofu & Terraform

Both tools speak HCL and work with LocalStack/AWS/GCP providers. **OpenTofu** is open-source (MPL-2.0) and a drop-in `tofu` CLI replacement for `terraform`.

### OpenTofu

**macOS:**

```bash
brew update && brew install opentofu
tofu -version
```

**Linux (Debian / Ubuntu):**

```bash
curl --proto '=https' --tlsv1.2 -fsSL https://get.opentofu.org/install-opentofu.sh -o install-opentofu.sh
chmod +x install-opentofu.sh
sudo ./install-opentofu.sh --install-method deb
rm -f install-opentofu.sh
tofu -version
```

* **Fedora:** `sudo dnf install -y opentofu` (via official installer `--install-method rpm`)
* **Arch Linux:** `sudo pacman -S opentofu`

### Terraform

**macOS:**

```bash
brew tap hashicorp/tap
brew install hashicorp/tap/terraform
terraform -version
```

**Linux (Debian / Ubuntu — HashiCorp apt repo):**

```bash
sudo apt-get update && sudo apt-get install -y gpg wget lsb-release
wget -O- https://apt.releases.hashicorp.com/gpg | sudo gpg --dearmor -o /usr/share/keyrings/hashicorp-archive-keyring.gpg
gpg --no-default-keyring --keyring /usr/share/keyrings/hashicorp-archive-keyring.gpg --fingerprint
# Expected fingerprint: D55C 0D1A C78A 8D81 26CB 631C FC9C A96A CA02 6560

echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/hashicorp-archive-keyring.gpg] https://apt.releases.hashicorp.com $(lsb_release -cs) main" | \
  sudo tee /etc/apt/sources.list.d/hashicorp.list

sudo apt-get update && sudo apt-get install -y terraform
terraform -version
```

* **Fedora:** HashiCorp RPM repo (`https://rpm.releases.hashicorp.com/fedora/hashicorp.repo`) → `sudo dnf install -y terraform`
* **Arch Linux:** `sudo pacman -S terraform`

**Official docs:**
- [OpenTofu Installation](https://opentofu.org/docs/intro/install/)
- [Terraform Installation](https://developer.hashicorp.com/terraform/install)

---

## 9. Local S3: RustFS (default), LocalStack, and `awscli`

Practise S3 and AWS-API patterns locally with **zero cloud cost**. The academy uses **one** local S3 store for hands-on work: **RustFS 1.0.7** (Apache-2.0, one container, about 30 MB RAM idle). Use **LocalStack** only when a lesson needs other AWS APIs (IAM, STS, SQS, Lambda, Glue, KMS, Terraform's AWS provider). MinIO's community edition is archived and ships source only (no prebuilt images or binaries), so no lesson uses it; see [`research/STORAGE_STATUS.md`](../research/STORAGE_STATUS.md) for the dated facts and the reasoning.

### Install AWS CLI v2

**macOS:**

```bash
brew install awscli
aws --version
```

**Linux (x86_64):**

```bash
sudo apt-get update && sudo apt-get install -y curl unzip
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscliv2.zip
unzip -q /tmp/awscliv2.zip -d /tmp
sudo /tmp/aws/install
rm -rf /tmp/aws /tmp/awscliv2.zip
aws --version
```

### Run LocalStack (Unified Port `4566`)

```bash
docker run -d \
  --name localstack \
  -p 4566:4566 \
  -e SERVICES=s3,sqs,iam,sts,lambda \
  -e LOCALSTACK_AUTH_TOKEN="$LOCALSTACK_AUTH_TOKEN" \
  -v /var/run/docker.sock:/var/run/docker.sock \
  localstack/localstack
```

Current LocalStack images need a free account token (`LOCALSTACK_AUTH_TOKEN`, from the [LocalStack auth-token page](https://docs.localstack.cloud/getting-started/auth-token/)). RustFS below needs no account and no token.

Configure dummy credentials and test S3:

```bash
export AWS_ACCESS_KEY_ID=test
export AWS_SECRET_ACCESS_KEY=test
export AWS_DEFAULT_REGION=us-east-1

aws --endpoint-url=http://localhost:4566 s3 mb s3://de-bronze
aws --endpoint-url=http://localhost:4566 s3 ls
```

*(Optional helper: `uv pip install awscli-local` provides `awslocal s3 ls` without typing `--endpoint-url`.)*

### Run RustFS (S3 API + Web Console)

RustFS is the academy's default local S3. Save this as `compose.yaml` in an empty folder (the image is a multi-arch build, so the same file runs on the Apple Silicon Mac and on the 8 GB Ryzen laptop):

```yaml
services:
  rustfs:
    image: rustfs/rustfs:1.0.7        # pinned; amd64 + arm64 verified on Docker Hub, 2026-12-03
    container_name: rustfs
    mem_limit: 384m                   # idle use is about 30 MB; this is a safety cap
    ports:
      - "127.0.0.1:9000:9000"         # S3 API
      - "127.0.0.1:9001:9001"         # web console
    environment:
      RUSTFS_VOLUMES: /data
      RUSTFS_ADDRESS: 0.0.0.0:9000
      RUSTFS_CONSOLE_ENABLE: "true"
      RUSTFS_CONSOLE_ADDRESS: 0.0.0.0:9001
      RUSTFS_ACCESS_KEY: rustfsadmin  # practice credentials only
      RUSTFS_SECRET_KEY: rustfsadmin
    volumes:
      - rustfs_data:/data             # named volume: the image fixes its ownership (uid 10001)
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:9000/health/ready"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 20s

volumes:
  rustfs_data:
```

```bash
docker compose up -d
docker compose ps            # wait for (healthy)
```

- **S3 API endpoint:** `http://localhost:9000` (use **path-style** addressing)
- **Web console:** `http://localhost:9001/rustfs/console/` (`rustfsadmin` / `rustfsadmin`; the bare `/` path answers 403, which is normal)
- **Region:** use `us-east-1` in every client; RustFS does not check it.

Test with `aws`:

```bash
export AWS_ACCESS_KEY_ID=rustfsadmin AWS_SECRET_ACCESS_KEY=rustfsadmin AWS_DEFAULT_REGION=us-east-1
aws --endpoint-url http://localhost:9000 s3 mb s3://lakehouse-dev
aws --endpoint-url http://localhost:9000 s3 ls
```

If you bind-mount a host folder instead of the named volume, run `sudo chown -R 10001:10001 <folder>` first, because the container runs as user `rustfs` (10001), not root. Tear down with `docker compose down -v` (drops the data).

**Client settings that match RustFS** (the same four values everywhere: endpoint, credentials, region, path-style):

| Client | Settings |
|---|---|
| boto3 | `boto3.client("s3", endpoint_url="http://localhost:9000", aws_access_key_id="rustfsadmin", aws_secret_access_key="rustfsadmin", region_name="us-east-1", config=Config(s3={"addressing_style": "path"}))` |
| s3fs / fsspec | `S3FileSystem(key="rustfsadmin", secret="rustfsadmin", client_kwargs={"endpoint_url": "http://localhost:9000", "region_name": "us-east-1"}, config_kwargs={"s3": {"addressing_style": "path"}})` |
| DuckDB | `CREATE SECRET (TYPE s3, KEY_ID 'rustfsadmin', SECRET 'rustfsadmin', ENDPOINT 'localhost:9000', URL_STYLE 'path', USE_SSL false, REGION 'us-east-1');` (no `http://` in `ENDPOINT`) |
| PyIceberg | `s3.endpoint=http://localhost:9000`, `s3.access-key-id`, `s3.secret-access-key`, `s3.path-style-access=true`, `s3.region=us-east-1` |
| Spark (S3A) | `spark.hadoop.fs.s3a.endpoint=http://localhost:9000`, `fs.s3a.path.style.access=true`, `fs.s3a.connection.ssl.enabled=false`, `fs.s3a.access.key`, `fs.s3a.secret.key` |
| dbt-duckdb | in `profiles.yml`: `extensions: [httpfs, parquet]` and `secrets: [{type: s3, key_id: rustfsadmin, secret: rustfsadmin, endpoint: "localhost:9000", url_style: path, use_ssl: "false", region: us-east-1}]` (every key becomes a DuckDB secret option) |

**Status of the alternatives (checked 2026-12-03):** MinIO community edition is archived and unmaintained; Garage is AGPL-3.0 and has no bucket versioning; SeaweedFS is Apache-2.0 and capable, but a broader system (file store, Iceberg tables) than these lessons need. Details and sources are in [`research/STORAGE_STATUS.md`](../research/STORAGE_STATUS.md).

**Official docs:**
- [AWS CLI Installation](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
- [LocalStack Installation](https://docs.localstack.cloud/getting-started/installation/)
- [RustFS Docker installation](https://docs.rustfs.com/installation/docker/)
- [RustFS on GitHub (releases, S3 compatibility matrix)](https://github.com/rustfs/rustfs)

---

## 10. Cloud Sandboxes, Free Tiers & Cost Guardrails

Only use real cloud accounts for the specific `cloud`-tier exercises in Phase 6+ and certification labs—and **always** set up billing alarms before provisioning resources.

### BigQuery Sandbox (Free, No Credit Card Required)

1. Sign in to the [Google Cloud Console](https://console.cloud.google.com/) and create a new project **without** linking a billing account.
2. Open **BigQuery** — the **Sandbox** banner activates automatically.
3. **Free quotas:** **10 GiB** active storage and **1 TiB/month** of processed query data.
4. **Sandbox limits to know:** tables expire automatically after **60 days**; DML (`INSERT`/`UPDATE`/`DELETE`), streaming inserts, and BigQuery Data Transfer Service are disabled until a billing account is linked.

**Official docs:** [BigQuery Sandbox](https://cloud.google.com/bigquery/docs/sandbox)

### AWS Free Tier + USD 1.00 Budget Alarm + Teardown Checklist

Before touching AWS services:

1. **Do not use the root account for daily work.** Enable MFA on the root account, create an IAM user (or IAM Identity Center user) with least privilege, and enable **IAM user access to billing information** in Account Settings.
2. **Verify automatic Free Tier alerts:** AWS automatically enables Free Tier usage alerts at 85% of free limits—confirm your billing email under **Billing and Cost Management → Billing preferences**.
3. **Create a USD 1.00 Zero-Surprise Budget Alarm:**
   - Open **AWS Budgets → Create a budget → Customize (advanced) → Cost budget**.
   - Name: `academy-1usd-cap`, Period: **Monthly**, Budgeted amount: **`1.00` USD**.
   - Add three alert thresholds:
     - **50% of actual** (`$0.50`) → email alert
     - **80% of actual** (`$0.80`) → email alert
     - **100% of forecasted** (`$1.00`) → email alert
4. **End-of-session AWS teardown checklist** (run after every cloud lab):
   - [ ] Stop/terminate any EC2 instances and delete unattached EBS volumes / Elastic IPs.
   - [ ] Delete NAT Gateways (billed per hour even when idle!).
   - [ ] Delete Redshift, RDS, EMR Serverless applications, or Glue dev endpoints.
   - [ ] Empty and delete temporary S3 buckets (`aws s3 rb s3://bucket --force`) or configure 7-day lifecycle expiration.
   - [ ] Run `tofu destroy` / `terraform destroy` for any IaC-managed lab stack and check **AWS Cost Explorer** the next morning.

**Official docs:**
- [Tracking Your AWS Free Tier Usage](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/tracking-free-tier.html)
- [Managing Costs with AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)

### GCP Billing Budget Alerts (If You Link a Card Later)

If you upgrade beyond BigQuery Sandbox (or use the $300 new-customer free trial credits):

1. Open **Google Cloud Console → Billing → Budgets & alerts → Create budget**.
2. Scope to your study project, set **Amount** to **`$5.00`** (or **`$1.00`** after trial credits expire).
3. Configure threshold rules on **Actual** and **Forecasted** spend at **50%**, **90%**, and **100%**, and verify email notifications are enabled.
4. **Important:** GCP budget alerts **notify only**—they do **not** automatically stop billable resources unless you wire a Cloud Function to the budget's Pub/Sub topic. Always delete Cloud Composer environments, Dataproc clusters, and Cloud SQL instances as soon as you finish a lab.

**Official docs:** [Create, edit, or delete GCP budgets and budget alerts](https://cloud.google.com/billing/docs/how-to/budgets)

---

## 11. Using the Academy offline (browser)

The Academy needs no server after the first load. To have **everything** available without a connection (the app, the SQL engine, Python with the packages the exercises use, and diagram rendering), do this once per browser profile on each machine:

1. Build and serve the production app (the dev server does not register the offline worker): `cd academy && npm run build && npm run preview`, then open `http://127.0.0.1:4173` (the preview server is pinned to that address; see Persistent storage below for why not `localhost`), or open your hosted HTTPS copy. Both `127.0.0.1` and `localhost` count as secure contexts.
2. Open it once while online and reload once, so the offline worker is in control of the page.
3. Go to **Profile → Settings → Offline use** and click **Make available offline**. Read the file list and sizes, then **Download**. On the 2026-12-03 build this is about 59 MB over the network and about 205–211 MB on disk (browsers store the compressed Python files uncompressed).
4. Wait for **Ready offline (… MB, checked …)**. If files fail, use **Retry**; downloaded files are kept.
5. To test: turn the network off (Wi-Fi off, or DevTools → Network → Offline), reload, then open a Phase 2 pandas exercise and a lesson with a diagram.

Notes:

- **Free space.** The panel checks `navigator.storage.estimate()` first and refuses to start if the upper bound does not fit. On the 8 GB Linux laptop make sure the profile's disk has about 300 MB free.
- **Persistent storage (Profile → Settings → Storage protection).** Your progress (IndexedDB) and the offline files (Cache Storage) share this site's storage. The panel shows the real `navigator.storage.persisted()` answer. If it is false it lists the steps for your browser, has an **Ask the browser again** button (calls `persist()` and shows the answer), and an **Export progress now** button, because a browser that is not persistent may delete the whole site's data when the disk runs low (MDN: least recently used site first). Rules as read from official sources and the Chromium source on 2026-12-03:
  - **Chrome, Edge, Brave (Chromium):** no prompt; `persist()` silently says yes or no. Yes when the site is an installed app, bookmarked, or has medium site engagement (default 15 points, at most 15 added per day, so about a day of regular use) or notifications allowed. The Chromium code keys all of this by registrable domain or IP address and counts installed apps only on **https** sites. Observed in headed Chrome for Testing 159 and Chrome 155: `http://localhost:4173` stays `false` even with the app installed and engagement forced to the maximum (a bare `localhost` has no registrable domain); `http://127.0.0.1:4173` stays `false` after installing the app, and becomes `true` once engagement passes the medium threshold (forced to 100 through `chrome://site-engagement`), and is still `true` after a restart. **So for the daily machines: serve with `npm run preview -- --host 127.0.0.1`, open `http://127.0.0.1:4173` instead of `localhost`, use it for a day, then press Ask the browser again.** Progress is per address: Export on the old one, Import on the new one. Bookmarking and installing over https follow from the source code and were not observed.
  - **Firefox:** `persist()` shows a popup asking you; choose Allow. Firefox on the desktop cannot install web apps without an extension (MDN).
  - **Safari:** no prompt; WebKit grants by heuristics such as being opened as a Home Screen web app (macOS Sonoma 14+: File → Add to Dock). Separately, Safari deletes a site's script-written storage (IndexedDB, localStorage, service-worker caches) after **7 days of Safari use without interacting with the site**; WebKit documents an exemption for Home Screen web apps only and lists none for localhost, so treat `http://localhost:4173` in Safari as covered and export a backup at least weekly. A web app keeps its own data separate from Safari: export first, import inside it. Not tested here (no Safari run).
  - If it is not granted, the browser may clear the files when the disk is low; the panel then shows *incomplete* and **Repair** downloads only what is missing. Progress is not recoverable that way: keep an exported file.
- **After an update.** A new build changes the hashed file names, so the panel shows *out of date*; **Update offline files** downloads only the new files and removes the old app files.
- **Private windows** keep little or no storage; use a normal profile.
- **Remove offline files** frees the space again (progress and notes are unaffected).
