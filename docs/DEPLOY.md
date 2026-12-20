# Production Deployment Guide — Sagumi (`OPS-10` / `OPS-12`)

This guide sets up **production auto-deploys from the `main` branch** (with `dev` serving as Vercel Preview deployments) across:
- **Vercel (Web):** `apps/web` via [`apps/web/vercel.json`](../apps/web/vercel.json)
- **Vercel Serverless (Primary API, Singapore `sin1`):** `apps/api` via [`apps/api/vercel.json`](../apps/api/vercel.json)
- **Render (Blueprint — API Backup + AI Fallback):** `sagumi-api-staging` (`apps/api`) and `sagumi-ai-staging` (`services/ai`) via [`render.yaml`](../render.yaml)
- **Supabase:** Already provisioned (PostgreSQL + `payment-proofs` & `product-images` buckets)

---

## 1. Prerequisites

1. Merge the release branch (`dev`, containing `render.yaml` and `apps/web/vercel.json`) into **`main`** on GitHub (`kaharmc226/Sagumirepo`).
2. Confirm your Supabase project already has [`apps/api/db/schema.sql`](../apps/api/db/schema.sql) (plus all migrations in `apps/api/db/migrations/` `001`–`003`, e.g. `002_add_owner_push_subscriptions.sql` and `003_allow_unlimited_product_stock.sql`), [`apps/api/db/seed.sql`](../apps/api/db/seed.sql), and the private `payment-proofs` bucket set up (see [SETUP.md](SETUP.md)).

---

## 2. Deploy API + AI on Render (Blueprint)

1. In Render, create a **Project** (e.g. `Sagumi`) with a `production` (or existing `staging`) environment (or move the two services into the project right after Blueprint creation).
2. Click **New + → Blueprint**, connect `kaharmc226/Sagumirepo`, select branch **`main`**, and apply [`render.yaml`](../render.yaml). This creates:
   - `sagumi-api-staging`
   - `sagumi-ai-staging`

   > **Note:** If migrating existing staging services from `dev` to `main`, change the Blueprint/service branch to `main` in Render Settings after merging `dev` → `main` (keep the existing service `name` values unless intentionally creating new Render services with new `*.onrender.com` URLs).
3. Fill in the prompted `sync: false` environment variables:
   - **`sagumi-ai-staging`:**
     - `GEMINI_API_KEY` *(optional for first boot—chat falls back to local FAQ retrieval if left blank)*
     - `GEMINI_MODEL` *(enter a verified Gemini model ID for your key, e.g. `gemini-3.8-flash`)*
     - `GEMINI_EMBEDDING_MODEL` *(pre-set to `gemini-embedding-001` in `render.yaml`)*
     - `AI_INTERNAL_API_KEY` *(generate a shared secret string; set the exact same value on `sagumi-api-staging`)*
   - **`sagumi-api-staging`:**
     - `SUPABASE_URL`
     - `SUPABASE_SERVICE_ROLE_KEY`
     - `SUPABASE_PRODUCT_IMAGES_BUCKET` *(pre-set to `product-images` in `render.yaml`)*
     - `JWT_SECRET` *(generate a long random secret string)*
     - `CORS_ORIGIN` = `http://localhost:5173` *(temporary until Vercel URL is created)*
     - `AI_SERVICE_URL` = `http://localhost:8000` *(temporary; update as soon as `sagumi-ai-staging` deploys)*
     - `AI_INTERNAL_API_KEY` *(must match the `AI_INTERNAL_API_KEY` set on `sagumi-ai-staging`)*
     - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` *(optional; generate with `npm run push:vapid --workspace @sagumi/api` to enable Owner browser push notifications)*
4. Wait for **`sagumi-ai-staging`** to finish its initial deploy, copy its URL (e.g. `https://sagumi-ai-staging.onrender.com`), and paste it into **`sagumi-api-staging` → Environment → `AI_SERVICE_URL`** (save to trigger a quick redeploy).

---

## 3. Deploy Web on Vercel

