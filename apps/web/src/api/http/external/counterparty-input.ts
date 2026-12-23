import { z } from "zod"
import { customerRules } from "@open-base/core/external/counterparty/lib/customer-rules"

const name = z.string().trim().min(1).max(200)

/** 自社から見た取引の役割と、その期間。 */
const relationship = z
  .strictObject({
    role: z.enum(["customer", "supplier", "partner"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
  })
  .refine(customerRules.isOrderedRelationship, "invalid relationship dates")

/** 取引先の一つの版。`subject` は取引の相手そのもので、社外の組織か社外の人物を指す。 */
export const counterpartyInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name,
    aliases: z.array(name).max(20).default([]),
    party_type: z.enum(["organization", "individual"]).optional(),
    subject: z.strictObject({
      type: z.enum(["organization", "person"]),
      id: z.uuid().lowercase(),
    }),
    relationships: z
      .array(relationship)
      .min(1)
      .max(100)
      .refine(customerRules.hasSeparateRelationships, "overlapping relationship periods")
      .optional(),
    status: z.enum(["active", "inactive"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(customerRules.isSubjectOfPartyType, "subject does not match party type")
