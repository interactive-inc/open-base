import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const reason = z.string().trim().min(1).max(3000)

const channel = z.enum(["email", "phone", "form", "chat", "in_person", "other"])

const status = z.enum([
  "new",
  "in_progress",
  "waiting_on_customer",
  "resolved",
  "closed",
  "reopened",
])

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 問い合わせの一つの版。台帳にいない相手は、名乗った名前と住所を受け取ったまま渡す。 */
export const inquiryInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20000),
  channel,
  received_at: z.iso.datetime({ offset: true }),
  requester: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("person"),
      person_id: id,
      contact_id: id.nullable(),
    }),
    z.strictObject({ type: z.literal("organization"), organization_id: id }),
    z.strictObject({ type: z.literal("counterparty"), counterparty_id: id }),
    z.strictObject({ type: z.literal("employee"), employee_id: id }),
    z.strictObject({
      type: z.literal("unknown"),
      name: asGiven(200),
      address: asGiven(500).nullable(),
      corporate_number: z
        .string()
        .regex(/^\d{13}$/u)
        .nullable(),
    }),
  ]),
  customer_type: z.enum(["consumer", "business"]).nullable(),
  assignee_id: id.nullable(),
  status,
  reason,
})
