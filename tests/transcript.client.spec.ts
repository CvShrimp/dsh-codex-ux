import { describe, expect, it } from 'vitest'
import type { ChatConversationViewNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import { buildCodexTranscript } from '../src/client/model.ts'
import {
  assistantNode, image, node, preparingToolNode, retryNode, runningToolNode, snapshot, toolNode,
  turnLocation, userNode,
} from './fixtures.ts'

function rootOf(item: ChatConversationViewNode): unknown {
  return (item.data as { root: unknown }).root
}

describe('buildCodexTranscript', () => {
  it('builds ordered turn items with grouped commands, images, edits, and timing', () => {
    const start = 1_700_000_000_000
    const end = start + 21 * 60_000 + 18_000
    const nodes: ChatConversationViewNode[] = [
      userNode('请实现功能', { turn: 1, time: start }),
      assistantNode([
        { kind: 'reasoning', text: '先检查仓库结构。' },
        { kind: 'text', text: '我先检查仓库。' },
        { kind: 'tool-call', callId: 'c1', name: 'bash', argsRaw: '{}' },
      ], { turn: 1, time: start + 1000 }),
      toolNode('bash', { args: { command: 'ls -la' }, turn: 1, callId: 'c1' }),
      toolNode('pwsh', { args: { command: 'Get-ChildItem' }, turn: 1, callId: 'c2' }),
      toolNode('read_image', { args: { file_path: 'a.png' }, images: [image('a')], turn: 1 }),
      toolNode('read_image', { args: { file_path: 'b.png' }, images: [image('b'), image('c')], turn: 1 }),
      assistantNode([{ kind: 'text', text: '现在编辑文件。' }], { turn: 1, time: start + 2000 }),
      toolNode('edit', { args: { file_path: 'src/a.ts' }, turn: 1 }),
      toolNode('write', { args: { file_path: 'src/b.ts' }, turn: 1 }),
      assistantNode([{ kind: 'text', text: '完成了。' }], { turn: 1, time: end }),
    ]
    const turns = buildCodexTranscript(snapshot(nodes, { 1: turnLocation(1, 'closed', start, end) }))
    expect(turns).toHaveLength(1)
    const turn = turns[0]!
    expect(turn.index).toBe(1)
    expect(turn.startedAt).toBe(start)
    expect(turn.endedAt).toBe(end)
    expect(turn.running).toBe(false)
    expect(turn.items.map(item => item.type === 'group' ? `group:${item.category}` : item.type)).toEqual([
      'user', 'group:thoughts', 'prose', 'group:commands', 'group:images', 'prose', 'group:edits', 'prose',
    ])
    const user = turn.items[0]
    expect(user?.type === 'user' && user.text).toBe('请实现功能')
    const commands = turn.items[3]
    expect(commands?.type === 'group' && commands.items.map(item => item.label)).toEqual(['ls -la', 'Get-ChildItem'])
    expect(commands?.type === 'group' && commands.items.every(item => item.status === 'done')).toBe(true)
    const images = turn.items[4]
    expect(images?.type === 'group' && images.category).toBe('images')
    expect(images?.type === 'group' && images.items.flatMap(item => item.images.map(entry => (entry as unknown as { id: string }).id)))
      .toEqual(['a', 'b', 'c'])
    const edits = turn.items[6]
    expect(edits?.type === 'group' && edits.items.map(item => item.label)).toEqual(['src/a.ts', 'src/b.ts'])
    const final = turn.items[7]
    expect(final?.type === 'prose' && final.text).toBe('完成了。')
    expect(final?.type === 'prose' && final.streaming).toBe(false)
  })

  it('skips the run_code wrapper when it has children and labels a direct run_code call', () => {
    const child = toolNode('bash', { args: { command: 'pwd' }, callId: 'inner' })
    const wrapper = toolNode('run_code', {
      args: { description: 'workflow script', code: 'await tools.bash(...)' },
      subCalls: [rootOf(child)],
    })
    const direct = toolNode('run_code', { args: { description: 'script run' }, callId: 'direct' })
    const turns = buildCodexTranscript(snapshot([wrapper, direct], { 1: turnLocation(1, 'closed', 0, 1000) }))
    const items = turns[0]!.items
    expect(items).toHaveLength(1)
    const group = items[0]
    expect(group?.type === 'group' && group.category).toBe('commands')
    expect(group?.type === 'group' && group.items.map(item => item.label)).toEqual(['pwd', 'script run'])
  })

  it('marks running tools, exposes failure detail, and classifies other tools and thoughts', () => {
    const nodes: ChatConversationViewNode[] = [
      runningToolNode('bash', { args: { command: 'sleep 1' } }),
      toolNode('read', {
        args: { file_path: 'missing.txt' },
        isError: true,
        error: { name: 'ToolError', code: 'E_READ', reason: 'permission denied' },
      }),
      toolNode('grep', { args: { pattern: 'needle' } }),
      assistantNode([{ kind: 'reasoning', text: '深度思考' }, { kind: 'text', text: '继续' }]),
      node('unknown-surface', {}),
    ]
    const turns = buildCodexTranscript(snapshot(nodes, { 1: turnLocation(1, 'open', 100, undefined) }))
    const turn = turns[0]!
    expect(turn.running).toBe(true)
    expect(turn.endedAt).toBeNull()
    const groups = turn.items.filter(item => item.type === 'group')
    expect(groups.map(group => group.type === 'group' ? group.category : '')).toEqual(['commands', 'tools', 'thoughts'])
    const commands = groups[0]
    expect(commands?.type === 'group' && commands.items[0]).toMatchObject({
      label: 'sleep 1', status: 'running', name: 'bash',
    })
    const tools = groups[1]
    expect(tools?.type === 'group' && tools.items.map(item => [item.name, item.label, item.status, item.detail])).toEqual([
      ['read', 'missing.txt', 'error', 'permission denied'],
      ['grep', 'needle', 'done', undefined],
    ])
    const thoughts = groups[2]
    expect(thoughts?.type === 'group' && thoughts.items[0]?.label).toBe('深度思考')
    const lastItem = turn.items.at(-1)
    expect(lastItem?.type === 'prose' && lastItem.text).toBe('继续')
  })

  it('omits empty, hidden, and non-display nodes while keeping notices and session-level turns', () => {
    const nodes: ChatConversationViewNode[] = [
      assistantNode([{ kind: 'tool-call', callId: 'only', name: 'bash', argsRaw: '{}' }]),
      node('user', {
        content: [{ type: 'text', text: 'hidden' }], time: 9,
      }, { visibility: 'hidden' }),
      node('system-prompt', { text: 'system' }),
      node('turn-process', { turn: 9 }),
      node('turn-tail', { turn: 9 }),
      node('turn-error', { message: 'boom', time: 10 }),
      node('turn-max-tokens', { time: 11 }),
      retryNode('scheduled', { time: 12 }),
      retryNode('cancelled', { time: 13 }),
      node('mystery', { anything: true }, { turn: null }),
    ]
    const turns = buildCodexTranscript(snapshot(nodes, { 1: turnLocation(1, 'closed', 0, 100) }))
    expect(turns).toHaveLength(1)
    const turn = turns[0]!
    expect(turn.index).toBe(1)
    expect(turn.items.map(item => item.type === 'notice' ? `${item.code}:${item.retryState ?? item.message ?? ''}` : item.type))
      .toEqual(['turn-error:boom', 'turn-max-tokens:', 'retry:scheduled', 'retry:cancelled'])
  })

  it('handles session-level nodes with no turn boundary and an empty snapshot', () => {
    expect(buildCodexTranscript(snapshot([]))).toEqual([])
    const orphan = buildCodexTranscript(snapshot([
      userNode('孤儿消息', { turn: 0, time: 5 }),
      node('turn-error', { code: 'E' }, { turn: null }),
    ], {}))
    // The user node above has a step location whose turn is absent from the
    // timeline; it still materializes using the node time fallback.
    expect(orphan[0]?.startedAt).toBe(5)
    expect(orphan[0]?.endedAt).toBe(5)
    const onlySession = buildCodexTranscript(snapshot([node('turn-error', { code: 'E' }, { turn: null })]))
    expect(onlySession[0]?.index).toBeNull()
    expect(onlySession[0]?.items[0]).toMatchObject({ type: 'notice', code: 'turn-error', message: 'E' })
  })

  it('attaches error and notice variants with empty payloads', () => {
    const nodes: ChatConversationViewNode[] = [
      node('turn-error', {}),
      node('turn-max-tokens', {}),
    ]
    const turns = buildCodexTranscript(snapshot(nodes, { 1: turnLocation(1, 'closed', 0, 1) }))
    const items = turns[0]!.items
    expect(items[0]).toMatchObject({ type: 'notice', code: 'turn-error' })
    expect((items[0] as { message?: string }).message).toBeUndefined()
    expect(items[1]).toMatchObject({ type: 'notice', code: 'turn-max-tokens' })
  })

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

  it('labels a preparing tool from its streaming partial arguments without argsRaw', () => {
    const turns = buildCodexTranscript(snapshot([
      preparingToolNode('bash', { rawArgs: '{"command":"git status', callId: 'preparing', time: 100 }),
    ], { 1: turnLocation(1, 'open', 100) }))
    expect(turns[0]?.items[0]).toMatchObject({
      type: 'group',
      category: 'commands',
      items: [{ name: 'bash', label: 'git status', status: 'running' }],
    })
  })
})
