// Mandatory Review Gate locking new-word study until forgotten words are checked.
// Correct -> moves to vocab_mastered. Wrong -> explains error & fix, moves to vocab_forgotten.
import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, Volume2 } from 'lucide-react';
import type { VocabItem } from '../../types';
import { speakUsEnglish } from '../../lib/speech';
import { buildClozeSentence } from '../../lib/vocabEngine';
import { ApiError, submitVocabReview } from '../../lib/apiClient';
import { useStudio } from '../../context/StudioContext';

interface ReviewGateProps {
  words: VocabItem[];
  onUnlocked: (prioritizedMissed: VocabItem[]) => void;
}

export const ReviewGate: React.FC<ReviewGateProps> = ({ words, onUnlocked }) => {
  const { openTokenModal, showToast } = useStudio();
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [missedList, setMissedList] = useState<VocabItem[]>([]);
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    explanation: string;
    fixTip: string;
    word: string;
  } | null>(null);

  const current = words[index];

  if (!current) {
    return (
      <div className="rounded-[20px] border border-[#10B981]/40 bg-[#111827] p-6 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-[#10B981]" />
        <h3 className="mt-2 text-base font-semibold text-[#F9FAFB]">Review Gate Cleared</h3>
        <p className="mt-1 text-xs text-[#9CA3AF]">
          {missedList.length > 0
            ? `${missedList.length} missed word(s) moved to vocab_forgotten and prioritized in today's study queue.`
            : 'All checked words passed and moved to vocab_mastered.'}
        </p>
        <button
          type="button"
          onClick={() => onUnlocked(missedList)}
          className="mt-4 rounded-[10px] bg-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
        >
          Proceed to Today&apos;s Flashcards →
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await submitVocabReview({
        word: current.word,
        pool: current.pool,
        exerciseType: 'gate',
        sessionId: `gate-${new Date().toISOString().slice(0, 10)}-${index}`,
        userAnswer: answer,
        expectedAnswer: current.word,
        meaningVi: current.meaning_vi,
        ipa: current.ipa,
        context: current.context,
        partOfSpeech: current.part_of_speech,
        forceGateCheck: true,
      });

      setLastResult({
        ok: res.isCorrect,
        explanation: res.explanation,
        fixTip: res.fixTip,
        word: current.word,
      });

      if (!res.isCorrect) {
        setMissedList((prev) => [...prev, { ...current, pool: 'forgotten', last_error: res.explanation, last_fix: res.fixTip }]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) openTokenModal();
      showToast(err instanceof Error ? err.message : 'Không lưu được kết quả kiểm tra.', 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    setLastResult(null);
    setAnswer('');
    setIndex((i) => i + 1);
  };

  return (
    <div className="rounded-[20px] border border-amber-500/40 bg-[#111827] p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 text-amber-300">
          <ShieldAlert className="h-5 w-5" />
          <h2 className="text-base font-semibold">Mandatory Review Gate</h2>
        </div>
        <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
          {index + 1} / {words.length}
        </span>
      </div>

      <p className="text-xs text-[#9CA3AF] mb-4">
        New-word study is locked until you check your forgotten words. Correct answers move straight to{' '}
        <code className="text-[#10B981]">vocab_mastered</code>; misses stay in{' '}
        <code className="text-amber-300">vocab_forgotten</code> and jump to the top of today&apos;s queue.
      </p>

      <div className="rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">Vietnamese Meaning</p>
            <p className="mt-1 text-lg font-semibold text-[#F9FAFB]">{current.meaning_vi}</p>
            {current.ipa && <p className="mt-1 text-xs text-[#06B6D4]">{current.ipa}</p>}
          </div>
          <button
            type="button"
            onClick={() => speakUsEnglish(current.word)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#111827] px-3 py-2 text-xs text-[#F9FAFB] hover:border-[#8B5CF6]"
          >
            <Volume2 className="h-4 w-4 text-[#06B6D4]" />
            Listen
          </button>
        </div>

        {current.context && (
          <p className="mt-3 text-xs italic text-[#9CA3AF]">
            &ldquo;{buildClozeSentence(current.word, current.context)}&rdquo;
          </p>
        )}

        {!lastResult ? (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              autoFocus
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type the English word..."
              className="flex-1 rounded-[10px] border border-[#1F2937] bg-[#111827] px-3.5 py-2.5 text-sm text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Check Word
            </button>
          </form>
        ) : (
          <div
            className={`mt-4 rounded-[12px] border p-4 text-xs ${
              lastResult.ok
                ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#6EE7B7]'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2">
              {lastResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              )}
              <div className="space-y-1">
                <p className="font-semibold">
                  {lastResult.ok
                    ? `Chính xác! "${lastResult.word}" đã chuyển sang vocab_mastered.`
                    : `Chưa đúng — "${lastResult.word}" được ưu tiên vào danh sách học hôm nay.`}
                </p>
                <p>{lastResult.explanation}</p>
                {lastResult.fixTip && <p className="text-[#F9FAFB]">Cách sửa: {lastResult.fixTip}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={handleNext}
              className="mt-3 rounded-[10px] bg-[#8B5CF6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
            >
              Next Word →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
