# DevFlow — Free Production Deployment Guide (Vercel + Render)

This guide walks you through deploying **DevFlow** 100% free using:
- **Frontend**: [Vercel](https://vercel.com) (React + Vite SPA)
- **Backend**: [Render](https://render.com) (Express API + BullMQ Worker)
- **Database**: [Neon](https://neon.tech) (Free Serverless PostgreSQL)
- **Redis Queue**: [Upstash](https://upstash.com) (Free Serverless Redis with TLS)

Total monthly cost: **$0.00 / month**.

---

## 🏛️ Free Tier Production Architecture

```
               ┌────────────────────────────────────────────────────────┐
               │                  User Browser                         │
               └───────────────────────────┬────────────────────────────┘
                                           │
                        HTTPS (React UI)   │   REST API Requests
                                           │
                     ┌─────────────────────┴──────────────────────┐
                     │                                            │
                     ▼                                            ▼
      ┌─────────────────────────────┐              ┌─────────────────────────────┐
      │       Vercel (Free)         │              │    Render Web Service (Free)│
      │  React + Vite SPA Hosting   │              │  Express REST API Server    │
      │  - Rewrites in vercel.json  │              │  - Port 10000 (HTTP traffic)│
      │  - Environment: VITE_API_URL│              │  - Spawns BullMQ Worker     │
      └─────────────────────────────┘              │    as an independent child  │
                                                   │    process (PID isolation)  │
                                                   └──────────────┬──────────────┘
                                                                  │
                                            ┌─────────────────────┴────────────────────┐
                                            │                                          │
                                            ▼                                          ▼
                             ┌─────────────────────────────┐            ┌─────────────────────────────┐
                             │        Neon.tech (Free)     │            │        Upstash (Free)       │
                             │  PostgreSQL 16 Database     │            │  Serverless Redis 7 (TLS)   │
                             │  - Users, Jobs, Logs        │            │  - BullMQ Queue & Worker    │
                             │  - Prisma schema migrations │            │  - Worker heartbeat registry│
                             └─────────────────────────────┘            └─────────────────────────────┘
```

---

## 📋 Prerequisites

Before starting, make sure you have:
1. Your code pushed to GitHub: [https://github.com/sourodeepsaha2/DevFlow](https://github.com/sourodeepsaha2/DevFlow)
2. Free accounts on:
   - [GitHub](https://github.com)
   - [Render](https://render.com)
   - [Vercel](https://vercel.com)
   - [Neon](https://neon.tech) (or Render Free PostgreSQL)
   - [Upstash](https://upstash.com) (or Redis Cloud)

---

## Step 1: Create Free Cloud Databases (2 Minutes)

### A. Free PostgreSQL on Neon
1. Go to [https://neon.tech](https://neon.tech) and sign up with GitHub.
2. Click **Create Project**, name it `devflow-db`, and choose PostgreSQL 16.
3. In your dashboard, copy the connection string under **Connection Details**:
   ```
   postgresql://username:password@ep-xyz.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```
4. Save this as your `DATABASE_URL`.

### B. Free Redis on Upstash
1. Go to [https://upstash.com](https://upstash.com) and log in.
2. Click **Create Database**:
   - Name: `devflow-redis`
   - Region: Select a region close to your database (e.g., US-East)
   - Type: Regional
   - Eviction: No eviction
3. Once created, scroll to the **Connect** section and select the **ioredis** or **Node** tab.
4. Copy the `rediss://...` connection URL:
   ```
   rediss://default:xxxxxxxx@us1-xyz.upstash.io:6379
   ```
5. Save this as your `REDIS_URL`.

---

## Step 2: Deploy Backend + Worker on Render (Free)

On Render's free tier, Background Worker services cost \$7/month. To keep deployment **100% free**, DevFlow includes a dedicated production runner (`npm --workspace=backend run render:start`).

This runner:
1. Applies Prisma schema migrations automatically (`prisma migrate deploy`).
2. Spawns the BullMQ worker as an independent OS process (isolated PID & event loop).
3. Starts the Express API server on the assigned port for health checks.

### Option 1: One-Click Deploy via Render Blueprint (Recommended)
1. In your [Render Dashboard](https://dashboard.render.com), click **New +** > **Blueprint**.
2. Connect your `DevFlow` GitHub repository.
3. Render will automatically detect `render.yaml`.
4. Fill in the required environment variables:
   - `DATABASE_URL`: Your Neon PostgreSQL connection string.
   - `REDIS_URL`: Your Upstash Redis connection string (`rediss://...`).
   - `CORS_ORIGIN`: `*` (or your Vercel URL once deployed).
5. Click **Apply**.

### Option 2: Manual Web Service Setup
If deploying manually:
1. In Render, click **New +** > **Web Service**.
2. Select your `DevFlow` repository.
3. Configure the settings:
   - **Name**: `devflow-api`
   - **Language**: `Node`
   - **Branch**: `main`
   - **Region**: US-East / Oregon (closest to your DB)
   - **Build Command**:
     ```bash
     npm install --include=dev && npm run prisma:generate && npm run build:backend
     ```
   - **Start Command**:
     ```bash
     npm --workspace=backend run render:start
     ```
   - **Plan**: `Free`
4. Expand **Advanced** and set **Health Check Path**: `/health`.
5. Under **Environment Variables**, add:

   | Key | Value | Description |
   | :--- | :--- | :--- |
   | `NODE_ENV` | `production` | Production environment flag |
   | `PORT` | `10000` | Port assigned by Render |
   | `DATABASE_URL` | `postgresql://...` | Neon PostgreSQL connection string |
   | `REDIS_URL` | `rediss://...` | Upstash Redis connection string |
   | `JWT_SECRET` | `generate-a-secure-32-char-random-string` | JWT token signing key |
   | `CORS_ORIGIN` | `*` | Allowed origins (update with Vercel URL) |
   | `QUEUE_NAME` | `devflow-jobs` | Centralized queue name |
   | `WORKER_CONCURRENCY` | `5` | Concurrent jobs per worker instance |

6. Click **Create Web Service**.
7. Wait 2–3 minutes for the build to finish. Once live, note your backend URL:
   `https://devflow-api.onrender.com`

---

## Step 3: Deploy Frontend on Vercel (Free)

1. Go to [https://vercel.com](https://vercel.com) and log in with GitHub.
2. Click **Add New...** > **Project**.
3. Import your `DevFlow` repository.
4. In the configuration screen:
   - **Framework Preset**: `Vite`
   - **Root Directory**: Click `Edit` and select `frontend`.
   - **Build Command**: `npm run build` (defaults to `tsc && vite build`)
   - **Output Directory**: `dist`
5. Expand **Environment Variables** and add:

   | Key | Value |
   | :--- | :--- |
   | `VITE_API_URL` | `https://devflow-api.onrender.com` (Your Render API URL) |

   > **Note**: Do not include a trailing slash in `VITE_API_URL`.

6. Click **Deploy**.
7. Vercel will build and deploy the SPA in ~45 seconds. You will receive your public URL:
   `https://devflow-frontend.vercel.app`

---

## Step 4: Lock Down CORS on Render (Optional but Recommended)

Now that you have your Vercel URL:
1. Go back to your [Render Dashboard](https://dashboard.render.com).
2. Select your `devflow-api` service > **Environment**.
3. Update `CORS_ORIGIN`:
   ```env
   CORS_ORIGIN=https://devflow-frontend.vercel.app
   ```
   *(Or keep `*` if you want to test from multiple preview deployments).*
4. Click **Save Changes**. Render will automatically re-deploy.

---

## Step 5: Verification & End-to-End Test

1. **Verify Backend Health**:
   Visit `https://devflow-api.onrender.com/health` in your browser. You should see:
   ```json
   {
     "status": "healthy",
     "services": {
       "api": { "status": "healthy" },
       "database": { "status": "healthy" },
       "redis": { "status": "healthy" }
     }
   }
   ```

2. **Open the Live Frontend**:
   Navigate to your Vercel URL: `https://devflow-frontend.vercel.app`.

3. **Register / Login**:
   Click **Fill Demo Account** or register a new developer account.

4. **Verify Autonomous Job Execution**:
   - Navigate to **Create Job** (`/jobs/new`).
   - Select the **Real-time Webhook Dispatcher** template.
   - Click **Create & Enqueue Job**.
   - Watch the live status transition in real time: `PENDING` ➔ `QUEUED` ➔ `PROCESSING` ➔ `COMPLETED`.
   - Inspect the live **Execution Timeline** and verify the BullMQ worker logs.

5. **Verify Cluster Telemetry**:
   - Open **Cluster Monitoring** (`/monitoring`).
   - Confirm BullMQ queue metrics and active worker heartbeats are streaming live.

---

## 💡 Free Tier Considerations & Tips

> [!NOTE]
> **Render Free Web Service Sleep Policy**:
> On Render's free tier, services automatically sleep after 15 minutes of inactivity. When a new request arrives, it may take 30–50 seconds to spin back up (cold start). Once awake, the API and worker process run at full speed.

> [!TIP]
> **Keep-Alive Uptime**:
> You can set up a free monitor using [UptimeRobot](https://uptimerobot.com) or [Cron-Job.org](https://cron-job.org) that pings `https://devflow-api.onrender.com/health` every 10 minutes to prevent cold starts during demos.
