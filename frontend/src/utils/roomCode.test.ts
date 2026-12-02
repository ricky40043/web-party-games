import { describe, expect, it } from 'vitest'
import { isValidRoomCode, parseRoomCode, sanitizeRoomCode } from './roomCode'

describe('roomCode', () => {
  it('sanitize：只留數字、最多 4 碼', () => {
    expect(sanitizeRoomCode('12ab34')).toBe('1234')
    expect(sanitizeRoomCode('  98 76 54 ')).toBe('9876')
    expect(sanitizeRoomCode('abcd')).toBe('')
    expect(sanitizeRoomCode('')).toBe('')
  })

  it('isValidRoomCode：只有剛好 4 碼數字才算', () => {
    expect(isValidRoomCode('0042')).toBe(true)
    expect(isValidRoomCode('123')).toBe(false)
    expect(isValidRoomCode('12345')).toBe(false)
    expect(isValidRoomCode('12a4')).toBe(false)
  })

  it('parse：加入網址、純數字都能取出房號', () => {
    expect(parseRoomCode('https://web-party-games.ricky-nova.com/join/4821')).toBe('4821')
    expect(parseRoomCode('http://127.0.0.1:18082/join/0007?from=qr')).toBe('0007')
    expect(parseRoomCode('https://x.com/join/1234#top')).toBe('1234')
    expect(parseRoomCode(' 5566 ')).toBe('5566')
  })

  it('parse：不是派對房間的內容一律拒絕', () => {
    expect(parseRoomCode('https://example.com')).toBeNull()
    expect(parseRoomCode('https://x.com/join/ABCDEF')).toBeNull()
    expect(parseRoomCode('https://x.com/join/123456')).toBeNull()
    expect(parseRoomCode('https://x.com/join/12')).toBeNull()
    expect(parseRoomCode('hello')).toBeNull()
    expect(parseRoomCode('')).toBeNull()
  })
})
