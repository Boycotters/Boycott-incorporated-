import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Mic, Square, Loader2, RotateCcw } from "lucide-react";
import { uploadProof } from "./proofUpload";

const MIN_SECONDS = 10;
const MAX_SECONDS = 90;

interface Props { taskId: string; userId: string; prompt: string; onComplete: (path: string) => void; onCancel: () => void; }

export function VoiceVerification({ taskId, userId, prompt, onComplete, onCancel }: Props) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number>();

  useEffect(() => () => { window.clearInterval(timer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm", "audio/mp4", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: BlobPart[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => { const b = new Blob(chunks, { type: r.mimeType.split(";")[0] }); setBlob(b); setUrl(URL.createObjectURL(b)); stream.getTracks().forEach((t) => t.stop()); };
      rec.current = r; r.start(); setRecording(true); setSeconds(0); setBlob(null);
      timer.current = window.setInterval(() => setSeconds((s) => { if (s + 1 >= MAX_SECONDS) stop(); return s + 1; }), 1000);
    } catch { setError("Allow microphone access to record your voice note."); }
  };
  const stop = () => { window.clearInterval(timer.current); rec.current?.state === "recording" && rec.current.stop(); setRecording(false); };

  const submit = async () => {
    if (!blob) return;
    setUploading(true);
    try { onComplete(await uploadProof(userId, taskId, blob)); } catch (e: any) { setError(e.message); } finally { setUploading(false); }
  };

  return (
    <div className="space-y-4 text-center">
      <p className="text-sm text-muted-foreground">Record a voice note ({MIN_SECONDS}–{MAX_SECONDS}s):</p>
      <p className="text-sm font-medium rounded-xl bg-muted p-3">{prompt}</p>
      <Button size="lg" variant={recording ? "destructive" : "default"} className="rounded-full h-16 w-16" onClick={recording ? stop : start} aria-label={recording ? "Stop recording" : "Start recording"}>
        {recording ? <Square className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
      </Button>
      <p className="text-xs text-muted-foreground">{recording ? `Recording… ${seconds}s` : blob ? `Recorded ${seconds}s` : "Tap to start"}</p>
      {url && !recording && <audio controls src={url} className="w-full" />}
      {blob && seconds < MIN_SECONDS && <p className="text-xs text-destructive">Record at least {MIN_SECONDS} seconds.</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onCancel}>Cancel</Button>
        {blob && <Button variant="outline" size="icon" onClick={start} aria-label="Record again"><RotateCcw className="w-4 h-4" /></Button>}
        <Button className="flex-1" disabled={!blob || recording || seconds < MIN_SECONDS || uploading} onClick={submit}>
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit"}
        </Button>
      </div>
    </div>
  );
}
