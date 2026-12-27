// Displays strict, candid Gemini multimodal audio grading feedback + TTS fix examples.
import React from 'react';
import { AlertCircle, Info, Volume2 } from 'lucide-react';
import type { SpeakingFeedback } from '../../types';
import { speakUsEnglish } from '../../lib/speech';
import { normalizeSpeakingFeedbackVi } from '../../lib/feedbackVi';

function scoreTone(score: number): string {
  if (score >= 80) return 'text-[#10B981] border-[#10B981]/40 bg-[#10B981]/10';
  if (score >= 60) return 'text-[#06B6D4] border-[#06B6D4]/40 bg-[#06B6D4]/10';
  return 'text-amber-300 border-amber-500/40 bg-amber-500/10';
}

export const FeedbackPanel: React.FC<{ feedback: SpeakingFeedback }> = ({ feedback: rawFeedback }) => {
  const feedback = normalizeSpeakingFeedbackVi(rawFeedback);
  return (
    <div className="space-y-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
      {/* Honest scores row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Tổng thể', val: Math.round(feedback.overall_score ?? 0) },
          { label: 'Phát âm', val: Math.round(feedback.pronunciation_score ?? 0) },
          { label: 'Ngữ điệu', val: Math.round(feedback.intonation_score ?? 0) },
        ].map(({ label, val }) => (
          <div key={label} className={`rounded-[14px] border p-3 text-center ${scoreTone(val)}`}>
            <p className="text-[11px] opacity-80">{label}</p>
            <p className="text-2xl font-bold tabular-nums">{val}</p>
          </div>
        ))}
      </div>

      {feedback.transcript && (
        <div className="rounded-[12px] border border-[#1F2937] bg-[#0B0F19] p-3">
          <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF]">Lời bạn thực tế đã nói</p>
          <p className="mt-1 text-xs text-[#F9FAFB]">&ldquo;{feedback.transcript}&rdquo;</p>
        </div>
      )}

      {/* Honest critique */}
      <div className="rounded-[12px] border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100 space-y-1.5">
        <div className="flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-200">Nhận xét thẳng thắn</p>
            <p className="leading-relaxed whitespace-pre-wrap">
              {feedback.honest_critique || feedback.summary || 'Chưa có nhận xét chi tiết cho bản ghi này.'}
            </p>
            {feedback.summary &&
              feedback.honest_critique &&
              feedback.summary.trim() !== feedback.honest_critique.trim() && (
                <p className="text-[11px] text-amber-100/85 leading-relaxed whitespace-pre-wrap">
                  <strong className="text-amber-200">Tóm tắt:</strong> {feedback.summary}
                </p>
              )}
          </div>
        </div>
      </div>

      {/* Strengths & Improvements */}
      {((feedback.strengths?.length ?? 0) > 0 || (feedback.improvements?.length ?? 0) > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {feedback.strengths && feedback.strengths.length > 0 && (
            <div className="rounded-[12px] border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs text-[#D1FAE5]">
              <p className="font-semibold text-[#6EE7B7] mb-1.5">Điểm mạnh thực tế</p>
              <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                {feedback.strengths.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {feedback.improvements && feedback.improvements.length > 0 && (
            <div className="rounded-[12px] border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-100">
              <p className="font-semibold text-rose-300 mb-1.5">Điểm cần cải thiện</p>
              <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                {feedback.improvements.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Grammar & phrasing notes */}
      {feedback.grammar_notes && feedback.grammar_notes.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-[#F9FAFB] mb-1.5">Ghi chú ngữ pháp &amp; diễn đạt</p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-[#CBD5E1] leading-relaxed">
            {feedback.grammar_notes.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Pronunciation issues */}
      {feedback.pronunciation_issues?.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-[#F9FAFB] mb-2">Lỗi phát âm cụ thể</p>
          <div className="space-y-2">
            {feedback.pronunciation_issues.map((issue, i) => (
              <div
                key={i}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#10B981]">{issue.target}</span>
                  <span className="mx-2 text-[#9CA3AF]">→ nghe thành</span>
                  <span className="font-semibold text-rose-300">{issue.heard_as}</span>
                  <p className="mt-0.5 text-[11px] text-[#9CA3AF]">{issue.tip}</p>
                </div>
                <button
                  type="button"
                  onClick={() => speakUsEnglish(issue.target, { rate: 0.8 })}
                  className="rounded-[8px] border border-[#1F2937] p-1.5 text-[#06B6D4] hover:border-[#8B5CF6]"
                  aria-label={`Nghe ${issue.target}`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stress & intonation cues */}
      {feedback.stress_and_intonation?.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-[#F9FAFB] mb-1.5">Trọng âm &amp; Ngữ điệu</p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-[#9CA3AF]">
            {feedback.stress_and_intonation.map((cue, i) => (
              <li key={i}>{cue}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Fix examples with TTS replay */}
      {feedback.fix_examples?.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-[#F9FAFB] mb-2">Câu mẫu đã sửa (US English TTS)</p>
          <div className="space-y-2">
            {feedback.fix_examples.map((ex, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3 py-2 text-xs text-[#F9FAFB]"
              >
                <span>{ex}</span>
                <button
                  type="button"
                  onClick={() => speakUsEnglish(ex, { rate: 0.9 })}
                  className="shrink-0 inline-flex items-center gap-1 rounded-[8px] bg-[#1F2937] px-2.5 py-1 text-[11px] text-[#06B6D4] hover:bg-[#8B5CF6] hover:text-white"
                >
                  <Volume2 className="h-3 w-3" /> Nghe
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {feedback.next_drill && (
        <div className="rounded-[10px] border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 px-3 py-2 text-xs text-[#DDD6FE]">
          <strong>Bài tập nhanh 30s tiếp theo:</strong> {feedback.next_drill}
        </div>
      )}

      {/* Honest limitation note per spec */}
      <div className="flex items-start gap-1.5 text-[11px] text-[#9CA3AF]">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#06B6D4]" />
        <span>
          Câu mẫu phát trực tiếp bằng Web Speech API (en-US) của trình duyệt. Xuất file MP3 chưa khả
          dụng khi không kết nối API TTS ngoài.
        </span>
      </div>
    </div>
  );
};
