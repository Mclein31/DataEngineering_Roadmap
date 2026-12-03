# Data Engineering Academy — Verified Credentials Directory Research

**Verification Date:** `2026-12-02` (prices and status); links and status re-checked `2026-12-03` (see `FACTS_2026-12.md`)  
**Source of Truth in App:** [`academy/src/content/credentials.ts`](../src/content/credentials.ts)  
**Total Verified Active Credentials:** **49** (24 Level 1 Free · 7 Level 2 Affordable · 18 Level 3 Paid Professional/Proctored)

---

## 1. Research Method & Classification Rules

Every entry in `academy/src/content/credentials.ts` was verified against official issuer documentation, exam catalogs, and retirement announcements on **2026-12-02** via live web research. No credential was assumed to be free or active based on prior knowledge, and no URL was guessed.

### Verification Checks Applied to Each Item
1. **Active Status & Blueprint Version:** Checked for official retirement dates or version rollovers (e.g., `COF-C02` → `COF-C03`, `DA0-001` → `DA0-002`, Terraform `003` → `004`, Oracle `1Z0-1105` → `1Z0-1195-26`, Microsoft Fabric Applied Skills retirements in Jan/Jun 2026, and `DP-900` remaining active while `DP-203` retired).
2. **True Cost & Free-Tier Boundaries:** Separated genuinely free credentials (`free: true`, `level: 1`) from subscription-gated or partially free ecosystems (e.g., AWS Cloud Quest: *Cloud Practitioner* is free, while *Data Analytics* requires the USD 29/month Skill Builder Individual subscription; Google Skills Starter grants 35 free monthly credits, whereas unlimited lab access requires the USD 29/month Pro plan).
3. **Credential Type Honesty (`CredentialType`):**
   - `course-completion`: Structured self-paced course or multi-course program granting a completion certificate (Kaggle Learn, freeCodeCamp, AWS Skill Builder digital courses, Coursera Professional Certificates).
   - `skill-badge`: Lab-graded workshop, interactive challenge lab, or short accreditation issuing a verifiable digital badge (Linux Foundation LFS101, Cisco NetAcad, IBM SkillsBuild, MongoDB University, dbt Learn, Snowflake Hands-On Essentials, Databricks Fundamentals, Confluent Fundamentals, AWS Cloud Quest, Google Skills badges, Microsoft Applied Skills).
   - `professional-certification`: Formal vendor/platform certification exam that is online **unproctored** or multi-part assessment-based (Oracle Data Platform Foundations Associate `1Z0-1195-26`, PCEP, DataCamp Data Engineer, Astronomer Apache Airflow 3 Fundamentals, EDB PostgreSQL Associate).
   - `proctored-exam`: Formal live- or AI-proctored certification exam administered through a testing partner such as Pearson VUE, PSI, Certiverse, Kryterion, or Webassessor.
4. **Phase Mapping (1–9):**
   - **1:** CS, Linux & Git · **2:** Python · **3:** SQL & Databases · **4:** Data Engineering Fundamentals · **5:** Spark & Kafka (Big Data) · **6:** Cloud · **7:** Modern Stack (Airflow, dbt, Docker, Terraform) · **8:** Advanced Lakehouse & Governance · **9:** Career & Job Readiness.

---

## 2. Master Directory of Verified Credentials (49 Entries)

### Level 1 — Free Credentials (24)

