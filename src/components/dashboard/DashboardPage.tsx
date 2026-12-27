// Dashboard (/) matching vocalist_ai_ultra_compact_ui_spec_2.md with honest real-data metrics.
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Headphones,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { useMusic } from '../../context/MusicContext';
import { formatTime } from '../../lib/musicParser';
import { speakUsEnglish } from '../../lib/speech';

const RadialRing: React.FC<{ percent: number; label: string }> = ({ percent, label }) => {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} stroke="#1F2937" strokeWidth="8" fill="none" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          stroke="#8B5CF6"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold text-[#F9FAFB]">{clamped}%</span>
        <span className="text-[10px] text-[#9CA3AF]">{label}</span>
      </div>
    </div>
  );
};

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { snapshot, loading, refresh, showToast } = useStudio();
  const { currentTrack, isPlaying, currentTime, duration, togglePlay, addTrackFromUrl } = useMusic();
  const [quickUrl, setQuickUrl] = useState('');

  const mastered = snapshot?.masteredCount ?? 0;
  const total = snapshot?.totalVocabCount ?? 0;
  const forgotten = snapshot?.forgottenCount ?? 0;
  const vocabPct = total > 0 ? Math.round((mastered / total) * 100) : 0;
  const speakingPct = snapshot?.avgSpeakingScore ?? 0;
  const accuracyPct = snapshot?.reviewAccuracy ?? 0;

  // Honest overall average across available real signals
  const overallSignals: number[] = [];
  if (total > 0) overallSignals.push(vocabPct);
  if (snapshot?.avgSpeakingScore !== null && snapshot?.avgSpeakingScore !== undefined) {
    overallSignals.push(speakingPct);
  }
  if (snapshot?.reviewAccuracy !== null && snapshot?.reviewAccuracy !== undefined) {
    overallSignals.push(accuracyPct);
  }
  const overallPct =
    overallSignals.length > 0
      ? Math.round(overallSignals.reduce((a, b) => a + b, 0) / overallSignals.length)
      : 0;

  const bars = snapshot?.sevenDayActivity ?? [];
  const maxBar = Math.max(1, ...bars.map((b) => b.count));

  const previewWord = snapshot?.vocabForgotten[0] ?? snapshot?.vocabUnlearned[0] ?? snapshot?.vocabMastered[0];

  const handleQuickAddMusic = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const added = addTrackFromUrl(quickUrl);
    if (!added) {
      showToast('Enter a valid YouTube, Spotify, SoundCloud, or audio URL.', 'err');
      return;
    }
    setQuickUrl('');
    showToast(`Queued: ${added.title}`, 'ok');
    navigate('/music');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Honest Supabase setup / error banner */}
      {snapshot?.error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{snapshot.error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1 rounded-[8px] border border-amber-400/40 px-2.5 py-1 text-[11px] font-medium hover:bg-amber-500/20"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {/* ROW 1 TOP: Progress & Stats (2 columns) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: Daily Skill Progress & Completion */}
        <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h1 className="text-sm font-semibold text-[#F9FAFB]">
                Daily Skill Progress &amp; Completion
              </h1>
              <p className="text-[11px] text-[#9CA3AF]">
                Live data from Supabase — zero fabricated scores
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="rounded-[10px] border border-[#1F2937] bg-[#0B0F19] p-1.5 text-[#9CA3AF] hover:border-[#8B5CF6] hover:text-white disabled:opacity-50"
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <RadialRing percent={overallPct} label="Overall" />

            {/* Real progress bars */}
            <div className="flex-1 space-y-3 min-w-0">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#9CA3AF]">Vocab Mastery</span>
                  <span className="font-semibold text-[#10B981]">
                    {total > 0 ? `${vocabPct}% (${mastered}/${total})` : '0% (No words)'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#1F2937] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#10B981] transition-all duration-500"
                    style={{ width: `${vocabPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#9CA3AF]">Speaking Avg</span>
                  <span className="font-semibold text-[#8B5CF6]">
                    {snapshot?.avgSpeakingScore !== null && snapshot?.avgSpeakingScore !== undefined
                      ? `${speakingPct}%`
                      : 'No grades yet'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#1F2937] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#8B5CF6] transition-all duration-500"
                    style={{ width: `${speakingPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#9CA3AF]">Review Accuracy</span>
                  <span className="font-semibold text-[#06B6D4]">
                    {snapshot?.reviewAccuracy !== null && snapshot?.reviewAccuracy !== undefined
                      ? `${accuracyPct}%`
                      : 'No checks yet'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#1F2937] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#06B6D4] transition-all duration-500"
                    style={{ width: `${accuracyPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 7-day real activity MiniBarChart */}
            <div className="sm:w-32 shrink-0">
              <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF] mb-2">7-Day Activity</p>
              <div className="flex items-end justify-between gap-1.5 h-16">
                {bars.map((b) => (
                  <div key={b.dateKey} className="flex flex-1 flex-col items-center gap-1">
                    <div className="w-full rounded-t-[4px] bg-[#1F2937] h-12 flex items-end overflow-hidden">
                      <div
                        className="w-full rounded-t-[4px] bg-gradient-to-t from-[#8B5CF6] to-[#06B6D4] transition-all duration-500"
                        style={{ height: `${b.count > 0 ? Math.max(14, (b.count / maxBar) * 100) : 0}%` }}
                        title={`${b.dateKey}: ${b.count} checks`}
                      />
                    </div>
                    <span className="text-[9px] text-[#9CA3AF]">{b.label.slice(0, 1)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Achievements & Milestones (2x2 real stats) */}
        <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
          <h2 className="text-sm font-semibold text-[#F9FAFB] mb-1">Achievements &amp; Milestones</h2>
          <p className="text-[11px] text-[#9CA3AF] mb-4">Verified directly from your database tables</p>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-3.5">
              <p className="text-[11px] text-[#9CA3AF]">Mastered / Total</p>
              <p className="mt-1 text-2xl font-bold text-[#10B981]">
                {mastered}
                <span className="text-sm font-medium text-[#9CA3AF]"> / {total}</span>
              </p>
            </div>
            <div className="rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-3.5">
              <p className="text-[11px] text-[#9CA3AF]">Completed Dialogues</p>
              <p className="mt-1 text-2xl font-bold text-[#8B5CF6]">
                {snapshot?.completedDialoguesCount ?? 0}
              </p>
            </div>
            <div className="rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-3.5">
              <p className="text-[11px] text-[#9CA3AF]">Review Accuracy</p>
              <p className="mt-1 text-2xl font-bold text-[#06B6D4]">
                {snapshot?.reviewAccuracy !== null && snapshot?.reviewAccuracy !== undefined
                  ? `${snapshot.reviewAccuracy}%`
                  : '—'}
              </p>
            </div>
            <div className="rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-3.5">
              <p className="text-[11px] text-[#9CA3AF]">Active Streak</p>
              <p className="mt-1 text-2xl font-bold text-[#F9FAFB]">
                {snapshot?.streakDays ?? 0}
                <span className="text-xs font-medium text-[#9CA3AF] ml-1">days</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ROW 2 BOT: 3 Interactive Feature Cards */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 1: Vocab Training */}
        <div
          onClick={() => navigate('/vocab')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && navigate('/vocab')}
          className="studio-card-hover flex cursor-pointer flex-col justify-between gap-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-base font-semibold text-[#F9FAFB]">
                <BookOpen className="h-4 w-4 text-[#10B981]" />
                Vocab Training
                <ArrowUpRight className="h-4 w-4 text-[#9CA3AF]" />
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  forgotten > 0
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                }`}
              >
                Due: {forgotten}
              </span>
            </div>
            <p className="mt-2 text-xs text-[#9CA3AF]">
              Mandatory review gate, 3D flashcards, 6 typing/cloze games &amp; PDF/CSV/JSON import.
            </p>
          </div>

          <div className="rounded-[14px] bg-[#1F2937]/70 p-4 border border-[#1F2937]">
            {previewWord ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-lg font-bold tracking-wide text-[#F9FAFB]">
                    {previewWord.word.toUpperCase()}
                  </p>
                  <p className="text-xs text-[#06B6D4]">{previewWord.ipa || previewWord.meaning_vi}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    speakUsEnglish(previewWord.word);
                  }}
                  className="rounded-[10px] bg-[#0B0F19] p-2 text-[#F9FAFB] hover:text-[#8B5CF6]"
                  aria-label="Speak preview word"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <p className="text-xs text-[#9CA3AF]">
                No words imported yet. Open Vocab Arena to upload PDF, JSON, CSV, or TXT.
              </p>
            )}
          </div>

          <Link
            to="/vocab"
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-[10px] bg-[#8B5CF6] px-4 py-2.5 text-center text-xs font-semibold text-white hover:bg-[#7C3AED] transition-colors"
          >
            Enter Vocabulary Arena →
          </Link>
        </div>

        {/* Card 2: Speaking & Q&A */}
        <div
          onClick={() => navigate('/speaking')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && navigate('/speaking')}
          className="studio-card-hover flex cursor-pointer flex-col justify-between gap-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-base font-semibold text-[#F9FAFB]">
                <Mic className="h-4 w-4 text-[#8B5CF6]" />
                Speaking &amp; Q&amp;A
                <ArrowUpRight className="h-4 w-4 text-[#9CA3AF]" />
              </span>
              <span className="rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
                AI Live
              </span>
            </div>
            <p className="mt-2 text-xs text-[#9CA3AF]">
              Shadowing &amp; 2-round roleplay, Topic Q&amp;A, MediaRecorder audio upload &amp; honest Gemini critique.
            </p>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 rounded-[14px] border border-[#1F2937] bg-[#1F2937]/70 p-4">
            <p className="text-xs font-medium text-[#F9FAFB] text-center">
              Record audio for strict pronunciation &amp; intonation grading
            </p>
            <div className="flex items-center gap-1 h-7">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                <span
                  key={idx}
                  className="wave-bar w-1 rounded-full bg-gradient-to-t from-[#8B5CF6] to-[#06B6D4]"
                  style={{
                    height: `${12 + (idx % 3) * 7}px`,
                    animationDelay: `${idx * 0.12}s`,
                  }}
                />
              ))}
            </div>
          </div>

          <Link
            to="/speaking"
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-[10px] bg-[#8B5CF6] px-4 py-2.5 text-center text-xs font-semibold text-white hover:bg-[#7C3AED] transition-colors"
          >
            Enter Speaking Practice →
          </Link>
        </div>

        {/* Card 3: Study Music Player */}
        <div
          onClick={() => navigate('/music')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && navigate('/music')}
          className="studio-card-hover flex cursor-pointer flex-col justify-between gap-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-base font-semibold text-[#F9FAFB]">
                <Headphones className="h-4 w-4 text-[#06B6D4]" />
                Study Music Player
                <ArrowUpRight className="h-4 w-4 text-[#9CA3AF]" />
              </span>
              <span className="rounded-full border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#67E8F9]">
                Paste Link
              </span>
            </div>
            <p className="mt-2 text-xs text-[#9CA3AF]">
              Persistent YouTube playlist player with automatic compilation fallback across all pages.
            </p>
          </div>

          <form onSubmit={handleQuickAddMusic} onClick={(e) => e.stopPropagation()} className="space-y-2.5">
            <input
              type="text"
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="Paste YouTube/Spotify/SoundCloud link..."
              className="w-full rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3 py-2 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
            />
            <button
              type="submit"
              className="w-full rounded-[10px] bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7C3AED] transition-colors"
            >
              Add &amp; Play 🎧
            </button>
          </form>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between gap-2 rounded-[14px] border border-[#1F2937] bg-[#1F2937]/70 p-2.5"
          >
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#F9FAFB]">{currentTrack.title}</p>
              <p className="text-[10px] text-[#9CA3AF] tabular-nums">
                {formatTime(currentTime)} / {formatTime(duration)}
              </p>
            </div>
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#0B0F19] text-[#F9FAFB] hover:text-[#8B5CF6]"
              aria-label={isPlaying ? 'Pause music' : 'Play music'}
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
