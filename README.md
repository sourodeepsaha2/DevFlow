# DevFlow — Distributed Job Processing & Workflow Orchestration Platform

DevFlow is a production-inspired, backend-heavy distributed job processing and workflow orchestration platform built with Node.js, Express, TypeScript, PostgreSQL 16, Prisma ORM, Redis 7, BullMQ, and React with Tailwind CSS.

Engineered to demonstrate enterprise-grade distributed systems patterns, DevFlow features asynchronous processing, message queues, autonomous worker processes, configurable concurrency, exponential backoff retries, database-backed idempotency, delayed job scheduling, graceful job cancellation, real-time worker heartbeats, and an interactive developer dashboard.

---

## Architecture Overview

```
                                    ┌────────────────────────────────────────────────┐
                                    │    React 18 + Vite + Tailwind CSS (Port 5173)   │
                                    │  - Real-time Polling & Telemetry Dashboards    │
                                    │  - Formatted JSON Editors & Stepped Timelines  │
                                    └───────────────────────┬────────────────────────┘
                                                            │ HTTP / Proxy (Port 5173 -> 5001)
                                                            ▼
                                    ┌────────────────────────────────────────────────┐
                                    │  Express + TypeScript REST API Server (5001)   │
                                    │  - JWT Bearer Authentication (Bcrypt Hashing)  │
                                    │  - Zod Request Validation & Error Handling     │
                                    │  - Idempotency & Conflict Interception (P2002) │
                                    │  - BullMQ Job Producer Service                 │
                                    └───────────────┬────────────────┬───────────────┘
                                                    │                │
                             Database Transactions  │                │ Job Enqueueing / Monitoring
                             (Prisma ORM)           ▼                ▼ (ioredis / BullMQ)
                                    ┌──────────────────┐    ┌────────────────────────┐
                                    │  PostgreSQL 16   │    │        Redis 7         │
                                    │  Docker Port 5434│    │    Docker Port 6380    │
                                    └─────────▲────────┘    └───────────┬────────────┘
                                              │                         │
                                              │                         │ Queue: devflow-jobs
                                              │ State Machine & Logs    │ (Priority Dequeueing)
                                              │ (PROCESSING/COMPLETED)  ▼
                                    ┌─────────┴──────────────────────────────────────┐
                                    │   Independent Distributed Worker Process       │
                                    │            (`npm run worker`)                  │
                                    │  - Configurable Concurrency (WORKER_CONCURRENCY)│
                                    │  - Exponential Backoff & Automatic Retries     │
                                    │  - Redis TTL Heartbeat Publisher (15s TTL)     │
                                    │  - Startup Orphaned Job Recovery Engine        │
                                    └────────────────────────────────────────────────┘
```

---

## Key Features by Milestone

### Day 1: Foundation & Infrastructure
- **Monorepo Architecture**: Clean separation between `backend/` and `frontend/` using NPM workspaces.
- **Express + TypeScript Core**: Strict compiler options, structured logging with Winston/Morgan, custom error hierarchies (`AppError`, `NotFoundError`, `ConflictError`, etc.), and centralized error-handling middleware.
- **Zod Environment Validation**: Fail-fast runtime parsing and validation of all environment configurations.
- **Containerized Infrastructure**: Docker Compose configuration running PostgreSQL 16 (port `5434`) and Redis 7 (port `6380`) with automated health checks.
- **System Health Probes**: `GET /health` with real-time connectivity and latency measurements for PostgreSQL and Redis.

### Day 2: Core Job Management & Authentication
- **Data Modeling**: Complete Prisma models for `User`, `Job`, and `ExecutionLog` with enums (`JobStatus`, `JobPriority`, `LogLevel`), indexes, and cascade deletion.
- **Authentication**: JWT token issuance and verification, secure password hashing using `bcryptjs` (salt rounds: 10), and route-guard middleware (`authenticate`).
- **User-Scoped Queries**: Strict multi-tenant isolation ensuring users can only read and mutate their own jobs (`403 Forbidden` on unauthorized access).
- **Filtering & Pagination**: `GET /api/jobs` supporting pagination (`page`, `limit`) and filtering by `status` and `priority`.
- **Audit Execution Logs**: Chronological log trail (`ExecutionLog`) capturing all state machine transitions.

