// Client wrapper for Vercel serverless API routes (/api/*).
// All privileged writes and Gemini AI calls happen strictly server-side.
import type {
  ExerciseType,
  ImportVocabCandidate,
  SpeakingFeedback,
  TopicQuestion,
  VocabPool,
} from '../types';

const TOKEN_STORAGE_KEY = 'vocalist_api_access_token';

export function normalizeApiAccessToken(raw: string): string {
  let token = raw.trim();
  if (token.toUpperCase().startsWith('VOCALIST_API_SECRET=')) {
    token = token.slice('VOCALIST_API_SECRET='.length).trim();
  }
  if (
    token.length >= 2 &&
    ((token.startsWith('"') && token.endsWith('"')) ||
      (token.startsWith("'") && token.endsWith("'")))
  ) {
    token = token.slice(1, -1).trim();
  }
  return token;
}

export function getApiAccessToken(): string {
  try {
    const raw =
      sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    return normalizeApiAccessToken(raw);
  } catch {
    return '';
  }
}

export function setApiAccessToken(token: string, remember = true): void {
  const normalized = normalizeApiAccessToken(token);
  try {
    if (!normalized) {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(TOKEN_STORAGE_KEY, normalized);
    if (remember) {
      localStorage.setItem(TOKEN_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Validate a candidate VOCALIST_API_SECRET against /api/vocab/import without writing to Supabase.
 * The handler runs requireApiAuth before checking items.length === 0, so HTTP 400 confirms auth passed.
 */
export async function verifyApiAccessToken(rawToken: string): Promise<{
  ok: boolean;
  status: number;
  error?: string;
}> {
  const candidate = normalizeApiAccessToken(rawToken);
  if (!candidate) {
    return { ok: false, status: 400, error: 'Please paste a non-empty access token.' };
  }
  try {
    const res = await fetch('/api/vocab/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vocalist-secret': candidate,
      },
      body: JSON.stringify({ items: [] }),
    });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = { error: text || `HTTP ${res.status}` };
    }
    const serverMessage = typeof data.error === 'string' ? data.error : `HTTP ${res.status}`;

    // HTTP 400 means requireApiAuth succeeded and payload validation rejected the empty items array.
    if (res.status === 400 || res.ok) {
      return { ok: true, status: res.status };
    }
    return { ok: false, status: res.status, error: serverMessage };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error verifying access token.',
    };
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init: RequestInit): Promise<T> {
  const token = getApiAccessToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('x-vocalist-secret', token);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { error: text || `HTTP ${res.status}` };
  }

  if (!res.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status}). Check Vercel API deployment and access token.`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export interface ReviewResponse {
  ok: boolean;
  word: string;
  isCorrect: boolean;
  movedTo: VocabPool | 'kept';
  nonConsecutivePasses: number;
  requiredPasses: number;
  explanation: string;
  fixTip: string;
}

/** Record a review gate or quiz check on the server (writes to Supabase via service_role). */
export async function submitVocabReview(payload: {
  word: string;
  pool: VocabPool;
  exerciseType: ExerciseType;
  sessionId: string;
  userAnswer: string;
  expectedAnswer: string;
  meaningVi?: string;
  ipa?: string;
  context?: string;
  partOfSpeech?: string;
  forceGateCheck?: boolean;
}): Promise<ReviewResponse> {
  return apiFetch<ReviewResponse>('/api/vocab/review', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface ImportVocabResponse {
  ok: boolean;
  insertedCount: number;
  skippedCount: number;
  message: string;
}

/** Batch import vocabulary words into vocab_unlearned via Vercel serverless API. */
export async function importVocabBatch(
  items: ImportVocabCandidate[],
  source: string,
): Promise<ImportVocabResponse> {
  return apiFetch<ImportVocabResponse>('/api/vocab/import', {
    method: 'POST',
    body: JSON.stringify({ items, source }),
  });
}

export interface GradeSpeakingResponse {
  ok: boolean;
  savedId?: string;
  feedback: SpeakingFeedback;
}

/** Upload recorded audio (base64 inline JSON) to /api/speaking/grade for Gemini multimodal grading. */
export async function gradeSpeakingAudio(payload: {
  audioBase64: string;
  mimeType: string;
  mode: 'shadowing_roleplay' | 'topic_qa';
  title: string;
  expectedText: string;
  promptText: string;
  markCompleted?: boolean;
  contextMeta?: {
    roundLabel?: string;
    dialogueContext?: string;
    turnCue?: string;
    sessionGroupId?: string;
  };
}): Promise<GradeSpeakingResponse> {
  return apiFetch<GradeSpeakingResponse>('/api/speaking/grade', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface DialogueActionResponse {
  ok: boolean;
  aiReply?: string;
  transcript?: string;
  feedback?: string;
  fixExample?: string;
  questions?: TopicQuestion[];
  savedId?: string;
  translatedText?: string;
  translatedFeedback?: SpeakingFeedback;
}

/** Generate Topic Q&A questions, roleplay turn replies, voice Round 2 reply (no feedback yet), or mark completed. */
export async function callDialogueApi(payload:
  | {
      action: 'topic_questions';
      topic: string;
    }
  | {
      action: 'roleplay_turn';
      dialogue: string;
      round: 1 | 2;
      turnIndex: number;
      userMessage: string;
    }
  | {
      action: 'roleplay_answer_voice';
      dialogue: string;
      audioBase64: string;
      mimeType: string;
      referenceReply?: string;
    }
  | {
      action: 'complete_session';
      mode: 'shadowing_roleplay' | 'topic_qa';
      title: string;
      promptText: string;
      summaryNote?: string;
      userTranscript?: string;
      aiFeedback?: Record<string, unknown>;
    }
  | {
      action: 'translate_feedback';
      recordId: string;
      targetTable: 'speaking' | 'vocab';
    }): Promise<DialogueActionResponse> {
  return apiFetch<DialogueActionResponse>('/api/speaking/dialogue', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface DeleteHistoryResponse {
  ok: boolean;
  deletedId?: string;
  cleared?: boolean;
  target: 'speaking' | 'vocab' | 'all_speaking' | 'all_vocab';
}

/** Delete one or all records from speaking_dialogues or review_history via server service_role. */
export async function deleteHistoryRecord(payload: {
  target: 'speaking' | 'vocab' | 'all_speaking' | 'all_vocab';
  id?: string;
}): Promise<DeleteHistoryResponse> {
  return apiFetch<DeleteHistoryResponse>('/api/history/delete', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
