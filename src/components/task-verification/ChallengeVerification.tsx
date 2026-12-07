import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Loader2, BookOpen, Timer, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { callAIService } from "./proofUpload";

interface Challenge {
  challengeId: string;
  kind: "article" | "quiz" | "timed_quiz";
  title: string;
  summary?: string;
  paragraphs?: string[];
  keyTakeaways?: string[];
  questions: { id: string; question: string; options: string[] }[];
  requiredSeconds: number;
  timeLimitSeconds: number | null;
  startedAt: string;
}

interface Props {
  taskId: string;
  onComplete: () => void;
  onCancel: () => void;
}

/** Article, quiz and timed quiz tasks. Content and grading live on the server. */
export function ChallengeVerification({ taskId, onComplete, onCancel }: Props) {
  const [c, setC] = useState<Challenge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"reading" | "quiz" | "result">("reading");
  const [answers, setAnswers] = useState<number[]>([]);
  const [now, setNow] = useState(Date.now());
  const [scrolledToEnd, setScrolledToEnd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ passed: boolean; reason: string; attemptsLeft: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    callAIService<Challenge>("start_challenge", { taskId })
      .then((d) => { setC(d); setPhase(d.kind === "article" ? "reading" : "quiz"); })
      .catch((e) => setError(e.message));
  }, [taskId]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const elapsed = c ? Math.floor((now - new Date(c.startedAt).getTime()) / 1000) : 0;
  const readLeft = c ? Math.max(0, c.requiredSeconds - elapsed) : 0;
  const timeLeft = c?.timeLimitSeconds ? Math.max(0, c.timeLimitSeconds - elapsed) : null;

  const submit = async () => {
    if (!c || submitting) return;
    setSubmitting(true);
    try {
      const r = await callAIService<{ passed: boolean; reason: string; attemptsLeft: number }>("submit_challenge", { challengeId: c.challengeId, answers });
      setResult(r); setPhase("result");
    } catch (e: any) { setResult({ passed: false, reason: e.message, attemptsLeft: 0 }); setPhase("result"); }
    finally { setSubmitting(false); }
  };

  useEffect(() => { if (timeLeft === 0 && phase === "quiz" && !submitting) submit(); /* auto-submit when time runs out */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, phase]);

  const allAnswered = useMemo(() => c ? c.questions.every((_, i) => Number.isInteger(answers[i])) : false, [c, answers]);

  if (error) return (
    <div className="space-y-4 text-center">
      <p className="text-sm text-destructive">{error}</p>
      <Button variant="outline" className="w-full" onClick={onCancel}>Close</Button>
    </div>
  );
  if (!c) return <div className="py-10 flex flex-col items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-6 h-6 animate-spin" />Preparing your task…</div>;

  if (phase === "result" && result) return (
    <div className="space-y-4 text-center">
      {result.passed ? <CheckCircle2 className="w-14 h-14 mx-auto text-primary" /> : <XCircle className="w-14 h-14 mx-auto text-destructive" />}
      <p className="font-semibold">{result.passed ? "Verified — nice one!" : "Not quite"}</p>
      <p className="text-sm text-muted-foreground">{result.reason}</p>
      {result.passed ? <Button className="w-full" onClick={onComplete}>Claim points</Button>
        : result.attemptsLeft > 0 ? <Button className="w-full" onClick={() => { setAnswers([]); setPhase(c.kind === "article" ? "reading" : "quiz"); }}>Try again</Button>
        : <Button variant="outline" className="w-full" onClick={onCancel}>Close</Button>}
    </div>
  );

  if (phase === "reading") return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><BookOpen className="w-4 h-4" />{readLeft > 0 ? `Keep reading · ${readLeft}s` : "Reading time done"}</div>
      <div ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) setScrolledToEnd(true); }}
        className="max-h-[50vh] overflow-y-auto rounded-xl border border-border p-4 space-y-3 text-sm leading-relaxed">
        <h3 className="font-semibold text-base">{c.title}</h3>
        {c.summary && <p className="text-muted-foreground italic">{c.summary}</p>}
        {(c.paragraphs || []).map((p, i) => <p key={i}>{p}</p>)}
        {!!c.keyTakeaways?.length && <ul className="list-disc pl-5 text-muted-foreground">{c.keyTakeaways.map((k, i) => <li key={i}>{k}</li>)}</ul>}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onCancel}>Cancel</Button>
        <Button className="flex-1" disabled={readLeft > 0 || !scrolledToEnd} onClick={() => setPhase("quiz")}>
          {!scrolledToEnd ? "Scroll to the end" : readLeft > 0 ? `Wait ${readLeft}s` : "Answer questions"}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {timeLeft !== null && (
        <div className="space-y-1">
          <div className={cn("flex items-center gap-1 text-xs font-medium", timeLeft <= 10 ? "text-destructive" : "text-muted-foreground")}><Timer className="w-4 h-4" />{timeLeft}s left</div>
          <Progress value={(timeLeft / (c.timeLimitSeconds || 1)) * 100} className="h-1.5" />
        </div>
      )}
      {c.questions.map((q, qi) => (
        <div key={q.id} className="space-y-2">
          <p className="text-sm font-medium">{qi + 1}. {q.question}</p>
          <div className="grid gap-2">
            {q.options.map((o, oi) => (
              <Button variant="outline" key={oi} type="button" onClick={() => setAnswers((a) => { const n = [...a]; n[qi] = oi; return n; })}
                className={cn("h-auto justify-start whitespace-normal text-left text-sm rounded-xl border-2 px-3 py-2 transition-colors", answers[qi] === oi ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}>
                {o}
              </Button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onCancel}>Cancel</Button>
        <Button className="flex-1" disabled={!allAnswered || submitting} onClick={submit}>
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit answers"}
        </Button>
      </div>
    </div>
  );
}
