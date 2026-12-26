# 10. DEPLOYMENT & DEVOPS SPECIFICATION

## 1. Cloud Topology & Live Environments
- **Source Repository:** `https://github.com/madi-anil/procureshield-ai`
- **Frontend:** React 19 + Vite + TypeScript deployed to **Vercel** (`https://procureshield-ai-dx2p.vercel.app`).
- **Backend:** Java 21 + Spring Boot 3.3.0 containerized and hosted on **Render** (`https://procureshield-ai-svd5.onrender.com/api/v1`; Free Web Service spins down on idle and incurs a cold start on the next request — never target Cloudflare Workers, which run JS/Wasm isolates rather than JVMs).
- **Database:** **Neon** managed **PostgreSQL 16** as the target free hosted Postgres provider (`?sslmode=require`; use Neon's **direct** non-pooler URL for `SPRING_DATASOURCE_URL` / `SPRING_FLYWAY_URL` so Flyway `V1`–`V9` advisory locks work reliably). *Caveat:* Render Free Postgres expires after 30 days (with a 14-day grace period before deletion).
- **Object Storage:** **Cloudflare R2** (S3-compatible bucket for SLA PDFs, logos, and certificates); `R2StorageService` falls back automatically to ephemeral `/tmp/procureshield-local-storage` when real R2 credentials are unset or set to `local-dev-*` placeholder values.
- **Environments & Subdomains:** `dev` / `api.dev` (`develop`), `stage` / `api.stage` (`stage`), and production (`main`).

## 2. Dockerfiles (`Backend/Dockerfile` & `frontend/Dockerfile`)
```dockerfile
# Backend/Dockerfile (Multi-stage Java 21 + Maven)
FROM maven:3.9.6-eclipse-temurin-21-alpine AS builder
WORKDIR /app
COPY pom.xml .
RUN mvn dependency:go-offline -B
COPY src ./src
RUN mvn clean package -DskipTests -B

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --from=builder /app/target/*.jar app.jar
USER appuser
EXPOSE 8080
ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "app.jar"]

```

```dockerfile
# frontend/Dockerfile (Multi-stage Node 22 + Nginx)
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_API_BASE_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

```

## 3. Local Orchestration (`docker/docker-compose.yml`)

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: procureshield_db
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-localpassword123}
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d procureshield_db"]
      interval: 5s
      timeout: 5s
      retries: 5

  backend:
    build:
      context: ../Backend
      dockerfile: Dockerfile
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "8080:8080"
    environment:
      SPRING_DATASOURCE_URL: jdbc:postgresql://db:5432/procureshield_db
      SPRING_DATASOURCE_USERNAME: postgres
      SPRING_DATASOURCE_PASSWORD: ${POSTGRES_PASSWORD:-localpassword123}
      JWT_SECRET: ${JWT_SECRET}
      CLOUDFLARE_R2_BUCKET: ${CLOUDFLARE_R2_BUCKET:-procureshield-docs}
      CLOUDFLARE_R2_ACCOUNT_ID: ${CLOUDFLARE_R2_ACCOUNT_ID}
      CLOUDFLARE_R2_ACCESS_KEY: ${CLOUDFLARE_R2_ACCESS_KEY}
      CLOUDFLARE_R2_SECRET_KEY: ${CLOUDFLARE_R2_SECRET_KEY}
      GEMINI_API_KEY: ${GEMINI_API_KEY}
      ADMIN_EMAIL: ${ADMIN_EMAIL}
      ADMIN_PASSWORD: ${ADMIN_PASSWORD}
      AI_MODEL: ${AI_MODEL:-gemini-2.5-flash}

  frontend:
    build:
      context: ../frontend
      dockerfile: Dockerfile
      args:
        VITE_API_BASE_URL: ${VITE_API_BASE_URL:-http://localhost:8080/api/v1}
    depends_on:
      - backend
    ports:
      - "3000:80"

```

## 4. GitHub Actions CI/CD (`.github/workflows/deploy.yml`)

The active workflow in `.github/workflows/deploy.yml` runs on pushes and pull requests to `develop`, `stage`, and `main`:
- **`backend-ci` (`Backend/`):** Provisions a PostgreSQL 16 service and runs `mvn clean verify` (all 14 unit test files + JaCoCo `>= 80%` line coverage enforcement across `com/procureshield/service/**`).
- **`frontend-ci` (`frontend/`):** Installs dependencies with `npm ci`, runs `npm run lint` (Oxlint), and verifies `npm run build` (`tsc -b && vite build`).
- **`docker-build-verify`:** On pushes to `main`, builds both `Backend/` and `frontend/` production Docker images (`push: false`).

Frontend production deployment is handled by **Vercel** (`https://procureshield-ai-dx2p.vercel.app`) with `VITE_API_BASE_URL=https://procureshield-ai-svd5.onrender.com/api/v1`, and backend container deployment is handled on **Render** (`https://procureshield-ai-svd5.onrender.com/api/v1`; verify health via `https://procureshield-ai-svd5.onrender.com/actuator/health`).

**JaCoCo enforcement (`Backend/pom.xml`).** `jacoco:check` enforces the following rule during `mvn clean verify`:

```xml
<plugin>
  <groupId>org.jacoco</groupId>
  <artifactId>jacoco-maven-plugin</artifactId>
  <executions>
    <execution><goals><goal>prepare-agent</goal></goals></execution>
    <execution>
      <id>report</id><phase>test</phase><goals><goal>report</goal></goals>
    </execution>
    <execution>
      <id>check</id><phase>verify</phase><goals><goal>check</goal></goals>
      <configuration>
        <includes><include>com/procureshield/service/**</include></includes>
        <rules>
          <rule>
            <element>BUNDLE</element>
            <limits>
              <limit><counter>LINE</counter><value>COVEREDRATIO</value><minimum>0.80</minimum></limit>
            </limits>
          </rule>
        </rules>
      </configuration>
    </execution>
  </executions>
</plugin>
```

## 5. Required Secrets & Env Vars

* **Database & Auth:** `SPRING_DATASOURCE_URL` *(for Neon hosted Postgres, use the direct non-pooler URL with `?sslmode=require` so Flyway `V1`–`V9` advisory locks work reliably; set `SPRING_FLYWAY_URL` separately only if runtime uses a pooler)*, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ALLOWED_ORIGINS` *(e.g. `https://procureshield-ai-dx2p.vercel.app`)*.
* **Cloudflare R2 & AI:** `CLOUDFLARE_R2_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY`, `CLOUDFLARE_R2_SECRET_KEY`, `CLOUDFLARE_R2_BUCKET` *(unset or `local-dev-*` placeholders fall back to ephemeral `/tmp/procureshield-local-storage`)*, `GEMINI_API_KEY`, `AI_MODEL` *(defaults to `gemini-2.5-flash`)*.
* **Frontend (Vercel):** `VITE_API_BASE_URL` *(`https://procureshield-ai-svd5.onrender.com/api/v1`)*.