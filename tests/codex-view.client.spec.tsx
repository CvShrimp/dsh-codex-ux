// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { CodexViewProps } from '../src/client/CodexView.tsx'
import { CodexView } from '../src/client/CodexView.tsx'
import type { SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import {
  assistantNode, image, node, runningToolNode, snapshot, toolNode, turnLocation, translator,
  retryNode, userNode,
} from './fixtures.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

interface SetupOptions {
  snapshot: ChatSnapshot
  session?: Partial<SessionSnapshot>
  loadImage?: CodexViewProps['loadImage']
  loadOlder?: () => Promise<void>
  openFile?: CodexViewProps['openFile']
  language?: 'en' | 'zh'
}

function setup(options: SetupOptions) {
  const sessionState = {
    openState: 'open',
    openError: null,
    hasMore: false,
    loadingOlder: false,
    running: false,
    pendingSubmissions: [],
    ...options.session,
  }
  let currentSnapshot = options.snapshot
  let currentLanguage = options.language ?? 'en'
  const loadImage = options.loadImage ?? Object.assign(
    (attachment: unknown) => Promise.resolve(`blob:${(attachment as { id: string }).id}`),
    { peek: () => undefined },
  )
  const loadOlder = options.loadOlder ?? vi.fn(async () => {})
  const openFile = options.openFile ?? vi.fn()
  const openExternalLink = vi.fn()
  const makeProps = (language: 'en' | 'zh'): CodexViewProps => ({
    useChat: (selector: (value: ChatSnapshot) => unknown) => selector(currentSnapshot),
    useSession: (selector: (value: typeof sessionState) => unknown) => selector(sessionState),
    t: translator(language),
    loadImage,
    openFile,
    openExternalLink,
    loadOlder,
  } as unknown as CodexViewProps)
  const rendered = render(<CodexView {...makeProps(currentLanguage)} />)
  return {
    ...rendered,
    loadOlder,
    openFile,
    setLanguage: (language: 'en' | 'zh') => {
      currentLanguage = language
      rendered.rerender(<CodexView {...makeProps(language)} />)
    },
    update: (next: ChatSnapshot) => {
      currentSnapshot = next
      rendered.rerender(<CodexView {...makeProps(currentLanguage)} />)
    },
  }
}

function workedButton(): HTMLElement {
  return screen.getByRole('button', { name: /Worked for|Working for|Worked$|Working$/u })
}

describe('CodexView', () => {
  it('renders Codex-style turns, groups, images, and disclosure interactions', async () => {
    const start = 1_700_000_000_000
    const end = start + 21 * 60_000 + 18_000
    const runs = snapshot([
      userNode('请实现功能', { turn: 1, time: start }),
      assistantNode([
        { kind: 'reasoning', text: '先检查仓库结构。' },
        { kind: 'text', text: '我先检查仓库。' },
      ], { turn: 1, time: start + 1000 }),
      toolNode('bash', { args: { command: 'ls -la' }, turn: 1 }),
      toolNode('pwsh', { args: { command: 'Get-ChildItem' }, turn: 1 }),
      toolNode('read_image', { args: { file_path: 'a.png' }, images: [image('a')], turn: 1 }),
      toolNode('read_image', { args: { file_path: 'b.png' }, images: [image('b')], turn: 1 }),
      assistantNode([{ kind: 'text', text: '完成了。' }], { turn: 1, time: end }),
    ], { 1: turnLocation(1, 'closed', start, end) })
    setup({ snapshot: runs })

    expect(workedButton().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('我先检查仓库。')).toBeNull()
    expect(screen.queryByRole('button', { name: /Ran 2 commands|Thought for a while|Viewed 2 images/u })).toBeNull()
    expect(screen.getByText('完成了。')).toBeTruthy()
    fireEvent.click(workedButton())
    expect(workedButton().getAttribute('aria-expanded')).toBe('true')

    expect(screen.getByText('请实现功能')).toBeTruthy()
    expect(screen.getByText('我先检查仓库。')).toBeTruthy()
    expect(screen.getByText('完成了。')).toBeTruthy()
    expect(workedButton().textContent).toContain('Worked for 21m 18s')
    const commandButton = screen.getByRole('button', { name: /Ran 2 commands/u })
    expect(commandButton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('ls -la')).toBeTruthy()
    expect(screen.getByText('Get-ChildItem')).toBeTruthy()
    expect(screen.getAllByText('Ran')).toHaveLength(2)
    // Consecutive image views share one gallery group and load through the injected loader.
    const commandImages = await screen.findAllByAltText('Image')
    expect(commandImages.map(img => img.getAttribute('src'))).toEqual(['blob:a', 'blob:b'])
    // Thoughts start collapsed and can be expanded.
    expect(screen.queryByText('先检查仓库结构。')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Thought for a while' }))
    expect(screen.getByText('先检查仓库结构。')).toBeTruthy()

    // A group header collapses its own rows.
    fireEvent.click(commandButton)
    expect(commandButton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('ls -la')).toBeNull()
    fireEvent.click(commandButton)
    expect(screen.getByText('ls -la')).toBeTruthy()

    // The turn header collapses the working process and keeps the final answer.
    fireEvent.click(workedButton())
    expect(workedButton().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('我先检查仓库。')).toBeNull()
    expect(screen.queryByRole('button', { name: /Ran 2 commands/u })).toBeNull()
    expect(screen.getByText('完成了。')).toBeTruthy()
  })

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
    fireEvent.click(workedButton())
    expect(workedButton().getAttribute('aria-expanded')).toBe('true')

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
    expect(screen.getByText('older task')).toBeTruthy()
    expect(within(later()).getByRole('button', { name: /Worked for/u }).getAttribute('aria-expanded')).toBe('true')
    expect(within(later()).getByText('later process')).toBeTruthy()
    cleanup()
  })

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

  it('shows live work, failures, notices, loading, and earlier-message controls', async () => {
    const loadOlder = vi.fn(async () => {})
    const live = snapshot([
      userNode('继续', { turn: 2, time: 5_000 }),
      runningToolNode('bash', { args: { command: 'sleep 1' }, turn: 2, time: 5_500 }),
      toolNode('read_image', {
        args: { file_path: 'missing.png' },
        isError: true,
        error: { name: 'ToolError', code: 'E_NOT_FOUND', reason: 'not found' },
        turn: 2,
      }),
      toolNode('read_image', { args: { file_path: 'broken.png' }, images: [image('bad')], turn: 2 }),
      assistantNode([
        { kind: 'reasoning', text: '内部推理' },
      ], { turn: 2, status: 'running', time: 6_000 }),
    ], { 2: turnLocation(2, 'open', 5_000) })
    const rejecting = Object.assign(
      () => Promise.reject(new Error('missing')),
      { peek: () => undefined },
    )
    const { rerender } = setup({
      snapshot: live,
      loadImage: rejecting,
      loadOlder,
      session: { running: true, hasMore: true },
    })
    expect(workedButton().textContent).toMatch(/^Working for/u)
    expect(screen.getByText('Running')).toBeTruthy()
    expect(await screen.findByRole('img', { name: 'Image unavailable' })).toBeTruthy()
    // A failed read_image renders its fallback row with the error detail.
    expect(screen.getByText(/missing\.png: /u)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Load earlier messages' }))
    expect(loadOlder).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Thought for a while' }))
    expect(screen.getByText('内部推理')).toBeTruthy()

    const failed = snapshot([
      node('turn-error', { message: 'model exploded', code: 'E_FAIL', time: 10 }, { turn: 3 }),
      node('turn-max-tokens', { time: 11 }, { turn: 3 }),
      retryNode('scheduled', { turn: 3, time: 12 }),
      retryNode('started', { turn: 3, time: 13 }),
      retryNode('cancelled', { turn: 3, time: 14 }),
    ], { 3: turnLocation(3, 'closed', 10, 20) })
    const props = {
      useChat: (selector: (value: ChatSnapshot) => unknown) => selector(failed),
      useSession: (selector: (value: unknown) => unknown) => selector({
        openState: 'error',
        openError: { message: 'offline' },
        hasMore: false,
        loadingOlder: true,
        running: false,
        pendingSubmissions: [],
      }),
      t: translator('en'),
      loadImage: rejecting,
      openFile: async () => {},
      openExternalLink: vi.fn(),
      loadOlder,
    } as unknown as CodexViewProps
    rerender(<CodexView {...props} />)
    fireEvent.click(workedButton())
    expect(screen.getByRole('alert').textContent).toContain('Could not load the conversation: offline')
    expect(screen.getByText('The turn ended with an error.')).toBeTruthy()
    expect(screen.getByText('model exploded')).toBeTruthy()
    expect(screen.getByText('The reply hit the output token limit.')).toBeTruthy()
    expect(screen.getByText('Waiting to retry…')).toBeTruthy()
    expect(screen.getAllByText('Retrying…')).toHaveLength(1)
    expect(screen.getByText('Retry cancelled')).toBeTruthy()
  })

  it('renders assistant images, user attachments, pending echoes, and hides observed submissions', async () => {
    const runs = snapshot([
      userNode('带附件', {
        turn: 1,
        images: [image('u1')],
        files: [{ name: 'notes.md', bytes: 1536 }, { name: 'plain.txt' }],
        labels: ['session-a'],
        skills: ['review'],
        rpcId: 'observed-request',
      }),
      assistantNode([
        { kind: 'text', text: '看图' },
        { kind: 'image', attachment: image('a1') },
      ], { turn: 1, status: 'interrupted', time: 3_000 }),
    ], { 1: turnLocation(1, 'closed', 1_000, 3_000) })
    setup({
      snapshot: runs,
      session: {
        pendingSubmissions: [
          {
            requestId: 'observed-request', placement: 'transcript', time: 1, text: 'should not duplicate', attachments: [],
          },
          {
            requestId: 'pending-request', placement: 'transcript', time: 2, text: '排队中的消息',
            attachments: [
              { type: 'image', value: { previewUrl: 'blob:preview', name: 'p.png' } },
              { type: 'file', value: { name: 'later.md', bytes: 12 } },
            ],
          },
          { requestId: 'queued-request', placement: 'queued', time: 3, text: '队列中的消息', attachments: [] },
        ] as unknown as SessionSnapshot['pendingSubmissions'],
      },
    })
    expect(screen.getByText('排队中的消息')).toBeTruthy()
    expect(screen.queryByText('队列中的消息')).toBeNull()
    expect(screen.queryByText('should not duplicate')).toBeNull()
    expect(screen.getByText('notes.md')).toBeTruthy()
    expect(screen.getByText('later.md')).toBeTruthy()
    expect(screen.getByAltText('p.png').getAttribute('src')).toBe('blob:preview')
    expect(await screen.findAllByAltText('Image')).toHaveLength(2)
    expect(screen.getByText('看图')).toBeTruthy()
    // The loading hint appears when the session window is still opening.
    cleanup()
    setup({
      snapshot: snapshot([]),
      session: { openState: 'loading' },
    })
    expect(screen.getByText('Loading conversation…')).toBeTruthy()
  })

  it('falls back to a failed image tile when the loaded image fires an error', async () => {
    const runs = snapshot([
      toolNode('read_image', { args: { file_path: 'a.png' }, images: [image('a')], turn: 1, time: 1_000 }),
    ], { 1: turnLocation(1, 'closed', 1_000, 2_000) })
    setup({ snapshot: runs })
    fireEvent.click(workedButton())
    const imageElement = await screen.findByAltText('Image')
    fireEvent.error(imageElement)
    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Image unavailable' })).toBeTruthy()
    })
  })

  it('renders user reference and loaded skill tokens as inline chips', () => {
    const { container } = setup({
      snapshot: snapshot([
        userNode('hi @[Design](dsh-session:s1) @notes /review /nope', {
          turn: 1,
          labels: ['notes'],
          skills: ['review'],
        }),
      ], { 1: turnLocation(1, 'closed', 1000, 2000) }),
    })
    const chips = [...container.querySelectorAll<HTMLElement>('[data-ref-chip]')]
    expect(chips.map(chip => [chip.dataset.refChip, chip.title, chip.textContent])).toEqual([
      ['session', '@[Design](dsh-session:s1)', 'Design'],
      ['session', '@notes', 'notes'],
      ['skill', '/review', '/review'],
    ])
    expect(container.querySelector('[data-codex-view]')?.textContent).toContain('/nope')
  })
})
