// Shared TypeScript contracts for Vocalist.ai client & API payloads.

export type VocabPool = 'unlearned' | 'forgotten' | 'mastered';

export type ExerciseType =
  | 'gate'
  | 'audio'
  | 'meaning'
  | 'ipa'
  | 'partial'
  | 'context'
  | 'cloze';

export interface VocabItem {
  id: string;
  word: string;
  ipa: string;
  meaning_vi: string;
  context: string;
  part_of_speech: string;
  source: string;
  pool: VocabPool;
  miss_count?: number;
  last_error?: string;
  last_fix?: string;
  last_missed_at?: string;
  mastered_at?: string;
  last_reviewed_at?: string;
  created_at?: string;
}

export interface ReviewHistoryRow {
  id: string;
  word: string;
  session_id: string;
  exercise_type: ExerciseType;
  is_correct: boolean;
  user_answer: string;
  expected_answer: string;
  feedback: string;
  created_at: string;
}

export interface SpeakingFeedback {
  transcript?: string;
  overall_score: number;
  pronunciation_score: number;
  intonation_score: number;
  summary: string;
  strengths?: string[];
  improvements?: string[];
  grammar_notes?: string[];
  pronunciation_issues: Array<{
    target: string;
    heard_as: string;
    tip: string;
  }>;
  stress_and_intonation: string[];
  fix_examples: string[];
  honest_critique: string;
  next_drill: string;
  // Optional metadata persisted inside speaking_dialogues.ai_feedback JSONB
  record_type?: 'single' | 'consolidated';
  round_label?: string;
  dialogue_context?: string;
  turn_cue?: string;
  session_group_id?: string;
  round_2_transcript?: string;
  round_2_ai_reply?: string;
  consolidated_scores?: {
    overall: number;
    pronunciation: number;
    intonation: number;
  };
  round_1_feedback?: SpeakingFeedback | null;
  round_2_feedback?: SpeakingFeedback | null;
}

export interface SpeakingDialogueRow {
  id: string;
  mode: 'shadowing_roleplay' | 'topic_qa';
  title: string;
  prompt_text: string;
  user_transcript: string;
  ai_feedback: SpeakingFeedback;
  overall_score: number | null;
  pronunciation_score: number | null;
  intonation_score: number | null;
  completed: boolean;
  created_at: string;
}

export interface ImportVocabCandidate {
  word: string;
  ipa?: string;
  meaning_vi: string;
  context?: string;
  part_of_speech?: string;
  source?: string;
}

export interface DailyBarPoint {
  label: string; // Mon, Tue, etc.
  dateKey: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh
  count: number;
}

export interface DashboardSnapshot {
  configured: boolean;
  masteredCount: number;
  unlearnedCount: number;
  forgottenCount: number;
  totalVocabCount: number;
  reviewAccuracy: number | null; // null when 0 reviews exist (honest state)
  totalReviews: number;
  completedDialoguesCount: number;
  avgSpeakingScore: number | null;
  avgPronunciationScore: number | null;
  avgIntonationScore: number | null;
  streakDays: number;
  sevenDayActivity: DailyBarPoint[];
  vocabMastered: VocabItem[];
  vocabUnlearned: VocabItem[];
  vocabForgotten: VocabItem[];
  reviewHistory: ReviewHistoryRow[];
  speakingDialogues: SpeakingDialogueRow[];
  error?: string;
}

export interface ExercisePrompt {
  id: string;
  wordItem: VocabItem;
  type: ExerciseType;
  promptLabel: string;
  promptBody: string;
  hint?: string;
}

export interface DialogueTurn {
  speaker: string;
  line: string;
}

export interface TopicQuestion {
  question: string;
  sample_answer: string;
  applicability_level: 'high' | 'medium' | 'specialized';
  applicability_note: string;
  key_phrases: string[];
}

export type MusicSourceKind = 'youtube_playlist' | 'youtube_video' | 'spotify' | 'soundcloud' | 'audio' | 'unknown';

export interface MusicTrack {
  id: string;
  title: string;
  url: string;
  kind: MusicSourceKind;
  videoId?: string;
  playlistId?: string;
  embedUrl?: string;
  isFallbackCompilation?: boolean;
}
