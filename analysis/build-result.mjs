#!/usr/bin/env node
// Junta os cálculos do motor aos textos escritos pela sessão, no formato de schema.json.
//
//   node analysis/build-result.mjs modelo --analise analise.json --out textos.json
//   node analysis/build-result.mjs montar --analise analise.json --textos textos.json --job <id> --out resultado.json
//   node analysis/build-result.mjs erro   --job <id> --codigo print-ilegivel --mensagem "…" --out resultado.json

import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { executadoDiretamente } from './lib/cli.mjs';
import { enParaPt, nucleo, ptParaEn } from './lib/notacao.mjs';

const schema = JSON.parse(readFileSync(new URL('./schema.json', import.meta.url), 'utf8'));
const { definitions: defs } = schema;
const CAMPOS = ['titulo', 'o_que_aconteceu', 'melhor_jogada', 'a_reter'];

const lerJson = (ficheiro) => JSON.parse(readFileSync(ficheiro, 'utf8'));
const listaPt = (linha) => linha.san.map(enParaPt);

function avaliacaoLegivel({ tipo, valor, vencedor }) {
  if (tipo === 'mate') return valor === 0 ? `mate das ${vencedor}` : `mate em ${Math.abs(valor)} das ${valor > 0 ? 'brancas' : 'pretas'}`;
  return (valor >= 0 ? '+' : '') + (valor / 100).toFixed(2);
}

/** Lances que os textos de um momento podem citar: o jogado e os das linhas do motor. */
function lancesPermitidos(analise, ply) {
  const antes = analise.posicoes[ply - 1];
  const depois = analise.posicoes[ply];
  return [analise.lances[ply - 1].san, ...antes.linha.san, ...(antes.segunda?.linha.san ?? []), ...depois.linha.san];
}

/** Ficheiro de textos por preencher, com o contexto de cada momento. */
export function criarModelo(analise) {
  return {
    jogadores: { brancas: '', pretas: '' },
    abertura: '',
    momentos: analise.momentos.map(({ ply, tipo }) => {
      const l = analise.lances[ply - 1];
      const antes = analise.posicoes[ply - 1];
      const depois = analise.posicoes[ply];
      return {
        ply,
        _contexto: {
          tipo,
          lance: `${l.numero}${l.cor === 'brancas' ? '.' : '...'} ${enParaPt(l.san)}`,
          classificacao: l.classificacao,
          queda_win: l.queda,
          fase: l.fase,
          fen_antes: antes.fen,
          avaliacao_antes: avaliacaoLegivel(antes.avaliacao),
          avaliacao_depois: avaliacaoLegivel(depois.avaliacao),
          melhor_linha: listaPt(antes.linha),
          segunda_opcao: antes.segunda ? listaPt(antes.segunda.linha) : [],
          resposta_do_motor_ao_lance_jogado: listaPt(depois.linha),
        },
        titulo: '',
        o_que_aconteceu: '',
        melhor_jogada: '',
        a_reter: '',
        tema: '',
        setas: [],
        casas: [],
      };
    }),
    resumo: { texto: '', ponto_forte: '', licoes: [{ tema: '', texto: '' }] },
  };
}

// Só lances inequívocos: com letra de peça, captura, promoção ou roque. Uma casa isolada
// («e4») tanto pode ser um lance de peão como uma referência à casa, por isso passa.
const LANCE_NO_TEXTO =
  /(?<![\p{L}\d])(?:O-O-O|O-O|0-0-0|0-0|[RDTBCKQN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=?[RDTBCQN])?|[a-h][18]=[RDTBCQN])(?![\p{L}\d])/gu;

/** Lances citados num texto (notação portuguesa) que não pertencem às linhas permitidas. */
export function lancesForaDaLinha(texto, permitidos) {
  const conjunto = new Set(permitidos.map(nucleo));
  return (texto.match(LANCE_NO_TEXTO) ?? []).filter((lance) => {
    const en = ptParaEn(lance.replace(/0/g, 'O'));
    return /[KQN]/.test(lance) || !conjunto.has(nucleo(en));
  });
}

function verificarTexto(erros, onde, valor, regra) {
  if (typeof valor !== 'string' || valor.trim().length < (regra.minLength ?? 0)) erros.push(`${onde}: falta o texto`);
  else if (valor.length > regra.maxLength) erros.push(`${onde}: ${valor.length} caracteres, o máximo é ${regra.maxLength}`);
}

function verificarTema(erros, onde, tema) {
  if (!defs.tema.enum.includes(tema)) erros.push(`${onde}: tema «${tema}» inválido. Usa um de: ${defs.tema.enum.join(', ')}`);
}

const semDuplicados = (itens) => [...new Map(itens.map((i) => [JSON.stringify(i), i])).values()];