| # | ID | Official Name | Issuer | Type | Verified Cost (2026-12-02) | Prep Hrs | Phases | Official URL |
|---:|---|---|---|---|---|---:|---|---|
| 1 | `linux-lfs101-intro-to-linux` | Introduction to Linux (LFS101) | The Linux Foundation | `skill-badge` | Free (Credly badge on ≥ 70% exam) | 60 | 1 | https://training.linuxfoundation.org/training/introduction-to-linux/ |
| 2 | `cisco-networking-basics` | Networking Basics | Cisco Networking Academy | `skill-badge` | Free (certificate + digital badge) | 22 | 1, 6 | https://www.netacad.com/ |
| 3 | `cisco-python-essentials-1` | Python Essentials 1 | Cisco Networking Academy & OpenEDG | `skill-badge` | Free (certificate + digital badge) | 30 | 2 | https://www.netacad.com/courses/python |
| 4 | `cisco-python-essentials-2` | Python Essentials 2 | Cisco Networking Academy & OpenEDG | `skill-badge` | Free (certificate + digital badge) | 40 | 2 | https://www.netacad.com/courses/python |
| 5 | `kaggle-python` | Kaggle Learn: Python | Kaggle | `course-completion` | Free | 5 | 2 | https://www.kaggle.com/learn/python |
| 6 | `kaggle-pandas` | Kaggle Learn: Pandas | Kaggle | `course-completion` | Free | 4 | 2, 4 | https://www.kaggle.com/learn/pandas |
| 7 | `kaggle-intro-to-sql` | Kaggle Learn: Intro to SQL | Kaggle | `course-completion` | Free | 3 | 3 | https://www.kaggle.com/learn/intro-to-sql |
| 8 | `kaggle-advanced-sql` | Kaggle Learn: Advanced SQL | Kaggle | `course-completion` | Free | 4 | 3, 4 | https://www.kaggle.com/learn/advanced-sql |
| 9 | `freecodecamp-python` | Python Certification | freeCodeCamp | `course-completion` | Free (5 projects + final exam) | 150 | 2 | https://www.freecodecamp.org/learn |
| 10 | `freecodecamp-relational-database` | Relational Database Certification | freeCodeCamp | `course-completion` | Free (5 projects + final exam) | 150 | 1, 3 | https://www.freecodecamp.org/learn/relational-database/ |
| 11 | `ibm-skillsbuild-data-fundamentals` | IBM SkillsBuild: Data Fundamentals | IBM SkillsBuild | `skill-badge` | Free (Credly badge) | 7 | 4 | https://skillsbuild.org |
| 12 | `mongodb-data-modeling-path` | MongoDB Data Modeling Learning Path | MongoDB University | `skill-badge` | Free (Credly skill badge) | 8 | 3, 4 | https://learn.mongodb.com/learning-paths/mongodb-data-modeling-path |
| 13 | `dbt-fundamentals` | dbt Fundamentals | dbt Labs (dbt Learn) | `skill-badge` | Free (course + badge) | 5 | 4, 7 | https://learn.getdbt.com/ |
| 14 | `snowflake-ess-data-warehousing` | Snowflake Hands-On Essentials: Data Warehousing Workshop (Badge 1) | Snowflake | `skill-badge` | Free (DORA labs + Credly badge; 30-day free trial) | 8 | 3, 4, 6 | https://learn.snowflake.com/en/courses/OD-ESS-DWW/ |
| 15 | `snowflake-ess-data-engineering` | Snowflake Hands-On Essentials: Data Engineering Workshop (Badge 5) | Snowflake | `skill-badge` | Free (DORA labs + Credly badge; 30-day free trial) | 10 | 4, 6, 7, 8 | https://learn.snowflake.com/en/courses/OD-ESS-DNGW/ |
| 16 | `databricks-fundamentals` | Databricks Fundamentals Accreditation | Databricks Academy | `skill-badge` | Free (unproctored quiz + Accredible badge) | 3 | 5, 8 | https://www.databricks.com/learn/training |
| 17 | `confluent-kafka-fundamentals` | Confluent Apache Kafka Fundamentals Accreditation | Confluent | `skill-badge` | Free (online exam + digital badge) | 4 | 5 | https://training.confluent.io/ |
| 18 | `aws-data-engineering-foundations` | Data Engineering on AWS – Foundations | AWS Skill Builder | `course-completion` | Free (Skill Builder free tier) | 4 | 4, 6 | https://skillbuilder.aws |
| 19 | `aws-cloud-quest-cloud-practitioner` | AWS Cloud Quest: Cloud Practitioner | AWS Skill Builder | `skill-badge` | Free (12 labs + Credly badge; other roles USD 29/mo) | 14 | 6 | https://aws.amazon.com/training/digital/immersive-learning/ |
| 20 | `gcp-derive-insights-bigquery` | Derive Insights from BigQuery Data (Skill Badge) | Google Cloud (Google Skills) | `skill-badge` | Free via Starter (35 monthly credits; optional USD 29/mo Pro) | 6 | 3, 6 | https://www.skills.google |
| 21 | `gcp-streaming-analytics-bigquery` | Streaming Analytics into BigQuery (Skill Badge) | Google Cloud (Google Skills) | `skill-badge` | Free via Starter (35 monthly credits; optional USD 29/mo Pro) | 7 | 5, 6 | https://www.skills.google |
| 22 | `ms-applied-skills-azure-sql` | Microsoft Applied Skills: Develop data-driven applications by using Microsoft Azure SQL Database | Microsoft | `skill-badge` | Free (interactive lab assessment; 72-hr retake) | 10 | 3, 6 | https://learn.microsoft.com/en-us/credentials/applied-skills/develop-data-driven-applications-by-using-microsoft-azure-sql-database |
| 23 | `ms-applied-skills-fabric-realtime` | Microsoft Applied Skills: Implement a Real-Time Intelligence solution with Microsoft Fabric | Microsoft | `skill-badge` | Free (interactive lab assessment; 72-hr retake) | 12 | 5, 6, 8 | https://learn.microsoft.com/en-us/credentials/applied-skills/implement-a-real-time-intelligence-solution-with-microsoft-fabric |
| 24 | `oracle-data-platform-foundations` | Oracle Data Platform 2026 Foundations Associate (1Z0-1195-26) | Oracle University | `professional-certification` | Free (USD 0 training + unproctored exam) | 15 | 3, 6, 8 | https://education.oracle.com/oracle-data-platform-2026-foundations-associate/pexam_1Z0-1195-26 |

