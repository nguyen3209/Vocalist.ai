// Vocabulary engine: normalization, queue builder, exercise generator,
// non-consecutive pass tracking, and honest error/fix analysis.
import type {
  ExercisePrompt,
  ExerciseType,
  ReviewHistoryRow,
  VocabItem,
} from '../types';

export const REQUIRED_NON_CONSECUTIVE_PASSES = 2;
export const DAILY_QUEUE_SIZE = 10;

/** Normalize user answer and expected answer for fair case/whitespace-insensitive grading. */
export function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Clean an imported English vocabulary term by stripping leading bullet/number noise,
 * stray surrounding dashes/punctuation, and collapsing consecutive whitespace.
 * Preserves legitimate internal hyphens (e.g., "well-known", "check-in", "mother-in-law").
 */
export function cleanVocabTerm(raw: string): string {
  let cleaned = raw
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/^(?:[\s•●▪◦‣⁃*\-–—_+]+|\(?\d+[.)]\s*|\d+\s+[\-–—:]\s*)+/, '')
    .replace(/[\s•●▪◦‣⁃\-–—_,;:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Unwrap matching outer quotes/backticks if someone pasted "'term'" or "\"term\""
  if (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('`') && cleaned.endsWith('`')))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
    cleaned = cleaned
      .replace(/^(?:[\s•●▪◦‣⁃*\-–—_+]+|\(?\d+[.)]\s*|\d+\s+[\-–—:]\s*)+/, '')
      .replace(/[\s•●▪◦‣⁃\-–—_,;:]+$/, '')
      .trim();
  }

  return cleaned;
}

/**
 * Clean an imported Vietnamese meaning by stripping leading bullet/dash/number markers,
 * trailing stray dashes/bullets, and collapsing consecutive whitespace.
 */
