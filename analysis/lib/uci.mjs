// Ligação a um motor UCI por stdin/stdout.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';

export const STOCKFISH_NATIVO = '/usr/games/stockfish';
const FOLGA_MS = 30_000;

/** Stockfish nativo, se existir; caso contrário, o do pacote npm. */
export function localizarMotor() {
  const nativo = process.env.STOCKFISH_PATH || STOCKFISH_NATIVO;
  if (existsSync(nativo)) return { origem: 'nativo', comando: nativo, argumentos: [] };
  const findEngine = createRequire(import.meta.url)('stockfish').findEngine;
  return { origem: 'npm', comando: process.execPath, argumentos: [findEngine('lite-single')] };
}

/** Lê uma linha «info … score … pv …». Devolve null se não trouxer avaliação com lances. */
export function lerInfo(linha) {
  const score = /\bscore (cp|mate) (-?\d+)(?: (lowerbound|upperbound))?/.exec(linha);
  const pv = /\bpv (.+)$/.exec(linha);
  if (!score || !pv) return null;
  return {
    multipv: Number(/\bmultipv (\d+)/.exec(linha)?.[1] ?? 1),
    profundidade: Number(/\bdepth (\d+)/.exec(linha)?.[1] ?? 0),
    tipo: score[1],
    valor: Number(score[2]),
    limite: score[3] !== undefined,
    pv: pv[1].trim().split(/\s+/),
  };
}

/** Escolhe a linha final de cada opção, coerente com o «bestmove» do motor. */
export function escolherLinhas(infos, bestmove) {
  const ultima = (filtro) =>
    infos.findLast((i) => !i.limite && filtro(i)) ?? infos.findLast(filtro);
  const primeira = ultima((i) => i.multipv === 1 && i.pv[0] === bestmove) ?? ultima((i) => i.pv[0] === bestmove);
  if (!primeira) return [];
  const segunda = ultima((i) => i.multipv === 2 && i.pv[0] !== bestmove);
  return segunda ? [primeira, segunda] : [primeira];
}

export class Motor {
  #processo;
  #ouvinte = null;
  #falha = null;
  nome = 'Stockfish';

  static async iniciar({ comando, argumentos }, { multipv = 2, hash = 128 } = {}) {
    const motor = new Motor();
    motor.#processo = spawn(comando, argumentos, { stdio: ['pipe', 'pipe', 'ignore'] });
    motor.#processo.on('error', (erro) => motor.#terminou(erro));
    motor.#processo.on('exit', (codigo) => motor.#terminou(new Error(`O motor terminou (código ${codigo}).`)));
    motor.#processo.stdin.on('error', () => {});
    createInterface({ input: motor.#processo.stdout }).on('line', (linha) => motor.#ouvinte?.linha(linha));

    await motor.#pedir(['uci'], (linha) => {
      if (linha.startsWith('id name ')) motor.nome = linha.slice(8).trim();
      return linha === 'uciok';
    });
    await motor.#pedir(
      ['setoption name Threads value 1', `setoption name Hash value ${hash}`, `setoption name MultiPV value ${multipv}`, 'isready'],
      (linha) => linha === 'readyok',
    );
    return motor;
  }

  #terminou(erro) {
    this.#falha ??= erro;
    this.#ouvinte?.falhar(this.#falha);
  }

  #pedir(comandos, aoReceber, limiteMs = FOLGA_MS) {
    return new Promise((resolver, rejeitar) => {
      if (this.#falha) return rejeitar(this.#falha);
      const fim = (acao, valor) => {
        clearTimeout(relogio);
        this.#ouvinte = null;
        acao(valor);
      };
      const relogio = setTimeout(() => fim(rejeitar, new Error('O motor deixou de responder.')), limiteMs);
      this.#ouvinte = {
        linha: (linha) => aoReceber(linha) && fim(resolver),
        falhar: (erro) => fim(rejeitar, erro),
      };
      for (const comando of comandos) this.#processo.stdin.write(comando + '\n');
    });
  }

  /** Analisa a posição a que se chega com `lances` (UCI) a partir de `fenInicial`. */
  async analisar(fenInicial, lances, { profundidade, movetime }) {
    const infos = [];
    let bestmove = null;
    const posicao = `position fen ${fenInicial}${lances.length ? ` moves ${lances.join(' ')}` : ''}`;
    await this.#pedir(
      [posicao, `go depth ${profundidade} movetime ${movetime}`],
      (linha) => {
        if (linha.startsWith('info ')) {
          const info = lerInfo(linha);
          if (info) infos.push(info);
        }
        if (!linha.startsWith('bestmove')) return false;
        bestmove = linha.split(/\s+/)[1];
        return true;
      },
      movetime + FOLGA_MS,
    );
    return escolherLinhas(infos, bestmove);
  }

  fechar() {
    this.#ouvinte = null;
    this.#processo.removeAllListeners('exit');
    this.#processo.kill();
  }
}