1. In Vercel, click **Add New… → Project** and import `kaharmc226/Sagumirepo`.
2. Set **Root Directory** to `apps/web` (Vercel automatically detects Vite, npm workspaces, and `apps/web/vercel.json`).
3. Add environment variables:
   - `VITE_API_BASE_URL` = `https://<sagumi-api-vercel-url>/api/v1` *(primary Vercel Serverless API, no trailing slash)*
   - `VITE_API_FALLBACK_BASE_URL` = `https://<sagumi-api-staging-url>/api/v1` *(optional automatic Render backup, no trailing slash)*
   - `VITE_API_PRIMARY_TIMEOUT_MS` = `12000` *(optional; fast primary timeout for non-AI routes before failing over to Render)*
   - `VITE_API_FALLBACK_TIMEOUT_MS` = `45000` *(optional; accommodates Render cold-start on failover)*
   - `VITE_OWNER_WHATSAPP` *(optional; Owner WhatsApp number in international format without `+`, e.g. `628...`)*
4. Deploy, and copy the resulting `https://<project>.vercel.app` URL.
5. Go to **Project Settings → Environments → Production → Branch Tracking** (or **Project Settings → Git → Production Branch** on older UI) and set it to **`main`** (`OPS-12`); `dev` automatically deploys as Preview deployments. To change the public web URL, edit or add a domain under **Project Settings → Domains** (no new Vercel project needed).

---

## 3B. Deploy Express API (`apps/api`) to Vercel Serverless (Primary, Singapore `sin1`)

Running `apps/api` as a dedicated Vercel project (backed by Fluid Compute) eliminates Render's 15-minute sleep cold start for customer requests while keeping `sagumi-api-staging` on Render as an automatic failover target (`OPS-23`):

1. In Vercel, click **Add New… → Project** and import `kaharmc226/Sagumirepo` as a **separate project** (e.g. `sagumi-api`).
2. Set **Root Directory** to `apps/api` (Vercel automatically detects Express at `src/app.js` and [`apps/api/vercel.json`](../apps/api/vercel.json), pinning execution to Singapore `sin1`).
3. Go to **Project Settings → Environments → Production → Branch Tracking** and set it to **`main`**.
4. Add the exact same backend environment variables as `sagumi-api-staging` (`NODE_ENV=production`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET=payment-proofs`, `SUPABASE_PRODUCT_IMAGES_BUCKET=product-images`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`, `AI_SERVICE_URL`, `AI_FALLBACK_SERVICE_URL`, `AI_INTERNAL_API_KEY`, `AI_PRIMARY_TIMEOUT_MS=12000`, `AI_FALLBACK_TIMEOUT_MS=32000`, `CORS_ORIGIN=https://<project>.vercel.app`, and `VAPID_*` keys).
5. Deploy and verify `GET https://<sagumi-api-vercel-url>/api/v1/health` returns `"runtime":"vercel"`.
6. Paste `https://<sagumi-api-vercel-url>/api/v1` into **`VITE_API_BASE_URL`** and `https://<sagumi-api-staging-url>/api/v1` into **`VITE_API_FALLBACK_BASE_URL`** on the `apps/web` Vercel project, then **Redeploy** `apps/web` so the updated env vars are bundled into Vite.

> **Serverless caveats (`OPS-23`):**
> - **4 MB Upload Cap:** Vercel Serverless enforces a 4.5 MB hard request body limit, so `apps/api` and `apps/web` enforce a **4 MB** upload cap on `/uploads/payment-proof` and `/admin/products/upload-image`.
> - **Timeout:** Fluid Compute defaults to 300s on Hobby, accommodating `/chat` and `/forecast/stock` upstream calls.
> - **Rate Limiting:** `express-rate-limit` in-memory counters apply per warm serverless instance (best-effort; failover to Render activates automatically on network/timeout/unstructured hosting `5xx` errors, while skipping timeout retries on non-idempotent `POST /orders` and `POST /admin/products`).

---

## 4. Final CORS Wiring

1. Go to **Vercel (`apps/api` project) → Settings → Environment Variables** AND **Render → `sagumi-api-staging` → Environment**.
2. Update `CORS_ORIGIN` on **both** Express hosts to lock them to the exact production Vercel web domain (no trailing slash):
   ```text
   https://<project>.vercel.app
   ```
   *(Add `,http://localhost:5173` only temporarily during local testing against the hosted API, and remove it for production hardening `BE-10`.)*
3. Save changes / redeploy so both primary (Vercel) and backup (Render) Express hosts allow `https://<project>.vercel.app`.

---

## 5. Post-Deploy Verification Checklist

- [ ] `GET https://<ai-url>/health` returns `{"status":"ok",...}` (and `https://<ai-url>/docs` loads Swagger UI)
- [ ] `GET https://<api-url>/api/v1/health` returns `{"success":true,...}`
- [ ] `GET https://<api-url>/api/v1/products` returns the seeded products from Supabase
- [ ] Open `https://<web-url>` — catalog loads live products from Supabase *(first load may take 30–50s if Render was asleep)*
- [ ] Navigate to `/track` and hard-refresh — loads cleanly without a Vercel 404

