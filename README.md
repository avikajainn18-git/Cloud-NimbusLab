# NimbusLab — Mini IaaS Cloud Console

## 1. Project Overview

- **Project name:** NimbusLab
- **Student name:** Avika Jain
- **University roll number:** `2500320100349` (also set via `ROLL_NO` env var)
- **Section:** CSE 14
- **Problem chosen:** Problem 1 — NimbusLab (Mini IaaS Console)
- **Summary:** Multi-tenant mini IaaS console for VM placement, lifecycle, live migration, and event-log billing.

---

## 2. System Parameters

All Problem 1 parameters are stored in a single configuration file: **[`backend/src/config/system.js`](backend/src/config/system.js)**.

| Parameter | Value |
| --- | --- |
| Physical hosts | `4` (`host-1` to `host-4`) |
| Each host | `16` physical cores, `32` GB RAM |
| CPU overcommit | `1.5` (`24` vCPU per host; RAM is never overcommitted) |
| Default placement | `Best-Fit` (admin can switch to `First-Fit`, persisted in MongoDB) |
| Billing rate | `₹3` per vCPU-hour and `₹0.50` per GB-hour of RAM (Running periods only) |
| OS image catalogue | 5 images (Ubuntu 24.04 LTS, Debian 12, Rocky Linux 9, Ubuntu Python & DS Lab, Alpine 3.20) |

---

## 3. Technical Architecture

Diagram file: [`docs/architecture.svg`](docs/architecture.svg) (export to PNG or PDF before uploading to the form).

```mermaid
flowchart LR
  U["Users (Admin / Tenants)"] -->|HTTPS| FE["Frontend: React + Vite (Vercel Hobby)"]
  FE -->|REST API + JWT| BE["Backend: Node.js + Express (Render Free)"]
  BE -->|Mongoose / TLS SRV| DB["Database: MongoDB Atlas M0 (512 MB Free)"]
  E["Evaluators"] -->|"GET /health"| BE
```

| Layer | Service / Platform | Service Model | Why Chosen |
| --- | --- | --- | --- |
| **Frontend (UI)** | React + Vite on **Vercel Hobby** | **PaaS** (managed static hosting & global CDN) | Instant Git deploys, SPA rewrites, zero server ops, free forever without a card. |
| **Backend (API)** | Node.js + Express on **Render Free** | **PaaS** (managed web service) | Stateless REST API with environment-based secrets, auto-deploys from GitHub, free tier. |
| **Database** | **MongoDB Atlas M0** | **DBaaS / PaaS** | Persistent cloud NoSQL database (512 MB free forever) storing hosts, VMs, event logs, users, and active placement policy. Survives server sleeps/redeploys. |
| **Source Code** | **GitHub** (public repository) | **SaaS** | Version control, commit verification via `/health`, CI/CD trigger for Vercel & Render. |
| **Object Storage** | Not required | — | No uploaded media or binary blobs are used. |

---

## 4. Proof of Zero Cost

- **GitHub:** Free public repository
- **Vercel Hobby:** Free personal tier (no card required)
- **Render Free:** Free web service tier (750 instance hours/month; sleeps after 15 min idle)
- **MongoDB Atlas M0:** Free shared cluster (512 MB storage, free forever)

> **Confirmation:** No credit or debit card was entered, and no paid or pay-as-you-go plan was activated on any service.

---

## 5. Scaling to 800 Users

If all 800 students open NimbusLab simultaneously:

1. **What fails first:**
   - The **single Render Free web service instance** (limited CPU/512 MB RAM and cold-start sleep) will saturate first under concurrent JWT auth (`bcryptjs` hashing) and API polling.
   - **MongoDB Atlas M0** connection limit (~500 concurrent connections) and shared IOPS throttle next, especially if `/api/tenants/:id/bill` scans large unpaginated event logs.
2. **How elasticity handles it:**
   - **Frontend (Vercel CDN):** Automatically serves static assets from edge nodes with zero bottleneck.
   - **Backend (Horizontal scaling / Serverless):** Because the Express API is **stateless** (JWT auth, zero local file or session memory), we can scale out to multiple instances behind a load balancer or deploy serverless functions on demand.
   - **Database:** Use connection pooling (`maxPoolSize`), compound indexes (already configured on `tenantId`, `vmId`, `hostId`, `status`, `timestamp`), paginated event queries, and Atlas tier auto-scaling / read replicas when needed.
   - **Billing efficiency:** Materialize closed monthly snapshots while keeping `EventLog` as the immutable source of truth.

---

## 6. Setup and API

### Run Locally

```bash
# 1. Backend
cd backend
npm install
cp .env.example .env   # Fill in MONGODB_URI and JWT_SECRET
npm run dev            # Starts on http://localhost:5000

# 2. Frontend (new terminal)
cd frontend
npm install
cp .env.example .env   # Set VITE_API_URL=http://localhost:5000
npm run dev            # Starts on http://localhost:5173

# 3. Logic unit tests (no DB required)
cd backend
npm run test:logic
```

