# Codex Workbench Phase A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the `dsh-codex-ux` conversation view quiet after a turn finishes, reveal process on demand, show a truthful work receipt for edited files, and keep every string in complete Chinese and English dictionaries that follow DSH's locale setting.

**Architecture:** Keep the existing read-only projection over `ChatSnapshot` in `src/client/model.ts`. Add turn-level edited-file facts there from the `deliverables` value published on `TurnLocation.data`, then let `CodexView.tsx` derive collapse state per turn and render a small receipt from those facts. All product copy comes from the existing `codex` locale namespace through `t`; there is no new data source, service, Host event, shared-slot replacement, or runtime dependency.

**Tech Stack:** TypeScript 6.0.3, React 18.3.1, tsdown 0.22.14, lightningcss, Vitest 4.1.12, Testing Library React 16.3.3, jsdom 29.1.1, pnpm 11.7.0, Node 22.19.0, DSH `0.1.6-alpha.2`.

**Spec:** [docs/superpowers/specs/2026-12-25-codex-workbench-design.md](../specs/2026-12-25-codex-workbench-design.md)

## Global Constraints

- Work only in `D:\Code\gitProjects\dsh-codex-ux` on branch `main`; do not edit `D:\Code\gitProjects\deepseek-harness`. Keep the view id `codex` and the existing `dsh.conversation.<sessionId>` preference storage unchanged.
- Baseline is DSH `0.1.6-alpha.2`. A adds no npm dependencies and no runtime imports from `ui-deliverables`; `deliverables` is read only through the already materialized `TurnLocation.data` store using a local structural type.
- The only receipt data is `TurnLocation.data.get('deliverables')?.produced`. Never parse edit-tool arguments for the receipt, never count failed/read-only calls, never show `+/−` line counts or Undo, and never render an anonymous edited-file count.
- Every product-visible string, including `aria-label`, `title`, empty/error states, and plural forms, lives in both `zh` and `en` in `src/client/locales.ts`; components take copy only through `t`. No plugin language switch, locale state, or language localStorage. DSH's locale setting is the source of truth and must update the mounted view without a reload.
- Do not replace shared single seats (`conversation.session.header`, `conversation.composer.bar`, `sidebar`), add Host/session events, or change DSH's permissions/composer/model behavior. A is confined to the Codex view's own rendering and injected callbacks.
- Colors come only from `--dsw-*` semantic tokens or local variables derived from them; no literal colors. Keep `prefers-reduced-motion` handling.
- Run commands from the repository root. Use `corepack pnpm exec vitest run <file>` for a focused test, then `corepack pnpm typecheck`. Commit after each task with only that task's files staged. The final gate is `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm build`, `corepack pnpm pack`, plus the real DSH smoke in Task 4.

## Review Focus

1. If an older turn is prepended to the snapshot while a later turn is expanded or collapsed, the same later turn keeps its state and no other turn changes.
2. When a running turn settles, a manual expand/collapse override made while it was live is reset and the finished turn is collapsed; clicking `Worked for …` expands it again.
3. A turn with `index === null` (session-level output) never collapses, never gets a dead toggle, and all of its content stays visible.
4. Missing `deliverables`, an empty `produced` list, failed/read-only tools, and `str_replace_editor view` never produce a receipt or an edit count; duplicate `produced` paths never produce duplicate files.
5. Switching the DSH translator between English and Chinese while a turn is expanded changes its copy and accessible names immediately and leaves its open state, content, and scroll position intact.

---

### Task 1: Project edited files from deliverables and correct the edit classification

**Files:**
- Modify: `src/client/model.ts`
- Modify: `tests/fixtures.ts`
- Test: `tests/transcript.client.spec.ts`

