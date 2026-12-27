// Reusable MediaRecorder component uploading audio inline to /api/speaking/grade.
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square, Upload } from 'lucide-react';
import type { SpeakingFeedback } from '../../types';
import { ApiError, gradeSpeakingAudio } from '../../lib/apiClient';
import { useStudio } from '../../context/StudioContext';

interface AudioRecorderCardProps {
  mode: 'shadowing_roleplay' | 'topic_qa';
  title: string;
  promptText: string;
  expectedText: string;
  markCompleted?: boolean;
  contextMeta?: {
    roundLabel?: string;
    dialogueContext?: string;
    turnCue?: string;
    sessionGroupId?: string;
  };
  onGraded: (feedback: SpeakingFeedback) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio blob.'));
    reader.readAsDataURL(blob);
  });
}

export const AudioRecorderCard: React.FC<AudioRecorderCardProps> = ({
  mode,
  title,
  promptText,
  expectedText,
  markCompleted = false,
  contextMeta,
  onGraded,
}) => {
  const { openTokenModal, showToast, refresh } = useStudio();
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [grading, setGrading] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, [audioUrl]);

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Trình duyệt không hỗ trợ ghi âm MediaRecorder.', 'err');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setElapsed(0);
      timerRef.current = window.setInterval(() => {
        setElapsed((prev) => {
          if (prev >= 44) {
            // Auto-stop at 45s to stay safely under Vercel serverless inline body limits
            recorder.stop();
            setRecording(false);
            if (timerRef.current) window.clearInterval(timerRef.current);
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      showToast(
        err instanceof Error ? `Lỗi quyền micro: ${err.message}` : 'Không được cấp quyền sử dụng micro.',
        'err',
      );
    }
  };

  const stopRecording = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleGrade = async () => {
    if (!audioBlob || grading) return;
    setGrading(true);
    try {
      const audioBase64 = await blobToBase64(audioBlob);
      const res = await gradeSpeakingAudio({
        audioBase64,
        mimeType: audioBlob.type || 'audio/webm',
        mode,
        title,
        promptText,
        expectedText,
        markCompleted,
        contextMeta,
      });
      onGraded(res.feedback);
      showToast('Đã chấm điểm trung thực bằng tiếng Việt và lưu vào Supabase.', 'ok');
      void refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) openTokenModal();
      showToast(err instanceof Error ? err.message : 'Chấm điểm ghi âm thất bại.', 'err');
    } finally {
      setGrading(false);
    }
  };

  return (
    <div className="rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#F9FAFB]">
          Ghi âm &amp; chấm điểm (tối đa 45s)
        </span>
        <span className="text-[11px] tabular-nums text-[#9CA3AF]">
          {recording ? `Đang ghi ${elapsed}s / 45s` : audioBlob ? `${elapsed}s sẵn sàng` : 'Sẵn sàng'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            onClick={() => void startRecording()}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7C3AED]"
          >
            <Mic className="h-3.5 w-3.5" /> Ghi âm
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
          >
            <Square className="h-3.5 w-3.5" /> Dừng ghi âm
          </button>
        )}

        {audioBlob && !recording && (
          <button
            type="button"
            disabled={grading}
            onClick={() => void handleGrade()}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#06B6D4]/40 bg-[#06B6D4]/15 px-4 py-2 text-xs font-semibold text-[#67E8F9] hover:bg-[#06B6D4]/25 disabled:opacity-50"
          >
            {grading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Gửi &amp; chấm điểm tiếng Việt
          </button>
        )}
      </div>

      {audioUrl && (
        <audio controls src={audioUrl} className="w-full h-9" />
      )}
    </div>
  );
};
