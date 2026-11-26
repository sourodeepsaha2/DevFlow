# DevFlow — Distributed Job Processing and Workflow Orchestration Platform

DevFlow is a production-inspired, backend-heavy distributed job processing and workflow orchestration platform. It is engineered to demonstrate core backend systems concepts: asynchronous processing, message queues, distributed workers, configurable concurrency, exponential backoff retries, idempotency, failure recovery, and real-time execution monitoring.

---

## Architecture Overview

```
[ Frontend: React + Vite + Tailwind ]
               |
          HTTP / Proxy (5173 -> 5001)
               |
               v
   [ Backend API Server: Express + TypeScript (5001) ]
     ├── Authentication (JWT + Bcrypt)
     ├── Job Management (Validation, Transactions, Filtering)
     ├── Execution Tracing & Logs
     |
     ├── (Prisma ORM) ───────────> [ PostgreSQL 16 (Docker: 5434) ]
     └── (ioredis)   ───────────> [ Redis 7 (Docker: 6380) ]
```

### Day 1 Scope: Backend and Infrastructure Foundation
- **Monorepo setup**: Clean separation of `backend/` and `frontend/` using NPM workspaces.
- **Express + TypeScript Backend**: Strict TypeScript compiler options, structured logging, custom error hierarchies (`AppError`), and centralized error handling middleware.
- **Environment Validation**: Strict runtime configuration parsing and validation using Zod.
- **PostgreSQL & Prisma ORM**: PostgreSQL 16 configured in Docker, with singleton Prisma Client management and graceful teardown.
- **Redis Cache & Queue Store**: Redis 7 configured in Docker, connected via `ioredis` with health pinging and reconnect strategies.
- **Health Check Endpoint**: `GET /health` with real-time latency and status probes for API, PostgreSQL, and Redis.
- **Frontend Dashboard**: React + TypeScript + Tailwind CSS initial dashboard displaying system health metrics and latency.
- **Docker Compose**: Containerized database and cache services with automated health checks.

### Day 2 Scope: Core Job Management & Authentication
- **Data Modeling**: Complete Prisma models for `User`, `Job`, and `ExecutionLog` with enums (`JobStatus`, `JobPriority`, `LogLevel`), indexes, and cascade deletion.
- **Authentication**: JWT token issuance and verification, secure password hashing using `bcryptjs` (salt rounds: 10), and route-guard middleware (`authenticate`).
- **Job Creation & Transactions**: `POST /api/jobs` creating `Job` records with status `PENDING` and logging the creation event within an atomic Prisma transaction.
- **Job Retrieval & Scoping**: User-scoped queries preventing cross-tenant data access (returns `403 Forbidden` if another user attempts access).
- **Filtering & Pagination**: `GET /api/jobs` supporting pagination (`page`, `limit`) and filtering by `status` and `priority`.
- **Execution Logs**: `GET /api/jobs/:id/logs` providing granular audit logs for every lifecycle transition.
- **Retry Eligibility**: `POST /api/jobs/:id/retry` validating failed status eligibility, resetting status to `PENDING` for re-queuing, and recording an execution log.

---

## Directory Structure

