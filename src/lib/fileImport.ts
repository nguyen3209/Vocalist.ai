// Client-side vocabulary file importer supporting JSON, CSV, TXT, and text-based PDFs.
// Clearly warns when a PDF is scanned/image-only or yields unreadable text.
import type { ImportVocabCandidate } from '../types';
import { cleanVocabMeaning, cleanVocabTerm } from './vocabEngine';

export interface ParsedImportResult {
  items: ImportVocabCandidate[];
  warnings: string[];
  rawPreview?: string;
}

/** Split a CSV line handling double-quoted fields. */
function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeCandidate(raw: Partial<Record<string, unknown>>, source: string): ImportVocabCandidate | null {
  const word = cleanVocabTerm(String(raw.word ?? raw.term ?? raw.english ?? ''));
  const meaning = cleanVocabMeaning(
    String(raw.meaning_vi ?? raw.meaning ?? raw.vietnamese ?? raw.definition ?? ''),
  );
  if (!word || !meaning) return null;

  return {
    word,
    ipa: String(raw.ipa ?? raw.phonetic ?? '').replace(/\s+/g, ' ').trim(),
    meaning_vi: meaning,
    context: String(raw.context ?? raw.example ?? raw.sentence ?? '').replace(/\s+/g, ' ').trim(),
    part_of_speech: String(raw.part_of_speech ?? raw.pos ?? raw.type ?? '').replace(/\s+/g, ' ').trim(),
    source,
  };
}

export function parseJsonText(text: string, source: string): ParsedImportResult {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { items: [], warnings: ['Invalid JSON syntax. Please check commas and quotes.'] };
  }

  const arr = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed && Array.isArray((parsed as { words?: unknown[] }).words)
      ? (parsed as { words: unknown[] }).words
      : [];

  const items: ImportVocabCandidate[] = [];
  for (const row of arr) {
    if (row && typeof row === 'object') {
      const candidate = normalizeCandidate(row as Record<string, unknown>, source);
      if (candidate) items.push(candidate);
    }
  }

  if (items.length === 0) {
    warnings.push('No valid vocabulary entries found. Each JSON item needs "word" and "meaning_vi" (or "meaning").');
  }
  return { items, warnings };
}

export function parseCsvOrTxt(text: string, source: string): ParsedImportResult {
  const warnings: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { items: [], warnings: ['File is empty.'] };
  }

  const items: ImportVocabCandidate[] = [];
  const firstLower = lines[0].toLowerCase();
  const hasHeader =
    (firstLower.includes('word') || firstLower.includes('term')) &&
    (firstLower.includes('meaning') || firstLower.includes('definition'));
  const startIndex = hasHeader ? 1 : 0;

  for (let i = startIndex; i < lines.length; i++) {
    // Strip leading bullet markers and numbered prefixes before splitting separators
    // (preserves legitimate internal hyphens such as "well-known" or "check-in").
    const line = lines[i]
      .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
      .replace(/^(?:[\s•●▪◦‣⁃*\-–—_+]+|\(?\d+[.)]\s*|\d+\s+[\-–—:]\s*)+/, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!line) {
      continue;
    }

    // Support pipe, tab, CSV, spaced dashes (- / – / —), and colon-separated TXT lines
    let cols: string[] = [];
    if (line.includes('\t')) {
      cols = line.split('\t').map((c) => c.trim());
    } else if (line.includes('|')) {
      cols = line.split('|').map((c) => c.trim());
    } else if (line.includes(',')) {
      cols = splitCsvLine(line);
    } else if (/\s[-–—]\s/.test(line)) {
      cols = line.split(/\s[-–—]\s/).map((c) => c.trim());
    } else if (line.includes(':')) {
      cols = line.split(':').map((c) => c.trim());
    }

    if (cols.length < 2) {
      warnings.push(`Skipped line ${i + 1}: could not split into word and meaning.`);
      continue;
    }

    const [rawWord, col2, col3, col4, col5] = cols;
    // Detect if col2 looks like IPA (/.../)
    const looksLikeIpa = /^\/.*\/$/.test(col2 ?? '');
    const word = cleanVocabTerm(rawWord ?? '');
    const candidate = looksLikeIpa
      ? {
          word,
          ipa: (col2 ?? '').replace(/\s+/g, ' ').trim(),
          meaning_vi: cleanVocabMeaning(col3 ?? ''),
          context: (col4 ?? '').replace(/\s+/g, ' ').trim(),
          part_of_speech: (col5 ?? '').replace(/\s+/g, ' ').trim(),
          source,
        }
      : {
          word,
          meaning_vi: cleanVocabMeaning(col2 ?? ''),
          ipa: (col3 ?? '').replace(/\s+/g, ' ').trim(),
          context: (col4 ?? '').replace(/\s+/g, ' ').trim(),
          part_of_speech: (col5 ?? '').replace(/\s+/g, ' ').trim(),
          source,
        };

    if (candidate.word && candidate.meaning_vi) {
      items.push(candidate);
    } else {
      warnings.push(`Skipped line ${i + 1}: missing word or meaning.`);
    }
  }

  return { items, warnings };
}

/**
 * Extract text from a PDF file using pdfjs-dist and attempt line parsing.
 * Emits an explicit warning if the PDF appears to be scanned/image-only.
 */
export async function parsePdfFile(file: File): Promise<ParsedImportResult> {
  try {
    const pdfjs = await import('pdfjs-dist');
    // Configure worker using bundler-friendly URL resolution
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
    }

    const buffer = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: buffer }).promise;
    const pageTexts: string[] = [];

    const maxPages = Math.min(doc.numPages, 30);
    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean);
      pageTexts.push(strings.join(' '));
    }

    const combined = pageTexts.join('\n').trim();
    if (combined.length < 20) {
      return {
        items: [],
        warnings: [
          'This PDF appears to be scanned or image-only (little to no selectable text found). OCR is not included in browser-only import — please convert it to TXT/CSV/JSON or paste the words manually.',
        ],
      };
    }

    // Attempt splitting lines on common delimiters
    const candidateLines = combined
      .split(/\n|(?<=\.)\s+(?=[A-Za-z][A-Za-z\s-]{1,25}[:|\-–])/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed = parseCsvOrTxt(candidateLines.join('\n'), `pdf:${file.name}`);
    const warnings = [...parsed.warnings];
    if (doc.numPages > 30) {
      warnings.unshift(`Only the first 30 of ${doc.numPages} PDF pages were scanned.`);
    }
    if (parsed.items.length === 0) {
      warnings.unshift(
        'Text was extracted from the PDF, but automatic row parsing found 0 word-meaning pairs. Use the raw preview below to format as "word | meaning | /ipa/ | context" (TXT/CSV/JSON).',
      );
    }
    return {
      items: parsed.items,
      warnings,
      rawPreview: combined.slice(0, 1200),
    };
  } catch (err) {
    return {
      items: [],
      warnings: [
        `PDF extraction failed (${err instanceof Error ? err.message : 'unknown error'}). Try exporting to CSV, JSON, or TXT instead.`,
      ],
    };
  }
}

export async function parseImportFile(file: File): Promise<ParsedImportResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return parsePdfFile(file);
  }
  const text = await file.text();
  if (lower.endsWith('.json') || file.type === 'application/json') {
    return parseJsonText(text, `json:${file.name}`);
  }
  return parseCsvOrTxt(text, `${lower.endsWith('.csv') ? 'csv' : 'txt'}:${file.name}`);
}
