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

export function orderEarnTasks<T extends OrderableTask>(
  tasks: readonly T[] | null | undefined,
  completedIds: ReadonlySet<string>,
  now = Date.now(),
): T[] {
  const available = (tasks || []).filter(task => !completedIds.has(task.id));
  const pinned = available.filter(isPartneredTask).sort((a, b) =>
    (b.priority ?? 0) - (a.priority ?? 0) ||
    (b.created_at || '').localeCompare(a.created_at || '') || a.id.localeCompare(b.id),
  );
  const bucket = Math.floor(now / (1000 * 60 * 60 * 4));
  const rest = available.filter(task => !isPartneredTask(task)).map(task => ({
    task,
    key: Array.from(`${task.id}-${bucket}`).reduce((hash, char) =>
      (hash * 33 + char.charCodeAt(0)) >>> 0, 5381),
  })).sort((a, b) => a.key - b.key || a.task.id.localeCompare(b.task.id)).map(entry => entry.task);
  return [...pinned, ...rest];
}