// One-way 06:00 AM Vietnam time (23:00 UTC) Telegram reminder script.
// Reads Supabase tables (read/service_role key from GitHub Secrets),
// asks Gemini API for a candid Vietnamese briefing, and posts to Telegram Bot API.
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';

const SUPABASE_URL = process.env.SUPABASE_URL?.trim();
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim();
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-helium';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim();
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID?.trim();
const APP_PUBLIC_URL = process.env.APP_PUBLIC_URL?.trim() || '';

function assertEnv(name, value) {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
}

async function sendTelegramMessage(text) {
  const endpoint = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Telegram sendMessage failed (${resp.status}): ${errText}`);
  }
}

async function main() {
  assertEnv('SUPABASE_URL', SUPABASE_URL);
  assertEnv('SUPABASE_SERVICE_ROLE_KEY', SUPABASE_SERVICE_ROLE_KEY);
  assertEnv('GEMINI_API_KEY', GEMINI_API_KEY);
  assertEnv('TELEGRAM_BOT_TOKEN', TELEGRAM_BOT_TOKEN);
  assertEnv('TELEGRAM_CHAT_ID', TELEGRAM_CHAT_ID);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [masteredRes, unlearnedRes, forgottenRes, historyRes, speakingRes] = await Promise.all([
    supabase.from('vocab_mastered').select('word', { count: 'exact' }),
    supabase.from('vocab_unlearned').select('word', { count: 'exact' }),
    supabase
      .from('vocab_forgotten')
      .select('word, ipa, meaning_vi, miss_count, last_error')
      .order('miss_count', { ascending: false })
      .limit(10),
    supabase.from('review_history').select('is_correct, created_at').order('created_at', { ascending: false }).limit(200),
    supabase.from('speaking_dialogues').select('overall_score, completed, created_at').order('created_at', { ascending: false }).limit(50),
  ]);

  if (masteredRes.error) throw masteredRes.error;
  if (unlearnedRes.error) throw unlearnedRes.error;
  if (forgottenRes.error) throw forgottenRes.error;
  if (historyRes.error) throw historyRes.error;
  if (speakingRes.error) throw speakingRes.error;

  const masteredCount = masteredRes.count ?? 0;
  const unlearnedCount = unlearnedRes.count ?? 0;
  const forgottenWords = forgottenRes.data ?? [];
  const forgottenCount = forgottenWords.length;
  const totalVocab = masteredCount + unlearnedCount + forgottenCount;

  const recentReviews = historyRes.data ?? [];
  const accuracy =
    recentReviews.length > 0
      ? Math.round((recentReviews.filter((r) => r.is_correct).length / recentReviews.length) * 100)
      : null;

  const speakingRows = speakingRes.data ?? [];
  const completedDialogues = speakingRows.filter((r) => r.completed).length;
  const scoredSpeaking = speakingRows.filter((r) => typeof r.overall_score === 'number');
  const avgSpeaking =
    scoredSpeaking.length > 0
      ? Math.round(scoredSpeaking.reduce((sum, r) => sum + Number(r.overall_score), 0) / scoredSpeaking.length)
      : null;

  const dateLabel = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const statsPayload = {
    dateLabel,
    masteredCount,
    unlearnedCount,
    forgottenCount,
    totalVocab,
    recentAccuracyPercent: accuracy,
    recentReviewsCount: recentReviews.length,
    completedDialogues,
    avgSpeakingScore: avgSpeaking,
    priorityReviewWords: forgottenWords.slice(0, 7).map((w) => ({
      word: w.word,
      ipa: w.ipa,
      meaning_vi: w.meaning_vi,
      miss_count: w.miss_count,
    })),
  };

  const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  const prompt = [
    'Bạn là trợ lý học tiếng Anh thẳng thắn, ngắn gọn của ứng dụng Vocalist.ai.',
    'Hãy viết MỘT tin nhắn Telegram buổi sáng (06:00 AM giờ Việt Nam) hoàn toàn bằng tiếng Việt, chỉ để đọc (không yêu cầu người dùng trả lời tin nhắn).',
    'Yêu cầu bắt buộc:',
    '- Không dùng lời khen sáo rỗng hoặc tô hồng số liệu.',
    '- Bao gồm:',
    '  1) Lời nhắc học ngắn gọn cho ngày mới.',
    '  2) Bảng/danh sách tiến độ thẳng thắn (từ đã thuộc/tổng, từ hay quên, độ chính xác review gần đây, số hội thoại speaking đã hoàn thành, điểm speaking trung bình). Ghi rõ "Chưa có dữ liệu" nếu null.',
    '  3) Danh sách tối đa 7 từ cần kiểm tra ở Review Gate (kèm IPA & nghĩa nếu có).',
    APP_PUBLIC_URL ? `  4) Dòng mở ứng dụng: ${APP_PUBLIC_URL}` : '',
    'Dữ liệu thực tế từ Supabase (JSON):',
    JSON.stringify(statsPayload, null, 2),
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
  });

  const message =
    interaction.output_text?.trim() ||
    [
      `⏰ Vocalist.ai — Nhắc học buổi sáng (${dateLabel})`,
      `• Từ vựng: ${masteredCount}/${totalVocab} đã thuộc | ${forgottenCount} hay quên`,
      `• Accuracy gần đây: ${accuracy !== null ? `${accuracy}%` : 'Chưa có dữ liệu'}`,
      `• Speaking hoàn thành: ${completedDialogues} | Điểm TB: ${avgSpeaking !== null ? `${avgSpeaking}%` : 'Chưa có dữ liệu'}`,
      forgottenWords.length > 0
        ? `• Cần check trước:\n${forgottenWords.slice(0, 7).map((w) => `  - ${w.word} (${w.meaning_vi})`).join('\n')}`
        : '• Không có từ hay quên tồn đọng.',
      APP_PUBLIC_URL ? `Mở studio: ${APP_PUBLIC_URL}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  await sendTelegramMessage(message);
  console.log('Morning Telegram reminder sent successfully.');
}

main().catch((err) => {
  console.error('Morning reminder failed:', err);
  process.exit(1);
});
