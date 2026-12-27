// Frontend Supabase client — READ ONLY via anon key under strict RLS.
// Never put SUPABASE_SERVICE_ROLE_KEY or any VITE_* secret here.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  DailyBarPoint,
  DashboardSnapshot,
  ReviewHistoryRow,
  SpeakingDialogueRow,
  VocabItem,
} from '../types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;

/** Format a Date into YYYY-MM-DD in Vietnam time (Asia/Ho_Chi_Minh). */
function toVietnamDateKey(input: string | Date): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Build last-7-days activity bars and honest streak count from real timestamps. */
function computeActivity(timestamps: string[]): {
  streakDays: number;
  sevenDayActivity: DailyBarPoint[];
} {
  const countsByDay = new Map<string, number>();
  for (const ts of timestamps) {
    const key = toVietnamDateKey(ts);
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
  }

  const now = new Date();
  const sevenDayActivity: DailyBarPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now.getTime() - offset * 86_400_000);
    const key = toVietnamDateKey(d);
    const label = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Ho_Chi_Minh',
      weekday: 'short',
    }).format(d);
    sevenDayActivity.push({
      label,
      dateKey: key,
      count: countsByDay.get(key) ?? 0,
    });
  }

  // Consecutive days counting back from today (or yesterday if not studied yet today).
  let streakDays = 0;
  const todayKey = toVietnamDateKey(now);
  const startOffset = countsByDay.has(todayKey) ? 0 : 1;
  for (let offset = startOffset; offset < 365; offset++) {
    const d = new Date(now.getTime() - offset * 86_400_000);
    const key = toVietnamDateKey(d);
    if ((countsByDay.get(key) ?? 0) > 0) {
      streakDays += 1;
    } else {
      break;
    }
  }

  return { streakDays, sevenDayActivity };
}

function emptySnapshot(error?: string): DashboardSnapshot {
  const { sevenDayActivity } = computeActivity([]);
  return {
    configured: isSupabaseConfigured,
    masteredCount: 0,
    unlearnedCount: 0,
    forgottenCount: 0,
    totalVocabCount: 0,
    reviewAccuracy: null,
    totalReviews: 0,
    completedDialoguesCount: 0,
    avgSpeakingScore: null,
    avgPronunciationScore: null,
    avgIntonationScore: null,
    streakDays: 0,
    sevenDayActivity,
    vocabMastered: [],
    vocabUnlearned: [],
    vocabForgotten: [],
    reviewHistory: [],
    speakingDialogues: [],
    error,
  };
}

/**
 * Fetch real progress snapshot from Supabase (read-only anon key).
 * Never fabricates placeholder stats — returns zeroes/nulls when empty.
 */
export async function fetchDashboardSnapshot(): Promise<DashboardSnapshot> {
  if (!supabase) {
    return emptySnapshot(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.',
    );
  }

  try {
    const [masteredRes, unlearnedRes, forgottenRes, historyRes, speakingRes] = await Promise.all([
      supabase.from('vocab_mastered').select('*').order('mastered_at', { ascending: false }),
      supabase.from('vocab_unlearned').select('*').order('created_at', { ascending: true }),
      supabase.from('vocab_forgotten').select('*').order('last_missed_at', { ascending: false }),
      supabase
        .from('review_history')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('speaking_dialogues')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const firstError =
      masteredRes.error ||
      unlearnedRes.error ||
      forgottenRes.error ||
      historyRes.error ||
      speakingRes.error;

    if (firstError) {
      return emptySnapshot(`Supabase read error: ${firstError.message}`);
    }

    const vocabMastered: VocabItem[] = (masteredRes.data ?? []).map((row) => ({
      ...row,
      pool: 'mastered' as const,
    }));
    const vocabUnlearned: VocabItem[] = (unlearnedRes.data ?? []).map((row) => ({
      ...row,
      pool: 'unlearned' as const,
    }));
    const vocabForgotten: VocabItem[] = (forgottenRes.data ?? []).map((row) => ({
      ...row,
      pool: 'forgotten' as const,
    }));
    const reviewHistory = (historyRes.data ?? []) as ReviewHistoryRow[];
    const speakingDialogues = (speakingRes.data ?? []) as SpeakingDialogueRow[];

    const masteredCount = vocabMastered.length;
    const unlearnedCount = vocabUnlearned.length;
    const forgottenCount = vocabForgotten.length;
    const totalVocabCount = masteredCount + unlearnedCount + forgottenCount;

    const totalReviews = reviewHistory.length;
    const correctReviews = reviewHistory.filter((r) => r.is_correct).length;
    const reviewAccuracy = totalReviews > 0 ? Math.round((correctReviews / totalReviews) * 100) : null;

    const completedDialogues = speakingDialogues.filter((d) => d.completed);
    const scoredSpeaking = speakingDialogues.filter((d) => typeof d.overall_score === 'number');
    const avg = (nums: number[]) =>
      nums.length > 0 ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null;

    const avgSpeakingScore = avg(scoredSpeaking.map((d) => Number(d.overall_score)));
    const avgPronunciationScore = avg(
      speakingDialogues
        .filter((d) => typeof d.pronunciation_score === 'number')
        .map((d) => Number(d.pronunciation_score)),
    );
    const avgIntonationScore = avg(
      speakingDialogues
        .filter((d) => typeof d.intonation_score === 'number')
        .map((d) => Number(d.intonation_score)),
    );

    const activityTimestamps = [
      ...reviewHistory.map((r) => r.created_at),
      ...speakingDialogues.map((d) => d.created_at),
    ];
    const { streakDays, sevenDayActivity } = computeActivity(activityTimestamps);

    return {
      configured: true,
      masteredCount,
      unlearnedCount,
      forgottenCount,
      totalVocabCount,
      reviewAccuracy,
      totalReviews,
      completedDialoguesCount: completedDialogues.length,
      avgSpeakingScore,
      avgPronunciationScore,
      avgIntonationScore,
      streakDays,
      sevenDayActivity,
      vocabMastered,
      vocabUnlearned,
      vocabForgotten,
      reviewHistory,
      speakingDialogues,
    };
  } catch (err) {
    return emptySnapshot(err instanceof Error ? err.message : 'Failed to load Supabase data.');
  }
}
