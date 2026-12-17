// Validação dos dados enviados pelo formulário.

import type { Cor, DadosDoJogo, Fim, ResultadoJogo } from './tipos.ts';

export const MAX_IMAGEM = 5 * 1024 * 1024;
export const MAX_PGN = 30_000;

/** Formas de acabar possíveis para cada resultado. */
export const FINS: Record<ResultadoJogo, Fim[]> = {
  ganhei: ['xeque-mate', 'desistencia', 'tempo'],
  perdi: ['xeque-mate', 'desistencia', 'tempo'],
  empate: ['afogamento', 'repeticao', 'acordo', 'tempo'],
};

export class PedidoInvalido extends Error {}

const texto = (form: FormData, campo: string) => {
  const valor = form.get(campo);
  return typeof valor === 'string' ? valor.trim() : '';
};

export function lerDadosDoJogo(form: FormData): DadosDoJogo {
  const cor = texto(form, 'cor') as Cor;
  if (cor !== 'brancas' && cor !== 'pretas') throw new PedidoInvalido('Indica com que cor jogaste.');
  const resultado = texto(form, 'resultado') as ResultadoJogo;
  if (!Object.hasOwn(FINS, resultado)) throw new PedidoInvalido('Indica o resultado da partida.');
  const fim = texto(form, 'fim') as Fim;
  if (!FINS[resultado].includes(fim)) throw new PedidoInvalido('A forma como acabou não combina com o resultado.');

  const rating = texto(form, 'rating');
  if (rating && (!/^\d{2,4}$/.test(rating) || Number(rating) > 4000)) throw new PedidoInvalido('O rating tem de ser um número até 4000.');
  // Uma só linha e sem caracteres de controlo: vai para uma linha chave=valor.
  const ritmo = texto(form, 'ritmo').replace(/[\p{C}<>]/gu, ' ').slice(0, 40).trim();
  return { cor, resultado, fim, rating: rating ? Number(rating) : null, ritmo: ritmo || null };
}

/** Devolve o PGN limpo ou lança um erro com uma mensagem para mostrar. */
export function limparPgn(pgn: string): string {
  const limpo = pgn.replace(/\r\n?/g, '\n').replace(/[^\P{C}\n\t]/gu, '').replace(/[<>]/g, '').trim();
  if (limpo.length > MAX_PGN) throw new PedidoInvalido('O PGN é demasiado grande. Cola uma só partida.');
  if (!/(?:^|[\s.])(?:[KQRBNDTC]?[a-h]?[1-8]?x?[a-h][1-8]|[O0]-[O0])/.test(limpo)) {
    throw new PedidoInvalido('Não encontrei lances no PGN colado.');
  }
  return limpo;
}

/** Tipo pelos primeiros bytes; o nome e o content-type enviados não são de confiança. */
export function tipoDeImagem(dados: ArrayBuffer): 'image/png' | 'image/jpeg' | null {
  const b = new Uint8Array(dados, 0, Math.min(8, dados.byteLength));
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}
