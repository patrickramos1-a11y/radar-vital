import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { Task, TaskDependency, TaskFormData, TaskTemplate } from '@/types/task';
import { toast } from 'sonner';
import { ActivityLogger } from '@/lib/activityLogger';
import { assigneeMatches } from '@/lib/taskAssignee';
import { useAuth } from '@/contexts/AuthContext';
import { actorName } from '@/lib/auth';
import { format } from 'date-fns';
import { canCompleteTask } from '@/lib/taskOperations';
import { normalizeProcessWeight, urgencyForWeight, weightForUrgency } from '@/lib/processWeight';
import { buildFollowUpStep, pendingFollowUpSteps } from '@/lib/recurringFollowUp';
import { isTaskActiveNow, processDayKey } from '@/lib/processModel';

type TaskRow = Database['public']['Tables']['tasks']['Row'];
type TaskInsert = Database['public']['Tables']['tasks']['Insert'];
type TaskPriorityAutomationRpc = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ error: { code?: string; message: string } | null }>;
type FinishTaskRpc = (fn: string, args: Record<string, unknown>) => Promise<{
  error: { message: string } | null;
}>;

const LOCAL_WORKSPACE_PREVIEW = import.meta.env.VITE_CLIENT_WORKSPACE_PREVIEW === 'true';
const LOCAL_WORKSPACE_KEY = 'radar-vital:client-workspace-preview:v1';
const LOCAL_WORKSPACE_EVENT = 'radar-vital:client-workspace-preview-change';

const isOpenTask = (task: Task) => !task.completed && task.status !== 'cancelada';

const PREVIEW_TEMPLATES: TaskTemplate[] = [
  {
    id: 'preview-documents',
    name: 'Solicitação de documentos',
    description: 'Organiza a coleta, conferência e retorno de documentos do cliente.',
    default_title: 'Solicitar e conferir documentos',
    default_description: 'Registrar quais documentos são necessários, solicitar ao cliente e conferir o material recebido.',
    default_priority: 'normal',
    subtasks: ['Listar documentos necessários', 'Solicitar documentos ao cliente', 'Conferir documentos recebidos', 'Registrar pendências', 'Confirmar recebimento ao cliente'],
    is_active: true,
  },
  {
    id: 'preview-environmental-protocol',
    name: 'Protocolo ambiental',
    description: 'Etapas essenciais para preparar e protocolar uma demanda ambiental.',
    default_title: 'Preparar protocolo ambiental',
    default_description: 'Consolidar documentos, revisar o processo, realizar o protocolo e registrar o comprovante.',
    default_priority: 'alta',
    subtasks: ['Conferir documentos do processo', 'Preparar requerimento', 'Realizar revisão final', 'Protocolar no órgão', 'Registrar número e comprovante'],
    is_active: true,
  },
  {
    id: 'preview-client-return',
    name: 'Retorno ao cliente',
    description: 'Fluxo curto para organizar acompanhamento e devolutiva.',
    default_title: 'Realizar retorno ao cliente',
    default_description: 'Reunir o contexto da demanda, confirmar o andamento e registrar a devolutiva realizada.',
    default_priority: 'normal',
    subtasks: ['Reunir informações atualizadas', 'Preparar devolutiva', 'Contatar o cliente', 'Registrar resultado do contato'],
    is_active: true,
  },
];

interface LocalWorkspaceState {
  tasks: Task[];
  dependencies: TaskDependency[];
}

