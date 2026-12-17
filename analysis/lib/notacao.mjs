// Leitura de lances em SAN (inglês ou português) e conversão entre notações.

const PT_PARA_EN = { R: 'K', D: 'Q', T: 'R', B: 'B', C: 'N' };
const EN_PARA_PT = { K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' };
const FIGURAS = {
  '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R',
  '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '',
};
const RESULTADOS = new Set(['1-0', '0-1', '1/2-1/2', '½-½', '*']);

/** Cf3 -> Nf3. Só mexe nas letras de peça (maiúsculas). */
export function ptParaEn(san) {
  return san.replace(/[RDTBC]/g, (letra) => PT_PARA_EN[letra]);
}

/** Nf3 -> Cf3. O roque fica igual. */
export function enParaPt(san) {
  return san.replace(/[KQRBN]/g, (letra) => EN_PARA_PT[letra]);
}

/** Forma comparável de um lance: sem xeque, captura, promoção «=» nem anotações. */
export function nucleo(san) {
  return san.replace(/[+#!?x:=]/g, '');
}

/** Normaliza um lance escrito à mão ou lido de um print para SAN inglês. */
export function normalizarLance(lance, { pt = false } = {}) {
  let t = lance.normalize('NFC').replace(/[\u200B-\u200F\uFE0E\uFE0F]/g, '').replace(/[–—−]/g, '-');
  t = t.replace(/(e\.?p\.?)$/i, '').replace(/[!?]+$/g, '');
  if (/^[0Oo]-?[0Oo](-?[0Oo])?[+#]?$/.test(t)) {
    const casas = (t.match(/[0Oo]/g) ?? []).length;
    return (casas === 3 ? 'O-O-O' : 'O-O') + (t.match(/[+#]$/)?.[0] ?? '');
  }
  if (pt) t = ptParaEn(t);
  return t.replace(/[♔-♟]/g, (figura) => FIGURAS[figura] ?? '');
}

/** Remove cabeçalhos, comentários, variantes, NAGs e números; devolve só os lances. */
export function extrairLances(texto) {
  const cabecalhos = {};
  let corpo = texto.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  corpo = corpo.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, chave, valor) => {
    cabecalhos[chave] = valor.replace(/\\(["\\])/g, '$1');
    return '';
  });
  corpo = corpo.replace(/^%.*$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/;.*$/gm, ' ');
  for (let antes = ''; antes !== corpo; ) {
    antes = corpo;
    corpo = corpo.replace(/\([^()]*\)/g, ' ');
  }
  corpo = corpo.replace(/\$\d+/g, ' ').replace(/(^|\s)\d+\s*(?:\.+|…)/g, '$1 ');

  const lances = [];
  for (let palavra of corpo.split(/[\s,]+/)) {
    palavra = palavra.replace(/^(?:\.+|…)/, '');
    if (!palavra || RESULTADOS.has(palavra) || /^\d+$/.test(palavra) || /^[!?]+$/.test(palavra)) continue;
    lances.push(palavra);
  }
  return { cabecalhos, lances };
}

const FORMATO = /^([KQRBN])?([a-h])?([1-8])?[x:-]?([a-h][1-8])(?:=?\(?([QRBN])\)?)?[+#]*$/;

/**
 * Procura entre os lances legais (chess.js, verbose) os que correspondem ao texto.
 * Devolve uma lista: vazia = ilegal, um = certo, vários = ambíguo.
 */
export function procurarLance(texto, legais) {
  const roque = texto.replace(/[+#]+$/, '');
  if (roque === 'O-O' || roque === 'O-O-O') {
    return legais.filter((l) => l.san.replace(/[+#]+$/, '') === roque);
  }
  const partes = FORMATO.exec(texto);
  if (!partes) return null;
  const [, peca, coluna, linha, destino, promocao] = partes;
  let candidatos = legais.filter(
    (l) =>
      l.to === destino &&
      (!coluna || l.from[0] === coluna) &&
      (!linha || l.from[1] === linha) &&
      (!promocao || l.promotion === promocao.toLowerCase()),
  );
  // «e2e4» sem letra tanto pode ser peão como notação de coordenadas.
  const coordenadas = !peca && coluna && linha;
  if (!coordenadas) {
    const tipo = (peca ?? 'p').toLowerCase();
    candidatos = candidatos.filter((l) => l.piece === tipo);
  }
  return candidatos;
}