### Level 2 — Affordable Credentials (7)

| # | ID | Official Name | Issuer | Type | Verified Cost (2026-12-02) | Prep Hrs | Phases | Official URL |
|---:|---|---|---|---|---|---:|---|---|
| 25 | `pcep-python-programmer` | PCEP – Certified Entry-Level Python Programmer | OpenEDG Python Institute | `professional-certification` | USD 69 exam fee (TestNow; USD 86 w/ retake) | 35 | 2 | https://pythoninstitute.org/pcep |
| 26 | `hashicorp-terraform-associate-004` | HashiCorp Certified: Terraform Associate (004) | HashiCorp | `proctored-exam` | USD 70.50 exam fee (+ tax; no free retake) | 30 | 6, 7 | https://developer.hashicorp.com/certifications/infrastructure-automation |
| 27 | `github-foundations-gh900` | GitHub Foundations (GH-900) | GitHub / Microsoft | `proctored-exam` | USD 99 exam fee (US baseline) | 20 | 1, 7 | https://learn.microsoft.com/en-us/credentials/certifications/github-foundations |
| 28 | `coursera-ibm-data-engineering` | IBM Data Engineering Professional Certificate | IBM (Coursera) | `course-completion` | ~USD 49–59/mo (or Coursera Plus USD 59/mo / USD 399/yr) | 140 | 2, 3, 4, 5, 7 | https://www.coursera.org/professional-certificates/ibm-data-engineer |
| 29 | `coursera-deeplearning-ai-data-engineering` | DeepLearning.AI Data Engineering Professional Certificate | DeepLearning.AI & AWS (Coursera) | `course-completion` | ~USD 49–59/mo (or Coursera Plus USD 59/mo / USD 399/yr) | 80 | 4, 6, 7, 8 | https://www.coursera.org/professional-certificates/data-engineering |
| 30 | `datacamp-data-engineer` | DataCamp Data Engineer Certification | DataCamp | `professional-certification` | Included w/ DataCamp Premium (~USD 25–35/mo or USD 156–330/yr) | 60 | 2, 3, 4 | https://www.datacamp.com/certification/data-engineer |
| 31 | `astronomer-airflow-3-fundamentals` | Astronomer Certification for Apache Airflow 3 Fundamentals | Astronomer | `professional-certification` | USD 150 exam fee (unproctored; free prep; periodic vouchers) | 25 | 7 | https://academy.astronomer.io/certification-exam-apache-airflow-3-fundamentals |

### Level 3 — Paid Professional & Proctored Credentials (18)

