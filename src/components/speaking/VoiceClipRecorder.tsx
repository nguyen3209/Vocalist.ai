// Reusable voice clip recorder for deferred/multi-step speaking flows.
// Records audio locally (max 45s) and returns { blob, base64, mimeType, url, durationSec }
// without automatically grading or uploading.
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Mic, RotateCcw, Square } from 'lucide-react';

export interface RecordedVoiceClip {
  blob: Blob;
  base64: string;
  mimeType: string;
  url: string;
  durationSec: number;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio clip.'));
    reader.readAsDataURL(blob);
  });
}

interface VoiceClipRecorderProps {
  recordLabel: string;
  rerecordLabel?: string;
  clip: RecordedVoiceClip | null;
  disabled?: boolean;
  onClipReady: (clip: RecordedVoiceClip | null) => void;
}

export const VoiceClipRecorder: React.FC<VoiceClipRecorderProps> = ({
  recordLabel,
  rerecordLabel = 'Thu âm lại',
  clip,
  disabled = false,
  onClipReady,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore teardown errors
        }
      }
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    if (disabled || recording) return;
    setMicError(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError('Trình duyệt không hỗ trợ ghi âm MediaRecorder. Hãy dùng Chrome/Edge/Firefox bản mới.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      secondsRef.current = 0;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size === 0) {
          setMicError('Không thu được âm thanh. Vui lòng kiểm tra micro và thử lại.');
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          if (clip?.url) URL.revokeObjectURL(clip.url);
          onClipReady({
            blob,
            base64,
            mimeType: type,
            url: URL.createObjectURL(blob),
            durationSec: Math.max(1, secondsRef.current),
          });
        } catch (err) {
          setMicError(err instanceof Error ? err.message : 'Không xử lý được bản ghi âm.');
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setElapsed(0);

      timerRef.current = window.setInterval(() => {
        secondsRef.current += 1;
        setElapsed(secondsRef.current);
        if (secondsRef.current >= 45) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      setMicError(
        err instanceof Error
          ? `Lỗi truy cập micro: ${err.message}. Hãy cấp quyền microphone cho trình duyệt.`
          : 'Không thể truy cập micro. Hãy cấp quyền microphone và thử lại.',
      );
    }
  };

  return (
    <div className="space-y-3 rounded-[14px] border border-[#1F2937] bg-[#0B0F19] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#F9FAFB]">Ghi âm giọng nói (tối đa 45s)</span>
        <span className="text-[11px] tabular-nums text-[#9CA3AF]">
          {recording
            ? `Đang ghi ${elapsed}s / 45s`
            : clip
              ? `Đã ghi ${clip.durationSec}s`
              : 'Chưa ghi âm'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void startRecording()}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7C3AED] disabled:opacity-50"
          >
            <Mic className="h-3.5 w-3.5" />
            {clip ? rerecordLabel : recordLabel}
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

        {clip && !recording && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              URL.revokeObjectURL(clip.url);
              onClipReady(null);
              setElapsed(0);
            }}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#1F2937] px-3 py-2 text-xs text-[#9CA3AF] hover:bg-[#1F2937] hover:text-white disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Xóa bản ghi
          </button>
        )}
      </div>

      {clip && !recording && <audio controls src={clip.url} className="h-9 w-full" />}

      {micError && (
        <div className="flex items-start gap-2 rounded-[10px] border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>{micError}</span>
        </div>
      )}
    </div>
  );
};
