import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScreenshotVerification } from "./ScreenshotVerification";
import { UrlVerification } from "./UrlVerification";
import { GPSVerification } from "./GPSVerification";
import { ChallengeVerification } from "./ChallengeVerification";
import { VoiceVerification } from "./VoiceVerification";
import { ItemRecognitionVerification } from "./ItemRecognitionVerification";
import { TrackingVerification } from "./TrackingVerification";
import { FeedbackVerification } from "./FeedbackVerification";

interface Task {
  id: string; title: string; description?: string | null; category?: string | null;
  verification_type: string; points_reward: number;
  task_config?: { prompt?: string; item?: string; metric?: string; target?: number; lat?: number; lng?: number; radius?: number; name?: string };
}
interface Props {
  open: boolean; onOpenChange: (open: boolean) => void; task: Task | null; userId: string; userLevel?: number;
  onVerificationComplete: (taskId: string, proofUrl?: string, data?: Record<string, unknown>) => void;
}
export function TaskVerificationModal({ open, onOpenChange, task, userId, onVerificationComplete }: Props) {
  if (!task || !open) return null;
  const cancel = () => onOpenChange(false);
  const complete = (path?: string, data?: Record<string, unknown>) => { onVerificationComplete(task.id, path, data); cancel(); };
  const config = task.task_config || {};
  const render = () => {
    switch (task.verification_type) {
      case 'article': case 'quiz': case 'timed_quiz':
        return <ChallengeVerification taskId={task.id} onCancel={cancel} onComplete={() => complete(undefined, { article_passed: true, quiz_passed: true })} />;
      case 'screenshot': case 'photo':
        return <ScreenshotVerification taskId={task.id} userId={userId} capture={task.verification_type === 'photo'}
          title={task.verification_type === 'photo' ? 'Photo submission' : 'Screenshot proof'}
          hint={config.prompt || task.description || task.title} onCancel={cancel} onComplete={(path) => complete(path)} />;
      case 'url':
        return <UrlVerification taskId={task.id} taskTitle={task.title} taskDescription={task.description || undefined}
          onCancel={cancel} onComplete={(url) => complete(undefined, { submitted_url: url })} />;
      case 'gps':
        return <GPSVerification taskId={task.id} taskTitle={task.title}
          targetLocation={config.lat !== undefined && config.lng !== undefined ? { lat: config.lat, lng: config.lng, radius: config.radius || 50000, name: config.name || task.title } : undefined}
          onCancel={cancel} onComplete={(coords) => complete(undefined, coords)} />;
      case 'voice':
        return <VoiceVerification taskId={task.id} userId={userId} prompt={config.prompt || task.description || task.title} onCancel={cancel} onComplete={(path) => complete(path)} />;
      case 'image_recognition':
        return <ItemRecognitionVerification taskId={task.id} userId={userId} item={config.item || task.title} onCancel={cancel} onComplete={(path) => complete(path)} />;
      case 'tracking':
        return <TrackingVerification metric={config.metric} target={config.target} onCancel={cancel} onComplete={() => complete()} />;
      case 'feedback':
        return <FeedbackVerification taskId={task.id} product={task.title} onCancel={cancel} onComplete={() => complete()} />;
      default:
        return <p className="text-sm text-muted-foreground">This task is unavailable.</p>;
    }
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto"><DialogHeader>
    <DialogTitle className="text-center">{task.title}</DialogTitle><DialogDescription className="sr-only">Complete the task verification</DialogDescription>
  </DialogHeader>{render()}</DialogContent></Dialog>;
}
