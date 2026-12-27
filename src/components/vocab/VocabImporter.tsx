// Web vocabulary importer supporting PDF (with scanned fallback warning), JSON, CSV, and TXT.
import React, { useState } from 'react';
import { AlertTriangle, FileUp, Loader2, Upload, X } from 'lucide-react';
import type { ImportVocabCandidate } from '../../types';
import { parseCsvOrTxt, parseImportFile, parseJsonText } from '../../lib/fileImport';
import { ApiError, importVocabBatch } from '../../lib/apiClient';
import { useStudio } from '../../context/StudioContext';

interface VocabImporterProps {
  onClose: () => void;
  onImported: () => Promise<void>;
}

export const VocabImporter: React.FC<VocabImporterProps> = ({ onClose, onImported }) => {
  const { openTokenModal, showToast } = useStudio();
  const [items, setItems] = useState<ImportVocabCandidate[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [rawPreview, setRawPreview] = useState<string>('');
  const [manualText, setManualText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('web_import');
  const [parsing, setParsing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setSourceLabel(file.name);
    const result = await parseImportFile(file);
    setItems(result.items);
    setWarnings(result.warnings);
    setRawPreview(result.rawPreview || '');
    setParsing(false);
  };

  const handleParsePaste = () => {
    const trimmed = manualText.trim();
    if (!trimmed) return;
    const result = trimmed.startsWith('[') || trimmed.startsWith('{')
      ? parseJsonText(trimmed, 'manual_paste_json')
      : parseCsvOrTxt(trimmed, 'manual_paste_txt');
    setItems(result.items);
    setWarnings(result.warnings);
    setRawPreview('');
    setSourceLabel('manual_paste');
  };

  const handleUpload = async () => {
    if (items.length === 0) return;
    setUploading(true);
    setUploadError(null);
    try {
      const res = await importVocabBatch(items, sourceLabel);
      showToast(res.message, 'ok');
      await onImported();
      onClose();
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Import failed.';
      const statusPrefix = err instanceof ApiError ? `HTTP ${err.status}: ` : '';
      const displayMessage = `${statusPrefix}${rawMessage}`;
      setUploadError(displayMessage);
      if (err instanceof ApiError && err.status === 401) {
        openTokenModal(displayMessage);
      }
      showToast(displayMessage, 'err');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-[20px] border border-[#1F2937] bg-[#111827] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <FileUp className="h-5 w-5 text-[#8B5CF6]" />
            <h2 className="text-base font-semibold text-[#F9FAFB]">Import Vocabulary</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] p-1.5 text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white"
            aria-label="Close importer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* File upload */}
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-[#374151] bg-[#0B0F19] p-6 text-center hover:border-[#8B5CF6] transition-colors">
          {parsing ? (
            <Loader2 className="h-6 w-6 animate-spin text-[#8B5CF6]" />
          ) : (
            <Upload className="h-6 w-6 text-[#8B5CF6]" />
          )}
          <span className="text-xs font-medium text-[#F9FAFB]">
            Upload PDF, JSON, CSV, or TXT file
          </span>
          <span className="text-[11px] text-[#9CA3AF]">
            Format: <code>word, meaning_vi, /ipa/, context, pos</code> or JSON array.
            Leading bullets, numbers, stray dashes &amp; extra spaces are stripped automatically (hyphenated words like <code>well-known</code> are preserved).
          </span>
          <input
            type="file"
            accept=".pdf,.json,.csv,.txt,application/pdf,application/json,text/csv,text/plain"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </label>

        {/* Paste fallback */}
        <div className="mt-4 space-y-2">
          <label className="text-xs font-medium text-[#9CA3AF]">Or paste JSON / CSV / TXT lines:</label>
          <textarea
            rows={4}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder={'resilient | /rɪˈzɪl.jənt/ | kiên cường, bền bỉ | She stayed resilient under pressure. | adj'}
            className="w-full rounded-[10px] border border-[#1F2937] bg-[#0B0F19] p-3 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleParsePaste}
            className="rounded-[10px] border border-[#1F2937] bg-[#1F2937] px-3.5 py-1.5 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
          >
            Parse Pasted Text
          </button>
        </div>

        {/* Warnings (including scanned PDF fallback notice) */}
        {warnings.length > 0 && (
          <div className="mt-4 space-y-1.5 rounded-[14px] border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            {warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {rawPreview && (
          <div className="mt-3">
            <p className="text-[11px] text-[#9CA3AF] mb-1">Extracted PDF raw text preview:</p>
            <pre className="max-h-28 overflow-auto rounded-[10px] border border-[#1F2937] bg-[#0B0F19] p-2.5 text-[11px] text-[#9CA3AF] whitespace-pre-wrap">
              {rawPreview}
            </pre>
          </div>
        )}

        {/* Parsed candidates preview */}
        {items.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold text-[#10B981] mb-2">
              Ready to import: {items.length} word(s)
            </p>
            <div className="max-h-44 overflow-y-auto rounded-[14px] border border-[#1F2937] bg-[#0B0F19] divide-y divide-[#1F2937]">
              {items.slice(0, 30).map((it, idx) => (
                <div key={`${it.word}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#F9FAFB]">{it.word}</span>
                    {it.ipa && <span className="ml-2 text-[#06B6D4]">{it.ipa}</span>}
                  </div>
                  <span className="truncate text-[#9CA3AF] max-w-[50%]">{it.meaning_vi}</span>
                </div>
              ))}
              {items.length > 30 && (
                <div className="px-3 py-2 text-[11px] text-[#9CA3AF]">
                  ...and {items.length - 30} more word(s)
                </div>
              )}
            </div>
          </div>
        )}

        {uploadError && (
          <div className="mt-4 flex items-start gap-2 rounded-[14px] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] border border-[#1F2937] px-4 py-2 text-xs text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={items.length === 0 || uploading}
            onClick={() => void handleUpload()}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-40"
          >
            {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Upload to Supabase
          </button>
        </div>
      </div>
    </div>
  );
};
