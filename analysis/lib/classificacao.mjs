// Regras de avaliação: win%, classificação, precisão, fases e momentos-chave.
// Funções puras, sem motor nem ficheiros.

export const MAX_MOMENTOS = 8;
const MAX_BOAS = 2;
/** Diferença de win% para a 2.ª opção a partir da qual um bom lance é «o único bom». */
const MARGEM_BOA_JOGADA = 10;

export const arredondar = (n, casas = 2) => Number(n.toFixed(casas));

/** Probabilidade de vitória das brancas (0-100). `avaliacao` é sempre do lado das brancas. */
export function winBrancas({ tipo, valor, vencedor }) {
  if (tipo === 'mate') {
    if (valor === 0) return vencedor === 'brancas' ? 100 : 0;
    return valor > 0 ? 100 : 0;
  }
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * valor)) - 1);
}

export const winDe = (cor, win) => (cor === 'brancas' ? win : 100 - win);

/** Há mate forçado a favor de `cor` nesta avaliação? (inclui mate já no tabuleiro) */
export function temMate(avaliacao, cor) {
  if (avaliacao.tipo !== 'mate') return false;
  if (avaliacao.valor === 0) return avaliacao.vencedor === cor;
  return avaliacao.valor > 0 === (cor === 'brancas');
}

/** Classifica um lance a partir da posição antes e depois de ser jogado. */
export function classificar({ cor, uci, antes, depois }) {
  const queda = Math.max(0, winDe(cor, winBrancas(antes.avaliacao)) - winDe(cor, winBrancas(depois.avaliacao)));
  let classificacao = 'Bom';
  const deuMate = depois.avaliacao.tipo === 'mate' && depois.avaliacao.valor === 0;
  if (deuMate || (antes.melhor && uci === antes.melhor.uci)) {
    classificacao = 'Melhor';
  } else if (temMate(antes.avaliacao, cor) && !temMate(depois.avaliacao, cor)) {
    classificacao = 'Mate falhado';
  } else if (temMate(antes.avaliacao, cor) && Math.abs(antes.avaliacao.valor) === 1) {
    // Havia mate num lance e foi jogado outro, mesmo que o mate continue a existir.
    classificacao = 'Mate falhado';
  } else if (queda >= 20) classificacao = 'Erro grave';
  else if (queda >= 10) classificacao = 'Erro';
  else if (queda >= 5) classificacao = 'Imprecisão';
  return { classificacao, queda };
}

/** Precisão de um lance (0-100) em função da queda de win%. */
export function precisaoDoLance(queda) {
  return Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * queda) - 3.1669));
}

export function precisao(lances) {
  if (lances.length === 0) return null;
  return lances.reduce((soma, l) => soma + precisaoDoLance(l.queda), 0) / lances.length;
}

/**
 * Fase de cada posição. Final: 6 ou menos peças (sem contar reis e peões).
 * Meio-jogo: 10 ou menos peças, ou a partir do lance 13. Nunca se volta atrás.
 */
export function fases(posicoes) {
  const ordem = ['abertura', 'meio-jogo', 'final'];
  let atual = 0;
  return posicoes.map(({ fen }) => {
    const campos = fen.split(' ');
    const pecas = (campos[0].match(/[qrbn]/gi) ?? []).length;
    const nova = pecas <= 6 ? 2 : pecas <= 10 || Number(campos[5]) >= 13 ? 1 : 0;
    atual = Math.max(atual, nova);
    return ordem[atual];
  });
}

/** Fase em que o jogador perdeu mais win%, com o total por fase. */
export function faseCritica(lancesDoJogador) {
  const porFase = { abertura: 0, 'meio-jogo': 0, final: 0 };
  for (const l of lancesDoJogador) porFase[l.fase] += l.queda;
  const [fase, queda] = Object.entries(porFase).sort((a, b) => b[1] - a[1])[0];
  return {
    fase: queda > 0 ? fase : null,
    queda: arredondar(queda, 1),
    por_fase: Object.fromEntries(Object.entries(porFase).map(([f, q]) => [f, arredondar(q, 1)])),
  };
}

/** Quanto é que a melhor jogada vale a mais do que a segunda opção do motor. */
function margemSobreSegunda(posicao, cor) {
  if (!posicao.segunda) return 0;
  return winDe(cor, winBrancas(posicao.avaliacao)) - winDe(cor, winBrancas(posicao.segunda.avaliacao));
}

/** Até 8 erros do jogador (maiores quedas) e 1 a 2 boas jogadas, por ordem da partida. */
export function escolherMomentos(lances, posicoes, cor) {
  const doJogador = lances.filter((l) => l.cor === cor);

  const erros = doJogador
    .filter((l) => l.queda >= 5 || l.classificacao === 'Mate falhado')
    .sort((a, b) => b.queda - a.queda || a.ply - b.ply)
    .slice(0, MAX_MOMENTOS)
    .map((l) => ({ ply: l.ply, tipo: 'erro' }));

  const candidatas = doJogador
    .filter((l) => l.classificacao === 'Melhor')
    .map((l) => {
      const anterior = lances[l.ply - 2];
      const recaptura = Boolean(anterior && anterior.san.includes('x') && anterior.uci.slice(2, 4) === l.uci.slice(2, 4));
      return { ply: l.ply, recaptura, margem: margemSobreSegunda(posicoes[l.ply - 1], cor) };
    })
    .filter((l) => l.margem > 0)
    .sort((a, b) => a.recaptura - b.recaptura || b.margem - a.margem);
  const boas = candidatas
    .filter((l, i) => i === 0 || (i < MAX_BOAS && !l.recaptura && l.margem >= MARGEM_BOA_JOGADA))
    .map((l) => ({ ply: l.ply, tipo: 'boa' }));

  return [...erros, ...boas].sort((a, b) => a.ply - b.ply);
}
