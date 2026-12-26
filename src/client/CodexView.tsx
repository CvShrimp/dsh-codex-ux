/** dsh-codex-ux conversation view: Codex-style transcript over the Chat target. */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { PendingSubmission, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import {
  FileTypeIcon, IconChevronDownOutlineMedium, IconChevronRightOutlineMedium, IconCodeOutlineMedium,
  IconEditOutlineMedium, MarkdownDelegateProvider, MarkdownText, ReferenceIconRegular, fileSizeText,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: the Conversation and Chat slot/standard-prop declarations.
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import type {
  ActivityCategory, CodexActivityGroup, CodexActivityItem, CodexItem, CodexNoticeItem,
  CodexProseItem, CodexTurn, CodexUserItem,
} from './model.ts'
import { buildCodexTranscript } from './model.ts'
import {
  collapseTurnItems, groupLabel, turnLabel, type CodexTranslate,
} from './format.ts'
import css from './CodexView.module.css'

/** Browser-side image loader bound to the current Session. */
export type CodexImageLoader = ((attachment: ImageAttachmentRef) => Promise<string>) & {
  peek?: (attachment: ImageAttachmentRef) => string | undefined
}

/** Apply-world callbacks injected into the Codex view. */
export interface CodexViewInjected {
  readonly loadImage: CodexImageLoader
  readonly openFile: (path: string, options?: { readonly line?: number }) => void
  readonly openExternalLink: (url: string) => void
  readonly loadOlder: () => Promise<void>
}

/** Composed props of the `conversation.view` slot entry. */
export type CodexViewProps =
  PropsRuntime<'conversation.view'> & PropsLocale<'codex'> & InjectFace<CodexViewInjected>

interface MarkdownCopy {
  readonly code: { readonly copyLabel: string; readonly copiedLabel: string }
  readonly footnotes: string
}

function copyLabels(t: CodexTranslate): MarkdownCopy {
  return {
    code: { copyLabel: t('markdown.copy'), copiedLabel: t('markdown.copied') },
    footnotes: t('markdown.footnotes'),
  }
}

function TerminalGlyph() {
  return (
    <svg className={css.glyph} viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.25" stroke="currentColor" strokeWidth="1.3" />
      <path d="M4.6 6.1 6.5 8 4.6 9.9M8.2 10h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ImageGlyph() {
  return (
    <svg className={css.glyph} viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.25" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="5.5" cy="6.4" r="1" fill="currentColor" />
      <path d="m3.6 11 2.8-2.6 2 1.8 1.7-1.5 2.4 2.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ThinkGlyph() {
  return (
    <svg className={css.glyph} viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <path d="M8 2.2a4.3 4.3 0 0 0-4.3 4.3c0 1.2.5 2.2 1.3 3v2.1c0 .6.5 1.1 1.1 1.1h3.8c.6 0 1.1-.5 1.1-1.1V9.5c.8-.8 1.3-1.8 1.3-3A4.3 4.3 0 0 0 8 2.2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M6.5 13.3h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

function categoryGlyph(category: ActivityCategory): ReactNode {
  switch (category) {
    case 'commands':
      return <TerminalGlyph />
    case 'images':
      return <ImageGlyph />
    case 'edits':
      return <IconEditOutlineMedium className={css.glyph} size={14} />
    case 'tools':
      return <IconCodeOutlineMedium className={css.glyph} size={14} />
    case 'thoughts':
      return <ThinkGlyph />
  }
}

function groupCount(group: CodexActivityGroup): number {
  if (group.category !== 'images') return group.items.length
  let images = 0
  for (const item of group.items) images += item.images.length
  return images > 0 ? images : group.items.length
}

function Thumb({
  attachment, loadImage, alt, t, large = false,
}: {
  attachment: ImageAttachmentRef
  loadImage: CodexImageLoader
  alt: string
  t: CodexTranslate
  large?: boolean
}) {
  const [src, setSrc] = useState<string | undefined>(() => loadImage.peek?.(attachment))
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    const cached = loadImage.peek?.(attachment)
    if (cached !== undefined) {
      setSrc(cached)
      setFailed(false)
      return
    }
    setSrc(undefined)
    setFailed(false)
    loadImage(attachment).then(
      (url) => { if (!cancelled) setSrc(url) },
      () => { if (!cancelled) setFailed(true) },
    )
    return () => { cancelled = true }
  }, [attachment, loadImage])
  const className = large ? `${css.thumb} ${css.thumbLarge}` : css.thumb
  if (src !== undefined && !failed) {
    return (
      <span className={className}>
        <img className={css.thumbImage} src={src} alt={alt} loading="lazy" draggable={false} onError={() => { setFailed(true) }} />
      </span>
    )
  }
  return (
    <span className={className}>
      <span className={css.thumbFallback} role="img" aria-label={failed ? t('image.failed') : t('image.pending')}>
        {failed ? t('image.failed') : t('image.pending')}
      </span>
    </span>
  )
}

interface UserTextRange {
  readonly start: number
  readonly end: number
  readonly label: string
  readonly kind: 'session' | 'plain'
  readonly display?: string
}

const SESSION_WIRE_RE = /@\[([^\]\n]+)\]\(dsh-session:[^)\s]+\)/gu
const USER_TOKEN_RE = /(^|\s)(\/[\w-]+(?=\s|$)|@"[^"\n]+"|@[^\s]+)/gu
const TRAILING_PUNCTUATION_RE = /[.,;:!?，。；：！？]+$/u

/**
 * Project the sent user text into inline runs and reference chips.
 * @param text - logged user text, including any session wire form.
 * @param sessionLabels - exact session labels cited by the message.
 * @param slashNames - skills loaded for the message that may decorate `/name`.
 * @returns inline React nodes covering the whole message.
 */
function projectUserText(
  text: string,
  sessionLabels: readonly string[],
  slashNames: readonly string[] = [],
): ReactNode {
  const ranges: UserTextRange[] = []
  SESSION_WIRE_RE.lastIndex = 0
  let wire: RegExpExecArray | null
  while ((wire = SESSION_WIRE_RE.exec(text)) !== null) {
    ranges.push({
      start: wire.index,
      end: wire.index + wire[0].length,
      label: wire[0],
      kind: 'session',
      display: wire[1] ?? '',
    })
  }
  for (const rawLabel of [...new Set(sessionLabels)].sort((a, b) => b.length - a.length)) {
    const label = `@${rawLabel}`
    let start = text.indexOf(label)
    while (start >= 0) {
      ranges.push({ start, end: start + label.length, label, kind: 'session' })
      start = text.indexOf(label, start + label.length)
    }
  }
  USER_TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = USER_TOKEN_RE.exec(text)) !== null) {
    const rawLabel = match[2] ?? ''
    const tokenStart = match.index + (match[1]?.length ?? 0)
    const label = rawLabel.startsWith('@"') ? rawLabel : rawLabel.replace(TRAILING_PUNCTUATION_RE, '')
    if (label.length <= 1) continue
    if (label.startsWith('/') && !slashNames.includes(label.slice(1))) continue
    ranges.push({ start: tokenStart, end: tokenStart + label.length, label, kind: 'plain' })
  }
  ranges.sort((a, b) => (
    a.start - b.start || (a.kind === 'session' ? 0 : 1) - (b.kind === 'session' ? 0 : 1) || b.end - a.end
  ))
  const parts: ReactNode[] = []
  let cursor = 0
  const pushPlain = (from: number, to: number): void => {
    parts.push(<span key={`t${from}`} className={css.plainRun}>{text.slice(from, to)}</span>)
  }
  for (const range of ranges) {
    if (range.start < cursor) continue
    if (range.start > cursor) pushPlain(cursor, range.start)
    const { label, kind } = range
    const referenceKind = kind === 'session'
      ? 'session'
      : label.startsWith('@')
        ? label.replace(/^@"|"$/gu, '').endsWith('/') ? 'folder' : 'file'
        : undefined
    const displayLabel = range.display ?? (
      referenceKind === undefined
        ? label
        : referenceKind === 'session'
          ? label.slice(1)
          : label.slice(1).replace(/^"|"$/gu, '').split(/[\\/]/u).filter(Boolean).at(-1) ?? label.slice(1)
    )
    parts.push(
      <span
        key={range.start}
        className={referenceKind === undefined ? `${css.refChip} ${css.slashChip}` : css.refChip}
        data-ref-chip={referenceKind ?? 'skill'}
        title={label}
      >
        {referenceKind !== undefined && <ReferenceIconRegular kind={referenceKind} size={16} className={css.refIcon} />}
        {displayLabel}
      </span>,
    )
    cursor = range.end
  }
  if (parts.length === 0) return <span className={css.plainRun}>{text}</span>
  if (cursor < text.length) pushPlain(cursor, text.length)
  return <>{parts}</>
}

