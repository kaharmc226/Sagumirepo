import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, MessageCircle, RefreshCw, RotateCcw, Send, X } from 'lucide-react';
import { parseApiError, sendChatMessage, warmupChat } from '../lib/api';
import { buildOwnerComplaintWhatsAppUrl } from '../lib/whatsapp';

const SESSION_STORAGE_KEY = 'sagumi_chat_session_id';
const MESSAGES_STORAGE_KEY = 'sagumi_chat_messages';
const WARMUP_STORAGE_KEY = 'sagumi_ai_warmup_at';
const WARMUP_TTL_MS = 10 * 60 * 1000;
const WARMUP_RECHECK_INTERVAL_MS = 10_000;
const MAX_WARMUP_RECHECKS = 3;
const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{4,128}$/;
const MAX_MESSAGE_LENGTH = 1000;
const MAX_STORED_MESSAGES = 30;

const INITIAL_MESSAGES = [
  {
    id: 'welcome',
    role: 'assistant',
    text: 'Halo kak! Saya Asisten AI Sagumi. Ada yang bisa dibantu soal produk sagu, harga, atau cara pesan?',
    intent: null,
  },
];

const QUICK_PROMPTS = [
  'Biskuit Sagu Cokelat harganya berapa?',
  'Bagaimana cara memesan?',
  'Pesanan saya belum sampai',
];