**Interfaces:**
- Consumes: `TurnLocation.data.get('deliverables')` published at runtime by `ui-deliverables`.
- Produces: `CodexTurn.editedFiles: readonly string[]` — deduplicated `produced` paths in first-seen order for that turn; `[]` for turns without turn data, without `deliverables`, or with an empty/missing `produced`.
- Produces: `classifyTool(name: string, raw: string, images: readonly ImageAttachmentRef[]): ActivityCategory` treats `str_replace_editor` as `edits` only when the parsed `command` is `create`, `str_replace`, or `insert`; `view` and unknown commands become `tools`.
- Produces: fixture signature `turnLocation(turn: number, status: 'open' | 'closed' | 'unknown', start?: number, end?: number, produced?: readonly string[]): unknown`, whose returned location always has a minimal `data` store.

- [ ] **Step 1: Add failing transcript tests.** In `tests/transcript.client.spec.ts` add:

```ts
it('reads edited files from turn deliverables, deduped and missing-safe', () => {
  const nodes: ChatConversationViewNode[] = [
    userNode('edit files', { turn: 1 }),
    assistantNode([{ kind: 'text', text: 'done' }], { turn: 1 }),
  ]
  const withFiles = buildCodexTranscript(snapshot(nodes, {
    1: turnLocation(1, 'closed', 0, 1000, ['src/a.ts', 'src/a.ts', 'src/b.ts']),
  }))
  expect(withFiles[0]?.editedFiles).toEqual(['src/a.ts', 'src/b.ts'])
  const noDeliverables = buildCodexTranscript(snapshot(nodes, {
    1: turnLocation(1, 'closed', 0, 1000),
  }))
  expect(noDeliverables[0]?.editedFiles).toEqual([])
})

it('classifies str_replace_editor view as tools and mutation commands as edits', () => {
  const view = buildCodexTranscript(snapshot([
    toolNode('str_replace_editor', { args: { command: 'view', path: 'src/a.ts' } }),
  ], { 1: turnLocation(1, 'closed', 0, 100) }))
  expect(view[0]?.items[0]).toMatchObject({ type: 'group', category: 'tools' })
  const edit = buildCodexTranscript(snapshot([
    toolNode('str_replace_editor', { args: { command: 'str_replace', path: 'src/a.ts' } }),
  ], { 1: turnLocation(1, 'closed', 0, 100) }))
  expect(edit[0]?.items[0]).toMatchObject({ type: 'group', category: 'edits' })
})
```

- [ ] **Step 2: Run the focused test and observe the failures.**

Run: `corepack pnpm exec vitest run tests/transcript.client.spec.ts`
Expected: FAIL — `editedFiles` is `undefined` in both assertions, and `str_replace_editor` with `command: 'view'` is currently grouped as `edits` instead of `tools`.

- [ ] **Step 3: Implement the model and fixture changes.**

In `src/client/model.ts`:
- Add `readonly editedFiles: readonly string[]` to `CodexTurn` with a doc comment saying these are settled first-party mutation paths recorded by `ui-deliverables`.
- Add a local, non-exported structural type:

```ts
interface TurnDeliverables {
  readonly produced?: readonly { readonly seq: number; readonly path: string }[]
}
```

- In `buildCodexTranscript`, for each turn with a numeric number, read the data store structurally and collect deduped paths:

```ts
const location = turn.number === null ? undefined : snapshot.timeline.turns.get(turn.number)
const data = location?.data as unknown as { get(key: string): unknown } | undefined
const produced = (data?.get('deliverables') as TurnDeliverables | undefined)?.produced ?? []
const editedFiles: string[] = []
const seenPaths = new Set<string>()
for (const entry of produced) {
  if (seenPaths.has(entry.path)) continue
  seenPaths.add(entry.path)
  editedFiles.push(entry.path)
}
```

- Add `editedFiles` to the pushed turn object. Document on the field that `ui-deliverables`' published facts are the only source and that absent data yields `[]`.
- Change the `classifyTool` signature to accept `raw: string` and update its call to `classifyTool(name, raw, images)`. Inside the `EDIT_TOOLS` branch return `edits` for every name except `str_replace_editor`; for `str_replace_editor`, parse `argsRaw` with the existing `parseArgs` helper and return `edits` only for `create` / `str_replace` / `insert`, otherwise `tools`.