| # | ID | Official Name | Issuer | Type | Verified Cost (2026-12-02) | Prep Hrs | Phases | Official URL |
|---:|---|---|---|---|---|---:|---|---|
| 32 | `aws-cloud-practitioner-clf-c02` | AWS Certified Cloud Practitioner (CLF-C02) | Amazon Web Services | `proctored-exam` | USD 100 exam fee (+ tax) | 35 | 6 | https://aws.amazon.com/certification/certified-cloud-practitioner |
| 33 | `aws-data-engineer-associate-dea-c01` | AWS Certified Data Engineer – Associate (DEA-C01) | Amazon Web Services | `proctored-exam` | USD 150 exam fee (+ tax) | 80 | 4, 6, 7, 8, 9 | https://aws.amazon.com/certification/certified-data-engineer-associate/ |
| 34 | `gcp-associate-cloud-engineer` | Google Cloud Associate Cloud Engineer | Google Cloud | `proctored-exam` | USD 125 exam fee (+ tax) | 60 | 6, 7 | https://cloud.google.com/learn/certification/cloud-engineer |
| 35 | `gcp-professional-data-engineer` | Google Cloud Professional Data Engineer | Google Cloud | `proctored-exam` | USD 200 exam fee (+ tax) | 100 | 4, 5, 6, 8, 9 | https://cloud.google.com/learn/certification/data-engineer |
| 36 | `ms-azure-fundamentals-az900` | Microsoft Certified: Azure Fundamentals (AZ-900) | Microsoft | `proctored-exam` | USD 99 exam fee (US baseline) | 25 | 6 | https://learn.microsoft.com/credentials/certifications/azure-fundamentals/ |
| 37 | `ms-azure-data-fundamentals-dp900` | Microsoft Certified: Azure Data Fundamentals (DP-900) | Microsoft | `proctored-exam` | USD 99 exam fee (US baseline) | 25 | 3, 4, 6 | https://learn.microsoft.com/credentials/certifications/azure-data-fundamentals/ |
| 38 | `ms-fabric-analytics-engineer-dp600` | Microsoft Certified: Fabric Analytics Engineer Associate (DP-600) | Microsoft | `proctored-exam` | USD 165 exam fee (US baseline) | 70 | 4, 6, 8 | https://learn.microsoft.com/credentials/certifications/fabric-analytics-engineer-associate/ |
| 39 | `ms-fabric-data-engineer-dp700` | Microsoft Certified: Fabric Data Engineer Associate (DP-700) | Microsoft | `proctored-exam` | USD 165 exam fee (US baseline) | 80 | 4, 5, 6, 8, 9 | https://learn.microsoft.com/credentials/certifications/fabric-data-engineer-associate/ |
| 40 | `databricks-data-engineer-associate` | Databricks Certified Data Engineer Associate | Databricks | `proctored-exam` | USD 200 exam fee (+ tax; no free retake) | 70 | 5, 6, 7, 8, 9 | https://www.databricks.com/learn/certification |
| 41 | `databricks-data-engineer-professional` | Databricks Certified Data Engineer Professional | Databricks | `proctored-exam` | USD 200 exam fee (+ tax; no free retake) | 110 | 5, 7, 8, 9 | https://www.databricks.com/learn/certification |
| 42 | `snowflake-snowpro-core-cof-c03` | Snowflake SnowPro Core Certification (COF-C03) | Snowflake | `proctored-exam` | USD 175 exam fee | 75 | 4, 6, 8, 9 | https://learn.snowflake.com/en/certifications/snowpro-core-c03 |
| 43 | `confluent-ccdak` | Confluent Certified Developer for Apache Kafka (CCDAK) | Confluent | `proctored-exam` | USD 150 exam fee | 70 | 5, 8, 9 | https://www.confluent.io/certification/ |
| 44 | `dbt-analytics-engineering` | dbt Analytics Engineering Certification | dbt Labs | `proctored-exam` | USD 200 exam fee | 65 | 4, 7, 9 | https://www.getdbt.com/certifications/analytics-engineer-certification-exam |
| 45 | `comptia-data-plus-da0-002` | CompTIA Data+ (DA0-002) | CompTIA | `proctored-exam` | USD 255 exam fee (USD 304 w/ retake) | 60 | 3, 4, 8 | https://www.comptia.org/certifications/data |
| 46 | `linux-lfca` | Linux Foundation Certified IT Associate (LFCA) | The Linux Foundation | `proctored-exam` | USD 250 exam fee (includes 1 free retake) | 50 | 1, 6, 7 | https://training.linuxfoundation.org/certification/linux-foundation-certified-it-associate-lfca/ |
| 47 | `cncf-kcna` | Kubernetes and Cloud Native Associate (KCNA) | CNCF / The Linux Foundation | `proctored-exam` | USD 250 exam fee (includes 1 free retake) | 45 | 6, 7 | https://training.linuxfoundation.org/certification/kubernetes-cloud-native-associate/ |
| 48 | `oracle-mysql-8-developer` | Oracle Certified Professional: MySQL 8.0 Database Developer (1Z0-909) | Oracle University | `proctored-exam` | USD 245 exam fee | 70 | 3 | https://education.oracle.com/mysql-80-database-developer/pexam_1Z0-909 |
| 49 | `edb-postgresql-associate` | EDB Essentials for PostgreSQL Certification | EnterpriseDB (EDB) | `professional-certification` | USD 200 exam fee (online unproctored) | 55 | 3, 8 | https://www.enterprisedb.com/training/certification-exams |

