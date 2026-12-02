import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node'
  },
  preview: {
    host: '127.0.0.1',
    allowedHosts: ['.trycloudflare.com']
  }
});
