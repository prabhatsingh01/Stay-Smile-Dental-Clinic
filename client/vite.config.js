import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Local API address for the dev proxy (override with VITE_API_PROXY to point at another local server).
const api = process.env.VITE_API_PROXY || "http://localhost:5000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': api,
      '/uploads': api,
    },
  },
  build: {
    // No manual chunks: forcing recharts into its own chunk made the public site preload it (464 kB).
    // Automatic splitting keeps the charts inside the lazily loaded dashboard.
    target: 'es2022',
    cssCodeSplit: true,
  },
});
