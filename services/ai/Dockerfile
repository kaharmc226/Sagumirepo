# Lightweight production Dockerfile for Sagumi AI Service (Google Cloud Run)
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    AI_ENV=production

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY training ./training
COPY rag ./rag
COPY prompts ./prompts
COPY data/processed/intent_synthetic_v1.csv ./data/processed/intent_synthetic_v1.csv
COPY models/stock_forecast_lgbm.json ./models/stock_forecast_lgbm.json

# Pre-train intent classifier during image build to minimize Cloud Run cold-start
RUN python -m training.train_intent --mode tune

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]

