// Persistent global music context powered by the YouTube IFrame API (+ HTML5 audio / embeds).
// Mounted inside AppShell so playback continues uninterrupted across route changes.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { MusicTrack } from '../types';
import {
  createFallbackCompilationTrack,
  getDefaultTracks,
  parseMusicUrl,
} from '../lib/musicParser';

const PLAYLIST_STORAGE_KEY = 'vocalist_music_playlist_v1';
const YT_SCRIPT_ID = 'yt-iframe-api';
const YT_API_URL = 'https://www.youtube.com/iframe_api';
const YT_SCRIPT_TIMEOUT_MS = 10_000;
const YT_READY_TIMEOUT_MS = 12_000;
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,}$/;

export type YouTubePlayerStatus = 'idle' | 'loading' | 'ready' | 'error';

export function isValidYouTubeVideoId(value?: string | null): value is string {
  return Boolean(value && YT_VIDEO_ID_RE.test(value.trim()));
}

export function isValidYouTubePlaylistId(value?: string | null): value is string {
  return Boolean(value && YT_PLAYLIST_ID_RE.test(value.trim()));
}

/**
 * Parse a YouTube video/playlist ID from raw 11-char IDs or standard URLs:
 * watch?v=, youtu.be/, /shorts/, /embed/, /live/, /v/, and ?list=.
 * Strips whitespace, extra query params, hashes, and trailing slashes.
 */
