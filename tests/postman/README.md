# Sagumi AI Service — Postman/Newman Test Suite

Production-oriented functional test suite for the Sagumi AI serving API.

It verifies the worksheet item:

> **Bekerja sama dengan anggota tim dari Full-stack dalam mengembangkan REST API menggunakan FastAPI atau Flask untuk melakukan serving model AI yang dapat diakses secara online oleh back-end aplikasi.**

The suite does not stop at “HTTP 200”. It checks the contract, internal auth, model readiness, intent quality, RAG grounding, guardrail refusal, forecast invariants, Express integration, CORS/helmet, and 503 resilience.

---

## 1. Quick start

```bash
# from the repository root
npm install

# run against local FastAPI (:8000) + Express (:4000)
npm run test:postman

# fast gate: health + contract + intent + forecast (no Gemini cost)
npm run test:postman:smoke

# production (Cloud Run AI primary + Vercel Serverless API primary)
AI_BASE_URL=https://sagumi-ai-745269415767.asia-southeast3.run.app \
API_BASE_URL=https://sagumi-api.vercel.app \
AI_INTERNAL_API_KEY=your-shared-secret \
npm run test:postman:prod

# staging / Render backup
AI_BASE_URL=https://sagumi-ai-staging.onrender.com \
API_BASE_URL=https://sagumi-api-staging.onrender.com \
AI_INTERNAL_API_KEY=your-shared-secret \
npm run test:postman:staging
```

Reports are written to `tests/postman/reports/`:

| File | Purpose |
|---|---|
| `report.json` | Raw Newman report |
| `junit.xml` | CI-friendly JUnit XML |
| `report.html` | Human-readable HTML report |
| `summary.json` | Normalized pass/fail + latency summary |
| `summary.md` | Markdown summary for PRs/issues |
| `k6-summary.json` | k6 output when running `--load` |

The runner exits non-zero if any assertion fails.

Newman embeds the resolved environment and request headers in its reports. The runner replaces `internalApiKey`/secret header values with `[REDACTED]` before writing `report.json`, `report.html`, and `junit.xml`, so CI artifacts never contain key material.

---

## 2. Import into Postman

1. Import `tests/postman/Sagumi-AI-Service.postman_collection.json`.
2. Import one environment:
   - `Sagumi-Local.postman_environment.json`
   - `Sagumi-Staging.postman_environment.json`
   - `Sagumi-Prod.postman_environment.json`
3. Select the environment.
4. Fill `internalApiKey` with the shared `AI_INTERNAL_API_KEY`.
5. Open **Collection Runner**.

Recommended folder selection:

| Goal | Folders |
|---|---|
| Full functional suite | `00`–`06` |
| Fast smoke | `00`, `01`, `02`, `04` |
| AI-down resilience | `07` only, against a fault-injected Express instance |

> **Write safety:** folder `05 · Express → FastAPI Gateway` writes rows to `chat_messages` with a unique `sess-test-<guid>` session ID. Set `allowWrites=false` to skip every request in that folder (the collection uses `pm.execution.skipRequest()`). The production environment already sets `allowWrites=false`.

---

## 3. Folder matrix

| Folder | What it proves | Example assertions |
|---|---|---|
| `00 · Preflight & Health` | FastAPI and Express are online; models are loaded | `status=ok`, `intent_classifier=loaded`, `rag_index=loaded`, latency budget |
| `01 · Contract, OpenAPI & Internal Auth` | Contract-first API and internal security | OpenAPI paths, `401 UNAUTHORIZED`, `404`, `405`, `422`, JSON content type |
| `02 · Intent Classifier` | The model serves the four contracted intents | 12 golden cases, confidence range, determinism, invalid input |
| `03 · RAG Chat & Guardrail` | Answers are grounded, cited, and safe | price `Rp17.000`, `faq:*`/`product:*` sources, follow-up history, out-of-context refusal |
| `04 · Stock Forecast` | Forecast contract and math | `days=1/7/14/30`, `predicted=ceil(avg*days)`, stock safety buffer, invalid days |
| `05 · Express → FastAPI Gateway` | The back-end can actually use the AI service online | warmup `ready/warming`, product chat, complaint escalation, Joi `400`, `404` |
| `06 · CORS & Security Headers` | Production hardening | allowed origin, blocked origin, helmet headers |
| `07 · Resilience (opt-in)` | AI failure is handled safely | warmup `warming`, chat `503 AI_SERVICE_UNAVAILABLE` |

