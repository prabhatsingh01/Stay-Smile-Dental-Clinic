import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:5000',
      '/uploads': 'http://localhost:5000',
    },
  },
  build: {
    // No manual chunks: forcing recharts into its own chunk made the public site preload it (464 kB).
    // Automatic splitting keeps the charts inside the lazily loaded dashboard.
    target: 'es2022',
    cssCodeSplit: true,
  },
});
