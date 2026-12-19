import type { AttachmentBytes } from "@/contexts/system/attachments/domain/definitions/attachments/attachment-bytes.definition"
import { SystemAttachmentError } from "@/contexts/system/attachments/domain/errors"
import { fromBase64 } from "@/contexts/system/attachments/application/attachments/lib/from-base64"
import { importAesKey } from "@/contexts/system/attachments/application/attachments/lib/import-aes-key"
import type { AttachmentKek } from "@/contexts/system/attachments/application/attachments/lib/attachment-kek-registry"
import type { WrappedKeyMaterial } from "@/contexts/system/attachments/application/attachments/lib/attachment-key-material"

/** 包まれた DEK を取り出す。鍵が違えば復号できず、破棄済みならここで失敗する。 */
export async function unwrapDek(
  material: WrappedKeyMaterial,
  kek: AttachmentKek,
): Promise<AttachmentBytes | Error> {
  const wrappingKey = await importAesKey(kek.key, "decrypt")

  try {
    const dek = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(material.wrappedDekIv) },
      wrappingKey,
      fromBase64(material.wrappedDek),
    )

    return new Uint8Array(dek)
  } catch {
    return new SystemAttachmentError(
      "unprocessable",
      "attachment_key_unwrap_failed",
      "添付の鍵を復号できません",
    )
  }
}
