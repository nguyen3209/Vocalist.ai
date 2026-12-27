// Vietnamese feedback normalizer, legacy English template translator, and English-drift detector.
// Ensures old Supabase history entries and alternate API keys display cleanly in Vietnamese.
import type { SpeakingFeedback } from '../types';

const VI_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const ENGLISH_STOPWORDS_RE =
  /\b(the|and|your|you|with|this|that|should|could|would|good|great|clear|however|try|make|sure|pronunciation|intonation|stress|sound|ending|vowel|word|sentence|answer|question|overall|improve|practice|speaking|focus|missed|wrong|correct|expected|instead|blank|slowly)\b/gi;

/** Detect whether a free-text comment looks predominantly English (lacking Vietnamese diacritics). */
export function isLikelyEnglishText(text?: string | null): boolean {
  const s = String(text ?? '').trim();
  if (s.length < 18) return false;
  if (VI_DIACRITIC_RE.test(s)) return false;
  const words = s.match(/[A-Za-z]+/g) ?? [];
  if (words.length < 4) return false;
  const stopMatches = s.match(ENGLISH_STOPWORDS_RE) ?? [];
  return stopMatches.length >= 2 || (words.length >= 6 && stopMatches.length >= 1);
}

/** Deterministically translate known static/template English feedback strings into Vietnamese. */
export function translateStaticFeedbackVi(raw?: string | null): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';

  // Exact static strings from earlier versions
  const exactMap: Record<string, string> = {
    'Correct spelling (normalized match).': 'Chính xác (đã chuẩn hóa chữ hoa/thường và khoảng trắng thừa).',
    'Exact match.': 'Chính xác.',
    'Marked understood by learner.': 'Người học đã đánh dấu đã hiểu.',
    'Marked understood by learner': 'Người học đã đánh dấu đã hiểu',
    'Session marked understood.': 'Phiên học đã được đánh dấu hoàn thành.',
  };
  if (exactMap[s]) return exactMap[s];

  // Dynamic vocab feedback templates (serverEnv.ts / vocabEngine.ts)
  let out = s
    .replace(
      /Answer was blank\.\s*Expected\s+"([^"]+)"\.?/gi,
      'Bạn để trống câu trả lời. Đáp án đúng là "$1".',
    )
    .replace(
      /You left the answer blank\.\s*Expected\s+"([^"]+)"\.?/gi,
      'Bạn để trống câu trả lời. Đáp án đúng là "$1".',
    )
    .replace(
      /Recall the meaning and syllables,\s*then type\s+"([^"]+)"\s+cleanly\.?/gi,
      'Nhớ lại nghĩa tiếng Việt và các âm tiết, sau đó gõ chính xác "$1".',
    )
    .replace(
      /Say\s+"([^"]+)"\s+aloud,\s*notice its syllable rhythm,\s*and retype it exactly\.?/gi,
      'Đọc thành tiếng "$1", chú ý nhịp âm tiết rồi gõ lại chính xác.',
    )
    .replace(
      /Got\s+"([^"]*)"\s+instead of\s+"([^"]+)"\s*\(((?:[^()]+|\([^()]*\))+)\)\.?/gi,
      (_m, got, exp, detail) => {
        const viDetail = String(detail)
          .replace(/missing\s+(\d+)\s+letter\(s\)/gi, 'thiếu $1 ký tự')
          .replace(/missing\s+(\d+)\s+character\(s\)/gi, 'thiếu $1 ký tự')
          .replace(/(\d+)\s+extra\s+letter\(s\)/gi, 'thừa $1 ký tự')
          .replace(/(\d+)\s+extra\s+character\(s\)/gi, 'thừa $1 ký tự')
          .replace(/letter mismatch with same length/gi, 'cùng độ dài nhưng sai/đảo chữ cái')
          .replace(/same length with swapped\/wrong letter\(s\)/gi, 'cùng độ dài nhưng sai/đảo chữ cái')
          .replace(/first mismatch at char\s+(\d+)/gi, 'lệch đầu tiên ở vị trí $1')
          .replace(/first mismatch at position\s+(\d+)/gi, 'lệch đầu tiên ở vị trí $1');
        return `Bạn gõ "${got}" thay vì "${exp}" (${viDetail}).`;
      },
    )
    .replace(
      /You typed\s+"([^"]*)"\s+instead of\s+"([^"]+)"\s*\(((?:[^()]+|\([^()]*\))+)\)\.?/gi,
      (_m, got, exp, detail) => {
        const viDetail = String(detail)
          .replace(/missing\s+(\d+)\s+character\(s\)/gi, 'thiếu $1 ký tự')
          .replace(/(\d+)\s+extra\s+character\(s\)/gi, 'thừa $1 ký tự')
          .replace(/same length with swapped\/wrong letter\(s\)/gi, 'cùng độ dài nhưng sai/đảo chữ cái')
          .replace(/first mismatch at position\s+(\d+)/gi, 'lệch đầu tiên ở vị trí $1');
        return `Bạn gõ "${got}" thay vì "${exp}" (${viDetail}).`;
      },
    )
    .replace(
      /Spell it slowly:\s*([^.]+)\.\s*Pay attention to\s+"([^"]*)"\.?/gi,
      'Đánh vần chậm: $1. Chú ý ký tự "$2".',
    )
    .replace(
      /Compare spelling carefully:\s*([^.]+)\.\s*Watch position\s+(\d+)\s*\("([^"]*)"\)\.?/gi,
      'So sánh từng chữ: $1. Chú ý vị trí $2 ("$3").',
    );

  // Speaking legacy phrases
  out = out
    .replace(/^Marked understood by learner\.?$/i, 'Người học đã đánh dấu đã hiểu.')
    .replace(/^Session marked understood\.?$/i, 'Phiên học đã được đánh dấu hoàn thành.');

  return out;
}