```
devflow/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma        # Models: User, Job, ExecutionLog
│   ├── src/
│   │   ├── config/
│   │   │   ├── database.ts      # Prisma client singleton and health checks
│   │   │   ├── env.ts           # Zod environment variable validation
│   │   │   └── redis.ts         # Redis connection and health checks
│   │   ├── controllers/
│   │   │   ├── auth.controller.ts # Registration and Login controllers
│   │   │   ├── health.controller.ts # Health check controller
│   │   │   └── job.controller.ts  # Job CRUD & retry controllers
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts   # JWT Bearer token authentication guard
│   │   │   ├── error.middleware.ts  # Centralized error handler
│   │   │   ├── requestLogger.middleware.ts # HTTP request logger
│   │   │   └── validate.middleware.ts # Zod schema validation middleware
│   │   ├── routes/
│   │   │   ├── auth.routes.ts   # Auth routes (/api/auth)
│   │   │   ├── health.routes.ts # Health routes (/health)
│   │   │   ├── job.routes.ts    # Job routes (/api/jobs)
│   │   │   └── index.ts         # Main router aggregator
│   │   ├── services/
│   │   │   ├── auth.service.ts  # Authentication business logic
│   │   │   ├── health.service.ts # System & dependency health probes
│   │   │   └── job.service.ts   # Job management business logic & transactions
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
│   │   ├── app.ts               # Express application setup
│   │   └── server.ts            # HTTP server bootstrap and graceful shutdown
│   ├── tests/
│   │   ├── auth.test.ts         # Auth registration, login, and error tests
│   │   ├── health.test.ts       # Health endpoint & 404 tests
│   │   └── job.test.ts          # Job creation, listing, retrieval, security & retry tests
│   ├── package.json
│   └── tsconfig.json            # Strict TypeScript configuration
├── frontend/
│   ├── src/
│   │   ├── components/          # Reusable UI components
│   │   ├── pages/               # View pages
│   │   ├── services/            # API client services
│   │   ├── hooks/               # Custom React hooks
│   │   ├── App.tsx              # Health monitoring dashboard
│   │   ├── main.tsx             # React DOM entrypoint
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
| `JWT_SECRET` | `devflow_super_secret_jwt_key_for_development_32_bytes` | Secret key for signing and verifying JWT tokens (min 16 chars) |

---

## API Reference

### 1. Authentication APIs

#### Register User
- **Endpoint**: `POST /api/auth/register`
- **Request Body**:
```json
{
  "email": "developer@devflow.io",
  "password": "password123",
  "name": "Jane Developer"
}
```
- **Response (201 Created)**:
```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "user": {
      "id": "c76a91d1-6782-4f3b-b9f1-d9a24ec081b2",
      "email": "developer@devflow.io",
      "name": "Jane Developer",
      "createdAt": "2026-11-26T20:20:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

#### Login User
- **Endpoint**: `POST /api/auth/login`
- **Request Body**:
```json
{
  "email": "developer@devflow.io",
  "password": "password123"
}
```
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": "c76a91d1-6782-4f3b-b9f1-d9a24ec081b2",
      "email": "developer@devflow.io",
      "name": "Jane Developer",
      "createdAt": "2026-11-26T20:20:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

---

### 2. Job Management APIs

*All Job endpoints require the `Authorization: Bearer <token>` header.*

#### Create a Job
- **Endpoint**: `POST /api/jobs`
- **Request Body**:
```json
{
  "name": "Generate Monthly Report",
  "payload": {
    "reportType": "financial_summary",
    "quarter": "Q4",
    "year": 2026
  },
  "priority": "HIGH",
  "maxAttempts": 3,
  "scheduledAt": "2026-11-27T08:00:00.000Z"
}
```
- **Response (201 Created)**:
```json
{
  "success": true,
  "message": "Job created successfully",
  "data": {
    "id": "fbd7721c-211c-4053-9e54-01ec2d64cc8d",
    "userId": "c76a91d1-6782-4f3b-b9f1-d9a24ec081b2",
    "name": "Generate Monthly Report",
    "payload": {
      "reportType": "financial_summary",
      "quarter": "Q4",
      "year": 2026
    },
    "status": "PENDING",
    "priority": "HIGH",
    "attempts": 0,
    "maxAttempts": 3,
    "scheduledAt": "2026-11-27T08:00:00.000Z",
    "startedAt": null,
    "completedAt": null,
    "failedAt": null,
    "idempotencyKey": null,
    "createdAt": "2026-11-26T20:22:00.000Z",
    "updatedAt": "2026-11-26T20:22:00.000Z"
  }
}
```

#### List Jobs (With Pagination & Filters)
- **Endpoint**: `GET /api/jobs?page=1&limit=10&status=PENDING&priority=HIGH`
- **Response (200 OK)**:
```json
{
  "success": true,
  "data": [
    {
      "id": "fbd7721c-211c-4053-9e54-01ec2d64cc8d",
      "userId": "c76a91d1-6782-4f3b-b9f1-d9a24ec081b2",
      "name": "Generate Monthly Report",
      "payload": { "reportType": "financial_summary" },
      "status": "PENDING",
      "priority": "HIGH",
      "attempts": 0,
      "maxAttempts": 3,
      "createdAt": "2026-11-26T20:22:00.000Z",
      "updatedAt": "2026-11-26T20:22:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

#### Get Specific Job
- **Endpoint**: `GET /api/jobs/:id`
- **Response (200 OK)**:
```json
{
  "success": true,
  "data": {
    "id": "fbd7721c-211c-4053-9e54-01ec2d64cc8d",
    "userId": "c76a91d1-6782-4f3b-b9f1-d9a24ec081b2",
    "name": "Generate Monthly Report",
    "payload": { "reportType": "financial_summary" },
    "status": "PENDING",
    "priority": "HIGH",
    "attempts": 0,
    "maxAttempts": 3,
    "createdAt": "2026-11-26T20:22:00.000Z",
    "updatedAt": "2026-11-26T20:22:00.000Z"
  }
}
```

#### Get Job Execution Logs
- **Endpoint**: `GET /api/jobs/:id/logs`
- **Response (200 OK)**:
```json
{
  "success": true,
  "data": [
    {
      "id": "a7ef48c7-51e1-4583-a161-2b65cbbf42e5",
      "jobId": "fbd7721c-211c-4053-9e54-01ec2d64cc8d",
      "level": "INFO",
      "message": "Job created with initial status PENDING",
      "metadata": {
        "priority": "HIGH",
        "maxAttempts": 3
      },
      "createdAt": "2026-11-26T20:22:00.000Z"
    }
  ]
}
```

#### Retry a Failed Job
- **Endpoint**: `POST /api/jobs/:id/retry`
- **Note**: Only jobs in `FAILED` status are eligible for retry.
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Job retry scheduled successfully",
  "data": {
    "id": "fbd7721c-211c-4053-9e54-01ec2d64cc8d",
    "status": "PENDING",
    "failedAt": null,
    "updatedAt": "2026-11-26T20:25:00.000Z"
  }
}
```

---

## Setup & Running Locally

### 1. Start Infrastructure (PostgreSQL & Redis)
```bash
docker compose up -d
docker compose ps
```

### 2. Install Dependencies & Sync Database
```bash
npm install
npm run prisma:validate
npm run prisma:generate
npm run prisma:db:push
```

### 3. Run Backend API Server
```bash
npm run dev:backend
```
Server runs on: `http://localhost:5001` (Health endpoint: `http://localhost:5001/health`)

### 4. Run Frontend Dashboard
```bash
npm run dev:frontend
```
Frontend runs on: `http://localhost:5173`

---

## Testing

Run all unit and integration tests across Auth, Jobs, and Health:
```bash
npm run test:backend
```

**Test Output:**
```
 ✓ tests/health.test.ts (3 tests)
 ✓ tests/auth.test.ts (7 tests)
 ✓ tests/job.test.ts (18 tests)

 Test Files  3 passed (3)
      Tests  28 passed (28)
```