> **Navigation note for dynamic SPA catalogs:** Cisco Networking Academy (`netacad.com`), AWS Skill Builder (`skillbuilder.aws`), IBM SkillsBuild (`skillsbuild.org`), and Google Skills (`skills.google`) use authenticated or dynamically changing course IDs. Their stable official hub URLs are linked above; learners should sign in and search the exact official title listed in `name`.

---

## 3. Recommended Order (Free First, Paid Only After Portfolio Milestones)

**Core Rule:** *Build working pipelines and capstone repos before spending money on exams.* A certificate without GitHub portfolio proof has weak interview ROI; a strong portfolio paired with 1–2 targeted proctored certifications opens enterprise screening doors.

| Stage | Academy Phase(s) | Free Milestones First (USD 0) | Optional Paid Milestones (Only If Aligned to Target Jobs) |
|---|---|---|---|
| **1. Core Systems & CLI** | Phase 1 | `linux-lfs101-intro-to-linux`, `cisco-networking-basics` | *(Skip paid exams here; optionally `github-foundations-gh900` $99 later with Phase 7)* |
| **2. Python Mastery** | Phase 2 | `kaggle-python`, `kaggle-pandas`, `cisco-python-essentials-1` & `2` *(or `freecodecamp-python` for deep project rigor)* | Optional: `pcep-python-programmer` ($69) only if transitioning from a non-technical field |
| **3. SQL & Relational Internals** | Phase 3 | `kaggle-intro-to-sql`, `kaggle-advanced-sql`, `freecodecamp-relational-database`, `mongodb-data-modeling-path` | *(Defer paid DB exams; consider `edb-postgresql-associate` $200 only for DBA-heavy roles)* |
| **4. Modeling & ELT Foundations** | Phase 4 | `ibm-skillsbuild-data-fundamentals`, `dbt-fundamentals`, `snowflake-ess-data-warehousing` | Optional structured study supplement: `coursera-deeplearning-ai-data-engineering` (~$59/mo; finish in 1–2 months) |
| **5. Distributed Compute & Streaming** | Phase 5 | `databricks-fundamentals`, `confluent-kafka-fundamentals`, `gcp-streaming-analytics-bigquery` | *(Build Spark + Kafka capstone first before sitting any paid Spark/Kafka exam)* |
| **6. Cloud Platform Fluency** | Phase 6 | `aws-data-engineering-foundations`, `aws-cloud-quest-cloud-practitioner`, `gcp-derive-insights-bigquery`, `ms-applied-skills-azure-sql`, `oracle-data-platform-foundations` | Pick **one** primary cloud track: **AWS** (`aws-data-engineer-associate-dea-c01` $150; optional `CLF-C02` $100 first for 50% discount voucher) **or** **GCP** (`gcp-professional-data-engineer` $200) **or** **Microsoft** (`ms-fabric-data-engineer-dp700` $165) |
| **7. Orchestration, dbt & IaC** | Phase 7 | `snowflake-ess-data-engineering` | Highest-ROI affordable exam: `hashicorp-terraform-associate-004` ($70.50). Optional role-specific picks: `astronomer-airflow-3-fundamentals` ($150) or `dbt-analytics-engineering` ($200) |
| **8. Lakehouse & Governance** | Phase 8 | `ms-applied-skills-fabric-realtime` | Pick **one** platform elective matching local job postings: `databricks-data-engineer-associate` ($200) **or** `snowflake-snowpro-core-cof-c03` ($175) **or** `confluent-ccdak` ($150) |
| **9. Job Search & Career Acceleration** | Phase 9 | Showcase top 2–3 badges alongside portfolio capstones (avoid badge clutter) | Senior/post-hire electives: `databricks-data-engineer-professional` ($200), `cncf-kcna` ($250), or employer-sponsored `DP-600` / `DP-700` |

