// Vietnamese full-feedback history drawer/modal.
// Displays complete untruncated Vietnamese feedback from speaking_dialogues and review_history
// with server-side delete/clear support (strict RLS safe via /api/history/delete).
import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  History,
  Languages,
  Loader2,
  Mic,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { ExerciseType, ReviewHistoryRow, SpeakingDialogueRow, SpeakingFeedback } from '../../types';
import { ApiError, callDialogueApi, deleteHistoryRecord } from '../../lib/apiClient';
import {
  isLikelyEnglishText,
  isSpeakingFeedbackMostlyEnglish,
  localizeSpeakingTitleVi,
  normalizeSpeakingFeedbackVi,
  translateStaticFeedbackVi,
} from '../../lib/feedbackVi';
import { useStudio } from '../../context/StudioContext';
import { FeedbackPanel } from '../speaking/FeedbackPanel';

type HistoryTab = 'speaking' | 'vocab';

interface FeedbackHistoryDrawerProps {
  open: boolean;
  initialTab?: HistoryTab;
  initialSpeakingId?: string | null;
  onClose: () => void;
}

const EXERCISE_LABELS: Record<ExerciseType, string> = {
  gate: 'Cổng ôn bắt buộc',
  audio: 'Nghe → Gõ từ',
  meaning: 'Nghĩa → Gõ từ',
  ipa: 'IPA → Gõ từ',
  partial: 'Điền khuyết chữ cái',
  context: 'Ngữ cảnh → Gõ từ',
  cloze: 'Điền từ vào câu',
};

