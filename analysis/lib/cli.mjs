import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** O módulo foi chamado com `node ficheiro.mjs` (e não importado)? */
export function executadoDiretamente(url) {
  return Boolean(process.argv[1]) && url === pathToFileURL(realpathSync(process.argv[1])).href;
}
