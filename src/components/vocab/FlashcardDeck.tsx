// 3D Flip Flashcard Deck (Space to flip, US English TTS, Prev/Next, readiness prompt).
import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCw, Volume2 } from 'lucide-react';
import type { VocabItem } from '../../types';
import { speakUsEnglish } from '../../lib/speech';

interface FlashcardDeckProps {
  words: VocabItem[];
  onReadyForQuiz: () => void;
}

export const FlashcardDeck: React.FC<FlashcardDeckProps> = ({ words, onReadyForQuiz }) => {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showReadyPrompt, setShowReadyPrompt] = useState(false);

  const card = words[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.code === 'ArrowRight') {
        if (index < words.length - 1) {
          setIndex((i) => i + 1);
          setFlipped(false);
        } else {
          setShowReadyPrompt(true);
        }
      } else if (e.code === 'ArrowLeft' && index > 0) {
        setIndex((i) => i - 1);
        setFlipped(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, words.length]);

  if (!card) {
    return (
      <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-8 text-center text-xs text-[#9CA3AF]">
        No words in today&apos;s study queue yet. Import vocabulary to start flashcards.
      </div>
    );
  }

  if (showReadyPrompt) {
    return (
      <div className="rounded-[20px] border border-[#8B5CF6]/40 bg-[#111827] p-8 text-center">
        <h3 className="text-lg font-semibold text-[#F9FAFB]">Ready for the Multi-Game Quiz?</h3>
        <p className="mt-2 text-xs text-[#9CA3AF] max-w-md mx-auto">
          You reviewed all {words.length} flashcards. Mastering each word requires{' '}
          <strong className="text-[#F9FAFB]">2 non-consecutive correct checks</strong> across Audio,
          Meaning, IPA, Partial-Word, Context, and Cloze exercises.
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              setShowReadyPrompt(false);
              setIndex(0);
              setFlipped(false);
            }}
            className="rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-5 py-2.5 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
          >
            No — Return to Card 1
          </button>
          <button
            type="button"
            onClick={onReadyForQuiz}
            className="rounded-[10px] bg-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
          >
            Yes — Start Quiz →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
        <span>
          Card <strong className="text-[#F9FAFB]">{index + 1}</strong> / {words.length}
          {card.pool === 'forgotten' && (
            <span className="ml-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              Forgotten Priority
            </span>
          )}
        </span>
        <span>Press Space to flip</span>
      </div>

      {/* 3D flip card */}
      <div className="perspective-1000">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setFlipped((f) => !f)}
          onKeyDown={(e) => e.key === 'Enter' && setFlipped((f) => !f)}
          className={`transform-style-3d relative h-[280px] w-full cursor-pointer transition-transform duration-500 ${
            flipped ? 'rotate-y-180' : ''
          }`}
        >
          {/* Front: word, IPA, US TTS */}
          <div className="backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-[20px] border border-[#1F2937] bg-[#111827] p-6 shadow-xl">
            <span className="text-[11px] uppercase tracking-widest text-[#9CA3AF]">
              {card.part_of_speech || 'Vocabulary'}
            </span>
            <p className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#F9FAFB]">
              {card.word}
            </p>
            <p className="mt-2 text-sm text-[#06B6D4]">{card.ipa || 'No IPA available'}</p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speakUsEnglish(card.word);
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-[10px] border border-[#1F2937] bg-[#1F2937] px-4 py-2 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
            >
              <Volume2 className="h-4 w-4 text-[#06B6D4]" />
              Replay US Audio
            </button>
          </div>

          {/* Back: Vietnamese meaning & usage context */}
          <div className="backface-hidden rotate-y-180 absolute inset-0 flex flex-col items-center justify-center rounded-[20px] border border-[#8B5CF6]/50 bg-[#111827] p-6 text-center shadow-xl">
            <span className="text-[11px] uppercase tracking-widest text-[#8B5CF6]">Vietnamese Meaning</span>
            <p className="mt-2 text-2xl font-bold text-[#F9FAFB]">{card.meaning_vi}</p>
            <div className="mt-4 max-w-lg rounded-[12px] border border-[#1F2937] bg-[#0B0F19] px-4 py-3">
              <p className="text-xs italic text-[#9CA3AF]">
                {card.context || 'No usage sentence saved for this word yet.'}
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speakUsEnglish(card.context ? `${card.word}. ${card.context}` : card.word);
              }}
              className="mt-4 inline-flex items-center gap-2 rounded-[10px] border border-[#1F2937] bg-[#1F2937] px-4 py-1.5 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
            >
              <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />
              Speak Word &amp; Context
            </button>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => {
            setIndex((i) => Math.max(0, i - 1));
            setFlipped(false);
          }}
          className="inline-flex items-center gap-1 rounded-[10px] border border-[#1F2937] bg-[#111827] px-4 py-2 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6] disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" /> Prev
        </button>

        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#1F2937] px-4 py-2 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
        >
          <RotateCw className="h-3.5 w-3.5" /> Flip Card
        </button>

        <button
          type="button"
          onClick={() => {
            if (index < words.length - 1) {
              setIndex((i) => i + 1);
              setFlipped(false);
            } else {
              setShowReadyPrompt(true);
            }
          }}
          className="inline-flex items-center gap-1 rounded-[10px] bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7C3AED]"
        >
          {index < words.length - 1 ? 'Next' : 'Finish Deck'} <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
