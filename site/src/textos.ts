// Rótulos, notação portuguesa e formatação de números e datas.

import type { Avaliacao, Classificacao, Cor, Fase, Fim, JobPublico, Lance, ResultadoJogo } from '../../netlify/lib/tipos.ts';

export const TEMAS: Record<string, string> = {
  'peca-indefesa': 'Peças indefesas',
  'ameaca-ignorada': 'Ver as ameaças do adversário',
  tatica: 'Golpes táticos',
  mate: 'Padrões de mate',
  'seguranca-do-rei': 'Segurança do rei',
  desenvolvimento: 'Desenvolvimento na abertura',
  trocas: 'Trocas desfavoráveis',
  'estrutura-de-peoes': 'Estrutura de peões',
  'atividade-das-pecas': 'Atividade das peças',
  calculo: 'Cálculo de variantes',
  finais: 'Técnica de finais',
  'converter-vantagem': 'Converter a vantagem',
  'gestao-do-tempo': 'Gestão do tempo',
};

export const RESULTADOS: Record<ResultadoJogo, string> = { ganhei: 'Ganhei', perdi: 'Perdi', empate: 'Empate' };

export const FINS: Record<Fim, string> = {
  'xeque-mate': 'Xeque-mate',
  desistencia: 'Desistência',
  tempo: 'Tempo',
  afogamento: 'Afogamento',
  repeticao: 'Repetição',
  acordo: 'Acordo',
};

export const FASES: Record<Fase, string> = { abertura: 'Abertura', 'meio-jogo': 'Meio-jogo', final: 'Final' };

/** Sinal e classe de cada classificação; os sinais são os da notação tradicional. */
export const SINAIS: Record<Classificacao, { sinal: string; classe: string; singular: string; plural: string }> = {
  Melhor: { sinal: '!', classe: 'melhor', singular: 'melhor jogada', plural: 'melhores jogadas' },
  Bom: { sinal: '✓', classe: 'bom', singular: 'bom lance', plural: 'bons lances' },
  Imprecisão: { sinal: '?!', classe: 'imprecisao', singular: 'imprecisão', plural: 'imprecisões' },
  Erro: { sinal: '?', classe: 'erro', singular: 'erro', plural: 'erros' },
  'Erro grave': { sinal: '??', classe: 'grave', singular: 'erro grave', plural: 'erros graves' },
  'Mate falhado': { sinal: '#', classe: 'mate', singular: 'mate falhado', plural: 'mates falhados' },
};

const PECAS: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' };

/** Nf3 -> Cf3 */
export const emPortugues = (san: string) => san.replace(/[KQRBN]/g, (p) => PECAS[p]!);

export const nomeDoLance = (l: Lance) => `${l.numero}${l.cor === 'brancas' ? '.' : '…'} ${emPortugues(l.san)}`;

const decimal = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const umaCasa = (n: number) => decimal.format(n);
export const percentagem = (n: number | null) => (n === null ? '–' : `${decimal.format(n)}%`);

/** Avaliação curta: +1,4, −0,3, M5. */
export function avaliacaoCurta({ tipo, valor }: Avaliacao): string {
  if (tipo === 'mate') return valor === 0 ? '#' : `M${Math.abs(valor)}`;
  const peoes = valor / 100;
  return `${peoes > 0.04 ? '+' : peoes < -0.04 ? '−' : ''}${decimal.format(Math.abs(peoes))}`;
}

/** Probabilidade de vitória (0-100) vista por uma das cores. */
export const winDe = (cor: Cor, winBrancas: number) => (cor === 'brancas' ? winBrancas : 100 - winBrancas);

const data = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });
export const dataCurta = (iso: string) => data.format(new Date(iso));

/** «Perdi por desistência», «Empate por acordo». */
export const desfecho = (j: JobPublico) => `${RESULTADOS[j.resultado]} por ${FINS[j.fim].toLowerCase()}`;
