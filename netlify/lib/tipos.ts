// Tipos partilhados entre as functions e o site. O formato do resultado segue analysis/schema.json.

export type Cor = 'brancas' | 'pretas';
export type ResultadoJogo = 'ganhei' | 'perdi' | 'empate';
export type Fim = 'xeque-mate' | 'desistencia' | 'tempo' | 'afogamento' | 'repeticao' | 'acordo';
export type Estado = 'na fila' | 'pronto' | 'erro';
export type Fase = 'abertura' | 'meio-jogo' | 'final';
export type Classificacao = 'Melhor' | 'Bom' | 'Imprecisão' | 'Erro' | 'Erro grave' | 'Mate falhado';
export type CorMarca = 'vermelha' | 'verde' | 'amarela';

export interface DadosDoJogo {
  cor: Cor;
  resultado: ResultadoJogo;
  fim: Fim;
  rating: number | null;
  ritmo: string | null;
}

export interface Sumario {
  precisao: number | null;
  contagem: Record<Classificacao, number>;
  faseCritica: Fase | null;
  temas: string[];
  adversario: string | null;
  abertura: string | null;
  lances: number;
}

/** Documento guardado em jobs/<id>. */
export interface Job extends DadosDoJogo {
  id: string;
  estado: Estado;
  criadoEm: string;
  disparadoEm: string | null;
  entrada: 'print' | 'pgn';
  tipoImagem: string | null;
  pgn: string | null;
  sessaoUrl: string | null;
  erro: string | null;
  sumario: Sumario | null;
}

/** O que o site recebe: igual ao Job, mas sem o PGN. */
export type JobPublico = Omit<Job, 'pgn' | 'tipoImagem'>;

export interface Avaliacao {
  tipo: 'cp' | 'mate';
  valor: number;
  vencedor?: Cor;
}

export interface Linha {
  san: string[];
  uci: string[];
}

export interface Posicao {
  ply: number;
  fen: string;
  avaliacao: Avaliacao;
  win_brancas: number;
  melhor: { san: string; uci: string } | null;
  linha: Linha;
  segunda: { avaliacao: Avaliacao; melhor: { san: string; uci: string }; linha: Linha } | null;
  profundidade: number;
}

export interface Lance {
  ply: number;
  numero: number;
  cor: Cor;
  san: string;
  uci: string;
  do_jogador: boolean;
  fase: Fase;
  classificacao: Classificacao;
  queda: number;
}

export interface Momento {
  ply: number;
  tipo: 'erro' | 'boa';
  titulo: string;
  o_que_aconteceu: string;
  melhor_jogada: string;
  a_reter: string;
  tema: string;
  setas: { de: string; para: string; cor: CorMarca }[];
  casas: { casa: string; cor: CorMarca }[];
}

export interface Analise {
  versao: 1;
  job: string;
  estado: 'pronto';
  cor: Cor;
  jogadores?: Partial<Record<Cor, string>>;
  abertura?: string;
  motor: { nome: string; origem: 'nativo' | 'npm'; profundidade: number; movetime: number; multipv: number };
  posicoes: Posicao[];
  lances: Lance[];
  momentos: Momento[];
  resumo: {
    texto: string;
    ponto_forte?: string;
    precisao: Record<Cor, number | null>;
    contagem: Record<Classificacao, number>;
    fase_critica: { fase: Fase | null; queda: number; por_fase: Record<Fase, number> };
    licoes: { tema: string; texto: string }[];
  };
}

export interface AnaliseFalhada {
  versao: 1;
  job: string;
  estado: 'erro';
  erro: { codigo: string; mensagem: string };
}

export type ResultadoRecebido = Analise | AnaliseFalhada;
