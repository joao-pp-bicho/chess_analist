import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './estilo.css';
import { ErroApi, verJogo } from './api.ts';
import { h, icone } from './dom.ts';
import { paginaDeEspera } from './espera.ts';
import { paginaInicial } from './inicio.ts';

const INTERVALO_MS = 10_000;

const raiz = document.getElementById('app')!;
const conteudo = h('div');
raiz.append(
  h('header', { class: 'topo' },
    h('a', { href: '#/', class: 'marca' }, h('img', { src: '/icone.svg', alt: '', width: 28, height: 28 }), 'Lance a lance'),
    h('button', {
      type: 'button', class: 'controlo', 'aria-label': 'Mudar entre modo claro e escuro', title: 'Modo claro ou escuro', onclick: mudarTema,
    }, icone('tema')),
  ),
  conteudo,
);

// Limpa o parâmetro deixado pela página que repete o pedido depois de uma ligação externa.
if (new URLSearchParams(location.search).has('r')) history.replaceState(null, '', location.pathname + location.hash);

function mudarTema() {
  const { dataset } = document.documentElement;
  const escuro = dataset.tema ? dataset.tema === 'escuro' : matchMedia('(prefers-color-scheme: dark)').matches;
  dataset.tema = escuro ? 'claro' : 'escuro';
  try {
    localStorage.setItem('tema', dataset.tema);
  } catch {
    // sem armazenamento, o tema dura até fechar a página
  }
}

let destruir: (() => void) | null = null;
let relogio = 0;
/** Muda a cada navegação, para ignorar respostas de páginas de onde já se saiu. */
let vez = 0;

function mostrar(elemento: HTMLElement, aoSair: (() => void) | null = null) {
  destruir?.();
  destruir = aoSair;
  conteudo.replaceChildren(elemento);
}

function mostrarFalha(erro: unknown, perdido: boolean) {
  mostrar(h('main', { class: 'espera' },
    h('div', { class: 'folha' },
      h('h1', {}, perdido ? 'Esta partida não existe' : 'Não foi possível abrir a partida'),
      h('p', { class: 'texto' }, (erro as Error).message),
      h('p', {}, h('a', { href: '#/' }, 'Voltar aos meus jogos')))));
}

async function mostrarJogo(id: string, minha: number) {
  try {
    const { job, resultado } = await verJogo(id);
    if (minha !== vez) return;
    if (job.estado === 'pronto' && resultado) {
      const { paginaDeRevisao } = await import('./revisao.ts');
      if (minha !== vez) return;
      const pagina = paginaDeRevisao(job, resultado);
      mostrar(pagina.elemento, pagina.destruir);
      return;
    }
    mostrar(paginaDeEspera(job, navegar));
    if (job.estado === 'erro') return;
  } catch (erro) {
    if (minha !== vez) return;
    const perdido = erro instanceof ErroApi && erro.estado === 404;
    mostrarFalha(erro, perdido);
    if (perdido) return;
  }
  relogio = window.setTimeout(() => void mostrarJogo(id, minha), INTERVALO_MS);
}

function navegar() {
  clearTimeout(relogio);
  const minha = ++vez;
  const id = /^#\/jogo\/([0-9a-f-]{36})$/.exec(location.hash)?.[1];
  scrollTo(0, 0);
  if (id) {
    mostrar(h('main', { class: 'espera' }, h('p', { class: 'suave' }, 'A abrir a partida…')));
    void mostrarJogo(id, minha);
  } else {
    mostrar(paginaInicial());
  }
}

addEventListener('hashchange', navegar);
navegar();
