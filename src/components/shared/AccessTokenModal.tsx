// Modal for entering the project VOCALIST_API_SECRET access token (never hardcoded in src/).
import React, { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import {
  getApiAccessToken,
  normalizeApiAccessToken,
  verifyApiAccessToken,
} from '../../lib/apiClient';

export const AccessTokenModal: React.FC = () => {
  const { tokenModalOpen, tokenError, closeTokenModal, saveToken } = useStudio();
  const [value, setValue] = useState('');
  const [remember, setRemember] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    if (tokenModalOpen) {
      setValue(getApiAccessToken());
      setInlineError(tokenError);
    }
  }, [tokenModalOpen, tokenError]);

  if (!tokenModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying) return;
    const normalized = normalizeApiAccessToken(value);
    if (!normalized) {
      setInlineError('Please paste VOCALIST_API_SECRET (without quotes).');
      return;
    }

    setVerifying(true);
    setInlineError(null);
    const check = await verifyApiAccessToken(normalized);
    setVerifying(false);

    if (!check.ok) {
      const prefix = check.status > 0 ? `HTTP ${check.status}: ` : '';
      setInlineError(
        `${prefix}${check.error || 'Token verification failed.'}`,
      );
      return;
    }

    saveToken(normalized, remember);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-[20px] border border-[#1F2937] bg-[#111827] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#8B5CF6]/15 text-[#8B5CF6]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F9FAFB]">Studio Access Token</h2>
              <p className="text-xs text-[#9CA3AF]">Required for writes, imports &amp; AI grading</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeTokenModal}
            className="rounded-[10px] p-1.5 text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[#9CA3AF]">
          Your frontend Supabase <code className="text-[#06B6D4]">anon</code> key is read-only under
          RLS. All writes and Gemini calls go through Vercel <code className="text-[#06B6D4]">/api/*</code>{' '}
          routes guarded by <code className="text-[#F9FAFB]">VOCALIST_API_SECRET</code>. Paste the
          raw value below (surrounding quotes are automatically stripped).
        </p>

        {inlineError && (
          <div className="mt-4 flex items-start gap-2 rounded-[12px] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{inlineError}</span>
          </div>
        )}

        <form className="mt-4 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          <input
            type="password"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (inlineError) setInlineError(null);
            }}
            placeholder="Paste VOCALIST_API_SECRET..."
            className="w-full rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3.5 py-2.5 text-sm text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
          />

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#9CA3AF]">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="rounded border-[#374151] bg-[#0B0F19] accent-[#8B5CF6]"
            />
            Remember in this browser (localStorage)
          </label>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={verifying}
              onClick={() => saveToken('', false)}
              className="rounded-[10px] border border-[#1F2937] px-3 py-2 text-xs text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white disabled:opacity-50"
            >
              Clear
            </button>
            <button
              type="submit"
              disabled={verifying}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-50"
            >
              {verifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {verifying ? 'Verifying...' : 'Verify & Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