### Day 3: BullMQ & Distributed Worker Engine
- **Decoupled Worker Architecture**: The worker runs as an autonomous Node.js process (`npm run worker`), completely decoupled from the Express API server.
- **Dedicated Queue Configuration**: BullMQ client configuration on queue `devflow-jobs` utilizing a dedicated Redis connection with `maxRetriesPerRequest: null`.
- **Atomic State Transitions**: `JobExecutionService` orchestrating database state updates:
  - `PENDING` → `QUEUED` (when pushed to BullMQ)
  - `QUEUED` → `PROCESSING` (when worker starts processing; sets `startedAt`, increments `attempts`)
  - `PROCESSING` → `COMPLETED` (sets `completedAt`, stores execution result)
  - `PROCESSING` → `FAILED` (sets `failedAt`, stores error stack)
- **Priority-Based Scheduling**: Numeric priority weights mapped to BullMQ (`CRITICAL` = 1, `HIGH` = 2, `NORMAL` = 3, `LOW` = 4).
- **Configurable Worker Concurrency**: Concurrency managed via `WORKER_CONCURRENCY=5`, enabling multiple simultaneous asynchronous tasks per worker process.

### Day 4: Reliability, Retries & Failure Recovery
- **Automatic Retries**: BullMQ retry configuration driven by `job.maxAttempts`. Each execution attempt is tracked accurately and incremented exactly once per execution in PostgreSQL.
- **Non-Terminal vs Terminal Failure**: On non-terminal failure (`attempts < maxAttempts`), the job moves to `RETRYING` (not `FAILED`) and schedules retry with exponential backoff. Status only becomes `FAILED` with `failedAt` timestamp once all attempts are exhausted.
- **Exponential Backoff**: Configurable base delay (`QUEUE_RETRY_BASE_DELAY_MS=2000`) and cap (`QUEUE_RETRY_MAX_DELAY_MS=30000`). BullMQ backoff schedules retries with doubling delays (2s, 4s, 8s...). Detailed audit logs capture retry scheduling.
- **Delayed Job Scheduling**: Supports `scheduledAt` (ISO 8601). Future timestamps calculate millisecond delays before worker dequeue; past timestamps execute immediately without delay (`delay = 0`).
- **Database-Backed Idempotency**:
  - Enforced via composite unique constraint: `@@unique([userId, idempotencyKey])`.
  - Replayed identical requests return the existing job (201 OK) without duplicate BullMQ submissions.
  - Conflicting payloads with an existing idempotency key return `409 Conflict`.
  - Handles concurrent racing requests gracefully via Prisma `P2002` exception interception and payload equivalence evaluation.
  - Supports both `idempotencyKey` body property and `Idempotency-Key` / `x-idempotency-key` HTTP headers.
- **Job Cancellation**:
  - Endpoint `POST /api/jobs/:id/cancel` allows users to cancel `PENDING`, `QUEUED`, or `RETRYING` jobs.
  - Atomic conditional update prevents race conditions with concurrent worker pickup.
  - Cancelled jobs are removed from BullMQ and audit logs record the cancellation event.
  - Cancellation is rejected (`400 Bad Request`) if the job is already `PROCESSING`, `COMPLETED`, or `FAILED`.
- **Worker Crash & Stalled Job Recovery**:
  - Configurable worker lock duration (`WORKER_LOCK_DURATION_MS=30000`), stalled check interval (`WORKER_STALLED_INTERVAL_MS=15000`), and max stalled count (`WORKER_MAX_STALLED_COUNT=2`).
  - Worker listens to `stalled` events and BullMQ automatically reclaims orphaned tasks.
  - `ReconciliationService` on worker startup detects un-enqueued orphaned jobs in PostgreSQL and re-enqueues them with audit logs.

### Day 5: Frontend Dashboard, Monitoring & Final Delivery
- **Developer-Focused SaaS Dashboard**: Dark-first interface styled with Tailwind CSS, Lucide icons, subtle borders, and monospace font accents.
- **Client-Side SPA Architecture**: React 18, Vite, and `react-router-dom` with `ProtectedRoute` guards and automatic session recovery.
- **Interactive Views**:
  - **Overview (`/dashboard`)**: Real-time KPI summary (Total, Queued, Processing, Completed, Failed, Retrying, Cancelled, Pending), cluster health cards, and recent jobs table.
  - **Jobs List (`/jobs`)**: Server-side filterable, searchable, and paginated table with quick actions (Inspect, Retry, Cancel).
  - **Job Creation (`/jobs/new`)**: Job creation form featuring syntax-highlighted JSON editing, validation, and pre-built templates for common tasks.
  - **Job Details (`/jobs/:id`)**: Dual-pane view presenting job metadata, formatted JSON payload, and a stepped execution timeline.
  - **Worker & Queue Telemetry (`/monitoring`)**: Real-time BullMQ queue metrics (Waiting, Active, Delayed, Completed, Failed), active worker instance registry with Redis TTL heartbeats, and cluster latency monitors.
