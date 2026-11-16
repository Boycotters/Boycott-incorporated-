import { describe, expect, test } from 'bun:test';
import { orderEarnTasks, type OrderableTask } from './task-ordering';

const regular: OrderableTask[] = Array.from({ length: 20 }, (_, i) => ({ id: `regular-${i}`, category: 'learning' }));
const partners: OrderableTask[] = [
  { id: 'business', category: 'social', business_campaign_id: 'campaign', priority: 5 },
  { id: 'partnership', category: 'partnership', priority: 4 },
  { id: 'partnered', category: 'partnered', priority: 3 },
  { id: 'sponsored', category: 'sponsored', priority: 2 },
  { id: 'partner', category: 'partner', priority: 1 },
];

describe('Earn task ordering', () => {
  test('business and partnered tasks occupy the top five ahead of regular tasks', () => {
    const ordered = orderEarnTasks([...regular, ...partners], new Set(), 0);
    expect(ordered.slice(0, 5).map(task => task.id)).toEqual(partners.map(task => task.id));
  });

  test('partnered tasks ignore the four-hour shuffle', () => {
    const input = [...regular, ...partners];
    const first = orderEarnTasks(input, new Set(), 0);
    const next = orderEarnTasks(input, new Set(), 4 * 60 * 60 * 1000);
    expect(next.slice(0, 5)).toEqual(first.slice(0, 5));
    expect(next.slice(5)).not.toEqual(first.slice(5));
  });

  test('completed tasks never return to the available list', () => {
    const result = orderEarnTasks([...regular, ...partners], new Set(['business', 'regular-0']), 0);
    expect(result.some(task => task.id === 'business' || task.id === 'regular-0')).toBe(false);
    expect(result[0]?.id).toBe('partnership');
  });

  test('additional partnered tasks are retained ahead of regular tasks', () => {
    const result = orderEarnTasks([...regular, ...partners, { id: 'sixth', category: 'partnership' }], new Set(), 0);
    expect(result[5]?.id).toBe('sixth');
    expect(result).toHaveLength(26);
  });
});