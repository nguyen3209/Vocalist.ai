// Local dialogue parser & cue generator for Shadowing & 2-Round Voice Roleplay.
// Generates a clear "những thứ cần phải nói" hint line before every turn in any dialogue.

export interface ParsedDialogueTurn {
  index: number;
  speaker: string;
  role: 'ai' | 'user';
  text: string;
  cueSummary: string;
  keyPhrases: string[];
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them',
  'my', 'your', 'his', 'its', 'our', 'their', 'this', 'that', 'these', 'those',
  'and', 'or', 'but', 'if', 'so', 'to', 'of', 'in', 'on', 'at', 'for', 'with',
  'do', 'does', 'did', 'have', 'has', 'had', 'just', 'still', 'also', 'very',
  'really', 'hey', 'hi', 'hello', 'sure', 'yeah', 'yes', 'no', 'oh', 'well',
  'ok', 'okay', 'great', 'honestly', 'actually',
]);

function extractKeyPhrases(text: string): string[] {
  const words = text
    .replace(/["""'.,!?()[\]:;—–-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w.toLowerCase()));

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(w);
    if (unique.length >= 4) break;
  }
  return unique;
}

function buildTurnCue(text: string, isQuestion: boolean): string {
  const lower = text.toLowerCase();
  if (isQuestion) {
    if (/\b(time|minute|moment|free|busy|ready|track|deadline|when|schedule)\b/.test(lower)) {
      return 'Hỏi về thời gian, tiến độ hoặc lịch trình';
    }
    if (/\b(how|what|why|where|who|which|could|can|would|do you)\b/.test(lower)) {
      return 'Đặt câu hỏi rõ ràng để khai thác thông tin chính';
    }
    return 'Hỏi xác nhận lại thông tin trong hội thoại';
  }

  if (/\b(sorry|unfortunately|honestly|need one more|delay|late|issue|problem|risk)\b/.test(lower)) {
    return 'Nêu thực tế/vấn đề hiện tại và đề xuất phương án an toàn hơn';
  }
  if (/\b(sure|yes|of course|definitely|wrapped up|finished|done|completed)\b/.test(lower)) {
    return 'Đồng ý/xác nhận ngắn gọn và cập nhật kết quả hiện tại';
  }
  if (/\b(thank|appreciate|see you|sounds good|let's)\b/.test(lower)) {
    return 'Chốt ý, cảm ơn hoặc đề xuất bước tiếp theo';
  }
  return 'Trình bày ý chính tự nhiên, nhấn vào các từ khóa quan trọng';
}

export function parseDialogueWithCues(rawDialogue: string): ParsedDialogueTurn[] {
  const lines = rawDialogue
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const speakerRoles = new Map<string, 'ai' | 'user'>();
  const turns: ParsedDialogueTurn[] = [];

  lines.forEach((line, idx) => {
    const match = line.match(/^([A-Za-zÀ-ỹ0-9 _.-]{1,24})\s*:\s*(.+)$/);
    const speaker = match ? match[1].trim() : `Speaker ${idx % 2 === 0 ? 'A' : 'B'}`;
    const text = (match ? match[2] : line).trim();
    if (!text) return;

    let role = speakerRoles.get(speaker.toLowerCase());
    if (!role) {
      role = speakerRoles.size === 0 ? 'ai' : speakerRoles.size === 1 ? 'user' : idx % 2 === 0 ? 'ai' : 'user';
      speakerRoles.set(speaker.toLowerCase(), role);
    }

    const isQuestion = text.includes('?');
    turns.push({
      index: turns.length,
      speaker,
      role,
      text,
      cueSummary: buildTurnCue(text, isQuestion),
      keyPhrases: extractKeyPhrases(text),
    });
  });

  return turns;
}

export interface RoleplayPairPlan {
  round1QuestionTurn: ParsedDialogueTurn;
  round1TargetAnswerTurn: ParsedDialogueTurn;
  round2TargetQuestionTurn: ParsedDialogueTurn;
  round2ReferenceReplyTurn: ParsedDialogueTurn;
}

/**
 * Derive Round 1 (AI asks -> user answers) and Round 2 (user asks -> AI answers)
 * from the parsed dialogue while respecting its structure.
 */
export function buildRoleplayPlan(turns: ParsedDialogueTurn[]): RoleplayPairPlan | null {
  if (turns.length === 0) return null;

  const fallbackTurn = (speaker: string, role: 'ai' | 'user', text: string): ParsedDialogueTurn => ({
    index: 0,
    speaker,
    role,
    text,
    cueSummary: buildTurnCue(text, text.includes('?')),
    keyPhrases: extractKeyPhrases(text),
  });

  const aiTurns = turns.filter((t) => t.role === 'ai');
  const userTurns = turns.filter((t) => t.role === 'user');

  const round1QuestionTurn =
    aiTurns.find((t) => t.text.includes('?')) || aiTurns[0] || turns[0];
  const r1AnswerAfter = turns.find(
    (t) => t.index > round1QuestionTurn.index && t.role === 'user',
  );
  const round1TargetAnswerTurn =
    r1AnswerAfter ||
    userTurns[0] ||
    fallbackTurn('You', 'user', 'Respond naturally based on the dialogue context.');

  // Round 2: user asks a question matching the dialogue structure (prefer a later question, or flip the first question)
  const laterQuestion = turns.find(
    (t) => t.index > round1TargetAnswerTurn.index && t.text.includes('?'),
  );
  const round2TargetQuestionTurn =
    laterQuestion ||
    (round1QuestionTurn.role === 'ai'
      ? {
          ...round1QuestionTurn,
          speaker: 'You',
          role: 'user' as const,
          cueSummary: `Đặt lại câu hỏi theo cấu trúc hội thoại: ${round1QuestionTurn.cueSummary}`,
        }
      : fallbackTurn('You', 'user', 'Ask a natural follow-up question matching this dialogue.'));

  const r2ReplyAfter = laterQuestion
    ? turns.find((t) => t.index > laterQuestion.index)
    : undefined;
  const round2ReferenceReplyTurn =
    r2ReplyAfter ||
    (turns.length >= 2 ? turns[turns.length - 1] : round1TargetAnswerTurn);

  return {
    round1QuestionTurn,
    round1TargetAnswerTurn,
    round2TargetQuestionTurn,
    round2ReferenceReplyTurn,
  };
}
