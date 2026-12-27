// POST /api/speaking/grade
// Receives recorded user audio (base64 inline) and grades it with Gemini multimodal API
// (strictly honest pronunciation, stress/intonation, and actionable critique — no inflated praise).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  GEMINI_MODEL,
  getGeminiClient,
  getSupabaseAdmin,
  parseJsonBody,
  requireApiAuth,
} from '../_lib/serverEnv.js';

interface GradeBody {
  audioBase64?: string;
  mimeType?: string;
  mode?: 'shadowing_roleplay' | 'topic_qa';
  title?: string;
  expectedText?: string;
  promptText?: string;
  markCompleted?: boolean;
  contextMeta?: {
    roundLabel?: string;
    dialogueContext?: string;
    turnCue?: string;
    sessionGroupId?: string;
  };
}

const FEEDBACK_SCHEMA = {
  type: 'object',
  properties: {
    transcript: {
      type: 'string',
      description: 'Nguyên văn câu tiếng Anh người học thực sự đã nói (giữ nguyên tiếng Anh để đối chiếu).',
    },
    overall_score: { type: 'number', description: 'Điểm tổng thể trung thực 0-100. Tuyệt đối không thổi phồng điểm.' },
    pronunciation_score: { type: 'number', description: 'Điểm rõ ràng phát âm trung thực 0-100.' },
    intonation_score: { type: 'number', description: 'Điểm trọng âm, nhịp điệu và ngữ điệu trung thực 0-100.' },
    summary: {
      type: 'string',
      description: '1-2 câu nhận xét tổng quan ngắn gọn, thẳng thắn bằng tiếng Việt tự nhiên.',
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      description: 'Điểm mạnh thực tế người học làm được (chỉ ghi điều có thật trong bản ghi, để mảng rỗng nếu chưa có) bằng tiếng Việt.',
    },
    improvements: {
      type: 'array',
      items: { type: 'string' },
      description: 'Các điểm cụ thể cần cải thiện ngay bằng tiếng Việt tự nhiên.',
    },
    grammar_notes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Ghi chú ngữ pháp, cấu trúc câu và cách dùng từ tự nhiên bằng tiếng Việt (trích dẫn tiếng Anh trong ngoặc kép nếu cần).',
    },
    pronunciation_issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          target: { type: 'string', description: 'Từ/cụm tiếng Anh mục tiêu (giữ nguyên tiếng Anh).' },
          heard_as: { type: 'string', description: 'Âm/từ thực tế nghe được (giữ tiếng Anh hoặc mô tả ngắn bằng tiếng Việt).' },
          tip: { type: 'string', description: 'Mẹo sửa phát âm cụ thể, dễ áp dụng bằng tiếng Việt tự nhiên.' },
        },
        required: ['target', 'heard_as', 'tip'],
      },
    },
    stress_and_intonation: {
      type: 'array',
      items: { type: 'string' },
      description: 'Các nhận xét cụ thể về trọng âm, nối âm và ngữ điệu viết bằng tiếng Việt tự nhiên (trích dẫn từ tiếng Anh trong ngoặc kép khi cần).',
    },
    fix_examples: {
      type: 'array',
      items: { type: 'string' },
      description: 'Các câu tiếng Anh mẫu đã sửa chuẩn tự nhiên để người học phát lại bằng US English TTS.',
    },
    honest_critique: {
      type: 'string',
      description: 'Nhận xét thẳng thắn, cụ thể (điểm mạnh thực tế nếu có + điểm yếu cần sửa ngay) viết bằng tiếng Việt tự nhiên, tuyệt đối không khen sáo rỗng.',
    },
    next_drill: {
      type: 'string',
      description: '1 bài tập luyện nhanh 30 giây cụ thể bằng tiếng Việt tự nhiên (kèm câu/cụm tiếng Anh cần lặp lại nếu có).',
    },
  },
  required: [
    'transcript',
    'overall_score',
    'pronunciation_score',
    'intonation_score',
    'summary',
    'strengths',
    'improvements',
    'grammar_notes',
    'pronunciation_issues',
    'stress_and_intonation',
    'fix_examples',
    'honest_critique',
    'next_drill',
  ],
};

const VI_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

