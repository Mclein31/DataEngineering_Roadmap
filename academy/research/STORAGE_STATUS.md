# Local object storage: status, decision and consistency pass

Checked on **2026-12-03** (every URL below returned HTTP 200 on that day). Re-verify with the other dated items in `.brain/TODO.md`.

## 1. Decision

**The academy's one local S3 store is RustFS, pinned to `rustfs/rustfs:1.0.7`.** Every lesson, project and setup doc that needs S3-compatible storage on a laptop uses it. LocalStack stays, but only where a lesson needs other AWS APIs (IAM, STS, SQS, Lambda, Glue, KMS, Terraform's AWS provider).

MinIO is not used for hands-on work, but it is not hidden either: Phase 6 (`p6/m1-cloud-fundamentals.ts`, "Critical 2026 Ecosystem Changes") states its real status with the date, and `p4/m3-l3` says one line about it. Learners will meet MinIO clusters at work; the lesson says so.

Why RustFS and not the alternatives:

| Need | RustFS 1.0.7 | MinIO community | Garage | SeaweedFS |
|---|---|---|---|---|
| Still obtainable as a ready image | Yes, `rustfs/rustfs` on Docker Hub, amd64 + arm64 | No: `minio/minio` and `minio/mc` return "object not found" on Docker Hub; GitHub releases carry no assets | Yes, `dxflrs/garage`, amd64 + arm64 (+ 386, arm) | Yes, `chrislusf/seaweedfs`, amd64 + arm64 |
| Maintained | Releases every 1-2 weeks (1.0.5 on 2026-11-10, 1.0.6 on 2026-11-15, 1.0.7 on 2026-11-26) | No: repository archived | Yes (images built on 2026-12-03) | Yes (4.56 on 2026-11-30) |
| License | Apache-2.0 | AGPL-3.0 | AGPL-3.0 | Apache-2.0 |
| Versioning, multipart, presigned URLs, event notifications | All four, tested below | n/a | Multipart and presigned URLs yes; **no bucket versioning**; no bucket policies | Yes (broad S3 API), but a larger system |
| Footprint for an 8 GB laptop | About 30 MB RAM idle, one container | n/a | Small | `weed mini` runs master, volume, filer, S3, WebDAV, Iceberg catalog and admin UI in one process; more than the lessons need |

RustFS is the only option that is permissively licensed, maintained, one container, multi-arch and covers the versioning drills. Garage cannot run the versioning exercises. SeaweedFS is a good product, but its filer, volume servers and extra services add concepts the lessons do not teach.

Caveat to keep honest: RustFS is young (the 1.0 line is weeks old and the README still labels S3 Tables and MinIO on-disk compatibility as "Preview"). The lessons only use the core S3 API, which the README lists as available and CI-gated. Pin the tag, and re-check this file before bumping it.

## 2. Facts and sources

### MinIO
- GitHub repository `minio/minio` is **archived** (GitHub API: `archived: true`, last push 2026-04-24). Its README opens with: "THIS REPOSITORY IS NO LONGER MAINTAINED", and points to **AIStor Free** (standalone, free licence) and **AIStor Enterprise** (distributed, commercial). Source: <https://github.com/minio/minio>, raw README <https://raw.githubusercontent.com/minio/minio/master/README.md>.
- The README also says the community edition is **distributed as source code only**, with no pre-compiled binaries; historical binaries remain at `dl.min.io` "for reference but no longer maintained".
- Last release: `RELEASE.2025-10-15T17-29-55Z` (published 2025-10-16, title "Security/CVE"), **zero release assets**. Source: <https://github.com/minio/minio/releases>.
- Docker Hub: `hub.docker.com/v2/repositories/minio/minio/tags` and `.../minio/mc/tags` answer `{"message":"object not found"}`. The earlier academy text pinned `minio/minio:RELEASE.2025-02-07T23-21-09Z` and `minio/minio:latest`; neither can be pulled from Docker Hub any more. (Quay.io tags were not checked: its API requires authentication.)
- Docs site: <https://docs.min.io> and <https://blog.min.io> load; the vendor's download page is <https://www.min.io/download> (AIStor). The word "maintenance mode" is not used in the README: the accurate term is **archived, source-only, unmaintained**.
- Licence: AGPL-3.0 (GitHub API), with the README's own warning that using it in an application stack needs validation against AGPLv3 obligations.

