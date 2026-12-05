import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Activity, CheckCircle2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useDailyLimits } from "@/hooks/useDailyLimits";

const METRICS: Record<string, { label: string; key: "videos" | "games" | "surveys"; path: string }> = {
  videos_watched: { label: "videos watched", key: "videos", path: "/videos" },
  games_played: { label: "games played", key: "games", path: "/games" },
  surveys_completed: { label: "surveys completed", key: "surveys", path: "/surveys" },
};

interface Props { metric?: string; target?: number; onComplete: () => void; onCancel: () => void; }

/** Live in-app activity goal; progress updates in real time from today's activity. */
export function TrackingVerification({ metric = "videos_watched", target = 1, onComplete, onCancel }: Props) {
  const navigate = useNavigate();
  const { data } = useDailyLimits();
  const m = METRICS[metric] || METRICS.videos_watched;
  const have = Number((data as any)?.[m.key]?.count ?? (data as any)?.[m.key]?.used ?? 0);
  const done = have >= target;
  return (
    <div className="space-y-4 text-center">
      <Activity className="w-8 h-8 mx-auto text-primary" />
      <p className="text-sm">Goal: <span className="font-semibold">{target} {m.label}</span> today</p>
      <Progress value={Math.min(100, (have / target) * 100)} className="h-2" />
      <p className="text-xs text-muted-foreground flex items-center justify-center gap-1">
        <span className="w-2 h-2 rounded-full bg-primary animate-pulse" /> Live: {Math.min(have, target)}/{target}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onCancel}>Close</Button>
        {done ? <Button className="flex-1" onClick={onComplete}><CheckCircle2 className="w-4 h-4 mr-1" />Claim points</Button>
          : <Button className="flex-1" onClick={() => navigate(m.path)}>Go do it</Button>}
      </div>
    </div>
  );
}
