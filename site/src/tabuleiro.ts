// Tabuleiro: cm-chessboard com setas e casas realçadas.

import { BORDER_TYPE, Chessboard, COLOR } from 'cm-chessboard/src/Chessboard.js';
import { Arrows } from 'cm-chessboard/src/extensions/arrows/Arrows.js';
import { Markers } from 'cm-chessboard/src/extensions/markers/Markers.js';
import 'cm-chessboard/assets/chessboard.css';
import 'cm-chessboard/assets/extensions/arrows/arrows.css';
import 'cm-chessboard/assets/extensions/markers/markers.css';
import pecas from 'cm-chessboard/assets/pieces/standard.svg?url';
import setas from 'cm-chessboard/assets/extensions/arrows/arrows.svg?url';
import marcas from 'cm-chessboard/assets/extensions/markers/markers.svg?url';
import type { Cor, CorMarca } from '../../netlify/lib/tipos.ts';

export const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const TIPO_SETA: Record<CorMarca, { class: string }> = {
  vermelha: { class: 'seta-vermelha' },
  verde: { class: 'seta-verde' },
  amarela: { class: 'seta-amarela' },
};
const TIPO_CASA = Object.fromEntries(
  ['vermelha', 'verde', 'amarela', 'ultimo'].map((c) => [c, { class: `casa-${c}`, slice: 'markerSquare' }]),
) as Record<CorMarca | 'ultimo', { class: string; slice: string }>;

export class Tabuleiro {
  #board: Chessboard;

  constructor(contexto: HTMLElement, fen: string, cor: Cor) {
    this.#board = new Chessboard(contexto, {
      position: fen,
      orientation: cor === 'brancas' ? COLOR.white : COLOR.black,
      assetsUrl: '/',
      style: {
        cssClass: 'ardosia',
        showCoordinates: true,
        borderType: BORDER_TYPE.none,
        pieces: { file: pecas },
        animationDuration: semMovimento() ? 0 : 320,
      },
      extensions: [
        { class: Arrows, props: { sprite: setas, headSize: 6, offsetTo: 0.5 } },
        { class: Markers, props: { sprite: marcas, autoMarkers: null } },
      ],
    });
  }

  posicao(fen: string, animar: boolean): Promise<void> {
    return this.#board.setPosition(fen, animar);
  }

  limpar() {
    this.#board.removeArrows();
    this.#board.removeMarkers();
  }

  seta(uci: string, cor: CorMarca) {
    this.#board.addArrow(TIPO_SETA[cor], uci.slice(0, 2), uci.slice(2, 4));
  }

  casa(casa: string, cor: CorMarca | 'ultimo') {
    this.#board.addMarker(TIPO_CASA[cor], casa);
  }

  destruir() {
    this.#board.destroy();
  }
}