### Worksheet mapping

| Worksheet / task | Evidence |
|---|---|
| Full-Stack main quest — FastAPI serving AI, accessed by back-end | Folders `00`, `01`, `05` |
| AI contract (endpoint, request/response, error codes) | Folder `01`, `03`, `04` |
| Gen AI failure handling / quota / timeout | Folder `07`, plus `503` tests in `03`/`05` |
| API documentation (Swagger/OpenAPI) | Folder `01` |
| Production hardening (rate limit, CORS, helmet) | Folder `06`, optional `--rate-limit` |
| QA-01 / QA-02 / QA-04 evidence | `summary.md`, `junit.xml`, `report.html` |

---

## 4. Runner options

```bash
node tests/postman/run.mjs --help
```

Common options:

| Option | Description |
|---|---|
| `--env <local\|staging\|prod\|path>` | Environment file |
| `--profile <full\|smoke\|gateway\|resilience>` | Folder profile |
| `--folder <name>` | Run a specific folder (repeatable) |
| `--iterations <n>` | Newman iterations |
| `--delay <ms>` | Delay between requests |
| `--timeout <ms>` | Per-request timeout (default `60000`) |
| `--bail` | Stop on first failure |
| `--no-warmup` | Skip FastAPI cold-start warm-up |
| `--warmup-timeout <ms>` | Warm-up budget |
| `--ai-base <url>` / `--api-base <url>` | Override base URLs |
| `--key <value>` | Override `X-Internal-API-Key` |
| `--allow-writes` / `--no-writes` | Enable/disable gateway write tests |
| `--expect-generative <true\|false>` | Require Gemini, not local fallback |
| `--expect-auth <true\|false>` | Require internal API key protection |
| `--report-dir <path>` | Report directory |
| `--rate-limit` | Probe Express `429 RATE_LIMITED` after the suite |
| `--load` | Run k6 instead of Newman |
| `--vus`, `--duration` | k6 load parameters |
| `--load-chat` | Include low-volume Gemini chat load |

Environment variables (used when CLI flags are absent): `AI_BASE_URL`, `API_BASE_URL`, `AI_INTERNAL_API_KEY`, `REPORT_DIR`, `ALLOW_WRITES`, `EXPECT_GENERATIVE`, `EXPECT_INTERNAL_AUTH`.

The runner also loads the repository root `.env` as a fallback. Secrets are never printed.

### Environment values

| Key | Local | Staging | Prod |
|---|---|---|---|
| `aiBaseUrl` | `http://localhost:8000` | Render AI backup URL | Cloud Run AI primary URL |
| `apiBaseUrl` | `http://localhost:4000` | Render Express backup URL | Vercel Serverless API URL |
| `expectInternalAuth` | `false` | `true` | `true` |
| `expectGenerative` | `false` (fallback allowed) | `true` | `true` |
| `allowWrites` | `true` | `true` | `false` |
| `runCorsTest` | `true` | `true` | `true` |
| `expectedPriceMarkers` | `17.000\|17,000\|17000\|17 ribu\|17ribu\|17rb\|tujuh belas ribu` | same | same |
| `strictForecastInvariants` | `true` | `true` | `true` |
| `chatRateLimitMax` | `20` | `20` | `20` |
| `internalApiKey` | empty | secret | secret |

