import { describe, expect, it } from 'vitest';
import type { Priority } from '@/types/priority';
import type { Task } from '@/types/task';
import { deliverableWeight, isPastDue, ordinaryTasks, processWorkloadFor, workloadFor } from './centralMetrics';
import { isInPeriod, periodStart } from './period';

const task = (overrides: Partial<Task>): Task => ({
  id: 't',
  client_id: 'c1',
  title: 'Tarefa',
  completed: false,
  assigned_to: ['Patrick'],
  due_date: null,
  priority_id: null,
  parent_task_id: null,
  created_at: '2026-11-01T12:00:00Z',
  completed_at: null,
  sort_order: 0,
  ...overrides,
} as Task);

const priority = (overrides: Partial<Priority>): Priority => ({
  id: 'p',
  client_id: 'c1',
  title: 'Prioridade',
  status: 'pendente',
  assigned_to: ['Patrick'],
  due_date: null,
  created_at: '2026-11-01T12:00:00Z',
  completed_at: null,
  ...overrides,
} as Priority);

const today = new Date(2026, 10, 12);

describe('isPastDue', () => {
  it('does not mark a task due today as late, whatever the time zone', () => {
    expect(isPastDue('2026-11-12', today)).toBe(false);
    expect(isPastDue('2026-11-11', today)).toBe(true);
    expect(isPastDue(null, today)).toBe(false);
  });
});

describe('workloadFor', () => {
  const tasks = ordinaryTasks([
    task({ id: 'a', due_date: '2026-11-10' }),
    task({ id: 'b' }),
    task({ id: 'c', completed: true, due_date: '2026-11-01' }),
    task({ id: 'd', assigned_to: ['Celine'], due_date: '2026-11-01' }),
    task({ id: 'root', priority_id: 'p1', due_date: '2026-11-01' }),
    task({ id: 'child', parent_task_id: 'root' }),
  ]);
  const priorities = [
    priority({ id: 'p1', due_date: '2026-11-05' }),
    priority({ id: 'p2', status: 'concluida', due_date: '2026-11-05' }),
    priority({ id: 'p3', assigned_to: ['Celine'] }),
  ];

  it('excludes tasks inside a priority tree, as the Tasks tab does', () => {
    expect(tasks.map(item => item.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('counts one collaborator', () => {
    expect(workloadFor('Patrick', tasks, priorities, today)).toEqual({
      openTasks: 2, openPriorities: 1, scheduledPriorities: 0, overdueTasks: 1, overduePriorities: 1, overdue: 2,
    });
  });

  it('counts the whole team when no name is given', () => {
    expect(workloadFor(null, tasks, priorities, today)).toEqual({
      openTasks: 3, openPriorities: 2, scheduledPriorities: 0, overdueTasks: 2, overduePriorities: 1, overdue: 3,
    });
  });

  it('sets planned priorities apart, as the priorities list does', () => {
    const allTasks = [task({ id: 'root', priority_id: 'p1', scheduled_for: '2026-12-01' })];
    expect(workloadFor('Patrick', [], priorities, today, allTasks)).toMatchObject({
      openPriorities: 0, scheduledPriorities: 1, overduePriorities: 0,
    });
  });
});

describe('period', () => {
  const now = new Date(2026, 10, 12, 15);

  it('starts this month and this year on the first day', () => {
    expect(periodStart('month', now)).toBe(new Date(2026, 10, 1).getTime());
    expect(periodStart('year', now)).toBe(new Date(2026, 0, 1).getTime());
    expect(periodStart('all', now)).toBeNull();
  });

  it('keeps records without a date and drops older ones', () => {
    expect(isInPeriod(null, '30d', now)).toBe(true);
    expect(isInPeriod(new Date(2026, 9, 20).toISOString(), '30d', now)).toBe(true);
    expect(isInPeriod(new Date(2026, 8, 1).toISOString(), '30d', now)).toBe(false);
  });
});

describe('processWorkloadFor', () => {
  const tasks = [
    task({ id: 'a', weight: 5, status: 'pendente', due_date: '2026-11-10' }),
    task({ id: 'b', weight: 2, status: 'pendente', scheduled_for: '2026-11-20' }),
    task({ id: 'c', weight: 3, status: 'concluida', completed: true }),
    task({ id: 'step', parent_task_id: 'c', assigned_to: ['Gabi'], status: 'pendente' }),
    task({ id: 'd', weight: 4, status: 'pendente', assigned_to: ['Celine'] }),
    task({ id: 'd1', parent_task_id: 'd', assigned_to: ['Patrick'], status: 'pendente' }),
  ];

  it('counts open processes, planned apart, Máxima and overdue for the team', () => {
    expect(processWorkloadFor(null, tasks, today)).toEqual({
      openProcesses: 2, maximumProcesses: 1, plannedProcesses: 1, overdue: 1,
    });
  });

  it('includes processes where the collaborator has an open step', () => {
    expect(processWorkloadFor('Patrick', tasks, today).openProcesses).toBe(2);
    expect(processWorkloadFor('Celine', tasks, today).openProcesses).toBe(1);
    expect(processWorkloadFor('Gabi', tasks, today).openProcesses).toBe(0);
  });

  it('does not count another collaborator future period as active work', () => {
    const recurring = [
      task({ id: 'mother', recurrence: 'custom', assigned_to: ['Celine'] }),
      task({ id: 'nov', parent_task_id: 'mother', recurrence_origin_id: 'mother', due_date: '2026-11-20', assigned_to: ['Celine'] }),
      task({ id: 'dec', parent_task_id: 'mother', recurrence_origin_id: 'mother', due_date: '2026-12-11', assigned_to: ['Gabi'] }),
    ];
    expect(processWorkloadFor('Gabi', recurring, today).openProcesses).toBe(0);
    expect(processWorkloadFor('Gabi', recurring, new Date(2026, 11, 1)).openProcesses).toBe(1);
  });
});

describe('deliverableWeight', () => {
  const taskById = new Map([['t5', { weight: 5, priority: 'urgente' as const }]]);
  const priorityById = new Map([['p3', { weight: 3 }]]);

  it('uses the weight of the process, then the old priority, then 1', () => {
    expect(deliverableWeight({ source_task_id: 't5', source_priority_id: 'p3' }, taskById, priorityById)).toBe(5);
    expect(deliverableWeight({ source_task_id: null, source_priority_id: 'p3' }, taskById, priorityById)).toBe(3);
    expect(deliverableWeight({ source_task_id: null, source_priority_id: null }, taskById, priorityById)).toBe(1);
  });
});