function isWarmupFresh() {
  try {
    const raw = window.sessionStorage.getItem(WARMUP_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    return Number.isFinite(timestamp) && Date.now() - timestamp < WARMUP_TTL_MS;
  } catch {
    return false;
  }
}

function markWarmupReady() {
  try {
    window.sessionStorage.setItem(WARMUP_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota/privacy-mode errors
  }
}

function createMessageId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function generateSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sess-${crypto.randomUUID()}`;
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadOrCreateSessionId() {
  try {
    const existing = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && SESSION_ID_PATTERN.test(existing)) {
      return existing;
    }
    const created = generateSessionId();
    window.localStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return generateSessionId();
  }
}

function loadInitialMessages() {
  try {
    const raw = window.localStorage.getItem(MESSAGES_STORAGE_KEY);
    if (!raw) return INITIAL_MESSAGES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_MESSAGES;
    const valid = parsed
      .filter(
        (m) =>
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string' &&
          m.text.trim().length > 0,
      )
      .slice(-MAX_STORED_MESSAGES);
    return valid.length > 0 ? valid : INITIAL_MESSAGES;
  } catch {
    return INITIAL_MESSAGES;
  }
}

function findPrecedingUserMessage(messages, assistantIndex) {
  for (let i = assistantIndex - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'user' && typeof messages[i]?.text === 'string') {
      return messages[i].text;
    }
  }
  return '';
}

function formatChatError(err) {
  const parsed = parseApiError(err);
  if (parsed.code === 'RATE_LIMITED') {
    return 'Terlalu banyak pesan dalam waktu singkat. Mohon tunggu sebentar lalu klik Kirim Ulang ya kak.';
  }
  if (parsed.code === 'AI_SERVICE_UNAVAILABLE') {
    return 'Maaf kak, layanan Asisten AI sedang tidak tersedia atau sibuk. Silakan klik Kirim Ulang beberapa saat lagi, atau hubungi langsung Owner Sagumi.';
  }
  if (parsed.code === 'VALIDATION_ERROR') {
    return parsed.message || 'Pesan tidak valid. Pastikan pesan tidak kosong dan maksimal 1000 karakter.';
  }
  if (parsed.code === 'TIMEOUT') {
    return 'Respon Asisten AI memakan waktu terlalu lama. Silakan klik Kirim Ulang ya kak.';
  }
  return parsed.message || 'Gagal terhubung ke Asisten Sagumi. Periksa koneksi lalu coba kirim ulang.';
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sessionId, setSessionId] = useState(loadOrCreateSessionId);
  const [messages, setMessages] = useState(loadInitialMessages);
  const [isLoading, setIsLoading] = useState(false);
  const [failedRequest, setFailedRequest] = useState(null);
  const [aiStatus, setAiStatus] = useState(() => (isWarmupFresh() ? 'ready' : 'idle'));
  const [warmupAttempt, setWarmupAttempt] = useState(0);
  const messagesEndRef = useRef(null);
  const mountedRef = useRef(true);
  const warmupInFlightRef = useRef(false);
  const aiStatusRef = useRef(aiStatus);
  aiStatusRef.current = aiStatus;

  const triggerWarmup = useCallback(async ({ force = false } = {}) => {
    if (warmupInFlightRef.current) return;
    if (!force && isWarmupFresh()) {
      if (mountedRef.current) {
        setAiStatus('ready');
      }
      return;
    }

    warmupInFlightRef.current = true;
    try {
      const result = await warmupChat();
      if (!mountedRef.current) return;
      if (result?.ai_status === 'ready') {
        markWarmupReady();
        setAiStatus('ready');
      } else {
        setAiStatus('warming');
      }
    } catch {
      if (mountedRef.current) {
        setAiStatus('warming');
      }
    } finally {
      warmupInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!isWarmupFresh()) {
      triggerWarmup();
    }
    return () => {
      mountedRef.current = false;
    };
  }, [triggerWarmup]);

  useEffect(() => {
    if (!open || aiStatusRef.current === 'ready') return;
    setWarmupAttempt(0);
    triggerWarmup({ force: true });
  }, [open, triggerWarmup]);

  useEffect(() => {
    if (!open || aiStatus !== 'warming' || warmupAttempt >= MAX_WARMUP_RECHECKS) return;
    const timer = window.setTimeout(() => {
      setWarmupAttempt((prev) => prev + 1);
      triggerWarmup({ force: true });
    }, WARMUP_RECHECK_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [open, aiStatus, warmupAttempt, triggerWarmup]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        MESSAGES_STORAGE_KEY,
        JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)),
      );
    } catch {
      // Ignore storage quota/privacy-mode errors
    }
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, failedRequest, open]);

  async function sendText(rawText, { isRetry = false } = {}) {
    const text = rawText.trim();
    if (!text || isLoading) return;

    if (text.length > MAX_MESSAGE_LENGTH) {
      setFailedRequest({
        text,
        errorMessage: `Pesan maksimal ${MAX_MESSAGE_LENGTH} karakter.`,
      });
      return;
    }

    setFailedRequest(null);

    if (!isRetry) {
      setMessages((prev) => [
        ...prev,
        { id: createMessageId('u'), role: 'user', text, intent: null },
      ]);
      setInput('');
    }

    setIsLoading(true);
    try {
      const data = await sendChatMessage({ sessionId, message: text });
      markWarmupReady();
      setAiStatus('ready');
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('a'),
          role: 'assistant',
          text: data.answer,
          intent: data.intent || null,
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
    } catch (err) {
      setFailedRequest({
        text,
        errorMessage: formatChatError(err),
      });
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendText(input);
  }

  function handleResetChat() {
    if (isLoading) return;
    const nextSessionId = generateSessionId();
    try {
      window.localStorage.setItem(SESSION_STORAGE_KEY, nextSessionId);
      window.localStorage.removeItem(MESSAGES_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setSessionId(nextSessionId);
    setMessages(INITIAL_MESSAGES);
    setFailedRequest(null);
    setInput('');
  }

  return (
    <div className="fixed bottom-4 right-4 z-40">
      {open ? (
        <div className="flex h-[min(30rem,calc(100dvh-5.5rem))] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl">
          <div className="flex items-center justify-between bg-sagumi-600 px-4 py-3 text-white">
            <div>
              <p className="text-sm font-semibold">Asisten Sagumi</p>
              {aiStatus === 'warming' ? (
                <p className="flex items-center gap-1.5 text-xs text-sagumi-100">
                  <span
                    className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300"
                    aria-hidden="true"
                  />
                  <span>Menyiapkan Asisten AI...</span>
                </p>
              ) : aiStatus === 'ready' ? (
                <p className="flex items-center gap-1.5 text-xs text-sagumi-100">
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-300"
                    aria-hidden="true"
                  />
                  <span>Siap membantu · Online</span>
                </p>
              ) : (
                <p className="text-xs text-sagumi-100">Tanya produk, harga &amp; cara pesan</p>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetChat}
                disabled={isLoading}
                aria-label="Mulai percakapan baru"
                title="Mulai percakapan baru"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-sagumi-700 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup chat"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-sagumi-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-sm">
            {messages.map((m, idx) => (
              <div
                key={m.id || idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 ${
                    m.role === 'user'
                      ? 'bg-sagumi-600 text-white'
                      : 'bg-stone-100 text-stone-800'
                  }`}
                >
                  {m.text}
                </div>
                {m.role === 'assistant' && m.intent === 'keluhan' && (() => {
                  const ownerWhatsAppUrl = buildOwnerComplaintWhatsAppUrl(
                    findPrecedingUserMessage(messages, idx),
                  );
                  if (ownerWhatsAppUrl) {
                    return (
                      <a
                        href={ownerWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>Bantuan langsung Owner (WhatsApp)</span>
                      </a>
                    );
                  }
                  return (
                    <span className="mt-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      Bantuan langsung Owner
                    </span>
                  );
                })()}
              </div>
            ))}

            {isLoading && (
              <div className="flex items-start">
                <div className="flex items-center gap-2 rounded-xl bg-stone-100 px-3 py-2 text-xs text-stone-600">
                  <span className="flex gap-1" aria-hidden="true">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone-400" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone-400 [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone-400 [animation-delay:300ms]" />
                  </span>
                  <span>Asisten Sagumi sedang mengetik...</span>
                </div>
              </div>
            )}

            {failedRequest && !isLoading && (() => {
              const fallbackOwnerUrl = buildOwnerComplaintWhatsAppUrl(failedRequest.text);
              return (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="flex-1 space-y-2">
                      <p>{failedRequest.errorMessage}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => sendText(failedRequest.text, { isRetry: true })}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Kirim Ulang</span>
                        </button>
                        {fallbackOwnerUrl && (
                          <a
                            href={fallbackOwnerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3 w-3 shrink-0" />
                            <span>Hubungi Owner</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div ref={messagesEndRef} />
          </div>

          {messages.length <= 2 && (
            <div className="flex flex-wrap gap-1.5 border-t border-stone-100 bg-stone-50 px-3 py-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isLoading}
                  onClick={() => sendText(q)}
                  className="min-h-[36px] rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-700 hover:border-sagumi-300 hover:text-sagumi-700 disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="border-t border-stone-200 p-2.5">
            <div className="flex items-center gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={MAX_MESSAGE_LENGTH}
                disabled={isLoading}
                placeholder="Tanya harga atau cara pesan..."
                className="min-h-[44px] flex-1 rounded-lg border border-stone-300 px-3 py-2 text-base focus:border-sagumi-500 focus:outline-none disabled:bg-stone-50 sm:text-sm"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                aria-label="Kirim"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-sagumi-600 text-white hover:bg-sagumi-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            {input.length > 800 && (
              <p className="mt-1 text-right text-[10px] text-stone-400">
                {input.length}/{MAX_MESSAGE_LENGTH}
              </p>
            )}
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full bg-sagumi-600 px-4 py-3 text-sm font-medium text-white shadow-lg hover:bg-sagumi-700"
        >
          <MessageCircle className="h-5 w-5" />
          <span>Tanya Sagumi</span>
        </button>
      )}
    </div>
  );
}