### Environment Variables (from `.env.example`)

**Backend (`backend/.env.example`):**
- `PORT` — HTTP port (default `5000`)
- `NODE_ENV` — `development` or `production`
- `MONGODB_URI` — MongoDB Atlas connection string
- `JWT_SECRET` — Secret key for signing JWT tokens (min 16 chars in production)
- `CORS_ORIGIN` — Allowed frontend origin(s), comma-separated
- `ROLL_NO` — Student university roll number returned by `GET /health`
- `GIT_COMMIT` — Optional short commit override (auto-reads `RENDER_GIT_COMMIT` or `git rev-parse`)
- `SEED_DEMO_USERS` — `true` to idempotently create default evaluator accounts
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — Admin account credentials for seeding
- `TENANT_DEFAULT_PASSWORD` — Default password for seeded tenant accounts

**Frontend (`frontend/.env.example`):**
- `VITE_API_URL` — Deployed backend base URL (e.g. `https://<your-api>.onrender.com`)

### Seeded Test Logins (Evaluators)

| Role | Email | Tenant ID | Password |
| --- | --- | --- | --- |
| Admin | `admin@nimbuslab.local` | `admin` | `Admin@123` (or `ADMIN_PASSWORD` env) |
| Tenant | `cse@nimbuslab.local` | `cse-lab` | `Tenant@123` (or `TENANT_DEFAULT_PASSWORD` env) |
| Tenant | `ai@nimbuslab.local` | `ai-club` | `Tenant@123` (or `TENANT_DEFAULT_PASSWORD` env) |

### REST API Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns `{ "roll_no": "...", "problem": 1, "commit": "..." }` |
| `POST` | `/api/auth/login` | Public | Authenticate user, returns JWT + user profile |
| `POST` | `/api/auth/register` | Public | Register a new tenant account (never admin) |
| `GET` | `/api/auth/me` | JWT | Get authenticated user info |
| `GET` | `/api/config` | JWT | System parameters, OS image catalogue, active placement policy |
| `PATCH` | `/api/config/placement` | Admin | Switch placement policy (`Best-Fit` or `First-Fit`), persisted in DB |
| `GET` | `/api/hosts` | JWT | All 4 hosts with physical/virtual capacity, live used/free resources (tenant-filtered VM lists) |
| `GET` | `/api/vms` | JWT | List VMs (admin: all; tenant: own only) |
| `POST` | `/api/vms` | JWT | Create & place a VM using active policy; returns `409` with exact reason if full |
| `PATCH` | `/api/vms/:id` | JWT | Lifecycle actions: `{ "action": "start" | "stop" | "terminate" | "migrate", "targetHostId": "host-2" }` (`migrate` is admin-only) |
| `GET` | `/api/tenants` | JWT | List tenants (admin: all; tenant: self) |
| `GET` | `/api/tenants/:id/bill` | JWT | Reconstruct bill from persisted Running periods (`403` if tenant asks for another tenant) |
| `GET` | `/api/events` | JWT | Persistent lifecycle & migration event log (tenant-isolated) |

### Deployment Instructions (Zero-Cost)

1. **MongoDB Atlas M0:** Create a free cluster, create a database user, allow network access (`0.0.0.0/0` for Render), and copy the SRV connection string.
2. **GitHub:** Push this repository to a **public** GitHub repository (verify no `.env` files are committed).
3. **Render (Backend):** Create a new **Web Service** (Free plan), root directory `backend`, build `npm install`, start `npm start`, health check path `/health`. Add env vars: `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGIN=<your-vercel-url>`, `ROLL_NO=<your-roll-no>`, `SEED_DEMO_USERS=true`.
4. **Vercel (Frontend):** Import the GitHub repo, root directory `frontend`, framework preset `Vite`. Add env var `VITE_API_URL=<your-render-url>`. Deploy, then update `CORS_ORIGIN` on Render with the final Vercel URL if needed.

---

## 7. Important Links

- **Live Demo (Frontend):** `<PENDING_VERCEL_URL>`
- **Backend `/health`:** `<PENDING_RENDER_URL>/health`
- **GitHub Repository:** https://github.com/avikajainn18-git/Cloud-NimbusLab
- **Demo Video (2–3 min):** `<PENDING_VIDEO_URL>`

---

## 8. Declaration

I declare that this project is my own individual work for the ABES Cloud Hackathon 2026 (Problem 1 — NimbusLab).

- **AI tools used:** Used AI coding assistant (Antigravity / Gemini) to scaffold the Express REST API, React + Vite console, placement/billing logic tests, architecture diagram, and README template. All code was reviewed, understood, tested, and deployed by the student.