/** Localize legacy English session titles stored in speaking_dialogues. */
export function localizeSpeakingTitleVi(title?: string | null): string {
  const s = String(title ?? '').trim();
  if (!s) return 'Phiên luyện nói';

  const map: Record<string, string> = {
    'Completed Speaking Session': 'Phiên luyện nói đã hoàn thành',
    'Speaking Check': 'Kiểm tra phát âm',
    'Dialogue Shadowing': 'Luyện nhại theo hội thoại (Shadowing)',
    'Shadowing & Roleplay Check': 'Kiểm tra Shadowing & Roleplay',
    '2-Round Voice Roleplay': 'Roleplay giọng nói 2 vòng',
    'Roleplay Round 1 — AI Asks': 'Roleplay Round 1 — AI hỏi',
    'Roleplay Round 2 — You Ask': 'Roleplay Round 2 — Bạn hỏi',
  };
  if (map[s]) return map[s];

  return s
    .replace(/\s+—\s+Q(\d+)$/i, ' — Câu $1')
    .replace(/^Topic Q&A\b/i, 'Hỏi đáp chủ đề');
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((item) => translateStaticFeedbackVi(String(item ?? ''))).filter(Boolean);
}

/**
 * Normalize a raw SpeakingFeedback object (handling alternate English keys from older records)
 * into a canonical SpeakingFeedback shape ready for Vietnamese UI rendering.
 */