function UserBubble({
  item, loadImage, t,
}: {
  item: CodexUserItem
  loadImage: CodexImageLoader
  t: CodexTranslate
}) {
  return (
    <div className={css.userRow}>
      {item.images.length > 0 && (
        <div className={css.userImages}>
          {item.images.map((attachment, index) => (
            <Thumb key={`${item.id}:image:${index}`} attachment={attachment} loadImage={loadImage} alt={t('image.alt')} t={t} />
          ))}
        </div>
      )}
      {item.files.length > 0 && (
        <div className={css.userFiles}>
          {item.files.map((file, index) => (
            <span key={`${item.id}:file:${index}`} className={css.fileChip} title={file.name}>
              <FileTypeIcon path={file.name} className={css.fileIcon} />
              <span className={css.fileName}>{file.name}</span>
              {file.bytes !== undefined && <span className={css.fileMeta}>{fileSizeText(file.bytes)}</span>}
            </span>
          ))}
        </div>
      )}
      {item.text !== '' && (
        <div className={css.bubble}>{projectUserText(item.text, item.referenceLabels, item.skillNames)}</div>
      )}
    </div>
  )
}

function PendingEcho({ submission, t }: { submission: PendingSubmission; t: CodexTranslate }) {
  const images = submission.attachments.filter(attachment => attachment.type === 'image')
  const files = submission.attachments.filter(attachment => attachment.type === 'file')
  return (
    <div className={css.userRow} data-pending-submission="">
      {images.length > 0 && (
        <div className={css.userImages}>
          {images.map((attachment, index) => (
            <span key={`${submission.requestId}:image:${index}`} className={css.thumb}>
              <img className={css.thumbImage} src={attachment.value.previewUrl} alt={attachment.value.name ?? t('image.alt')} draggable={false} />
            </span>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className={css.userFiles}>
          {files.map((attachment, index) => (
            <span key={`${submission.requestId}:file:${index}`} className={css.fileChip} title={attachment.value.name}>
              <FileTypeIcon path={attachment.value.name} className={css.fileIcon} />
              <span className={css.fileName}>{attachment.value.name}</span>
            </span>
          ))}
        </div>
      )}
      {submission.text !== '' && <div className={css.bubble}>{projectUserText(submission.text, [])}</div>}
    </div>
  )
}

function Prose({
  item, loadImage, t,
}: {
  item: CodexProseItem
  loadImage: CodexImageLoader
  t: CodexTranslate
}) {
  const labels = useMemo(() => copyLabels(t), [t])
  return (
    <div className={css.prose} data-streaming={item.streaming || undefined} data-interrupted={item.interrupted || undefined}>
      {item.text !== '' && (
        <MarkdownText text={item.text} streaming={item.streaming} labels={labels} />
      )}
      {item.images.length > 0 && (
        <div className={css.proseImages}>
          {item.images.map((attachment, index) => (
            <Thumb key={`${item.id}:image:${index}`} attachment={attachment} loadImage={loadImage} alt={t('image.alt')} t={t} large />
          ))}
        </div>
      )}
    </div>
  )
}

function ActivityRow({
  item, category, t,
}: {
  item: CodexActivityItem
  category: ActivityCategory
  t: CodexTranslate
}) {
  const prefix = category === 'commands'
    ? t('row.ran')
    : category === 'edits'
      ? t('row.edited')
      : item.name !== '' ? item.name : t('row.used')
  const glyph = category === 'commands'
    ? <TerminalGlyph />
    : category === 'edits'
      ? <IconEditOutlineMedium className={css.glyph} size={14} />
      : <IconCodeOutlineMedium className={css.glyph} size={14} />
  return (
    <li className={css.row} data-status={item.status} title={item.label}>
      <span className={css.rowGlyph}>{glyph}</span>
      <span className={css.rowContent}>
        <span className={css.rowLine}>
          <span className={css.rowPrefix}>{prefix}</span>
          <span className={css.rowLabel}>{item.label}</span>
        </span>
        {item.detail !== undefined && <span className={css.rowDetail}>{item.detail}</span>}
      </span>
      {item.status === 'running' && <span className={css.rowRunning}>{t('row.running')}</span>}
    </li>
  )
}

function ImagesGroup({
  group, loadImage, t,
}: {
  group: CodexActivityGroup
  loadImage: CodexImageLoader
  t: CodexTranslate
}) {
  const tiles: ReactNode[] = []
  const failed: ReactNode[] = []
  for (const item of group.items) {
    if (item.images.length === 0) {
      if (item.status === 'running') {
        tiles.push(
          <span key={`${item.key}:pending`} className={css.thumb}>
            <span className={css.thumbFallback} role="img" aria-label={t('image.pending')}>{t('image.pending')}</span>
          </span>,
        )
      }
      if (item.detail !== undefined) {
        failed.push(<li key={`${item.key}:error`} className={css.row} data-status="error"><span className={css.rowContent}><span className={css.rowDetail}>{item.label}: {item.detail}</span></span></li>)
      }
      continue
    }
    item.images.forEach((attachment, index) => {
      tiles.push(<Thumb key={`${item.key}:image:${index}`} attachment={attachment} loadImage={loadImage} alt={t('image.alt')} t={t} />)
    })
  }
  return (
    <>
      <div className={css.gallery}>{tiles}</div>
      {failed.length > 0 && <ul className={css.rows}>{failed}</ul>}
    </>
  )
}

function ActivityGroupView({
  group, loadImage, t,
}: {
  group: CodexActivityGroup
  loadImage: CodexImageLoader
  t: CodexTranslate
}) {
  const [override, setOverride] = useState<boolean | undefined>(undefined)
  const open = override ?? group.category !== 'thoughts'
  const count = groupCount(group)
  return (
    <div className={css.group} data-category={group.category}>
      <button
        type="button"
        className={css.groupHeader}
        aria-expanded={open}
        onClick={() => { setOverride(!open) }}
      >
        <span className={css.groupGlyph}>{categoryGlyph(group.category)}</span>
        <span className={css.groupLabel}>{groupLabel(group.category, count, t)}</span>
        {open
          ? <IconChevronDownOutlineMedium className={css.chevron} size={14} />
          : <IconChevronRightOutlineMedium className={css.chevron} size={14} />}
      </button>
      {open && (
        group.category === 'images'
          ? <div className={css.groupBody}><ImagesGroup group={group} loadImage={loadImage} t={t} /></div>
          : group.category === 'thoughts'
            ? (
              <div className={css.groupBody}>
                <div className={css.thoughts}>
                  {group.items.map(item => <p key={item.key} className={css.thought}>{item.label}</p>)}
                </div>
              </div>
            )
            : (
              <div className={css.groupBody}>
                <ul className={css.rows}>
                  {group.items.map(item => <ActivityRow key={item.key} item={item} category={group.category} t={t} />)}
                </ul>
              </div>
            )
      )}
    </div>
  )
}

function NoticeView({ item, t }: { item: CodexNoticeItem; t: CodexTranslate }) {
  if (item.code === 'turn-error') {
    return (
      <div className={css.notice} data-tone="error" role="status">
        <span>{t('notice.turnError')}</span>
        {item.message !== undefined && <span className={css.noticeDetail}>{item.message}</span>}
      </div>
    )
  }
  if (item.code === 'turn-max-tokens') {
    return <div className={css.notice} data-tone="warning" role="status">{t('notice.maxTokens')}</div>
  }
  const key = item.retryState === 'started'
    ? 'notice.retry.started'
    : item.retryState === 'cancelled'
      ? 'notice.retry.cancelled'
      : item.retryState === 'scheduled'
        ? 'notice.retry.scheduled'
        : 'notice.retry'
  return <div className={css.notice} role="status">{t(key)}</div>
}

function WorkedHeader({
  turn, live, collapsed, onToggle, t,
}: {
  turn: CodexTurn
  live: boolean
  collapsed: boolean
  onToggle: () => void
  t: CodexTranslate
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!live) return
    setNow(Date.now())
    const timer = window.setInterval(() => { setNow(Date.now()) }, 1000)
    return () => { window.clearInterval(timer) }
  }, [live, turn.startedAt])
  return (
    <button
      type="button"
      className={css.worked}
      data-live={live || undefined}
      aria-expanded={!collapsed}
      onClick={onToggle}
    >
      <span>{turnLabel(turn, live, now, t)}</span>
      {collapsed
        ? <IconChevronRightOutlineMedium className={css.chevron} size={14} />
        : <IconChevronDownOutlineMedium className={css.chevron} size={14} />}
    </button>
  )
}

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
          <IconEditOutlineMedium size={14} />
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

function TurnSection({
  turn, live, loadImage, openFile, t,
}: {
  turn: CodexTurn
  live: boolean
  loadImage: CodexImageLoader
  openFile: CodexViewInjected['openFile']
  t: CodexTranslate
}) {
  const collapsible = turn.index !== null
  const [override, setOverride] = useState<{ readonly live: boolean; readonly open: boolean } | undefined>(undefined)
  useEffect(() => {
    setOverride(previous => (previous !== undefined && previous.live !== live ? undefined : previous))
  }, [live])
  const current = override !== undefined && override.live === live ? override : undefined
  const open = !collapsible || (current?.open ?? live)
  const items = collapsible && !open ? collapseTurnItems(turn.items) : turn.items
  let lead = 0
  while (lead < items.length && items[lead]?.type === 'user') lead += 1
  const renderItem = (item: CodexItem): ReactNode => {
    switch (item.type) {
      case 'user':
        return <UserBubble key={item.id} item={item} loadImage={loadImage} t={t} />
      case 'prose':
        return <Prose key={item.id} item={item} loadImage={loadImage} t={t} />
      case 'group':
        return <ActivityGroupView key={item.id} group={item} loadImage={loadImage} t={t} />
      case 'notice':
        return <NoticeView key={item.id} item={item} t={t} />
    }
  }
  return (
    <section className={css.turn} data-codex-turn={turn.index ?? 'session'}>
      <EditedFilesCard files={turn.editedFiles} openFile={openFile} t={t} />
      {items.slice(0, lead).map(renderItem)}
      {collapsible && (
        <WorkedHeader
          turn={turn}
          live={live}
          collapsed={!open}
          onToggle={() => { setOverride({ live, open: !open }) }}
          t={t}
        />
      )}
      {items.slice(lead).map(renderItem)}
    </section>
  )
}

function collectObservedIds(snapshot: import('@deepseek-ai/dsh-client-ui-chat/client').ChatSnapshot): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const key of snapshot.order) {
    const node = snapshot.nodes.get(key)
    if (node === undefined || (node.kind !== 'user' && node.kind !== 'steering')) continue
    const source = (node.data as { readonly source?: unknown }).source as { readonly kind?: unknown; readonly rpcId?: unknown } | undefined
    if (source?.kind === 'user' && typeof source.rpcId === 'string') ids.add(source.rpcId)
  }
  return ids
}

