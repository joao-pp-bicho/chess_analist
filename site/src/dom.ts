// Criação de elementos. O texto entra sempre como texto, nunca como HTML.

type Filho = Node | string | null | undefined | false;
type Atributos = Record<string, string | number | boolean | null | undefined | ((evento: any) => void)>;

const SVG = 'http://www.w3.org/2000/svg';

function aplicar(el: Element, atributos: Atributos, filhos: Filho[]) {
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (typeof valor === 'function') el.addEventListener(nome.replace(/^on/, ''), valor);
    else el.setAttribute(nome, valor === true ? '' : String(valor));
  }
  el.append(...filhos.filter((f): f is Node | string => f !== null && f !== undefined && f !== false));
}

export function h<T extends keyof HTMLElementTagNameMap>(tag: T, atributos: Atributos = {}, ...filhos: Filho[]): HTMLElementTagNameMap[T] {
  const el = document.createElement(tag);
  aplicar(el, atributos, filhos);
  return el;
}

export function s<T extends keyof SVGElementTagNameMap>(tag: T, atributos: Atributos = {}, ...filhos: Filho[]): SVGElementTagNameMap[T] {
  const el = document.createElementNS(SVG, tag);
  aplicar(el, atributos, filhos);
  return el;
}

const ICONES = {
  inicio: 'M6 5v14M19 5l-9 7 9 7z',
  anterior: 'M15 5l-8 7 8 7',
  seguinte: 'M9 5l8 7-8 7',
  tocar: 'M8 5l11 7-11 7z',
  pausa: 'M8 5v14M16 5v14',
  erro: 'M5 5l6 7-6 7M12 5l6 7-6 7M21 5v14',
  tema: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 5a7 7 0 0 1 0 14z',
  voltar: 'M19 12H5M11 6l-6 6 6 6',
} as const;

export function icone(nome: keyof typeof ICONES): SVGSVGElement {
  const cheio = nome === 'tocar' || nome === 'tema' ? ' cheio' : '';
  return s('svg', { viewBox: '0 0 24 24', class: `icone${cheio}`, 'aria-hidden': 'true' }, s('path', { d: ICONES[nome] }));
}
