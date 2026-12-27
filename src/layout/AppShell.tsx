// Persistent AppShell: top nav bar, back-to-dashboard control, route outlet,
// persistent YouTube IFrame container, and bottom mini music player bar.
import React from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Flame,
  Headphones,
  KeyRound,
  LayoutDashboard,
  Mic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { useMusic } from '../context/MusicContext';
import { formatTime } from '../lib/musicParser';
import { AccessTokenModal } from '../components/shared/AccessTokenModal';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/vocab', label: 'Vocab Arena', icon: BookOpen, end: false },
  { to: '/speaking', label: 'Speaking', icon: Mic, end: false },
  { to: '/music', label: 'Music', icon: Headphones, end: false },
];

export const AppShell: React.FC = () => {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const isMusicPage = location.pathname === '/music';
  const { snapshot, hasToken, openTokenModal, toast } = useStudio();
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    playbackRate,
    ytHostRef,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    setPlaybackRate,
  } = useMusic();

  const mastered = snapshot?.masteredCount ?? 0;
  const total = snapshot?.totalVocabCount ?? 0;
  const streak = snapshot?.streakDays ?? 0;
  const isYtTrack = currentTrack.kind === 'youtube_playlist' || currentTrack.kind === 'youtube_video';

  return (
    <div className="min-h-[100dvh] bg-[#0B0F19] text-[#F9FAFB] flex flex-col">
      {/* Persistent top nav (h: 56px per UI spec) */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#1F2937] bg-[#0B0F19]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4">
          {/* Left: Back control (subroutes) + Logo + Nav Tabs */}
          <div className="flex items-center gap-3 min-w-0">
            {!isHome && (
              <Link
                to="/"
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#1F2937] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#9CA3AF] hover:border-[#8B5CF6] hover:text-white transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
              </Link>
            )}

            <Link to="/" className="flex items-center gap-2 shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#8B5CF6] to-[#06B6D4] text-sm font-extrabold text-white">
                V
              </div>
              <span className="font-bold tracking-tight text-sm sm:text-base">
                Vocalist<span className="text-[#8B5CF6]">.ai</span>
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1 ml-2">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[#1F2937] text-white'
                        : 'text-[#9CA3AF] hover:bg-[#111827] hover:text-white'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Right: Real streak, mastered ratio, US EN badge, API access key */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center gap-1 rounded-[10px] border border-[#1F2937] bg-[#111827] px-2.5 py-1 text-xs font-semibold text-[#F9FAFB]"
              title="Consecutive active days from real Supabase logs"
            >
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              <span>{streak}d</span>
            </div>

            <div
              className="hidden sm:inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#111827] px-2.5 py-1 text-xs text-[#9CA3AF]"
              title="Mastered / Total vocabulary"
            >
              <span className="text-[#10B981] font-semibold">{mastered}</span>
              <span>/</span>
              <span>{total}</span>
            </div>

            <span className="hidden lg:inline-flex rounded-[10px] border border-[#1F2937] bg-[#111827] px-2.5 py-1 text-[11px] font-medium text-[#06B6D4]">
              US EN
            </span>

            <button
              type="button"
              onClick={() => openTokenModal()}
              className={`inline-flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                hasToken
                  ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
                  : 'border-[#8B5CF6]/50 bg-[#8B5CF6]/15 text-[#C4B5FD] hover:bg-[#8B5CF6]/25'
              }`}
              title="Configure VOCALIST_API_SECRET for writes & AI grading"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{hasToken ? 'Unlocked' : 'Access Key'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content area */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 pb-28">
        {/* Compact mobile nav pills (< md) */}
        <nav className="mb-3 flex md:hidden items-center gap-1.5 overflow-x-auto pb-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `inline-flex shrink-0 items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-[#8B5CF6] bg-[#1F2937] text-white'
                    : 'border-[#1F2937] bg-[#111827] text-[#9CA3AF]'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </NavLink>
          ))}
        </nav>
        <Outlet />
      </main>

      {/* Persistent YouTube IFrame host: never unmounts across routes so music never stops.
          When on /music it displays prominently as a compact corner studio monitor;
          on other routes it docks invisibly in size 1x1 off-flow while audio plays cleanly. */}
      <div
        className={`fixed z-20 overflow-hidden rounded-[14px] border border-[#1F2937] bg-[#111827] shadow-2xl transition-all duration-200 ${
          isMusicPage && isYtTrack
            ? 'bottom-[86px] right-4 w-[320px] sm:w-[360px] h-[200px] opacity-100 pointer-events-auto'
            : 'bottom-[86px] right-4 w-[1px] h-[1px] opacity-0 pointer-events-none'
        }`}
        aria-hidden={!isMusicPage}
      >
        <div ref={ytHostRef} className="h-full w-full" />
      </div>

      {/* Persistent bottom music player bar */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#1F2937] bg-[#111827]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Track info */}
          <Link to="/music" className="flex items-center gap-2.5 min-w-0 max-w-[260px] group">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#1F2937] text-[#8B5CF6] group-hover:bg-[#8B5CF6]/20 transition-colors">
              <Headphones className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#F9FAFB] group-hover:text-[#8B5CF6] transition-colors">
                {currentTrack.title}
              </p>
              <p className="truncate text-[11px] text-[#9CA3AF]">
                {currentTrack.isFallbackCompilation ? 'Fallback Compilation' : currentTrack.kind.replace('_', ' ')}
              </p>
            </div>
          </Link>

          {/* Transport + seek bar */}
          <div className="flex flex-1 min-w-[220px] max-w-xl items-center gap-2.5">
            <button
              type="button"
              onClick={prevTrack}
              className="rounded-[8px] p-1.5 text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white"
              aria-label="Previous track"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#8B5CF6] text-white hover:bg-[#7C3AED]"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              className="rounded-[8px] p-1.5 text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white"
              aria-label="Next track"
            >
              <SkipForward className="h-4 w-4" />
            </button>

            <span className="hidden sm:inline text-[11px] tabular-nums text-[#9CA3AF] w-10 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? Math.floor(duration) : 100}
              value={Math.min(currentTime, duration > 0 ? duration : 100)}
              onChange={(e) => seekTo(Number(e.target.value))}
              className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-[#1F2937] accent-[#8B5CF6]"
              aria-label="Seek audio"
            />
            <span className="hidden sm:inline text-[11px] tabular-nums text-[#9CA3AF] w-10">
              {formatTime(duration)}
            </span>
          </div>

          {/* Volume & speed */}
          <div className="hidden md:flex items-center gap-2.5">
            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              className="rounded-[8px] border border-[#1F2937] bg-[#0B0F19] px-1.5 py-1 text-[11px] text-[#F9FAFB] focus:border-[#8B5CF6] focus:outline-none"
              aria-label="Playback speed"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r}>
                  {r}x
                </option>
              ))}
            </select>
            <Volume2 className="h-4 w-4 text-[#9CA3AF]" />
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-[#1F2937] accent-[#06B6D4]"
              aria-label="Volume"
            />
          </div>
        </div>
      </footer>

      {toast && (
        <div
          className={`fixed right-4 top-16 z-[70] max-w-sm rounded-[14px] border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
            toast.tone === 'ok'
              ? 'border-[#10B981]/40 bg-[#10B981]/15 text-[#6EE7B7]'
              : toast.tone === 'err'
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                : 'border-[#8B5CF6]/40 bg-[#111827]/95 text-[#F9FAFB]'
          }`}
        >
          {toast.message}
        </div>
      )}

      <AccessTokenModal />
    </div>
  );
};