In `tests/fixtures.ts`, extend `turnLocation` with the fifth `produced` parameter and attach a data store to the returned object:

```ts
export function turnLocation(
  turn: number,
  status: 'open' | 'closed' | 'unknown',
  start?: number,
  end?: number,
  produced?: readonly string[],
): unknown {
  const deliverables = produced === undefined
    ? undefined
    : { produced: produced.map((path, seq) => ({ seq, path })) }
  const values: Record<string, unknown> = deliverables === undefined ? {} : { deliverables }
  return {
    turn,
    status,
    ...start === undefined ? {} : { start: { time: start } },
    ...end === undefined ? {} : { end: { time: end } },
    steps: [],
    data: {
      get: (key: string) => values[key],
      source: (key: string) => {
        const value = values[key]
        return { getSnapshot: () => value, subscribe: () => () => {} }
      },
    },
  }
}
```

- [ ] **Step 4: Verify the task.**

Run: `corepack pnpm exec vitest run tests/transcript.client.spec.ts`
Expected: PASS (all transcript tests, including the two new ones).

Run: `corepack pnpm typecheck`
Expected: exit 0.

- [ ] **Step 5: Commit.**

```powershell
git add -- src/client/model.ts tests/fixtures.ts tests/transcript.client.spec.ts
git commit -m "feat: derive edited files from turn deliverables"
```

---

### Task 2: Collapse finished numbered turns by default and keep session-level output open

**Files:**
- Modify: `src/client/CodexView.tsx`
- Modify: `src/client/CodexView.module.css`
- Test: `tests/codex-view.client.spec.tsx`

**Interfaces:**
- Consumes: `turn.index`, `turn.running`, `turn.editedFiles` (from Task 1), `live: boolean`, existing `collapseTurnItems` and `WorkedHeader`.
- Produces: every `TurnSection` with `turn.index !== null` is collapsed when `live === false` and expanded when `live === true` unless overridden by a click; the override resets whenever `live` changes; `WorkedHeader` renders `aria-expanded` from the effective open state; turns with `turn.index === null` render all items and no `WorkedHeader`.

- [ ] **Step 1: Update the existing first component test for the new default, then add failing behavior tests.**

In `tests/codex-view.client.spec.tsx`:
- Add `within` to the `@testing-library/react` import.
- In the first test (`renders Codex-style turns, groups, images, and disclosure interactions`), after `setup({ snapshot: runs })` assert the completed turn is collapsed (`workedButton().getAttribute('aria-expanded') === 'false'`, intermediate text and activity group buttons are absent, final text is present); call `fireEvent.click(workedButton())` once to expand before the existing detailed assertions about commands, images, and thoughts. Replace the old first click that used to collapse with the second click at the end and assert the collapsed state again.
- Add these two tests:

```ts
it('collapses a running turn when it settles and resets a manual toggle', () => {
  const live = snapshot([
    userNode('继续', { turn: 2, time: 5000 }),
    assistantNode([{ kind: 'text', text: '正在做的步骤' }], {
      turn: 2, status: 'running', time: 6000,
    }),
    assistantNode([{ kind: 'text', text: '最终回答' }], { turn: 2, time: 7000 }),
  ], { 2: turnLocation(2, 'open', 5000) })
  const settled = snapshot([
    userNode('继续', { turn: 2, time: 5000 }),
    assistantNode([{ kind: 'text', text: '正在做的步骤' }], { turn: 2, time: 6000 }),
    assistantNode([{ kind: 'text', text: '最终回答' }], { turn: 2, time: 7000 }),
  ], { 2: turnLocation(2, 'closed', 5000, 7000) })
  const { update } = setup({ snapshot: live, session: { running: true } })

  expect(workedButton().getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('正在做的步骤')).toBeTruthy()
  fireEvent.click(workedButton())
  expect(workedButton().getAttribute('aria-expanded')).toBe('false')

  update(settled)
  expect(workedButton().getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByText('正在做的步骤')).toBeNull()
  expect(screen.getByText('最终回答')).toBeTruthy()

  fireEvent.click(workedButton())
  expect(workedButton().getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('正在做的步骤')).toBeTruthy()
  cleanup()

  setup({ snapshot: snapshot([
    node('turn-error', { message: 'session-level failure' }, { turn: null }),
  ]) })
  expect(screen.getByText('session-level failure')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Worked|Working/u })).toBeNull()
})

it('keeps an expanded turn open when older turns are prepended', () => {
  const make = (older: boolean) => snapshot([
    ...older ? [
      userNode('older task', { turn: 1, time: 1 }),
      assistantNode([{ kind: 'text', text: 'older answer' }], { turn: 1, time: 2 }),
    ] : [],
    userNode('later task', { turn: 2, time: 10 }),
    assistantNode([{ kind: 'text', text: 'later process' }], { turn: 2, time: 11 }),
    assistantNode([{ kind: 'text', text: 'later answer' }], { turn: 2, time: 12 }),
  ], {
    ...older ? { 1: turnLocation(1, 'closed', 1, 2) } : {},
    2: turnLocation(2, 'closed', 10, 12),
  })
  const { container, update } = setup({ snapshot: make(false) })
  const later = (): HTMLElement => container.querySelector('[data-codex-turn="2"]') as HTMLElement

  fireEvent.click(within(later()).getByRole('button', { name: /Worked for/u }))
  expect(within(later()).getByText('later process')).toBeTruthy()

  update(make(true))
  expect(within(later()).getByRole('button', { name: /Worked for/u }).getAttribute('aria-expanded')).toBe('true')
  expect(within(later()).getByText('later process')).toBeTruthy()
  cleanup()
})
```

- [ ] **Step 2: Run the component tests and observe the failures.**

Run: `corepack pnpm exec vitest run tests/codex-view.client.spec.tsx`
Expected: FAIL — completed turns currently render expanded, so intermediate prose/group buttons are visible before the first `Worked` click; the settled live turn does not collapse.

- [ ] **Step 3: Implement the turn disclosure state in `TurnSection`.**

Replace `const [collapsed, setCollapsed] = useState(false)` with this state model (keep the existing rendering of leading user rows and the existing `WorkedHeader` props):

```tsx
const collapsible = turn.index !== null
const [override, setOverride] = useState<boolean | undefined>(undefined)
const liveRef = useRef(live)
useEffect(() => {
  if (liveRef.current === live) return
  liveRef.current = live
  setOverride(undefined)
}, [live])
const open = !collapsible || (override ?? live)
const items = collapsible && !open ? collapseTurnItems(turn.items) : turn.items
```

- Keep `turn.index === null` fully visible: when `collapsible` is false, `open` is true, all items render, and `WorkedHeader` is not rendered. The `onToggle` callback for a collapsible turn becomes `setOverride(!open)`, and `WorkedHeader` receives `collapsed={!open}`.
- Do not reset the override on every snapshot; only a `live` transition resets it. Do not add a store, localStorage, or parent-level map for A.

- [ ] **Step 4: Apply the A4 transcript typography and spacing changes in `CodexView.module.css`.**

Use existing tokens only:

- `.column`: raise the gap from `26px` to `30px`.
- `.turn > .userRow:first-child`: reduce the bottom margin from `8px` to `4px`.
- `.bubble`: use an `18px` radius and `8px 15px` padding.
- `.prose`: use `font-size: calc(var(--dsh-content-font-size, 14px) + 1px)` and `line-height: 1.78`.
- `.worked`: keep it inline-start; use `margin-top: 2px` so the disclosure has a little air above it without competing with prose.
- Do not add date separators; do not change header/composer/sidebar styles; do not add literal colors.