### RustFS
- Repo <https://github.com/rustfs/rustfs>: Apache-2.0, not archived, last push 2026-12-03. Releases (GitHub API): 1.0.5 (2026-11-10), 1.0.6 (2026-11-15), 1.0.7 (2026-11-26), none flagged pre-release.
- README feature table (CI-gated "Available"): S3 core features, versioning, S3 Select, event notifications, bucket replication, KMS, distributed mode. "Preview": S3 Tables (Iceberg REST) and MinIO on-disk compatibility.
- Docker Hub <https://hub.docker.com/r/rustfs/rustfs>: tags `1.0.7`, `1.0.6`, `1.0.5`... and `latest`, each **amd64 + arm64**. Docs: <https://docs.rustfs.com/installation/docker/>.
- Tested here on 2026-12-03 (Docker 29.9.2, Apple Silicon): container went healthy via `curl -fsS http://127.0.0.1:9000/health/ready`; with `aws-cli` we created a bucket, enabled versioning, wrote the same key twice (`list-object-versions` returned 2 versions) and produced a SigV4 presigned URL. In that first pass an `apache/iceberg-rest-fixture:1.10.1` and a `tabulario/iceberg-rest:1.6.0` container both created a namespace and an Iceberg table whose `metadata.json` landed in the bucket (path-style, `us-east-1`); both images were replaced later the same day, see section 6.
- Defaults used by the academy: API `9000`, console `9001` (served at `/rustfs/console/`; the bare `/` answers 403), credentials `rustfsadmin` / `rustfsadmin` (practice only), env vars `RUSTFS_VOLUMES`, `RUSTFS_ADDRESS`, `RUSTFS_CONSOLE_ENABLE`, `RUSTFS_CONSOLE_ADDRESS`, `RUSTFS_ACCESS_KEY`, `RUSTFS_SECRET_KEY`. Container user is uid 10001, so use a named volume (or `chown 10001`).