- **Real-Time Polling**: Automatic polling (2.5s on active job details, 5s on dashboard & monitoring) with clean timer teardown on unmount.

---

## Directory Structure

```
devflow/
├── backend/
│   ├── prisma/
│   │   ├── migrations/          # Version-controlled SQL migrations
│   │   └── schema.prisma        # Models: User, Job, ExecutionLog
│   ├── src/
│   │   ├── config/
│   │   │   ├── database.ts      # Prisma client singleton and health checks
│   │   │   ├── env.ts           # Zod environment variable validation
│   │   │   ├── queue.ts         # BullMQ queue names, connection options, priority map
│   │   │   └── redis.ts         # ioredis client singleton
│   │   ├── controllers/
│   │   │   ├── auth.controller.ts # Registration and Login controllers
│   │   │   ├── health.controller.ts # Health check controller
│   │   │   ├── job.controller.ts  # Job CRUD, retry, cancellation, stats controllers
│   │   │   └── monitoring.controller.ts # Queue & worker telemetry controller
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts   # JWT Bearer token authentication guard
│   │   │   ├── error.middleware.ts  # Centralized error handler
│   │   │   ├── requestLogger.middleware.ts # HTTP request logger
│   │   │   └── validate.middleware.ts # Zod schema validation middleware
│   │   ├── processors/
│   │   │   └── job.processor.ts # BullMQ task execution processor
│   │   ├── queues/
│   │   │   ├── job.producer.ts  # Job enqueueing, delay calculation & backoff
│   │   │   └── job.queue.ts     # BullMQ Queue singleton and lifecycle
│   │   ├── routes/
│   │   │   ├── auth.routes.ts   # Auth routes (/api/auth)
│   │   │   ├── health.routes.ts # Health routes (/health)
│   │   │   ├── job.routes.ts    # Job routes (/api/jobs)
│   │   │   ├── monitoring.routes.ts # Monitoring routes (/api/monitoring)
│   │   │   └── index.ts         # Main router aggregator
│   │   ├── services/
│   │   │   ├── auth.service.ts  # Authentication business logic
│   │   │   ├── heartbeat.service.ts # Redis worker heartbeat publisher & tracker
│   │   │   ├── health.service.ts # System & dependency health probes
│   │   │   ├── job.service.ts   # Job CRUD, idempotency & cancellation
│   │   │   ├── job-execution.service.ts # State machine (PROCESSING/RETRYING/COMPLETED/FAILED)
│   │   │   ├── monitoring.service.ts # Queue & worker metrics aggregation
│   │   │   └── reconciliation.service.ts # Orphaned job startup recovery
│   │   ├── types/
│   │   │   └── express.d.ts     # Request.user type extensions
│   │   ├── utils/
│   │   │   ├── errors.ts        # AppError hierarchy
│   │   │   ├── jwt.ts           # JWT sign and verify helpers
│   │   │   ├── logger.ts        # Structured logger
│   │   │   └── password.ts      # Password hashing & verification
│   │   ├── validators/
│   │   │   ├── auth.validator.ts # Zod schemas for register/login
│   │   │   └── job.validator.ts  # Zod schemas for jobs and queries
│   │   ├── workers/
│   │   │   └── job.worker.ts    # BullMQ worker initialization and lifecycle
│   │   ├── app.ts               # Express application setup
│   │   ├── server.ts            # HTTP API server entrypoint
│   │   └── worker.ts            # Independent Worker process entrypoint
│   ├── tests/
│   │   ├── auth.test.ts         # Auth registration, login, and error tests
│   │   ├── health.test.ts       # Health endpoint & 404 tests
│   │   ├── job.test.ts          # Job creation, listing, retrieval, security & retry tests
│   │   ├── queue.test.ts        # BullMQ queue, worker lifecycle & concurrency tests
│   │   ├── reliability.test.ts  # Retries, backoff, idempotency, cancellation & recovery tests
│   │   └── e2e-acceptance.test.ts # End-to-end acceptance criteria suite
│   ├── package.json
│   └── tsconfig.json            # Strict TypeScript configuration
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/          # Badge, PriorityBadge, Card, Button, Modal, Skeleton
│   │   │   ├── layout/          # Layout, Sidebar, Header
│   │   │   └── timeline/        # ExecutionTimeline
│   │   ├── context/
│   │   │   ├── AuthContext.tsx  # JWT authentication context
│   │   │   └── ToastContext.tsx # Toast notification system
│   │   ├── pages/
│   │   │   ├── LoginPage.tsx    # /login
│   │   │   ├── RegisterPage.tsx # /register
│   │   │   ├── DashboardPage.tsx # /dashboard
│   │   │   ├── JobsListPage.tsx # /jobs
│   │   │   ├── JobCreatePage.tsx # /jobs/new
│   │   │   ├── JobDetailsPage.tsx # /jobs/:id
│   │   │   └── MonitoringPage.tsx # /monitoring
│   │   ├── services/            # API client and feature services
│   │   ├── types/               # TypeScript interfaces
│   │   ├── App.tsx              # Router and Route guards
│   │   ├── main.tsx             # React entrypoint
│   │   └── index.css            # Tailwind directives
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── docker-compose.yml           # PostgreSQL 16 & Redis 7 containers
├── package.json                 # Monorepo NPM workspace configuration
└── README.md
```

