# ProcureShield AI

**Enterprise AI-Assisted SaaS Procurement, Contract Compliance Auditing, Budget Governance & NOC Monitoring Platform**

---

## Project Overview & Problem Statement

Modern enterprises procure dozens of SaaS tools across multiple departments, often approving purchase orders without systematically reviewing vendor Service Level Agreements (SLAs), compliance clauses, or real-time department budget limits. Manual contract review is slow, inconsistent, and creates blind spots for shadow AI spend and vendor downtime.

**ProcureShield AI** solves this by combining core B2B procurement workflows with automated AI contract auditing and runtime governance:

- **Automated SLA Contract Auditing:** Vendors' SLA PDFs are parsed and evaluated asynchronously using Google Gemini (`AiComplianceService`) and deterministic risk scoring (`RiskScoringService`), producing structured Risk Scorecards before purchase approval.
- **Department Budget Governance:** Every requisition and purchase order is validated against department-level budgets and role-based permissions.
- **Runtime Governance & NOC Monitoring:** Tracks AI gateway telemetry and executes scheduled vendor NOC health checks to surface uptime and compliance alerts.

---

## Live Deployments & Environments

| Component | Platform | URL / Notes |
| :--- | :--- | :--- |
| **Source Repository** | GitHub | https://github.com/madi-anil/procureshield-ai |
| **Frontend SPA** | Vercel | https://procureshield-ai-dx2p.vercel.app |
| **Backend API** | Render (Free Web Service) | https://procureshield-ai-svd5.onrender.com/api/v1 *(spins down on idle; first request incurs a cold start)* |
| **Database** | Neon (PostgreSQL 16) | Target free Postgres host (`?sslmode=require`; use Neon's **direct** non-pooler URL for Flyway `V1`–`V9`). *Caveat: Render Free Postgres expires after 30 days (+14-day grace period).* |
| **Object Storage** | Cloudflare R2 | Uses ephemeral `/tmp/procureshield-local-storage` fallback when R2 credentials are unset or set to `local-dev-*` placeholders |

---

## Key Features

### Security & Storage
- **JWT + Refresh Token Rotation:** Stateless access tokens paired with secure refresh token rotation.
- **Rate Limiting & Account Lockout:** `AuthRateLimitFilter` protects authentication endpoints against brute-force attempts, backed by database-persisted account lockout (`V6__auth_lockout.sql`).
- **Role-Based Access Control (RBAC):** Dedicated guards and permissions for employees and `ROLE_PROCUREMENT_ADMIN`.
- **Cloudflare R2 Storage with Local Fallback:** Uploads vendor SLA PDFs and assets to Cloudflare R2 with presigned URLs, automatically falling back to local container storage (`/tmp/procureshield-local-storage`) when live R2 credentials are not configured.

### Core Procurement (All 8 ADF Modules)
1. **Authentication & Security:** Registration, login, token refresh, and role-based route protection.
2. **Users & Department Budgets:** User profiles, role assignment, and department budget tracking.
3. **Vendor Product Catalog:** Searchable SaaS catalog with category/risk filtering, SLA PDF upload, and risk badges.
4. **Requisition Cart:** Seat-based cart management for building purchase requisitions.
5. **Vendor Shortlist (Wishlist):** Save and compare candidate SaaS tools before requisitioning.
6. **Purchase Orders:** End-to-end checkout, order history, and status tracking.
7. **Payments:** Payment processing and receipt generation for approved purchase orders.
8. **Notifications:** Real-time compliance, audit, and order notifications for users and admins.

### Advanced Capabilities
- **Async AI Contract Compliance & Risk Scoring:** `AiComplianceService`, `RiskScoringService`, and `StuckAuditReaper` (automatically recovers/flags stalled async audits).
- **AI Gateway Telemetry:** Tracks AI spend vs. cap and gateway usage metrics.
- **Scheduled NOC Health Checks:** Monitors 24-hour vendor SLA uptime and raises breach alerts.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Backend Framework** | Spring Boot 3.3.0 (Java 21) |
| **Database & Migrations** | PostgreSQL 16 (Neon / local Docker), Flyway (`V1`–`V9`) |
| **AI & Document Parsing** | Google Gemini API (`gemini-2.5-flash`), Apache PDFBox |
| **Object Storage** | Cloudflare R2 (S3-compatible, with ephemeral `/tmp` local fallback) |
| **Frontend Framework** | React 19, TypeScript, Vite |
| **Styling & Linting** | Tailwind CSS, Oxlint |
| **Testing & Coverage** | JUnit 5, Mockito, JaCoCo (14 backend unit test files, `>= 80%` service line check), Postman |
| **Containerization** | Docker, Docker Compose |
| **CI/CD & Hosting** | GitHub Actions, Vercel (Frontend), Render (Backend Web Service), Neon (PostgreSQL 16) |

---

## Project Folder Structure

```text
ProcureShield_AI/
├── .github/
│   └── workflows/           # GitHub Actions CI/CD pipelines
├── Backend/                 # Spring Boot REST API, Flyway migrations (V1–V9), 14 unit test files
│   ├── src/
│   ├── pom.xml
│   └── readme.md
├── frontend/                # React + TypeScript + Vite + Tailwind CSS SPA
│   ├── public/
│   ├── src/
│   ├── package.json
│   └── README.md
├── docker/                  # Docker Compose configuration
├── docs/                    # ADF documentation (01–11), QA reports & screenshots
│   ├── screenshots/
│   ├── test_report.md
│   ├── bug_list.md
│   └── definition_of_done.md
├── postman/                 # Postman API collection
└── readme.md
```

---

## Quick Start & Local Setup

### Prerequisites
- **Java 21** & **Maven 3.9+**
- **Node.js 22+** & **npm**
- **PostgreSQL 16** (local Docker or **Neon** hosted Postgres)
- **Google Gemini API Key**

### 1. Configure Environment Variables

Create a `.env` file (or export these variables in your shell/deployment platform). **Never commit real credentials.**

```env
# Database (local PostgreSQL)
SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/procureshield_db
SPRING_DATASOURCE_USERNAME=procureshield_user
SPRING_DATASOURCE_PASSWORD=<your-db-password>
# Hosted Postgres (Neon target free tier): use the direct (non-pooler) URL with SSL for Flyway V1–V9:
# SPRING_DATASOURCE_URL=jdbc:postgresql://<neon-direct-host>.neon.tech/neondb?sslmode=require
# (Optional if runtime uses a pooled URL: set SPRING_FLYWAY_URL to the direct Neon URL)
# Note: Render Free Postgres expires after 30 days (+14-day grace window); prefer Neon for persistent free hosting.

# Security & Admin Bootstrap
JWT_SECRET=<your-256-bit-hex-jwt-secret>
ADMIN_EMAIL=admin@procureshield.com
ADMIN_PASSWORD=<your-admin-password>
CORS_ALLOWED_ORIGINS=http://localhost:5173

# AI Compliance (Gemini)
GEMINI_API_KEY=<your-gemini-api-key>
AI_MODEL=gemini-2.5-flash

# Cloudflare R2 (Optional — placeholder local-dev-* values or blank credentials use ephemeral /tmp/procureshield-local-storage fallback)
CLOUDFLARE_R2_ACCOUNT_ID=local-dev-account
CLOUDFLARE_R2_ACCESS_KEY=local-dev-access-key
CLOUDFLARE_R2_SECRET_KEY=local-dev-secret-key
CLOUDFLARE_R2_BUCKET=procureshield-docs

# Frontend (frontend/.env)
VITE_API_BASE_URL=http://localhost:8080/api/v1
```

### 2. Run with Docker Compose

```bash
docker compose -f docker/docker-compose.yml up --build
```

To stop and remove containers:

```bash
docker compose -f docker/docker-compose.yml down
```

### 3. Run Manually (Without Docker)

**Backend:**
```bash
cd Backend
mvn spring-boot:run
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and the backend API runs at `http://localhost:8080`.

---

## Testing & Code Coverage

Run all **14 backend unit test files** and generate/verify the JaCoCo coverage report:

```bash
cd Backend
mvn clean verify
```

Open the generated HTML coverage report in your browser:

```text
Backend/target/site/jacoco/index.html
```

For full test suite summaries, Postman results, and manual E2E checks, see [docs/test_report.md](docs/test_report.md).

---

## Documentation Index

| Document | Description |
| :--- | :--- |
| [docs/01_PROJECT_CONTEXT.md](docs/01_PROJECT_CONTEXT.md) | Project vision, scope, and business context |
| [docs/02_REQUIREMENTS.md](docs/02_REQUIREMENTS.md) | Functional & non-functional requirements |
| [docs/03_ARCHITECTURE.md](docs/03_ARCHITECTURE.md) | System architecture, security design, AI pipeline & component interactions |
| [docs/04_DATABASE.md](docs/04_DATABASE.md) | Database schema and Flyway migrations (`V1`–`V9`) |
| [docs/05_API_CONTRACT.md](docs/05_API_CONTRACT.md) | REST API endpoints, request/response contracts |
| [docs/06_UI_FLOW.md](docs/06_UI_FLOW.md) | Frontend UI flows, state transitions & component interactions |
| [docs/07_TASKS.md](docs/07_TASKS.md) | Engineering task breakdown and milestone gates |
| [docs/08_CODING_STANDARDS.md](docs/08_CODING_STANDARDS.md) | Coding standards, error contracts & LLM resilience rules |
| [docs/09_TESTING.md](docs/09_TESTING.md) | Unit, integration, API & E2E testing strategy |
| [docs/10_DEPLOYMENT.md](docs/10_DEPLOYMENT.md) | Docker, Render, Neon Postgres, Vercel & CI/CD deployment guide |
| [docs/11_PROMPTS.md](docs/11_PROMPTS.md) | AI prompt templates and engineering log |
| [docs/test_report.md](docs/test_report.md) | 14 unit test files, JaCoCo coverage, Postman & E2E results |
| [docs/bug_list.md](docs/bug_list.md) | Defect tracker, resolved fixes & PR 2 follow-up items |
| [docs/definition_of_done.md](docs/definition_of_done.md) | ADF Section 9 Definition of Done verification checklist |
| [Backend/readme.md](Backend/readme.md) | Backend Maven build, Flyway, Swagger & env vars |
| [frontend/README.md](frontend/README.md) | Frontend Vite scripts, Oxlint/TypeScript & Vercel setup |
| [postman/ProcureShield_AI.postman_collection.json](postman/ProcureShield_AI.postman_collection.json) | Postman API collection |

---

## Screenshots Gallery

### 1. Login & Authentication (Validation & Lockout Protection)
![Login & Authentication](docs/screenshots/01-login-auth.png)

### 2. User Registration with Department Selection
![Registration & Department Selection](docs/screenshots/02-register-department.png)

### 3. Main Procurement Dashboard & Department Budget Overview
![Dashboard Overview](docs/screenshots/03-dashboard-overview.png)

### 4. Vendor Product Catalog & Cloudflare R2 SLA Assets
![Vendor Catalog ](docs/screenshots/04-vendor-catalog.png)

### 5. Requisition Cart 
![Cart ](docs/screenshots/05-cart.png)

### 6. Purchase Order Checkout, Payment Receipt & Order History
![Checkout & Order History](docs/screenshots/06-checkout-order-history.png)

### 7. AI Contract Compliance Audit & Risk Scorecard
![AI Compliance Scorecard](docs/screenshots/07-ai-compliance-scorecard.png)

### 8. User & Admin Notifications Panel
![Notifications Panel](docs/screenshots/08-notifications.png)

### 9. Swagger UI 
![Swagger ](docs/screenshots/09-swagger.png)


### 10. JaCoCo Code Coverage Report (14 Test Files)
![JaCoCo Test Report](docs/screenshots/10-jacoco-test-report.png)

### 11. Docker Containers Running Locally
![Docker Containers](docs/screenshots/11-docker-containers.png)


---

## Git Workflow & Deployment

### Branching Strategy
- `main`: Production-ready, protected release branch.
- `develop`: Active integration branch for completed features and fixes.
- `feature/*`: New modules and enhancements (merged via Pull Request into `develop`).
- `fix/*`: Targeted bug fixes and hardening (e.g., `fix/checkout-and-wave2`, `fix/security-hardening`).

### Deployment
- **Frontend (Vercel):** Automatically builds and deploys the `frontend/` Vite bundle to https://procureshield-ai-dx2p.vercel.app with `VITE_API_BASE_URL` pointing to `https://procureshield-ai-svd5.onrender.com/api/v1`.
- **Backend (Render / Docker):** Spring Boot 3.3.0 service containerized via `Backend/Dockerfile` and deployed to https://procureshield-ai-svd5.onrender.com/api/v1 (Free Web Service spins down after inactivity and incurs a cold start on the next request).
- **Database (Neon / PostgreSQL 16):** Target free hosted Postgres uses Neon's **direct** (non-pooler) URL with `?sslmode=require` so Flyway auto-migrations (`V1`–`V9`) apply cleanly on startup. *Caveat:* Render Free Postgres expires after 30 days (with a 14-day grace period before deletion).
- **Object Storage (Cloudflare R2):** Uses ephemeral `/tmp/procureshield-local-storage` fallback when R2 credentials are unset or set to `local-dev-*` placeholders.
- **CI/CD (GitHub Actions):** `.github/workflows/deploy.yml` runs `mvn clean verify` (`>= 80%` service line coverage check), `npm run lint` (Oxlint) + `npm run build` (`tsc -b && vite build`), and Docker build verification on `main`.