export function cleanVocabMeaning(raw: string): string {
  return raw
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/^(?:[\s•●▪◦‣⁃*\-–—_+]+|\(?\d+[.)]\s*)+/, '')
    .replace(/[\s•●▪◦‣⁃\-–—_]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isExactMatch(userAnswer: string, expectedWord: string): boolean {
  return normalizeAnswer(userAnswer) === normalizeAnswer(expectedWord);
}

/**
 * Produce a concrete Vietnamese explanation and fix suggestion when the user misses a word.
 */
export function explainVocabError(userAnswer: string, expectedWord: string): {
  explanation: string;
  fixTip: string;
} {
  const got = normalizeAnswer(userAnswer);
  const exp = normalizeAnswer(expectedWord);

  if (!got) {
    return {
      explanation: `Bạn để trống câu trả lời. Đáp án đúng là "${expectedWord}".`,
      fixTip: `Đọc thành tiếng "${expectedWord}", chú ý nhịp âm tiết rồi gõ lại chính xác.`,
    };
  }

  if (got === exp) {
    return { explanation: 'Chính xác.', fixTip: '' };
  }

  let firstDiff = -1;
  const maxLen = Math.max(got.length, exp.length);
  for (let i = 0; i < maxLen; i++) {
    if (got[i] !== exp[i]) {
      firstDiff = i;
      break;
    }
  }

  const lengthNote =
    got.length < exp.length
      ? `thiếu ${exp.length - got.length} ký tự`
      : got.length > exp.length
        ? `thừa ${got.length - exp.length} ký tự`
        : 'cùng độ dài nhưng sai/đảo chữ cái';

  const snippetGot = got.slice(Math.max(0, firstDiff - 1), firstDiff + 3);
  const snippetExp = exp.slice(Math.max(0, firstDiff - 1), firstDiff + 3);

  return {
    explanation: `Bạn gõ "${userAnswer.trim()}" thay vì "${expectedWord}" (${lengthNote}, lệch đầu tiên ở vị trí ${firstDiff + 1}: "${snippetGot}" so với "${snippetExp}").`,
    fixTip: `So sánh từng chữ: ${expectedWord.split('').join(' · ')}. Chú ý vị trí ${firstDiff + 1} ("${exp[firstDiff] ?? ''}").`,
  };
}

/**
 * Build today's study queue prioritizing `vocab_forgotten` first, then `vocab_unlearned`.
 */
export function buildDailyQueue(
  forgotten: VocabItem[],
  unlearned: VocabItem[],
  limit = DAILY_QUEUE_SIZE,
): VocabItem[] {
  const seen = new Set<string>();
  const queue: VocabItem[] = [];

  for (const item of [...forgotten, ...unlearned]) {
    const key = normalizeAnswer(item.word);
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push(item);
    if (queue.length >= limit) break;
  }
  return queue;
}

/** Mask letters to build partial-word-to-type prompt (e.g., r _ s _ l _ e _ t). */
export function maskWordPartial(word: string): string {
  const chars = word.trim().split('');
  if (chars.length <= 2) return chars.map((c, i) => (i === 0 ? c : '_')).join(' ');
  return chars
    .map((ch, idx) => {
      if (ch === ' ' || ch === '-') return ch;
      if (idx === 0 || idx === chars.length - 1 || idx % 3 === 0) return ch;
      return '_';
    })
    .join(' ');
}

/** Build a cloze sentence replacing the target word (case-insensitive) with blanks. */
export function buildClozeSentence(word: string, context: string): string {
  if (!context.trim()) {
    return `Fill in the blank using the word that means the target concept: "_____"`;
  }
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}[a-z]*\\b`, 'gi');
  if (regex.test(context)) {
    return context.replace(regex, '_____');
  }
  return `${context}  [Target: _____]`;
}

const GAME_TYPES: ExerciseType[] = ['audio', 'meaning', 'ipa', 'partial', 'context', 'cloze'];

/** Create an exercise prompt for a word and game type. */
export function createExercise(wordItem: VocabItem, type: ExerciseType, roundIdx: number): ExercisePrompt {
  const id = `${wordItem.word}-${type}-${roundIdx}-${Math.random().toString(36).slice(2, 6)}`;

  switch (type) {
    case 'gate':
      return {
        id,
        wordItem,
        type,
        promptLabel: 'Mandatory Review Check',
        promptBody: wordItem.meaning_vi || wordItem.context || 'Type the word you hear.',
        hint: wordItem.ipa ? `IPA: ${wordItem.ipa}` : undefined,
      };
    case 'audio':
      return {
        id,
        wordItem,
        type,
        promptLabel: 'Audio → Type',
        promptBody: 'Listen to the US English pronunciation and type the exact word.',
        hint: wordItem.part_of_speech || undefined,
      };
    case 'meaning':
      return {
        id,
        wordItem,
        type,
        promptLabel: 'Meaning → Type',
        promptBody: wordItem.meaning_vi,
        hint: wordItem.part_of_speech ? `Part of speech: ${wordItem.part_of_speech}` : undefined,
      };
    case 'ipa':
      return {
        id,
        wordItem,
        type,
        promptLabel: 'IPA → Type',
        promptBody: wordItem.ipa || 'No IPA saved — use audio fallback.',
        hint: wordItem.meaning_vi,
      };
    case 'partial':
      return {
        id,
        wordItem,
        type,
        promptLabel: 'Partial Word → Type',
        promptBody: maskWordPartial(wordItem.word),
        hint: wordItem.meaning_vi,
      };
    case 'context':
      return {
        id,
        wordItem,
        type,
        promptLabel: 'Context → Type',
        promptBody: wordItem.context || `Hint meaning: ${wordItem.meaning_vi}`,
        hint: 'Identify the target word that fits this usage context.',
      };
    case 'cloze':
      return {
        id,
        wordItem,
        type,
        promptLabel: 'Cloze Fill',
        promptBody: buildClozeSentence(wordItem.word, wordItem.context),
        hint: wordItem.meaning_vi,
      };
  }
}

/**
 * Build a multi-type interleaved quiz queue so every word appears with non-consecutive checks.
 * Pass 1 uses one game type; Pass 2 uses a different game type after interleaving other words.
 */
export function buildInterleavedQuizQueue(words: VocabItem[]): ExercisePrompt[] {
  const pass1: ExercisePrompt[] = words.map((w, i) => {
    const type = GAME_TYPES[i % GAME_TYPES.length];
    return createExercise(w, type, 1);
  });

  if (words.length <= 1) {
    // Still give a second different exercise type, clearly flagged as round 2.
    return [
      ...pass1,
      ...words.map((w, i) => createExercise(w, GAME_TYPES[(i + 2) % GAME_TYPES.length], 2)),
    ];
  }

  // Rotate words in pass 2 so the last word of pass 1 never sits directly before itself.
  const rotated = [...words.slice(1), words[0]];
  const pass2: ExercisePrompt[] = rotated.map((w, i) => {
    const type = GAME_TYPES[(i + 3) % GAME_TYPES.length];
    return createExercise(w, type, 2);
  });

  return [...pass1, ...pass2];
}

/**
 * Compute consecutive distinct-session passes since the word's last failure
 * using real review_history rows (sorted newest-first or unsorted).
 */
export function countNonConsecutivePasses(word: string, history: ReviewHistoryRow[]): number {
  const key = normalizeAnswer(word);
  const wordRows = history
    .filter((r) => normalizeAnswer(r.word) === key)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const passedSessions = new Set<string>();
  for (const row of wordRows) {
    if (!row.is_correct) break;
    passedSessions.add(row.session_id);
  }
  return passedSessions.size;
}
