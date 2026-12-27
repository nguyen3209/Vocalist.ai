// Multi-game Vocabulary Quiz: Audio, Meaning, IPA, Partial-Word, Context, Cloze.
// Requires 2 non-consecutive correct checks (server-tracked) before moving to vocab_mastered.
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Trophy, Volume2 } from 'lucide-react';
import type { ExercisePrompt, VocabItem } from '../../types';
import {
  REQUIRED_NON_CONSECUTIVE_PASSES,
  buildInterleavedQuizQueue,
  createExercise,
} from '../../lib/vocabEngine';
import { speakUsEnglish } from '../../lib/speech';
import { ApiError, submitVocabReview } from '../../lib/apiClient';
import { useStudio } from '../../context/StudioContext';

interface VocabQuizProps {
  words: VocabItem[];
  onComplete: () => Promise<void>;
  onReturnMenu: () => void;
}

export const VocabQuiz: React.FC<VocabQuizProps> = ({ words, onComplete, onReturnMenu }) => {
  const { openTokenModal, showToast } = useStudio();
  const initialQueue = useMemo(() => buildInterleavedQuizQueue(words), [words]);
  const [queue, setQueue] = useState<ExercisePrompt[]>(initialQueue);
  const [cursor, setCursor] = useState(0);
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [masteredNow, setMasteredNow] = useState<string[]>([]);
  const [sessionNonce] = useState(() => Math.random().toString(36).slice(2, 7));
  const [lastFeedback, setLastFeedback] = useState<{
    ok: boolean;
    passes: number;
    movedTo: string;
    explanation: string;
    fixTip: string;
    expected: string;
  } | null>(null);

  const current = queue[cursor];

  if (!current) {
    return (
      <div className="rounded-[20px] border border-[#10B981]/40 bg-[#111827] p-8 text-center">
        <Trophy className="mx-auto h-10 w-10 text-[#10B981]" />
        <h3 className="mt-3 text-xl font-bold text-[#F9FAFB]">Session Complete!</h3>
        <p className="mt-1 text-xs text-[#9CA3AF]">
          {masteredNow.length > 0
            ? `${masteredNow.length} word(s) earned 2 non-consecutive passes and moved to vocab_mastered.`
            : 'All checks logged to review_history in Supabase.'}
        </p>
        {masteredNow.length > 0 && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {masteredNow.map((w) => (
              <span
                key={w}
                className="rounded-full border border-[#10B981]/40 bg-[#10B981]/15 px-3 py-1 text-xs font-semibold text-[#6EE7B7]"
              >
                {w}
              </span>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            void onComplete();
            onReturnMenu();
          }}
          className="mt-6 rounded-[10px] bg-[#8B5CF6] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
        >
          Return to Vocabulary Menu
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      // Unique sessionId per step ensures separated interleaved checks count as non-consecutive
      const sessionId = `quiz-${sessionNonce}-step-${cursor}`;
      const res = await submitVocabReview({
        word: current.wordItem.word,
        pool: current.wordItem.pool,
        exerciseType: current.type,
        sessionId,
        userAnswer: answer,
        expectedAnswer: current.wordItem.word,
        meaningVi: current.wordItem.meaning_vi,
        ipa: current.wordItem.ipa,
        context: current.wordItem.context,
        partOfSpeech: current.wordItem.part_of_speech,
      });

      setLastFeedback({
        ok: res.isCorrect,
        passes: res.nonConsecutivePasses,
        movedTo: res.movedTo,
        explanation: res.explanation,
        fixTip: res.fixTip,
        expected: current.wordItem.word,
      });

      if (res.isCorrect && res.movedTo === 'mastered') {
        setMasteredNow((prev) =>
          prev.includes(current.wordItem.word) ? prev : [...prev, current.wordItem.word],
        );
      }

      if (!res.isCorrect) {
        // Reset & re-queue 2 fresh non-consecutive checks at the end of the queue
        setQueue((prev) => [
          ...prev,
          createExercise(current.wordItem, 'meaning', cursor + 10),
          createExercise(current.wordItem, 'cloze', cursor + 20),
        ]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) openTokenModal();
      showToast(err instanceof Error ? err.message : 'Không thể chấm đáp án.', 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    setLastFeedback(null);
    setAnswer('');
    setCursor((c) => c + 1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
        <span className="inline-flex items-center gap-2">
          <span className="rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 px-2.5 py-0.5 font-semibold text-[#C4B5FD]">
            {current.promptLabel}
          </span>
          <span>
            Check <strong className="text-[#F9FAFB]">{cursor + 1}</strong> / {queue.length}
          </span>
        </span>
        <span>Mastered this run: {masteredNow.length}</span>
      </div>

      <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="text-lg font-semibold text-[#F9FAFB] leading-relaxed">{current.promptBody}</p>
            {current.hint && <p className="text-xs text-[#9CA3AF]">Hint: {current.hint}</p>}
          </div>
          <button
            type="button"
            onClick={() => speakUsEnglish(current.wordItem.word)}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3 py-2 text-xs text-[#F9FAFB] hover:border-[#8B5CF6]"
          >
            <Volume2 className="h-4 w-4 text-[#06B6D4]" />
            Audio
          </button>
        </div>

        {!lastFeedback ? (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              autoFocus
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type exact English word (case & extra spaces normalized)..."
              className="flex-1 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-4 py-2.5 text-sm text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit
            </button>
          </form>
        ) : (
          <div
            className={`mt-5 rounded-[14px] border p-4 text-xs ${
              lastFeedback.ok
                ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#6EE7B7]'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2">
              {lastFeedback.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981] mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              )}
              <div className="space-y-1">
                <p className="font-semibold">
                  {lastFeedback.ok
                    ? lastFeedback.movedTo === 'mastered'
                      ? `Đã thuộc! "${lastFeedback.expected}" đạt ${REQUIRED_NON_CONSECUTIVE_PASSES} lần đúng không liên tiếp.`
                      : `Chính xác (${lastFeedback.passes}/${REQUIRED_NON_CONSECUTIVE_PASSES} lần đúng không liên tiếp). Tiếp tục nhé!`
                    : `Chưa đúng "${lastFeedback.expected}". Chuỗi đúng đã đặt lại và đưa vào cuối hàng chờ.`}
                </p>
                <p>{lastFeedback.explanation}</p>
                {lastFeedback.fixTip && <p className="text-[#F9FAFB]">Cách sửa: {lastFeedback.fixTip}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={handleNext}
              className="mt-3 rounded-[10px] bg-[#8B5CF6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
            >
              Continue →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