---

## 6. Free-Tier Reminders

- **Render Free sleep:** Web services sleep after 15 minutes of inactivity and take ~30–50s to wake up. Hit `/health` and `/api/v1/health` before demos or testing.
- **Supabase Free pause:** Projects can pause after 7 days of inactivity—keep an eye on the Supabase dashboard between sprints.
- **AI service visibility:** On Render Free, `sagumi-ai-staging` has a public `onrender.com` URL. `AI-10` protects `/classify-intent`, `/chat`, and `/forecast/stock` via the `X-Internal-API-Key` header whenever `AI_INTERNAL_API_KEY` is set on both Render services (while `/health` and `/docs` remain accessible). Outside local development (`AI_ENV=production`, auto-detected on Render and Cloud Run), FastAPI **fails closed** (`503 INTERNAL_AUTH_MISCONFIGURED`) if `AI_INTERNAL_API_KEY` is omitted.

---

## 7. Optional Low-Latency Upgrade: Deploy `services/ai` to Google Cloud Run (Always Free)

To eliminate Render's 30–50s cold-start on the FastAPI AI service while keeping costs at **\$0/month** (within Google Cloud Run's Always Free tier: 180,000 vCPU-s, 360,000 GiB-s, 2M requests/month):

1. **Create a dedicated GCP Project** (e.g., `sagumi-ai-prod`) and link your Billing Account.
2. **Set a Budget Alert (\$1)** under **Billing → Budgets & alerts** filtered to the Sagumi project (50%, 90%, 100% email alerts).
3. **Choose a Tier-1 nearby region** (`asia-southeast3` Bangkok or `asia-southeast4` Kuala Lumpur) for optimal Always Free allowance and low latency to Indonesia.
4. **Deploy from `services/ai/` on the `main` branch** (`git checkout main` before running `gcloud run deploy`, or point the Cloud Build trigger branch to `main`) using [`services/ai/Dockerfile`](../services/ai/Dockerfile) with hard cost-control limits (`min-instances=0` scale-to-zero, `max-instances=2`, `512Mi` RAM, request-based CPU throttling):
   ```bash
   gcloud run deploy sagumi-ai \
     --source ./services/ai \
     --region asia-southeast3 \
     --allow-unauthenticated \
     --memory 512Mi \
     --cpu 1 \
     --cpu-throttling \
     --min-instances 0 \
     --max-instances 2 \
     --concurrency 20 \
     --timeout 30 \
     --set-env-vars "GEMINI_MODEL=gemini-3.8-flash,GEMINI_EMBEDDING_MODEL=gemini-embedding-001,GEMINI_TIMEOUT_SECONDS=20,INTENT_CONFIDENCE_THRESHOLD=0.6" \
     --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,AI_INTERNAL_API_KEY=AI_INTERNAL_API_KEY:latest"
   ```
   *(Or pass `--set-env-vars` directly during staging if not using Secret Manager, never committing keys to Git.)*
5. **Keep Artifact Registry free (<500 MB):** Configure a **Cleanup Policy** on the `cloud-run-source-deploy` repository to keep only the 1–2 most recent container image versions. Because `services/ai` exports the Poisson GLM forecast coefficient tables as pure JSON (no `pandas`/`lightgbm`/`statsmodels` in `requirements.txt`), the image stays lean and boots in a few seconds.
6. **Wire Express to Cloud Run (with Render as Automatic Fallback):**
   - Copy the `https://sagumi-ai-....run.app` URL and set it as **`AI_SERVICE_URL`** on Render (`sagumi-api-staging`).
   - Keep `sagumi-ai-staging` running on Render and set its `https://sagumi-ai-staging.onrender.com` URL as **`AI_FALLBACK_SERVICE_URL`** on `sagumi-api-staging` (with `AI_PRIMARY_TIMEOUT_MS=12000` and `AI_FALLBACK_TIMEOUT_MS=32000`, keeping `AI_INTERNAL_API_KEY` identical across all three services).
   - Express automatically fails over to Render only on Cloud Run network errors, timeouts, or `5xx` hosting errors—and skips failover if Cloud Run returns FastAPI's `503 AI_SERVICE_UNAVAILABLE` (e.g., shared Gemini API quota exhaustion).


