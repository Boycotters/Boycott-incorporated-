import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScanSearch, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { uploadProof, callAIService } from "./proofUpload";

interface Props { taskId: string; userId: string; item: string; onComplete: (path: string) => void; onCancel: () => void; }

export function ItemRecognitionVerification({ taskId, userId, item, onComplete, onCancel }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ passed: boolean; detected?: string; reason?: string; path?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const check = async () => {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const path = await uploadProof(userId, taskId, file);
      const r = await callAIService<{ passed: boolean; detected: string; reason: string }>("recognize_item", { taskId, filePath: path });
      setResult({ ...r, path });
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="text-center space-y-1">
        <ScanSearch className="w-8 h-8 mx-auto text-primary" />
        <p className="text-sm text-muted-foreground">Take a photo that clearly shows:</p>
        <p className="font-medium">{item}</p>
      </div>
      <Button variant="outline" type="button" onClick={() => input.current?.click()} className="w-full border-2 border-dashed border-border rounded-xl p-4 text-sm text-muted-foreground hover:border-primary/50">
        {preview ? <img src={preview} alt="Your photo" className="max-h-56 mx-auto rounded-lg object-contain" /> : "Tap to take or choose a photo"}
      </Button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setPreview(URL.createObjectURL(f)); setResult(null); } }} />
      {result && (
        <div className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm">
          {result.passed ? <CheckCircle2 className="w-5 h-5 text-primary shrink-0" /> : <XCircle className="w-5 h-5 text-destructive shrink-0" />}
          <div><p className="font-medium">{result.passed ? "Item recognised" : "Couldn't confirm the item"}</p><p className="text-muted-foreground">{result.detected ? `Seen: ${result.detected}. ` : ""}{result.reason}</p></div>
        </div>
      )}
      {error && <p className="text-xs text-destructive text-center">{error}</p>}
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onCancel}>Cancel</Button>
        {result?.passed && result.path
          ? <Button className="flex-1" onClick={() => result.path && onComplete(result.path)}>Claim points</Button>
          : <Button className="flex-1" disabled={!file || busy} onClick={check}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Check photo"}</Button>}
      </div>
    </div>
  );
}