function readLocalWorkspace(): LocalWorkspaceState | null {
  if (!LOCAL_WORKSPACE_PREVIEW || typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(LOCAL_WORKSPACE_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as LocalWorkspaceState;
    return {
      ...parsed,
      tasks: parsed.tasks.map((task) => ({ ...task, modality: task.modality || 'levantamento', scheduled_for: task.scheduled_for || null, external_url: task.external_url || null, weight: normalizeProcessWeight(task.weight, weightForUrgency(task.priority)) })),
    };
  } catch {
    return null;
  }
}

function writeLocalWorkspace(state: LocalWorkspaceState) {
  window.localStorage.setItem(LOCAL_WORKSPACE_KEY, JSON.stringify(state));
  window.dispatchEvent(new CustomEvent(LOCAL_WORKSPACE_EVENT));
}

function createLocalTask(clientId: string, data: TaskFormData, createdBy?: string): Task {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    client_id: clientId,
    title: data.title,
    description: data.description?.trim() || null,
    external_url: data.external_url?.trim() || null,
    completed: data.status === 'concluida',
    status: data.status || 'pendente',
    assigned_to: data.assigned_to.slice(0, 1),
    created_by: createdBy || null,
    created_at: now,
    completed_at: data.status === 'concluida' ? now : null,
    due_date: data.due_date || null,
    scheduled_for: data.scheduled_for || null,
    priority: data.weight ? urgencyForWeight(data.weight) : data.priority || 'normal',
    weight: data.weight ? normalizeProcessWeight(data.weight) : weightForUrgency(data.priority),
    weight_changed_at: now,
    modality: data.modality || 'levantamento',
    parent_task_id: data.parent_task_id || null,
    sort_order: data.sort_order || 0,
    source_comment_id: data.source_comment_id || null,
    recurrence: data.recurrence || 'none',
    recurrence_interval: data.recurrence === 'custom' ? data.recurrence_interval ?? null : null,
    recurrence_unit: data.recurrence === 'custom' ? data.recurrence_unit ?? null : null,
    recurrence_origin_id: null,
    updated_at: now,
  };
}

/** O banco exige intervalo só na repetição 'custom' (tasks_recurrence_custom_check). */
function recurrenceColumns(data: Pick<TaskFormData, 'recurrence' | 'recurrence_interval' | 'recurrence_unit'>) {
  if (!data.recurrence) return {};
  return data.recurrence === 'custom'
    ? { recurrence: data.recurrence, recurrence_interval: data.recurrence_interval ?? null, recurrence_unit: data.recurrence_unit ?? null }
    : { recurrence: data.recurrence, recurrence_interval: null, recurrence_unit: null };
}

/** Colunas do acompanhamento recorrente, só quando o formulário as envia. */
function followUpColumns(data: TaskFormData) {
  if (data.recurrence_anchor_date === undefined) return {};
  return {
    recurrence_anchor_date: data.recurrence_anchor_date ?? null,
    recurrence_anchor_label: data.recurrence_anchor_label ?? null,
    recurrence_first: data.recurrence_first ?? null,
    recurrence_end_date: data.recurrence_end_date ?? null,
    recurrence_max_count: data.recurrence_max_count ?? null,
    recurrence_lead_days: data.recurrence_lead_days ?? 0,
  };
}

// Etapas de período: a cada carga das tarefas, cria só as que faltam. Só na
// versão publicada: o modo de desenvolvimento usa o mesmo banco de produção.
const RECURRING_STEPS_ENABLED = import.meta.env.PROD && !LOCAL_WORKSPACE_PREVIEW;
let recurringStepsRunning = false;

/**
 * Grava as etapas de período que faltam. Se outra aba criou a mesma etapa no
 * meio do caminho, o índice único recusa (23505) e a etapa é só ignorada.
 */
async function createPeriodSteps(steps: TaskInsert[]): Promise<TaskRow[]> {
  if (!steps.length) return [];
  const batch = await supabase.from('tasks').insert(steps).select('*');
  if (!batch.error) return batch.data ?? [];
  if (batch.error.code !== '23505') {
    console.warn('Recurring process steps were not created:', batch.error.message);
    return [];
  }
  const created: TaskRow[] = [];
  for (const step of steps) {
    const single = await supabase.from('tasks').insert(step).select('*').single();
    if (single.data) created.push(single.data);
    else if (single.error && single.error.code !== '23505') console.warn('Recurring process step was not created:', single.error.message);
  }
  return created;
}

