import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const AI_UNAVAILABLE_MESSAGE =
  'Layanan AI sedang tidak tersedia, silakan coba beberapa saat lagi.';

/**
 * Send a JSON POST request to the internal FastAPI AI service with timeout handling.
 */
export async function postAiJson(pathname, payload, { baseUrl, timeoutMs } = {}) {
  const targetBase = (baseUrl || env.aiServiceUrl).replace(/\/+$/, '');
  const effectiveTimeout = timeoutMs ?? env.aiTimeoutMs;
  const url = `${targetBase}${pathname}`;

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (env.aiInternalApiKey) {
      headers['X-Internal-API-Key'] = env.aiInternalApiKey;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(effectiveTimeout),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(`[AI Service] ${pathname}: HTTP ${response.status} ${errorText}`);
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
    }

    return await response.json();
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    console.error(`[AI Service] ${pathname}:`, err);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
}

/**
 * Classify customer message intent via FastAPI `POST /classify-intent`.
 */
export async function classifyIntent(text, options) {
  const data = await postAiJson('/classify-intent', { text }, options);
  if (!data || typeof data.intent !== 'string' || typeof data.confidence !== 'number') {
    console.error('[AI Service] /classify-intent: Invalid response shape', data);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
  return {
    intent: data.intent,
    confidence: data.confidence,
  };
}

/**
 * Generate a RAG + Gemini reply via FastAPI `POST /chat`.
 */
export async function generateChatReply({ message, intent, history }, options) {
  const data = await postAiJson('/chat', { message, intent, history }, options);
  if (!data || typeof data.answer !== 'string' || !data.answer.trim()) {
    console.error('[AI Service] /chat: Invalid response shape', data);
    throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', AI_UNAVAILABLE_MESSAGE);
  }
  return {
    answer: data.answer,
    sources: Array.isArray(data.sources) ? data.sources : [],
  };
}

