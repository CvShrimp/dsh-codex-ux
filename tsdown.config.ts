import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { transform } from 'lightningcss'
import { defineConfig, type TsdownPlugin } from 'tsdown'

// Must equal the npm package name: the client module table addresses rows by it.
const PLUGIN_ID = 'dsh-codex-ux'
const CSS_PREFIX = '\0dsh-codex-ux-css:'
const CSS_SUFFIX = '.mjs'

function styleModule(fileId: string, css: string, classMap: Readonly<Record<string, string>>): string {
  const lines = [
    `const css = ${JSON.stringify(css)};`,
    `const tagId = ${JSON.stringify(`${PLUGIN_ID}/${fileId.split(/[\\/]/u).at(-1) ?? 'style.css'}`)};`,
    'if (typeof document !== \'undefined\' && document.querySelector(\'style[data-plugin-css=\' + JSON.stringify(tagId) + \']\') === null) {',
    '  const tag = document.createElement(\'style\');',
    `  tag.dataset.plugin = ${JSON.stringify(PLUGIN_ID)};`,
    '  tag.dataset.pluginCss = tagId;',
    '  tag.textContent = css;',
    '  document.head.appendChild(tag);',
    '}',
    `export default ${JSON.stringify(classMap)};`,
  ]
  return lines.join('\n')
}

/** Compile `.module.css` to hashed class names and inject one style tag at module evaluation. */
const cssModulesPlugin: TsdownPlugin = {
  name: 'dsh-codex-ux-css-modules',
  resolveId(source, importer) {
    if (!source.endsWith('.module.css') || source.startsWith('\0')) return null
    const absolute = importer === undefined
      ? source
      : resolve(dirname(importer.replace(/\0.*$/u, '')), source)
    return `${CSS_PREFIX}${absolute.replaceAll('\\', '/')}${CSS_SUFFIX}`
  },
  async load(id) {
    if (!id.startsWith(CSS_PREFIX)) return null
    const fileId = id.slice(CSS_PREFIX.length, -CSS_SUFFIX.length)
    this.addWatchFile(fileId)
    const source = await readFile(fileId)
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
    return styleModule(fileId, code.toString(), classMap)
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
        '@deepseek-ai/dsh-client-ui-primitives',
      ],
    },
    plugins: [cssModulesPlugin],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PLUGIN_ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
      intro: 'var module = { exports: {} }; var exports = module.exports;',
    },
  },
])