export function extractYouTubeIds(rawInput: string): {
  isYouTubeUrl: boolean;
  videoId?: string;
  playlistId?: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) return { isYouTubeUrl: false };

  if (YT_VIDEO_ID_RE.test(trimmed)) {
    return { isYouTubeUrl: true, videoId: trimmed };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return { isYouTubeUrl: false };
  }

  const host = parsedUrl.hostname.replace(/^www\./i, '').toLowerCase();
  const isYtHost =
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com');

  if (!isYtHost) return { isYouTubeUrl: false };

  const listParam = parsedUrl.searchParams.get('list')?.trim();
  const playlistId = isValidYouTubePlaylistId(listParam) ? listParam : undefined;

  const segments = parsedUrl.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  let rawVideoId: string | undefined;
  if (host === 'youtu.be') {
    rawVideoId = segments[0];
  } else if (parsedUrl.searchParams.has('v')) {
    rawVideoId = parsedUrl.searchParams.get('v')?.trim();
  } else if (
    segments.length >= 2 &&
    ['shorts', 'embed', 'live', 'v'].includes(segments[0].toLowerCase())
  ) {
    rawVideoId = segments[1];
  }

  const cleanedVideoId = rawVideoId ? rawVideoId.split(/[?&#/]/)[0].trim() : undefined;
  const videoId = isValidYouTubeVideoId(cleanedVideoId) ? cleanedVideoId : undefined;

  return { isYouTubeUrl: true, videoId, playlistId };
}

/**
 * Validate/repair a track's YouTube videoId/playlistId before passing it to YT.Player.
 * Returns null if a YouTube track has no valid 11-char videoId or valid playlistId.
 */
function resolveYouTubeTrack(track: MusicTrack): MusicTrack | null {
  if (track.kind !== 'youtube_video' && track.kind !== 'youtube_playlist') {
    return track;
  }

  const directVid = isValidYouTubeVideoId(track.videoId) ? track.videoId.trim() : undefined;
  const directList = isValidYouTubePlaylistId(track.playlistId) ? track.playlistId.trim() : undefined;

  if (track.kind === 'youtube_video' && directVid) {
    return { ...track, videoId: directVid, playlistId: directList };
  }
  if (track.kind === 'youtube_playlist' && directList) {
    return { ...track, playlistId: directList, videoId: directVid };
  }

  // Attempt repair from track.url or track.embedUrl
  const fromUrl = extractYouTubeIds(track.url || '');
  const fromEmbed = extractYouTubeIds(track.embedUrl || '');
  const repairedVid = directVid || fromUrl.videoId || fromEmbed.videoId;
  const repairedList = directList || fromUrl.playlistId || fromEmbed.playlistId;

  if (track.kind === 'youtube_playlist' && repairedList) {
    return { ...track, playlistId: repairedList, videoId: repairedVid };
  }
  if (repairedVid) {
    return {
      ...track,
      kind: 'youtube_video',
      videoId: repairedVid,
      playlistId: repairedList,
      embedUrl: `https://www.youtube.com/embed/${repairedVid}`,
    };
  }
  if (repairedList) {
    return {
      ...track,
      kind: 'youtube_playlist',
      playlistId: repairedList,
      embedUrl: `https://www.youtube.com/embed/videoseries?list=${repairedList}`,
    };
  }

  return null;
}

// Module-level deduplicated YouTube IFrame API loader.
// Ensures only one <script> request is active at a time and cleans up on timeout/error for clean retries.
let ytApiPromise: Promise<void> | null = null;
const ytReadyCallbacks = new Set<() => void>();

function installGlobalYtCallback(): void {
  const prev = window.onYouTubeIframeAPIReady;
  if ((prev as { __vocalistHook?: boolean } | undefined)?.__vocalistHook) return;
  const hook = Object.assign(
    () => {
      if (typeof prev === 'function') {
        try {
          prev();
        } catch {
          // Ignore third-party callback errors
        }
      }
      for (const cb of Array.from(ytReadyCallbacks)) {
        cb();
      }
      ytReadyCallbacks.clear();
    },
    { __vocalistHook: true },
  );
  window.onYouTubeIframeAPIReady = hook;
}

function loadYouTubeIframeApi(timeoutMs = YT_SCRIPT_TIMEOUT_MS): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube player requires a browser environment.'));
  }
  if (window.YT?.Player) {
    return Promise.resolve();
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  installGlobalYtCallback();

  ytApiPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let pollTimer = 0;
    let timeoutTimer = 0;

    const cleanupTimers = () => {
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      resolve();
    };

    const fail = (message: string, removeTag = false) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      ytReadyCallbacks.delete(succeed);
      ytApiPromise = null;
      if (removeTag) {
        document.getElementById(YT_SCRIPT_ID)?.remove();
      }
      reject(new Error(message));
    };

    ytReadyCallbacks.add(succeed);

    // Poll briefly in case the script already executed before our hook was attached.
    pollTimer = window.setInterval(() => {
      if (window.YT?.Player) {
        succeed();
      }
    }, 200);

    timeoutTimer = window.setTimeout(() => {
      fail(
        'Timed out loading the YouTube IFrame API (youtube.com/iframe_api). Check your network, firewall, or ad-blocker and click Retry.',
        true,
      );
    }, timeoutMs);

    let tag = document.getElementById(YT_SCRIPT_ID) as HTMLScriptElement | null;
    if (!tag) {
      tag = document.createElement('script');
      tag.id = YT_SCRIPT_ID;
      tag.src = YT_API_URL;
      tag.async = true;
      document.body.appendChild(tag);
    }

    tag.addEventListener(
      'error',
      () => {
        fail(
          'Failed to load the YouTube IFrame API (blocked by browser extension, ad-blocker, or network). Disable blockers for this site or use a direct .mp3/.wav audio link.',
          true,
        );
      },
      { once: true },
    );
  });

  return ytApiPromise;
}

function getValidOrigin(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const origin = window.location.origin;
  if (!origin || origin === 'null') return undefined;
  if (/^https?:\/\//i.test(origin)) return origin;
  return undefined;
}

function describeYouTubeErrorCode(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video or playlist ID (error 2).';
    case 5:
      return 'YouTube HTML5 player error (error 5). Try retrying or opening the video directly.';
    case 100:
      return 'Video was removed, deleted, or marked private (error 100).';
    case 101:
    case 150:
      return `Video owner disabled embedded playback (error ${code}).`;
    case 153:
      return 'YouTube rejected the embed referrer/origin (error 153). Try reloading on localhost:3000 or 127.0.0.1:3000.';
    default:
      return `YouTube embed error (${code}).`;
  }
}

// Minimal YouTube IFrame API ambient types
interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  nextVideo: () => void;
  previousVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  loadVideoById: (videoId: string) => void;
  loadPlaylist: (opts: { list: string; listType?: 'playlist'; index?: number }) => void;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: string | HTMLElement,
        config: {
          height?: string | number;
          width?: string | number;
          host?: string;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        },
      ) => YTPlayer;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface MusicContextValue {
  tracks: MusicTrack[];
  currentIndex: number;
  currentTrack: MusicTrack;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playbackRate: number;
  fallbackNotice: string | null;
  playbackError: string | null;
  ytStatus: YouTubePlayerStatus;
  ytHostRef: React.RefObject<HTMLDivElement>;
  addTrackFromUrl: (url: string, title?: string) => MusicTrack | null;
  selectTrack: (index: number) => void;
  removeTrack: (index: number) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  setPlaybackRate: (rate: number) => void;
  triggerFallbackCompilation: (reason?: string) => void;
  retryYouTubePlayer: () => void;
  clearFallbackNotice: () => void;
  clearPlaybackError: () => void;
}

