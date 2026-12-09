import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5181 },
  // main.ts awaits WebGPU init at top level; every WebGPU browser supports esnext.
  build: {
    target: 'esnext',
    // The app, plus a docs page at /docs/.
    rollupOptions: { input: { main: 'index.html', docs: 'docs/index.html' } },
  },
});
