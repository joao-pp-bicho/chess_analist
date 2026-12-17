// Página de login devolvida pela edge function. Não depende de nenhum ficheiro do site.

const ESTILO = `
:root{color-scheme:light dark;--fundo:#eef1f4;--folha:#fff;--tinta:#17202b;--suave:#566373;--linha:#ccd4dd;--acento:#22527f;--sobre:#fff;--erro:#b3282d}
@media(prefers-color-scheme:dark){:root{--fundo:#11161c;--folha:#1a2129;--tinta:#e8edf2;--suave:#9aa7b5;--linha:#35404c;--acento:#8db9e2;--sobre:#0f1a26;--erro:#ff9a94}}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px 16px;background:var(--fundo);color:var(--tinta);font:17px/1.5 system-ui,sans-serif}
main{width:100%;max-width:360px;background:var(--folha);border-radius:14px;padding:28px 24px}
h1{margin:0 0 4px;font-size:1.5rem;letter-spacing:-.01em}
p{margin:0 0 20px;color:var(--suave)}
label{display:block;font-weight:600;margin-bottom:6px}
input{width:100%;padding:11px 12px;font:inherit;color:inherit;background:transparent;border:1px solid var(--linha);border-radius:8px}
button{width:100%;margin-top:14px;padding:12px;font:inherit;font-weight:650;color:var(--sobre);background:var(--acento);border:0;border-radius:8px;cursor:pointer}
:focus-visible{outline:3px solid var(--acento);outline-offset:2px}
.aviso{color:var(--erro);margin:14px 0 0}
`;

function responder(corpo: string, estado: number, nonce: string, extra: HeadersInit = {}): Response {
  const cabecalhos = new Headers(extra);
  cabecalhos.set('content-type', 'text/html; charset=utf-8');
  cabecalhos.set('cache-control', 'no-store');
  cabecalhos.set('x-content-type-options', 'nosniff');
  cabecalhos.set('referrer-policy', 'same-origin');
  cabecalhos.set('x-robots-tag', 'noindex');
  cabecalhos.set(
    'content-security-policy',
    `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  );
  return new Response(corpo, { status: estado, headers: cabecalhos });
}

export function paginaDeLogin(estado: number, aviso = '', extra: HeadersInit = {}): Response {
  const nonce = crypto.randomUUID();
  return responder(
    `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Entrar · Lance a lance</title><style nonce="${nonce}">${ESTILO}</style></head><body><main>
<h1>Lance a lance</h1><p>As tuas partidas, revistas com calma.</p>
<form method="post" action="/entrar"><label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<button>Entrar</button>${aviso ? `<p class="aviso" role="alert">${aviso}</p>` : ''}</form></main>
<script nonce="${nonce}">document.forms[0].action='/entrar'+location.hash</script></body></html>`,
    estado,
    nonce,
    extra,
  );
}

/**
 * Com SameSite=Strict, o browser não envia o cookie quando se chega por uma ligação de
 * outro site. Esta página repete o pedido a partir do próprio site, já com o cookie.
 */
export function paginaDeRepeticao(): Response {
  const nonce = crypto.randomUUID();
  return responder(
    `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><title>Lance a lance</title></head><body>
<script nonce="${nonce}">location.replace(location.href.split('#')[0]+(location.search?'&':'?')+'r=1'+location.hash)</script></body></html>`,
    200,
    nonce,
  );
}
