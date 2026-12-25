/**
 * Pure projection from the shipped Chat target snapshot into Codex-style
 * transcript turns, items, and activity groups. No React or Cordis here.
 */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type {
  AssistantBlock, AssistantChatData, ChatConversationViewNode, ChatSnapshot, ToolCallBlock,
  ToolChatData, ToolResultNode,
} from '@deepseek-ai/dsh-client-ui-chat/client'

/** Activity kinds that share one collapsible group inside a Turn. */
export type ActivityCategory = 'commands' | 'images' | 'edits' | 'tools' | 'thoughts'

/** One file attached to a user message. */
export interface CodexFileAttachment {
  readonly name: string
  readonly bytes?: number
}

/** One tool call, image view, or reasoning block inside an activity group. */
export interface CodexActivityItem {
  readonly key: string
  readonly category: ActivityCategory
  readonly name: string
  /** Primary display text: command, path, tool target, or reasoning text. */
  readonly label: string
  readonly images: readonly ImageAttachmentRef[]
  readonly status: 'running' | 'done' | 'error'
  /** Concise failure detail when status is `error`. */
  readonly detail?: string
}

/** Consecutive activity of one category, displayed behind a disclosure header. */
export interface CodexActivityGroup {
  readonly type: 'group'
  readonly id: string
  readonly category: ActivityCategory
  readonly items: readonly CodexActivityItem[]
}

/** One user or steering message rendered as a right-aligned bubble. */
export interface CodexUserItem {
  readonly type: 'user'
  readonly id: string
  readonly text: string
  readonly images: readonly ImageAttachmentRef[]
  readonly files: readonly CodexFileAttachment[]
  readonly referenceLabels: readonly string[]
  readonly skillNames: readonly string[]
  readonly time: number
}

/** One assistant prose run and any images that belonged to it. */
export interface CodexProseItem {
  readonly type: 'prose'
  readonly id: string
  readonly text: string
  readonly images: readonly ImageAttachmentRef[]
  readonly streaming: boolean
  readonly interrupted: boolean
  readonly time: number
}

/** A compact status row for turn-level failures, retries, or the token cap. */
export interface CodexNoticeItem {
  readonly type: 'notice'
  readonly id: string
  readonly code: 'turn-error' | 'turn-max-tokens' | 'retry'
  readonly message?: string
  readonly retryState?: 'scheduled' | 'started' | 'cancelled'
}

/** One item in a Turn's ordered transcript flow. */
export type CodexItem = CodexUserItem | CodexProseItem | CodexActivityGroup | CodexNoticeItem

/** All display items of one Turn plus its timing window. */
export interface CodexTurn {
  /** Owning Turn number; null for session-level nodes without a Turn. */
  readonly index: number | null
  readonly startedAt: number | null
  /** Null while the Turn is open; elapsed time then grows from `startedAt`. */
  readonly endedAt: number | null
  readonly running: boolean
  /**
   * Settled first-party mutation paths recorded by `ui-deliverables`.
   * Its published facts are the only source; absent turn data yields `[]`.
   */
  readonly editedFiles: readonly string[]
  readonly items: readonly CodexItem[]
}

interface UserData {
  readonly content: readonly unknown[]
  readonly time: number
  readonly referenceLabels?: readonly string[]
  readonly skillNames?: readonly string[]
}

interface TurnDeliverables {
  readonly produced?: readonly { readonly seq: number; readonly path: string }[]
}

interface MutableGroup {
  readonly type: 'group'
  readonly id: string
  readonly category: ActivityCategory
  readonly items: CodexActivityItem[]
}

interface MutableTurn {
  readonly number: number | null
  readonly items: CodexItem[]
  openGroup: MutableGroup | undefined
  firstTime: number | undefined
  lastTime: number | undefined
}

const COMMAND_TOOLS: ReadonlySet<string> = new Set([
  'bash', 'pwsh', 'shell', 'run_code',
])
const EDIT_TOOLS: ReadonlySet<string> = new Set([
  'write', 'edit', 'str_replace_editor', 'apply_patch',
])
const ARG_FIELDS = [
  'command', 'cmd', 'file_path', 'path', 'filePath', 'pattern', 'query', 'url',
  'description', 'name', 'code',
] as const

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined
}

/** Parse recorded tool arguments when they are a JSON object. */
function parseArgs(raw: string): Record<string, unknown> | undefined {
  try {
    return record(JSON.parse(raw))
  } catch {
    return undefined
  }
}

/** Collapse to one trimmed line and cap text kept for presentation. */
function oneLine(value: string, max = 600): string {
  const line = value.replace(/\s+/gu, ' ').trim()
  return line.length > max ? `${line.slice(0, max)}…` : line
}

/** First non-empty string among the preferred argument fields. */
function firstField(args: Record<string, unknown> | undefined, fields: readonly string[]): string | undefined {
  if (args === undefined) return undefined
  for (const field of fields) {
    const value = args[field]
    if (typeof value === 'string' && value.trim() !== '') return value
  }
  return undefined
}

