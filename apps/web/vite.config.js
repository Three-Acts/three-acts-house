import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss()],
  build: {
    rolldownOptions: {
      onLog(level, log, defaultHandler) {
        // The Vite/Electron renderers are client-only. Base UI's React
        // Server Components marker has no effect here; keep all other logs.
        if (level === 'warn' && log.code === 'MODULE_LEVEL_DIRECTIVE' &&
            log.message.includes('"use client"') &&
            [log.id, log.message].some(value => /node_modules[\\/]@base-ui[\\/]/.test(value ?? ''))) return;
        defaultHandler(level, log);
      },
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
});
