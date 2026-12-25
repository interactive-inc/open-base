import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

/**
 * 同じ元の並びから、いつも同じUUID（版8）を作る。二つの要求が同時に同じ記録を作ろうとしたときも、途中で止まった手続きを
 * やり直すときも、識別子が同じになり、記録は一つだけ残る。並びの先頭は記録の種類にして、違う種類の記録と重ねない。
 * `taken` にある識別子は避け、同じ元から作る次のUUIDを返す。
 */
export async function toDerivedUuid(
  parts: readonly string[],
  taken: readonly string[] = [],
): Promise<string> {
  for (let number = 0; ; number += 1) {
    const hex = await toSha256Hex(JSON.stringify([...parts, number]))
    const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`

    if (!taken.includes(id)) {
      return id
    }
  }
}
