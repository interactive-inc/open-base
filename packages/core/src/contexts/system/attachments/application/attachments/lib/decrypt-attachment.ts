import type { AttachmentBytes } from "@/contexts/system/attachments/domain/definitions/attachments/attachment-bytes.definition"
import { SystemAttachmentError } from "@/contexts/system/attachments/domain/errors"
import { fromBase64 } from "@/contexts/system/attachments/application/attachments/lib/from-base64"
import { importAesKey } from "@/contexts/system/attachments/application/attachments/lib/import-aes-key"
import { unwrapDek } from "@/contexts/system/attachments/application/attachments/lib/unwrap-dek"
import type { AttachmentKek } from "@/contexts/system/attachments/application/attachments/lib/attachment-kek-registry"
import type { WrappedKeyMaterial } from "@/contexts/system/attachments/application/attachments/lib/attachment-key-material"

/** 暗号文を復号する。鍵破棄済み（wrappedDek が無い）ものはここへ来る前に拒否する。 */
export async function decryptAttachment(
  ciphertext: AttachmentBytes,
  material: WrappedKeyMaterial & Readonly<{ contentIv: string }>,
  kek: AttachmentKek,
): Promise<AttachmentBytes | Error> {
  const dek = await unwrapDek(material, kek)

  if (dek instanceof Error) return dek

  const contentKey = await importAesKey(dek, "decrypt")

  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(material.contentIv) },
      contentKey,
      ciphertext,
    )

    return new Uint8Array(plaintext)
  } catch {
    return new SystemAttachmentError(
      "unprocessable",
      "attachment_decrypt_failed",
      "添付を復号できません",
    )
  }
}
