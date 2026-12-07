export const TASK_TYPES = {
  article: 'Article', url: 'Link', screenshot: 'Screenshot', photo: 'Photo submission',
  voice: 'Voice recording', gps: 'Location verification', image_recognition: 'Item recognition',
  quiz: 'Quiz', timed_quiz: 'Timed quiz', tracking: 'In-app tracking', feedback: 'Product feedback',
} as const;
export type FeedTaskType = keyof typeof TASK_TYPES;
export function isFeedTask(task: { verification_type?: string | null }): boolean {
  return Object.prototype.hasOwnProperty.call(TASK_TYPES, task.verification_type || '');
}
export function taskTypeLabel(type: string | null | undefined): string {
  return TASK_TYPES[type as FeedTaskType] || 'Unavailable';
}