function needsVietnameseTranslation(fb: Record<string, unknown>): boolean {
  const sample = [
    typeof fb.summary === 'string' ? fb.summary : '',
    typeof fb.honest_critique === 'string' ? fb.honest_critique : '',
    typeof fb.next_drill === 'string' ? fb.next_drill : '',
  ]
    .filter(Boolean)
    .join(' ');
  return sample.length >= 16 && !VI_DIACRITIC_RE.test(sample);
}
function sanitizeMimeType(raw?: string): string {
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
    const body = parseJsonBody<GradeBody>(req);
    const audioBase64 = (body.audioBase64 || '').trim();
    if (!audioBase64) {
      return res.status(400).json({ error: 'Missing recorded audio payload (audioBase64).' });
    }
    // Keep inline audio payload safely under Vercel body & Gemini inline limits (~4 MB base64)
    if (audioBase64.length > 5_500_000) {
      return res.status(413).json({
        error: 'Audio recording is too large for inline serverless upload. Keep clips under ~45 seconds.',
      });
    }

    const mimeType = sanitizeMimeType(body.mimeType);
    const mode = body.mode === 'topic_qa' ? 'topic_qa' : 'shadowing_roleplay';
    const title = (body.title || 'Speaking Check').trim().slice(0, 140);
    const expectedText = (body.expectedText || '').trim();
    const promptText = (body.promptText || '').trim();

    const ai = getGeminiClient();
    const gradingPrompt = [
      'NGÔN NGỮ ĐẦU RA BẮT BUỘC: TIẾNG VIỆT 100% CHO MỌI NHẬN XÉT VÀ MẸO SỬA.',
      'Bạn là huấn luyện viên phát âm và giao tiếp tiếng Anh Mỹ (US English) nghiêm khắc, trung thực dành cho người học Việt Nam.',
      'Quy tắc bắt buộc:',
      '- Viết TOÀN BỘ các trường nhận xét, đánh giá, điểm mạnh, điểm cần cải thiện, lỗi ngữ pháp/phát âm, mẹo sửa và bài tập (`summary`, `strengths[]`, `improvements[]`, `grammar_notes[]`, `honest_critique`, `pronunciation_issues[].tip`, `stress_and_intonation[]`, `next_drill`) bằng TIẾNG VIỆT tự nhiên.',
      '- KHÔNG viết đoạn văn tiếng Anh trong các trường nhận xét trên. Chỉ giữ nguyên tiếng Anh cho `transcript` (nguyên văn người học nói), `pronunciation_issues[].target`, `fix_examples` và từ/cụm ngắn trích dẫn trong ngoặc kép để đối chiếu.',
      '- Tuyệt đối không thổi phồng điểm hay khen chung chung sáo rỗng ("Làm tốt lắm!", "Cố gắng lên!"). Chỉ nêu điểm làm được thật sự (nếu có) và lỗi cụ thể.',
      '- Nếu audio im lặng, ồn, bị cắt cụt hoặc nói lạc đề, chấm trung thực dưới 40 và giải thích rõ bằng tiếng Việt lý do vì sao.',
      '- Chỉ rõ lỗi nuốt âm cuối, nhầm nguyên âm, sai trọng âm, ngữ pháp chưa tự nhiên và ngữ điệu đều đều.',
      `Chế độ luyện tập: ${mode}`,
      promptText ? `Câu hỏi/Ngữ cảnh: ${promptText}` : '',
      expectedText ? `Câu mẫu/Đáp án tham chiếu (English): ${expectedText}` : '',
      'NHẮC LẠI: Mọi nhận xét (`summary`, `honest_critique`, `strengths`, `improvements`, `grammar_notes`, `tip`, `stress_and_intonation`, `next_drill`) PHẢI bằng tiếng Việt.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: [
        { type: 'text', text: gradingPrompt },
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: FEEDBACK_SCHEMA,
      },
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      return res.status(502).json({ error: 'Gemini trả về kết quả chấm điểm rỗng. Vui lòng thử lại.' });
    }

    let rawFeedback = JSON.parse(rawText) as Record<string, unknown>;

    // Safety net: if Gemini still drifted into English commentary, run one strict Vietnamese translation pass.
    if (needsVietnameseTranslation(rawFeedback)) {
      try {
        const trans = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: [
            'Dịch TOÀN BỘ các trường nhận xét trong JSON sau sang TIẾNG VIỆT tự nhiên.',
            'GIỮ NGUYÊN nguyên văn tiếng Anh cho `transcript`, `pronunciation_issues[].target`, `fix_examples`, và các từ/cụm tiếng Anh ngắn đặt trong ngoặc kép để đối chiếu.',
            'GIỮ NGUYÊN các con số điểm và cấu trúc JSON y hệt đầu vào.',
            JSON.stringify(rawFeedback),
          ].join('\n\n'),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: FEEDBACK_SCHEMA,
          },
        });
        if (trans.output_text) {
          rawFeedback = JSON.parse(trans.output_text) as Record<string, unknown>;
        }
      } catch {
        // Keep original feedback if retry translation fails
      }
    }

    const meta = body.contextMeta;
    const enrichedFeedback = {
      ...rawFeedback,
      record_type: 'single',
      ...(meta?.roundLabel ? { round_label: meta.roundLabel.trim().slice(0, 120) } : {}),
      ...(meta?.dialogueContext ? { dialogue_context: meta.dialogueContext.trim().slice(0, 4000) } : {}),
      ...(meta?.turnCue ? { turn_cue: meta.turnCue.trim().slice(0, 600) } : {}),
      ...(meta?.sessionGroupId ? { session_group_id: meta.sessionGroupId.trim().slice(0, 80) } : {}),
    };

    // Persist evaluation to Supabase speaking_dialogues
    const admin = getSupabaseAdmin();
    const { data: saved, error: dbErr } = await admin
      .from('speaking_dialogues')
      .insert({
        mode,
        title,
        prompt_text: promptText,
        user_transcript: String(rawFeedback.transcript ?? ''),
        ai_feedback: enrichedFeedback,
        overall_score: Number(rawFeedback.overall_score ?? 0),
        pronunciation_score: Number(rawFeedback.pronunciation_score ?? 0),
        intonation_score: Number(rawFeedback.intonation_score ?? 0),
        completed: Boolean(body.markCompleted),
      })
      .select('id')
      .single();

    if (dbErr) throw dbErr;

    return res.status(200).json({
      ok: true,
      savedId: saved?.id,
      feedback: enrichedFeedback,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Chấm điểm ghi âm thất bại.';
    return res.status(500).json({ error: message });
  }
}
