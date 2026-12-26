/**
 * Default-view policy: sessions that never stored a Conversation view choice
 * open the dsh-codex-ux view. Explicit choices (Chat, Trajectory, …) stay intact.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
// Type-only: the Context.sessions merge.
import type {} from '@deepseek-ai/dsh-api-session-controller/client'

/** View id registered by dsh-codex-ux in `conversation.view`. */
export const CODEX_VIEW_ID = 'codex'

/** localStorage key prefix shared with ui-conversation's per-session store. */
const PREFERENCE_PREFIX = 'dsh.conversation'

/** DSH 0.3 persisted draft snapshot with no text, references, quotes, or command. */
function emptyDraft(): { readonly text: string; readonly references: readonly unknown[] } {
  return { text: '', references: [] }
}

/** Keep DSH 0.3 structured drafts and legacy plain-string drafts intact. */
function preservedDraft(value: unknown): unknown {
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value
  return emptyDraft()
}

function storedObject(raw: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined
    return parsed as Record<string, unknown>
  } catch {
    return undefined
  }
}

/**
 * Give a session the dsh-codex-ux view when it has no stored view preference.
 * Existing explicit choices, drafts, and corrupt values are left untouched.
 * @param sessionId - Session owning the preference entry.
 * @param viewId - view id to select when none is stored.
 * @returns whether this call wrote the preference.
 */
export function ensureCodexViewPreference(sessionId: SessionId, viewId: string): boolean {
  if (typeof localStorage === 'undefined') return false
  const key = `${PREFERENCE_PREFIX}.${sessionId}`
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) {
      localStorage.setItem(key, JSON.stringify({ draft: emptyDraft(), view: viewId, viewRequest: null }))
      return true
    }
    const stored = storedObject(raw)
    if (stored === undefined || (stored.view !== undefined && stored.view !== null)) return false
    localStorage.setItem(key, JSON.stringify({
      ...stored,
      draft: preservedDraft(stored.draft),
      view: viewId,
      viewRequest: null,
    }))
    return true
  } catch {
    // Storage may be disabled or full; the shell's Chat fallback stays usable.
    return false
  }
}

/**
 * Install the default-view policy and run it for the current Session roster.
 * The returned effect also follows later Sessions entering the roster.
 * @param ctx - client root context with the Session list store.
 */
export function installDefaultViewPolicy(ctx: Context): void {
  const prefer = (): void => {
    const byId = ctx.sessions.list.getSnapshot().byId
    for (const id of Object.keys(byId)) {
      ensureCodexViewPreference(id as SessionId, CODEX_VIEW_ID)
    }
  }
  prefer()
  ctx.effect(() => ctx.sessions.list.subscribe(prefer), 'dsh-codex-ux: default view preference')
}