function toolName(block: ToolCallBlock): string {
  return 'kind' in block ? block.call?.name ?? '' : block.name
}

function toolArgs(block: ToolCallBlock): string {
  return 'kind' in block ? block.call?.argsRaw ?? '' : block.argsRaw
}

function imageRefs(content: readonly unknown[]): ImageAttachmentRef[] {
  const images: ImageAttachmentRef[] = []
  for (const entry of content) {
    const block = record(entry)
    if (block?.type !== 'image' || block.attachment === undefined) continue
    images.push(block.attachment as ImageAttachmentRef)
  }
  return images
}

function textOf(content: readonly unknown[]): string {
  const parts: string[] = []
  for (const entry of content) {
    const block = record(entry)
    if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n').trim()
}

function classifyTool(name: string, raw: string, images: readonly ImageAttachmentRef[]): ActivityCategory {
  if (COMMAND_TOOLS.has(name)) return 'commands'
  if (EDIT_TOOLS.has(name)) {
    if (name !== 'str_replace_editor') return 'edits'
    const command = parseArgs(raw)?.command
    return command === 'create' || command === 'str_replace' || command === 'insert' ? 'edits' : 'tools'
  }
  if (name === 'read_image' || images.length > 0) return 'images'
  return 'tools'
}

function toolLabel(name: string, raw: string, category: ActivityCategory, fallback: string): string {
  const args = parseArgs(raw)
  let value: string | undefined
  if (name === 'run_code') {
    value = firstField(args, ['description', 'code'])
  } else if (category === 'commands') {
    value = firstField(args, ['command', 'cmd', 'code', 'description'])
  } else {
    value = firstField(args, ARG_FIELDS)
  }
  const chosen = value ?? (raw.trim() === '' ? fallback : raw)
  const line = oneLine(chosen)
  return line === '' ? name : line
}

function failureDetail(block: ToolResultNode): string {
  const pieces = [block.error?.reason, block.error?.code, block.error?.name, textOf(block.content)]
  for (const piece of pieces) {
    if (typeof piece === 'string' && piece.trim() !== '') return oneLine(piece.split('\n')[0] ?? piece, 240)
  }
  return ''
}

function toolItem(
  block: ToolCallBlock,
  key: string,
): CodexActivityItem {
  const settled = 'kind' in block
  const name = toolName(block)
  const raw = toolArgs(block)
  const images = settled ? imageRefs(block.content) : []
  const category = classifyTool(name, raw, images)
  const status = !settled ? 'running' : block.isError ? 'error' : 'done'
  const detail = settled && block.isError ? failureDetail(block) : undefined
  return {
    key,
    category,
    name,
    label: toolLabel(name, raw, category, settled ? block.callId : ''),
    images,
    status,
    ...detail === undefined || detail === '' ? {} : { detail },
  }
}

function turnOf(node: ChatConversationViewNode): number | null {
  const location = node.location
  return location.kind === 'turn' || location.kind === 'step' ? location.turn.turn : null
}

function nodeTime(node: ChatConversationViewNode): number | undefined {
  const time = record(node.data)?.time
  return typeof time === 'number' ? time : undefined
}

function closeGroup(turn: MutableTurn): void {
  turn.openGroup = undefined
}

function addActivity(turn: MutableTurn, item: CodexActivityItem): void {
  if (turn.openGroup?.category === item.category) {
    turn.openGroup.items.push(item)
    return
  }
  const group: MutableGroup = {
    type: 'group',
    id: `group:${item.key}`,
    category: item.category,
    items: [item],
  }
  turn.items.push(group)
  turn.openGroup = group
}

function addUser(turn: MutableTurn, node: ChatConversationViewNode, keySeed: string): void {
  const data = node.data as UserData
  const textParts: string[] = []
  const files: CodexFileAttachment[] = []
  for (const raw of data.content) {
    const block = record(raw)
    if (block?.type === 'text' && typeof block.text === 'string') {
      textParts.push(block.text)
      continue
    }
    if (block?.type === 'file') {
      const attachment = record(block.attachment)
      if (attachment !== undefined && typeof attachment.name === 'string') {
        files.push({
          name: attachment.name,
          ...typeof attachment.bytes === 'number' ? { bytes: attachment.bytes } : {},
        })
      }
    }
  }
  closeGroup(turn)
  turn.items.push({
    type: 'user',
    id: keySeed,
    text: textParts.join(''),
    images: imageRefs(data.content),
    files,
    referenceLabels: data.referenceLabels ?? [],
    skillNames: data.skillNames ?? [],
    time: data.time,
  })
}

function addActivityItems(
  turn: MutableTurn,
  node: ChatConversationViewNode,
  serial: { value: number },
  noteTime: (turn: MutableTurn, time: number | undefined) => void,
): void {
  const keyPrefix = `${node.key}:call`
  const visit = (block: ToolCallBlock): void => {
    noteTime(turn, typeof block.time === 'number' ? block.time : undefined)
    const children = block.subCalls
    if (toolName(block) === 'run_code' && children.length > 0) {
      for (const child of children) visit(child)
      return
    }
    serial.value += 1
    addActivity(turn, toolItem(block, `${keyPrefix}:${serial.value}`))
    for (const child of children) visit(child)
  }
  visit((node.data as ToolChatData).root)
}

function addAssistant(
  turn: MutableTurn,
  node: ChatConversationViewNode,
  serial: { value: number },
): void {
  const data = node.data as AssistantChatData
  const seed = `${node.key}:assistant`
  let textParts: string[] = []
  let images: ImageAttachmentRef[] = []
  let proseOrdinal = 0
  let thoughtOrdinal = 0
  const flush = (): void => {
    if (textParts.length === 0 && images.length === 0) return
    closeGroup(turn)
    proseOrdinal += 1
    const text = textParts.join('\n\n').trim()
    turn.items.push({
      type: 'prose',
      id: `${seed}:prose:${proseOrdinal}`,
      text,
      images,
      streaming: data.status === 'running',
      interrupted: data.status === 'interrupted',
      time: data.time,
    })
    textParts = []
    images = []
  }
  for (const block of data.blocks) {
    const current: AssistantBlock = block
    if (current.kind === 'reasoning') {
      if (current.text.trim() === '') continue
      flush()
      thoughtOrdinal += 1
      serial.value += 1
      addActivity(turn, {
        key: `${seed}:thought:${thoughtOrdinal}`,
        category: 'thoughts',
        name: 'reasoning',
        label: current.text.trim(),
        images: [],
        status: 'done',
      })
      continue
    }
    if (current.kind === 'text') {
      if (current.text.trim() !== '') textParts.push(current.text)
      continue
    }
    if (current.kind === 'image') {
      images.push(current.attachment)
    }
  }
  flush()
}

function addNotice(turn: MutableTurn, node: ChatConversationViewNode): void {
  const data = record(node.data) ?? {}
  closeGroup(turn)
  if (node.kind === 'turn-error') {
    const message = typeof data.message === 'string' && data.message !== ''
      ? data.message
      : typeof data.code === 'string'
        ? data.code
        : undefined
    turn.items.push({
      type: 'notice',
      id: node.key,
      code: 'turn-error',
      ...message === undefined ? {} : { message },
    })
    return
  }
  if (node.kind === 'turn-max-tokens') {
    turn.items.push({ type: 'notice', id: node.key, code: 'turn-max-tokens' })
    return
  }
  const retryState = data.retryState
  turn.items.push({
    type: 'notice',
    id: node.key,
    code: 'retry',
    ...retryState === 'started' || retryState === 'cancelled' || retryState === 'scheduled'
      ? { retryState }
      : {},
  })
}

/**
 * Build the ordered Codex transcript turns from one Chat target snapshot.
 * @param snapshot - materialized Chat target snapshot for one Session.
 * @returns Turn groups in transcript order, each with timing and display items.
 */
export function buildCodexTranscript(snapshot: ChatSnapshot): readonly CodexTurn[] {
  const turns: MutableTurn[] = []
  const byNumber = new Map<number | null, MutableTurn>()
  const serial = { value: 0 }
  const noteTime = (turn: MutableTurn, time: number | undefined): void => {
    if (time === undefined) return
    if (turn.firstTime === undefined) turn.firstTime = time
    turn.lastTime = time
  }
  const ensureTurn = (number: number | null): MutableTurn => {
    const existing = byNumber.get(number)
    if (existing !== undefined) return existing
    const turn: MutableTurn = {
      number,
      items: [],
      openGroup: undefined,
      firstTime: undefined,
      lastTime: undefined,
    }
    byNumber.set(number, turn)
    turns.push(turn)
    return turn
  }
  for (const key of snapshot.order) {
    const node = snapshot.nodes.get(key)
    if (node === undefined || node.visibility !== 'visible') continue
    const turn = ensureTurn(turnOf(node))
    noteTime(turn, nodeTime(node))
    switch (node.kind) {
      case 'user':
      case 'steering':
        addUser(turn, node, key)
        break
      case 'assistant-step':
        addAssistant(turn, node, serial)
        break
      case 'tool-call':
        addActivityItems(turn, node, serial, noteTime)
        break
      case 'turn-error':
      case 'turn-max-tokens':
      case 'model-retry':
        addNotice(turn, node)
        break
      default:
        break
    }
  }
  const result: CodexTurn[] = []
  for (const turn of turns) {
    if (turn.items.length === 0) continue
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
    const startedAt = location?.start?.time ?? turn.firstTime ?? turn.lastTime ?? null
    const running = location?.status === 'open'
    const endedAt = running
      ? null
      : location?.end?.time ?? turn.lastTime ?? startedAt
    result.push({
      index: turn.number,
      startedAt,
      endedAt,
      running,
      editedFiles,
      items: turn.items,
    })
  }
  return result
}