---

## Environment Variables

Configured in `.env` (or `.env.example` template):

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Runtime environment (`development`, `production`, `test`) |
| `PORT` | `5001` | Backend HTTP API server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed CORS origins for frontend requests |
| `DATABASE_URL` | `postgresql://devflow:devflow_password@localhost:5434/devflow?schema=public` | PostgreSQL connection URL |
| `POSTGRES_PORT` | `5434` | Host port for PostgreSQL Docker container |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6380` | Host port for Redis Docker container |
| `QUEUE_NAME` | `devflow-jobs` | BullMQ queue name for distributed job orchestration |
| `WORKER_CONCURRENCY` | `5` | Concurrency setting for worker process (number of parallel jobs) |
| `QUEUE_RETRY_BASE_DELAY_MS` | `2000` | Base delay in milliseconds for exponential backoff |
| `QUEUE_RETRY_MAX_DELAY_MS` | `30000` | Maximum capped backoff delay in milliseconds |
| `WORKER_LOCK_DURATION_MS` | `30000` | BullMQ worker lock duration in milliseconds |
| `WORKER_STALLED_INTERVAL_MS` | `15000` | Interval to check for stalled jobs in milliseconds |
| `WORKER_MAX_STALLED_COUNT` | `2` | Maximum stalled recoveries before job failure |
| `JWT_SECRET` | `devflow_super_secret_jwt_key_for_development_32_bytes` | Secret key for signing and verifying JWT tokens (min 16 chars) |

---

## API Reference

### Authentication
- `POST /api/auth/register` — Register a new developer account *(rate-limited)*
- `POST /api/auth/login` — Authenticate and receive a signed JWT token *(rate-limited)*
- `GET /api/auth/me` — Retrieve the currently authenticated user profile

### Jobs
- `POST /api/jobs` — Enqueue a new background job (supports `idempotencyKey`, `scheduledAt`, `priority`, `maxAttempts`)
- `GET /api/jobs` — List user jobs (supports `page`, `limit`, `status`, `priority`, `search`)
- `GET /api/jobs/stats` — Retrieve aggregated job counts grouped by status for the authenticated user
- `GET /api/jobs/:id` — Retrieve a single job by UUID (user-scoped)
- `GET /api/jobs/:id/logs` — Retrieve chronological execution audit logs for a job
- `POST /api/jobs/:id/retry` — Manually retry an eligible `FAILED` job
- `POST /api/jobs/:id/cancel` — Cancel an eligible `PENDING`, `QUEUED`, or `RETRYING` job
- `DELETE /api/jobs/:id` — Permanently delete a terminal job (`COMPLETED`, `FAILED`, or `CANCELLED`) and its logs

### Monitoring, Security & Observability
- `GET /api/monitoring/stats` — Real-time telemetry (BullMQ queue counts, active worker instances, system latencies)
- `GET /health` — Infrastructure health check (PostgreSQL and Redis connectivity & response latencies)
- **Correlation Tracing**: Every request/response carries an `X-Request-Id` header propagated into logs and error payloads
- **Security Hardening**: Baseline HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), disabled `X-Powered-By`, sliding-window auth rate limiting, and normalized CORS matching

---

## Complete Job Lifecycle Walkthrough

```
1. Client POST /api/jobs
   │
   ├─► Idempotency Check: Composite lookup on (userId, idempotencyKey).
   │   └─► If matching record exists, return it (HTTP 201) without re-queueing.
   │
   ├─► Save to PostgreSQL with status PENDING within an atomic Prisma transaction.
   │
   ├─► JobProducer enqueues to Redis BullMQ:
   │   ├─► priority weight mapping (CRITICAL=1, HIGH=2, NORMAL=3, LOW=4)
   │   ├─► exponential backoff settings (base delay 2000ms, factor 2)
   │   └─► delay calculation for scheduledAt (0ms for past timestamps)
   │
   └─► On enqueue success: update status to QUEUED and record execution log.
       (If Redis fails: job remains safely PENDING for recovery).

