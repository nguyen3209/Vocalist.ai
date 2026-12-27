// Vocabulary Arena (/vocab): Mandatory Review Gate, Daily Queue (10 + +10 More),
// 3D Flashcards, 6-Game Interleaved Quiz, and PDF/JSON/CSV/TXT Importer.
import React, { useMemo, useState } from 'react';
import { BookOpen, FileUp, History, Lock, Plus, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import type { VocabItem } from '../../types';
import { useStudio } from '../../context/StudioContext';
import { DAILY_QUEUE_SIZE, buildDailyQueue } from '../../lib/vocabEngine';
import { speakUsEnglish } from '../../lib/speech';
import { ReviewGate } from './ReviewGate';
import { FlashcardDeck } from './FlashcardDeck';
import { VocabQuiz } from './VocabQuiz';
import { VocabImporter } from './VocabImporter';
import { FeedbackHistoryDrawer } from '../shared/FeedbackHistoryDrawer';

type ArenaView = 'menu' | 'gate' | 'flashcards' | 'quiz';

export const VocabArenaPage: React.FC = () => {
  const { snapshot, refresh } = useStudio();
  const [view, setView] = useState<ArenaView>('menu');
  const [queueLimit, setQueueLimit] = useState(DAILY_QUEUE_SIZE);
  const [gateCleared, setGateCleared] = useState(false);
  const [prioritizedMissed, setPrioritizedMissed] = useState<VocabItem[]>([]);
  const [importerOpen, setImporterOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activePoolTab, setActivePoolTab] = useState<'forgotten' | 'unlearned' | 'mastered'>('forgotten');

  const forgotten = snapshot?.vocabForgotten ?? [];
  const unlearned = snapshot?.vocabUnlearned ?? [];
  const mastered = snapshot?.vocabMastered ?? [];

  const needsGate = forgotten.length > 0 && !gateCleared;

  const dailyQueue = useMemo(() => {
    const mergedForgotten = [...prioritizedMissed, ...forgotten];
    return buildDailyQueue(mergedForgotten, unlearned, queueLimit);
  }, [forgotten, prioritizedMissed, queueLimit, unlearned]);

  const displayedPool =
    activePoolTab === 'forgotten' ? forgotten : activePoolTab === 'unlearned' ? unlearned : mastered;

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-[#F9FAFB]">
            <BookOpen className="h-5 w-5 text-[#10B981]" />
            Vocabulary Arena
          </h1>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            Daily queue: {dailyQueue.length} words (prioritizing forgotten words). Mastery requires 2 non-consecutive passes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3.5 py-2 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
          >
            <History className="h-3.5 w-3.5 text-[#06B6D4]" />
            Lịch sử nhận xét ({snapshot?.reviewHistory?.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setImporterOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3.5 py-2 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
          >
            <FileUp className="h-3.5 w-3.5 text-[#06B6D4]" />
            Import PDF / JSON / CSV / TXT
          </button>
          <button
            type="button"
            onClick={() => setQueueLimit((n) => n + DAILY_QUEUE_SIZE)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3.5 py-2 text-xs font-semibold text-[#C4B5FD] hover:bg-[#8B5CF6]/25"
          >
            <Plus className="h-3.5 w-3.5" />
            +10 More Words
          </button>
        </div>
      </div>

      {/* Mode navigation / Gate banner */}
      {view === 'menu' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Step 1: Mandatory Review Gate */}
          <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#F9FAFB]">1. Review Gate</span>
                {needsGate ? (
                  <span className="rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                    Locked ({forgotten.length} due)
                  </span>
                ) : (
                  <span className="rounded-full bg-[#10B981]/15 border border-[#10B981]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#10B981]">
                    Cleared
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs text-[#9CA3AF]">
                Check forgotten words before unlocking new study. Correct moves to mastered; wrong prioritizes today.
              </p>
            </div>
            <button
              type="button"
              disabled={forgotten.length === 0}
              onClick={() => setView('gate')}
              className="w-full rounded-[10px] bg-amber-500/20 border border-amber-500/40 px-4 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
            >
              {forgotten.length > 0 ? `Start Review Gate (${forgotten.length})` : 'No Forgotten Words Due'}
            </button>
          </div>

          {/* Step 2: 3D Flashcards */}
          <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#F9FAFB]">2. 3D Flashcards</span>
                {needsGate ? (
                  <Lock className="h-4 w-4 text-amber-400" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                )}
              </div>
              <p className="mt-2 text-xs text-[#9CA3AF]">
                Front: word, IPA, US English TTS. Back: Vietnamese meaning &amp; usage context. Ends with readiness check.
              </p>
            </div>
            <button
              type="button"
              disabled={needsGate || dailyQueue.length === 0}
              onClick={() => setView('flashcards')}
              className="w-full rounded-[10px] bg-[#8B5CF6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-40"
            >
              {needsGate ? 'Complete Review Gate First' : `Open Flashcards (${dailyQueue.length})`}
            </button>
          </div>

          {/* Step 3: 6-Game Interleaved Quiz */}
          <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#F9FAFB]">3. Typing &amp; Cloze Quiz</span>
                <Sparkles className="h-4 w-4 text-[#06B6D4]" />
              </div>
              <p className="mt-2 text-xs text-[#9CA3AF]">
                Audio, meaning, IPA, partial-word, context &amp; cloze. 2 non-consecutive passes required to master.
              </p>
            </div>
            <button
              type="button"
              disabled={needsGate || dailyQueue.length === 0}
              onClick={() => setView('quiz')}
              className="w-full rounded-[10px] bg-[#06B6D4]/20 border border-[#06B6D4]/40 px-4 py-2.5 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/30 disabled:opacity-40"
            >
              {needsGate ? 'Locked by Review Gate' : `Start Interleaved Quiz (${dailyQueue.length})`}
            </button>
          </div>
        </div>
      )}

      {view === 'gate' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setView('menu')}
            className="text-xs text-[#9CA3AF] hover:text-white"
          >
            ← Back to Arena Menu
          </button>
          <ReviewGate
            words={forgotten.slice(0, 10)}
            onUnlocked={(missed) => {
              setPrioritizedMissed(missed);
              setGateCleared(true);
              void refresh();
              setView('flashcards');
            }}
          />
        </div>
      )}

      {view === 'flashcards' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setView('menu')}
            className="text-xs text-[#9CA3AF] hover:text-white"
          >
            ← Back to Arena Menu
          </button>
          <FlashcardDeck words={dailyQueue} onReadyForQuiz={() => setView('quiz')} />
        </div>
      )}

      {view === 'quiz' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setView('menu')}
            className="text-xs text-[#9CA3AF] hover:text-white"
          >
            ← Back to Arena Menu
          </button>
          <VocabQuiz
            words={dailyQueue}
            onComplete={refresh}
            onReturnMenu={() => {
              setGateCleared(false);
              setView('menu');
            }}
          />
        </div>
      )}

      {/* Logical Supabase Pool Browser */}
      <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {(['forgotten', 'unlearned', 'mastered'] as const).map((pool) => {
            const count =
              pool === 'forgotten' ? forgotten.length : pool === 'unlearned' ? unlearned.length : mastered.length;
            return (
              <button
                key={pool}
                type="button"
                onClick={() => setActivePoolTab(pool)}
                className={`rounded-[10px] px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activePoolTab === pool
                    ? 'bg-[#8B5CF6] text-white'
                    : 'bg-[#0B0F19] text-[#9CA3AF] border border-[#1F2937] hover:text-white'
                }`}
              >
                vocab_{pool} ({count})
              </button>
            );
          })}
        </div>

        {displayedPool.length === 0 ? (
          <p className="text-xs text-[#9CA3AF] py-4 text-center">
            No words in <code>vocab_{activePoolTab}</code> yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {displayedPool.slice(0, 30).map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#F9FAFB]">{item.word}</p>
                  {item.ipa && <p className="text-[11px] text-[#06B6D4]">{item.ipa}</p>}
                  <p className="mt-0.5 text-xs text-[#9CA3AF] line-clamp-2">{item.meaning_vi}</p>
                  {item.last_error && activePoolTab === 'forgotten' && (
                    <p className="mt-1 text-[10px] text-amber-300 line-clamp-2">{item.last_error}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => speakUsEnglish(item.word)}
                  className="shrink-0 rounded-[8px] p-1.5 text-[#9CA3AF] hover:bg-[#1F2937] hover:text-[#06B6D4]"
                  aria-label={`Speak ${item.word}`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {importerOpen && (
        <VocabImporter onClose={() => setImporterOpen(false)} onImported={refresh} />
      )}

      <FeedbackHistoryDrawer
        open={historyOpen}
        initialTab="vocab"
        onClose={() => setHistoryOpen(false)}
      />
    </div>
  );
};
