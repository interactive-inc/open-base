import { AttachmentPartsValue } from "@open-base/core/attachment/attachment/domain/values/attachment-parts.value"
import { expect, test } from "vitest"

test("先頭を0バイト目とし、空の添付にも送信位置を一つ返す", () => {
  const parts = new AttachmentPartsValue({ byteSize: 0, partByteSize: 4 })
  expect(parts.count).toBe(1)
  expect(parts.range(1)).toEqual({ offset: 0, length: 0 })
  expect(parts.range(2)).toBeNull()
  expect(Object.isFrozen(parts)).toBe(true)
})

test("最後の部分まで隙間も重複もなく、割り切れるときに空の部分を足さない", () => {
  for (const size of [1, 3, 4, 5, 8, 9, 99]) {
    const parts = new AttachmentPartsValue({ byteSize: size, partByteSize: 4 })
    let offset = 0
    for (let number = 1; number <= parts.count; number++) {
      const range = parts.range(number)
      expect(range).toEqual({ offset, length: Math.min(4, size - offset) })
      expect(range?.length).toBeGreaterThan(0)
      offset += range?.length ?? 0
    }
    expect(offset).toBe(size)
    expect(parts.range(parts.count + 1)).toBeNull()
  }
})

test("負のサイズ、小数、安全に表せない数、ゼロでの分割を拒む", () => {
  for (const size of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => new AttachmentPartsValue({ byteSize: size, partByteSize: 3 })).toThrow(RangeError)
    expect(() => new AttachmentPartsValue({ byteSize: 3, partByteSize: size })).toThrow(RangeError)
  }
  expect(() => new AttachmentPartsValue({ byteSize: 5, partByteSize: 0 })).toThrow(RangeError)
  const parts = new AttachmentPartsValue({ byteSize: 9, partByteSize: 3 })
  for (const number of [-1, 0, 1.5, 4, NaN, Infinity]) {
    expect(parts.range(number)).toBeNull()
  }
})

test("受信した順序、重複、途中の抜けが後の番号に影響しない", () => {
  const parts = new AttachmentPartsValue({ byteSize: 15, partByteSize: 4 })
  const receipts = Object.freeze([4, 1, 3, 3].map((partNumber) => Object.freeze({ partNumber })))
  expect([...parts.missing(receipts)]).toEqual([2])
  expect([...parts.missing([{ partNumber: 2 }, { partNumber: 4 }])]).toEqual([1, 3])
  expect([...parts.missing([])]).toEqual([1, 2, 3, 4])
  expect([...parts.missing([...receipts, { partNumber: 2 }])]).toEqual([])
})

test("受信済みの組み合わせを全て照合する", () => {
  const parts = new AttachmentPartsValue({ byteSize: 16, partByteSize: 2 })
  const numbers = Array.from({ length: 8 }, (_, i) => i + 1)
  for (let mask = 0; mask < 256; mask++) {
    const received = numbers.filter((_, i) => (mask & (1 << i)) !== 0)
    const receipts = received.map((partNumber) => ({ partNumber })).reverse()
    expect([...parts.missing(receipts)]).toEqual(numbers.filter((n) => !received.includes(n)))
  }
})

test("大きな添付も必要な番号まで計算する", () => {
  const size = Number.MAX_SAFE_INTEGER
  const parts = new AttachmentPartsValue({ byteSize: size, partByteSize: 2 })
  expect(parts.range(parts.count)).toEqual({ offset: size - 1, length: 1 })
  const missing = parts.missing([{ partNumber: 1 }])
  expect(missing.next().value).toBe(2)
  expect(missing.next().value).toBe(3)
})
