import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // Load env variables based on mode (development, production)
  const env = loadEnv(mode, process.cwd(), '');
  
  return {
    plugins: [react()],
    define: {
      'process.env': env, // Expose VITE_ variables to client
    },
    build: {
      outDir: 'dist',
    },
    server: {
      port: 3000,
    },
  };
});