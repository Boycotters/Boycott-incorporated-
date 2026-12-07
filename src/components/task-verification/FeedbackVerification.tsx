import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Star, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { callAIService } from "./proofUpload";

interface Props { taskId: string; product: string; onComplete: () => void; onCancel: () => void; }

export function FeedbackVerification({ taskId, product, onComplete, onCancel }: Props) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const words = text.trim().split(/\s+/).filter(Boolean).length;

  const submit = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await callAIService<{ passed: boolean; reason: string }>("evaluate_feedback", { taskId, rating, text: text.trim() });
      if (r.passed) onComplete(); else setMsg(r.reason || "Please give more specific feedback.");
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground text-center">Rate and review: <span className="font-medium text-foreground">{product}</span></p>
      <div className="flex justify-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <Button variant="ghost" size="icon" key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`}>
            <Star className={cn("w-8 h-8", n <= rating ? "fill-primary text-primary" : "text-muted-foreground")} />
          </Button>
        ))}
      </div>
      <Textarea value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} rows={5} placeholder="What did you like? What should be better? Be specific…" />
      <p className="text-xs text-muted-foreground text-right">{words}/15 words minimum</p>
      {msg && <p className="text-xs text-destructive">{msg}</p>}
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onCancel}>Cancel</Button>
        <Button className="flex-1" disabled={!rating || words < 15 || busy} onClick={submit}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit feedback"}</Button>
      </div>
    </div>
  );
}
