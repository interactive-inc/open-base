import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-bytes.definition"

/** 用途を限定した AES-GCM 鍵として取り込む。 */
export function importAesKey(
  raw: AttachmentBytes,
  usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [usage])
}
