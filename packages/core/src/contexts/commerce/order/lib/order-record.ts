import { z } from "zod"
import { agreementRules } from "@open-base/core/commerce/order/lib/agreement-rules"

/**
 * 受注台帳の一行に保存する記録の形。保存済みの行を読むための約束なので、入力の規則を変えてもこの形は変えない。
 * `expected_revision` は一つ前の版の番号を表す。
 */
export const orderRecordSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  quotation_id: z.uuid(),
  quotation_revision: z.number().int().min(2).max(2147483647),
  application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  confirmation_reference: z.string().trim().min(1).max(300),
  status: z.enum(["confirmed", "cancelled"]),
  reason: z.string().trim().min(1).max(1000),
  agreement: agreementRules.schema,
})

export type OrderRecord = Readonly<z.infer<typeof orderRecordSchema>>
