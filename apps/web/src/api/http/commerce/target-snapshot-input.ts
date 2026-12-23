import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(1).max(2147483647)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 見込みの写しを取る指示。写す目標の最新の版を指定し、古い版を前提にした写しは競合として拒否する。 */
export const targetSnapshotInputSchema = z.strictObject({
  id: id,
  target_id: id,
  target_revision: revision,
  reason: reason,
})
