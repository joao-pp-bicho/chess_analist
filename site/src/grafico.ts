// Gráfico da avaliação ao longo da partida, do ponto de vista do jogador. Clicar salta para o lance.

import type { Analise } from '../../netlify/lib/tipos.ts';
import { h, s } from './dom.ts';
import { avaliacaoCurta, nomeDoLance, SINAIS, umaCasa, winDe } from './textos.ts';

const ALTURA = 132;
const MARGEM = { cima: 10, baixo: 10, lado: 8 };

export class Grafico {
  readonly elemento: HTMLElement;
  #analise: Analise;
  #aoEscolher: (ply: number) => void;
  #svg = s('svg', { height: ALTURA, role: 'img' });
  #dica = h('div', { class: 'dica', hidden: true });
  #largura = 0;
  #ply = 0;
  #cursor = s('g', { class: 'cursor' });
  #mira = s('line', { class: 'mira', visibility: 'hidden' });
  #observador: ResizeObserver;

  constructor(analise: Analise, aoEscolher: (ply: number) => void) {
    this.#analise = analise;
    this.#aoEscolher = aoEscolher;
    this.#svg.setAttribute('aria-label', 'Evolução da tua probabilidade de vitória ao longo da partida. Os mesmos valores estão na lista de lances.');
    const area = h('div', { class: 'grafico-area' }, this.#svg, this.#dica);
    this.elemento = h(
      'figure',
      { class: 'grafico' },
      h('figcaption', {}, h('span', {}, 'A tua probabilidade de vitória'), h('span', { class: 'suave' }, 'Clica para saltar para o lance')),
      area,
    );
    area.addEventListener('pointermove', (e) => this.#apontar(e));
    area.addEventListener('pointerleave', () => this.#largar());
    area.addEventListener('click', (e) => this.#aoEscolher(this.#plyEm(e)));
    this.#observador = new ResizeObserver(() => this.#desenhar());
    this.#observador.observe(area);
  }

  #total = () => this.#analise.posicoes.length - 1;
  #x = (ply: number) => MARGEM.lado + (ply / this.#total()) * (this.#largura - 2 * MARGEM.lado);
  #win = (ply: number) => winDe(this.#analise.cor, this.#analise.posicoes[ply]!.win_brancas);
  #y = (win: number) => MARGEM.cima + (1 - win / 100) * (ALTURA - MARGEM.cima - MARGEM.baixo);

  #plyEm(e: MouseEvent): number {
    const caixa = this.#svg.getBoundingClientRect();
    const fracao = (e.clientX - caixa.left - MARGEM.lado) / (this.#largura - 2 * MARGEM.lado);
    return Math.max(0, Math.min(this.#total(), Math.round(fracao * this.#total())));
  }

  #desenhar() {
    const largura = this.#svg.parentElement!.clientWidth;
    if (!largura || largura === this.#largura) return;
    this.#largura = largura;
    const { posicoes, momentos, lances } = this.#analise;
    const meio = this.#y(50);
    const linha = posicoes.map((_, i) => `${i ? 'L' : 'M'}${this.#x(i).toFixed(1)} ${this.#y(this.#win(i)).toFixed(1)}`).join('');
    const area = `${linha}L${this.#x(this.#total())} ${meio}L${this.#x(0)} ${meio}Z`;

    this.#svg.setAttribute('width', String(largura));
    this.#svg.replaceChildren(
      s('defs', {},
        s('clipPath', { id: 'acima' }, s('rect', { x: 0, y: 0, width: largura, height: meio })),
        s('clipPath', { id: 'abaixo' }, s('rect', { x: 0, y: meio, width: largura, height: ALTURA - meio })),
      ),
      s('path', { d: area, class: 'area-favor', 'clip-path': 'url(#acima)' }),
      s('path', { d: area, class: 'area-contra', 'clip-path': 'url(#abaixo)' }),
      s('line', { class: 'meio', x1: 0, x2: largura, y1: meio, y2: meio }),
      this.#mira,
      s('path', { d: linha, class: 'linha' }),
      this.#cursor,
      ...momentos.map((m) =>
        s('circle', {
          class: `ponto ${SINAIS[lances[m.ply - 1]!.classificacao].classe}`,
          cx: this.#x(m.ply), cy: this.#y(this.#win(m.ply)), r: 5,
        }),
      ),
    );
    this.marcar(this.#ply);
  }

  #apontar(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const ply = this.#plyEm(e);
    const x = this.#x(ply);
    for (const [nome, valor] of Object.entries({ x1: x, x2: x, y1: 0, y2: ALTURA, visibility: 'visible' })) this.#mira.setAttribute(nome, String(valor));
    const lance = this.#analise.lances[ply - 1];
    this.#dica.replaceChildren(
      h('strong', {}, `${umaCasa(this.#win(ply))}%`),
      ` ${lance ? nomeDoLance(lance) : 'Posição inicial'} (${avaliacaoCurta(this.#analise.posicoes[ply]!.avaliacao)})`,
    );
    this.#dica.hidden = false;
    const meia = this.#dica.offsetWidth / 2;
    this.#dica.style.left = `${Math.max(meia, Math.min(this.#largura - meia, x))}px`;
  }

  #largar() {
    this.#dica.hidden = true;
    this.#mira.setAttribute('visibility', 'hidden');
  }

  marcar(ply: number) {
    this.#ply = ply;
    if (!this.#largura) return;
    const x = this.#x(ply);
    this.#cursor.replaceChildren(
      s('line', { x1: x, x2: x, y1: 0, y2: ALTURA }),
      s('circle', { cx: x, cy: this.#y(this.#win(ply)), r: 4 }),
    );
  }

  destruir() {
    this.#observador.disconnect();
  }
}