> If you run the staging collection from Postman UI, edit the environment values to the real Render/Vercel URLs and paste the internal key locally. Do not commit it.

---

## 5. Rate limit probe

```bash
npm run test:postman:staging -- --rate-limit
```

The probe sends invalid `{}` payloads to `POST /api/v1/chat`. The rate limiter runs before Joi validation, so this exercises `429` without consuming Gemini tokens or writing chat rows.

It runs **after** the functional suite and stops at the first `429`. The Express limiter window is 60 seconds, so avoid running it repeatedly in the same minute.

---

## 6. Resilience profile (AI down)

This is intentionally opt-in and **must not** be run against a healthy gateway.

1. Deploy or run a temporary Express instance with:
   ```env
   AI_SERVICE_URL=http://127.0.0.1:9
   ```
2. Point `apiBaseUrl` at that instance.
3. Run:
   ```bash
   node tests/postman/run.mjs --profile resilience --api-base https://fault-injected-api.example.com
   ```

Expected result:

- `GET /api/v1/chat/warmup` → `200`, `ai_status=warming`
- `POST /api/v1/chat` → `503`, `error.code=AI_SERVICE_UNAVAILABLE`

The normal suite already includes `503`-adjacent contract checks, but a real connection failure can only be proven with this profile.

---

## 7. k6 load test

Postman/Newman is a functional runner. For throughput and p95 latency, use k6:

```bash
# install k6 once: https://k6.io/docs/get-started/installation/

npm run test:postman:load
npm run test:postman:load -- --vus 20 --duration 45s
npm run test:postman:load -- --load-chat --load-chat-vus 1 --load-chat-duration 15s
```

Default scenarios are read-only:

- `GET /health`
- `POST /classify-intent`
- `GET /forecast/stock`

Chat is opt-in because it consumes Gemini quota. The load test hits FastAPI directly, not the Express gateway, so it does not write to Supabase.

Thresholds:

- `http_req_failed < 1%`
- health p95 `< 1s`
- intent p95 `< 2.5s`
- forecast p95 `< 2.5s`
- chat p95 `< 30s` (when enabled)

---

## 8. CI

Workflow: `.github/workflows/postman-ai.yml`

- **Pull request:** smoke profile only.
- **Nightly / manual:** full staging suite.
- **Manual:** k6 job.

Required repository secrets:

- `AI_BASE_URL`
- `API_BASE_URL`
- `AI_INTERNAL_API_KEY`

If the URLs are not configured, the workflow skips live tests with a warning instead of failing the build.

Artifacts: `postman-reports` and `k6-summary`.

---

## 9. Maintenance

- **Intent model retrained?** Update `INTENT_CASES` in `build-collection.mjs`, then:
  ```bash
  npm run test:postman:build
  ```
- **API contract changed?** Update the relevant folder and `docs/API_CONTRACT.md` together.
- **New endpoint?** Add a request to the closest folder and a golden/negative case.
- **Catalog price changed?** Update `expectedPriceMarkers` in the environment files.
- **Forecast model replaced (DS-06/DS-07)?** Set `strictForecastInvariants=false` if the new model no longer follows `ceil(avg_daily_sales * days)`. Keep the `recommended_stock >= predicted_demand` safety check.
- **Threshold too tight?** Adjust `*BudgetMs` in the environment file, not in the collection.

The generated collection is committed so it can be imported into Postman without running Node. Regenerate it after editing the builder.

---

## 10. Limitations

- Golden intent cases are a **contract proxy**, not a replacement for the full hold-out evaluation in `services/ai/tests`.
- LLM answers are probabilistic. The suite asserts grounded facts (price, sources, refusal), not exact wording.
- The `503` resilience profile needs a deliberately broken AI target.
- Postman/Newman is not a load tester; use k6 for throughput.
- Chat write tests leave `sess-test-*` rows in `chat_messages` by design. Filter or clean them via Supabase if needed.
