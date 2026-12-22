import type { JsonSealerPort, SealedBinding } from "@open-base/core/lib/crypto/json-sealer"
import { UnavailableError } from "@open-base/core/lib/errors"

/**
 * `sealRecord` で保存した値を開き、平文の項目と封筒の中の項目を一つの値に戻す。平文の項目と封筒の中の項目が重なれば、
 * 書き換えられたとして失敗を返す。
 */
export async function openRecord(
  sealer: JsonSealerPort,
  stored: unknown,
  binding: SealedBinding,
): Promise<Record<string, unknown> | UnavailableError> {
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) {
    return new UnavailableError("暗号化した記録の形が不正です", "sealed_json_envelope_invalid")
  }
  const { sealed, ...kept } = stored as Record<string, unknown>
  const secret = await sealer.open(sealed, binding)
  if (secret instanceof Error) {
    return secret instanceof UnavailableError
      ? secret
      : new UnavailableError("暗号化した値を開けません", "sealed_json_open_failed")
  }
  if (typeof secret !== "object" || secret === null || Array.isArray(secret)) {
    return new UnavailableError("暗号化した記録の形が不正です", "sealed_json_envelope_invalid")
  }
  for (const key of Object.keys(secret)) {
    if (key in kept) {
      return new UnavailableError("暗号化した記録の形が不正です", "sealed_json_envelope_invalid")
    }
  }
  return { ...kept, ...(secret as Record<string, unknown>) }
}
