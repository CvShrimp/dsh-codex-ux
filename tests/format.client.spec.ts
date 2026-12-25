import { describe, expect, it } from 'vitest'
import {
  collapseTurnItems, formatDuration, groupLabel, turnLabel,
} from '../src/client/format.ts'
import type { CodexActivityGroup, CodexItem, CodexProseItem } from '../src/client/model.ts'
import { translator } from './fixtures.ts'

describe('format helpers', () => {
  it('formats compact durations in both locales', () => {
    const en = translator('en')
    const zh = translator('zh')
    expect(formatDuration(0, en)).toBe('1s')
    expect(formatDuration(59_400, en)).toBe('59s')
    expect(formatDuration(60_000, en)).toBe('1m')
    expect(formatDuration(61_000, en)).toBe('1m 1s')
    expect(formatDuration(21 * 60_000 + 18_000, en)).toBe('21m 18s')
    expect(formatDuration(3_600_000, en)).toBe('1h')
    expect(formatDuration(3_661_000, en)).toBe('1h 1m')
    expect(formatDuration(125_000, zh)).toBe('2 分 5 秒')
    expect(formatDuration(7_200_000, zh)).toBe('2 小时')
  })

  it('labels worked and working turns, with duration fallbacks', () => {
    const en = translator('en')
    expect(turnLabel({ startedAt: 1_000, endedAt: 62_000 }, false, 0, en)).toBe('Worked for 1m 1s')
    expect(turnLabel({ startedAt: 1_000, endedAt: null }, true, 62_000, en)).toBe('Working for 1m 1s')
    expect(turnLabel({ startedAt: null, endedAt: null }, true, 0, en)).toBe('Working')
    expect(turnLabel({ startedAt: null, endedAt: null }, false, 0, en)).toBe('Worked')
    expect(turnLabel({ startedAt: 1_000, endedAt: null }, false, 0, en)).toBe('Worked for 1s')
  })

  it('selects singular and plural group labels for every category', () => {
    const en = translator('en')
    expect(groupLabel('commands', 1, en)).toBe('Ran 1 command')
    expect(groupLabel('commands', 2, en)).toBe('Ran 2 commands')
    expect(groupLabel('images', 1, en)).toBe('Viewed 1 image')
    expect(groupLabel('images', 14, en)).toBe('Viewed 14 images')
    expect(groupLabel('edits', 1, en)).toBe('Edited 1 file')
    expect(groupLabel('edits', 3, en)).toBe('Edited 3 files')
    expect(groupLabel('tools', 1, en)).toBe('Used 1 tool')
    expect(groupLabel('tools', 2, en)).toBe('Used 2 tools')
    expect(groupLabel('thoughts', 5, en)).toBe('Thought for a while')
    expect(groupLabel('commands', 2, translator('zh'))).toBe('运行了 2 条命令')
  })

  it('keeps only user bubbles, the final prose, and terminal notices when collapsed', () => {
    const prose = (id: string): CodexProseItem => ({
      type: 'prose', id, text: id, images: [], streaming: false, interrupted: false, time: 1,
    })
    const group: CodexActivityGroup = { type: 'group', id: 'g', category: 'commands', items: [] }
    const items: CodexItem[] = [
      { type: 'user', id: 'u', text: 'hi', images: [], files: [], referenceLabels: [], skillNames: [], time: 1 },
      group,
      prose('middle'),
      { type: 'notice', id: 'retry', code: 'retry' },
      { type: 'notice', id: 'error', code: 'turn-error', message: 'boom' },
      { type: 'user', id: 'steer', text: 'steer', images: [], files: [], referenceLabels: [], skillNames: [], time: 2 },
      prose('final'),
    ]
    expect(collapseTurnItems(items).map(item => item.id)).toEqual(['u', 'error', 'steer', 'final'])
  })
})
