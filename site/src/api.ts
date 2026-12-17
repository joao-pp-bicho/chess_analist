import type { Analise, JobPublico } from '../../netlify/lib/tipos.ts';

export class ErroApi extends Error {
  /** Id do pedido, quando ficou guardado mas a análise não arrancou. */
  id: string | null;
  estado: number;
  constructor(mensagem: string, estado: number, id: string | null = null) {
    super(mensagem);
    this.estado = estado;
    this.id = id;
  }
}

async function pedir<T>(caminho: string, opcoes?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, opcoes);
  } catch {
    throw new ErroApi('Sem ligação ao site. Confirma a internet e tenta de novo.', 0);
  }
  const corpo = (await resposta.json().catch(() => null)) as ({ erro?: string; id?: string } & T) | null;
  if (resposta.status === 401) {
    location.reload(); // a sessão expirou: o recarregamento mostra o login
    return new Promise(() => {});
  }
  if (!resposta.ok || corpo === null) {
    throw new ErroApi(corpo?.erro ?? 'O site não respondeu como esperado. Tenta de novo.', resposta.status, corpo?.id ?? null);
  }
  return corpo;
}

export const listarJogos = () => pedir<{ jobs: JobPublico[] }>('/api/jobs').then((r) => r.jobs);
export const verJogo = (id: string) => pedir<{ job: JobPublico; resultado: Analise | null }>(`/api/job/${encodeURIComponent(id)}`);
export const submeter = (form: FormData) => pedir<{ job: JobPublico }>('/api/submit', { method: 'POST', body: form }).then((r) => r.job);
export const repetir = (id: string) =>
  pedir<{ job: JobPublico }>('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  }).then((r) => r.job);
