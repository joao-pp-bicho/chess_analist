import type { JobPublico } from '../../netlify/lib/tipos.ts';

/** Temas que aparecem em mais do que uma partida, do mais repetido para o menos. */
export function licoesRepetidas(jobs: Pick<JobPublico, 'sumario'>[]): { tema: string; vezes: number }[] {
  const contagem = new Map<string, number>();
  for (const { sumario } of jobs) {
    for (const tema of new Set(sumario?.temas)) contagem.set(tema, (contagem.get(tema) ?? 0) + 1);
  }
  return [...contagem]
    .map(([tema, vezes]) => ({ tema, vezes }))
    .filter((l) => l.vezes > 1)
    .sort((a, b) => b.vezes - a.vezes);
}