const DIRECT_AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)(\?|#|$)/i;

function describeAudioMediaError(err: MediaError | null, url: string): string {
  const isDrive = /drive\.google\.com/i.test(url);
  if (isDrive) {
    return 'Google Drive share links cannot be played directly in HTML5 <audio> (CORS/HTML page). Use a direct .mp3/.wav/.ogg audio URL, YouTube, Spotify, or SoundCloud link instead.';
  }
  switch (err?.code) {
    case 1:
      return 'Audio playback was aborted before finishing loading.';
    case 2:
      return 'Network error while loading the audio URL. Check your connection or whether the host is reachable.';
    case 3:
      return 'Audio file could not be decoded. The file may be corrupted or use an unsupported codec.';
    case 4:
    default:
      return 'Cannot play this URL directly in HTML5 <audio>. Make sure it is a direct audio file (.mp3, .wav, .ogg, .m4a) with CORS allowed — not a web page.';
  }
}

function describePlayRejection(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    if (name === 'NotAllowedError') {
      return 'Browser blocked autoplay. Click the Play button once to start audio.';
    }
    if (name === 'NotSupportedError') {
      return 'Unsupported audio source or CORS blocked. Use a direct .mp3/.wav/.ogg/.m4a link that allows browser playback.';
    }
  }
  return err instanceof Error ? err.message : 'Audio playback failed.';
}

const MusicContext = createContext<MusicContextValue | null>(null);

function sanitizeTrackList(list: MusicTrack[]): { tracks: MusicTrack[]; droppedInvalidCount: number } {
  const clean: MusicTrack[] = [];
  let droppedInvalidCount = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      droppedInvalidCount += 1;
      continue;
    }
    if (item.kind === 'youtube_video' || item.kind === 'youtube_playlist') {
      const resolved = resolveYouTubeTrack(item);
      if (!resolved) {
        droppedInvalidCount += 1;
        continue;
      }
      clean.push(resolved);
    } else {
      clean.push(item);
    }
  }
  return { tracks: clean, droppedInvalidCount };
}

