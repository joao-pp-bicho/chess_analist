// Página inicial: formulário de nova análise, lições que se repetem e histórico.

import { FINS as FINS_POSSIVEIS } from '../../netlify/lib/pedido.ts';
import type { Fim, JobPublico, ResultadoJogo } from '../../netlify/lib/tipos.ts';
import { ErroApi, listarJogos, repetir, submeter } from './api.ts';
import { h } from './dom.ts';
import { prepararPrint, problemaDoPrint } from './imagem.ts';
import { licoesRepetidas } from './licoes.ts';
import { dataCurta, FINS, percentagem, RESULTADOS, TEMAS } from './textos.ts';

const ESCOLHER = 'Escolher print (PNG ou JPG, até 5 MB)';
const ANALISAR = 'Analisar partida';

function opcoes(nome: string, lista: [string, string][], aoMudar?: (valor: string) => void) {
  return lista.map(([valor, rotulo]) =>
    h('label', { class: 'opcao' },
      h('input', { type: 'radio', name: nome, value: valor, required: true, onchange: () => aoMudar?.(valor) }),
      h('span', {}, rotulo)));
}

function formulario(): HTMLElement {
  const aviso = h('p', { class: 'aviso', role: 'alert', hidden: true });
  const avisar = (texto: string) => {
    aviso.textContent = texto;
    aviso.hidden = !texto;
  };

  // ----- Print ou PGN -----
  const previa = h('img', { alt: 'Pré-visualização do print', hidden: true });
  const textoPrint = h('span', {}, ESCOLHER);
  const campoPrint = h('input', { type: 'file', name: 'print', accept: 'image/png,image/jpeg', required: true });
  campoPrint.addEventListener('change', () => {
    const ficheiro = campoPrint.files?.[0];
    if (previa.src) URL.revokeObjectURL(previa.src);
    previa.removeAttribute('src');
    previa.hidden = true;
    avisar('');
    textoPrint.textContent = ficheiro?.name ?? ESCOLHER;
    if (!ficheiro) return;
    const problema = problemaDoPrint(ficheiro);
    if (problema) {
      campoPrint.value = '';
      textoPrint.textContent = ESCOLHER;
      avisar(problema);
      return;
    }
    previa.src = URL.createObjectURL(ficheiro);
    previa.hidden = false;
  });
  const campoPgn = h('textarea', {
    name: 'pgn', rows: 6, maxlength: 30000, spellcheck: 'false', placeholder: '1. e4 e5 2. Nf3 Nc6 …', 'aria-label': 'PGN da partida',
  });
  const zonaPrint = h('label', { class: 'largar' }, campoPrint, previa, textoPrint);
  const zonaPgn = h('div', { hidden: true }, campoPgn);
  const entradas = opcoes('entrada', [['print', 'Print da partida'], ['pgn', 'Colar PGN']], (valor) => {
    const print = valor === 'print';
    zonaPrint.hidden = !print;
    zonaPgn.hidden = print;
    campoPrint.required = print;
    campoPgn.required = !print;
    avisar('');
  });
  entradas[0]!.querySelector('input')!.checked = true;

  // ----- Como acabou depende do resultado -----
  const grupoFim = h('div', { class: 'opcoes' }, ...opcoes('fim', Object.entries(FINS)));
  const filtrarFins = (resultado: string) => {
    const possiveis = FINS_POSSIVEIS[resultado as ResultadoJogo];
    for (const input of grupoFim.querySelectorAll('input')) {
      input.disabled = !possiveis.includes(input.value as Fim);
      if (input.disabled) input.checked = false;
    }
  };

  const botao = h('button', { class: 'principal' }, ANALISAR);
  const form = h('form', { class: 'folha formulario' },
    h('h1', {}, 'Analisar uma partida'),
    h('fieldset', {},
      h('legend', { class: 'so-leitor' }, 'Como queres enviar a partida'),
      h('div', { class: 'opcoes juntas' }, ...entradas), zonaPrint, zonaPgn),
    h('fieldset', {},
      h('legend', {}, 'Joguei com'),
      h('div', { class: 'opcoes juntas' }, ...opcoes('cor', [['brancas', 'Brancas'], ['pretas', 'Pretas']]))),
    h('fieldset', {},
      h('legend', {}, 'Resultado'),
      h('div', { class: 'opcoes juntas' }, ...opcoes('resultado', Object.entries(RESULTADOS), filtrarFins))),
    h('fieldset', {}, h('legend', {}, 'Como acabou'), grupoFim),
    h('div', { class: 'par' },
      h('label', {}, 'Rating (opcional)',
        h('input', { name: 'rating', inputmode: 'numeric', pattern: '[0-9]{2,4}', maxlength: 4, title: 'Um número, por exemplo 1450', placeholder: '1450' })),
      h('label', {}, 'Ritmo (opcional)', h('input', { name: 'ritmo', maxlength: 40, placeholder: '10+5' })),
    ),
    botao,
    aviso,
  );

  /** Pedido já guardado cujo disparo falhou: repetir não volta a enviar o print. */
  let porRepetir: string | null = null;
  form.addEventListener('input', () => {
    porRepetir = null;
    botao.textContent = ANALISAR;
  });

  async function enviar(): Promise<JobPublico> {
    if (porRepetir) return repetir(porRepetir);
    const dados = new FormData(form);
    const print = dados.get('print');
    if (dados.get('entrada') === 'print' && print instanceof File) {
      dados.set('print', await prepararPrint(print));
      dados.delete('pgn');
    } else {
      dados.delete('print');
    }
    dados.delete('entrada');
    return submeter(dados);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    botao.disabled = true;
    botao.textContent = 'A enviar…';
    avisar('');
    try {
      const job = await enviar();
      location.hash = `#/jogo/${job.id}`;
    } catch (erro) {
      porRepetir = erro instanceof ErroApi ? erro.id : null;
      avisar((erro as Error).message);
      botao.textContent = porRepetir ? 'Tentar de novo' : ANALISAR;
      botao.disabled = false;
    }
  });
  return form;
}

