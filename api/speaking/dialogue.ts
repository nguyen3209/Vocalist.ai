// POST /api/speaking/dialogue
// Handles Topic Q&A generation, Shadowing/Roleplay AI turns, and marking sessions completed.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  GEMINI_MODEL,
  getGeminiClient,
  getSupabaseAdmin,
  parseJsonBody,
  requireApiAuth,
} from '../_lib/serverEnv.js';

interface DialogueBody {
  action?: 'topic_questions' | 'roleplay_turn' | 'roleplay_answer_voice' | 'complete_session' | 'translate_feedback';
  topic?: string;
  dialogue?: string;
  round?: 1 | 2;
  turnIndex?: number;
  userMessage?: string;
  audioBase64?: string;
  mimeType?: string;
  referenceReply?: string;
  mode?: 'shadowing_roleplay' | 'topic_qa';
  title?: string;
  promptText?: string;
  summaryNote?: string;
  userTranscript?: string;
  aiFeedback?: Record<string, unknown>;
  recordId?: string;
  targetTable?: 'speaking' | 'vocab';
}

function sanitizeAudioMimeType(raw?: string): string {
  const base = (raw || 'audio/webm').split(';')[0].trim().toLowerCase();
  const allowed = new Set(['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg']);
  return allowed.has(base) ? base : 'audio/webm';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!requireApiAuth(req, res)) return;

  try {
    const body = parseJsonBody<DialogueBody>(req);

    // Action 1: Mark session as Understood / Save full consolidated Vietnamese review in speaking_dialogues
    if (body.action === 'complete_session') {
      const admin = getSupabaseAdmin();
      const mode = body.mode === 'topic_qa' ? 'topic_qa' : 'shadowing_roleplay';
      const title = (body.title || 'Phiên luyện nói đã hoàn thành').trim().slice(0, 140);
      const customFeedback =
        body.aiFeedback && typeof body.aiFeedback === 'object' ? body.aiFeedback : null;
      const storedFeedback = customFeedback
        ? {
            ...customFeedback,
            summary:
              typeof customFeedback.summary === 'string' && customFeedback.summary.trim()
                ? customFeedback.summary
                : body.summaryNote || 'Phiên học đã được đánh dấu hoàn thành.',
          }
        : {
            summary: body.summaryNote || 'Phiên học đã được đánh dấu hoàn thành.',
            overall_score: null,
          };

      const { data, error } = await admin
        .from('speaking_dialogues')
        .insert({
          mode,
          title,
          prompt_text: (body.promptText || '').trim(),
          user_transcript: (body.userTranscript || body.summaryNote || 'Người học đã đánh dấu đã hiểu').trim(),
          ai_feedback: storedFeedback,
          completed: true,
        })
        .select('id')
        .single();
      if (error) throw error;
      return res.status(200).json({ ok: true, savedId: data?.id });
    }

    // Action 2: Generate ~5 real-world Topic Q&A questions scaled by applicability
    if (body.action === 'topic_questions') {
      const topic = (body.topic || '').trim();
      if (!topic) {
        return res.status(400).json({ error: 'Topic is required.' });
      }
      const ai = getGeminiClient();

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          `Generate exactly 5 practical English speaking Q&A items for the topic: "${topic}".`,
          'Order them by real-world applicability (most universally useful first, specialized last).',
          'Keep `question`, `sample_answer`, and `key_phrases` in natural, spoken US English (2-4 concise sentences).',
          'Write `applicability_note` in natural Vietnamese explaining why/when this question is useful in real life.',
          'Avoid stiff textbook phrasing.',
        ].join('\n'),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    sample_answer: { type: 'string' },
                    applicability_level: { type: 'string', enum: ['high', 'medium', 'specialized'] },
                    applicability_note: { type: 'string' },
                    key_phrases: { type: 'array', items: { type: 'string' } },
                  },
                  required: [
                    'question',
                    'sample_answer',
                    'applicability_level',
                    'applicability_note',
                    'key_phrases',
                  ],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || '{"questions":[]}');
      return res.status(200).json({ ok: true, questions: parsed.questions ?? [] });
    }

    // Action 3: Roleplay turn (Round 1: AI asks from dialogue; Round 2: AI answers user's question)
    if (body.action === 'roleplay_turn') {
      const dialogue = (body.dialogue || '').trim();
      const userMessage = (body.userMessage || '').trim();
      const round = body.round === 2 ? 2 : 1;
      const turnIndex = Number(body.turnIndex ?? 0);

      if (!dialogue || !userMessage) {
        return res.status(400).json({ error: 'Both dialogue and userMessage are required.' });
      }
      const ai = getGeminiClient();

      const roleInstruction =
        round === 1
          ? 'Round 1: You are the questioner/partner. Write `feedback` in natural Vietnamese giving an honest critique (strengths if any, grammar/naturalness/word-choice issues — no vague praise). Provide one sharper spoken US English phrase in `fixExample`. Keep `aiReply` in natural spoken US English asking the next question from the dialogue.'
          : 'Round 2: The learner is asking you a question from the dialogue. Write `aiReply` in natural spoken US English matching the dialogue context. Write `feedback` in natural Vietnamese giving candid feedback on how naturally the learner asked the question (grammar/phrasing/tone — no vague praise). Put one sharper spoken US English phrasing in `fixExample`.';

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          'You are a candid American English speaking coach for a Vietnamese learner running a dialogue roleplay.',
          roleInstruction,
          `Turn index: ${turnIndex}`,
          `Reference dialogue:\n${dialogue}`,
          `Learner said:\n${userMessage}`,
        ].join('\n\n'),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              aiReply: { type: 'string' },
              feedback: { type: 'string' },
              fixExample: { type: 'string' },
            },
            required: ['aiReply', 'feedback', 'fixExample'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || '{}');
      return res.status(200).json({
        ok: true,
        aiReply: parsed.aiReply ?? '',
        feedback: parsed.feedback ?? '',
        fixExample: parsed.fixExample ?? '',
      });
    }

    // Action 4: Round 2 voice question -> transcribe & reply following the dialogue structure
    // Strictly withholds grading/critique so feedback is deferred until both rounds finish.
    if (body.action === 'roleplay_answer_voice') {
      const dialogue = (body.dialogue || '').trim();
      const audioBase64 = (body.audioBase64 || '').trim();
      const referenceReply = (body.referenceReply || '').trim();

      if (!dialogue) {
        return res.status(400).json({ error: 'Dialogue context is required.' });
      }
      if (!audioBase64) {
        return res.status(400).json({ error: 'Missing recorded voice question (audioBase64).' });
      }
      if (audioBase64.length > 5_500_000) {
        return res.status(413).json({
          error: 'Voice recording is too large for inline upload. Keep clips under ~45 seconds.',
        });
      }

      const ai = getGeminiClient();
      const mimeType = sanitizeAudioMimeType(body.mimeType);
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          {
            type: 'text',
            text: [
              'You are a natural American English speaking partner in Round 2 of a dialogue roleplay.',
              'The learner just asked you a question by voice.',
              'Rules:',
              '1. Transcribe verbatim what the learner asked.',
              '2. Answer naturally in spoken US English following the pre-defined dialogue form and context.',
              '3. Do NOT give any feedback, critique, tips, or scores in this response — grading is deferred until after both rounds finish.',
              `Reference dialogue:\n${dialogue}`,
              referenceReply ? `Suggested response structure/content:\n${referenceReply}` : '',
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transcript: { type: 'string' },
              aiReply: { type: 'string' },
            },
            required: ['transcript', 'aiReply'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || '{}');
      return res.status(200).json({
        ok: true,
        transcript: parsed.transcript ?? '',
        aiReply: parsed.aiReply ?? '',
      });
    }

    // Action 5: Translate a legacy English feedback record (speaking_dialogues or review_history) into Vietnamese and persist it.
    if (body.action === 'translate_feedback') {
      const recordId = String(body.recordId ?? '').trim();
      const targetTable = body.targetTable === 'vocab' ? 'vocab' : 'speaking';
      if (!recordId) {
        return res.status(400).json({ error: 'Thiếu mã bản ghi cần dịch (recordId).' });
      }
      const admin = getSupabaseAdmin();
      const ai = getGeminiClient();

      if (targetTable === 'vocab') {
        const { data: row, error: fetchErr } = await admin
          .from('review_history')
          .select('id, feedback')
          .eq('id', recordId)
          .single();
        if (fetchErr || !row) {
          return res.status(404).json({ error: 'Không tìm thấy bản ghi lịch sử từ vựng.' });
        }
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: [
            'Dịch đoạn nhận xét kiểm tra từ vựng sau sang TIẾNG VIỆT tự nhiên, giữ nguyên các từ tiếng Anh trong ngoặc kép:',
            String(row.feedback ?? ''),
          ].join('\n\n'),
        });
        const translated = (interaction.output_text || '').trim();
        if (!translated) {
          return res.status(502).json({ error: 'Gemini trả về bản dịch rỗng.' });
        }
        const { error: updErr } = await admin
          .from('review_history')
          .update({ feedback: translated })
          .eq('id', recordId);
        if (updErr) throw updErr;
        return res.status(200).json({ ok: true, translatedText: translated });
      }

      const { data: row, error: fetchErr } = await admin
        .from('speaking_dialogues')
        .select('id, ai_feedback')
        .eq('id', recordId)
        .single();
      if (fetchErr || !row) {
        return res.status(404).json({ error: 'Không tìm thấy bản ghi lịch sử luyện nói.' });
      }

      const originalFb = (row.ai_feedback ?? {}) as Record<string, unknown>;
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          'Bạn là biên dịch viên chuyên nghiệp. Dịch TOÀN BỘ nội dung nhận xét, tóm tắt, điểm mạnh, điểm cần cải thiện, lỗi ngữ pháp, mẹo phát âm, trọng âm/ngữ điệu và bài tập trong JSON sau sang TIẾNG VIỆT tự nhiên.',
          'QUY TẮC BẮT BUỘC:',
          '- Giữ nguyên 100% cấu trúc JSON, tên các khóa (keys), các con số điểm và các trường metadata (`record_type`, `round_label`, `session_group_id`, `consolidated_scores`).',
          '- Giữ nguyên TIẾNG ANH cho `transcript`, `round_2_transcript`, `round_2_ai_reply`, `dialogue_context`, `pronunciation_issues[].target`, `fix_examples`, và các từ/cụm tiếng Anh ngắn đặt trong ngoặc kép để đối chiếu.',
          '- Nếu có `round_1_feedback` hoặc `round_2_feedback`, dịch cả toàn bộ các trường nhận xét bên trong chúng sang TIẾNG VIỆT.',
          '- Chỉ trả về JSON hợp lệ, không thêm markdown.',
          JSON.stringify(originalFb),
        ].join('\n\n'),
      });

      const rawOut = (interaction.output_text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      let translatedFb: Record<string, unknown>;
      try {
        translatedFb = JSON.parse(rawOut) as Record<string, unknown>;
      } catch {
        return res.status(502).json({ error: 'Không đọc được JSON bản dịch từ Gemini.' });
      }

      const { error: updErr } = await admin
        .from('speaking_dialogues')
        .update({ ai_feedback: translatedFb })
        .eq('id', recordId);
      if (updErr) throw updErr;
      return res.status(200).json({ ok: true, translatedFeedback: translatedFb });
    }

    return res.status(400).json({ error: 'Hành động không hợp lệ.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Dialogue API error.';
    return res.status(500).json({ error: message });
  }
}
