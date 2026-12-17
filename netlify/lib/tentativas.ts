// Limite de tentativas de login: no máximo 5 falhadas por 15 minutos e por IP.

import type { Store } from '@netlify/blobs';

export const MAX_FALHAS = 5;
export const JANELA_MS = 15 * 60 * 1000;
const MAX_CONFLITOS = 6;

type Registo = { falhas: number[] };
export type LojaDeTentativas = Pick<Store, 'getWithMetadata' | 'setJSON' | 'delete'>;

/** IPv6: conta por rede /64, senão bastava mudar de endereço dentro da mesma rede. */
export function redeDoIp(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [inicio = '', fim] = ip.toLowerCase().split('::');
  const esquerda = inicio ? inicio.split(':') : [];
  const direita = fim ? fim.split(':') : [];
  const zeros = fim === undefined ? 0 : 8 - esquerda.length - direita.length;
  const grupos = [...esquerda, ...Array<string>(Math.max(0, zeros)).fill('0'), ...direita];
  return grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

async function ler(loja: LojaDeTentativas, chave: string) {
  try {
    return await loja.getWithMetadata(chave, { type: 'json', consistency: 'strong' });
  } catch (erro) {
    if ((erro as Error).name !== 'BlobsConsistencyError') throw erro;
    // Sem leitura forte, uma leitura atrasada só faz falhar a escrita condicional abaixo.
    return await loja.getWithMetadata(chave, { type: 'json' });
  }
}

/**
 * Reserva uma tentativa ANTES de comparar a password. Conta logo como falhada, por isso
 * pedidos em paralelo não passam o limite; em caso de sucesso, limpa-se com `esquecer`.
 */
export async function reservarTentativa(
  loja: LojaDeTentativas,
  chave: string,
  agora = Date.now(),
): Promise<{ permitida: true } | { permitida: false; esperarSeg: number }> {
  let ultimoErro: unknown;
  for (let i = 0; i < MAX_CONFLITOS; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 40 * i + Math.random() * 60));
    try {
      const atual = await ler(loja, chave);
      const falhas = ((atual?.data as Registo | undefined)?.falhas ?? []).filter((t) => t > agora - JANELA_MS);
      if (falhas.length >= MAX_FALHAS) {
        return { permitida: false, esperarSeg: Math.max(1, Math.ceil((falhas[0]! + JANELA_MS - agora) / 1000)) };
      }
      const condicao = atual?.etag ? { onlyIfMatch: atual.etag } : { onlyIfNew: true };
      const { modified } = await loja.setJSON(chave, { falhas: [...falhas, agora] } satisfies Registo, condicao);
      if (modified) return { permitida: true };
      ultimoErro = undefined;
    } catch (erro) {
      ultimoErro = erro; // falha passageira dos Blobs: volta a tentar
    }
  }
  if (ultimoErro) throw ultimoErro;
  return { permitida: false, esperarSeg: 5 };
}

export async function esquecer(loja: LojaDeTentativas, chave: string): Promise<void> {
  await loja.delete(chave);
}