function licoes(jobs: JobPublico[]): HTMLElement | null {
  const prontos = jobs.filter((j) => j.estado === 'pronto');
  if (prontos.length === 0) return null;
  const repetidas = licoesRepetidas(prontos).slice(0, 5);
  return h('section', { class: 'repetidas' },
    h('h2', {}, 'As lições que mais se repetem'),
    repetidas.length
      ? h('ol', {}, ...repetidas.map(({ tema, vezes }) =>
          h('li', {},
            h('span', {}, TEMAS[tema] ?? tema),
            h('span', { class: 'suave' }, `${vezes} de ${prontos.length} partidas`),
            h('span', { class: 'medida', 'aria-hidden': 'true' }, h('span', { style: `width:${(vezes / prontos.length) * 100}%` })))))
      : h('p', { class: 'suave' }, 'Ainda não há nenhuma lição repetida. Aparecem aqui quando o mesmo tema surgir em duas partidas.'),
  );
}

function linhaDoHistorico(j: JobPublico): HTMLElement {
  const su = j.sumario;
  const falhas = su ? su.contagem['Erro'] + su.contagem['Erro grave'] + su.contagem['Mate falhado'] : 0;
  const estado = j.estado === 'pronto' && su
    ? h('span', { class: 'numeros' },
        h('strong', {}, percentagem(su.precisao)),
        h('span', { class: 'suave' }, falhas === 0 ? 'sem erros' : falhas === 1 ? '1 erro' : `${falhas} erros`))
    : h('span', { class: `estado${j.estado === 'erro' ? ' com-erro' : ''}` }, j.estado === 'erro' ? 'Com erro' : 'A analisar…');
  const detalhes = [`por ${FINS[j.fim].toLowerCase()}`, su?.abertura, j.ritmo, dataCurta(j.criadoEm)].filter(Boolean).join(' · ');
  return h('li', {},
    h('a', { href: `#/jogo/${j.id}` },
      h('span', { class: `peca ${j.cor === 'brancas' ? 'branca' : 'preta'}`, role: 'img', 'aria-label': `Com as ${j.cor}`, title: `Joguei com as ${j.cor}` }),
      h('span', { class: 'quem' },
        h('strong', {}, RESULTADOS[j.resultado], su?.adversario ? ` contra ${su.adversario}` : null),
        h('span', { class: 'suave' }, detalhes)),
      estado,
    ));
}

export function paginaInicial(): HTMLElement {
  const lado = h('div', { class: 'lado' }, h('p', { class: 'suave' }, 'A carregar os teus jogos…'));
  const carregar = async () => {
    try {
      const jobs = await listarJogos();
      const repetidas = licoes(jobs);
      lado.replaceChildren(
        ...(repetidas ? [repetidas] : []),
        h('section', { class: 'historico' },
          h('h2', {}, 'Os meus jogos'),
          jobs.length
            ? h('ol', {}, ...jobs.map(linhaDoHistorico))
            : h('p', { class: 'suave' }, 'Ainda não analisaste nenhuma partida. Envia a primeira pelo formulário.')),
      );
    } catch (erro) {
      lado.replaceChildren(
        h('p', { class: 'aviso', role: 'alert' }, (erro as Error).message),
        h('button', { type: 'button', class: 'secundario', onclick: () => void carregar() }, 'Carregar de novo'),
      );
    }
  };
  void carregar();
  return h('main', { class: 'inicio' }, formulario(), lado);
}