function formatTimestampVi(iso: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getSpeakingBadge(row: SpeakingDialogueRow): string {
  const fb = row.ai_feedback;
  if (fb?.record_type === 'consolidated') return 'Tổng hợp 2 vòng';
  if (fb?.round_label) return localizeSpeakingTitleVi(fb.round_label);
  return row.mode === 'topic_qa' ? 'Hỏi đáp chủ đề' : 'Shadowing & Roleplay';
}

function hasRichScores(fb?: SpeakingFeedback | null): boolean {
  return Boolean(
    fb &&
      (typeof fb.overall_score === 'number' ||
        typeof fb.pronunciation_score === 'number' ||
        typeof fb.intonation_score === 'number'),
  );
}

export const FeedbackHistoryDrawer: React.FC<FeedbackHistoryDrawerProps> = ({
  open,
  initialTab = 'speaking',
  initialSpeakingId = null,
  onClose,
}) => {
  const { snapshot, refresh, openTokenModal, showToast } = useStudio();
  const [tab, setTab] = useState<HistoryTab>(initialTab);
  const [selectedSpeakingId, setSelectedSpeakingId] = useState<string | null>(initialSpeakingId);
  const [selectedVocabId, setSelectedVocabId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<HistoryTab | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const speakingRows = snapshot?.speakingDialogues ?? [];
  const vocabRows = snapshot?.reviewHistory ?? [];

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setConfirmClearAll(null);
    setActionError(null);
    setSelectedSpeakingId(initialSpeakingId ?? snapshot?.speakingDialogues?.[0]?.id ?? null);
    setSelectedVocabId(snapshot?.reviewHistory?.[0]?.id ?? null);
    // Reset only when opening the drawer or when the caller explicitly passes a new target record/tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialSpeakingId]);

  if (!open) return null;

  const activeSpeaking: SpeakingDialogueRow | null =
    speakingRows.find((r) => r.id === selectedSpeakingId) ?? speakingRows[0] ?? null;
  const activeVocab: ReviewHistoryRow | null =
    vocabRows.find((r) => r.id === selectedVocabId) ?? vocabRows[0] ?? null;

  const handleDelete = async (
    target: 'speaking' | 'vocab' | 'all_speaking' | 'all_vocab',
    id?: string,
  ) => {
    const key = id ? `${target}-${id}` : target;
    setBusyKey(key);
    setActionError(null);
    try {
      await deleteHistoryRecord({ target, id });
      setConfirmClearAll(null);
      if (target === 'speaking' && id === selectedSpeakingId) setSelectedSpeakingId(null);
      if (target === 'vocab' && id === selectedVocabId) setSelectedVocabId(null);
      await refresh();
      showToast(
        target.startsWith('all_')
          ? 'Đã xóa toàn bộ lịch sử nhận xét đã chọn.'
          : 'Đã xóa bản ghi nhận xét.',
        'ok',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể xóa lịch sử nhận xét.';
      setActionError(err instanceof ApiError ? `HTTP ${err.status}: ${msg}` : msg);
      if (err instanceof ApiError && err.status === 401) openTokenModal(msg);
      showToast(msg, 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTranslateRecord = async (targetTable: 'speaking' | 'vocab', recordId: string) => {
    const key = `translate-${targetTable}-${recordId}`;
    setBusyKey(key);
    setActionError(null);
    try {
      await callDialogueApi({ action: 'translate_feedback', targetTable, recordId });
      await refresh();
      showToast('Đã dịch bản ghi nhận xét sang tiếng Việt và lưu lại vào Supabase.', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể dịch bản ghi sang tiếng Việt.';
      setActionError(err instanceof ApiError ? `HTTP ${err.status}: ${msg}` : msg);
      if (err instanceof ApiError && err.status === 401) openTokenModal(msg);
      showToast(msg, 'err');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-sm">
      <div className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-[22px] border border-[#1F2937] bg-[#0B0F19] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F2937] bg-[#111827] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[12px] bg-[#8B5CF6]/15 text-[#8B5CF6]">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#F9FAFB]">Lịch sử nhận xét đầy đủ</h2>
              <p className="text-[11px] text-[#9CA3AF]">
                Xem lại toàn bộ phản hồi tiếng Việt, lời thoại, điểm số và ghi chú chi tiết từ Supabase
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('speaking');
                  setConfirmClearAll(null);
                  setActionError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'speaking' ? 'bg-[#8B5CF6] text-white' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Mic className="h-3.5 w-3.5" /> Luyện nói ({speakingRows.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('vocab');
                  setConfirmClearAll(null);
                  setActionError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'vocab' ? 'bg-[#8B5CF6] text-white' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" /> Từ vựng ({vocabRows.length})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-[10px] border border-[#1F2937] p-2 text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white"
              aria-label="Đóng lịch sử nhận xét"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Inline API error banner */}
        {actionError && (
          <div className="mx-5 mt-3 flex items-center justify-between gap-2 rounded-[12px] border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="rounded-[6px] border border-rose-400/30 px-2 py-0.5 text-[11px]"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
          {/* Left list */}
          <div className="flex flex-col border-b border-[#1F2937] bg-[#111827]/60 lg:col-span-4 lg:border-b-0 lg:border-r overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-[#1F2937] px-4 py-2.5">
              <span className="text-[11px] font-semibold text-[#9CA3AF]">
                {tab === 'speaking'
                  ? `Danh sách phiên nói (${speakingRows.length})`
                  : `Danh sách lượt kiểm tra (${vocabRows.length})`}
              </span>

              {((tab === 'speaking' && speakingRows.length > 0) ||
                (tab === 'vocab' && vocabRows.length > 0)) && (
                confirmClearAll === tab ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void handleDelete(tab === 'speaking' ? 'all_speaking' : 'all_vocab')
                      }
                      className="rounded-[6px] bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                    >
                      Xác nhận xóa hết
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(null)}
                      className="rounded-[6px] border border-[#1F2937] px-2 py-1 text-[10px] text-[#9CA3AF] hover:text-white"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(tab)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-rose-500/30 px-2 py-1 text-[10px] font-medium text-rose-300 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3 w-3" /> Xóa tất cả
                  </button>
                )
              )}
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3 max-h-[30dvh] lg:max-h-none">
              {tab === 'speaking' ? (
                speakingRows.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#9CA3AF]">
                    Chưa có lịch sử nhận xét luyện nói nào được lưu.
                  </p>
                ) : (
                  speakingRows.map((row) => {
                    const isSelected = activeSpeaking?.id === row.id;
                    const badge = getSpeakingBadge(row);
                    const score =
                      row.overall_score !== null
                        ? Math.round(row.overall_score)
                        : row.ai_feedback?.consolidated_scores?.overall ?? null;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => setSelectedSpeakingId(row.id)}
                        className={`w-full rounded-[12px] border p-3 text-left transition-colors ${
                          isSelected
                            ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[#F9FAFB]'
                            : 'border-[#1F2937] bg-[#0B0F19] text-[#9CA3AF] hover:border-[#374151] hover:text-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#F9FAFB] leading-snug">
                            {localizeSpeakingTitleVi(row.title)}
                          </span>
                          {score !== null ? (
                            <span className="shrink-0 rounded-full bg-[#8B5CF6]/20 px-2 py-0.5 text-[10px] font-bold text-[#C4B5FD]">
                              {score}
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-semibold text-[#6EE7B7]">
                              Xong
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-[#9CA3AF]">
                          <span className="rounded bg-[#1F2937] px-1.5 py-0.5 text-[#06B6D4]">
                            {badge}
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-2.5 w-2.5" />
                            {formatTimestampVi(row.created_at)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )
              ) : vocabRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#9CA3AF]">
                  Chưa có lịch sử kiểm tra từ vựng nào được lưu.
                </p>
              ) : (
                vocabRows.map((row) => {
                  const isSelected = activeVocab?.id === row.id;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setSelectedVocabId(row.id)}
                      className={`w-full rounded-[12px] border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[#F9FAFB]'
                          : 'border-[#1F2937] bg-[#0B0F19] text-[#9CA3AF] hover:border-[#374151] hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#F9FAFB]">{row.word}</span>
                        {row.is_correct ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-[#9CA3AF]">
                        <span>{EXERCISE_LABELS[row.exercise_type] || row.exercise_type}</span>
                        <span className="tabular-nums">{formatTimestampVi(row.created_at)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right full detail panel */}
          <div className="flex-1 overflow-y-auto p-5 lg:col-span-8 space-y-4">
            {tab === 'speaking' ? (
              !activeSpeaking ? (
                <div className="flex h-full min-h-[200px] items-center justify-center text-xs text-[#9CA3AF]">
                  Chọn một phiên luyện nói bên trái để xem toàn bộ nhận xét tiếng Việt.
                </div>
              ) : (
                <SpeakingDetailView
                  row={activeSpeaking}
                  deleting={busyKey === `speaking-${activeSpeaking.id}`}
                  translating={busyKey === `translate-speaking-${activeSpeaking.id}`}
                  onTranslate={() => void handleTranslateRecord('speaking', activeSpeaking.id)}
                  onDelete={() => void handleDelete('speaking', activeSpeaking.id)}
                />
              )
            ) : !activeVocab ? (
              <div className="flex h-full min-h-[200px] items-center justify-center text-xs text-[#9CA3AF]">
                Chọn một lượt kiểm tra từ vựng bên trái để xem nhận xét đầy đủ.
              </div>
            ) : (
              <VocabDetailView
                row={activeVocab}
                deleting={busyKey === `vocab-${activeVocab.id}`}
                translating={busyKey === `translate-vocab-${activeVocab.id}`}
                onTranslate={() => void handleTranslateRecord('vocab', activeVocab.id)}
                onDelete={() => void handleDelete('vocab', activeVocab.id)}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const SpeakingDetailView: React.FC<{
  row: SpeakingDialogueRow;
  deleting: boolean;
  translating: boolean;
  onTranslate: () => void;
  onDelete: () => void;
}> = ({ row, deleting, translating, onTranslate, onDelete }) => {
  const fb = normalizeSpeakingFeedbackVi(row.ai_feedback);
  const isConsolidated = fb.record_type === 'consolidated';
  const legacyEnglish = isSpeakingFeedbackMostlyEnglish(fb);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-[16px] border border-[#1F2937] bg-[#111827] p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#67E8F9]">
              {getSpeakingBadge(row)}
            </span>
            <span className="text-[11px] text-[#9CA3AF] tabular-nums">
              {formatTimestampVi(row.created_at)}
            </span>
          </div>
          <h3 className="text-base font-bold text-[#F9FAFB]">{localizeSpeakingTitleVi(row.title)}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {legacyEnglish && (
            <button
              type="button"
              disabled={translating}
              onClick={onTranslate}
              className="inline-flex items-center gap-1 rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-3 py-1.5 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/25 disabled:opacity-50"
            >
              {translating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Languages className="h-3.5 w-3.5" />
              )}
              Dịch sang tiếng Việt
            </button>
          )}
          <button
            type="button"
            disabled={deleting}
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
          >
            {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Xóa bản ghi
          </button>
        </div>
      </div>

      {legacyEnglish && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <span>
            Bản ghi cũ này được lưu trước khi chuyển sang chấm điểm tiếng Việt. Nhấn{' '}
            <strong>Dịch sang tiếng Việt</strong> để chuyển toàn bộ nhận xét và lưu lại vào Supabase.
          </span>
        </div>
      )}

      {/* Full prompt & dialogue context */}
      {(row.prompt_text || fb.dialogue_context || fb.turn_cue) && (
        <div className="space-y-2.5 rounded-[14px] border border-[#1F2937] bg-[#111827] p-4 text-xs">
          {fb.turn_cue && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
                Gợi ý lượt nói (Những thứ cần phải nói)
              </p>
              <p className="mt-1 text-amber-100 whitespace-pre-wrap leading-relaxed">{fb.turn_cue}</p>
            </div>
          )}
          {row.prompt_text && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF] font-semibold">
                Câu hỏi / Yêu cầu
              </p>
              <p className="mt-1 text-[#F9FAFB] whitespace-pre-wrap leading-relaxed">{row.prompt_text}</p>
            </div>
          )}
          {fb.dialogue_context && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF] font-semibold">
                Ngữ cảnh hội thoại đầy đủ
              </p>
              <pre className="mt-1 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] p-3 font-sans text-xs text-[#CBD5E1] whitespace-pre-wrap leading-relaxed">
                {fb.dialogue_context}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Consolidated 2-round review */}
      {isConsolidated ? (
        <div className="space-y-4">
          {fb.consolidated_scores && (
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Điểm tổng hợp', val: fb.consolidated_scores.overall },
                { label: 'Phát âm TB', val: fb.consolidated_scores.pronunciation },
                { label: 'Ngữ điệu TB', val: fb.consolidated_scores.intonation },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-[14px] border border-[#1F2937] bg-[#111827] p-3 text-center"
                >
                  <p className="text-[11px] text-[#9CA3AF]">{s.label}</p>
                  <p className="mt-0.5 text-2xl font-bold tabular-nums text-[#F9FAFB]">{s.val}</p>
                </div>
              ))}
            </div>
          )}

          {fb.summary && (
            <div className="rounded-[12px] border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 p-3.5 text-xs text-[#EDE9FE] leading-relaxed whitespace-pre-wrap">
              <p className="font-semibold text-[#C4B5FD] mb-1">Nhận xét tổng hợp cả 2 vòng</p>
              {fb.summary}
            </div>
          )}

          {fb.round_2_ai_reply && (
            <div className="rounded-[12px] border border-[#06B6D4]/30 bg-[#0B0F19] p-3.5 text-xs space-y-1">
              <p className="font-semibold text-[#67E8F9]">Câu trả lời của AI ở Round 2</p>
              <p className="text-[#F9FAFB] whitespace-pre-wrap">&ldquo;{fb.round_2_ai_reply}&rdquo;</p>
              {fb.round_2_transcript && (
                <p className="text-[11px] text-[#9CA3AF]">
                  Câu hỏi bạn đã nói: &ldquo;{fb.round_2_transcript}&rdquo;
                </p>
              )}
            </div>
          )}

          {fb.round_1_feedback && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-[#06B6D4]">Chi tiết Round 1 (AI hỏi → Bạn trả lời)</h4>
              <FeedbackPanel feedback={fb.round_1_feedback} />
            </div>
          )}

          {fb.round_2_feedback && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-[#8B5CF6]">Chi tiết Round 2 (Bạn hỏi → AI trả lời)</h4>
              <FeedbackPanel feedback={fb.round_2_feedback} />
            </div>
          )}
        </div>
      ) : hasRichScores(fb) ? (
        <FeedbackPanel
          feedback={{
            ...fb,
            transcript: fb.transcript || row.user_transcript,
            overall_score: fb.overall_score ?? row.overall_score ?? 0,
            pronunciation_score: fb.pronunciation_score ?? row.pronunciation_score ?? 0,
            intonation_score: fb.intonation_score ?? row.intonation_score ?? 0,
          }}
        />
      ) : (
        <div className="space-y-3 rounded-[14px] border border-[#1F2937] bg-[#111827] p-4 text-xs">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF] font-semibold">
              Ghi chép / Nội dung người học
            </p>
            <p className="mt-1 text-[#F9FAFB] whitespace-pre-wrap leading-relaxed">
              {translateStaticFeedbackVi(row.user_transcript) || 'Không có lời thoại được lưu.'}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF] font-semibold">
              Nhận xét đã lưu
            </p>
            <p className="mt-1 text-[#CBD5E1] whitespace-pre-wrap leading-relaxed">
              {fb.honest_critique || fb.summary || 'Phiên học đã được đánh dấu hoàn thành (chưa có chấm điểm chi tiết).'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

const VocabDetailView: React.FC<{
  row: ReviewHistoryRow;
  deleting: boolean;
  translating: boolean;
  onTranslate: () => void;
  onDelete: () => void;
}> = ({ row, deleting, translating, onTranslate, onDelete }) => {
  const formattedFeedback = translateStaticFeedbackVi(row.feedback);
  const stillEnglish = isLikelyEnglishText(formattedFeedback);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-[16px] border border-[#1F2937] bg-[#111827] p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                row.is_correct
                  ? 'border-[#10B981]/40 bg-[#10B981]/15 text-[#6EE7B7]'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              }`}
            >
              {row.is_correct ? 'Chính xác' : 'Chưa đúng'}
            </span>
            <span className="rounded bg-[#1F2937] px-2 py-0.5 text-[10px] text-[#06B6D4]">
              {EXERCISE_LABELS[row.exercise_type] || row.exercise_type}
            </span>
            <span className="text-[11px] text-[#9CA3AF] tabular-nums">
              {formatTimestampVi(row.created_at)}
            </span>
          </div>
          <h3 className="text-lg font-bold text-[#F9FAFB]">{row.word}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stillEnglish && (
            <button
              type="button"
              disabled={translating}
              onClick={onTranslate}
              className="inline-flex items-center gap-1 rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-3 py-1.5 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/25 disabled:opacity-50"
            >
              {translating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Languages className="h-3.5 w-3.5" />
              )}
              Dịch sang tiếng Việt
            </button>
          )}
          <button
            type="button"
            disabled={deleting}
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
          >
            {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Xóa bản ghi
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-[12px] border border-[#1F2937] bg-[#111827] p-4 text-xs">
          <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF] font-semibold">
            Câu trả lời của bạn
          </p>
          <p className="mt-1.5 text-sm font-semibold text-[#F9FAFB] break-words">
            {row.user_answer || '(Để trống)'}
          </p>
        </div>
        <div className="rounded-[12px] border border-[#1F2937] bg-[#111827] p-4 text-xs">
          <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF] font-semibold">
            Đáp án chuẩn
          </p>
          <p className="mt-1.5 text-sm font-semibold text-[#10B981] break-words">
            {row.expected_answer || row.word}
          </p>
        </div>
      </div>

      <div className="rounded-[14px] border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100 space-y-1.5">
        <p className="font-semibold text-amber-200">Nhận xét &amp; cách sửa đầy đủ</p>
        <p className="leading-relaxed whitespace-pre-wrap">
          {formattedFeedback || 'Không có ghi chú nhận xét bổ sung cho lượt kiểm tra này.'}
        </p>
        <p className="pt-1 text-[10px] text-amber-200/70">Mã phiên: {row.session_id}</p>
      </div>
    </div>
  );
};
