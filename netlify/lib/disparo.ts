// Chamada ao gatilho API (/fire) da tarefa agendada do Claude Code.

import type { Job } from './tipos.ts';

const LIMITE_MS = 45_000;

export type Disparo =
  | { ok: true; sessaoUrl: string | null }
  | { ok: false; estado: number; mensagem: string; esperarSeg: number | null };

/** Linhas chave=valor; o PGN vem no fim porque ocupa várias linhas. */
export function textoDoPedido(job: Job, site: string): string {
  const linhas = [
    ['job', job.id],
    ['cor', job.cor],
    ['resultado', job.resultado],
    ['fim', job.fim],
    ['rating', job.rating ?? ''],
    ['ritmo', job.ritmo ?? ''],
    ['url_imagem', job.entrada === 'print' ? `${site}/api/job-image/${job.id}` : ''],
    ['url_resultado', `${site}/api/job-result/${job.id}`],
  ].map(([chave, valor]) => `${chave}=${valor}`);
  if (job.pgn) linhas.push(`pgn=\n${job.pgn}`);
  return linhas.join('\n');
}

function mensagemDeErro(estado: number, detalhe: string, esperarSeg: number | null): string {
  const base: Record<number, string> = {
    400: 'O Claude recusou o pedido (a tarefa pode estar em pausa).',
    401: 'O token da tarefa não é válido. Confirma CLAUDE_ROUTINE_TOKEN.',
    403: 'A conta não tem acesso ao gatilho da tarefa.',
    404: 'A tarefa não existe. Confirma CLAUDE_FIRE_URL.',
    429: 'Chegaste ao limite de análises por agora.',
  };
  let texto = base[estado] ?? 'O serviço do Claude não respondeu como esperado.';
  if (estado === 429 && esperarSeg) texto += ` Tenta de novo daqui a ${Math.ceil(esperarSeg / 60)} min.`;
  return detalhe ? `${texto} Detalhe: ${detalhe}` : texto;
}

function sessaoSegura(url: unknown): string | null {
  return typeof url === 'string' && /^https:\/\/claude\.ai\//.test(url) ? url : null;
}

export async function disparar(job: Job, site: string): Promise<Disparo> {
  const url = process.env.CLAUDE_FIRE_URL;
  const token = process.env.CLAUDE_ROUTINE_TOKEN;
  if (!url || !token) {
    return { ok: false, estado: 503, mensagem: 'Falta configurar CLAUDE_FIRE_URL e CLAUDE_ROUTINE_TOKEN no Netlify.', esperarSeg: null };
  }

  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'anthropic-beta': 'experimental-cc-routine-2026-04-01',
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: textoDoPedido(job, site) }),
      redirect: 'error',
      signal: AbortSignal.timeout(LIMITE_MS),
    });
  } catch {
    return { ok: false, estado: 502, mensagem: 'Não foi possível contactar o Claude. Tenta de novo.', esperarSeg: null };
  }

  const corpo = (await resposta.json().catch(() => null)) as
    | { claude_code_session_url?: unknown; error?: { message?: unknown } }
    | null;
  if (resposta.ok) return { ok: true, sessaoUrl: sessaoSegura(corpo?.claude_code_session_url) };

  const espera = Number(resposta.headers.get('retry-after'));
  const esperarSeg = Number.isFinite(espera) && espera > 0 ? Math.ceil(espera) : null;
  const detalhe = typeof corpo?.error?.message === 'string' ? corpo.error.message.slice(0, 200) : '';
  return { ok: false, estado: resposta.status, mensagem: mensagemDeErro(resposta.status, detalhe, esperarSeg), esperarSeg };
}
