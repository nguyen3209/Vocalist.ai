// Speaking Studio (/speaking):
// Mode 1: Pre-session cues -> explicit "Sẵn sàng" gate -> 2-Round Voice Roleplay (deferred review).
// Mode 2: Topic Q&A (~5 real-world questions) + audio grading + "Understood" completion.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  History,
  Loader2,
  MessageSquare,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import type { SpeakingFeedback, TopicQuestion } from '../../types';
import { speakUsEnglish, stopSpeaking } from '../../lib/speech';
import { ApiError, callDialogueApi, gradeSpeakingAudio } from '../../lib/apiClient';
import { buildRoleplayPlan, parseDialogueWithCues } from '../../lib/dialogueCues';
import { useStudio } from '../../context/StudioContext';
import { AudioRecorderCard } from './AudioRecorderCard';
import { FeedbackPanel } from './FeedbackPanel';
import { VoiceClipRecorder, type RecordedVoiceClip } from './VoiceClipRecorder';
import { FeedbackHistoryDrawer } from '../shared/FeedbackHistoryDrawer';
import { localizeSpeakingTitleVi, normalizeSpeakingFeedbackVi, translateStaticFeedbackVi } from '../../lib/feedbackVi';

type SpeakingMode = 'shadowing' | 'topic_qa';
type RoleplayPhase = 'prep' | 'round1' | 'round2' | 'review';

const DEFAULT_DIALOGUE = `A: Hey, do you have a minute to go over the project timeline?
B: Sure, I just wrapped up the draft report this morning.
A: Great. Are we still on track for Friday's release?
B: Honestly, the API tests need one more day, so Saturday morning is safer.`;

const PHASE_STEPS: Array<{ key: RoleplayPhase; label: string }> = [
  { key: 'prep', label: '1. Chuẩn bị & Nghe' },
  { key: 'round1', label: '2. Round 1: AI hỏi' },
  { key: 'round2', label: '3. Round 2: Bạn hỏi' },
  { key: 'review', label: '4. Tổng kết & Đánh giá' },
];

