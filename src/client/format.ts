/** Pure presentation helpers for the Codex-style transcript. */
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CodexKey } from './locales.ts'
import type { ActivityCategory, CodexItem, CodexTurn } from './model.ts'

/** Bound translator for the codex namespace. */
export type CodexTranslate = Translate<CodexKey>

/**
 * Format one elapsed duration as compact hours, minutes, and seconds.
 * @param durationMs - non-negative elapsed milliseconds.
 * @param t - codex namespace translator.
 * @returns localized compact duration such as `21m 18s`.
 */
export function formatDuration(durationMs: number, t: CodexTranslate): string {
  const totalSeconds = Math.max(1, Math.round(Math.max(0, durationMs) / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return minutes > 0
      ? t('duration.hours', { hours, minutes })
      : t('duration.hoursOnly', { hours })
  }
  if (minutes > 0) {
    return seconds > 0
      ? t('duration.minutes', { minutes, seconds })
      : t('duration.minutesOnly', { minutes })
  }
  return t('duration.seconds', { seconds })
}

/**
 * Label the turn-level disclosure with its elapsed or completed duration.
 * @param turn - timing window of the owning turn.
 * @param live - whether the turn is currently running.
 * @param now - current wall-clock milliseconds for a live turn.
 * @param t - codex namespace translator.
 * @returns localized `Worked for …` / `Working for …` label.
 */
export function turnLabel(
  turn: Pick<CodexTurn, 'startedAt' | 'endedAt'>,
  live: boolean,
  now: number,
  t: CodexTranslate,
): string {
  if (turn.startedAt === null) {
    return live ? t('workingUnknown') : t('workedUnknown')
  }
  if (live) {
    return t('workingFor', { duration: formatDuration(now - turn.startedAt, t) })
  }
  const end = turn.endedAt ?? turn.startedAt
  return t('workedFor', { duration: formatDuration(end - turn.startedAt, t) })
}

/**
 * Summary label for one collapsible activity group.
 * @param category - activity category of the group.
 * @param count - visible item count: calls, files, images, or tools.
 * @param t - codex namespace translator.
 * @returns localized group summary.
 */
export function groupLabel(category: ActivityCategory, count: number, t: CodexTranslate): string {
  switch (category) {
    case 'commands':
      return t(count === 1 ? 'group.commands.one' : 'group.commands.other', { count })
    case 'images':
      return t(count === 1 ? 'group.images.one' : 'group.images.other', { count })
    case 'edits':
      return t(count === 1 ? 'group.edits.one' : 'group.edits.other', { count })
    case 'tools':
      return t(count === 1 ? 'group.tools.one' : 'group.tools.other', { count })
    case 'thoughts':
      return t('group.thoughts')
  }
}

/**
 * Keep only what a collapsed turn still needs: user bubbles, the final prose
 * answer, and error/warning notices.
 * @param items - full ordered turn items.
 * @returns items visible while the turn is collapsed.
 */
export function collapseTurnItems(items: readonly CodexItem[]): readonly CodexItem[] {
  let lastProse = -1
  for (let index = 0; index < items.length; index += 1) {
    if (items[index]?.type === 'prose') lastProse = index
  }
  return items.filter((item, index) => (
    item.type === 'user'
    || index === lastProse
    || (item.type === 'notice' && item.code !== 'retry')
  ))
}
