# DevFlow — Distributed Job Processing and Workflow Orchestration Platform

DevFlow is a production-inspired, backend-heavy distributed job processing and workflow orchestration platform. It is engineered to demonstrate core backend systems concepts: asynchronous processing, message queues, distributed workers, configurable concurrency, exponential backoff retries, idempotency, failure recovery, and real-time execution monitoring.

---

## Architecture Overview (Day 1 Foundation)

```
[ Frontend: React + Vite + Tailwind ]
               |
          HTTP / Proxy
               |
               v
   [ Backend API Server: Express + TypeScript ]
          |                      |
     (Prisma ORM)             (ioredis)
          |                      |
          v                      v
[ PostgreSQL 16 (Docker) ]   [ Redis 7 (Docker) ]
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

---

## Directory Structure

```
devflow/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma        # Prisma data models and database connection
│   ├── src/
│   │   ├── config/
│   │   │   ├── database.ts      # Prisma client singleton and health checks
│   │   │   ├── env.ts           # Zod environment variable validation
│   │   │   └── redis.ts         # Redis connection and health checks
│   │   ├── controllers/
│   │   │   └── health.controller.ts # Health check controller
│   │   ├── middleware/
│   │   │   ├── error.middleware.ts  # Centralized error handler
│   │   │   └── requestLogger.middleware.ts # HTTP request logger
│   │   ├── routes/
│   │   │   ├── health.routes.ts # Health check route definition
│   │   │   └── index.ts         # Main router aggregator
│   │   ├── services/
│   │   │   └── health.service.ts # System & dependency health probes
│   │   ├── utils/
│   │   │   ├── errors.ts        # AppError hierarchy
│   │   │   └── logger.ts        # Structured logger
│   │   ├── app.ts               # Express application setup
│   │   └── server.ts            # HTTP server bootstrap and graceful shutdown
│   ├── tests/
│   │   └── health.test.ts       # Supertest API & health check tests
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

## Prerequisites

- **Node.js**: v20.x or v22.x LTS
- **NPM**: v10.x+
- **Docker & Docker Compose**: Docker Desktop running

---

## Setup & Running Locally

### 1. Start Infrastructure (PostgreSQL & Redis)

Start the PostgreSQL and Redis containers in the background:
```bash
docker compose up -d
```

Verify that the containers are running and healthy:
```bash
docker compose ps
```

### 2. Install Monorepo Dependencies

```bash
npm install
```

### 3. Generate Prisma Client & Push Database Schema

```bash
npm run prisma:generate
npm run prisma:db:push
```

### 4. Run the Backend API Server

In development mode with auto-reload:
```bash
npm run dev:backend
```
The backend starts at `http://localhost:5001`.

### 5. Run the Frontend Dashboard

In a separate terminal window:
```bash
npm run dev:frontend
```
The frontend starts at `http://localhost:5173` and proxies requests to `http://localhost:5001`.

---

## Verification & Testing

### Health Check Endpoint

Check the health status of the API, PostgreSQL, and Redis:
```bash
curl http://localhost:5001/health
```

Sample 200 OK Response:
```json
{
  "status": "healthy",
  "timestamp": "2026-11-25T15:33:49.896Z",
  "uptime": 12.34,
  "environment": "development",
  "system": {
    "nodeVersion": "v22.18.0",
    "memoryUsageMB": {
      "rss": 45.2,
      "heapTotal": 24.5,
      "heapUsed": 18.2
    }
  },
  "services": {
    "api": {
      "status": "healthy",
      "uptime": 12.34
    },
    "database": {
      "status": "healthy",
      "latencyMs": 4
    },
    "redis": {
      "status": "healthy",
      "latencyMs": 1
    }
  }
}
```
    }
  },
  "services": {
    "api": {
      "status": "healthy",
      "uptime": 12.34
    },
    "database": {
      "status": "healthy",
      "latencyMs": 4
    },
    "redis": {
      "status": "healthy",
      "latencyMs": 1
    }
  }
}
```

### Running Backend Tests

Run unit and integration tests with Vitest:
```bash
npm run test:backend
```