- [ ] **Step 5: Verify the task.**

Run: `corepack pnpm exec vitest run tests/codex-view.client.spec.tsx`
Expected: PASS.

Run: `corepack pnpm typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit.**

```powershell
git add -- src/client/CodexView.tsx src/client/CodexView.module.css tests/codex-view.client.spec.tsx
git commit -m "feat: collapse finished turns and remember live expansion"
```

---

### Task 3: Show a truthful work receipt and prove both languages live-switch

**Files:**
- Modify: `src/client/CodexView.tsx`
- Modify: `src/client/CodexView.module.css`
- Modify: `src/client/locales.ts`
- Modify: `tests/codex-view.client.spec.tsx`
- Create: `tests/locales.client.spec.ts`

**Interfaces:**
- Consumes: `turn.editedFiles` from Task 1, `openFile` from `CodexViewInjected`, `t` from `PropsLocale<'codex'>`.
- Produces: internal `EditedFilesCard({ files, openFile, t })`, rendered as the first child of a turn section before its leading user items and before `WorkedHeader`; root element has `role="group"` and localized `aria-label`. Each file is a `<button>` with visible path text and `aria-label` from `receipt.openFileNamed`. It renders nothing when `files.length === 0`.
- Produces: locale keys in both dictionaries: `receipt.label`, `receipt.editedFiles.one`, `receipt.editedFiles.other`, `receipt.openFileNamed`.
- Produces: test harness options `language?: 'en' | 'zh'` and `openFile?: CodexViewProps['openFile']`, returning `openFile` and `setLanguage(language)` from `setup`.

- [ ] **Step 1: Add the new dictionary entries in both languages.**

Add these keys to `zh`:

```ts
'receipt.label': '本轮变更',
'receipt.editedFiles.one': '已编辑 {count} 个文件',
'receipt.editedFiles.other': '已编辑 {count} 个文件',
'receipt.openFileNamed': '打开 {name}',
```

Add the matching keys to `en`:

```ts
'receipt.label': 'Turn changes',
'receipt.editedFiles.one': 'Edited {count} file',
'receipt.editedFiles.other': 'Edited {count} files',
'receipt.openFileNamed': 'Open {name}',
```

`CodexKey` is derived from `zh`, and `en` uses `satisfies Record<CodexKey, string>`, so both objects must stay complete.

- [ ] **Step 2: Extend the component test harness and add failing receipt and language-switch tests.**

In `tests/codex-view.client.spec.tsx`:

- Add `openFile?: CodexViewProps['openFile']` and `language?: 'en' | 'zh'` to `SetupOptions`. Default `openFile` to `vi.fn()` and pass it to the component (replace the current hard-coded async no-op). Return it from `setup`.
- Build props through a `makeProps(language: 'en' | 'zh')` helper that captures the current `currentSnapshot` and `sessionState`, uses `translator(language)`, and can be re-invoked by `setLanguage(language)`. `setLanguage` must call `rendered.rerender(<CodexView {...makeProps(language)} />)`; keep the same snapshot and session so open state must survive.
- Add:

```ts
it('shows a turn work receipt in the collapsed state and opens files', () => {
  const openFile = vi.fn()
  setup({
    snapshot: snapshot([
      userNode('edit files', { turn: 1 }),
      assistantNode([{ kind: 'text', text: 'done' }], { turn: 1 }),
    ], {
      1: turnLocation(1, 'closed', 0, 1000, ['src/a.ts', 'src/a.ts', 'src/b.ts']),
    }),
    openFile,
  })
  expect(workedButton().getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByRole('group', { name: 'Turn changes' })).toBeTruthy()
  expect(screen.getByText('Edited 2 files')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Open src/a.ts' }))
  expect(openFile).toHaveBeenCalledWith('src/a.ts')
  fireEvent.click(workedButton())
  expect(screen.getByRole('group', { name: 'Turn changes' })).toBeTruthy()
})

it('omits the work receipt when no deliverables were produced', () => {
  setup({
    snapshot: snapshot([
      userNode('no files', { turn: 1 }),
      assistantNode([{ kind: 'text', text: 'done' }], { turn: 1 }),
      toolNode('str_replace_editor', { args: { command: 'view', path: 'src/a.ts' }, turn: 1 }),
    ], { 1: turnLocation(1, 'closed', 0, 1000) }),
  })
  expect(screen.queryByRole('group', { name: 'Turn changes' })).toBeNull()
})

it('switches languages live without losing disclosure state', () => {
  const { setLanguage } = setup({
    snapshot: snapshot([
      userNode('edit files', { turn: 1 }),
      assistantNode([{ kind: 'text', text: 'intermediate note' }], { turn: 1 }),
      assistantNode([{ kind: 'text', text: 'final answer' }], { turn: 1 }),
    ], {
      1: turnLocation(1, 'closed', 0, 1000, ['src/a.ts']),
    }),
    language: 'en',
  })
  fireEvent.click(workedButton())
  expect(screen.getByText('intermediate note')).toBeTruthy()
  expect(screen.getByText('Edited 1 file')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Open src/a.ts' })).toBeTruthy()

  setLanguage('zh')
  const worked = screen.getByRole('button', { name: /工作了/u })
  expect(worked.getAttribute('aria-expanded')).toBe('true')
  expect(worked.textContent).toContain('工作了')
  expect(screen.getByText('intermediate note')).toBeTruthy()
  expect(screen.getByText('已编辑 1 个文件')).toBeTruthy()
  expect(screen.getByRole('group', { name: '本轮变更' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '打开 src/a.ts' })).toBeTruthy()
})
```

- The `workedButton()` helper matches English copy (`Worked for|Working for|Worked$|Working$`). Use it only before switching; after switching, query the Chinese button by name `/工作了/u` as shown above, so the assertion does not depend on English copy.
- Create `tests/locales.client.spec.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { en, zh, type CodexKey } from '../src/client/locales.ts'

function placeholders(value: string): readonly string[] {
  return [...value.matchAll(/\{(\w+)\}/gu)].map(match => match[1] as string).sort()
}

describe('codex dictionaries', () => {
  it('has the same non-empty keys and placeholder sets in both languages', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    for (const key of Object.keys(zh) as CodexKey[]) {
      expect(zh[key].trim()).not.toBe('')
      expect(en[key].trim()).not.toBe('')
      expect(placeholders(en[key])).toEqual(placeholders(zh[key]))
    }
  })
})
```

- [ ] **Step 3: Run the focused tests and observe failures.**

Run: `corepack pnpm exec vitest run tests/codex-view.client.spec.tsx tests/locales.client.spec.ts`
Expected: FAIL before the card exists — the `Turn changes` group and edited-file texts are missing; after adding the keys the dictionary test should pass, while the receipt and Chinese text assertions fail until the UI is implemented.

- [ ] **Step 4: Implement `EditedFilesCard` and its styles.**

In `src/client/CodexView.tsx` add an internal component:

```tsx
function EditedFilesCard({
  files, openFile, t,
}: {
  files: readonly string[]
  openFile: CodexViewInjected['openFile']
  t: CodexTranslate
}) {
  if (files.length === 0) return null
  const count = files.length
  return (
    <div className={css.receipt} role="group" aria-label={t('receipt.label')}>
      <div className={css.receiptSummary}>
        <span className={css.receiptIcon} aria-hidden="true">
          <IconEditOutline16 size={14} />
        </span>
        <span>{t(count === 1 ? 'receipt.editedFiles.one' : 'receipt.editedFiles.other', { count })}</span>
      </div>
      <div className={css.receiptFiles}>
        {files.map(path => (
          <button
            key={path}
            type="button"
            className={css.receiptFile}
            title={path}
            aria-label={t('receipt.openFileNamed', { name: path })}
            onClick={() => { openFile(path) }}
          >{path}</button>
        ))}
      </div>
    </div>
  )
}
```

- Add `openFile` to `TurnSection`'s prop type and destructuring, pass it from the `turns.map(...)` call site (`openFile={openFile}`), and render `<EditedFilesCard files={turn.editedFiles} openFile={openFile} t={t} />` as the first child inside the `<section className={css.turn}>`, before `items.slice(0, lead).map(renderItem)` and before `WorkedHeader`. It must be outside the collapsed item selection so it stays visible in both states.
- In `src/client/CodexView.module.css` add receipt styles using only tokens: a full-width flex-wrap card with a subtle `--dsw-alias-border-l2` border, `--dsw-alias-bg-layer-1` background, 12px radius and compact padding; a `receiptSummary` inline-flex row at `--dsw-alias-label-primary`; muted icon; `receiptFiles` flex-wrap with small gaps; file buttons with `font-family: var(--dsw-font-markdown-code-font-family)`, small type, ellipsis, token text colors, a hover background from `--dsw-alias-interactive-bg-hover-solid`, and a `:focus-visible` outline using `--dsw-alias-state-business-primary`. Do not add any literal color.
- Pass `openFile` into `TurnSection` at the map site; do not change `CodexViewInjected`, `CodexViewProps`, `MarkdownDelegateProvider`, or the `index.ts` registrations.

- [ ] **Step 5: Verify the task.**

Run: `corepack pnpm exec vitest run tests/codex-view.client.spec.tsx tests/locales.client.spec.ts`
Expected: PASS, including the three new component tests and the dictionary parity test.

Run: `corepack pnpm typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit.**

```powershell
git add -- src/client/CodexView.tsx src/client/CodexView.module.css src/client/locales.ts tests/codex-view.client.spec.tsx tests/locales.client.spec.ts
git commit -m "feat: add bilingual turn work receipts"
```

---

### Task 4: Update the README and prove the installed bundle in real DSH

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: all Phase A behavior from Tasks 1–3.
- Produces: documentation of the real behavior and an installed-bundle smoke result; no code changes.

- [ ] **Step 1: Update the README's behavior and limitations.**

- Under "已实现", replace the old work-time sentence with: completed numbered turns are collapsed by default and keep the user message, final answer, notices, and work receipt visible; clicking `Worked for …`/`工作了…` expands reasoning, commands, images, and intermediate prose; running turns stream expanded. Mention the work receipt comes from successful first-party mutation facts (`ui-deliverables`) and that file buttons open the existing right sidebar.
- Add a short "语言 / Language" bullet: the UI follows DSH's **Settings → General** language (`zh` / `en`), updates mounted copy without a reload, and has no plugin language switch or locale persistence.
- Under "已知限制", note that `+/−` diff counts, Undo/checkpoint, diff review, image right-canvas tabs, view-dropdown header, and composer restyle remain for B/C; do not claim those are in A. Update the two existing test-count mentions to **30 个行为测试（5 个测试文件）** when all tests from this plan pass; keep the existing type-declaration and coverage notes accurate.
- Keep links relative to the independent repository. Remove or adjust any sentence that says clicking the disclosure collapses by default from an expanded initial state or implies `apply_patch` edits are counted in a receipt.

- [ ] **Step 2: Run the complete repository checks.**

Run:

```powershell
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm pack
```

Expected: exit 0 for all; the test output shows all test files passing; `lib/index.js`, `lib/index.d.ts`, `lib/client.js`, and `dsh-codex-ux-0.1.0.tgz` are produced. If the Vite missing-sourcemap warning for the published `ui-primitives` package appears, it is not a test failure; confirm the exit code and pass counts. Confirm `git status --short` shows only the README change (lib/tgz are ignored).

- [ ] **Step 3: Run the real DSH `0.1.6-alpha.2` smoke with the packed tarball.**

Use a fresh temporary `DSH_HOME` (for example `C:\Users\wkndd\AppData\Local\Temp\dsh-codex-ux-phase-a-smoke`) and a temporary profile name, never the user's real profile. From `D:\Code\gitProjects\deepseek-harness`:

1. Set `DSH_HOME` to the temp directory and initialize a Web profile from the shipped template: `corepack pnpm dsh --profile codex-phase-a --from-default-profile web --dump-config > $null`.
2. DSH's plugin installer invokes `pnpm` from PATH. If needed, make a temp shim directory containing `pnpm.cmd` with `@echo off` + `corepack pnpm@11.7.0 %*`, prepend it to `$env:PATH`, and run `corepack pnpm dsh plugin --profile codex-phase-a add D:\Code\gitProjects\dsh-codex-ux\dsh-codex-ux-0.1.0.tgz`. Verify the profile manifest lists `dsh-codex-ux` in `dsh.profile.bundles`.
3. Make the temp profile able to read the uncompressed fixture: append a patch with `- id: session-persistence-jsonl` / `config.compression: none` / `root: !!js dshHomePath('sessions')`. Copy the fixture `packages/experimental/webworker-runtime/tests/fixtures/vfs-example/home/sessions/--dsh-workspace--/preview-showcase/session.v3.jsonl` to `<DSH_HOME>\sessions\--D-Code-gitProjects-deepseek-harness--\preview-showcase\session.v3.jsonl`, changing the header `cwd` to `D:\Code\gitProjects\deepseek-harness`. Reset `storages\workspace.json` bootstrap with `initialized: false` and empty workspace tables as in the previous isolated smoke.
4. Start from the DSH checkout with `DSH_HOME` still set: `corepack pnpm dsh --profile codex-phase-a --no-open --port 3099`; capture the printed tokenized URL. Do not use port 57111 or the desktop app's home.
5. In a headless Chrome via Playwright at 1440×1000 dark, accept the disclaimer/onboarding, select the seeded session, and wait for `[data-codex-view]`. Assert: tabs still include `对话 / Codex / 轨迹` in A; the Codex view is active by default; completed turns are collapsed while their worked rows show Chinese labels; expansion via a worked row reveals process/tool rows; the receipt from the fixture's successful edits is visible even while collapsed and its file button is clickable; no console errors or page errors.
6. Open DSH Settings → General and switch the language to English, then return to the Codex view. Record the scroll container's `scrollTop` before switching. Assert the mounted view now shows `Worked for …`, `Turn changes`, `Edited …`, and accessible English button names without a page reload; the expanded/collapsed state chosen in step 5 and the scroll position are unchanged. Switch back to Chinese and confirm again. Record the observed copy and result.
7. In the same view, emulate the light color scheme (`page.emulateMedia({ colorScheme: 'light' })`) and confirm text, borders, receipt, and running state remain readable; check with `reducedMotion: 'reduce'` that no CSS animation remains active. If the DSH theme is pinned to dark, switch appearance in DSH settings as well and report what was actually verified.
8. Stop the smoke server and remove the temp DSH home, temp shim, Playwright scripts/screenshots, and the generated tarball only if it was a throwaway copy; keep `lib/` and the tarball in the project only if you intend them as ignored local artifacts. Confirm no `deepseek-harness` tracked or user files changed.

If the smoke shows that a receipt does not update when the fixture's deliverables arrive, return to Task 1/3 and verify how `snapshot.timeline` is reissued before claiming completion; do not fake the receipt from tool arguments.

- [ ] **Step 4: Commit the README.**

```powershell
git add -- README.md
git commit -m "docs: describe Phase A Codex conversation behavior"
```

- [ ] **Step 5: Final status.**

Run: `git status --short --branch`; expected clean `## main` (ignored lib, tarball, node_modules, and `.superpowers/` may remain on disk). Report the commits, checks, smoke evidence, and any gap in the final response.
