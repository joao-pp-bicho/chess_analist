import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Os SVG do tabuleiro são carregados por endereço, não podem ir embutidos no código.
    assetsInlineLimit: 0,
  },
  server: { port: 5173, strictPort: true },
});
