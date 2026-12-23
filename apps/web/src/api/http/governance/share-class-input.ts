import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 株式の数の上限。JSONの整数として誤差なく扱える範囲に収める。 */
const MAX_SHARES = 1_000_000_000_000

/**
 * 株式の種類の版。名前と、その種類の発行済みの株式の総数を、有効日とともに会社の設定として持つ。有効日は前の版より
 * 前にしない。種類株式を発行しない会社も、普通株式を一つの種類として登録する。
 */
export const shareClassInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  name: text(100),
  /** 有効日の時点で、その種類の発行済みの株式の総数。異動の後の持株の合計と一致させる。 */
  issued_shares: z.number().int().min(0).max(MAX_SHARES),
  effective_on: date,
  reason: text(1000),
})
