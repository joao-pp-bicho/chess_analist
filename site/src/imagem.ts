// Preparação do print antes de o enviar.

export const MAX_PRINT = 5 * 1024 * 1024;
/** Acima disto, o Netlify recusa o envio: os ficheiros binários crescem um terço pelo caminho. */
const MAX_ENVIO = 4 * 1024 * 1024;
const MAX_LADO = 3200;

export function problemaDoPrint(ficheiro: File): string | null {
  if (!['image/png', 'image/jpeg'].includes(ficheiro.type)) return 'O print tem de ser PNG ou JPG.';
  if (ficheiro.size > MAX_PRINT) return 'O print tem mais de 5 MB.';
  return null;
}

/** Prints entre 4 e 5 MB são convertidos para JPG de alta qualidade; os outros seguem como estão. */
export async function prepararPrint(ficheiro: File): Promise<File> {
  if (ficheiro.size <= MAX_ENVIO) return ficheiro;
  const imagem = await createImageBitmap(ficheiro);
  const escala = Math.min(1, MAX_LADO / Math.max(imagem.width, imagem.height));
  const tela = document.createElement('canvas');
  tela.width = Math.round(imagem.width * escala);
  tela.height = Math.round(imagem.height * escala);
  tela.getContext('2d')!.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  for (const qualidade of [0.92, 0.8, 0.65]) {
    const blob = await new Promise<Blob | null>((r) => tela.toBlob(r, 'image/jpeg', qualidade));
    if (blob && blob.size <= MAX_ENVIO) return new File([blob], 'print.jpg', { type: 'image/jpeg' });
  }
  throw new Error('Não foi possível reduzir o print. Recorta a imagem e tenta de novo.');
}
