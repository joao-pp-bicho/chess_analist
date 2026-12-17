// O cm-chessboard não traz tipos; aqui fica só o que o site usa.

declare module 'cm-chessboard/src/Chessboard.js' {
  export const COLOR: { white: 'w'; black: 'b' };
  export const BORDER_TYPE: { none: 'none'; thin: 'thin'; frame: 'frame' };
  export class Chessboard {
    constructor(contexto: HTMLElement, props: Record<string, unknown>);
    setPosition(fen: string, animado?: boolean): Promise<void>;
    addArrow(tipo: { class: string }, de: string, para: string): void;
    removeArrows(): void;
    addMarker(tipo: { class: string; slice: string }, casa: string): void;
    removeMarkers(): void;
    destroy(): void;
  }
}
declare module 'cm-chessboard/src/extensions/arrows/Arrows.js' {
  export const Arrows: unknown;
}
declare module 'cm-chessboard/src/extensions/markers/Markers.js' {
  export const Markers: unknown;
}
