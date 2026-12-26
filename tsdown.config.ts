import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { transform } from 'lightningcss'
import { defineConfig, type TsdownPlugin } from 'tsdown'

// Must equal the npm package name: the client module table addresses rows by it.
const PLUGIN_ID = 'dsh-codex-ux'
const CSS_PREFIX = '\0dsh-codex-ux-css:'
const CSS_SUFFIX = '.mjs'
const STYLE_MODULE = 'src/client/CodexView.module.css'
const STYLE_MODULE_PATH = resolve(STYLE_MODULE)

interface CompiledStyleModule {
  readonly css: string
  readonly classMap: Readonly<Record<string, string>>
}

/**
 * Compile a CSS Module to hashed local names plus the stylesheet text that the
 * DSH Client renderer installs from registration metadata.
 */
function compileStyleModule(fileId: string): CompiledStyleModule {
  const source = readFileSync(fileId)
  const { code, exports: cssExports } = transform({
    filename: fileId,
    code: source,
    cssModules: { pattern: '[hash]_[local]' },
    minify: true,
  })
  const classMap: Record<string, string> = {}
  for (const [local, value] of Object.entries(cssExports ?? {}).sort(([left], [right]) => (
    left < right ? -1 : left > right ? 1 : 0
  ))) {
    classMap[local] = value.name
  }
  return { css: code.toString(), classMap }
}

/** Client registration metadata read by the renderer; it installs CSS before the factory runs. */
function stylesheetMeta(): string {
  const { css } = compileStyleModule(STYLE_MODULE_PATH)
  return `meta: () => ({ stylesheets: { ${JSON.stringify(STYLE_MODULE)}: { text: () => ${JSON.stringify(css)} } } })`
}

/** Leave CSS Modules out of tsdown's own pipeline and return only their hashed class maps. */
const cssModulesPlugin: TsdownPlugin = {
  name: 'dsh-codex-ux-css-modules',
  resolveId(source, importer) {
    if (!source.endsWith('.module.css') || source.startsWith('\0')) return null
    const absolute = importer === undefined
      ? source
      : resolve(dirname(importer.replace(/\0.*$/u, '')), source)
    return `${CSS_PREFIX}${absolute.replaceAll('\\', '/')}${CSS_SUFFIX}`
  },
  load(id) {
    if (!id.startsWith(CSS_PREFIX)) return null
    const fileId = id.slice(CSS_PREFIX.length, -CSS_SUFFIX.length)
    this.addWatchFile(fileId)
    const { classMap } = compileStyleModule(fileId)
    return { code: `export default ${JSON.stringify(classMap)};`, moduleSideEffects: 'no-treeshake' }
  },
}

export default defineConfig([
  {
    name: PLUGIN_ID,
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: true,
    clean: true,
  },
  {
    name: `${PLUGIN_ID}/client`,
    entry: { client: 'src/client/index.ts' },
    outDir: 'lib',
    format: ['cjs'],
    platform: 'browser',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
    sourcemap: false,
    deps: {
      // Host-provided module-table rows: resolved through the injected require.
      // Everything else (including the small workspace-path helper) is inlined.
      neverBundle: [
        'react',
        'react/jsx-runtime',
        '@deepseek-ai/dsh-client-ui-primitives/client',
      ],
    },
    plugins: [cssModulesPlugin],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PLUGIN_ID)}, factory: (require) => {`,
      footer: () => `return module.exports; }, ${stylesheetMeta()} });`,
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
])
