import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Client } from '@/types/client';
import type { Task } from '@/types/task';
import { TaskModal } from './TaskModal';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ collaborators: [] }) }));
vi.mock('@/hooks/useClientWorkItems', () => ({
  useClientWorkItems: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }),
}));

const client = { id: 'client-1', name: 'Cliente Teste', initials: 'CT', logoUrl: '' } as Client;
const task = (id: string, overrides: Partial<Task> = {}): Task => ({
  id, client_id: client.id, title: id, description: null, completed: false, status: 'pendente',
  assigned_to: [], created_at: '2026-12-01T12:00:00Z', completed_at: null, due_date: null,
  scheduled_for: null, priority: 'normal', weight: 2, modality: 'levantamento', priority_id: null,
  parent_task_id: null, sort_order: 0, source_comment_id: null, recurrence: 'none',
  recurrence_origin_id: null, updated_at: '2026-12-01T12:00:00Z',
  ...overrides,
} as Task);

describe('Central do Cliente — processos', () => {
  it('keeps future planned and completed processes grouped but searchable', () => {
    render(<MemoryRouter><TaskModal
      isOpen onClose={vi.fn()} client={client}
      tasks={[
        task('Processo ativo'),
        task('Processo planejado', { scheduled_for: '2099-12-31' }),
        task('Processo concluído', { completed: true, status: 'concluida' }),
      ]}
      dependencies={[]} templates={[]} initialView="all"
      onAddTask={vi.fn(async () => true)} onToggleComplete={vi.fn(async () => true)}
      onUpdateTask={vi.fn(async () => true)} onDeleteTask={vi.fn(async () => true)}
      onAddTaskFromTemplate={vi.fn(async () => true)} onSetTaskDependencies={vi.fn(async () => true)}
    /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: /1\s*Processos ativos/ }));
    expect(screen.getByText('Processos ativos (1)')).toBeInTheDocument();
    expect(screen.getByText('Processo ativo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Planejados (1)' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Concluídos (1)' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Processo planejado')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar processos deste cliente'), { target: { value: 'planejado' } });
    expect(screen.getByText('Processo planejado')).toBeInTheDocument();
    expect(screen.queryByText('Processo ativo')).not.toBeInTheDocument();
  });
});
