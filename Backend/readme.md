# ProcureShield AI — Backend Service

Spring Boot REST API powering authentication, procurement workflows, department budget governance, async AI SLA contract compliance auditing, AI gateway telemetry, and scheduled NOC health checks.

---

## Prerequisites
- **Java 17+**
- **Maven 3.9+**
- **PostgreSQL 15+**

---

## Build, Run & Test Commands

```bash
# Run locally
mvn spring-boot:run

# Build JAR (skip tests)
mvn clean package -DskipTests

# Run all 14 unit test suites + generate JaCoCo coverage report
mvn clean test jacoco:report
```

- **JaCoCo Report:** `Backend/target/site/jacoco/index.html`

---

## Flyway Database Migrations

Flyway runs automatically on application startup and manages schema evolution across migrations **`V1` through `V9`**, including:
- Core procurement tables (users, departments, products, cart, wishlist, orders, payments, notifications)
- **`V6__auth_lockout.sql`:** Database-backed account lockout tracking
- **`V7`:** Audit compliance remediation
- Telemetry and NOC health check schemas

---

## API Documentation & Health Endpoints

When running locally on port `8080`:
- **Swagger UI:** `http://localhost:8080/swagger-ui/index.html`
- **OpenAPI JSON:** `http://localhost:8080/v3/api-docs`
- **Actuator Health:** `http://localhost:8080/actuator/health`

---

## Environment Variables

Configure these variables in your local `.env` or Render **Environment** tab (never commit real secrets):

| Variable | Required | Description |
| :--- | :---: | :--- |
| `SPRING_DATASOURCE_URL` | Yes | PostgreSQL JDBC URL (`jdbc:postgresql://<host>:5432/<db>`) |
| `SPRING_DATASOURCE_USERNAME` | Yes | PostgreSQL username |
| `SPRING_DATASOURCE_PASSWORD` | Yes | PostgreSQL password |
| `JWT_SECRET` | Yes | Secret key used to sign JWT access tokens |
| `ADMIN_EMAIL` | Yes | Bootstrap procurement admin email |
| `ADMIN_PASSWORD` | Yes | Bootstrap procurement admin password |
| `CORS_ALLOWED_ORIGINS` | Yes | Comma-separated allowed frontend origins (e.g., `https://procureshield-ai-dx2p.vercel.app`) |
| `GEMINI_API_KEY` | Yes | Google Gemini API key for SLA PDF contract auditing |
| `AI_MODEL` | Yes | Gemini model identifier (e.g., `gemini-4-hydrogen`) |
| `CLOUDFLARE_R2_ACCOUNT_ID` | Optional | Cloudflare R2 account ID (falls back to `/tmp` if unconfigured) |
| `CLOUDFLARE_R2_ACCESS_KEY` | Optional | Cloudflare R2 access key |
| `CLOUDFLARE_R2_SECRET_KEY` | Optional | Cloudflare R2 secret key |
| `CLOUDFLARE_R2_BUCKET` | Optional | Cloudflare R2 bucket name (e.g., `procureshield-docs`) |