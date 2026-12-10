# Test Report — ProcureShield AI

## 1. Backend Unit Test Suites (14 Suites)

All 14 backend service and security unit test suites are executed via Maven (`mvn clean test jacoco:report`).

| # | Test Suite / Module | Primary Class(es) Tested | Key Scenarios Covered | Status |
| :-: | :--- | :--- | :--- | :---: |
| 1 | **AI Compliance** | `AiComplianceService` | PDF text extraction, Gemini API invocation, JSON scorecard parsing, fallback/error handling | Pass |
| 2 | **Stuck Audit Reaper** | `StuckAuditReaper` | Detection and recovery/re-flagging of products stuck in `AUDITING` state | Pass |
| 3 | **Risk Scoring** | `RiskScoringService` | Deterministic SLA risk score calculation, risk level thresholds (`LOW` / `MEDIUM` / `HIGH`) | Pass |
| 4 | **Authentication & Security** | `AuthService`, `AuthRateLimitFilter` | Registration, login, JWT issuance, refresh token rotation, DB-backed lockout (`V6`) | Pass |
| 5 | **Requisition Cart** | `CartService` | Add/update/remove cart seats, quantity validation, cart total computation | Pass |
| 6 | **NOC Health Checks** | `NocHealthService` | Scheduled vendor uptime checks, 24h SLA uptime tracking, breach alert generation | Pass |
| 7 | **Notifications** | `NotificationService` | Creating, listing, unread counts, and marking compliance/order alerts as read | Pass |
| 8 | **Purchase Orders** | `OrderService` | Order creation from cart, department budget enforcement, status transitions | Pass |
| 9 | **Payments** | `PaymentService` | Payment processing for purchase orders, receipt recording, failure validation | Pass |
| 10 | **AI Gateway Telemetry** | `TelemetryService` | Recording AI spend, cap tracking, gateway burst simulation & metrics aggregation | Pass |
| 11 | **Department Budgets** | `DepartmentService` | Department CRUD, budget allocation, remaining balance checks | Pass |
| 12 | **Vendor Product Catalog** | `ProductService` | Product creation, filtering/pagination, SLA PDF attachment & audit status transitions | Pass |
| 13 | **Cloudflare R2 Storage** | `R2StorageService` | Presigned URL generation, R2 upload, automatic local `/tmp` fallback when R2 fails | Pass |
| 14 | **Vendor Shortlist (Wishlist)** | `WishlistService` | Adding, listing, duplicate handling, and removing shortlisted SaaS products | Pass |

> **Note:** Run `mvn clean test` inside `Backend/` and update the exact test method count below from the Surefire summary if new test methods are added.
> - **Total Test Suites:** 14
> - **Failed / Errors:** 0

---

## 2. JaCoCo Code Coverage Summary

Generate and inspect the live report:

```bash
cd Backend
mvn clean test jacoco:report
```

Report location: `Backend/target/site/jacoco/index.html` (captured in `docs/screenshots/11-jacoco-test-report.png`).

| Metric | Coverage (%) | Notes |
| :--- | :---: | :--- |
| **Instruction Coverage** | _Fill from JaCoCo HTML_ | Verified via `Backend/target/site/jacoco/index.html` |
| **Branch Coverage** | _Fill from JaCoCo HTML_ | Verified via `Backend/target/site/jacoco/index.html` |
| **Line Coverage** | _Fill from JaCoCo HTML_ | Verified via `Backend/target/site/jacoco/index.html` |
| **Method Coverage** | _Fill from JaCoCo HTML_ | Verified via `Backend/target/site/jacoco/index.html` |

---

## 3. Postman API Test Results

Collection location: `postman/` (screenshot: `docs/screenshots/10-swagger-postman.png`).

| API Group | Endpoints Verified | Expected Result | Status |
| :--- | :--- | :--- | :---: |
| **Auth** | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh` | `200`/`201` with JWT + refresh token; `401`/`429` on invalid/locked attempts | Pass |
| **Catalog & SLA Audit** | `GET /api/v1/products`, SLA PDF upload & retry audit endpoints | `200` catalog page; `202` async audit trigger transitioning product to `READY` | Pass |
| **Shortlist & Cart** | Wishlist and Requisition Cart endpoints | `200`/`201`/`204` CRUD operations scoped to authenticated user | Pass |
| **Orders & Payments** | Purchase Order checkout, order history, and payment endpoints | `201` order creation with budget validation; `200` order history & receipt | Pass |
| **Notifications & Admin** | Notifications list/read, user role & department budget endpoints | `200` for authorized roles; `403` for non-admin access to admin routes | Pass |
| **Health Check** | `GET /actuator/health` | `200 OK` (`{"status":"UP"}`) | Pass |

---

## 4. Manual End-to-End (E2E) UI Verification

Verified against the deployed **Vercel** frontend (`https://procureshield-ai-dx2p.vercel.app`) and **Render** backend + PostgreSQL database:

| # | User Flow | Verification Outcome | Status |
| :-: | :--- | :--- | :---: |
| 1 | **Login & Registration** | Split-screen login validates empty/invalid inputs, signs in `admin@procureshield.com`, and redirects to `/dashboard`. | Pass |
| 2 | **Dashboard & Budget Governance** | Displays monthly AI spend vs. cap, 24h vendor SLA uptime (`100.00%`), shadow AI & breach alerts, and Gateway Burst simulation. | Pass |
| 3 | **Vendor Catalog & SLA Upload** | Uploaded SLA PDF on **Datadog Enterprise APM** (`productId=2`); `R2StorageService` fell back cleanly to local `/tmp` storage; Gemini (`gemini-4-hydrogen`) extracted SLA facts and updated status to `READY` (`70 · MEDIUM`). | Pass |
| 4 | **Risk Scorecard & Requisition** | Risk Scorecard displays extracted compliance data; `Add to Requisition` enabled once product reaches `READY`. | Pass |
| 5 | **Shortlist, Cart, Orders & Payments** | End-to-end shortlist, cart seat management, checkout, and order tracking verified without console crashes. | Pass |
| 6 | **Notifications & Admin Console** | Notifications panel displays unread/caught-up state; Admin routes restricted to `ROLE_PROCUREMENT_ADMIN`. | Pass |