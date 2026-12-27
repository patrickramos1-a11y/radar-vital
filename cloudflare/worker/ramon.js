// Publicador privado de avisos Gmail Projetos: credencial própria e concessão revogável no D1.
import { z } from 'zod';
import { makeContext } from './access.js';
import { ramonLookupClients, ramonUpsertAlert } from './rpc-ramon.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function sameToken(a, b) {
  const x = new TextEncoder().encode(a); const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const Alert = z.object({
  client_id: z.string().uuid().nullable().optional(),
  client_name: z.string().trim().min(1).max(140),
  unit: z.string().trim().max(140).optional().default(''),
  alert_type: z.enum(['notificacao', 'vistoria', 'protocolo', 'emissao', 'auto_infracao']),
  event_kind: z.string().trim().min(1).max(60),
  process_ref: z.string().trim().max(120).optional().default(''),
  summary: z.string().trim().min(1).max(1200),
  original_date: date,
  status: z.string().trim().min(1).max(70),
  proven_deadline: date.nullable().optional(),
  deadline_evidence: z.string().trim().max(300).nullable().optional(),
  next_step: z.string().trim().min(1).max(500),
  source_ref: z.string().trim().max(200).nullable().optional(),
  historical: z.boolean().optional(),
}).strict();

const openapi = (base) => ({
  openapi: '3.1.0',
  info: { title: 'Radar Vital - Alertas Gmail Projetos', version: '1.0.0' },
  servers: [{ url: base }],
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
    schemas: {
      Alert: {
        type: 'object', required: ['client_name', 'alert_type', 'event_kind', 'summary', 'original_date', 'status', 'next_step'],
        properties: {
          client_id: { type: 'string', format: 'uuid', description: 'ID retornado por buscarClientes. Sem ele o alerta fica em revisão.' },
          client_name: { type: 'string', description: 'Nome exato do cliente, igual ao retornado pela busca.' },
          unit: { type: 'string', description: 'Unidade/município quando aplicável; se informada, deve coincidir com o cadastro do cliente.' },
          alert_type: { type: 'string', enum: ['notificacao', 'vistoria', 'protocolo', 'emissao', 'auto_infracao'] },
          event_kind: { type: 'string', description: 'Evento específico, ex.: vistoria_agendada, vistoria_remarcada, vistoria_realizada, protocolo_realizado, licenca_emitida.' },
          process_ref: { type: 'string', description: 'Número/identificador do processo, quando comprovado.' },
          summary: { type: 'string', description: 'Resumo sem links, e-mails ou dados pessoais.' },
          original_date: { type: 'string', format: 'date', description: 'Data do evento no documento original.' },
          status: { type: 'string' },
          proven_deadline: { type: 'string', format: 'date', description: 'Só quando o prazo estiver comprovado.' },
          deadline_evidence: { type: 'string', description: "Obrigatório junto com proven_deadline (ex.: 'Ofício nº 12, item 3')." },
          next_step: { type: 'string' },
          source_ref: { type: 'string', description: 'Referência interna da origem para auditoria (não aparece no painel). Não use link do Gmail.' },
          historical: { type: 'boolean', description: 'true para registros antigos: entram como histórico, sem notificação.' },
        },
      },
    },
  },
  security: [{ bearer: [] }],
  paths: {
    '/clients': { get: { operationId: 'buscarClientes', summary: 'Procura clientes ativos pelo nome',
      parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }],
      responses: { 200: { description: 'Até 10 clientes ativos' } } } },
    '/alerts': { post: { operationId: 'publicarAlerta', summary: 'Cria ou atualiza um alerta interno (sem duplicar)',
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Alert' } } } },
      responses: { 200: { description: 'Resultado' }, 422: { description: 'Recusado' } } } },
  },
});

export async function handleRamon(request, env, url) {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const path = url.pathname.replace(/^.*\/ramon-alerts/, '') || '/';
  if (request.method === 'GET' && path === '/openapi.json') return json(openapi(`${url.origin}/functions/v1/ramon-alerts`));

  const expected = env.RADAR_GMAIL_AUTOMATION_TOKEN ?? '';
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (expected.length < 32 || !given || !sameToken(given, expected)) return json({ error: 'unauthorized' }, 401);

  try {
    const actor = await env.DB.prepare(`SELECT c.id FROM radar_team_private_automation_grants g
      JOIN collaborators c ON c.id = g.collaborator_id
      WHERE g.executor = 'gmail_projetos' AND g.enabled = 1 AND g.revoked_at IS NULL
        AND c.is_active = 1 AND c.role = 'colaborador'`).first();
    if (!actor) return json({ error: 'forbidden' }, 403);
    const ctx = Object.assign(makeContext(env.DB, { userId: null }), { env, actorId: actor.id, executor: 'gmail_projetos' });
    if (request.method === 'GET' && path === '/clients') {
      const q = url.searchParams.get('q') ?? '';
      if (q.trim().length < 2 || q.length > 140) return json({ error: 'q precisa ter de 2 a 140 caracteres' }, 400);
      return json({ clients: await ramonLookupClients(ctx, { p_query: q }) });
    }
    if (request.method === 'POST' && path === '/alerts') {
      const parsed = Alert.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return json({ error: 'invalid_body', details: parsed.error.flatten().fieldErrors }, 400);
      if (!parsed.data.source_ref) return json({ error: 'source_ref_required' }, 400);
      const data = await ramonUpsertAlert(ctx, { p: parsed.data });
      return json(data, data?.ok ? 200 : 422);
    }
    return json({ error: 'not_found' }, 404);
  } catch (error) {
    console.error('ramon-alerts failed', error?.name || 'erro');
    return json({ error: 'internal_error' }, 500);
  }
}
