import { describe, expect, it } from 'vitest'
import { en, zh, type CodexKey } from '../src/client/locales.ts'

function placeholders(value: string): readonly string[] {
  return [...value.matchAll(/\{(\w+)\}/gu)].map(match => match[1] as string).sort()
}

describe('codex dictionaries', () => {
  it('has the same non-empty keys and placeholder sets in both languages', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    for (const key of Object.keys(zh) as CodexKey[]) {
      expect(zh[key].trim()).not.toBe('')
      expect(en[key].trim()).not.toBe('')
      expect(placeholders(en[key])).toEqual(placeholders(zh[key]))
    }
  })
})
