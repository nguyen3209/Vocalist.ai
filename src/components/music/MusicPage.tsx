// Dedicated Study Music Page (/music).
// YouTube IFrame stays mounted globally inside AppShell so playback never stops across routes.
import React, { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Headphones,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useMusic } from '../../context/MusicContext';
import { useStudio } from '../../context/StudioContext';
import { formatTime } from '../../lib/musicParser';

export const MusicPage: React.FC = () => {
  const { showToast } = useStudio();
  const {
    tracks,
    currentIndex,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    playbackRate,
    fallbackNotice,
    playbackError,
    ytStatus,
    addTrackFromUrl,
    selectTrack,
    removeTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    setPlaybackRate,
    triggerFallbackCompilation,
    retryYouTubePlayer,
    clearFallbackNotice,
    clearPlaybackError,
  } = useMusic();

  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const added = addTrackFromUrl(urlInput, titleInput);
    if (!added) {
      showToast('Could not play URL — see the inline error banner for supported formats.', 'err');
      return;
    }
    setUrlInput('');
    setTitleInput('');
    const note =
      added.kind === 'spotify' || added.kind === 'soundcloud'
        ? `Added "${added.title}". Use the embedded player controls to start playback.`
        : `Added "${added.title}" to persistent player.`;
    showToast(note, 'ok');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold text-[#F9FAFB]">
              <Headphones className="h-5 w-5 text-[#06B6D4]" />
              Study Music Player
            </h1>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Persistent across all routes — keep Lo-Fi audio running while flipping flashcards or practicing speaking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(ytStatus === 'loading' || ytStatus === 'error') &&
              (currentTrack.kind === 'youtube_playlist' || currentTrack.kind === 'youtube_video') && (
                <button
                  type="button"
                  onClick={retryYouTubePlayer}
                  className="rounded-[10px] border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                >
                  {ytStatus === 'loading' ? 'Retry YouTube Load' : 'Retry YouTube'}
                </button>
              )}
            <button
              type="button"
              onClick={() => triggerFallbackCompilation('Switched manually to single Lo-Fi compilation video.')}
              className="rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-3.5 py-2 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/20"
            >
              Use Fallback Compilation
            </button>
          </div>
        </div>

        {/* Fallback embed warning */}
        {fallbackNotice && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{fallbackNotice}</span>
            </div>
            <button
              type="button"
              onClick={clearFallbackNotice}
              className="rounded-[8px] border border-amber-400/30 px-2.5 py-1 text-[11px] hover:bg-amber-500/20"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Playback / URL inline error */}
        {playbackError && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{playbackError}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {(currentTrack.kind === 'youtube_playlist' || currentTrack.kind === 'youtube_video') && (
                <button
                  type="button"
                  onClick={retryYouTubePlayer}
                  className="rounded-[8px] border border-rose-300/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-rose-500/25"
                >
                  Retry YouTube
                </button>
              )}
              <button
                type="button"
                onClick={clearPlaybackError}
                className="rounded-[8px] border border-rose-400/30 px-2.5 py-1 text-[11px] hover:bg-rose-500/20"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Paste URL form */}
        <form onSubmit={handleAdd} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste YouTube playlist URL, single video URL, Spotify, SoundCloud, or MP3..."
            className="sm:col-span-7 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3.5 py-2.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
          />
          <input
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="Optional label..."
            className="sm:col-span-3 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3.5 py-2.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
          />
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
          >
            <Plus className="h-4 w-4" /> Add &amp; Play
          </button>
        </form>
      </div>

      {/* Main controls + Playlist queue */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#06B6D4]">Now Playing</p>
              <h2 className="mt-1 text-lg font-bold text-[#F9FAFB]">{currentTrack.title}</h2>
              <p className="text-xs text-[#9CA3AF]">Source: {currentTrack.kind.replace('_', ' ')}</p>
            </div>
            <a
              href={currentTrack.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3 py-1.5 text-xs text-[#9CA3AF] hover:border-[#8B5CF6] hover:text-white"
            >
              Open <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          {/* Non-YouTube embed previews */}
          {(currentTrack.kind === 'spotify' || currentTrack.kind === 'soundcloud') && currentTrack.embedUrl && (
            <iframe
              title={currentTrack.title}
              src={currentTrack.embedUrl}
              className="w-full h-40 rounded-[14px] border border-[#1F2937]"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            />
          )}

          {/* Full deck controls */}
          <div className="space-y-3 rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-4">
            <div className="flex items-center gap-3">
              <span className="text-xs tabular-nums text-[#9CA3AF] w-11 text-right">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration > 0 ? Math.floor(duration) : 100}
                value={Math.min(currentTime, duration > 0 ? duration : 100)}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[#1F2937] accent-[#8B5CF6]"
              />
              <span className="text-xs tabular-nums text-[#9CA3AF] w-11">
                {formatTime(duration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={prevTrack}
                  className="rounded-[10px] border border-[#1F2937] p-2 text-[#F9FAFB] hover:border-[#8B5CF6]"
                  aria-label="Previous"
                >
                  <SkipBack className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#8B5CF6] text-white hover:bg-[#7C3AED]"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  className="rounded-[10px] border border-[#1F2937] p-2 text-[#F9FAFB] hover:border-[#8B5CF6]"
                  aria-label="Next"
                >
                  <SkipForward className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                  Rate
                  <select
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(Number(e.target.value))}
                    className="rounded-[8px] border border-[#1F2937] bg-[#111827] px-2 py-1 text-xs text-[#F9FAFB]"
                  >
                    {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                      <option key={r} value={r}>
                        {r}x
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 text-xs text-[#9CA3AF]">
                  <Volume2 className="h-4 w-4" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="h-1.5 w-24 cursor-pointer appearance-none rounded-full bg-[#1F2937] accent-[#06B6D4]"
                  />
                </label>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#9CA3AF]">
            The live YouTube IFrame monitor docks in the bottom-right corner on this page and stays
            mounted silently when you navigate to Dashboard, Vocab Arena, or Speaking Studio.
          </p>
        </div>

        {/* Saved Playlist Queue */}
        <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-[#F9FAFB] mb-3">Queue ({tracks.length})</h3>
          <div className="space-y-2 max-h-[340px] overflow-y-auto">
            {tracks.map((track, idx) => (
              <div
                key={track.id}
                className={`flex items-center justify-between gap-2 rounded-[12px] border p-2.5 text-xs ${
                  idx === currentIndex
                    ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[#F9FAFB]'
                    : 'border-[#1F2937] bg-[#0B0F19] text-[#9CA3AF] hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectTrack(idx)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate font-semibold">{track.title}</p>
                  <p className="text-[10px] opacity-75">
                    {track.isFallbackCompilation ? 'fallback compilation' : track.kind.replace('_', ' ')}
                  </p>
                </button>
                {tracks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeTrack(idx)}
                    className="rounded-[8px] p-1.5 text-[#9CA3AF] hover:bg-[#1F2937] hover:text-rose-300"
                    aria-label={`Remove ${track.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
