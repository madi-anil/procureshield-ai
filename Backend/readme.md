# ProcureShield AI — Backend Service

Spring Boot REST API powering authentication, procurement workflows, department budget governance, async AI SLA contract compliance auditing, AI gateway telemetry, and scheduled NOC health checks.

---

## Prerequisites
- **Java 21**
- **Maven 3.9+**
- **PostgreSQL 16+** (local or Neon hosted Postgres)

---

## Build, Run & Test Commands

```bash
# Run locally
mvn spring-boot:run

# Build JAR (skip tests)
mvn clean package -DskipTests

# Run all 14 unit test files + generate JaCoCo coverage report
mvn clean test jacoco:report

# Full CI verification (unit tests + >=80% service line coverage check)
mvn clean verify
```

- **JaCoCo Report:** `Backend/target/site/jacoco/index.html`

---

## Flyway Database Migrations

Flyway runs automatically on application startup (`SPRING_DATASOURCE_URL` unless `SPRING_FLYWAY_URL` is separately set) and manages schema evolution across migrations **`V1` through `V9`**, including:
- Core procurement tables (users, departments, products, cart, wishlist, orders, payments, notifications)
- **`V6__auth_lockout.sql`:** Database-backed account lockout tracking
- **`V7`:** Audit compliance remediation
- Telemetry and NOC health check schemas

> **Hosted Postgres (Neon):** Use Neon's **direct** (non-pooler) JDBC URL with `?sslmode=require` so Flyway advisory locks and `V1`–`V9` migrations run cleanly. Note that Render Free Postgres expires after 30 days (with a 14-day grace period before deletion); target Neon for durable free Postgres hosting.

---

## API Documentation & Health Endpoints

When running locally on port `8080`:
- **Swagger UI:** `http://localhost:8080/swagger-ui/index.html`
- **OpenAPI JSON:** `http://localhost:8080/v3/api-docs`
- **Actuator Health:** `http://localhost:8080/actuator/health`

In production on Render (`https://procureshield-ai-svd5.onrender.com/api/v1`), the Free Web Service tier spins down after inactivity and incurs a cold start on the next request.

---

## Environment Variables

Configure these variables in your local `.env` or Render **Environment** tab (never commit real secrets):

| Variable | Required | Description |
| :--- | :---: | :--- |
| `SPRING_DATASOURCE_URL` | Yes | PostgreSQL JDBC URL (local: `jdbc:postgresql://<host>:5432/<db>`; Neon hosted: direct non-pooler URL with `?sslmode=require` for Flyway `V1`–`V9`) |
| `SPRING_FLYWAY_URL` | Optional | Separate direct Postgres JDBC URL (`?sslmode=require`) if `SPRING_DATASOURCE_URL` uses a connection pooler |
| `SPRING_DATASOURCE_USERNAME` | Yes | PostgreSQL username |
| `SPRING_DATASOURCE_PASSWORD` | Yes | PostgreSQL password |
| `JWT_SECRET` | Yes | Secret key used to sign JWT access tokens |
| `ADMIN_EMAIL` | Yes | Bootstrap procurement admin email |
| `ADMIN_PASSWORD` | Yes | Bootstrap procurement admin password |
| `CORS_ALLOWED_ORIGINS` | Yes | Comma-separated allowed frontend origins (e.g., `https://procureshield-ai-dx2p.vercel.app`) |
| `GEMINI_API_KEY` | Yes | Google Gemini API key for SLA PDF contract auditing |
| `AI_MODEL` | Yes | Gemini model identifier (default: `gemini-2.5-flash`) |
| `CLOUDFLARE_R2_ACCOUNT_ID` | Optional | Cloudflare R2 account ID (blank or `local-dev-*` placeholders fall back to ephemeral `/tmp/procureshield-local-storage`) |
| `CLOUDFLARE_R2_ACCESS_KEY` | Optional | Cloudflare R2 access key |
| `CLOUDFLARE_R2_SECRET_KEY` | Optional | Cloudflare R2 secret key |
| `CLOUDFLARE_R2_BUCKET` | Optional | Cloudflare R2 bucket name (e.g., `procureshield-docs`) |