// POST /api/vocab/review
// Grades a vocab check (normalized case/whitespace), writes review_history,
// and moves words between vocab_unlearned, vocab_forgotten, and vocab_mastered.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  buildVocabFeedback,
  getSupabaseAdmin,
  normalizeWord,
  parseJsonBody,
  requireApiAuth,
} from '../_lib/serverEnv.js';

interface ReviewBody {
  word?: string;
  pool?: 'unlearned' | 'forgotten' | 'mastered';
  exerciseType?: string;
  sessionId?: string;
  userAnswer?: string;
  expectedAnswer?: string;
  meaningVi?: string;
  ipa?: string;
  context?: string;
  partOfSpeech?: string;
  forceGateCheck?: boolean;
}

const REQUIRED_NON_CONSECUTIVE_PASSES = 2;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!requireApiAuth(req, res)) return;

  try {
    const body = parseJsonBody<ReviewBody>(req);
    const word = (body.word || body.expectedAnswer || '').trim();
    const expectedAnswer = (body.expectedAnswer || word).trim();
    const userAnswer = String(body.userAnswer ?? '');
    const exerciseType = (body.exerciseType || 'meaning').trim();
    const sessionId = (body.sessionId || `sess-${Date.now()}`).trim();
    const isGate = Boolean(body.forceGateCheck || exerciseType === 'gate');

    if (!word) {
      return res.status(400).json({ error: 'Missing word field.' });
    }

    const admin = getSupabaseAdmin();
    const { isCorrect, explanation, fixTip } = buildVocabFeedback(userAnswer, expectedAnswer);

    // 1. Always log to review_history for honest progress & non-consecutive tracking
    const { error: historyError } = await admin.from('review_history').insert({
      word,
      session_id: sessionId,
      exercise_type: exerciseType,
      is_correct: isCorrect,
      user_answer: userAnswer.trim(),
      expected_answer: expectedAnswer,
      feedback: isCorrect ? explanation : `${explanation} ${fixTip}`.trim(),
    });
    if (historyError) throw historyError;

    // Locate metadata from existing tables if caller omitted optional fields
    const wordLower = normalizeWord(word);
    const baseRecord = {
      word,
      ipa: (body.ipa ?? '').trim(),
      meaning_vi: (body.meaningVi ?? '').trim() || word,
      context: (body.context ?? '').trim(),
      part_of_speech: (body.partOfSpeech ?? '').trim(),
      updated_at: new Date().toISOString(),
    };

    const deleteFromTable = async (table: string) => {
      await admin.from(table).delete().ilike('word', wordLower);
    };

    // 2. Compute non-consecutive pass count since last failure
    const { data: recentRows, error: fetchHistErr } = await admin
      .from('review_history')
      .select('session_id, is_correct, created_at')
      .ilike('word', wordLower)
      .order('created_at', { ascending: false })
      .limit(20);
    if (fetchHistErr) throw fetchHistErr;

    const distinctSessions = new Set<string>();
    for (const row of recentRows ?? []) {
      if (!row.is_correct) break;
      distinctSessions.add(String(row.session_id));
    }
    const nonConsecutivePasses = distinctSessions.size;

    let movedTo: 'mastered' | 'forgotten' | 'unlearned' | 'kept' = 'kept';

    if (!isCorrect) {
      // Failure ALWAYS moves/keeps the word in vocab_forgotten with miss_count + error/fix
      const { data: existingForgotten } = await admin
        .from('vocab_forgotten')
        .select('word, miss_count')
        .ilike('word', wordLower)
        .maybeSingle();

      const nextMissCount = (existingForgotten?.miss_count ?? 0) + 1;
      const canonicalWord = existingForgotten?.word ?? word;

      await deleteFromTable('vocab_forgotten');
      const { error: upErr } = await admin.from('vocab_forgotten').insert({
        ...baseRecord,
        word: canonicalWord,
        source: isGate ? 'gate_miss' : 'quiz_miss',
        miss_count: nextMissCount,
        last_error: explanation,
        last_fix: fixTip,
        last_missed_at: new Date().toISOString(),
      });
      if (upErr) throw upErr;

      await deleteFromTable('vocab_unlearned');
      await deleteFromTable('vocab_mastered');
      movedTo = 'forgotten';
    } else if (isGate || nonConsecutivePasses >= REQUIRED_NON_CONSECUTIVE_PASSES) {
      // Gate pass OR 2 non-consecutive quiz passes -> promote to vocab_mastered
      const { data: existingMastered } = await admin
        .from('vocab_mastered')
        .select('word')
        .ilike('word', wordLower)
        .maybeSingle();
      const canonicalWord = existingMastered?.word ?? word;

      await deleteFromTable('vocab_mastered');
      const { error: upErr } = await admin.from('vocab_mastered').insert({
        ...baseRecord,
        word: canonicalWord,
        source: isGate ? 'gate_pass' : 'quiz_mastered',
        mastered_at: new Date().toISOString(),
        last_reviewed_at: new Date().toISOString(),
      });
      if (upErr) throw upErr;

      await deleteFromTable('vocab_unlearned');
      await deleteFromTable('vocab_forgotten');
      movedTo = 'mastered';
    } else {
      // 1/2 non-consecutive pass achieved; keep in current pool until 2nd distinct pass
      movedTo = 'kept';
    }

    return res.status(200).json({
      ok: true,
      word,
      isCorrect,
      movedTo,
      nonConsecutivePasses,
      requiredPasses: REQUIRED_NON_CONSECUTIVE_PASSES,
      explanation,
      fixTip,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected review error.';
    return res.status(500).json({ error: message });
  }
}