function loadSavedTracks(): MusicTrack[] {
  const fallbackDefaults = sanitizeTrackList(getDefaultTracks()).tracks;
  try {
    const raw = localStorage.getItem(PLAYLIST_STORAGE_KEY);
    if (!raw) return fallbackDefaults.length > 0 ? fallbackDefaults : getDefaultTracks();
    const parsed = JSON.parse(raw) as MusicTrack[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return fallbackDefaults.length > 0 ? fallbackDefaults : getDefaultTracks();
    }
    const { tracks: cleaned } = sanitizeTrackList(parsed);
    if (cleaned.length > 0) return cleaned;
    return fallbackDefaults.length > 0 ? fallbackDefaults : getDefaultTracks();
  } catch {
    return fallbackDefaults.length > 0 ? fallbackDefaults : getDefaultTracks();
  }
}

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tracks, setTracks] = useState<MusicTrack[]>(loadSavedTracks);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(65);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [ytStatus, setYtStatus] = useState<YouTubePlayerStatus>('loading');
  const [ytInitAttempt, setYtInitAttempt] = useState(0);

  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const ytReadyRef = useRef(false);
  const ytReadyTimeoutRef = useRef<number | null>(null);
  const pendingYtTrackRef = useRef<{ track: MusicTrack; autoplay: boolean } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const safeIndex = Math.min(Math.max(0, currentIndex), Math.max(0, tracks.length - 1));
  const currentTrack = tracks[safeIndex] ?? getDefaultTracks()[0];

  const tracksRef = useRef(tracks);
  const currentTrackRef = useRef(currentTrack);
  const volumeRef = useRef(volume);
  const playbackRateRef = useRef(playbackRate);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);
  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);
  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYLIST_STORAGE_KEY, JSON.stringify(tracks));
    } catch {
      // Ignore storage errors
    }
  }, [tracks]);

  const pauseYt = useCallback(() => {
    try {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.pauseVideo();
      }
    } catch {
      // Ignore player transition errors
    }
  }, []);

  const triggerFallbackCompilation = useCallback((reason?: string) => {
    const existing = tracksRef.current;
    const existingIdx = existing.findIndex(
      (t) => t.isFallbackCompilation && resolveYouTubeTrack(t) !== null,
    );
    if (existingIdx >= 0) {
      setFallbackNotice(
        reason ||
          'YouTube blocked this playlist or video embed. Switched to the fallback Lo-Fi compilation stream.',
      );
      setCurrentIndex(existingIdx);
      return;
    }

    const rawFallback = createFallbackCompilationTrack('Auto Fallback');
    const validFallback = resolveYouTubeTrack(rawFallback);
    if (!validFallback) {
      setYtStatus('error');
      setPlaybackError(
        `${reason ? `${reason} ` : ''}Fallback YouTube track has an invalid video ID. Paste a valid YouTube link (watch?v=, youtu.be/, /shorts/, /embed/, or /live/) or a direct .mp3/.wav URL.`,
      );
      return;
    }

    setFallbackNotice(
      reason ||
        'YouTube blocked this playlist or video embed. Switched to the fallback Lo-Fi compilation stream.',
    );
    const next = [...existing, validFallback];
    setTracks(next);
    setCurrentIndex(next.length - 1);
  }, []);

  const loadTrackIntoYt = useCallback((track: MusicTrack, autoplay = false) => {
    const resolved = resolveYouTubeTrack(track);
    if (!resolved) {
      setIsPlaying(false);
      setPlaybackError(
        `Invalid YouTube video ID for "${track.title}". Paste a valid YouTube URL (watch?v=, youtu.be/, /shorts/, /embed/, or /live/).`,
      );
      return;
    }

    const player = ytPlayerRef.current;
    if (!player || !ytReadyRef.current) {
      pendingYtTrackRef.current = { track: resolved, autoplay };
      return;
    }

    pendingYtTrackRef.current = null;
    try {
      if (resolved.kind === 'youtube_playlist' && isValidYouTubePlaylistId(resolved.playlistId)) {
        player.loadPlaylist({ list: resolved.playlistId, listType: 'playlist', index: 0 });
        if (!autoplay) player.pauseVideo();
      } else if (resolved.kind === 'youtube_video' && isValidYouTubeVideoId(resolved.videoId)) {
        player.loadVideoById(resolved.videoId);
        if (!autoplay) player.pauseVideo();
      } else {
        setIsPlaying(false);
        setPlaybackError(`Track "${track.title}" does not contain a valid YouTube ID.`);
      }
    } catch (err) {
      setIsPlaying(false);
      setPlaybackError(
        err instanceof Error ? `YouTube load failed: ${err.message}` : 'Failed to load YouTube video.',
      );
    }
  }, []);

  const playAudioTrack = useCallback(
    (track: MusicTrack) => {
      pauseYt();
      setPlaybackError(null);
      const audio = audioRef.current;
      if (!audio) {
        setPlaybackError('Audio element is not mounted yet. Please try again.');
        setIsPlaying(false);
        return;
      }
      const nextSrc = (track.embedUrl || track.url || '').trim();
      if (!nextSrc) {
        setPlaybackError('This audio track has no playable URL.');
        setIsPlaying(false);
        return;
      }
      if (audio.getAttribute('src') !== nextSrc) {
        audio.src = nextSrc;
        audio.load();
      }
      audio.volume = volumeRef.current / 100;
      audio.playbackRate = playbackRateRef.current;
      void audio.play().catch((err) => {
        setIsPlaying(false);
        setPlaybackError(describePlayRejection(err));
      });
    },
    [pauseYt],
  );

  // Keep <audio src> synced when the active track is a direct audio URL (e.g., on page reload).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (currentTrack.kind === 'audio') {
      const nextSrc = (currentTrack.embedUrl || currentTrack.url || '').trim();
      if (nextSrc && audio.getAttribute('src') !== nextSrc) {
        audio.src = nextSrc;
        audio.load();
      }
      audio.volume = volumeRef.current / 100;
      audio.playbackRate = playbackRateRef.current;
    }
  }, [currentTrack]);

  // Load YouTube IFrame API once (deduplicated) and mount persistent player instance.
  // Cleans up safely on React 18 StrictMode unmount and supports manual retry via ytInitAttempt.
  useEffect(() => {
    let disposed = false;

    const clearReadyTimer = () => {
      if (ytReadyTimeoutRef.current !== null) {
        window.clearTimeout(ytReadyTimeoutRef.current);
        ytReadyTimeoutRef.current = null;
      }
    };

    const destroyPlayer = () => {
      clearReadyTimer();
      ytReadyRef.current = false;
      const existing = ytPlayerRef.current;
      ytPlayerRef.current = null;
      if (existing) {
        try {
          existing.destroy();
        } catch {
          // Ignore teardown errors if iframe was already detached
        }
      }
    };

    const initPlayer = () => {
      if (disposed || !ytHostRef.current || !window.YT?.Player) return;
      destroyPlayer();

      // Always mount into a fresh child node because YT.Player replaces its target element.
      const hostEl = ytHostRef.current;
      hostEl.innerHTML = '';
      const mountNode = document.createElement('div');
      mountNode.style.width = '100%';
      mountNode.style.height = '100%';
      hostEl.appendChild(mountNode);

      const pending = pendingYtTrackRef.current;
      const rawInitial = pending?.track ?? currentTrackRef.current;
      const initial =
        rawInitial.kind === 'youtube_video' || rawInitial.kind === 'youtube_playlist'
          ? resolveYouTubeTrack(rawInitial)
          : rawInitial;

      if (
        (rawInitial.kind === 'youtube_video' || rawInitial.kind === 'youtube_playlist') &&
        !initial
      ) {
        pendingYtTrackRef.current = null;
        setPlaybackError(
          `Saved track "${rawInitial.title}" has an invalid YouTube video ID. Paste a valid YouTube link (watch?v=, youtu.be/, /shorts/, /embed/, or /live/).`,
        );
      }

      const validVideoId =
        initial && initial.kind === 'youtube_video' && isValidYouTubeVideoId(initial.videoId)
          ? initial.videoId
          : undefined;
      const validPlaylistId =
        initial && initial.kind === 'youtube_playlist' && isValidYouTubePlaylistId(initial.playlistId)
          ? initial.playlistId
          : undefined;

      const origin = getValidOrigin();
      const playerVars: Record<string, string | number> = {
        autoplay: pending?.autoplay && (validVideoId || validPlaylistId) ? 1 : 0,
        controls: 1,
        enablejsapi: 1,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
      };
      if (origin) {
        playerVars.origin = origin;
      }
      if (validPlaylistId) {
        playerVars.listType = 'playlist';
        playerVars.list = validPlaylistId;
      }

      ytReadyTimeoutRef.current = window.setTimeout(() => {
        if (disposed || ytReadyRef.current) return;
        setYtStatus('error');
        setPlaybackError(
          'YouTube player iframe loaded but did not become ready in time (possible blocked embed/origin mismatch or ad-blocker). Click Retry YouTube or open the link in a new tab.',
        );
      }, YT_READY_TIMEOUT_MS);

      try {
        ytPlayerRef.current = new window.YT.Player(mountNode, {
          host: 'https://www.youtube.com',
          height: '100%',
          width: '100%',
          ...(validVideoId ? { videoId: validVideoId } : {}),
          playerVars,
          events: {
            onReady: () => {
              if (disposed) return;
              clearReadyTimer();
              ytReadyRef.current = true;
              setYtStatus('ready');
              setPlaybackError((prev) =>
                prev && prev.includes('YouTube player') ? null : prev,
              );
              try {
                ytPlayerRef.current?.setVolume(volumeRef.current);
                ytPlayerRef.current?.setPlaybackRate(playbackRateRef.current);
              } catch {
                // Ignore command race during initial mount
              }
              if (pendingYtTrackRef.current) {
                const { track, autoplay } = pendingYtTrackRef.current;
                pendingYtTrackRef.current = null;
                loadTrackIntoYt(track, autoplay);
              }
            },
            onStateChange: (e) => {
              if (disposed) return;
              // 1 = PLAYING, 2 = PAUSED, 0 = ENDED
              if (e.data === 1) {
                setIsPlaying(true);
                setPlaybackError(null);
              } else if (e.data === 2 || e.data === 0) {
                setIsPlaying(false);
              }
            },
            onError: (e) => {
              if (disposed) return;
              clearReadyTimer();
              const detail = describeYouTubeErrorCode(e.data);
              if (!currentTrackRef.current.isFallbackCompilation) {
                triggerFallbackCompilation(
                  `${detail} Switched to the single Lo-Fi compilation fallback.`,
                );
              } else {
                setYtStatus('error');
                setPlaybackError(
                  `${detail} Extensions or network rules may block YouTube embeds; open the link directly in a new tab or paste a direct .mp3/.wav URL.`,
                );
              }
            },
          },
        });
      } catch (err) {
        clearReadyTimer();
        setYtStatus('error');
        setPlaybackError(
          err instanceof Error
            ? `Failed to initialize YouTube player: ${err.message}`
            : 'Failed to initialize YouTube player.',
        );
      }
    };

    setYtStatus('loading');
    loadYouTubeIframeApi()
      .then(() => {
        if (!disposed) initPlayer();
      })
      .catch((err) => {
        if (disposed) return;
        setYtStatus('error');
        setPlaybackError(
          err instanceof Error ? err.message : 'Failed to load YouTube IFrame API.',
        );
      });

    return () => {
      disposed = true;
      destroyPlayer();
    };
  }, [loadTrackIntoYt, triggerFallbackCompilation, ytInitAttempt]);

  const retryYouTubePlayer = useCallback(() => {
    setPlaybackError(null);
    setFallbackNotice(null);
    setYtStatus('loading');
    // Force a fresh script load if the previous attempt failed or timed out.
    if (!window.YT?.Player) {
      ytApiPromise = null;
      document.getElementById(YT_SCRIPT_ID)?.remove();
    }
    if (
      currentTrackRef.current.kind === 'youtube_playlist' ||
      currentTrackRef.current.kind === 'youtube_video'
    ) {
      pendingYtTrackRef.current = { track: currentTrackRef.current, autoplay: true };
    }
    setYtInitAttempt((n) => n + 1);
  }, []);

  // Poll YouTube time/duration when active
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (currentTrack.kind === 'audio' && audioRef.current) {
        setCurrentTime(audioRef.current.currentTime || 0);
        setDuration(Number.isFinite(audioRef.current.duration) ? audioRef.current.duration : 0);
        return;
      }
      const player = ytPlayerRef.current;
      if (
        player &&
        ytReadyRef.current &&
        (currentTrack.kind === 'youtube_playlist' || currentTrack.kind === 'youtube_video')
      ) {
        try {
          setCurrentTime(player.getCurrentTime() || 0);
          setDuration(player.getDuration() || 0);
        } catch {
          // Player may be transitioning
        }
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [currentTrack.kind]);

  // Sync newly selected track into player
  const selectTrack = useCallback(
    (index: number) => {
      const list = tracksRef.current;
      const bounded = Math.max(0, Math.min(index, list.length - 1));
      setCurrentIndex(bounded);
      setPlaybackError(null);
      setCurrentTime(0);
      setDuration(0);
      const track = list[bounded];
      if (!track) return;
      if (track.kind === 'youtube_playlist' || track.kind === 'youtube_video') {
        audioRef.current?.pause();
        const validTrack = resolveYouTubeTrack(track);
        if (!validTrack) {
          setIsPlaying(false);
          setPlaybackError(
            `Track "${track.title}" has an invalid YouTube video ID. Remove it or paste a valid YouTube link.`,
          );
          return;
        }
        if (ytReadyRef.current && ytPlayerRef.current) {
          loadTrackIntoYt(validTrack, true);
        } else {
          pendingYtTrackRef.current = { track: validTrack, autoplay: true };
          setIsPlaying(false);
          if (ytStatus === 'error') {
            setYtStatus('loading');
            if (!window.YT?.Player) {
              ytApiPromise = null;
              document.getElementById(YT_SCRIPT_ID)?.remove();
            }
            setYtInitAttempt((n) => n + 1);
          } else {
            setYtStatus('loading');
          }
        }
      } else if (track.kind === 'audio') {
        playAudioTrack(track);
      } else if (track.kind === 'spotify' || track.kind === 'soundcloud') {
        audioRef.current?.pause();
        pauseYt();
        setIsPlaying(false);
      }
    },
    [loadTrackIntoYt, pauseYt, playAudioTrack, ytStatus],
  );

  const addTrackFromUrl = useCallback(
    (url: string, title?: string): MusicTrack | null => {
      const trimmed = url.trim();
      if (!trimmed) {
        setPlaybackError('Please paste a music link first.');
        return null;
      }

      if (/drive\.google\.com/i.test(trimmed)) {
        setPlaybackError(
          'Google Drive share links cannot play directly in HTML5 <audio> due to CORS/HTML wrapper pages. Use a direct .mp3/.wav/.ogg/.m4a URL, YouTube, Spotify, or SoundCloud link.',
        );
        return null;
      }

      // Strictly parse & validate YouTube URLs/IDs first (watch?v=, youtu.be/, /shorts/, /embed/, /live/, ?list=)
      const ytParsed = extractYouTubeIds(trimmed);
      let parsed: MusicTrack | null = null;
      if (ytParsed.isYouTubeUrl) {
        if (!ytParsed.videoId && !ytParsed.playlistId) {
          setPlaybackError(
            'Invalid YouTube link or video ID. Provide a valid 11-character video ID (watch?v=, youtu.be/, /shorts/, /embed/, or /live/) or a playlist list= URL.',
          );
          return null;
        }
        if (ytParsed.playlistId && !ytParsed.videoId) {
          parsed = {
            id: `yt-pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: title?.trim() || 'YouTube Playlist',
            url: `https://www.youtube.com/playlist?list=${ytParsed.playlistId}`,
            kind: 'youtube_playlist',
            playlistId: ytParsed.playlistId,
            embedUrl: `https://www.youtube.com/embed/videoseries?list=${ytParsed.playlistId}`,
          };
        } else if (ytParsed.videoId) {
          parsed = {
            id: `yt-${ytParsed.videoId}-${Date.now()}`,
            title: title?.trim() || `YouTube (${ytParsed.videoId})`,
            url: `https://www.youtube.com/watch?v=${ytParsed.videoId}`,
            kind: 'youtube_video',
            videoId: ytParsed.videoId,
            playlistId: ytParsed.playlistId,
            embedUrl: `https://www.youtube.com/embed/${ytParsed.videoId}`,
          };
        }
      }

      if (!parsed) {
        const externalParsed = parseMusicUrl(trimmed, title);
        if (externalParsed && (externalParsed.kind === 'youtube_video' || externalParsed.kind === 'youtube_playlist')) {
          parsed = resolveYouTubeTrack(externalParsed);
          if (!parsed) {
            setPlaybackError(
              'Invalid YouTube video ID. Paste a valid watch?v=, youtu.be/, /shorts/, /embed/, or /live/ link.',
            );
            return null;
          }
        } else {
          parsed = externalParsed;
        }
      }
      if ((!parsed || parsed.kind === 'unknown') && /^https?:\/\//i.test(trimmed) && DIRECT_AUDIO_EXT_RE.test(trimmed)) {
        const cleanTitle = title?.trim() || trimmed.split('/').pop()?.split('?')[0] || 'Audio Track';
        parsed = {
          id: `audio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: cleanTitle,
          url: trimmed,
          kind: 'audio',
          embedUrl: trimmed,
        };
      }

      if (!parsed || parsed.kind === 'unknown') {
        setPlaybackError(
          'Unsupported link format. Paste a YouTube video/playlist URL, Spotify link, SoundCloud link, or direct audio file (.mp3, .wav, .ogg, .m4a).',
        );
        return null;
      }

      setFallbackNotice(null);
      setPlaybackError(null);
      setCurrentTime(0);
      setDuration(0);

      const nextIndex = tracksRef.current.length;
      setTracks((prev) => [...prev, parsed!]);
      setCurrentIndex(nextIndex);

      if (parsed.kind === 'youtube_playlist' || parsed.kind === 'youtube_video') {
        audioRef.current?.pause();
        pendingYtTrackRef.current = null;
        if (ytReadyRef.current && ytPlayerRef.current) {
          loadTrackIntoYt(parsed, true);
        } else if (ytStatus === 'error') {
          pendingYtTrackRef.current = { track: parsed, autoplay: true };
          setYtStatus('loading');
          if (!window.YT?.Player) {
            ytApiPromise = null;
            document.getElementById(YT_SCRIPT_ID)?.remove();
          }
          setYtInitAttempt((n) => n + 1);
        } else {
          pendingYtTrackRef.current = { track: parsed, autoplay: true };
          setYtStatus('loading');
        }
      } else if (parsed.kind === 'audio') {
        playAudioTrack(parsed);
      } else if (parsed.kind === 'spotify' || parsed.kind === 'soundcloud') {
        audioRef.current?.pause();
        pauseYt();
        setIsPlaying(false);
      }

      return parsed;
    },
    [loadTrackIntoYt, pauseYt, playAudioTrack, ytStatus],
  );

  const removeTrack = useCallback(
    (index: number) => {
      setTracks((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((_, i) => i !== index);
        if (currentIndex >= next.length) {
          setCurrentIndex(next.length - 1);
        }
        return next;
      });
    },
    [currentIndex],
  );

  const togglePlay = useCallback(() => {
    setPlaybackError(null);
    if (currentTrack.kind === 'audio') {
      const audio = audioRef.current;
      if (!audio) return;
      if (!audio.getAttribute('src') || audio.paused) {
        playAudioTrack(currentTrack);
      } else {
        audio.pause();
        setIsPlaying(false);
      }
      return;
    }

    if (currentTrack.kind === 'spotify' || currentTrack.kind === 'soundcloud') {
      setPlaybackError(
        `Use the embedded ${currentTrack.kind === 'spotify' ? 'Spotify' : 'SoundCloud'} player controls on the Music page to play or pause.`,
      );
      return;
    }

    const player = ytPlayerRef.current;
    if (!player || !ytReadyRef.current) {
      pendingYtTrackRef.current = { track: currentTrack, autoplay: true };
      if (ytStatus === 'error') {
        retryYouTubePlayer();
      } else {
        setPlaybackError('YouTube player is still initializing — playback will start automatically once ready (or click Retry YouTube).');
      }
      return;
    }
    if (isPlaying) {
      player.pauseVideo();
      setIsPlaying(false);
    } else {
      player.playVideo();
      setIsPlaying(true);
    }
  }, [currentTrack, isPlaying, playAudioTrack, retryYouTubePlayer, ytStatus]);

  const nextTrack = useCallback(() => {
    if (currentTrack.kind === 'youtube_playlist' && ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.nextVideo();
      return;
    }
    selectTrack((safeIndex + 1) % tracks.length);
  }, [currentTrack.kind, safeIndex, selectTrack, tracks.length]);

  const prevTrack = useCallback(() => {
    if (currentTrack.kind === 'youtube_playlist' && ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.previousVideo();
      return;
    }
    selectTrack((safeIndex - 1 + tracks.length) % tracks.length);
  }, [currentTrack.kind, safeIndex, selectTrack, tracks.length]);

  const seekTo = useCallback(
    (seconds: number) => {
      setCurrentTime(seconds);
      if (currentTrack.kind === 'audio' && audioRef.current) {
        audioRef.current.currentTime = seconds;
        return;
      }
      ytPlayerRef.current?.seekTo(seconds, true);
    },
    [currentTrack.kind],
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(vol)));
    setVolumeState(clamped);
    ytPlayerRef.current?.setVolume(clamped);
    if (audioRef.current) audioRef.current.volume = clamped / 100;
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    setPlaybackRateState(rate);
    ytPlayerRef.current?.setPlaybackRate(rate);
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, []);

  return (
    <MusicContext.Provider
      value={{
        tracks,
        currentIndex: safeIndex,
        currentTrack,
        isPlaying,
        currentTime,
        duration,
        volume,
        playbackRate,
        fallbackNotice,
        playbackError,
        ytStatus,
        ytHostRef,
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
        clearFallbackNotice: () => setFallbackNotice(null),
        clearPlaybackError: () => setPlaybackError(null),
      }}
    >
      {children}
      {/* Direct HTML5 audio element stays mounted across routes */}
      <audio
        ref={audioRef}
        preload="metadata"
        className="hidden"
        onPlay={() => {
          setIsPlaying(true);
          setPlaybackError(null);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration)) setDuration(el.duration);
        }}
        onError={(e) => {
          setIsPlaying(false);
          const el = e.currentTarget;
          setPlaybackError(describeAudioMediaError(el.error, el.getAttribute('src') || currentTrackRef.current.url));
        }}
      />
    </MusicContext.Provider>
  );
};

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error('useMusic must be used within MusicProvider');
  return ctx;
}