/** The dsh-codex-ux `conversation.view` entry. */
export const CodexView = memo(function CodexView({
  useChat, useSession, loadImage, openFile, openExternalLink, loadOlder, t,
}: CodexViewProps): ReactNode {
  const snapshot = useChat((state: ChatSnapshot) => state)
  const turns = useMemo(() => buildCodexTranscript(snapshot), [snapshot])
  const openState = useSession((state: SessionSnapshot) => state.openState)
  const openError = useSession((state: SessionSnapshot) => state.openError)
  const hasMore = useSession((state: SessionSnapshot) => state.hasMore)
  const loadingOlder = useSession((state: SessionSnapshot) => state.loadingOlder)
  const sessionRunning = useSession((state: SessionSnapshot) => state.running)
  const pendingSubmissions = useSession((state: SessionSnapshot) => state.pendingSubmissions)
  const pending = useMemo(() => {
    const observed = collectObservedIds(snapshot)
    return pendingSubmissions.filter((submission: PendingSubmission) => (
      submission.placement !== 'queued' && !observed.has(String(submission.requestId))
    ))
  }, [pendingSubmissions, snapshot])
  const rootRef = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)

  useEffect(() => {
    const root = rootRef.current
    const scroller = root?.closest<HTMLElement>('[data-conversation-scroll]') ?? null
    if (scroller === null) return
    const onScroll = (): void => {
      const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
      pinned.current = distance <= 48
    }
    scroller.scrollTop = scroller.scrollHeight
    pinned.current = true
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => { scroller.removeEventListener('scroll', onScroll) }
  }, [])
  useEffect(() => {
    const root = rootRef.current
    const scroller = root?.closest<HTMLElement>('[data-conversation-scroll]') ?? null
    if (scroller === null || !pinned.current) return
    const frame = requestAnimationFrame(() => { scroller.scrollTop = scroller.scrollHeight })
    return () => { cancelAnimationFrame(frame) }
  }, [snapshot, pendingSubmissions])

  const lastIndex = turns.length - 1
  return (
    <div ref={rootRef} className={css.root} data-codex-view="">
      <div className={css.frame}>
        <div className={css.column}>
          {openState === 'loading' && <div className={css.hint}>{t('history.loading')}</div>}
          {openState === 'error' && openError !== null && (
            <div className={css.error} role="alert">{t('history.error', { message: openError.message })}</div>
          )}
          {hasMore && (
            <div className={css.older}>
              <button type="button" disabled={loadingOlder} onClick={() => { void loadOlder() }}>
                {loadingOlder ? t('history.loadingOlder') : t('history.loadOlder')}
              </button>
            </div>
          )}
          <MarkdownDelegateProvider openExternalLink={openExternalLink} openFile={openFile}>
            {turns.map((turn, index) => (
              <TurnSection
                key={turn.index === null ? 'session' : `turn:${turn.index}`}
                turn={turn}
                live={turn.running || (sessionRunning && index === lastIndex && turn.endedAt === null)}
                loadImage={loadImage}
                openFile={openFile}
                t={t}
              />
            ))}
          </MarkdownDelegateProvider>
          {pending.map((submission: PendingSubmission) => (
            <PendingEcho key={String(submission.requestId)} submission={submission} t={t} />
          ))}
        </div>
      </div>
    </div>
  )
})
