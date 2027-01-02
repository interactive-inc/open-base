import { z } from "zod"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"

const name = z.string().trim().min(1).max(200)

/** 自社から見た取引の役割と、その期間。 */
const relationship = z
  .strictObject({
    role: z.enum(["customer", "supplier", "partner"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
  })
  .refine(CustomerChangeValue.hasOrderedDates, "invalid relationship dates")

/**
 * 取引先の一つの版。`subject` は取引の相手そのもので、社外の組織か社外の人物を指す。`owner_employee_id` は担当の従業員で、
 * 省くと前の版の担当を引き継ぎ、null を渡すと外す。`code` は会社が付ける番号で、同じように引き継ぎ、外す。
 */
export const counterpartyInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name,
    code: z.string().overwrite(CustomerChangeValue.plainCode).min(1).nullable().optional(),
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
      .refine(CustomerChangeValue.hasSeparateRelationships, "overlapping relationship periods")
      .optional(),
    status: z.enum(["active", "inactive"]),
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable()
      .optional(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(CustomerChangeValue.isSubjectOfPartyType, "subject does not match party type")
  .refine(CustomerChangeValue.acceptsText, "individual_number_detected")
