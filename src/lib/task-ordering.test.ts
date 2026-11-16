/// <reference types="node" />
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { orderEarnTasks, pinPartneredTasks, type OrderableTask } from './task-ordering';

const regular: OrderableTask[] = Array.from({ length: 20 }, (_, i) => ({ id: `regular-${i}`, category: 'learning' }));
const partners: OrderableTask[] = [
  { id: 'business', category: 'social', business_campaign_id: 'campaign', priority: 5 },
  { id: 'partnership', category: 'partnership', priority: 4 },
  { id: 'partnered', category: 'partnered', priority: 3 },
  { id: 'sponsored', category: 'sponsored', priority: 2 },
  { id: 'partner', category: 'partner', priority: 1 },
];

describe('Earn task ordering', () => {
  test('Discover pins partners before limiting trending and search results', () => {
    const input = [...regular, ...partners];
    assert.deepEqual(orderEarnTasks(input, new Set(), 0, 3).slice(0, 5), partners);
    assert.deepEqual(pinPartneredTasks(input).slice(0, 5), partners);
  });

  test('survey pinning preserves the original order of regular tasks', () => {
    assert.deepEqual(pinPartneredTasks([...regular, ...partners]).slice(5), regular);
  });

  test('business and partnered tasks occupy the top five ahead of regular tasks', () => {
    const ordered = orderEarnTasks([...regular, ...partners], new Set(), 0);
    assert.deepEqual(ordered.slice(0, 5).map(task => task.id), partners.map(task => task.id));
  });

  test('partnered tasks ignore the four-hour shuffle', () => {
    const input = [...regular, ...partners];
    const first = orderEarnTasks(input, new Set(), 0);
    const next = orderEarnTasks(input, new Set(), 4 * 60 * 60 * 1000);
    assert.deepEqual(next.slice(0, 5), first.slice(0, 5));
    assert.notDeepEqual(next.slice(5), first.slice(5));
  });

  test('completed tasks never return to the available list', () => {
    const result = orderEarnTasks([...regular, ...partners], new Set(['business', 'regular-0']), 0);
    assert.equal(result.some(task => task.id === 'business' || task.id === 'regular-0'), false);
    assert.equal(result[0]?.id, 'partnership');
  });

  test('additional partnered tasks are retained ahead of regular tasks', () => {
    const result = orderEarnTasks([...regular, ...partners, { id: 'sixth', category: 'partnership' }], new Set(), 0);
    assert.equal(result[5]?.id, 'sixth');
    assert.equal(result.length, 26);
  });
});