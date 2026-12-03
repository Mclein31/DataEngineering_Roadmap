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
- Tested here on 2026-12-03 (Docker 29.9.2, Apple Silicon): container went healthy via `curl -fsS http://127.0.0.1:9000/health/ready`; with `aws-cli` we created a bucket, enabled versioning, wrote the same key twice (`list-object-versions` returned 2 versions) and produced a SigV4 presigned URL. An `apache/iceberg-rest-fixture:1.10.1` and a `tabulario/iceberg-rest:1.6.0` container both created a namespace and an Iceberg table whose `metadata.json` landed in the bucket (path-style, `us-east-1`).
- Defaults used by the academy: API `9000`, console `9001` (served at `/rustfs/console/`; the bare `/` answers 403), credentials `rustfsadmin` / `rustfsadmin` (practice only), env vars `RUSTFS_VOLUMES`, `RUSTFS_ADDRESS`, `RUSTFS_CONSOLE_ENABLE`, `RUSTFS_CONSOLE_ADDRESS`, `RUSTFS_ACCESS_KEY`, `RUSTFS_SECRET_KEY`. Container user is uid 10001, so use a named volume (or `chown 10001`).

### Garage
- Licence AGPL-3.0 (<https://git.deuxfleurs.fr/Deuxfleurs/garage>, LICENSE). Docker `dxflrs/garage` has amd64, arm64, 386, arm images, rebuilt on 2026-12-03 (tags are commit hashes plus `v2.x`).
- S3 compatibility page <https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/>: multipart upload and presigned URLs implemented; **bucket versioning missing**; `GetBucketPolicy` / `DeleteBucketPolicy` missing.

### SeaweedFS
- Repo <https://github.com/seaweedfs/seaweedfs>: Apache-2.0, not archived, latest release 4.56 (2026-11-30). Docker `chrislusf/seaweedfs:4.56` has amd64 + arm64. `weed mini` runs a single-node S3 store with an Iceberg REST catalog and admin UI (README quick start).

### Other images pinned in the lessons (Docker Hub, amd64 + arm64 verified)
- `amazon/aws-cli:2.43.2` for bucket bootstrap in Compose (`amazon/aws-cli`).
- `apache/iceberg-rest-fixture:1.10.1` (Phase 8 lesson) and `tabulario/iceberg-rest:1.6.0` (advanced project; last published 2024-08-28, unmaintained but multi-arch and tested against RustFS).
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
- `src/content/phases/p8/m2-lakehouse-architecture.ts`: Tier B Compose rewritten (RustFS + bucket init + pinned `apache/iceberg-rest-fixture:1.10.1`), container-versus-host endpoint explanation, troubleshooting entry, CLI exercise fixture file, objectives and diagram labels.
- `src/content/phases/p8/m1-realtime-at-scale.ts`, `p8/m4-production-design.ts`, `p8-advanced.ts`: one-line MinIO mentions replaced.
- `src/content/phases/p4/m3-l3-storage-architectures.ts`: cost tip now names RustFS and states MinIO's archived status.
- `src/content/projects/intermediate.ts`: Airflow 3.4.0 alignment (verified, see section 4).
- `research/STORAGE_STATUS.md`: this file.

Not changed on purpose: the Obsidian vault (still names MinIO; the owner decides), `.brain/` (the orchestrator updates it).
