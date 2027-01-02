import { AssetChangeValue } from "@open-base/core/asset/equipment/domain/values/asset-change.value"
import { z } from "zod"

export const assetInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    tag: z.string().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),
    kind: z.enum(["equipment", "facility"]),
    name: z.string().trim().min(1).max(200),
    /** 置き場所。決まっていないか、分からなければ null。 */
    location: z.string().trim().min(1).max(200).nullable(),
    action: z.enum([
      "register",
      "amend",
      "inspect",
      "lend",
      "return",
      "repair",
      "restore",
      "retire",
    ]),
    holder_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    /** 貸与（lend）で返す日。会社の今日以降。返す日を決めない貸与と、ほかの版では null。 */
    due_on: z.iso.date().nullable(),
    /** 点検（inspect）で確かめた日と結果。現物があった（present）、壊れていた（damaged）、無かった（missing）。 */
    inspection: z
      .strictObject({
        on: z.iso.date(),
        result: z.enum(["present", "damaged", "missing"]),
        note: z.string().trim().min(1).nullable(),
      })
      .optional(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .refine(
    AssetChangeValue.isConsistent,
    "an inspect needs an inspection, and other actions have none",
  )
