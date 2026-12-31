import { writeOwnedBytes } from "@open-base/core/lib/write-owned-bytes"
import { expect, test } from "vitest"

test("専用領域は書き終えた時に解放し、同じバッファの別の範囲は壊さない", async () => {
  const first = Uint8Array.of(1, 2)
  const next = Uint8Array.of(3, 4, 5)
  const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(first)
      controller.enqueue(next.subarray(0, 2))
      controller.enqueue(next.subarray(2))
      controller.close()
    },
  })
  const seen: number[] = []
  let closed = false
  const output = new WritableStream<Uint8Array<ArrayBuffer>>({
    async write(chunk) {
      await Promise.resolve()
      seen.push(...chunk)
    },
    close() {
      closed = true
    },
  })
  await writeOwnedBytes(input, output)
  expect(seen).toEqual([1, 2, 3, 4, 5])
  expect(first.byteLength).toBe(0)
  expect(next.byteLength).toBe(3)
  expect(closed).toBe(true)
  expect(output.locked).toBe(false)
})

test("切り離しに対応しない環境でも最後まで書ける", async () => {
  const bytes = Uint8Array.of(4, 5, 6)
  Object.defineProperty(bytes.buffer, "transfer", { value: undefined })
  const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })
  const seen: number[] = []
  await writeOwnedBytes(
    input,
    new WritableStream({
      write(chunk) {
        seen.push(...chunk)
      },
    }),
  )
  expect(seen).toEqual([4, 5, 6])
  expect(bytes.byteLength).toBe(3)
})

test("読み出しに失敗したら、出力を途中で切り、後始末の失敗で原因を上書きしない", async () => {
  const fault = new Error("read")
  const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.error(fault)
    },
  })
  let aborted: unknown
  const output = new WritableStream<Uint8Array<ArrayBuffer>>({
    abort(cause) {
      aborted = cause
      throw new Error("abort")
    },
  })
  await expect(writeOwnedBytes(input, output)).rejects.toBe(fault)
  expect(aborted).toBe(fault)
  expect(output.locked).toBe(false)
})

test("送信先が切れたら残りの入力を取り消し、書けなかった領域を保持する", async () => {
  const fault = new Error("write")
  const bytes = Uint8Array.of(3, 4)
  let cancelled = false
  const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes)
    },
    cancel() {
      cancelled = true
    },
  })
  const output = new WritableStream<Uint8Array<ArrayBuffer>>({
    write() {
      throw fault
    },
  })
  await expect(writeOwnedBytes(input, output)).rejects.toBe(fault)
  expect(cancelled).toBe(true)
  expect(bytes.byteLength).toBe(2)
  expect(output.locked).toBe(false)
})
