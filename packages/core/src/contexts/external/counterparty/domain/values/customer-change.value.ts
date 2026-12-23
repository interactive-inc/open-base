import { z } from "zod"
import { customerRules } from "@open-base/core/external/counterparty/lib/customer-rules"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  aliases: string[]
  subject: { type: "person" | "organization"; id: string }
  status: "active" | "inactive"
  party_type?: "organization" | "individual" | undefined
  relationships?:
    | {
        role: "customer" | "supplier" | "partner"
        starts_on: string | null
        ends_on: string | null
      }[]
    | undefined
  reason?: string | undefined
}>

const name = z.string().trim().min(1).max(200)

/** 自社から見た取引の役割と、その期間。 */
const relationship = z
  .strictObject({
    role: z.enum(["customer", "supplier", "partner"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
  })
  .refine(customerRules.isOrderedRelationship, "invalid relationship dates")

const schema = z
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

/**
 * 取引先の版。主体（subject）は取引の相手そのもので、社外の組織（organization）か社外の人物（person）を指す。取引先は
 * 自社から見た取引の立場だけを持ち、名称や連絡先の正本は組織と人物が持つ。主体は最初の版から変えず、一つの組織か人物を
 * 二つの取引先から指さない。
 */
export class CustomerChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly aliases
  readonly subject
  readonly status
  declare readonly party_type?: Props["party_type"]
  declare readonly relationships?: Props["relationships"]
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.aliases = value.aliases
    this.subject = value.subject
    this.status = value.status

    if (value.party_type !== undefined) {
      this.party_type = value.party_type
    }

    if (value.relationships !== undefined) {
      this.relationships = value.relationships
    }

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }
}
