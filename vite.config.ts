import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createCodexSparkPlugin } from './server/codexSparkAppServer';

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      watch: {
        ignored: ['**/.codex-spark-home/**'],
      },
    },
    plugins: [react(), createCodexSparkPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
