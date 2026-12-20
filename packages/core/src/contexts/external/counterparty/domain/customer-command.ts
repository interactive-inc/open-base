import { z } from "zod"

const name = z.string().trim().min(1).max(200)
const relationship = z
  .strictObject({
    role: z.enum(["customer", "supplier", "partner"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
  })
  .refine(
    ({ starts_on, ends_on }) => !starts_on || !ends_on || starts_on <= ends_on,
    "invalid relationship dates",
  )

const relationships = z
  .array(relationship)
  .min(1)
  .max(100)
  .refine(
    (items) =>
      items.every((a, i) =>
        items
          .slice(i + 1)
          .every(
            (b) =>
              a.role !== b.role ||
              (a.ends_on !== null && b.starts_on !== null && a.ends_on < b.starts_on) ||
              (b.ends_on !== null && a.starts_on !== null && b.ends_on < a.starts_on),
          ),
      ),
    "overlapping relationship periods",
  )

/**
 * 取引の相手そのもの。社外の組織（organization）か社外の人物（person）を指す。取引先は自社から見た取引の立場だけを
 * 持ち、名称や連絡先の正本は組織と人物が持つ。最初の版から変えず、一つの組織か人物を二つの取引先から指さない。
 */
export const counterpartySubjectSchema = z.strictObject({
  type: z.enum(["organization", "person"]),
  id: z.uuid().lowercase(),
})
export type CounterpartySubject = z.infer<typeof counterpartySubjectSchema>

/** 区分を明示したときは、法人・団体なら組織を、個人なら人物を指す。 */
export function isSubjectOfPartyType(value: {
  party_type?: "organization" | "individual" | undefined
  subject: CounterpartySubject
}) {
  return (
    value.party_type === undefined ||
    (value.party_type === "individual") === (value.subject.type === "person")
  )
}

export const customerCommandSchema = z
  .strictObject({
    id: z.uuid(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name,
    aliases: z.array(name).max(20).default([]),
    party_type: z.enum(["organization", "individual"]).optional(),
    subject: counterpartySubjectSchema,
    relationships: relationships.optional(),
    status: z.enum(["active", "inactive"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(isSubjectOfPartyType, "subject does not match party type")
export type CustomerCommand = z.infer<typeof customerCommandSchema>