export function normalizeSpeakingFeedbackVi(raw?: Partial<SpeakingFeedback> | Record<string, unknown> | null): SpeakingFeedback {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const rawSummary =
    src.summary ?? src.overall_comment ?? src.overallComment ?? src.overview ?? '';
  const rawCritique =
    src.honest_critique ?? src.honestCritique ?? src.critique ?? src.feedback ?? src.comment ?? '';
  const rawNextDrill = src.next_drill ?? src.nextDrill ?? src.drill ?? src.action_item ?? '';

  const rawIssues = Array.isArray(src.pronunciation_issues)
    ? src.pronunciation_issues
    : Array.isArray(src.pronunciationIssues)
      ? src.pronunciationIssues
      : [];

  const pronunciationIssues = rawIssues
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((it) => ({
      target: String(it.target ?? ''),
      heard_as: String(it.heard_as ?? it.heardAs ?? ''),
      tip: translateStaticFeedbackVi(String(it.tip ?? it.note ?? it.fix ?? '')),
    }));

  const stressList = asStringArray(
    src.stress_and_intonation ?? src.stressAndIntonation ?? src.intonation_notes ?? src.intonationTips,
  );
  const fixExamples = Array.isArray(src.fix_examples)
    ? src.fix_examples.map((x) => String(x ?? '').trim()).filter(Boolean)
    : Array.isArray(src.fixExamples)
      ? src.fixExamples.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];

  const strengths = asStringArray(src.strengths ?? src.positive_points);
  const improvements = asStringArray(src.improvements ?? src.weaknesses ?? src.areas_to_improve ?? src.tips);
  const grammarNotes = asStringArray(src.grammar_notes ?? src.grammarNotes ?? src.grammar_issues);

  const normalized: SpeakingFeedback = {
    transcript: typeof src.transcript === 'string' ? src.transcript : undefined,
    overall_score: Number(src.overall_score ?? src.overallScore ?? 0),
    pronunciation_score: Number(src.pronunciation_score ?? src.pronunciationScore ?? 0),
    intonation_score: Number(src.intonation_score ?? src.intonationScore ?? 0),
    summary: translateStaticFeedbackVi(String(rawSummary)),
    strengths,
    improvements,
    grammar_notes: grammarNotes,
    pronunciation_issues: pronunciationIssues,
    stress_and_intonation: stressList,
    fix_examples: fixExamples,
    honest_critique: translateStaticFeedbackVi(String(rawCritique)),
    next_drill: translateStaticFeedbackVi(String(rawNextDrill)),
    record_type: src.record_type === 'consolidated' ? 'consolidated' : src.record_type === 'single' ? 'single' : undefined,
    round_label: typeof src.round_label === 'string' ? src.round_label : undefined,
    dialogue_context: typeof src.dialogue_context === 'string' ? src.dialogue_context : undefined,
    turn_cue: typeof src.turn_cue === 'string' ? src.turn_cue : undefined,
    session_group_id: typeof src.session_group_id === 'string' ? src.session_group_id : undefined,
    round_2_transcript: typeof src.round_2_transcript === 'string' ? src.round_2_transcript : undefined,
    round_2_ai_reply: typeof src.round_2_ai_reply === 'string' ? src.round_2_ai_reply : undefined,
    consolidated_scores:
      src.consolidated_scores && typeof src.consolidated_scores === 'object'
        ? (src.consolidated_scores as { overall: number; pronunciation: number; intonation: number })
        : undefined,
    round_1_feedback: src.round_1_feedback
      ? normalizeSpeakingFeedbackVi(src.round_1_feedback as Record<string, unknown>)
      : null,
    round_2_feedback: src.round_2_feedback
      ? normalizeSpeakingFeedbackVi(src.round_2_feedback as Record<string, unknown>)
      : null,
  };

  return normalized;
}

/** Check whether a normalized SpeakingFeedback record still contains English commentary fields. */
export function isSpeakingFeedbackMostlyEnglish(raw?: Partial<SpeakingFeedback> | null): boolean {
  if (!raw) return false;
  const fb = normalizeSpeakingFeedbackVi(raw);
  const candidates: string[] = [
    fb.summary,
    fb.honest_critique,
    fb.next_drill,
    ...(fb.strengths ?? []),
    ...(fb.improvements ?? []),
    ...(fb.grammar_notes ?? []),
    ...fb.stress_and_intonation,
    ...fb.pronunciation_issues.map((i) => i.tip),
  ];
  if (candidates.some((c) => isLikelyEnglishText(c))) return true;
  if (fb.round_1_feedback && isSpeakingFeedbackMostlyEnglish(fb.round_1_feedback)) return true;
  if (fb.round_2_feedback && isSpeakingFeedbackMostlyEnglish(fb.round_2_feedback)) return true;
  return false;
}
