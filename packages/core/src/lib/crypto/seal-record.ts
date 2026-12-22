import type { JsonSealerPort, SealedBinding } from "@open-base/core/lib/crypto/json-sealer"
import { UnavailableError } from "@open-base/core/lib/errors"

/**
 * 記録の値を、平文で残す項目と封筒に分ける。平文の項目はそのまま、残りの項目は `sealed` の封筒に入れる。平文の項目
 * は問い合わせ、制約、triggerが使う項目に限る。
 */
export async function sealRecord(
  sealer: JsonSealerPort,
  value: Readonly<Record<string, unknown>>,
  plain: ReadonlyArray<string>,
  binding: SealedBinding,
): Promise<Record<string, unknown> | UnavailableError> {
  if ("sealed" in value) {
    return new UnavailableError("記録が封筒の名前の項目を持ちます", "sealed_json_value_invalid")
  }
  const kept: Record<string, unknown> = {}
  const secret: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (plain.includes(key)) {
      kept[key] = item
    } else {
      secret[key] = item
    }
  }
  const sealed = await sealer.seal(secret, binding)
  if (sealed instanceof Error) {
    return sealed
  }
  return { ...kept, sealed }
}
