import type { JsonSealerPort, SealedBinding } from "@open-base/core/lib/crypto/json-sealer"
import { envelopeKeyId } from "@open-base/core/lib/crypto/envelope-key-id"
import type { SealedEnvelope } from "@open-base/core/lib/crypto/sealed-envelope"
import { UnavailableError } from "@open-base/core/lib/errors"

/**
 * 封筒を今の鍵で暗号化し直す。古い封筒を開き、同じ値を同じ結び付け先で今の鍵で暗号化し、新しい封筒も開いて、二つの
 * 値が同じであることを確かめてから新しい封筒を返す。今の鍵の識別子が古い封筒の識別子より大きくなければ断る。鍵の
 * 識別子を下げず、同じ識別子のまま暗号文だけを替えないため。データベースは封筒を開けないので、中身が同じことはここで
 * 確かめる。
 */
export async function resealEnvelope(
  sealer: JsonSealerPort,
  envelope: unknown,
  binding: SealedBinding,
): Promise<SealedEnvelope | UnavailableError> {
  const from = envelopeKeyId(envelope)
  if (from === null) {
    return new UnavailableError("暗号化した値の形が不正です", "sealed_json_envelope_invalid")
  }
  const value = await sealer.open(envelope, binding)
  if (value instanceof Error) {
    return value instanceof UnavailableError
      ? value
      : new UnavailableError("暗号化した値を開けません", "sealed_json_open_failed")
  }
  const next = await sealer.seal(value, binding)
  if (next instanceof Error) {
    return next
  }
  if (next.kid <= from) {
    return new UnavailableError(
      "暗号化し直す鍵の識別子が元の鍵より大きくありません",
      "sealed_json_key_not_newer",
    )
  }
  const reopened = await sealer.open(next, binding)
  if (reopened instanceof Error || JSON.stringify(reopened) !== JSON.stringify(value)) {
    return new UnavailableError(
      "暗号化し直した値が元の値と一致しません",
      "sealed_json_reseal_mismatch",
    )
  }
  return next
}
