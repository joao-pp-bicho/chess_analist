// Revisão animada de uma partida analisada.

import { Chess } from 'chess.js';
import type { Analise, JobPublico, Lance, Momento } from '../../netlify/lib/tipos.ts';
import { h, icone } from './dom.ts';
import { Grafico } from './grafico.ts';
import { semMovimento, Tabuleiro } from './tabuleiro.ts';
import {
  avaliacaoCurta, dataCurta, desfecho, emPortugues, FASES, nomeDoLance, percentagem, SINAIS, TEMAS, umaCasa, winDe,
} from './textos.ts';

const FALHAS = new Set<string>(['Erro', 'Erro grave', 'Mate falhado']);
const PAUSA_LANCE = 1400;
const PAUSA_LINHA = 1100;
const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, semMovimento() ? Math.min(ms, 60) : ms));

/** Tempo de autoplay num momento-chave: o suficiente para ler o texto. */
const tempoDeLeitura = (m: Momento) =>
  Math.min(18_000, 3000 + 45 * (m.titulo + m.o_que_aconteceu + m.melhor_jogada + m.a_reter).length);

const semVazios = (nos: (Node | null)[]): Node[] => nos.filter((n): n is Node => n !== null);

export function paginaDeRevisao(job: JobPublico, a: Analise): { elemento: HTMLElement; destruir: () => void } {
  const momentos = new Map(a.momentos.map((m) => [m.ply, m]));
  const ultimo = a.lances.length;
  const paragens = a.lances
    .filter((l) => momentos.get(l.ply)?.tipo === 'erro' || (l.do_jogador && FALHAS.has(l.classificacao)))
    .map((l) => l.ply);

  let ply = 0;
  /** Muda a cada navegação; as animações em curso param quando já não é a delas. */
  let vez = 0;
  /** Linha do Stockfish a ser mostrada: `k` lances jogados a partir da posição anterior ao lance `ply`. */
  let linha: { k: number } | null = null;
  let aTocar = false;
  let relogio = 0;

  // ---------- Estrutura ----------
  const caixaTabuleiro = h('div', { class: 'tabuleiro' });
  const preenchimento = h('div', { class: 'barra-brancas' });
  const valorBarra = h('span', { class: 'barra-valor' });
  const barra = h('div', { class: `barra${a.cor === 'pretas' ? ' invertida' : ''}`, role: 'img' }, preenchimento, valorBarra);

  const botao = (nome: Parameters<typeof icone>[0], rotulo: string, acao: () => void) =>
    h('button', { type: 'button', class: 'controlo', 'aria-label': rotulo, title: rotulo, onclick: acao }, icone(nome));
  const bInicio = botao('inicio', 'Início e resumo', () => navegar(0));
  const bAnterior = botao('anterior', 'Anterior (seta esquerda)', () => recuar());
  const bTocar = botao('tocar', 'Reprodução automática (espaço)', () => alternarAutoplay());
  const bSeguinte = botao('seguinte', 'Seguinte (seta direita)', () => avancar());
  const bErro = h('button', { type: 'button', class: 'controlo largo', onclick: () => proximoErro() }, icone('erro'), 'Saltar para o próximo erro');
  const controlos = h('div', { class: 'controlos', role: 'group', 'aria-label': 'Navegação' }, bInicio, bAnterior, bTocar, bSeguinte, bErro);

  const cartao = h('section', { class: 'cartao', 'aria-live': 'polite' });
  const lista = h('ol', { class: 'lances', 'aria-label': 'Lances da partida' });
  const botoesLance = new Map<number, HTMLButtonElement>();

  const grafico = new Grafico(a, (p) => navegar(p));
  const nomes = {
    brancas: a.jogadores?.brancas || (a.cor === 'brancas' ? 'Eu' : 'Adversário'),
    pretas: a.jogadores?.pretas || (a.cor === 'pretas' ? 'Eu' : 'Adversário'),
  };
  const detalhes = [desfecho(job), a.abertura, job.ritmo, dataCurta(job.criadoEm)].filter(Boolean).join(' · ');

  const elemento = h(
    'main',
    { class: 'revisao' },
    h('header', { class: 'cabeca-jogo' },
      h('a', { href: '#/', class: 'voltar' }, icone('voltar'), 'Os meus jogos'),
      h('h1', {}, h('span', { class: 'peca branca' }), nomes.brancas, h('span', { class: 'contra' }, 'contra'), h('span', { class: 'peca preta' }), nomes.pretas),
      h('p', { class: 'suave' }, detalhes),
    ),
    h('div', { class: 'coluna' }, h('div', { class: 'palco' }, barra, caixaTabuleiro), controlos, grafico.elemento),
    h('div', { class: 'coluna direita' },
      h('div', { class: 'zona-cartao' }, cartao),
      h('section', { class: 'lista' }, h('h2', {}, 'Lances'), lista)),
  );
  const tabuleiro = new Tabuleiro(caixaTabuleiro, a.posicoes[0]!.fen, a.cor);

  // ---------- Lista de lances ----------
  const selo = (l: Lance) => {
    const { sinal, classe } = SINAIS[l.classificacao];
    return h('span', { class: `selo ${classe}`, title: l.classificacao },
      h('span', { 'aria-hidden': 'true' }, sinal), h('span', { class: 'so-leitor' }, l.classificacao));
  };
  const linhasDaLista = new Map<number, HTMLLIElement>();
  for (const l of a.lances) {
    let li = linhasDaLista.get(l.numero);
    if (!li) {
      li = h('li', {}, h('span', { class: 'numero' }, String(l.numero)), l.cor === 'pretas' ? h('span') : null);
      linhasDaLista.set(l.numero, li);
      lista.append(li);
    }
    const b = h(
      'button',
      {
        type: 'button',
        class: `lance${l.do_jogador ? ' meu' : ''}${momentos.has(l.ply) ? ' momento' : ''}`,
        onclick: () => navegar(l.ply),
      },
      h('span', {}, emPortugues(l.san)),
      selo(l),
    );
    botoesLance.set(l.ply, b);
    li.append(b);
  }

  // ---------- Cartão ----------
  const bloco = (titulo: string, texto: string) => h('div', { class: 'bloco' }, h('h3', {}, titulo), h('p', {}, texto));

  function cartaoResumo(): Node[] {
    const { resumo } = a;
    const adversario = a.cor === 'brancas' ? 'pretas' : 'brancas';
    const contagens = (Object.keys(SINAIS) as (keyof typeof SINAIS)[])
      .filter((c) => resumo.contagem[c] > 0)
      .map((c) => {
        const n = resumo.contagem[c];
        return h('li', {},
          h('span', { class: `selo ${SINAIS[c].classe}`, 'aria-hidden': 'true' }, SINAIS[c].sinal),
          `${n} ${n === 1 ? SINAIS[c].singular : SINAIS[c].plural}`);
      });
    const { fase, queda } = resumo.fase_critica;
    return semVazios([
      h('div', { class: 'precisao' },
        h('div', {}, h('strong', {}, percentagem(resumo.precisao[a.cor])), h('span', {}, 'a tua precisão')),
        h('div', { class: 'outra' }, h('strong', {}, percentagem(resumo.precisao[adversario])), h('span', {}, 'do adversário')),
      ),
      h('p', { class: 'texto' }, resumo.texto),
      h('ul', { class: 'contagem' }, ...contagens),
      fase ? bloco('Onde perdeste mais', `${FASES[fase]}: ${umaCasa(queda)} pontos de probabilidade de vitória, somando todos os lances.`) : null,
      resumo.ponto_forte ? bloco('O que fizeste bem', resumo.ponto_forte) : null,
      h('div', { class: 'bloco' },
        h('h3', {}, 'Lições desta partida'),
        h('ul', { class: 'licoes' }, ...resumo.licoes.map((l) => h('li', {}, h('strong', {}, TEMAS[l.tema] ?? l.tema), l.texto)))),
    ]);
  }

  const botaoLinha = (l: Lance) =>
    a.posicoes[l.ply - 1]!.linha.uci.length > 0
      ? h('button', { type: 'button', class: 'principal verde', onclick: () => void verLinha() }, 'Ver melhor linha')
      : null;

  function cartaoLance(l: Lance): Node[] {
    const m = momentos.get(l.ply);
    const falhou = l.do_jogador && l.queda >= 5;
    const topo = h('div', { class: 'lance-atual' },
      selo(l), h('strong', {}, nomeDoLance(l)), h('span', { class: 'suave' }, l.classificacao), m || falhou ? botaoLinha(l) : null);
    if (m) {
      return [
        topo,
        h('h2', {}, m.titulo),
        bloco('O que aconteceu', m.o_que_aconteceu),
        bloco(m.tipo === 'boa' ? 'Porque resulta' : 'A melhor jogada', m.melhor_jogada),
        h('div', { class: 'bloco reter' }, h('h3', {}, 'A reter'), h('p', {}, m.a_reter)),
      ];
    }
    const antes = a.posicoes[l.ply - 1]!;
    const texto = falhou && antes.melhor
      ? `Perdeste ${umaCasa(l.queda)} pontos de probabilidade de vitória. O Stockfish preferia ${emPortugues(antes.melhor.san)}.`
      : `Tens ${umaCasa(winDe(a.cor, a.posicoes[l.ply]!.win_brancas))}% de probabilidade de vitória nesta posição.`;
    return [topo, h('p', { class: 'texto' }, texto)];
  }

  function cartaoLinha(l: Lance, k: number): Node[] {
    const antes = a.posicoes[l.ply - 1]!;
    const introducao = antes.melhor?.uci === l.uci ? `A continuação depois de ${nomeDoLance(l)}.` : `Em vez de ${nomeDoLance(l)}.`;
    return [
      h('h2', {}, 'Melhor linha do Stockfish'),
      h('p', { class: 'suave' }, `${introducao} Avaliação: ${avaliacaoCurta(antes.avaliacao)}.`),
      h('ol', { class: 'passos' }, ...antes.linha.san.map((lance, i) =>
        h('li', {}, h('button', {
          type: 'button', 'aria-current': i + 1 === k ? 'step' : null, onclick: () => void passoDaLinha(i + 1),
        }, emPortugues(lance))))),
      h('div', { class: 'acoes' },
        h('button', { type: 'button', class: 'principal', onclick: () => navegar(ply) }, 'Voltar ao jogo'),
        h('button', { type: 'button', class: 'secundario', onclick: () => void verLinha() }, 'Repetir'),
      ),
    ];
  }

  // ---------- Atualização do ecrã ----------
  function mostrarAvaliacao(p: number) {
    const { avaliacao, win_brancas: win } = a.posicoes[p]!;
    preenchimento.style.setProperty('--parte', String(win / 100));
    valorBarra.textContent = avaliacaoCurta(avaliacao);
    valorBarra.classList.toggle('nas-pretas', win < 50);
    barra.setAttribute('aria-label', `Avaliação: ${avaliacaoCurta(avaliacao)}, ${umaCasa(win)}% para as brancas`);
  }

  let noCartao = '';
  function atualizar() {
    const agora = `${ply}${linha ? 'linha' : ''}`;
    const mudouCartao = agora !== noCartao;
    noCartao = agora;
    const l = a.lances[ply - 1];
    cartao.replaceChildren(...(linha && l ? cartaoLinha(l, linha.k) : l ? cartaoLance(l) : cartaoResumo()));
    cartao.classList.toggle('em-linha', linha !== null);
    if (mudouCartao) cartao.parentElement!.scrollTop = 0;
    for (const [p, b] of botoesLance) {
      if (p === ply) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
    // Só a lista se desloca, nunca a página.
    const atual = botoesLance.get(ply);
    const topo = atual ? atual.offsetTop - lista.offsetTop - lista.clientHeight / 2 + 20 : 0;
    lista.scrollTo({ top: topo, behavior: semMovimento() ? 'auto' : 'smooth' });
    grafico.marcar(ply);
    bInicio.disabled = ply === 0;
    bAnterior.disabled = linha ? linha.k === 0 : ply === 0;
    bSeguinte.disabled = linha ? linha.k >= a.posicoes[ply - 1]!.linha.uci.length : ply === ultimo;
    bErro.disabled = !paragens.some((p) => p > ply);
    bTocar.replaceChildren(icone(aTocar ? 'pausa' : 'tocar'));
    bTocar.setAttribute('aria-pressed', String(aTocar));
  }

  // ---------- Navegação no jogo ----------
  async function irPara(alvo: number) {
    const minha = ++vez;
    const vinhaDaLinha = linha !== null;
    const anterior = ply;
    linha = null;
    ply = Math.max(0, Math.min(ultimo, alvo));
    const l = a.lances[ply - 1];
    const m = momentos.get(ply);
    const perto = !vinhaDaLinha && Math.abs(anterior - ply) === 1;
    tabuleiro.limpar();
    atualizar();

    if (l && m) {
      // Momento-chave: mostra a posição anterior, desenha a seta e só depois joga o lance.
      await tabuleiro.posicao(a.posicoes[ply - 1]!.fen, !vinhaDaLinha && Math.abs(anterior - (ply - 1)) <= 1);
      if (minha !== vez) return;
      mostrarAvaliacao(ply - 1);
      tabuleiro.seta(l.uci, m.tipo === 'erro' ? 'vermelha' : 'verde');
      await espera(550);
      if (minha !== vez) return;
      await tabuleiro.posicao(a.posicoes[ply]!.fen, true);
      if (minha !== vez) return;
      for (const c of m.casas) tabuleiro.casa(c.casa, c.cor);
      // A seta verde do melhor lance fica guardada para «Ver melhor linha».
      for (const t of m.setas) {
        if (t.de + t.para !== l.uci.slice(0, 4) && t.cor !== 'verde') tabuleiro.seta(t.de + t.para, t.cor);
      }
    } else {
      if (l) for (const c of [l.uci.slice(0, 2), l.uci.slice(2, 4)]) tabuleiro.casa(c, 'ultimo');
      await tabuleiro.posicao(a.posicoes[ply]!.fen, perto);
      if (minha !== vez) return;
    }
    mostrarAvaliacao(ply);
    if (!aTocar) return;
    if (ply >= ultimo) pararAutoplay();
    else relogio = window.setTimeout(() => void irPara(ply + 1), m ? tempoDeLeitura(m) : PAUSA_LANCE);
  }

  function navegar(alvo: number) {
    pararAutoplay();
    void irPara(alvo);
  }

  function avancar() {
    if (linha) void passoDaLinha(linha.k + 1);
    else if (ply < ultimo) navegar(ply + 1);
  }

  function recuar() {
    if (linha) void passoDaLinha(linha.k - 1);
    else if (ply > 0) navegar(ply - 1);
  }

  function proximoErro() {
    const alvo = paragens.find((p) => p > ply);
    if (alvo) navegar(alvo);
  }

  function pararAutoplay() {
    clearTimeout(relogio);
    if (!aTocar) return;
    aTocar = false;
    atualizar();
  }

  function alternarAutoplay() {
    if (aTocar) return pararAutoplay();
    aTocar = true;
    void irPara(linha ? ply : ply >= ultimo ? 0 : ply + 1);
  }

  // ---------- Melhor linha ----------
  /** FEN de cada passo da linha do motor na posição anterior ao lance atual. */
  function fensDaLinha(): string[] {
    const { fen, linha: pv } = a.posicoes[ply - 1]!;
    const jogo = new Chess(fen);
    return [fen, ...pv.uci.map((u) => {
      jogo.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      return jogo.fen();
    })];
  }

  async function verLinha() {
    pararAutoplay();
    const minha = ++vez;
    const { uci } = a.posicoes[ply - 1]!.linha;
    const posicoes = fensDaLinha();
    linha = { k: 0 };
    tabuleiro.limpar();
    atualizar();
    mostrarAvaliacao(ply - 1);
    await tabuleiro.posicao(posicoes[0]!, true);
    for (let k = 1; k <= uci.length; k++) {
      if (minha !== vez) return;
      tabuleiro.limpar();
      tabuleiro.seta(uci[k - 1]!, 'verde');
      await espera(k === 1 ? 800 : PAUSA_LINHA / 2);
      if (minha !== vez) return;
      linha = { k };
      atualizar();
      await tabuleiro.posicao(posicoes[k]!, true);
      if (minha !== vez) return;
      tabuleiro.casa(uci[k - 1]!.slice(2, 4), 'verde');
      await espera(PAUSA_LINHA / 2);
    }
  }

  async function passoDaLinha(k: number) {
    const { uci } = a.posicoes[ply - 1]!.linha;
    if (!linha || k < 0 || k > uci.length) return;
    vez++;
    linha = { k };
    tabuleiro.limpar();
    if (k > 0) {
      tabuleiro.seta(uci[k - 1]!, 'verde');
      tabuleiro.casa(uci[k - 1]!.slice(2, 4), 'verde');
    }
    atualizar();
    await tabuleiro.posicao(fensDaLinha()[k]!, true);
  }

  // ---------- Teclado ----------
  function tecla(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // O espaço num botão já o carrega; fora deles, controla o autoplay.
    const emBotao = e.target instanceof Element && e.target.closest('button, a') !== null;
    const acoes: Record<string, () => void> = {
      ArrowRight: avancar,
      ArrowLeft: recuar,
      Home: () => navegar(0),
      End: () => navegar(ultimo),
      ...(emBotao ? {} : { ' ': alternarAutoplay }),
    };
    const acao = acoes[e.key];
    if (!acao) return;
    e.preventDefault();
    acao();
  }
  document.addEventListener('keydown', tecla);

  mostrarAvaliacao(0);
  atualizar();

  return {
    elemento,
    destruir() {
      vez++;
      clearTimeout(relogio);
      document.removeEventListener('keydown', tecla);
      grafico.destruir();
      tabuleiro.destruir();
    },
  };
}
