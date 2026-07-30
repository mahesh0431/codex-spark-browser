import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createCodexLivePlugin } from './server/codexLiveAppServer';

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      watch: {
        ignored: ['**/.codex-live-browser-home/**'],
      },
    },
    plugins: [react(), createCodexLivePlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