const dbRowToTask = (row: TaskRow): Task => ({
  id: row.id,
  client_id: row.client_id,
  title: row.title,
  description: row.description ?? null,
  external_url: row.external_url ?? null,
  completed: row.completed,
  status: (row.status as Task['status']) || (row.completed ? 'concluida' : 'pendente'),
  assigned_to: Array.isArray(row.assigned_to) ? row.assigned_to.slice(0, 1) : row.assigned_to ? [row.assigned_to] : [],
  created_by: row.created_by ?? null,
  created_at: row.created_at,
  completed_at: row.completed_at,
  due_date: row.due_date || null,
  scheduled_for: row.scheduled_for || null,
  priority: (row.priority as Task['priority']) || 'normal',
  priority_changed_at: row.priority_changed_at,
  weight: normalizeProcessWeight(row.weight, weightForUrgency(row.priority as Task['priority'])),
  weight_changed_at: row.weight_changed_at,
  modality: (row.modality as Task['modality']) || 'levantamento',
  priority_id: row.priority_id ?? null,
  parent_task_id: row.parent_task_id ?? null,
  sort_order: row.sort_order ?? 0,
  source_comment_id: row.source_comment_id ?? null,
  recurrence: (row.recurrence as Task['recurrence']) || 'none',
  recurrence_interval: row.recurrence_interval ?? null,
  recurrence_unit: (row.recurrence_unit as Task['recurrence_unit']) ?? null,
  recurrence_origin_id: row.recurrence_origin_id ?? null,
  recurrence_anchor_date: row.recurrence_anchor_date ?? null,
  recurrence_anchor_label: row.recurrence_anchor_label ?? null,
  recurrence_first: (row.recurrence_first as Task['recurrence_first']) ?? null,
  recurrence_end_date: row.recurrence_end_date ?? null,
  recurrence_max_count: row.recurrence_max_count ?? null,
  recurrence_lead_days: row.recurrence_lead_days ?? 0,
  recurrence_paused_at: row.recurrence_paused_at ?? null,
  updated_at: row.updated_at ?? row.created_at,
});

