import { iguais, sessaoValida } from './sessao.ts';

export function json(dados: unknown, estado = 200, extra: HeadersInit = {}): Response {
  const cabecalhos = new Headers(extra);
  cabecalhos.set('cache-control', 'no-store');
  return Response.json(dados, { status: estado, headers: cabecalhos });
}

export const falha = (mensagem: string, estado: number, extra: Record<string, unknown> = {}, cabecalhos: HeadersInit = {}) =>
  json({ erro: mensagem, ...extra }, estado, cabecalhos);

/** A edge function já exige o cookie; as functions voltam a confirmar. */
export async function exigirSessao(pedido: Request): Promise<Response | null> {
  const ok = await sessaoValida(pedido.headers.get('cookie'), process.env.SESSION_SECRET);
  return ok ? null : falha('Sessão expirada. Volta a entrar.', 401);
}

/** Rotas usadas pela tarefa: só com o cabeçalho X-Job-Secret certo. */
export async function exigirSegredo(pedido: Request): Promise<Response | null> {
  const esperado = process.env.JOB_SECRET;
  const recebido = pedido.headers.get('x-job-secret');
  const ok = Boolean(esperado) && recebido !== null && (await iguais(recebido, esperado!));
  return ok ? null : falha('Não autorizado.', 401);
}
