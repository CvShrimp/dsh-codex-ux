/** Shared fixtures for dsh-codex-ux unit and component tests. */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { ChatConversationViewNode, ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import { PartialArguments } from '@deepseek-ai/dsh-util-values'
import type { CodexTranslate } from '../src/client/format.ts'
import { en, zh, type CodexKey } from '../src/client/locales.ts'

let serial = 0

/** Build a translator over one shipped codex dictionary. */
export function translator(language: 'en' | 'zh' = 'en'): CodexTranslate {
  const dictionary = language === 'en' ? en : zh
  return (key: CodexKey, params?: Record<string, unknown>) => dictionary[key].replace(
    /\{(\w+)\}/gu,
    (_match, name: string) => {
      const value = params?.[name]
      return typeof value === 'string' || typeof value === 'number' ? String(value) : `{${name}}`
    },
  )
}

/** Fake durable image reference; the model only forwards it to the loader. */
export function image(id: string): ImageAttachmentRef {
  return { id } as unknown as ImageAttachmentRef
}

function turnOption(turn: number | undefined): { turn?: number } {
  return turn === undefined ? {} : { turn }
}

/** Minimal materialized Chat node with the fields the Codex model reads. */
export function node(
  kind: string,
  data: unknown,
  options: { key?: string; turn?: number | null; visibility?: 'visible' | 'hidden' } = {},
): ChatConversationViewNode {
  serial += 1
  const key = options.key ?? `${kind}:${serial}`
  const turn = options.turn === undefined ? 1 : options.turn
  return {
    key,
    kind,
    id: key,
    target: 'chat',
    data,
    anchorSeq: serial,
    location: turn === null
      ? { kind: 'session' }
      : { kind: 'step', turn: { turn }, step: { turn, step: serial } },
    visibility: options.visibility ?? 'visible',
  } as unknown as ChatConversationViewNode
}

/** User message node with text, optional images, labels, and skills. */
export function userNode(
  text: string,
  options: {
    turn?: number
    time?: number
    images?: ImageAttachmentRef[]
    files?: { name: string; bytes?: number }[]
    labels?: string[]
    skills?: string[]
    rpcId?: string
  } = {},
): ChatConversationViewNode {
  const content: unknown[] = []
  if (text !== '') content.push({ type: 'text', text })
  for (const attachment of options.images ?? []) content.push({ type: 'image', attachment })
  for (const file of options.files ?? []) content.push({ type: 'file', attachment: file })
  return node('user', {
    content,
    time: options.time ?? 1000,
    ...options.labels === undefined ? {} : { referenceLabels: options.labels },
    ...options.skills === undefined ? {} : { skillNames: options.skills },
    ...options.rpcId === undefined ? {} : { source: { kind: 'user', rpcId: options.rpcId } },
  }, turnOption(options.turn))
}

/** Assistant step node with arbitrary blocks. */
export function assistantNode(
  blocks: readonly unknown[],
  options: { turn?: number; time?: number; status?: 'running' | 'settled' | 'interrupted' } = {},
): ChatConversationViewNode {
  return node('assistant-step', {
    status: options.status ?? 'settled',
    turn: options.turn ?? 1,
    step: 1,
    blocks,
    time: options.time ?? 2000,
  }, turnOption(options.turn))
}

/** Settled root tool result node with optional nested calls. */
export function toolNode(
  name: string,
  options: {
    turn?: number
    args?: unknown
    content?: readonly unknown[]
    images?: ImageAttachmentRef[]
    isError?: boolean
    error?: { name: string; code: string; reason?: string }
    subCalls?: readonly unknown[]
    callId?: string
    time?: number
    callNull?: boolean
  } = {},
): ChatConversationViewNode {
  serial += 1
  const callId = options.callId ?? `call-${serial}`
  const content = [
    ...options.content ?? [],
    ...(options.images ?? []).map(attachment => ({ type: 'image', attachment })),
  ]
  return node('tool-call', {
    root: {
      kind: 'tool-result',
      seq: serial,
      time: options.time ?? 3000,
      callId,
      name: options.callNull === true ? '' : name,
      args: PartialArguments.fromObject(options.args ?? {}),
      call: options.callNull === true ? null : { name, argsRaw: JSON.stringify(options.args ?? {}) },
      callTime: 2500,
      content,
      isError: options.isError ?? false,
      ...options.error === undefined ? {} : { error: options.error },
      subCalls: options.subCalls ?? [],
    },
  }, turnOption(options.turn))
}

/** Still-running root tool node (no result yet). */
export function runningToolNode(
  name: string,
  options: { turn?: number; args?: unknown; callId?: string; time?: number } = {},
): ChatConversationViewNode {
  serial += 1
  return node('tool-call', {
    root: {
      callId: options.callId ?? `call-${serial}`,
      name,
      turn: options.turn ?? 1,
      step: 1,
      time: options.time ?? 3000,
      phase: 'start',
      argsRaw: JSON.stringify(options.args ?? {}),
      args: PartialArguments.fromObject(options.args ?? {}),
      subCalls: [],
    },
  }, turnOption(options.turn))
}

/** Running tool still streaming its arguments, with no finalized argsRaw string yet. */
export function preparingToolNode(
  name: string,
  options: { turn?: number; rawArgs?: string; callId?: string; time?: number } = {},
): ChatConversationViewNode {
  serial += 1
  return node('tool-call', {
    root: {
      callId: options.callId ?? `call-${serial}`,
      name,
      phase: 'preparing',
      turn: options.turn ?? 1,
      step: 1,
      time: options.time ?? 3000,
      args: PartialArguments.fromText(options.rawArgs ?? '{}'),
      subCalls: [],
    },
  }, turnOption(options.turn))
}

/** Producer-correlated retry chain in its new turn-correlated Chat payload shape. */
export function retryNode(
  retryState: 'scheduled' | 'started' | 'cancelled',
  options: { turn?: number; time?: number } = {},
): ChatConversationViewNode {
  serial += 1
  const current = { kind: 'model-retry', seq: serial, time: options.time ?? 3000, retryState }
  return node('model-retry', {
    attempts: [current],
    current,
    inFlight: retryState === 'started',
    failed: false,
  }, turnOption(options.turn))
}

/** Turn timeline entry with optional boundaries and recorded deliverables. */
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

/** Materialized Chat snapshot backed by the given ordered nodes and turn map. */
export function snapshot(
  nodes: readonly ChatConversationViewNode[],
  turns: Record<number, unknown> = {},
): ChatSnapshot {
  const byKey = new Map(nodes.map(item => [item.key, item]))
  const timelineTurns = new Map(Object.entries(turns).map(([key, value]) => [Number(key), value]))
  return {
    order: nodes.map(item => item.key),
    nodes: {
      get: (key: string) => byKey.get(key),
      values: () => nodes,
      source: () => ({ getSnapshot: () => undefined, subscribe: () => () => {} }),
      processSource: () => ({ getSnapshot: () => undefined, subscribe: () => () => {} }),
    },
    timeline: { turnOrder: [...timelineTurns.keys()], turns: timelineTurns },
    legacy: { turnTimings: new Map(), turnEnds: new Map(), partial: null, runningCalls: [], nodes: [] },
    locations: { getTurn: () => [], getStep: () => [] },
    navigation: { items: () => [] },
  } as unknown as ChatSnapshot
}
