// POST /api/submit: cria um pedido de análise (formulário) ou volta a disparar um que falhou (JSON { id }).

import type { Config, Context } from '@netlify/functions';
import { disparar } from '../lib/disparo.ts';
import { exigirSessao, falha, json } from '../lib/http.ts';
import { atualizarJob, criarJob, guardarImagem, idValido, lerJob, publico } from '../lib/loja.ts';
import { lerDadosDoJogo, limparPgn, MAX_IMAGEM, PedidoInvalido, tipoDeImagem } from '../lib/pedido.ts';
import type { Job } from '../lib/tipos.ts';

/** Ao fim deste tempo sem resposta, um pedido «na fila» pode ser repetido. */
const PARADO_MS = 30 * 60 * 1000;

const enderecoDoSite = (pedido: Request, contexto: Context) =>
  new URL(contexto.site?.url || process.env.URL || pedido.url).origin;

async function criarPedido(pedido: Request): Promise<Job> {
  const form = await pedido.formData().catch(() => {
    throw new PedidoInvalido('O formulário não chegou completo.');
  });
  const dados = lerDadosDoJogo(form);
  const print = form.get('print');
  const pgn = form.get('pgn');
  const temPrint = print instanceof File && print.size > 0;
  const temPgn = typeof pgn === 'string' && pgn.trim() !== '';
  if (temPrint === temPgn) throw new PedidoInvalido('Envia um print ou cola o PGN.');

  const job: Job = {
    id: crypto.randomUUID(),
    ...dados,
    estado: 'na fila',
    criadoEm: new Date().toISOString(),
    disparadoEm: null,
    entrada: temPrint ? 'print' : 'pgn',
    tipoImagem: null,
    pgn: temPgn ? limparPgn(pgn) : null,
    sessaoUrl: null,
    erro: null,
    sumario: null,
  };
  if (temPrint) {
    if (print.size > MAX_IMAGEM) throw new PedidoInvalido('O print tem mais de 5 MB.');
    const dadosImagem = await print.arrayBuffer();
    job.tipoImagem = tipoDeImagem(dadosImagem);
    if (!job.tipoImagem) throw new PedidoInvalido('O print tem de ser PNG ou JPG.');
    await guardarImagem(job.id, dadosImagem);
  }
  await criarJob(job);
  return job;
}

async function repetirPedido(pedido: Request): Promise<Job> {
  const { id } = ((await pedido.json().catch(() => null)) ?? {}) as { id?: string };
  const job = idValido(id) ? await lerJob(id) : null;
  if (!job) throw new PedidoInvalido('Esse pedido já não existe.');
  const parado = Date.now() - Date.parse(job.disparadoEm ?? job.criadoEm) > PARADO_MS;
  if (job.estado !== 'erro' && !(job.estado === 'na fila' && (parado || !job.disparadoEm))) {
    throw new PedidoInvalido('Esse pedido ainda está a ser analisado.');
  }
  return job;
}

export default async (pedido: Request, contexto: Context): Promise<Response> => {
  const recusa = await exigirSessao(pedido);
  if (recusa) return recusa;

  let job: Job;
  try {
    const repetir = pedido.headers.get('content-type')?.startsWith('application/json');
    job = repetir ? await repetirPedido(pedido) : await criarPedido(pedido);
  } catch (erro) {
    if (erro instanceof PedidoInvalido) return falha(erro.message, 400);
    throw erro;
  }

  // Marca o disparo antes de chamar o /fire, para dois cliques não criarem duas sessões.
  const antes = job.disparadoEm;
  const marcado = await atualizarJob(job.id, (atual) =>
    atual.disparadoEm !== antes || atual.estado === 'pronto'
      ? null
      : { ...atual, estado: 'na fila', erro: null, sessaoUrl: null, disparadoEm: new Date().toISOString() },
  );
  if (!marcado) return falha('Esse pedido já foi enviado.', 409, { id: job.id });

  const disparo = await disparar(marcado, enderecoDoSite(pedido, contexto));
  const final = await atualizarJob(job.id, (atual) => {
    if (disparo.ok) return { ...atual, sessaoUrl: disparo.sessaoUrl };
    return atual.estado === 'pronto' ? null : { ...atual, estado: 'erro', erro: disparo.mensagem };
  });

  if (!disparo.ok) {
    console.error(`Disparo falhou (estado ${disparo.estado}) para o pedido ${job.id}`);
    return falha(
      disparo.mensagem,
      disparo.estado === 429 ? 429 : 502,
      { id: job.id },
      disparo.esperarSeg ? { 'retry-after': String(disparo.esperarSeg) } : {},
    );
  }
  return json({ job: publico(final ?? marcado) }, 201);
};

export const config: Config = { path: '/api/submit', method: 'POST' };