2. Worker Process (`npm run worker`)
   │
   ├─► Startup: Reconciles orphaned PENDING jobs and publishes Redis TTL heartbeat.
   │
   ├─► Worker picks up job from BullMQ:
   │   └─► State Transition: Status -> PROCESSING, attempts incremented by 1.
   │
   ├─► Processor executes simulated or actual asynchronous task:
   │   │
   │   ├─► On Success:
   │   │   └─► Status -> COMPLETED, completedAt set, output stored, execution log recorded.
   │   │
   │   └─► On Error:
   │       ├─► If attempts < maxAttempts:
   │       │   └─► Status -> RETRYING. BullMQ schedules next attempt with exponential backoff.
   │       │
   │       └─► If attempts >= maxAttempts:
   │           └─► Status -> FAILED (terminal), failedAt set, error stack logged.

3. User Actions (Frontend / API)
   ├─► Manual Retry: On FAILED jobs, resets status to PENDING and re-enqueues to BullMQ.
   └─► Cancel: On PENDING/QUEUED/RETRYING jobs, atomically sets CANCELLED and discards from BullMQ.
```

---

## Getting Started

### 1. Start Infrastructure (PostgreSQL & Redis)
Ensure Docker Desktop is running, then start the backing containers:
```bash
npm run docker:up
docker compose ps
```
PostgreSQL will be accessible on port `5434` and Redis on port `6380`.

### 2. Install Dependencies, Validate Schema & Run Migrations
```bash
npm install
npm run prisma:validate
npm run prisma:generate
npm run prisma:migrate
```

### 3. Build Backend & Frontend
```bash
npm run build
```

### 4. Start the Application

Open three terminal windows:

**Terminal 1: Start Backend API Server**
```bash
npm run dev:backend
```
The API server starts on `http://localhost:5001`.

**Terminal 2: Start Distributed Worker Process**
```bash
npm run worker
```
The worker reconciles orphaned jobs, registers its heartbeat in Redis, and polls the `devflow-jobs` queue.

**Terminal 3: Start Frontend Dashboard**
```bash
npm run dev:frontend
```
Open your browser to `http://localhost:5173`.

---

## Running the Automated Test Suite

DevFlow includes a comprehensive automated test suite built with Vitest and Supertest:

```bash
npm run test:backend
```

**Test Suite Coverage:**
```
 ✓ tests/health.test.ts (3 tests)
 ✓ tests/auth.test.ts (9 tests)
 ✓ tests/job.test.ts (20 tests)
 ✓ tests/queue.test.ts (6 tests)
 ✓ tests/reliability.test.ts (8 tests)
 ✓ tests/e2e-acceptance.test.ts (7 tests)
 ✓ tests/security.test.ts (8 tests)

 Test Files  7 passed (7)
      Tests  61 passed (61)
```

---

## Free Production Deployment (Vercel + Render)

DevFlow is pre-configured for **100% free cloud deployment** with zero hosting fees:
- **Frontend**: [Vercel](https://vercel.com) (Vite React SPA with rewrite rules in `vercel.json`)
- **Backend API & Worker**: [Render](https://render.com) (Unified web service runner via `render.yaml`)
- **Database**: [Neon](https://neon.tech) (Free serverless PostgreSQL)
- **Redis Queue**: [Upstash](https://upstash.com) (Free serverless Redis with TLS)

For complete step-by-step instructions with environment variable references and architecture diagrams, see:
👉 **[DEPLOYMENT.md](file:///Users/sourodeepsaha/Desktop/DF/DEPLOYMENT.md)**

---

## Known Limitations & Production Roadmap

1. **Token Storage**:
   - In this MVP, JWT tokens are stored client-side in `localStorage` for responsive client-side routing. In an enterprise environment, storing authentication tokens in `HttpOnly`, `SameSite=Strict`, `Secure` cookies with CSRF tokens is recommended.
2. **WebSocket Subscriptions**:
   - The current dashboard relies on lightweight, self-healing HTTP polling (every 2.5s to 5s). For extreme real-time scale, Redis Pub/Sub combined with Server-Sent Events (SSE) or WebSockets can be introduced.
3. **Multi-Region Queues**:
   - Designed for single-cluster Redis and PostgreSQL deployments. Global multi-region replication requires distributed Redis clustering.