export function useTasks() {
  const { currentUser } = useAuth();
  const currentUserName = actorName(currentUser);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dependencies, setDependencies] = useState<TaskDependency[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTasks = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (LOCAL_WORKSPACE_PREVIEW) {
        const taskResult = await supabase.from('tasks').select('*').order('created_at', { ascending: false });
        if (taskResult.error) throw taskResult.error;
        const stored = readLocalWorkspace();
        const previewState = stored ?? {
          tasks: (taskResult.data || []).map(dbRowToTask),
          dependencies: [],
        };
        if (!stored) writeLocalWorkspace(previewState);
        setTasks(previewState.tasks);
        setDependencies(previewState.dependencies);
        setTemplates(PREVIEW_TEMPLATES);
        return;
      }

      // Idempotente: desde Processos v2 so sobe o peso dos processos parados
      // que vieram do envelhecimento; nao cria mais prioridades.
      const { error: automationError } = await (supabase.rpc as unknown as TaskPriorityAutomationRpc)(
        'reconcile_stale_task_priorities',
        { p_actor_name: currentUserName || 'Sistema' },
      );

      if (automationError && automationError.code !== '42883') {
        console.warn('Task priority automation was not applied:', automationError.message);
      }

      const [taskResult, dependencyResult, templateResult] = await Promise.all([
        supabase.from('tasks').select('*').order('created_at', { ascending: false }),
        supabase.from('task_dependencies').select('*'),
        supabase.from('task_templates').select('*').eq('is_active', true).order('name'),
      ]);

      if (taskResult.error) throw taskResult.error;
      if (dependencyResult.error) throw dependencyResult.error;
      if (templateResult.error) throw templateResult.error;
      let loadedTasks = (taskResult.data || []).map(dbRowToTask);
      const missingSteps = RECURRING_STEPS_ENABLED
        ? pendingFollowUpSteps(loadedTasks, format(new Date(), 'yyyy-MM-dd'), currentUserName || null)
        : [];
      if (missingSteps.length && !recurringStepsRunning) {
        recurringStepsRunning = true;
        try {
          const created = await createPeriodSteps(missingSteps);
          if (created.length) loadedTasks = [...created.map(dbRowToTask), ...loadedTasks];
        } finally {
          recurringStepsRunning = false;
        }
      }
      setTasks(loadedTasks);
      setDependencies((dependencyResult.data || []) as TaskDependency[]);
      setTemplates((templateResult.data || []).map((template) => ({
        ...template,
        default_priority: template.default_priority as TaskTemplate['default_priority'],
        subtasks: Array.isArray(template.subtasks)
          ? template.subtasks.filter((item): item is string => typeof item === 'string')
          : [],
      })));
    } catch (error) {
      console.error('Error fetching tasks:', error);
      setError('Não foi possível carregar as tarefas.');
      toast.error('Erro ao carregar tarefas');
    } finally {
      setIsLoading(false);
    }
  }, [currentUserName]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    if (!LOCAL_WORKSPACE_PREVIEW) return;
    const syncLocalWorkspace = () => {
      const stored = readLocalWorkspace();
      if (!stored) return;
      setTasks(stored.tasks);
      setDependencies(stored.dependencies);
    };
    window.addEventListener(LOCAL_WORKSPACE_EVENT, syncLocalWorkspace);
    return () => window.removeEventListener(LOCAL_WORKSPACE_EVENT, syncLocalWorkspace);
  }, []);

  const createTask = useCallback(async (
    clientId: string,
    data: TaskFormData,
    clientName?: string,
    refresh = true,
  ): Promise<Task | null> => {
    try {
      if (LOCAL_WORKSPACE_PREVIEW) {
        const created = createLocalTask(clientId, data, currentUserName);
        writeLocalWorkspace({ tasks: [created, ...tasks], dependencies });
        return created;
      }

      const insertPayload: TaskInsert = {
        client_id: clientId,
        title: data.title,
        description: data.description?.trim() || null,
        assigned_to: data.assigned_to.slice(0, 1),
        created_by: currentUserName || null,
        due_date: data.due_date || null,
        scheduled_for: data.scheduled_for || null,
        priority: data.weight ? urgencyForWeight(data.weight) : data.priority || 'normal',
        ...(data.weight ? { weight: normalizeProcessWeight(data.weight) } : {}),
        modality: data.modality || 'levantamento',
        status: data.status || 'pendente',
        parent_task_id: data.parent_task_id || null,
        source_comment_id: data.source_comment_id || null,
        recurrence: data.recurrence || 'none',
        ...recurrenceColumns(data),
        ...followUpColumns(data),
        sort_order: data.sort_order || 0,
        ...(data.external_url?.trim() ? { external_url: data.external_url.trim() } : {}),
      };

      let result = await supabase.from('tasks').insert(insertPayload).select('*').single();
      if (result.error?.code === 'PGRST204' && result.error.message.includes('created_by')) {
        const { created_by: _createdBy, ...legacyPayload } = insertPayload;
        result = await supabase.from('tasks').insert(legacyPayload).select('*').single();
      }

      if (result.error) throw result.error;
      if (refresh) await fetchTasks();
      ActivityLogger.createTask(currentUserName, clientName || 'Cliente', clientId, data.title);
      return dbRowToTask(result.data);
    } catch (error) {
      console.error('Error adding task:', error);
      toast.error('Erro ao criar tarefa');
      return null;
    }
  }, [currentUserName, dependencies, fetchTasks, tasks]);

  /**
   * Acompanhamento recorrente: cria o processo-mãe e, junto, as etapas das
   * datas marcadas na projeção. As demais datas nascem sozinhas, uma por vez.
   */
  const createFollowUp = useCallback(async (clientId: string, data: TaskFormData, stepDates: string[], clientName?: string) => {
    const mother = await createTask(clientId, data, clientName, false);
    if (!mother) return false;
    const steps = [...new Set(stepDates)].sort().map(date => buildFollowUpStep(mother, date, currentUserName || null));
    if (steps.length) await createPeriodSteps(steps);
    await fetchTasks();
    return true;
  }, [createTask, currentUserName, fetchTasks]);

  /** Lança datas do acompanhamento como etapas (ex.: uma data passada que passou a contar). */
  const addFollowUpSteps = useCallback(async (mother: Task, dates: string[]) => {
    try {
      const created = await createPeriodSteps([...new Set(dates)].sort().map(date => buildFollowUpStep(mother, date, currentUserName || null)));
      await fetchTasks();
      return created.length > 0;
    } catch (error) {
      console.error('Error adding follow-up steps:', error);
      toast.error('Erro ao lançar a data');
      return false;
    }
  }, [currentUserName, fetchTasks]);

  /** Encerra o acompanhamento: as datas em aberto ficam dispensadas e o processo-mãe é concluído. */
  const closeFollowUp = useCallback(async (motherId: string) => {
    try {
      const dismiss = await supabase.from('tasks').update({ status: 'cancelada', completed: false })
        .eq('parent_task_id', motherId).eq('recurrence_origin_id', motherId).eq('completed', false).neq('status', 'cancelada');
      if (dismiss.error) throw dismiss.error;
      const finish = await supabase.from('tasks').update({ status: 'concluida', completed: true }).eq('id', motherId);
      if (finish.error) throw finish.error;
      await fetchTasks();
      toast.success('Acompanhamento encerrado');
      return true;
    } catch (error) {
      console.error('Error closing follow-up:', error);
      toast.error('Não foi possível encerrar. Confira se há etapas fixas em aberto.');
      await fetchTasks();
      return false;
    }
  }, [fetchTasks]);

  const addTask = useCallback(async (clientId: string, data: TaskFormData, clientName?: string) => {
    const task = await createTask(clientId, data, clientName);
    if (task) toast.success(data.parent_task_id ? 'Etapa criada!' : 'Processo criado!');
    return !!task;
  }, [createTask]);

  const addTaskFromTemplate = useCallback(async (
    clientId: string,
    template: TaskTemplate,
    overrides: Partial<TaskFormData>,
    clientName?: string,
  ) => {
    if (LOCAL_WORKSPACE_PREVIEW) {
      const parent = createLocalTask(clientId, {
        title: overrides.title || template.default_title,
        description: overrides.description ?? template.default_description ?? undefined,
        assigned_to: overrides.assigned_to || [],
        due_date: overrides.due_date,
        priority: overrides.priority || template.default_priority,
        modality: overrides.modality || 'levantamento',
        status: overrides.status || 'pendente',
        recurrence: overrides.recurrence || 'none',
      });
      const childTasks = template.subtasks.map((title, index) => createLocalTask(clientId, {
        title,
        assigned_to: overrides.assigned_to || [],
        priority: overrides.priority || template.default_priority,
        modality: overrides.modality || 'levantamento',
        parent_task_id: parent.id,
        sort_order: index,
      }));
      writeLocalWorkspace({ tasks: [parent, ...childTasks, ...tasks], dependencies });
      toast.success('Tarefa criada a partir do modelo');
      return true;
    }

    const parent = await createTask(clientId, {
      title: overrides.title || template.default_title,
      description: overrides.description ?? template.default_description ?? undefined,
      assigned_to: overrides.assigned_to || [],
      due_date: overrides.due_date,
      priority: overrides.priority || template.default_priority,
      modality: overrides.modality || 'levantamento',
      status: overrides.status || 'pendente',
      recurrence: overrides.recurrence || 'none',
    }, clientName, false);
    if (!parent) return false;

    if (template.subtasks.length > 0) {
      const { error } = await supabase.from('tasks').insert(template.subtasks.map((title, index) => ({
        client_id: clientId,
        title,
        assigned_to: overrides.assigned_to || [],
        priority: overrides.priority || template.default_priority,
        modality: overrides.modality || 'levantamento',
        parent_task_id: parent.id,
        status: 'pendente',
        sort_order: index,
      })));
      if (error) {
        console.error('Error adding template subtasks:', error);
        toast.error('A tarefa foi criada, mas as etapas não puderam ser adicionadas');
      }
    }

    await fetchTasks();
    toast.success('Tarefa criada a partir do modelo');
    return true;
  }, [createTask, dependencies, fetchTasks, tasks]);

  const updateTask = useCallback(async (taskId: string, data: Partial<Task>) => {
    if (data.assigned_to) data = { ...data, assigned_to: data.assigned_to.slice(0, 1) };
    if (data.recurrence) data = { ...data, ...recurrenceColumns(data) };
    const currentTask = tasks.find((task) => task.id === taskId);
    try {
      const isCompleting = data.completed === true || data.status === 'concluida';
      if (isCompleting && !canCompleteTask(taskId, tasks)) {
        const confirmMessage = currentTask && currentTask.recurrence !== 'none' && !currentTask.parent_task_id
          ? 'Este processo se repete e tem etapas abertas. Concluir encerra a repetição e conclui todas as etapas. Continuar?'
          : 'Este processo tem etapas abertas. Deseja concluir todas elas e o processo?';
        if (!window.confirm(confirmMessage)) return false;
        if (LOCAL_WORKSPACE_PREVIEW) {
          const descendants = new Set([taskId]);
          let changed = true;
          while (changed) {
            changed = false;
            for (const task of tasks) {
              if (task.parent_task_id && descendants.has(task.parent_task_id) && !descendants.has(task.id)) {
                descendants.add(task.id);
                changed = true;
              }
            }
          }
          const now = new Date().toISOString();
          writeLocalWorkspace({
            tasks: tasks.map(task => descendants.has(task.id)
              ? { ...task, completed: true, status: 'concluida', completed_at: task.completed_at || now, updated_at: now }
              : task),
            dependencies,
          });
          return true;
        }
        const { error: finishError } = await (supabase.rpc as unknown as FinishTaskRpc)('finish_priority_task', {
          p_task_id: taskId,
          p_finish_children: true,
        });
        if (finishError) throw finishError;
        await fetchTasks();
        return true;
      }

      if (LOCAL_WORKSPACE_PREVIEW) {
        if (!currentTask) return false;
        const now = new Date().toISOString();
        let completed = data.completed ?? currentTask.completed;
        let status = data.status ?? currentTask.status;
        let completedAt = currentTask.completed_at;

        if (data.completed === true || data.status === 'concluida') {
          completed = true;
          status = 'concluida';
          completedAt = completedAt || now;
        } else if (data.completed === false) {
          completed = false;
          status = currentTask.status === 'concluida' ? 'pendente' : status;
          completedAt = null;
        } else if (data.status) {
          completed = false;

          completedAt = null;
        }

        const updatedTask: Task = {
          ...currentTask,
          ...data,
          completed,
          status,
          completed_at: completedAt,
          updated_at: now,
        };
        // Processo-mãe (D-025): concluir encerra a repetição; não abre outro processo.
        writeLocalWorkspace({ tasks: tasks.map((item) => item.id === taskId ? updatedTask : item), dependencies });
        return true;
      }

      if (!currentTask) return false;
      const now = new Date().toISOString();
      const completed = data.completed === true || data.status === 'concluida'
        ? true
        : data.completed === false || Boolean(data.status)
          ? false
          : currentTask.completed;
      const status = data.completed === true
        ? 'concluida'
        : data.completed === false && currentTask.status === 'concluida'
          ? 'pendente'
          : data.status ?? currentTask.status;
      const completedAt = completed ? currentTask.completed_at || now : null;
      const optimisticTask: Task = {
        ...currentTask,
        ...data,
        completed,
        status,
        completed_at: completedAt,
        updated_at: now,
      };

      setTasks(current => current.map(task => task.id === taskId ? optimisticTask : task));

      const updateData: Database['public']['Tables']['tasks']['Update'] = {
        ...data,
        completed,
        status,
        completed_at: completedAt,
      };

      const { error } = await supabase
        .from('tasks')
        .update(updateData)
        .eq('id', taskId);

      if (error) throw error;
      // Processo-mãe (D-025): concluir encerra a repetição; os períodos nascem
      // como etapas ao abrir o sistema, não ao concluir.
      return true;
    } catch (error) {
      if (currentTask) {
        setTasks(current => current.map(task => task.id === taskId ? currentTask : task));
      }
      console.error('Error updating task:', error);
      toast.error('Erro ao atualizar tarefa');
      return false;
    }
  }, [dependencies, fetchTasks, tasks]);

  const bulkUpdateTasks = useCallback(async (
    taskIds: string[],
    data: Partial<Pick<Task, 'assigned_to' | 'priority' | 'modality' | 'scheduled_for'>>,
  ) => {
    if (data.assigned_to) data = { ...data, assigned_to: data.assigned_to.slice(0, 1) };
    const uniqueTaskIds = [...new Set(taskIds)];
    if (uniqueTaskIds.length === 0) return false;
    const previousTasks = tasks;

    try {
      if (LOCAL_WORKSPACE_PREVIEW) {
        const selectedIds = new Set(uniqueTaskIds);
        const now = new Date().toISOString();
        writeLocalWorkspace({
          tasks: tasks.map(task => selectedIds.has(task.id) ? { ...task, ...data, updated_at: now } : task),
          dependencies,
        });
        toast.success(`${uniqueTaskIds.length} tarefas atualizadas`);
        return true;
      }

      const selectedIds = new Set(uniqueTaskIds);
      const now = new Date().toISOString();
      setTasks(current => current.map(task => selectedIds.has(task.id) ? { ...task, ...data, updated_at: now } : task));

      const { error } = await supabase
        .from('tasks')
        .update(data)
        .in('id', uniqueTaskIds);

      if (error) throw error;
      toast.success(`${uniqueTaskIds.length} tarefas atualizadas`);
      return true;
    } catch (error) {
      setTasks(previousTasks);
      console.error('Error bulk updating tasks:', error);
      toast.error('Erro ao atualizar tarefas em massa');
      return false;
    }
  }, [dependencies, tasks]);

  const setTaskDependencies = useCallback(async (taskId: string, dependsOnIds: string[]) => {
    try {
      if (LOCAL_WORKSPACE_PREVIEW) {
        const nextDependencies = [
          ...dependencies.filter((item) => item.task_id !== taskId),
          ...dependsOnIds.map((dependsOnTaskId) => ({
            task_id: taskId,
            depends_on_task_id: dependsOnTaskId,
            created_at: new Date().toISOString(),
          })),
        ];
        writeLocalWorkspace({ tasks, dependencies: nextDependencies });
        toast.success('Dependências atualizadas');
        return true;
      }

      const { error: deleteError } = await supabase.from('task_dependencies').delete().eq('task_id', taskId);
      if (deleteError) throw deleteError;
      if (dependsOnIds.length > 0) {
        const { error: insertError } = await supabase.from('task_dependencies').insert(
          dependsOnIds.map((dependsOnTaskId) => ({ task_id: taskId, depends_on_task_id: dependsOnTaskId })),
        );
        if (insertError) throw insertError;
      }
      await fetchTasks();
      toast.success('Dependências atualizadas');
      return true;
    } catch (error) {
      console.error('Error updating task dependencies:', error);
      toast.error('Erro ao atualizar dependências');
      return false;
    }
  }, [dependencies, fetchTasks, tasks]);

  const deleteTask = useCallback(async (taskId: string, _clientName?: string) => {
    try {
      if (LOCAL_WORKSPACE_PREVIEW) {
        const removedIds = new Set([taskId, ...tasks.filter((task) => task.parent_task_id === taskId).map((task) => task.id)]);
        writeLocalWorkspace({
          tasks: tasks.filter((task) => !removedIds.has(task.id)),
          dependencies: dependencies.filter((item) => !removedIds.has(item.task_id) && !removedIds.has(item.depends_on_task_id)),
        });
        toast.success('Tarefa excluída');
        return true;
      }

      const { error } = await supabase.from('tasks').delete().eq('id', taskId);
      if (error) throw error;
      await fetchTasks();
      toast.success('Tarefa excluída');
      return true;
    } catch (error) {
      console.error('Error deleting task:', error);
      toast.error('Erro ao excluir tarefa');
      return false;
    }
  }, [dependencies, fetchTasks, tasks]);

  const toggleComplete = useCallback(async (taskId: string, _clientName?: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return false;
    const newCompleted = !task.completed;
    const result = await updateTask(taskId, { completed: newCompleted });
    return result;
  }, [tasks, updateTask]);

  const taskById = useMemo(() => new Map(tasks.map(task => [task.id, task])), [tasks]);
  const getActiveTasksForClient = useCallback((clientId: string) => {
    const day = processDayKey();
    return tasks.filter(task => task.client_id === clientId && isTaskActiveNow(task, taskById, day));
  }, [tasks, taskById]);

  const getTasksForClient = useCallback((clientId: string) => {
    return tasks.filter(t => t.client_id === clientId);
  }, [tasks]);

  const getActiveTaskCount = useCallback((clientId: string) => {
    const day = processDayKey();
    return tasks.filter(task => task.client_id === clientId && isTaskActiveNow(task, taskById, day)).length;
  }, [tasks, taskById]);

  const clientsWithActiveTasks = new Set(
    tasks.filter(task => isTaskActiveNow(task, taskById)).map(task => task.client_id)
  );

  const getTasksByCollaborator = useCallback((collaborator: string) => {
    return tasks.filter(t => assigneeMatches(t.assigned_to, collaborator) && isOpenTask(t));
  }, [tasks]);

  const getDaysOpen = useCallback((task: Task) => {
    const start = new Date(task.created_at);
    const end = task.completed && task.completed_at ? new Date(task.completed_at) : new Date();
    return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  }, []);

  const getOldestTask = useCallback(() => {
    const pending = tasks.filter(isOpenTask);
    if (pending.length === 0) return null;
    return pending.reduce((oldest, t) =>
      new Date(t.created_at) < new Date(oldest.created_at) ? t : oldest
    );
  }, [tasks]);

  const getAverageDaysOpen = useCallback(() => {
    const pending = tasks.filter(isOpenTask);
    if (pending.length === 0) return 0;
    const totalDays = pending.reduce((sum, t) => sum + getDaysOpen(t), 0);
    return Math.round(totalDays / pending.length);
  }, [tasks, getDaysOpen]);

  const getOverdueTasks = useCallback(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return tasks
      .filter(t => isOpenTask(t) && t.due_date && new Date(t.due_date) < today)
      .map(t => {
        const dueDate = new Date(t.due_date!);
        const daysOverdue = Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
        return { ...t, daysOverdue };
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [tasks]);

  return {
    tasks,
    dependencies,
    templates,
    isLoading,
    error,
    addTask,
    createFollowUp,
    addFollowUpSteps,
    closeFollowUp,
    addTaskFromTemplate,
    updateTask,
    bulkUpdateTasks,
    deleteTask,
    toggleComplete,
    setTaskDependencies,
    getActiveTasksForClient,
    getTasksForClient,
    getActiveTaskCount,
    clientsWithActiveTasks,
    getTasksByCollaborator,
    getDaysOpen,
    getOldestTask,
    getAverageDaysOpen,
    getOverdueTasks,
    refetch: fetchTasks,
  };
}
