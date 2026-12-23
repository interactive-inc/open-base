import {
  ATTACHMENT_RECORD_MAGIC,
  ATTACHMENT_RECORD_PREFIX_SIZE,
} from "@open-base/core/system/attachment/lib/attachment-record-format"

/** 元添付を保全する形式を、読取側の実装を使わずに組み立てる。 */
export function toAttachmentRecordBytes(
  attachment: unknown,
  content: Uint8Array,
): Uint8Array<ArrayBuffer> {
  const header = new TextEncoder().encode(JSON.stringify({ version: 1, attachment }))
  const bytes = new Uint8Array(
    ATTACHMENT_RECORD_PREFIX_SIZE + header.byteLength + content.byteLength,
  )
  bytes.set(new TextEncoder().encode(ATTACHMENT_RECORD_MAGIC))
  new DataView(bytes.buffer).setUint32(4, header.byteLength, false)
  bytes.set(header, ATTACHMENT_RECORD_PREFIX_SIZE)
  bytes.set(content, ATTACHMENT_RECORD_PREFIX_SIZE + header.byteLength)
  return bytes
}