export const SpeakingStudioPage: React.FC = () => {
  const { snapshot, openTokenModal, showToast, refresh } = useStudio();
  const [mode, setMode] = useState<SpeakingMode>('shadowing');

  // Mode 1: Shadowing & 2-Round Voice Roleplay state machine
  const [dialogue, setDialogue] = useState(DEFAULT_DIALOGUE);
  const [speed, setSpeed] = useState(0.95);
  const [phase, setPhase] = useState<RoleplayPhase>('prep');
  const [ttsHint, setTtsHint] = useState<string | null>(null);

  // Round 1 (AI asks -> user records voice answer)
  const [round1Clip, setRound1Clip] = useState<RecordedVoiceClip | null>(null);

  // Round 2 (User asks by voice -> AI answers following dialogue form; NO feedback yet)
  const [round2Clip, setRound2Clip] = useState<RecordedVoiceClip | null>(null);
  const [round2Busy, setRound2Busy] = useState(false);
  const [round2Error, setRound2Error] = useState<string | null>(null);
  const [round2Transcript, setRound2Transcript] = useState<string>('');
  const [round2AiReply, setRound2AiReply] = useState<string>('');

  // Consolidated review state (deferred until BOTH rounds finish)
  const [gradingBusy, setGradingBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [round1Feedback, setRound1Feedback] = useState<SpeakingFeedback | null>(null);
  const [round2Feedback, setRound2Feedback] = useState<SpeakingFeedback | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySelectedId, setHistorySelectedId] = useState<string | null>(null);

  const hasSpokenRound1Ref = useRef(false);
  const savedConsolidatedRef = useRef(false);

  // Mode 2: Topic Q&A state
  const [topic, setTopic] = useState('');
  const [topicBusy, setTopicBusy] = useState(false);
  const [questions, setQuestions] = useState<TopicQuestion[]>([]);
  const [activeQ, setActiveQ] = useState(0);
  const [qaFeedback, setQaFeedback] = useState<SpeakingFeedback | null>(null);
  const [markingDone, setMarkingDone] = useState(false);

  const parsedTurns = useMemo(() => parseDialogueWithCues(dialogue), [dialogue]);
  const roleplayPlan = useMemo(() => buildRoleplayPlan(parsedTurns), [parsedTurns]);

  const speakLine = (text: string) => {
    setTtsHint(null);
    const started = speakUsEnglish(text, {
      rate: speed,
      onError: () => setTtsHint('Trình duyệt không phát được giọng đọc US English TTS — hãy đọc trực tiếp văn bản bên trên.'),
    });
    if (!started) {
      setTtsHint('Trình duyệt hiện tại không hỗ trợ Web Speech TTS.');
    }
  };

  // Auto-play Round 1 AI question once when entering Round 1
  useEffect(() => {
    if (mode !== 'shadowing' || phase !== 'round1' || !roleplayPlan) {
      hasSpokenRound1Ref.current = false;
      return;
    }
    if (!hasSpokenRound1Ref.current) {
      hasSpokenRound1Ref.current = true;
      speakLine(roleplayPlan.round1QuestionTurn.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, phase, roleplayPlan]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const resetRoleplaySession = (targetPhase: RoleplayPhase = 'prep') => {
    stopSpeaking();
    if (round1Clip?.url) URL.revokeObjectURL(round1Clip.url);
    if (round2Clip?.url) URL.revokeObjectURL(round2Clip.url);
    setRound1Clip(null);
    setRound2Clip(null);
    setRound2Busy(false);
    setRound2Error(null);
    setRound2Transcript('');
    setRound2AiReply('');
    setGradingBusy(false);
    setReviewError(null);
    setRound1Feedback(null);
    setRound2Feedback(null);
    setTtsHint(null);
    hasSpokenRound1Ref.current = false;
    savedConsolidatedRef.current = false;
    setPhase(targetPhase);
  };

  const handleStartReady = () => {
    if (!roleplayPlan) {
      showToast('Hãy nhập hoặc dán ít nhất 1 câu hội thoại trước khi bắt đầu.', 'err');
      return;
    }
    resetRoleplaySession('round1');
  };

  const handleAdvanceToRound2 = () => {
    if (!round1Clip) return;
    stopSpeaking();
    setRound2Error(null);
    setPhase('round2');
  };

  const handleSendRound2Voice = async () => {
    if (!round2Clip || !roleplayPlan || round2Busy) return;
    setRound2Busy(true);
    setRound2Error(null);
    try {
      const res = await callDialogueApi({
        action: 'roleplay_answer_voice',
        dialogue,
        audioBase64: round2Clip.base64,
        mimeType: round2Clip.mimeType,
        referenceReply: roleplayPlan.round2ReferenceReplyTurn.text,
      });
      const reply = (res.aiReply || '').trim() || roleplayPlan.round2ReferenceReplyTurn.text;
      setRound2Transcript((res.transcript || '').trim());
      setRound2AiReply(reply);
      speakLine(reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể gửi câu hỏi giọng nói tới AI.';
      setRound2Error(err instanceof ApiError ? `HTTP ${err.status}: ${msg}` : msg);
      if (err instanceof ApiError && err.status === 401) openTokenModal(msg);
      showToast(msg, 'err');
    } finally {
      setRound2Busy(false);
    }
  };

  const runConsolidatedGrading = async () => {
    if (!round1Clip || !round2Clip || !roleplayPlan || gradingBusy) return;
    setGradingBusy(true);
    setReviewError(null);
    const sessionGroupId = `rp-${Date.now()}`;

    const [r1Res, r2Res] = await Promise.allSettled([
      gradeSpeakingAudio({
        audioBase64: round1Clip.base64,
        mimeType: round1Clip.mimeType,
        mode: 'shadowing_roleplay',
        title: 'Roleplay Round 1 — AI hỏi',
        promptText: roleplayPlan.round1QuestionTurn.text,
        expectedText: roleplayPlan.round1TargetAnswerTurn.text,
        markCompleted: false,
        contextMeta: {
          roundLabel: 'Round 1: AI hỏi',
          dialogueContext: dialogue,
          turnCue: roleplayPlan.round1TargetAnswerTurn.cueSummary,
          sessionGroupId,
        },
      }),
      gradeSpeakingAudio({
        audioBase64: round2Clip.base64,
        mimeType: round2Clip.mimeType,
        mode: 'shadowing_roleplay',
        title: 'Roleplay Round 2 — Bạn hỏi',
        promptText: `Hỏi theo cấu trúc hội thoại: ${roleplayPlan.round2TargetQuestionTurn.cueSummary}`,
        expectedText: roleplayPlan.round2TargetQuestionTurn.text,
        markCompleted: true,
        contextMeta: {
          roundLabel: 'Round 2: Bạn hỏi',
          dialogueContext: dialogue,
          turnCue: roleplayPlan.round2TargetQuestionTurn.cueSummary,
          sessionGroupId,
        },
      }),
    ]);

    const errors: string[] = [];
    let needsAuth = false;
    let r1FeedbackVal: SpeakingFeedback | null = null;
    let r2FeedbackVal: SpeakingFeedback | null = null;

    if (r1Res.status === 'fulfilled') {
      r1FeedbackVal = r1Res.value.feedback;
      setRound1Feedback(r1FeedbackVal);
    } else {
      const err = r1Res.reason;
      errors.push(`Round 1: ${err instanceof Error ? err.message : 'Chấm điểm Round 1 thất bại.'}`);
      if (err instanceof ApiError && err.status === 401) needsAuth = true;
    }

    if (r2Res.status === 'fulfilled') {
      r2FeedbackVal = r2Res.value.feedback;
      setRound2Feedback(r2FeedbackVal);
    } else {
      const err = r2Res.reason;
      errors.push(`Round 2: ${err instanceof Error ? err.message : 'Chấm điểm Round 2 thất bại.'}`);
      if (err instanceof ApiError && err.status === 401) needsAuth = true;
    }

    // Persist a single consolidated 2-round Vietnamese feedback record (without double-counting dashboard avg scores).
    if (r1FeedbackVal && r2FeedbackVal && !savedConsolidatedRef.current) {
      savedConsolidatedRef.current = true;
      const overall = Math.round(((r1FeedbackVal.overall_score ?? 0) + (r2FeedbackVal.overall_score ?? 0)) / 2);
      const pronunciation = Math.round(
        ((r1FeedbackVal.pronunciation_score ?? 0) + (r2FeedbackVal.pronunciation_score ?? 0)) / 2,
      );
      const intonation = Math.round(
        ((r1FeedbackVal.intonation_score ?? 0) + (r2FeedbackVal.intonation_score ?? 0)) / 2,
      );
      try {
        await callDialogueApi({
          action: 'complete_session',
          mode: 'shadowing_roleplay',
          title: 'Tổng hợp Roleplay 2 vòng',
          promptText: dialogue,
          userTranscript: `Round 1: ${r1FeedbackVal.transcript || '(không rõ)'}\nRound 2: ${r2FeedbackVal.transcript || round2Transcript || '(không rõ)'}`,
          aiFeedback: {
            record_type: 'consolidated',
            round_label: 'Tổng hợp 2 vòng',
            session_group_id: sessionGroupId,
            dialogue_context: dialogue,
            consolidated_scores: { overall, pronunciation, intonation },
            summary: `Round 1: ${r1FeedbackVal.summary || r1FeedbackVal.honest_critique || ''}\nRound 2: ${r2FeedbackVal.summary || r2FeedbackVal.honest_critique || ''}`.trim(),
            round_2_transcript: round2Transcript || r2FeedbackVal.transcript || '',
            round_2_ai_reply: round2AiReply,
            round_1_feedback: r1FeedbackVal,
            round_2_feedback: r2FeedbackVal,
          },
        });
      } catch {
        savedConsolidatedRef.current = false;
      }
    }

    if (errors.length > 0) {
      const combined = errors.join(' | ');
      setReviewError(combined);
      if (needsAuth) openTokenModal(combined);
      showToast(combined, 'err');
    } else {
      showToast('Đã hoàn tất chấm điểm tổng hợp cả 2 vòng và lưu vào lịch sử nhận xét.', 'ok');
      void refresh();
    }

    setGradingBusy(false);
  };

  const handleEnterReview = () => {
    if (!round1Clip || !round2Clip || !round2AiReply) return;
    stopSpeaking();
    setPhase('review');
    if (!round1Feedback || !round2Feedback) {
      void runConsolidatedGrading();
    }
  };

  const handleGenerateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || topicBusy) return;
    setTopicBusy(true);
    setQuestions([]);
    setQaFeedback(null);
    setActiveQ(0);
    try {
      const res = await callDialogueApi({
        action: 'topic_questions',
        topic: topic.trim(),
      });
      setQuestions(res.questions ?? []);
      showToast(`Đã tạo ${res.questions?.length ?? 0} câu hỏi thực tế.`, 'ok');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) openTokenModal();
      showToast(err instanceof Error ? err.message : 'Không thể tạo câu hỏi.', 'err');
    } finally {
      setTopicBusy(false);
    }
  };

  const handleMarkUnderstood = async (
    targetMode: 'shadowing_roleplay' | 'topic_qa',
    title: string,
    promptText: string,
  ) => {
    setMarkingDone(true);
    try {
      await callDialogueApi({
        action: 'complete_session',
        mode: targetMode,
        title,
        promptText,
        summaryNote: 'Người học đã đánh dấu đã hiểu.',
      });
      showToast('Đã đánh dấu hoàn thành và lưu vào speaking_dialogues.', 'ok');
      void refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) openTokenModal();
      showToast(err instanceof Error ? err.message : 'Không thể đánh dấu hoàn thành.', 'err');
    } finally {
      setMarkingDone(false);
    }
  };

  const currentQuestion = questions[activeQ];
  const currentPhaseIdx = PHASE_STEPS.findIndex((s) => s.key === phase);

  const combinedScores = useMemo(() => {
    const scored = [round1Feedback, round2Feedback].filter(Boolean) as SpeakingFeedback[];
    if (scored.length === 0) return null;
    const avg = (vals: number[]) => Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    return {
      overall: avg(scored.map((f) => Number(f.overall_score ?? 0))),
      pronunciation: avg(scored.map((f) => Number(f.pronunciation_score ?? 0))),
      intonation: avg(scored.map((f) => Number(f.intonation_score ?? 0))),
      count: scored.length,
    };
  }, [round1Feedback, round2Feedback]);

  return (
    <div className="space-y-4">
      {/* Header + Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-[#F9FAFB]">
            <Mic className="h-5 w-5 text-[#8B5CF6]" />
            Speaking Studio
          </h1>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            Chấm điểm phát âm, trọng âm, ngữ điệu và nhận xét thẳng thắn hoàn toàn bằng tiếng Việt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setHistorySelectedId(null);
              setHistoryOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3.5 py-2 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6]"
          >
            <History className="h-3.5 w-3.5 text-[#06B6D4]" />
            Lịch sử nhận xét ({snapshot?.speakingDialogues?.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setMode('shadowing')}
            className={`rounded-[10px] px-4 py-2 text-xs font-semibold transition-colors ${
              mode === 'shadowing'
                ? 'bg-[#8B5CF6] text-white'
                : 'border border-[#1F2937] bg-[#0B0F19] text-[#9CA3AF] hover:text-white'
            }`}
          >
            Chế độ 1: Shadowing &amp; Roleplay
          </button>
          <button
            type="button"
            onClick={() => setMode('topic_qa')}
            className={`rounded-[10px] px-4 py-2 text-xs font-semibold transition-colors ${
              mode === 'topic_qa'
                ? 'bg-[#8B5CF6] text-white'
                : 'border border-[#1F2937] bg-[#0B0F19] text-[#9CA3AF] hover:text-white'
            }`}
          >
            Chế độ 2: Hỏi đáp chủ đề
          </button>
        </div>
      </div>

      {/* MODE 1: Pre-session Cues -> Explicit "Sẵn sàng" -> 2-Round Voice Roleplay -> Consolidated Review */}
      {mode === 'shadowing' && (
        <div className="space-y-4">
          {/* Clear step/round indicator bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#1F2937] bg-[#111827] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {PHASE_STEPS.map((step, idx) => {
                const isActive = step.key === phase;
                const isDone = idx < currentPhaseIdx;
                return (
                  <React.Fragment key={step.key}>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                        isActive
                          ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-white'
                          : isDone
                            ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#6EE7B7]'
                            : 'border-[#1F2937] bg-[#0B0F19] text-[#9CA3AF]'
                      }`}
                    >
                      {isDone && <CheckCircle2 className="h-3 w-3" />}
                      {step.label}
                    </span>
                    {idx < PHASE_STEPS.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-[#4B5563]" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {phase !== 'prep' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => resetRoleplaySession('round1')}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[#1F2937] bg-[#0B0F19] px-2.5 py-1 text-[11px] text-[#9CA3AF] hover:border-[#8B5CF6] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" /> Chơi lại 2 vòng
                </button>
                <button
                  type="button"
                  onClick={() => resetRoleplaySession('prep')}
                  className="rounded-[8px] border border-[#1F2937] bg-[#0B0F19] px-2.5 py-1 text-[11px] text-[#9CA3AF] hover:border-[#8B5CF6] hover:text-white"
                >
                  Sửa hội thoại
                </button>
              </div>
            )}
          </div>

          {ttsHint && (
            <div className="flex items-center gap-2 rounded-[12px] border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{ttsHint}</span>
            </div>
          )}

          {/* PHASE 1: PREP & LISTEN (explicit "Sẵn sàng" gate) */}
          {phase === 'prep' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#F9FAFB]">
                    Hội thoại mẫu (chỉnh sửa hoặc dán hội thoại của bạn)
                  </h2>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#9CA3AF]">Tốc độ:</span>
                    <select
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      className="rounded-[8px] border border-[#1F2937] bg-[#0B0F19] px-2 py-1 text-xs text-[#F9FAFB]"
                    >
                      {[0.6, 0.75, 0.9, 0.95, 1.0, 1.15, 1.3, 1.5].map((s) => (
                        <option key={s} value={s}>
                          {s}x
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <textarea
                  rows={6}
                  value={dialogue}
                  onChange={(e) => setDialogue(e.target.value)}
                  placeholder="A: Question...\nB: Answer..."
                  className="w-full rounded-[12px] border border-[#1F2937] bg-[#0B0F19] p-3 text-xs leading-relaxed text-[#F9FAFB] focus:border-[#8B5CF6] focus:outline-none"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => speakLine(dialogue)}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/20 px-3.5 py-2 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/30"
                  >
                    <Play className="h-3.5 w-3.5" /> Nghe toàn bộ hội thoại
                  </button>
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-3 py-2 text-xs text-[#9CA3AF] hover:text-white"
                  >
                    <Square className="h-3.5 w-3.5" /> Dừng
                  </button>
                </div>

                <div className="rounded-[14px] border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 p-4 space-y-3">
                  <p className="text-xs leading-relaxed text-[#DDD6FE]">
                    Hãy nghe và xem kỹ gợi ý <strong>&ldquo;Những thứ cần phải nói&rdquo;</strong> cho từng lượt bên phải.
                    Roleplay sẽ <strong>không tự bắt đầu</strong> — chỉ khi bạn bấm <strong>Sẵn sàng</strong> mới vào vòng nói.
                  </p>
                  <button
                    type="button"
                    disabled={!roleplayPlan}
                    onClick={handleStartReady}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-[12px] bg-[#8B5CF6] px-5 py-3 text-sm font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-40"
                  >
                    <Sparkles className="h-4 w-4" />
                    Sẵn sàng — Bắt đầu Roleplay 2 vòng
                  </button>
                </div>
              </div>

              {/* Per-turn cue list ("những thứ cần phải nói") */}
              <div className="space-y-3 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#F9FAFB]">
                    <MessageSquare className="h-4 w-4 text-[#06B6D4]" />
                    Gợi ý từng lượt ({parsedTurns.length} câu)
                  </h2>
                  <span className="text-[11px] text-[#9CA3AF]">Những thứ cần phải nói</span>
                </div>

                <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                  {parsedTurns.length === 0 ? (
                    <p className="text-xs text-[#9CA3AF] py-4 text-center">
                      Dán hội thoại ở bên trái để hiện gợi ý từng lượt.
                    </p>
                  ) : (
                    parsedTurns.map((turn) => (
                      <div
                        key={turn.index}
                        className="rounded-[12px] border border-[#1F2937] bg-[#0B0F19] p-3.5 space-y-2"
                      >
                        {/* Explicit cue/hint line before every turn */}
                        <div className="rounded-[8px] border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                          <span className="font-semibold text-amber-300">
                            Những thứ cần phải nói ({turn.speaker} — {turn.role === 'ai' ? 'AI' : 'Bạn'}):
                          </span>{' '}
                          {turn.cueSummary}
                          {turn.keyPhrases.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {turn.keyPhrases.map((kp, i) => (
                                <span
                                  key={i}
                                  className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-100"
                                >
                                  {kp}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs leading-relaxed text-[#F9FAFB]">
                            <span className="font-semibold text-[#06B6D4]">{turn.speaker}:</span>{' '}
                            {turn.text}
                          </p>
                          <button
                            type="button"
                            onClick={() => speakLine(turn.text)}
                            className="shrink-0 rounded-[8px] border border-[#1F2937] bg-[#111827] p-1.5 text-[#06B6D4] hover:border-[#8B5CF6]"
                            aria-label={`Nghe câu ${turn.index + 1}`}
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PHASE 2: ROUND 1 (AI asks, user answers by voice — NO feedback yet) */}
          {phase === 'round1' && roleplayPlan && (
            <div className="space-y-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded-full border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#67E8F9]">
                    Round 1 / 2 — AI hỏi, Bạn trả lời
                  </span>
                  <h2 className="mt-2 text-base font-semibold text-[#F9FAFB]">
                    Nghe câu hỏi của AI và trả lời bằng giọng nói
                  </h2>
                </div>
                <select
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="rounded-[8px] border border-[#1F2937] bg-[#0B0F19] px-2 py-1 text-xs text-[#F9FAFB]"
                  aria-label="Tốc độ giọng đọc"
                >
                  {[0.6, 0.75, 0.9, 0.95, 1.0, 1.15, 1.3].map((s) => (
                    <option key={s} value={s}>
                      {s}x
                    </option>
                  ))}
                </select>
              </div>

              {/* AI Question Card with repeatable Replay button */}
              <div className="rounded-[14px] border border-[#06B6D4]/30 bg-[#0B0F19] p-4 space-y-3">
                <p className="text-[11px] uppercase tracking-wider text-[#06B6D4]">
                  Câu hỏi của AI ({roleplayPlan.round1QuestionTurn.speaker})
                </p>
                <p className="text-base font-semibold leading-relaxed text-[#F9FAFB]">
                  &ldquo;{roleplayPlan.round1QuestionTurn.text}&rdquo;
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => speakLine(roleplayPlan.round1QuestionTurn.text)}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-4 py-2 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/25"
                  >
                    <Volume2 className="h-4 w-4" /> Nghe lại câu hỏi (Replay)
                  </button>
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] px-3 py-2 text-xs text-[#9CA3AF] hover:text-white"
                  >
                    <Square className="h-3.5 w-3.5" /> Dừng
                  </button>
                </div>
              </div>

              {/* Cue for user's answer */}
              <div className="rounded-[12px] border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <p className="font-semibold text-amber-300">Những thứ cần phải nói khi trả lời:</p>
                <p className="mt-1">{roleplayPlan.round1TargetAnswerTurn.cueSummary}</p>
                {roleplayPlan.round1TargetAnswerTurn.keyPhrases.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {roleplayPlan.round1TargetAnswerTurn.keyPhrases.map((kp, i) => (
                      <span
                        key={i}
                        className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-100"
                      >
                        {kp}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <VoiceClipRecorder
                recordLabel="Trả lời bằng giọng nói (Record)"
                rerecordLabel="Thu lại câu trả lời"
                clip={round1Clip}
                onClipReady={setRound1Clip}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[#9CA3AF]">
                  Đánh giá &amp; sửa lỗi sẽ được tổng hợp sau khi bạn hoàn thành cả Round 1 và Round 2.
                </span>
                <button
                  type="button"
                  disabled={!round1Clip}
                  onClick={handleAdvanceToRound2}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#0B0F19] hover:bg-[#34D399] disabled:opacity-40"
                >
                  Hoàn tất Round 1 → Sang Round 2
                </button>
              </div>
            </div>
          )}

          {/* PHASE 3: ROUND 2 (User asks by voice -> AI replies following dialogue form; NO feedback yet) */}
          {phase === 'round2' && roleplayPlan && (
            <div className="space-y-4 rounded-[20px] border border-[#1F2937] bg-[#111827] p-6">
              <div>
                <span className="rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
                  Round 2 / 2 — Bạn hỏi, AI trả lời
                </span>
                <h2 className="mt-2 text-base font-semibold text-[#F9FAFB]">
                  Đặt câu hỏi bằng giọng nói theo cấu trúc hội thoại
                </h2>
              </div>

              <div className="rounded-[12px] border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 space-y-1.5">
                <p className="font-semibold text-amber-300">Những thứ cần phải nói khi đặt câu hỏi:</p>
                <p>{roleplayPlan.round2TargetQuestionTurn.cueSummary}</p>
                <p className="text-[11px] italic text-amber-100/90">
                  Gợi ý cấu trúc: &ldquo;{roleplayPlan.round2TargetQuestionTurn.text}&rdquo;
                </p>
                {roleplayPlan.round2TargetQuestionTurn.keyPhrases.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {roleplayPlan.round2TargetQuestionTurn.keyPhrases.map((kp, i) => (
                      <span
                        key={i}
                        className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-100"
                      >
                        {kp}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <VoiceClipRecorder
                recordLabel="Đặt câu hỏi bằng giọng nói (Record)"
                rerecordLabel="Thu lại câu hỏi"
                clip={round2Clip}
                disabled={round2Busy}
                onClipReady={(clip) => {
                  setRound2Clip(clip);
                  setRound2Error(null);
                  setRound2AiReply('');
                  setRound2Transcript('');
                }}
              />

              {round2Error && (
                <div className="flex items-start gap-2 rounded-[12px] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{round2Error}</span>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!round2Clip || round2Busy}
                  onClick={() => void handleSendRound2Voice()}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-40"
                >
                  {round2Busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
                  {round2AiReply ? 'Gửi lại & Nghe AI trả lời mới' : 'Gửi câu hỏi & Nghe AI trả lời'}
                </button>
              </div>

              {/* AI Reply (strictly NO feedback/scores here!) */}
              {round2AiReply && (
                <div className="rounded-[14px] border border-[#06B6D4]/30 bg-[#0B0F19] p-4 space-y-3">
                  {round2Transcript && (
                    <p className="text-[11px] text-[#9CA3AF]">
                      Bạn đã hỏi: <span className="text-[#F9FAFB]">&ldquo;{round2Transcript}&rdquo;</span>
                    </p>
                  )}
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#06B6D4]">
                      AI trả lời theo cấu trúc hội thoại
                    </p>
                    <p className="mt-1 text-sm font-medium leading-relaxed text-[#F9FAFB]">
                      &ldquo;{round2AiReply}&rdquo;
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => speakLine(round2AiReply)}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-3.5 py-2 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/25"
                    >
                      <Volume2 className="h-4 w-4" /> Nghe lại câu trả lời AI
                    </button>
                    <button
                      type="button"
                      onClick={handleEnterReview}
                      className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#0B0F19] hover:bg-[#34D399]"
                    >
                      Xem đánh giá tổng hợp cả 2 vòng →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PHASE 4: CONSOLIDATED REVIEW (unlocked ONLY after both rounds complete) */}
          {phase === 'review' && (
            <div className="space-y-4">
              <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="rounded-full border border-[#10B981]/40 bg-[#10B981]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#6EE7B7]">
                      Hoàn tất cả 2 vòng
                    </span>
                    <h2 className="mt-2 text-lg font-bold text-[#F9FAFB]">
                      Tổng kết &amp; Đánh giá chi tiết (Round 1 + Round 2)
                    </h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={gradingBusy}
                      onClick={() => void runConsolidatedGrading()}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-3.5 py-2 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/25 disabled:opacity-50"
                    >
                      {gradingBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                      Chấm lại
                    </button>
                    <button
                      type="button"
                      disabled={markingDone}
                      onClick={() =>
                        void handleMarkUnderstood(
                          'shadowing_roleplay',
                          '2-Round Voice Roleplay',
                          dialogue.slice(0, 180),
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#10B981]/40 bg-[#10B981]/15 px-3.5 py-2 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/25 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Understood
                    </button>
                  </div>
                </div>

                {gradingBusy && (
                  <div className="flex items-center gap-2 rounded-[12px] border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 p-4 text-xs text-[#DDD6FE]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#8B5CF6]" />
                    <span>Gemini đang chấm điểm trung thực cả Round 1 và Round 2...</span>
                  </div>
                )}

                {reviewError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <span>{reviewError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void runConsolidatedGrading()}
                      className="rounded-[8px] border border-rose-300/40 px-3 py-1 text-[11px] font-semibold hover:bg-rose-500/20"
                    >
                      Thử chấm lại
                    </button>
                  </div>
                )}

                {combinedScores && (
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: 'Điểm tổng hợp', value: combinedScores.overall },
                      { label: 'Phát âm TB', value: combinedScores.pronunciation },
                      { label: 'Ngữ điệu TB', value: combinedScores.intonation },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-3 text-center"
                      >
                        <p className="text-[11px] text-[#9CA3AF]">{item.label}</p>
                        <p className="mt-0.5 text-2xl font-bold tabular-nums text-[#F9FAFB]">
                          {item.value}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-3">
                  <div className="rounded-[14px] border border-[#1F2937] bg-[#111827] p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-[#06B6D4]">Round 1: AI hỏi → Bạn trả lời</h3>
                    {roleplayPlan && (
                      <p className="text-xs text-[#9CA3AF]">
                        Câu hỏi: &ldquo;{roleplayPlan.round1QuestionTurn.text}&rdquo;
                      </p>
                    )}
                    {round1Clip && <audio controls src={round1Clip.url} className="h-9 w-full" />}
                  </div>
                  {round1Feedback && <FeedbackPanel feedback={round1Feedback} />}
                </div>

                <div className="space-y-3">
                  <div className="rounded-[14px] border border-[#1F2937] bg-[#111827] p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-[#8B5CF6]">Round 2: Bạn hỏi → AI trả lời</h3>
                    {round2AiReply && (
                      <p className="text-xs text-[#9CA3AF]">
                        AI đã trả lời: &ldquo;{round2AiReply}&rdquo;
                      </p>
                    )}
                    {round2Clip && <audio controls src={round2Clip.url} className="h-9 w-full" />}
                  </div>
                  {round2Feedback && <FeedbackPanel feedback={round2Feedback} />}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: Topic Q&A */}
      {mode === 'topic_qa' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleGenerateTopic(e)}
            className="flex flex-col sm:flex-row gap-2 rounded-[20px] border border-[#1F2937] bg-[#111827] p-5"
          >
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Enter any topic (e.g., job interview for backend engineer, coffee shop small talk)..."
              className="flex-1 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] px-4 py-2.5 text-sm text-[#F9FAFB] placeholder-[#6B7280] focus:border-[#8B5CF6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={topicBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-50"
            >
              {topicBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Generate 5 Q&amp;A Prompts
            </button>
          </form>

          {questions.length > 0 && currentQuestion && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Left question selector */}
              <div className="space-y-2 rounded-[20px] border border-[#1F2937] bg-[#111827] p-4">
                <p className="text-xs font-semibold text-[#9CA3AF] px-1">
                  Questions (ordered by real-world usefulness)
                </p>
                {questions.map((q, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setActiveQ(i);
                      setQaFeedback(null);
                    }}
                    className={`w-full rounded-[12px] border p-3 text-left text-xs transition-colors ${
                      activeQ === i
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[#F9FAFB]'
                        : 'border-[#1F2937] bg-[#0B0F19] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">Q{i + 1}</span>
                      <span className="rounded-full bg-[#1F2937] px-2 py-0.5 text-[10px] uppercase text-[#06B6D4]">
                        {q.applicability_level}
                      </span>
                    </div>
                    <p className="line-clamp-2">{q.question}</p>
                  </button>
                ))}
              </div>

              {/* Right active Q&A + recorder + feedback */}
              <div className="lg:col-span-2 space-y-4">
                <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-[#06B6D4]">
                        {currentQuestion.applicability_level} applicability — {currentQuestion.applicability_note}
                      </span>
                      <h2 className="mt-1 text-base font-semibold text-[#F9FAFB]">
                        {currentQuestion.question}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => speakUsEnglish(currentQuestion.question, { rate: 0.95 })}
                      className="shrink-0 rounded-[10px] border border-[#1F2937] bg-[#0B0F19] p-2 text-[#06B6D4] hover:border-[#8B5CF6]"
                      aria-label="Speak question"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="rounded-[12px] border border-[#1F2937] bg-[#0B0F19] p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-semibold text-[#10B981]">Sample US English Answer</span>
                      <button
                        type="button"
                        onClick={() => speakUsEnglish(currentQuestion.sample_answer, { rate: 0.92 })}
                        className="inline-flex items-center gap-1 text-[11px] text-[#06B6D4] hover:underline"
                      >
                        <Volume2 className="h-3 w-3" /> Replay
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-[#F9FAFB]">
                      {currentQuestion.sample_answer}
                    </p>
                  </div>

                  <AudioRecorderCard
                    mode="topic_qa"
                    title={`${topic || 'Topic Q&A'} — Q${activeQ + 1}`}
                    promptText={currentQuestion.question}
                    expectedText={currentQuestion.sample_answer}
                    contextMeta={{
                      roundLabel: `Topic Q&A — Câu ${activeQ + 1}`,
                      turnCue: currentQuestion.applicability_note,
                    }}
                    onGraded={(fb) => setQaFeedback(fb)}
                  />

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={markingDone}
                      onClick={() =>
                        void handleMarkUnderstood(
                          'topic_qa',
                          `${topic || 'Topic Q&A'} — Q${activeQ + 1}`,
                          currentQuestion.question,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#10B981]/20 border border-[#10B981]/40 px-4 py-2 text-xs font-semibold text-[#6EE7B7] hover:bg-[#10B981]/30 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Understood — Mark Completed
                    </button>
                  </div>
                </div>

                {qaFeedback && <FeedbackPanel feedback={qaFeedback} />}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full-feedback history section (click any record to open full Vietnamese feedback) */}
      <div className="rounded-[20px] border border-[#1F2937] bg-[#111827] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#F9FAFB]">
            Lịch sử nhận xét gần đây ({snapshot?.speakingDialogues?.length ?? 0})
          </h3>
          <button
            type="button"
            onClick={() => {
              setHistorySelectedId(null);
              setHistoryOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 text-xs font-semibold text-[#C4B5FD] hover:bg-[#8B5CF6]/25"
          >
            <History className="h-3.5 w-3.5" /> Mở toàn bộ lịch sử
          </button>
        </div>

        {(snapshot?.speakingDialogues?.length ?? 0) === 0 ? (
          <p className="py-4 text-center text-xs text-[#9CA3AF]">
            Chưa có nhận xét nào được lưu. Hoàn thành 2 vòng Roleplay hoặc ghi âm Topic Q&amp;A để lưu toàn bộ phản hồi tiếng Việt.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {snapshot?.speakingDialogues.slice(0, 6).map((row) => {
                const fb = normalizeSpeakingFeedbackVi(row.ai_feedback);
                const score =
                  row.overall_score !== null
                    ? Math.round(row.overall_score)
                    : fb.consolidated_scores?.overall ?? null;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => {
                      setHistorySelectedId(row.id);
                      setHistoryOpen(true);
                    }}
                    className="rounded-[12px] border border-[#1F2937] bg-[#0B0F19] p-3.5 text-left text-xs transition-colors hover:border-[#8B5CF6]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-[#F9FAFB]">
                        {localizeSpeakingTitleVi(row.title)}
                      </span>
                      {score !== null ? (
                        <span className="shrink-0 font-bold text-[#8B5CF6]">{score}%</span>
                      ) : (
                        <span className="shrink-0 font-medium text-[#10B981]">Xong</span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#CBD5E1] line-clamp-3">
                      {fb.honest_critique ||
                        fb.summary ||
                        translateStaticFeedbackVi(row.user_transcript) ||
                        'Nhấn để xem toàn bộ chi tiết phiên học.'}
                    </p>
                    <p className="mt-2 text-[10px] font-medium text-[#06B6D4]">
                      Xem nhận xét đầy đủ →
                    </p>
                  </button>
                );
              })}
          </div>
        )}
      </div>

      <FeedbackHistoryDrawer
        open={historyOpen}
        initialTab="speaking"
        initialSpeakingId={historySelectedId}
        onClose={() => setHistoryOpen(false)}
      />
    </div>
  );
};
