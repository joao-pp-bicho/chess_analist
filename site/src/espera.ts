// Página de um pedido que ainda não tem resultado: em análise ou com erro.

import type { JobPublico } from '../../netlify/lib/tipos.ts';
import { repetir } from './api.ts';
import { h, icone } from './dom.ts';
import { dataCurta, desfecho } from './textos.ts';

const DEMORADO_MS = 30 * 60 * 1000;

export function paginaDeEspera(job: JobPublico, aoRepetir: () => void): HTMLElement {
  const passou = Date.now() - Date.parse(job.disparadoEm ?? job.criadoEm);
  const demorado = job.estado === 'na fila' && passou > DEMORADO_MS;
  const minutos = Math.floor(passou / 60_000);
  const aviso = h('p', { class: 'aviso', role: 'alert', hidden: true });

  const bRepetir = h('button', {
    type: 'button',
    class: 'principal',
    async onclick() {
      bRepetir.disabled = true;
      aviso.hidden = true;
      try {
        await repetir(job.id);
        aoRepetir();
      } catch (erro) {
        aviso.textContent = (erro as Error).message;
        aviso.hidden = false;
        bRepetir.disabled = false;
      }
    },
  }, 'Tentar de novo');

  const corpo = job.estado === 'erro'
    ? [h('h1', {}, 'Esta análise não ficou feita'), h('p', { class: 'texto' }, job.erro ?? 'Ocorreu um erro.'), bRepetir]
    : [
        h('div', { class: 'a-pensar', 'aria-hidden': 'true' }, ...Array.from({ length: 8 }, () => h('span'))),
        h('h1', {}, 'A analisar… pode demorar alguns minutos'),
        h('p', { class: 'texto' }, demorado
          ? 'Está a demorar mais do que é normal. Abre a sessão para ver o que se passa ou tenta de novo.'
          : `Esta página atualiza-se sozinha, podes deixá-la aberta.${minutos > 0 ? ` Começou há ${minutos} min.` : ''}`),
        demorado ? bRepetir : null,
      ];

  return h('main', { class: 'espera' },
    h('a', { href: '#/', class: 'voltar' }, icone('voltar'), 'Os meus jogos'),
    h('div', { class: 'folha' },
      ...corpo,
      aviso,
      job.sessaoUrl
        ? h('p', {}, h('a', { href: job.sessaoUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Ver a sessão no Claude Code'))
        : null,
      h('p', { class: 'suave' }, `${desfecho(job)}, com as ${job.cor} · ${dataCurta(job.criadoEm)}`),
    ),
  );
}
