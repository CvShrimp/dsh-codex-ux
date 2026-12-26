import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  test: {
    include: ['tests/**/*.spec.{ts,tsx}'],
    server: {
      deps: {
        // Let Vite process the published primitive library's CSS modules in tests.
        inline: ['@deepseek-ai/dsh-client-ui-primitives'],
      },
    },
  },
})