**Budget-Conscious Optimal Path (Total ≤ USD 220.50):**
1. Complete **free** badges across Phases 1–7 (`LFS101`, `Kaggle SQL/Advanced SQL`, `freeCodeCamp Relational Database`, `dbt Fundamentals`, `Snowflake Badge 1 & 5`, `Databricks Fundamentals`, `Confluent Kafka Fundamentals`, `AWS Cloud Quest: Cloud Practitioner`).
2. Sit **`hashicorp-terraform-associate-004`** (USD 70.50) after Phase 7.
3. Sit **`aws-data-engineer-associate-dea-c01`** (USD 150) after Phase 8 capstones (or swap for `DP-700` $165 / `GCP PDE` $200 depending on regional cloud demand).

---

## 4. Excluded (Retired, Superseded, Misclassified, or Out-of-Scope)

Items investigated during research and deliberately **excluded** from `academy/src/content/credentials.ts`:

| Credential / Item | Status / Reason for Exclusion | Verified Replacement or Note |
|---|---|---|
| **Microsoft Certified: Azure Data Engineer Associate (DP-203)** | **Retired** on March 31, 2025. | Replaced by **Microsoft Certified: Fabric Data Engineer Associate (DP-700)** (included). |
| **Microsoft Applied Skills: Implement a lakehouse in Microsoft Fabric** | **Retired** on January 30, 2026. | Learning path remains on Microsoft Learn, but the free lab credential is no longer awarded. |
| **Microsoft Applied Skills: Implement a data warehouse in Microsoft Fabric** | **Retired** on June 30, 2026. | Learning path remains on Microsoft Learn, but the free lab credential is no longer awarded. |
| **Snowflake SnowPro Core Certification (COF-C02)** | **Retired** on May 14, 2026 (English; July 31, 2026 translated). | Replaced by **SnowPro Core Certification (COF-C03)** launched Feb 16, 2026 (included). |
| **AWS Certified Data Analytics – Specialty (DAS-C01)** & **Database – Specialty (DBS-C01)** | **Retired** (April 2024). | Replaced by **AWS Certified Data Engineer – Associate (DEA-C01)** (included). |
| **HashiCorp Certified: Terraform Associate (003)** | **Retired.** | Replaced by **Terraform Associate (004)** on Certiverse (included). |
| **CompTIA Data+ (DA0-001)** | **Retired.** | Replaced by **CompTIA Data+ V2 (DA0-002)** launched Oct 14, 2025 (included). |
| **Oracle OCI Data Management Foundations (`1Z0-1105-22` / `-23`)** | **Retired / rebranded.** | Replaced by **Oracle Data Platform 2026 Foundations Associate (`1Z0-1195-26`)** (included in Level 1, USD 0). |
| **freeCodeCamp Legacy Scientific Computing with Python** | **Moved to Legacy** (Dec 2025 curriculum overhaul). | Replaced by interactive **freeCodeCamp Python Certification** (5 projects + exam; included). |
| **Databricks Accredited Lakehouse Platform Fundamentals** | **Renamed / superseded.** | Modernized into **Databricks Fundamentals Accreditation** (included). |
| **Introduction to GitOps (LFS169)**, The Linux Foundation | **Retired.** Its catalog page now redirects to the Linux Foundation "Course Inactive" page (checked 2026-12-03). | Removed from Level 1; no replacement added. |
| **AWS Cloud Quest: Data Analytics** | **Not free** — requires USD 29/month AWS Skill Builder Individual subscription. | Excluded from Level 1 so learners are not misled; free *Cloud Practitioner* role is included instead. |
| **Linux Foundation `LFS169` ("Introduction to Git")** | **Misnomer check** — `LFS169` is actually *Introduction to GitOps* (Kubernetes CD), not basic Git. | Was included under its true title until 2026-12-03, then removed because the course was retired (see the LFS169 row above). |
| **PostgreSQL Community Official Certification** | **Does not exist** — the PostgreSQL Global Development Group runs no official certification program. | Included commercial **EDB PostgreSQL Associate Certification** (USD 200) in Level 3 instead. |
| **CKA / CKAD (Certified Kubernetes Administrator / Developer)** | **Cost & role fit** — USD 445 list price; platform/SRE-focused beyond core junior/mid DE scope. | Included **CNCF KCNA** (USD 250, includes 1 free retake) instead. |
| **PCAP – Certified Associate in Python Programming** | **Low DE ROI at USD 295** ($325 Pearson VUE) compared to cloud/lakehouse certifications. | Covered by free Cisco Python Essentials 1 & 2, freeCodeCamp Python, and affordable PCEP ($69). |
| **Confluent Apache Flink Fundamentals Accreditation** / **Databricks Spark Developer Associate** / **SnowPro Associate: Platform** | **Active but omitted to keep directory focused (50 entries).** | Valid secondary electives; candidates can discover them on the linked Confluent, Databricks, and Snowflake hubs. |

