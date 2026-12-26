// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  CODEX_VIEW_ID, ensureCodexViewPreference, installDefaultViewPolicy,
} from '../src/client/default-view.ts'

const sid = (value: string): SessionId => value as SessionId

function stored(id: string): unknown {
  const raw = localStorage.getItem(`dsh.conversation.${id}`)
  return raw === null ? undefined : JSON.parse(raw) as unknown
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('ensureCodexViewPreference', () => {
  it('writes a complete initial state when no preference exists', () => {
    expect(ensureCodexViewPreference(sid('fresh'), CODEX_VIEW_ID)).toBe(true)
    expect(stored('fresh')).toEqual({ draft: { text: '', references: [] }, view: 'codex', viewRequest: null })
  })

  it('preserves an explicit view choice', () => {
    localStorage.setItem('dsh.conversation.kept', JSON.stringify({ draft: 'draft', view: 'chat', viewRequest: null }))
    expect(ensureCodexViewPreference(sid('kept'), CODEX_VIEW_ID)).toBe(false)
    expect(stored('kept')).toEqual({ draft: 'draft', view: 'chat', viewRequest: null })
  })

  it('adds the view to an existing stored draft without a choice', () => {
    const draft = {
      text: 'keep @a.ts',
      references: [{ source: 'file', ref: 'a.ts', offset: 5, length: 5, label: 'a.ts', clipboardText: '@a.ts' }],
      quotes: [],
    }
    localStorage.setItem('dsh.conversation.partial', JSON.stringify({ draft, view: null, viewRequest: { view: 'chat', focus: 'x' } }))
    expect(ensureCodexViewPreference(sid('partial'), CODEX_VIEW_ID)).toBe(true)
    expect(stored('partial')).toEqual({ draft, view: 'codex', viewRequest: null })
  })

  it('preserves a legacy plain-string draft', () => {
    localStorage.setItem('dsh.conversation.legacy', JSON.stringify({ draft: 'keep me', view: null, viewRequest: null }))
    expect(ensureCodexViewPreference(sid('legacy'), CODEX_VIEW_ID)).toBe(true)
    expect(stored('legacy')).toEqual({ draft: 'keep me', view: 'codex', viewRequest: null })
  })

  it('falls back to an empty draft for non-string stored drafts', () => {
    localStorage.setItem('dsh.conversation.weird-draft', JSON.stringify({ draft: 42 }))
    expect(ensureCodexViewPreference(sid('weird-draft'), CODEX_VIEW_ID)).toBe(true)
    expect(stored('weird-draft')).toEqual({ draft: { text: '', references: [] }, view: 'codex', viewRequest: null })
  })

  it('leaves corrupt or non-object stored values untouched', () => {
    localStorage.setItem('dsh.conversation.broken', '{nope')
    localStorage.setItem('dsh.conversation.list', '[1,2]')
    localStorage.setItem('dsh.conversation.null', 'null')
    expect(ensureCodexViewPreference(sid('broken'), CODEX_VIEW_ID)).toBe(false)
    expect(ensureCodexViewPreference(sid('list'), CODEX_VIEW_ID)).toBe(false)
    expect(ensureCodexViewPreference(sid('null'), CODEX_VIEW_ID)).toBe(false)
    expect(localStorage.getItem('dsh.conversation.broken')).toBe('{nope')
    expect(localStorage.getItem('dsh.conversation.list')).toBe('[1,2]')
  })

  it('returns false when storage access throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    expect(ensureCodexViewPreference(sid('denied'), CODEX_VIEW_ID)).toBe(false)
  })

  it('returns false without a browser storage implementation', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(ensureCodexViewPreference(sid('server'), CODEX_VIEW_ID)).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('installDefaultViewPolicy', () => {
  it('prefers the codex view for current and later sessions and stops on dispose', () => {
    let byId: Record<string, unknown> = { a: {} }
    const listeners = new Set<() => void>()
    const list = {
      getSnapshot: () => ({ byId }),
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    }
    const disposers: (() => void)[] = []
    const fake = {
      sessions: { list },
      effect: (install: () => (() => void) | undefined) => {
        const dispose = install()
        if (typeof dispose === 'function') disposers.push(dispose)
        return dispose
      },
    } as unknown as Context
    installDefaultViewPolicy(fake)
    expect(stored('a')).toMatchObject({ view: 'codex' })
    byId = { a: {}, b: {} }
    for (const listener of listeners) listener()
    expect(stored('b')).toMatchObject({ view: 'codex' })
    for (const dispose of disposers) dispose()
    byId = { a: {}, b: {}, c: {} }
    for (const listener of [...listeners]) listener()
    expect(stored('c')).toBeUndefined()
  })
})