### Garage
- Licence AGPL-3.0 (<https://git.deuxfleurs.fr/Deuxfleurs/garage>, LICENSE). Docker `dxflrs/garage` has amd64, arm64, 386, arm images, rebuilt on 2026-12-03 (tags are commit hashes plus `v2.x`).
- S3 compatibility page <https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/>: multipart upload and presigned URLs implemented; **bucket versioning missing**; `GetBucketPolicy` / `DeleteBucketPolicy` missing.

### SeaweedFS
- Repo <https://github.com/seaweedfs/seaweedfs>: Apache-2.0, not archived, latest release 4.56 (2026-11-30). Docker `chrislusf/seaweedfs:4.56` has amd64 + arm64. `weed mini` runs a single-node S3 store with an Iceberg REST catalog and admin UI (README quick start).

### Other images pinned in the lessons (Docker Hub, amd64 + arm64 verified)
- `amazon/aws-cli:2.43.2` for bucket bootstrap in Compose (`amazon/aws-cli`).
- `apache/polaris:1.9.1` and `alpine/curl:8.23.0` (Iceberg REST catalog in the Phase 8 lesson and the advanced lakehouse project; replaces `apache/iceberg-rest-fixture:1.10.1` and `tabulario/iceberg-rest:1.6.0`, see section 6).
- `apache/airflow:3.4.0-python3.12` (amd64 + arm64), see section 4.

## 3. Client settings that match RustFS

Endpoint `http://localhost:9000` from the host (`http://rustfs:9000` from another Compose service), credentials `rustfsadmin`/`rustfsadmin`, region `us-east-1`, **path-style** addressing, no TLS. The per-client syntax (boto3, s3fs, DuckDB, PyIceberg, Spark S3A, dbt-duckdb) is in `docs/SETUP.md` section 9. Recommended Compose healthcheck: `curl -fsS http://127.0.0.1:9000/health/ready`. Buckets are not created automatically: Compose stacks add a one-shot `amazon/aws-cli` init service that runs `s3api head-bucket || s3 mb`.

## 4. Airflow pin (job item 5)

`projects/intermediate.ts` (`airflow-etl`) already pinned `apache/airflow:3.4.0-python3.12`, `apache-airflow==3.4.0` and the 3.4.0 constraints URL. Re-checked against the 3.4.0 docs on 2026-12-03:
- Constraints file <https://raw.githubusercontent.com/apache/airflow/constraints-3.4.0/constraints-3.12.txt> exists; the install recipe (`AIRFLOW_VERSION`, `PYTHON_VERSION`, `uv pip install ... --constraint`) matches <https://airflow.apache.org/docs/apache-airflow/3.4.0/start.html>.
- `airflow standalone` prints "Simple auth manager | Password for user 'admin': ..." (matches the README's `grep "Password for user"`).
- `airflow backfill create --dag-id ... --from-date ... --to-date ...` exists (CLI reference <https://airflow.apache.org/docs/apache-airflow/3.4.0/cli-and-env-variables-ref.html>).
- Health endpoint `/api/v2/monitor/health` (<https://airflow.apache.org/docs/apache-airflow/3.4.0/administration-and-deployment/logging-monitoring/check-health.html>).
- `AIRFLOW__DATABASE__SQL_ALCHEMY_CONN`, `AIRFLOW__CORE__MAX_ACTIVE_RUNS_PER_DAG` are current names (<https://airflow.apache.org/docs/apache-airflow/3.4.0/configurations-ref.html>; the `[core]` spelling of the DB option is deprecated since 3.0).

## 5. Files changed

Earlier in this job (first attempt): `docs/SETUP.md` (section 9 rewritten around RustFS), `docs/EXECUTION_TIERS.md`, `src/content/phases/p1/m2-networking.ts`, `p4/m3-l2-compression-sizing.ts`, `p6/m1-cloud-fundamentals.ts`, `p6/m4-azure-fabric-choice.ts`, `p7/m2-airflow.ts`, `p7/m5-cicd-iac.ts`, `p9/m3-portfolio-github.ts`.

This pass:
- `src/content/projects/advanced.ts`: the Iceberg lakehouse project (HarborLedger) and the data-platform project (NorthStar) moved from MinIO to RustFS: compose files (new image, env vars, healthcheck, ports bound to `127.0.0.1`, named volumes, `aws-cli` bucket init), README, catalog factory env vars (`S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`), console URL, credentials, task text, rubric, hardware notes.
- `src/content/phases/p8/m2-lakehouse-architecture.ts`: Tier B Compose rewritten (RustFS + bucket init + a REST catalog; the catalog was later changed to Apache Polaris, section 6), container-versus-host endpoint explanation, troubleshooting entry, CLI exercise fixture file, objectives and diagram labels.
- `src/content/phases/p8/m1-realtime-at-scale.ts`, `p8/m4-production-design.ts`, `p8-advanced.ts`: one-line MinIO mentions replaced.
- `src/content/phases/p4/m3-l3-storage-architectures.ts`: cost tip now names RustFS and states MinIO's archived status.
- `src/content/projects/intermediate.ts`: Airflow 3.4.0 alignment (verified, see section 4).
- REST catalog pass (2026-12-03): `src/content/projects/advanced.ts` (lakehouse project: compose, Makefile, `catalog.py`, README, tasks, rubric, hardware), `src/content/phases/p8/m2-lakehouse-architecture.ts` (Tier B compose, client snippets, callout, two troubleshooting entries, CLI exercise fixture file) and section 6 here.
- `research/STORAGE_STATUS.md`: this file.

Not changed on purpose: the Obsidian vault (still names MinIO; the owner decides), `.brain/` (the orchestrator updates it).

## 6. REST catalog (Iceberg): Apache Polaris, checked and tested 2026-12-03

**Decision: Apache Polaris 1.9.1 (`apache/polaris:1.9.1`) is the academy's one local Iceberg REST catalog.** `tabulario/iceberg-rest:1.6.0` and `apache/iceberg-rest-fixture:1.10.1` are gone from every lesson and project.

### Why the two old images had to go
- `tabulario/iceberg-rest`: newest tag `1.6.0` / `latest`, last pushed **2024-08-28** (Docker Hub API); no 2025 or 2026 tag exists. Unmaintained.
- `apache/iceberg-rest-fixture`: maintained, but Apache's README (`docker/iceberg-rest-fixture/README.md` in `apache/iceberg`) titles it "Iceberg REST Catalog Adapter Test Fixture": "For converting different catalog implementations into a rest one", defaulting to a SQLite `JdbcCatalog` at `/tmp/iceberg_catalog.db` inside the container. It exists for the REST compatibility kit and tests. Tags on Docker Hub: `1.8.1`, `1.9.x`, `1.10.0`, `1.10.1` (2025-12-22) and a rolling `latest` (rebuilt 2026-12-03); no `1.11` or `1.12` tag although Iceberg 1.11.0 (2026-05-20) and 1.12.0 (2026-09-30) are out. A test fixture with no versioned tags for the last two Iceberg releases is the wrong thing to teach as "the catalog".

### Candidates compared
| | Apache Polaris | Lakekeeper | Project Nessie | iceberg-rest-fixture |
|---|---|---|---|---|
| Status | ASF project; 1.9.1 released 2026-11-29 (GitHub), 1.9.0 on 2026-11-14, 1.8.0 on 2026-09-28 | v0.15.1 released 2026-11-15 (GitHub), frequent releases | 0.110.1 released 2026-11-21 | Test fixture (see above) |
| License | Apache-2.0 | Apache-2.0 | Apache-2.0 | Apache-2.0 |
| Image | `apache/polaris:1.9.1` on Docker Hub, amd64 + arm64 (417 / 414 MB compressed) | `quay.io/lakekeeper/catalog:v0.15.1`, amd64 + arm64 (about 87 MB for arm64) | `ghcr.io/projectnessie/nessie` (amd64, arm64, ppc64le, s390x); the Docker Hub `projectnessie/nessie` repository is stale (0.76.6, 2024-01-26) | `apache/iceberg-rest-fixture`, amd64 + arm64 |
| Idle memory measured here | JVM; about 215-300 MB RSS with `-Xmx256m` | 26 MiB, plus about 55 MiB for the PostgreSQL it requires | not tested | not tested |
| RustFS | Official guide "Getting Started with Apache Polaris and RustFS" in the Polaris repository; this Compose file reproduces it | Warehouse creation (Lakekeeper validates storage on create) and table creation worked against RustFS 1.0.7; client writes failed, see the endpoint problem below | not tested | worked in an earlier pass (static S3 settings on the server) |
| Fits laptop clients | Yes: `endpoint` (clients) and `endpointInternal` (server) are separate fields of the catalog | **Problem:** one `endpoint` per warehouse; the table config sends `s3.endpoint=http://rustfs:9000` to the laptop and it overrides the client's own `s3.endpoint`, so writes fail with `Could not resolve host: rustfs` (reproduced). Needs a hack (shared network namespace, sidecar, or `/etc/hosts`) | not tested | n/a |

**Why Polaris over Lakekeeper**, the closest contender: Lakekeeper is much lighter (a Rust binary) and persists to PostgreSQL by default, which is a real advantage. But its single warehouse endpoint cannot serve both the Compose network and the laptop without a networking hack, while Polaris's `endpoint` / `endpointInternal` pair is built for it and is the setup Apache documents for RustFS. Polaris is also what the Phase 8 lessons already teach (RBAC, credential vending, federation), so the hands-on catalog and the theory are the same product. Cost of the choice: about 250 MB more RAM than Lakekeeper (still about 330 MB in use for the whole stack) and an **in-memory metastore** by default (Apache's metastore docs: "Test only ... lost when pods restart"); PostgreSQL (`relational-jdbc`) is the production backend and needs a schema plus the `apache/polaris-admin-tool` bootstrap, which the lesson does not teach.

Not chosen, for the record: Nessie (JVM too, not tested here; its strength is multi-table branches, which the lesson covers in prose); RustFS's own "S3 Tables (Iceberg REST)" feature (the README still labels it Preview, section 2); Databricks / Snowflake / AWS Glue catalogs (cloud services).

### What was tested (Docker 29.9.2 with Compose 5.6.1, Apple Silicon, `rustfs/rustfs:1.0.7`, `apache/polaris:1.9.1`)
1. `make up` (`docker compose up -d` + `docker start -a harbor-polaris-init`) from a clean state: RustFS healthy in about 12 s, Polaris healthy about 6 s later, `catalog 'warehouse' ready` in 14.6 s in total. Re-running init returns the same message (HTTP 409 for the existing catalog is accepted, the grant is idempotent).
2. PyIceberg 0.11.1 (Python 3.14 venv, PyArrow 26.0.1), catalog config exactly as in `src/lakehouse/catalog.py` (no `s3.*` keys): created namespace `ledger`, a table partitioned by `month(txn_ts)`, appended three batches, added a column and renamed one, added a `day(txn_ts)` partition field, time-travelled to the first snapshot (3 rows), deleted rows (`tbl.delete`), expired snapshots (3 snapshots down to 1). Data and metadata really are in the bucket: `warehouse/ledger/bronze_transactions/data/txn_ts_month=2026-11/*.parquet`, `.../metadata/00000-...metadata.json` through `00006-...`, `*-m0.avro` manifests and `snap-*.avro` manifest lists (listed with boto3, path-style, against `http://localhost:9000`).
3. Credential vending works with RustFS 1.0.7: with `header.X-Iceberg-Access-Delegation=vended-credentials` Polaris called RustFS's STS and PyIceberg received a temporary access key (the table config showed `s3.endpoint=http://localhost:9000`, `client.region`, `s3.path-style-access=true`). Static credentials are only needed by Polaris itself (`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` on the Polaris container).
4. DuckDB 2.0.1: `INSTALL iceberg; ATTACH 'warehouse' AS lake (TYPE iceberg, SECRET polaris, ENDPOINT 'http://localhost:8181/api/catalog')` read the PyIceberg tables (counts matched: 3 rows after the delete).
5. Spark: PySpark 4.1.4 on Java 21 with `org.apache.iceberg:iceberg-spark-runtime-4.1_2.13:1.12.0` and `org.apache.iceberg:iceberg-aws-bundle:1.12.0` created a table, inserted rows, read the PyIceberg-written table (sum 448.5) and wrote its own. Maven Central lists `iceberg-spark-runtime-4.0_2.13`, `-4.1_2.13` and `-3.5_2.12` at 1.12.0, and **no** `-4.2` / `-4.3` artifact, while PySpark's newest release is 4.3.0: the lessons pair PySpark 4.1 with that runtime.
6. The shipped text itself was tested, not a scratch copy: the project's `starterFiles` (compose, Makefile, `catalog.py`, README SQL) and the lesson's compose / Python / SQL blocks were extracted from the TypeScript sources and run.
7. Failure modes reproduced and written into the lesson's troubleshooting: (a) a catalog created with only `endpoint: http://rustfs:9000` accepts namespace and table creation but `append` fails with `Could not resolve host: rustfs`, and a client-side `s3.endpoint` does not override the catalog's; (b) after `docker compose restart polaris` every call returns `NotFoundException: Unable to find warehouse warehouse` and `list_namespaces` is empty after re-running init, while the files stay in the bucket (21 objects); (c) creating a second catalog whose `allowedLocations` overlaps the first one's (`s3://warehouse/bad` vs `s3://warehouse`) was rejected with HTTP 400 while the same request with its own bucket (`s3://badbucket`) returned 201; Polaris's location-overlap check is the likely cause, so give a second catalog its own bucket.
8. Memory after the PyIceberg, DuckDB and Spark runs: Polaris 279-299 MiB, RustFS 29-32 MiB (`docker stats`).
9. Cleanup: all containers, networks and volumes of the test stacks were removed (`docker compose down -v`), including stale `harbor-*` containers from an earlier session.

### Facts used in the Compose file
- Polaris bootstrap: `POLARIS_BOOTSTRAP_CREDENTIALS=POLARIS,root,s3cr3t` plus `polaris.realm-context.realms=POLARIS` (as in the Polaris RustFS guide; `root` / `s3cr3t` are documentation values). `JAVA_OPTS_APPEND=-Xmx256m` is honoured (checked in `/proc/1/cmdline`; the image otherwise uses 80 % of the container limit as heap). Health: `http://localhost:8182/q/health` inside the container.
- REST base `http://localhost:8181/api/catalog`; OAuth2 token endpoint `.../api/catalog/v1/oauth/tokens`; management API `http://localhost:8181/api/management/v1/...`. The `root` principal can create a catalog but not write tables until `CATALOG_MANAGE_CONTENT` is granted to the catalog's `catalog_admin` role (the Polaris RustFS guide does the same). Client scope `PRINCIPAL_ROLE:ALL`.
- Compose caveat found while testing: `docker compose up -d --wait` exits 1 when a one-shot container finishes (even with exit code 0), so the Makefile does not use `--wait`; it runs `docker start -a harbor-polaris-init`. The lesson uses `docker compose run --rm polaris-init` (also tested).

### Sources (all fetched with HTTP 200 on 2026-12-03)
- Apache's fixture README: <https://github.com/apache/iceberg/blob/main/docker/iceberg-rest-fixture/README.md>; tags <https://hub.docker.com/r/apache/iceberg-rest-fixture/tags>; Iceberg releases <https://github.com/apache/iceberg/releases>.
- Polaris release 1.9.1: <https://github.com/apache/polaris/releases/tag/apache-polaris-1.9.1>; images <https://hub.docker.com/r/apache/polaris/tags>; RustFS guide <https://github.com/apache/polaris/blob/main/site/content/guides/rustfs/index.md>; metastores <https://github.com/apache/polaris/blob/main/site/content/in-dev/unreleased/metastores/_index.md>; MinIO / endpointInternal <https://github.com/apache/polaris/blob/main/site/content/in-dev/unreleased/getting-started/creating-a-catalog/s3/catalog-minio.md>.
- Lakekeeper v0.15.1: <https://github.com/lakekeeper/lakekeeper/releases/tag/v0.15.1>; images <https://quay.io/repository/lakekeeper/catalog?tab=tags>; storage docs <https://docs.lakekeeper.io/docs/latest/storage/>.
- Nessie 0.110.1: <https://github.com/projectnessie/nessie/releases/tag/nessie-0.110.1>; stale Docker Hub repository <https://hub.docker.com/r/projectnessie/nessie/tags>.
- tabulario image: <https://hub.docker.com/r/tabulario/iceberg-rest/tags>.
- Spark runtimes on Maven Central: <https://repo1.maven.org/maven2/org/apache/iceberg/iceberg-spark-runtime-4.1_2.13/>.

### Re-check before changing the pin
Polaris releases roughly every 2-6 weeks; read the release notes for breaking config changes before bumping `apache/polaris`, and keep `apache/polaris-admin-tool` on the same version if PostgreSQL is ever added. Re-check `quay.io/lakekeeper/catalog` if its endpoint handling gains a client / server split. Re-check Maven Central for `iceberg-spark-runtime-4.2` / `-4.3` before moving the lessons to a newer Spark.
