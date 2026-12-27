// POST /api/vocab/import
// Validates and inserts vocabulary candidates into vocab_unlearned, deduplicating across all pools.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  cleanVocabMeaning,
  cleanVocabTerm,
  getSupabaseAdmin,
  normalizeWord,
  parseJsonBody,
  requireApiAuth,
} from '../_lib/serverEnv.js';

interface ImportCandidate {
  word?: string;
  ipa?: string;
  meaning_vi?: string;
  context?: string;
  part_of_speech?: string;
  source?: string;
}

interface ImportBody {
  items?: ImportCandidate[];
  source?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!requireApiAuth(req, res)) return;

  try {
    const body = parseJsonBody<ImportBody>(req);
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const defaultSource = (body.source || 'web_import').trim();

    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'No vocabulary items provided.' });
    }
    if (rawItems.length > 500) {
      return res.status(400).json({ error: 'Please import at most 500 words per batch.' });
    }

    const admin = getSupabaseAdmin();

    // Load existing words across all 3 pools to prevent case-insensitive duplicates
    const [uRes, fRes, mRes] = await Promise.all([
      admin.from('vocab_unlearned').select('word'),
      admin.from('vocab_forgotten').select('word'),
      admin.from('vocab_mastered').select('word'),
    ]);
    if (uRes.error) throw uRes.error;
    if (fRes.error) throw fRes.error;
    if (mRes.error) throw mRes.error;

    const existing = new Set<string>();
    for (const row of [...(uRes.data ?? []), ...(fRes.data ?? []), ...(mRes.data ?? [])]) {
      existing.add(normalizeWord(String(row.word)));
    }

    const toInsert: Array<{
      word: string;
      ipa: string;
      meaning_vi: string;
      context: string;
      part_of_speech: string;
      source: string;
    }> = [];
    let skippedCount = 0;

    for (const item of rawItems) {
      const word = cleanVocabTerm(String(item.word ?? ''));
      const meaning = cleanVocabMeaning(String(item.meaning_vi ?? ''));
      if (!word || !meaning) {
        skippedCount += 1;
        continue;
      }

      const key = normalizeWord(word);
      if (existing.has(key)) {
        skippedCount += 1;
        continue;
      }
      existing.add(key);

      toInsert.push({
        word,
        ipa: String(item.ipa ?? '').replace(/\s+/g, ' ').trim(),
        meaning_vi: meaning,
        context: String(item.context ?? '').replace(/\s+/g, ' ').trim(),
        part_of_speech: String(item.part_of_speech ?? '').replace(/\s+/g, ' ').trim(),
        source: String(item.source ?? defaultSource).trim() || defaultSource,
      });
    }

    if (toInsert.length > 0) {
      const { error: insertErr } = await admin.from('vocab_unlearned').insert(toInsert);
      if (insertErr) throw insertErr;
    }

    return res.status(200).json({
      ok: true,
      insertedCount: toInsert.length,
      skippedCount,
      message: `Imported ${toInsert.length} new word(s). Skipped ${skippedCount} duplicate or incomplete row(s).`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected import error.';
    return res.status(500).json({ error: message });
  }
}
