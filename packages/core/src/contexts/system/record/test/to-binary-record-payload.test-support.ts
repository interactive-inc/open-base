import {
  RECORD_BINARY_MAGIC,
  RECORD_BINARY_PREFIX_SIZE,
} from "@open-base/core/system/attachment/lib/record-payload-format"

/** 保全本文のbinary形式を、読取側の実装を使わずに組み立てる。 */
export function toBinaryRecordPayload(
  source: unknown,
  content: Uint8Array,
): Uint8Array<ArrayBuffer> {
  const header = new TextEncoder().encode(
    JSON.stringify({ version: 2, source, contentByteLength: content.byteLength }),
  )
  const bytes = new Uint8Array(RECORD_BINARY_PREFIX_SIZE + header.byteLength + content.byteLength)
  bytes.set(new TextEncoder().encode(RECORD_BINARY_MAGIC))
  new DataView(bytes.buffer).setUint32(4, header.byteLength, false)
  bytes.set(header, RECORD_BINARY_PREFIX_SIZE)
  bytes.set(content, RECORD_BINARY_PREFIX_SIZE + header.byteLength)
  return bytes
}