/** Junta análise e textos. Devolve { resultado, erros }; só há resultado se não houver erros. */
export function montar(analise, textos, job) {
  const erros = [];
  const regras = defs.momento.properties;
  const escritos = new Map((textos.momentos ?? []).map((m) => [m.ply, m]));

  const momentos = analise.momentos.map((base) => {
    const onde = `momento ${base.ply}`;
    const escrito = escritos.get(base.ply);
    escritos.delete(base.ply);
    if (!escrito) {
      erros.push(`${onde}: falta no ficheiro de textos`);
      return base;
    }
    const permitidos = lancesPermitidos(analise, base.ply);
    for (const campo of CAMPOS) {
      verificarTexto(erros, `${onde}.${campo}`, escrito[campo], regras[campo]);
      const fora = lancesForaDaLinha(String(escrito[campo] ?? ''), permitidos);
      if (fora.length) {
        erros.push(`${onde}.${campo}: lances fora das linhas do Stockfish: ${fora.join(', ')}. ` +
          `Permitidos: ${[...new Set(permitidos.map(enParaPt))].join(', ')}`);
      }
    }
    verificarTema(erros, onde, escrito.tema);
    const casaValida = (casa) => new RegExp(defs.casa.pattern).test(casa);
    const cores = regras.casas.items.properties.cor.enum;
    const setas = escrito.setas ?? [];
    const casas = escrito.casas ?? [];
    for (const s of setas) {
      if (!casaValida(s.de) || !casaValida(s.para) || !cores.includes(s.cor)) erros.push(`${onde}: seta inválida ${JSON.stringify(s)}`);
    }
    for (const c of casas) {
      if (!casaValida(c.casa) || !cores.includes(c.cor)) erros.push(`${onde}: casa inválida ${JSON.stringify(c)}`);
    }
    return {
      ply: base.ply,
      tipo: base.tipo,
      ...Object.fromEntries(CAMPOS.map((campo) => [campo, String(escrito[campo] ?? '').trim()])),
      tema: escrito.tema,
      setas: semDuplicados([...base.setas, ...setas.map(({ de, para, cor }) => ({ de, para, cor }))]).slice(0, regras.setas.maxItems),
      casas: semDuplicados([...base.casas, ...casas.map(({ casa, cor }) => ({ casa, cor }))]).slice(0, regras.casas.maxItems),
    };
  });
  for (const ply of escritos.keys()) erros.push(`momento ${ply}: não foi escolhido pelo motor, remove-o`);

  const { texto, ponto_forte: pontoForte, licoes = [] } = textos.resumo ?? {};
  const regrasResumo = defs.resumo.properties;
  verificarTexto(erros, 'resumo.texto', texto, regrasResumo.texto);
  if (pontoForte) verificarTexto(erros, 'resumo.ponto_forte', pontoForte, regrasResumo.ponto_forte);
  if (licoes.length < 1 || licoes.length > 3) erros.push('resumo.licoes: escreve entre 1 e 3 lições');
  for (const [i, licao] of licoes.entries()) {
    verificarTexto(erros, `resumo.licoes[${i}].texto`, licao.texto, regrasResumo.licoes.items.properties.texto);
    verificarTema(erros, `resumo.licoes[${i}]`, licao.tema);
  }
  if (!new RegExp(schema.properties.job.pattern).test(job ?? '')) erros.push('job: identificador inválido');
  if (erros.length) return { erros };

  const jogadores = Object.fromEntries(
    Object.entries(textos.jogadores ?? {})
      .filter(([cor, nome]) => defs.cor.enum.includes(cor) && nome)
      .map(([cor, nome]) => [cor, String(nome).slice(0, 60)]),
  );
  return {
    erros,
    resultado: {
      versao: 1,
      job,
      estado: 'pronto',
      cor: analise.cor,
      ...(Object.keys(jogadores).length ? { jogadores } : {}),
      ...(textos.abertura ? { abertura: String(textos.abertura).slice(0, 100) } : {}),
      motor: analise.motor,
      posicoes: analise.posicoes,
      lances: analise.lances,
      momentos,
      resumo: {
        texto: texto.trim(),
        ...(pontoForte ? { ponto_forte: pontoForte.trim() } : {}),
        ...analise.resumo,
        licoes: licoes.map((l) => ({ tema: l.tema, texto: l.texto.trim() })),
      },
    },
  };
}

export function criarErro(job, codigo, mensagem) {
  return { versao: 1, job, estado: 'erro', erro: { codigo, mensagem } };
}

function principal() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      analise: { type: 'string' }, textos: { type: 'string' }, job: { type: 'string' },
      codigo: { type: 'string' }, mensagem: { type: 'string' }, out: { type: 'string' },
    },
  });
  const guardar = (dados) => {
    writeFileSync(v.out, JSON.stringify(dados, null, 2));
    console.log(`Escrito em ${v.out}`);
  };
  const comando = positionals[0];
  if (v.out && comando === 'modelo' && v.analise) {
    guardar(criarModelo(lerJson(v.analise)));
  } else if (v.out && comando === 'montar' && v.analise && v.textos && v.job) {
    const { resultado, erros } = montar(lerJson(v.analise), lerJson(v.textos), v.job);
    if (!resultado) {
      console.error(`Há ${erros.length} problema(s) a corrigir no ficheiro de textos:\n- ${erros.join('\n- ')}`);
      process.exit(1);
    }
    guardar(resultado);
  } else if (v.out && comando === 'erro' && v.job && v.codigo && v.mensagem) {
    const codigos = schema.properties.erro.properties.codigo.enum;
    if (!codigos.includes(v.codigo)) {
      console.error(`Código inválido. Usa um de: ${codigos.join(', ')}`);
      process.exit(2);
    }
    guardar(criarErro(v.job, v.codigo, v.mensagem.slice(0, 600)));
  } else {
    console.error('Uso: node analysis/build-result.mjs modelo|montar|erro … --out <ficheiro> (ver o início do script)');
    process.exit(2);
  }
}

if (executadoDiretamente(import.meta.url)) principal();
