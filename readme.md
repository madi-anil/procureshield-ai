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

## Key Features

### Security & Storage
- **JWT + Refresh Token Rotation:** Stateless access tokens paired with secure refresh token rotation.
- **Rate Limiting & Account Lockout:** `AuthRateLimitFilter` protects authentication endpoints against brute-force attempts, backed by database-persisted account lockout (`V6__auth_lockout.sql`).
- **Role-Based Access Control (RBAC):** Dedicated guards and permissions for employees and `ROLE_PROCUREMENT_ADMIN`.
- **Cloudflare R2 Storage with Local Fallback:** Uploads vendor SLA PDFs and assets to Cloudflare R2 with presigned URLs, automatically falling back to local container storage (`/tmp`) when R2 is not configured.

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
| **Backend Framework** | Spring Boot (Java) |
| **Database & Migrations** | PostgreSQL, Flyway (`V1`–`V9`) |
| **AI & Document Parsing** | Google Gemini API, Apache PDFBox |
| **Object Storage** | Cloudflare R2 (S3-compatible, with local `/tmp` fallback) |
| **Frontend Framework** | React, TypeScript, Vite |
| **Styling & Linting** | Tailwind CSS, Oxlint |
| **Testing & Coverage** | JUnit 5, Mockito, JaCoCo (14 backend unit test suites), Postman |
| **Containerization** | Docker, Docker Compose |
| **CI/CD & Hosting** | GitHub Actions, Vercel (Frontend), Render (Backend & PostgreSQL) |

---

## Project Folder Structure

```text
ProcureShield_AI/
├── .github/
│   └── workflows/           # GitHub Actions CI/CD pipelines
├── Backend/                 # Spring Boot REST API, Flyway migrations (V1–V9), 14 unit test suites
│   ├── src/
│   ├── pom.xml
│   └── README.md
├── frontend/                # React + TypeScript + Vite + Tailwind CSS SPA
│   ├── public/
│   ├── src/
│   ├── package.json
│   └── README.md
├── docker/                  # Dockerfiles & docker-compose configuration
├── docs/                    # ADF documentation (01–11), QA reports & screenshots
│   ├── screenshots/
│   ├── TEST_REPORT.md
│   ├── BUG_LIST.md
│   └── DEFINITION_OF_DONE.md
├── postman/                 # Postman API collection & environment files
└── README.md
```

---

## Quick Start & Local Setup

### Prerequisites
- **Java 17+** & **Maven 3.9+**
- **Node.js 18+** & **npm**
- **PostgreSQL 15+** (or **Docker Desktop**)
- **Google Gemini API Key**

### 1. Configure Environment Variables

Create a `.env` file (or export these variables in your shell/deployment platform). **Never commit real credentials.**

