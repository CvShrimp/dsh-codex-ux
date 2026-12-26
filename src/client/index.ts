/**
 * dsh-codex-ux browser plugin: registers the Codex-style Conversation view and
 * makes it the default for sessions without an explicit view preference.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { fileAddressFor } from '@deepseek-ai/dsh-util-workspace-path'
// Type-only: Context merges and slot declarations used by apply.
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { CodexView, type CodexImageLoader, type CodexViewInjected } from './CodexView.tsx'
import { CODEX_VIEW_ID, installDefaultViewPolicy } from './default-view.ts'
import { en, NS, zh } from './locales.ts'

export type { CodexKey } from './locales.ts'
export type { CodexViewInjected } from './CodexView.tsx'
export { ensureCodexViewPreference, CODEX_VIEW_ID } from './default-view.ts'

/** Cordis plugin name. */
export const name = 'dsh-codex-ux'

/** Required client services: slots, session bindings, image URLs, copy, and the right Sidebar. */
export const inject = ['slots', 'sessions', 'uiConversation', 'locale', 'sidebarRight']

/**
 * Client plugin body: register dictionaries, the default-view policy, and the
 * `codex` entry in the Conversation view ring.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-codex-ux: dictionaries')
  const t = ctx.locale.bind(NS)
  installDefaultViewPolicy(ctx)
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: CODEX_VIEW_ID,
    order: 1,
    locale: NS,
    label: () => t('view.label'),
    inject: (sessionId: SessionId): CodexViewInjected => {
      const binding = ctx.sessions.binding(sessionId)
      if (binding === undefined) throw new Error(`dsh-codex-ux: unknown session "${sessionId}"`)
      const loadImage: CodexImageLoader = Object.assign(
        (attachment: ImageAttachmentRef) => ctx.uiConversation.imageUrl(sessionId, attachment),
        { peek: (attachment: ImageAttachmentRef) => ctx.uiConversation.peekImageUrl(sessionId, attachment) },
      )
      return {
        loadImage,
        openFile: (path) => {
          const cwd = ctx.sessions.list.getSnapshot().byId[sessionId]?.cwd
          ctx.sidebarRight.openResource(fileAddressFor(sessionId, cwd, path))
        },
        openExternalLink: (url) => {
          window.open(url, '_blank', 'noopener,noreferrer')
        },
        loadOlder: async () => { await binding.session.loadOlder() },
      }
    },
  }, CodexView))
}