---

## 5. How to Re-Verify Prices & Active Status Every 6 Months

Vendor exams rotate versions, retire lab assessments, and revise fees frequently. Run this audit on **June 1** and **December 1** each year:

### Step-by-Step Semi-Annual Audit Checklist
1. **Check Official Retirement & Version Feeds First:**
   - **Microsoft Learn:** Check the *Microsoft Credential Retirement* announcements for `DP-900`, `AZ-900`, `DP-600`, `DP-700`, `GH-900`, and both active Microsoft Applied Skills slugs.
   - **Snowflake:** Check `COF-C03` status and whether DORA Hands-On Essentials badges (`OD-ESS-DWW`, `OD-ESS-DNGW`) moved to new course IDs or trial credit rules.
   - **Oracle University:** Annual exam codes roll forward (`1Z0-1195-26` → `1Z0-1195-27`); confirm the Foundations exam remains USD 0 and update the suffix and URL.
   - **AWS, Google Cloud, Databricks, HashiCorp, CompTIA:** Confirm active exam codes (`DEA-C01`, `CLF-C02`, `004`, `DA0-002`) and check for fee increases or retake-policy changes.
2. **Audit Free-Tier & Subscription Changes:**
   - Verify **Google Skills Starter** still provides free monthly credits (currently 35/month) and confirm the Pro subscription price (currently USD 29/month).
   - Verify **AWS Skill Builder** still offers *Data Engineering on AWS – Foundations* and *AWS Cloud Quest: Cloud Practitioner* on the free tier.
   - Verify **Coursera** monthly/Plus pricing, **DataCamp Premium** pricing, and **Astronomer** exam fee + Airflow version (`Airflow 3`).
3. **Link-Check Every `url` in `credentials.ts`:**
   - Run an HTTP status check (confirming 200/301 to the expected issuer page, not a 404 or generic homepage redirect).
4. **Update Records Atomically:**
   - Remove any retired credential immediately from `academy/src/content/credentials.ts` and move it into Section 4 (*Excluded*) of this file with its exact retirement date.
   - Update `cost`, `free`, `name` (exam code), `url`, and set `costVerifiedOn` to the new ISO date (`YYYY-MM-DD`).
   - Run `npx tsc -p tsconfig.app.json --noEmit` from `academy/` to confirm zero type errors.
