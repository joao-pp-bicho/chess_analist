// Cookie de sessão assinado e comparações em tempo constante.
// Só usa Web Crypto, para correr tanto na edge (Deno) como nas functions (Node).

export const NOME_COOKIE = '__Host-sessao';
export const DURACAO_SEG = 30 * 24 * 60 * 60;

const codificar = new TextEncoder();

async function hmac(chave: Uint8Array<ArrayBuffer>, mensagem: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', chave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, codificar.encode(mensagem)));
}

/**
 * Compara dois textos sem revelar pelo tempo onde diferem, nem o comprimento:
 * compara os HMAC de ambos com uma chave aleatória.
 */
export async function iguais(a: string, b: string): Promise<boolean> {
  const chave = crypto.getRandomValues(new Uint8Array(32));
  const [x, y] = await Promise.all([hmac(chave, a), hmac(chave, b)]);
  let diferenca = 0;
  for (let i = 0; i < x.length; i++) diferenca |= x[i]! ^ y[i]!;
  return diferenca === 0;
}

/** Assinatura HMAC-SHA256 em hexadecimal. */
export async function assinar(segredo: string, mensagem: string): Promise<string> {
  const bytes = await hmac(codificar.encode(segredo), mensagem);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function criarCookie(segredo: string, agora = Date.now()): Promise<string> {
  const expira = Math.floor(agora / 1000) + DURACAO_SEG;
  const valor = `${expira}.${await assinar(segredo, `sessao:${expira}`)}`;
  return `${NOME_COOKIE}=${valor}; Path=/; Max-Age=${DURACAO_SEG}; HttpOnly; Secure; SameSite=Strict`;
}

export async function sessaoValida(
  cabecalhoCookie: string | null,
  segredo: string | undefined,
  agora = Date.now(),
): Promise<boolean> {
  if (!segredo || !cabecalhoCookie) return false;
  const valor = cabecalhoCookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${NOME_COOKIE}=`))
    ?.slice(NOME_COOKIE.length + 1);
  const partes = /^(\d{10})\.([0-9a-f]{64})$/.exec(valor ?? '');
  if (!partes) return false;
  const [, expira, assinatura] = partes as unknown as [string, string, string];
  if (!(await iguais(assinatura, await assinar(segredo, `sessao:${expira}`)))) return false;
  return Number(expira) * 1000 > agora;
}
