// URL parser for persistent background music player.
// Prioritizes YouTube playlists via IFrame API and exposes a clean fallback single compilation video.
import type { MusicTrack } from '../types';

export const DEFAULT_LOFI_COMPILATION_VIDEO_ID = 'jfKfPfyJRdk'; // Lofi Girl — lofi hip hop radio
export const DEFAULT_PLAYLIST_URL =
  'https://www.youtube.com/playlist?list=PL6NdkXsPL07KN01gH2vucrHCEyyNmVEx4';

export function createFallbackCompilationTrack(reason?: string): MusicTrack {
  return {
    id: `fallback-${DEFAULT_LOFI_COMPILATION_VIDEO_ID}`,
    title: reason ? `Fallback Lo-Fi Stream (${reason})` : 'Lo-Fi Study Compilation (Fallback)',
    url: `https://www.youtube.com/watch?v=${DEFAULT_LOFI_COMPILATION_VIDEO_ID}`,
    kind: 'youtube_video',
    videoId: DEFAULT_LOFI_COMPILATION_VIDEO_ID,
    isFallbackCompilation: true,
  };
}

export function getDefaultTracks(): MusicTrack[] {
  return [
    {
      id: 'default-playlist',
      title: 'Lo-Fi Study Playlist',
      url: DEFAULT_PLAYLIST_URL,
      kind: 'youtube_playlist',
      playlistId: 'PL6NdkXsPL07KN01gH2vucrHCEyyNmVEx4',
    },
    {
      id: 'default-compilation',
      title: 'Lo-Fi Hip Hop Radio — Study Compilation',
      url: `https://www.youtube.com/watch?v=${DEFAULT_LOFI_COMPILATION_VIDEO_ID}`,
      kind: 'youtube_video',
      videoId: DEFAULT_LOFI_COMPILATION_VIDEO_ID,
      isFallbackCompilation: true,
    },
  ];
}

function makeId(): string {
  return `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Parse a user-pasted YouTube / Spotify / SoundCloud / direct audio URL into a playable MusicTrack.
 */
export function parseMusicUrl(rawUrl: string, customTitle?: string): MusicTrack | null {
  const cleaned = rawUrl.trim();
  if (!cleaned) return null;

  let parsed: URL;
  try {
    parsed = new URL(cleaned.startsWith('http') ? cleaned : `https://${cleaned}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube (playlist, watch, youtu.be, shorts, embed)
  if (host.includes('youtube.com') || host.includes('youtu.be') || host.includes('music.youtube.com')) {
    const playlistId = parsed.searchParams.get('list') || undefined;
    let videoId = parsed.searchParams.get('v') || undefined;

    if (!videoId && host.includes('youtu.be')) {
      videoId = parsed.pathname.split('/').filter(Boolean)[0];
    }
    if (!videoId && parsed.pathname.includes('/embed/')) {
      videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0];
    }
    if (!videoId && parsed.pathname.includes('/shorts/')) {
      videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0];
    }

    if (playlistId) {
      return {
        id: makeId(),
        title: customTitle?.trim() || 'YouTube Study Playlist',
        url: cleaned,
        kind: 'youtube_playlist',
        playlistId,
        videoId,
      };
    }

    if (videoId) {
      return {
        id: makeId(),
        title: customTitle?.trim() || `YouTube Audio (${videoId})`,
        url: cleaned,
        kind: 'youtube_video',
        videoId,
      };
    }
    return null;
  }

  // Spotify embed
  if (host.includes('open.spotify.com')) {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return {
        id: makeId(),
        title: customTitle?.trim() || `Spotify ${parts[0]}`,
        url: cleaned,
        kind: 'spotify',
        embedUrl: `https://open.spotify.com/embed/${parts[0]}/${parts[1]}`,
      };
    }
  }

  // SoundCloud embed
  if (host.includes('soundcloud.com')) {
    return {
      id: makeId(),
      title: customTitle?.trim() || 'SoundCloud Track',
      url: cleaned,
      kind: 'soundcloud',
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(cleaned)}&color=%238b5cf6&auto_play=false`,
    };
  }

  // Direct MP3 / OGG / WAV audio URL
  if (/\.(mp3|m4a|ogg|wav|aac|flac)(\?.*)?$/i.test(parsed.pathname)) {
    return {
      id: makeId(),
      title: customTitle?.trim() || parsed.pathname.split('/').pop() || 'Audio Track',
      url: cleaned,
      kind: 'audio',
      embedUrl: cleaned,
    };
  }

  return {
    id: makeId(),
    title: customTitle?.trim() || host,
    url: cleaned,
    kind: 'unknown',
  };
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
