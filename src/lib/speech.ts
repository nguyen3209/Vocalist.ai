// Browser Web Speech API wrapper (US English TTS).
// Note: Downloadable MP3 export is unavailable in browser-only mode without an external TTS API.

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser synthesis errors
  }
}

function pickUsEnglishVoice(): SpeechSynthesisVoice | null {
  if (!isTtsSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === 'en-US' && /google|samantha|aria|jenny|natural/i.test(v.name)) ||
    voices.find((v) => v.lang === 'en-US') ||
    voices.find((v) => v.lang.startsWith('en-')) ||
    null
  );
}

export function speakUsEnglish(
  text: string,
  options?: {
    rate?: number;
    pitch?: number;
    onEnd?: () => void;
    onError?: () => void;
  },
): boolean {
  if (!isTtsSupported() || !text.trim()) {
    options?.onError?.();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = 'en-US';
    utterance.rate = Math.min(2, Math.max(0.5, options?.rate ?? 0.95));
    utterance.pitch = options?.pitch ?? 1.0;

    const voice = pickUsEnglishVoice();
    if (voice) utterance.voice = voice;

    if (options?.onEnd) utterance.onend = () => options.onEnd?.();
    if (options?.onError) utterance.onerror = () => options.onError?.();

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    options?.onError?.();
    return false;
  }
}
