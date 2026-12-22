import { open } from "node:fs/promises"
import { InputError } from "@/lib/errors"

const MAX_JSON_BYTES = 64 * 1024

export async function readJsonObjectFile(path: string): Promise<Record<string, unknown>> {
  let bytes: Uint8Array
  try {
    const handle = await open(path, "r")
    try {
      const buffer = Buffer.alloc(MAX_JSON_BYTES + 1)
      let size = 0
      while (size < buffer.length) {
        const { bytesRead } = await handle.read(buffer, size, buffer.length - size)
        if (!bytesRead) {
          break
        }
        size += bytesRead
      }
      bytes = buffer.subarray(0, size)
    } finally {
      await handle.close()
    }
  } catch {
    throw new InputError("JSON入力ファイルを読み取れませんでした")
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_JSON_BYTES) {
    throw new InputError("JSON入力ファイルのサイズが不正です")
  }
  try {
    const value: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes),
    )
    if (value === null || Array.isArray(value) || typeof value !== "object") {
      throw new Error("not an object")
    }
    return value as Record<string, unknown>
  } catch {
    throw new InputError("JSON入力ファイルはUTF-8のJSON objectである必要があります")
  }
}