```env
# Database
SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/procureshield_db
SPRING_DATASOURCE_USERNAME=procureshield_user
SPRING_DATASOURCE_PASSWORD=<your-db-password>

# Security & Admin Bootstrap
JWT_SECRET=<your-256-bit-hex-jwt-secret>
ADMIN_EMAIL=admin@procureshield.com
ADMIN_PASSWORD=<your-admin-password>
CORS_ALLOWED_ORIGINS=http://localhost:5173

# AI Compliance (Gemini)
GEMINI_API_KEY=<your-gemini-api-key>
AI_MODEL=gemini-4-hydrogen

# Cloudflare R2 (Optional — leave placeholder values to use local /tmp fallback)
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

Run all **14 backend unit test suites** and generate the JaCoCo coverage report:

```bash
cd Backend
mvn clean test jacoco:report
```

Open the generated HTML coverage report in your browser:

```text
Backend/target/site/jacoco/index.html
```

For full test suite summaries, Postman results, and manual E2E checks, see [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

---

## Documentation Index

| Document | Description |
| :--- | :--- |
| [docs/01_PROJECT_CONTEXT.md](docs/01_PROJECT_CONTEXT.md) | Project vision, scope, and business context |
| [docs/02_REQUIREMENTS.md](docs/02_REQUIREMENTS.md) | Functional & non-functional requirements |
| [docs/03_ARCHITECTURE.md](docs/03_ARCHITECTURE.md) | System architecture and component interactions |
| [docs/04_DATABASE_SCHEMA.md](docs/04_DATABASE_SCHEMA.md) | Database schema and Flyway migrations (`V1`–`V9`) |
| [docs/05_API_CONTRACT.md](docs/05_API_CONTRACT.md) | REST API endpoints, request/response contracts |
| [docs/06_SECURITY_DESIGN.md](docs/06_SECURITY_DESIGN.md) | JWT, refresh rotation, lockout, rate limiting & RBAC |
| [docs/07_AI_COMPLIANCE.md](docs/07_AI_COMPLIANCE.md) | Async AI SLA auditing, risk scoring & stuck audit reaper |
| [docs/08_FRONTEND_DESIGN.md](docs/08_FRONTEND_DESIGN.md) | React UI architecture, routing & state management |
| [docs/09_DEPLOYMENT.md](docs/09_DEPLOYMENT.md) | Docker, Render, Vercel & CI/CD deployment guide |
| [docs/10_TESTING_STRATEGY.md](docs/10_TESTING_STRATEGY.md) | Unit, integration, API & E2E testing strategy |
| [docs/11_PROMPTS.md](docs/11_PROMPTS.md) | AI prompt templates and engineering log |
| [docs/TEST_REPORT.md](docs/TEST_REPORT.md) | 14 unit test suites, JaCoCo coverage, Postman & E2E results |
| [docs/BUG_LIST.md](docs/BUG_LIST.md) | Defect tracker and resolved fixes from git history |
| [docs/DEFINITION_OF_DONE.md](docs/DEFINITION_OF_DONE.md) | ADF Section 9 Definition of Done verification checklist |
| [Backend/README.md](Backend/README.md) | Backend Maven build, Flyway, Swagger & env vars |
| [frontend/README.md](frontend/README.md) | Frontend Vite scripts, Oxlint/TypeScript & Vercel setup |
| [postman/](postman/) | Postman API collection and test scripts |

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
![Cart ](docs/screenshots/05-cart-wishlist.png)

### 6. Purchase Order Checkout, Payment Receipt & Order History
![Checkout & Order History](docs/screenshots/06-checkout-order-history.png)

### 7. AI Contract Compliance Audit & Risk Scorecard
![AI Compliance Scorecard](docs/screenshots/07-ai-compliance-scorecard.png)

### 8. User & Admin Notifications Panel
![Notifications Panel](docs/screenshots/08-notifications.png)

### 9. Swagger UI 
![Swagger ](docs/screenshots/9-swagger-postman.png)


### 10. JaCoCo Code Coverage Report (14 Test Suites)
![JaCoCo Test Report](docs/screenshots/10-jacoco-test-report.png)

### 11. Docker Containers Running Locally
![Docker Containers](docs/screenshots/12-docker-containers.png)


---

## Git Workflow & Deployment

### Branching Strategy
- `main`: Production-ready, protected release branch.
- `develop`: Active integration branch for completed features and fixes.
- `feature/*`: New modules and enhancements (merged via Pull Request into `develop`).
- `fix/*`: Targeted bug fixes and hardening (e.g., `fix/checkout-and-wave2`, `fix/security-hardening`).

### Deployment
- **Frontend (Vercel):** Automatically builds and deploys the `frontend/` Vite bundle on pushes to the configured production branch with `VITE_API_BASE_URL` pointing to the backend API.
- **Backend & PostgreSQL (Render / Docker):** Spring Boot service containerized via Docker and deployed to Render with managed PostgreSQL and Flyway auto-migrations (`V1`–`V9`) on startup.
- **CI/CD (GitHub Actions):** Automated build, lint, and test checks run on pull requests and pushes under `.github/workflows/`.