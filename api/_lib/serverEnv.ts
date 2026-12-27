// Shared server-only utilities for Vercel serverless functions (/api/*).
// NEVER import this file from src/.
import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';

/**
 * Local-dev fallback: Vercel CLI (`vercel dev`) only injects env vars configured
 * on the remote Vercel project's Development environment. If a local-only key is
 * missing from process.env during local dev, read it from `.env.local` without
 * overwriting any existing env var or ever running in Preview/Production.
 */
let localEnvLoaded = false;
function ensureLocalEnvLoaded(): void {
  if (localEnvLoaded) return;
  localEnvLoaded = true;
  if (process.env.VERCEL_ENV === 'production' || process.env.VERCEL_ENV === 'preview') {
    return;
  }

  const candidates = [
    path.join(process.cwd(), '.env.local'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.env.local'),
  ];
  const envPath = candidates.find((p) => existsSync(p));
  if (!envPath) return;

  try {
    const raw = readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      if (!key || process.env[key]?.trim()) continue;
      let val = trimmed.slice(eq + 1).trim();
      if (
        val.length >= 2 &&
        ((val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'")))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  } catch {
    // Ignore unreadable .env.local and fall back to explicit missing-env errors.
  }
}

ensureLocalEnvLoaded();

export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-helium';

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verify request carries the configured VOCALIST_API_SECRET token before
 * executing any privileged Supabase write or paid Gemini API call.
 */
export function requireApiAuth(req: VercelRequest, res: VercelResponse): boolean {
  const expectedSecret = process.env.VOCALIST_API_SECRET?.trim();
  if (!expectedSecret) {
    res.status(500).json({
      error:
        'Server misconfiguration: VOCALIST_API_SECRET is not set. Configure it in Vercel Environment Variables.',
    });
    return false;
  }

  const headerToken = req.headers['x-vocalist-secret'];
  const provided = Array.isArray(headerToken) ? headerToken[0] : headerToken;
  const authHeader = req.headers.authorization;
  const bearer =
    typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';

  const candidate = (provided ?? bearer).trim();
  if (!candidate || !safeEquals(candidate, expectedSecret)) {
    res.status(401).json({
      error: 'Unauthorized: valid Studio Access Token required for writes and AI grading.',
    });
    return false;
  }

  return true;
}

export function getSupabaseAdmin(): SupabaseClient {
  ensureLocalEnvLoaded();
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment.');
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function getGeminiClient(): GoogleGenAI {
  ensureLocalEnvLoaded();
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY in server environment.');
  }
  return new GoogleGenAI({ apiKey });
}

export function normalizeWord(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Clean an imported English vocabulary term by stripping leading bullet/number noise,
 * stray surrounding dashes/punctuation, and collapsing consecutive whitespace.
 * Preserves legitimate internal hyphens (e.g., "well-known", "check-in").
 */
export function cleanVocabTerm(raw: string): string {
  let cleaned = raw
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/^(?:[\s•●▪◦‣⁃*\-–—_+]+|\(?\d+[.)]\s*|\d+\s+[\-–—:]\s*)+/, '')
    .replace(/[\s•●▪◦‣⁃\-–—_,;:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('`') && cleaned.endsWith('`')))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
    cleaned = cleaned
      .replace(/^(?:[\s•●▪◦‣⁃*\-–—_+]+|\(?\d+[.)]\s*|\d+\s+[\-–—:]\s*)+/, '')
      .replace(/[\s•●▪◦‣⁃\-–—_,;:]+$/, '')
      .trim();
  }

  return cleaned;
}

/**
 * Clean an imported Vietnamese meaning by stripping leading bullet/dash/number markers,
 * trailing stray dashes/bullets, and collapsing consecutive whitespace.
 */
export function cleanVocabMeaning(raw: string): string {
  return raw
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/^(?:[\s•●▪◦‣⁃*\-–—_+]+|\(?\d+[.)]\s*)+/, '')
    .replace(/[\s•●▪◦‣⁃\-–—_]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseJsonBody<T>(req: VercelRequest): T {
  if (!req.body) return {} as T;
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as T;
  }
  return req.body as T;
}

/** Server-side spelling diff used for review gate and quiz error feedback (Vietnamese UI). */
export function buildVocabFeedback(userAnswer: string, expectedWord: string): {
  isCorrect: boolean;
  explanation: string;
  fixTip: string;
} {
  const got = normalizeWord(userAnswer);
  const exp = normalizeWord(expectedWord);

  if (got === exp) {
    return {
      isCorrect: true,
      explanation: 'Chính xác (đã chuẩn hóa chữ hoa/thường và khoảng trắng thừa).',
      fixTip: '',
    };
  }
  if (!got) {
    return {
      isCorrect: false,
      explanation: `Bạn để trống câu trả lời. Đáp án đúng là "${expectedWord}".`,
      fixTip: `Nhớ lại nghĩa tiếng Việt và phát âm, sau đó gõ chính xác "${expectedWord}".`,
    };
  }

  let firstDiff = 0;
  const maxLen = Math.max(got.length, exp.length);
  for (let i = 0; i < maxLen; i++) {
    if (got[i] !== exp[i]) {
      firstDiff = i;
      break;
    }
  }

  const lenDiff =
    got.length < exp.length
      ? `thiếu ${exp.length - got.length} ký tự`
      : got.length > exp.length
        ? `thừa ${got.length - exp.length} ký tự`
        : 'cùng độ dài nhưng sai/đảo chữ cái';

  return {
    isCorrect: false,
    explanation: `Bạn gõ "${userAnswer.trim()}" thay vì "${expectedWord}" (${lenDiff}; lệch đầu tiên ở vị trí ${firstDiff + 1}).`,
    fixTip: `Đánh vần chậm: ${expectedWord.split('').join(' · ')}. Chú ý ký tự "${exp[firstDiff] ?? ''}" ở vị trí ${firstDiff + 1}.`,
  };
}
