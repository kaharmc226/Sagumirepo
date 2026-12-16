# Local Setup — Sagumi (A26-CS277)

## Prerequisites

- Node.js 22+ and npm (version pinned in `.nvmrc`)
- Python 3.11+ (for `services/ai`, pinned in `services/ai/.python-version`)
- Access to the team Supabase project (ask Kahar)

## 1. Clone and install

```bash
git clone https://github.com/kaharmc226/Sagumirepo.git
cd Sagumirepo
npm install
```

`npm install` at the root installs dependencies for every app in `apps/*`.

## 2. Environment variables

Copy `.env.example` to `.env` in the repo root and fill in the real values (get them from Kahar privately, never through the group chat or Git).

| Variable | Used by | Notes |
|---|---|---|
| `PORT`, `NODE_ENV`, `CORS_ORIGIN` | API | Defaults work locally |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | API | Owner login |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | API | Optional Web Push (`npm run push:vapid --workspace @sagumi/api`) |
| `SUPABASE_URL` | API | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | API | Secret key (`sb_secret_...`), backend only |
| `SUPABASE_STORAGE_BUCKET` | API | `payment-proofs` |
| `AI_SERVICE_URL` | API | FastAPI base URL |
| `VITE_API_BASE_URL` | Web | Express base URL |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI | Backend only |
| `INTENT_CONFIDENCE_THRESHOLD` | API / AI | Default `0.6` |

## 3. Database (first time only)

Already done on the team Supabase project. For a fresh project:

1. Supabase Dashboard → **SQL Editor**.
2. Run [`apps/api/db/schema.sql`](../apps/api/db/schema.sql). It enables RLS on every table itself (no policies = the public anon key can't access anything; only Express via the secret key can). If updating an existing database, run pending files in [`apps/api/db/migrations/`](../apps/api/db/migrations/) (including `002_add_owner_push_subscriptions.sql`).
3. Run [`apps/api/db/seed.sql`](../apps/api/db/seed.sql). Safe to re-run (no duplicates).
4. Storage → create a **private** bucket named `payment-proofs` and a **public** bucket named `product-images` (`SUPABASE_PRODUCT_IMAGES_BUCKET`).

## 4. Run the services

**Express API**

```bash
npm run dev:api
```

Check: http://localhost:4000/api/v1/health and http://localhost:4000/api/v1/products

**Web (React + Vite)**

```bash
npm run dev:web
```

Open: http://localhost:5173 (loads `VITE_API_BASE_URL` from root `.env`; falls back to mock catalog if API is not running).

Production build check: `npm run build:web`

**AI service (FastAPI)**

```bash
cd services/ai
python -m venv .venv
# Windows: .venv\Scripts\Activate.ps1  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Check: http://localhost:8000/health and Swagger UI at http://localhost:8000/docs

- Works on Python 3.11+ (tested locally on Python 3.14; Render uses `services/ai/.python-version`).
- `models/*.joblib` files are gitignored; on first startup FastAPI auto-trains the `v2` intent classifier (`models/intent_v1.joblib`) from `data/processed/intent_synthetic_v1.csv` (or run `python -m training.train_intent --mode tune` manually). See [services/ai/README.md](../services/ai/README.md) for Colab/Kaggle training notes.
