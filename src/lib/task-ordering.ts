export interface OrderableTask {
  id: string;
  category?: string | null;
  business_campaign_id?: string | null;
  priority?: number | null;
  created_at?: string | null;
}

export function isPartneredTask(task: OrderableTask): boolean {
  return Boolean(task.business_campaign_id) ||
    ['partnership', 'partnered', 'partner', 'sponsored'].includes((task.category || '').trim().toLowerCase());
}

export function pinPartneredTasks<T extends OrderableTask>(tasks: readonly T[]): T[] {
  const pinned = tasks.filter(isPartneredTask).sort((a, b) =>
    (b.priority ?? 0) - (a.priority ?? 0) ||
    (b.created_at || '').localeCompare(a.created_at || '') || a.id.localeCompare(b.id),
  );
  return [...pinned, ...tasks.filter(task => !isPartneredTask(task))];
}

export function orderEarnTasks<T extends OrderableTask>(
  tasks: readonly T[] | null | undefined,
  completedIds: ReadonlySet<string>,
  now = Date.now(),
  rotationHours = 4,
): T[] {
  const available = (tasks || []).filter(task => !completedIds.has(task.id));
  const bucket = Math.floor(now / (1000 * 60 * 60 * rotationHours));
  const rest = available.filter(task => !isPartneredTask(task)).map(task => ({
    task,
    key: Array.from(`${bucket}-${task.id}`).reduce((hash, char) =>
      Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261),
  })).sort((a, b) => a.key - b.key || a.task.id.localeCompare(b.task.id)).map(entry => entry.task);
  return pinPartneredTasks([...available.filter(isPartneredTask), ...rest]);
}