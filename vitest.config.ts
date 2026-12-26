import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// DSH Client packages ship registration bundles in lib/client.js. In Node tests
// resolve the browser entry to the published TypeScript source instead, as the
// DSH monorepo does for its own client component specs.
const primitivesClient = fileURLToPath(new URL(
  './node_modules/@deepseek-ai/dsh-client-ui-primitives/src/client/index.ts',
  import.meta.url,
))

export default defineConfig({
  resolve: {
    alias: {
      '@deepseek-ai/dsh-client-ui-primitives/client': primitivesClient,
      '@deepseek-ai/dsh-client-ui-primitives': primitivesClient,
    },
    dedupe: ['react', 'react-dom'],
  },
  test: {
    include: ['tests/**/*.spec.{ts,tsx}'],
  },
})
