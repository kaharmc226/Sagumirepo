import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { classifyIntent, generateChatReply, warmupAiService } from '../services/aiClient.js';
import { AppError } from '../utils/AppError.js';

export const COMPLAINT_ESCALATION_ANSWER =
  'Mohon maaf atas kendala yang kakak alami. Untuk penanganan cepat, silakan hubungi langsung Owner Sagumi melalui WhatsApp resmi dengan menyertakan kode referensi pesanan (SGM-...) serta foto/video produk jika ada agar segera kami bantu.';

const MAX_HISTORY_CONTENT_LENGTH = 2000;

/**
 * Lightweight prefire/warm-up endpoint to wake the FastAPI AI service before a customer sends a chat message.
 */
export async function warmupChat(_req, res, next) {
  try {
    const result = await warmupAiService();
    return res.json({
      success: true,
      data: {
        ai_status: result.ai_status,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Orchestrate customer chat: fetch recent history, classify intent, route complaints or call Gemini RAG, and persist turns.
 */
export async function sendChatMessage(req, res, next) {
  try {
    const { session_id: sessionId, message } = req.body;

    const { data: recentRows, error: historyError } = await supabase
      .from('chat_messages')
      .select('role, message, created_at')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(6);

    if (historyError) {
      console.error('[Supabase] sendChatMessage.history:', historyError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memuat riwayat percakapan');
    }

    const history = (recentRows || [])
      .slice()
      .reverse()
      .map((row) => ({
        role: row.role,
        content:
          typeof row.message === 'string'
            ? row.message.trim().slice(0, MAX_HISTORY_CONTENT_LENGTH)
            : '',
      }))
      .filter((item) => item.content.length > 0);

    const { intent, confidence } = await classifyIntent(message);

    let answer;
    let sources;

    if (intent === 'keluhan' && Number(confidence) >= env.intentConfidenceThreshold) {
      answer = COMPLAINT_ESCALATION_ANSWER;
      sources = [];
    } else {
      const reply = await generateChatReply({ message, intent, history });
      answer = reply.answer;
      sources = Array.isArray(reply.sources) ? reply.sources : [];
    }

    const nowMs = Date.now();
    const { error: insertError } = await supabase.from('chat_messages').insert([
      {
        session_id: sessionId,
        role: 'user',
        message,
        intent,
        sources: [],
        created_at: new Date(nowMs).toISOString(),
      },
      {
        session_id: sessionId,
        role: 'assistant',
        message: answer,
        intent,
        sources,
        created_at: new Date(nowMs + 1).toISOString(),
      },
    ]);

    if (insertError) {
      console.error('[Supabase] sendChatMessage.insert:', insertError);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal menyimpan riwayat percakapan');
    }

    return res.json({
      success: true,
      data: {
        answer,
        intent,
        sources,
      },
    });
  } catch (err) {
    return next(err);
  }
}

