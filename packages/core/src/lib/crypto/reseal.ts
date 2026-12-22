/** 一度に暗号化し直す行の上限。一行につき確かめる文と更新する文の二つをバッチに並べる。 */
export const RESEAL_BATCH_LIMIT = 50

/** 監査に残す一度の暗号化し直し。鍵の識別子と行の数だけを持つ。 */
export type ResealSummary = Readonly<{ fromKeyId: number; toKeyId: number; rows: number }>

export type ResealResult = Readonly<{
  fromKeyId: number
  /** 暗号化し直した鍵の識別子。暗号化し直す行が無ければ null。 */
  toKeyId: number | null
  resealed: ReadonlyArray<Readonly<{ table: string; rows: number }>>
  /** 暗号化し直した後に、まだ元の鍵の識別子を使う行の数。 */
  remaining: number
}>

/** 暗号化し直す入力。元の鍵の識別子は1以上の整数、一度の行の数は1から `RESEAL_BATCH_LIMIT` まで。 */
export function isResealInput(input: Readonly<{ fromKeyId: number; limit: number }>) {
  return (
    Number.isSafeInteger(input.fromKeyId) &&
    input.fromKeyId >= 1 &&
    input.fromKeyId <= 2147483647 &&
    Number.isSafeInteger(input.limit) &&
    input.limit >= 1 &&
    input.limit <= RESEAL_BATCH_LIMIT
  )
}
