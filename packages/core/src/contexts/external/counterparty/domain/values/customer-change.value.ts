import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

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

/**
 * 取引先の版。主体（subject）は取引の相手そのもので、社外の組織（organization）か社外の人物（person）を指す。取引先は
 * 自社から見た取引の立場だけを持ち、名称や連絡先の正本は組織と人物が持つ。主体は最初の版から変えず、一つの組織か人物を
 * 二つの取引先から指さない。
 */
export class CustomerChangeValue {
  private static readonly nameSchema = z.string().trim().min(1).max(200)

  /** 自社から見た取引の役割と、その期間。 */
  private static readonly relationshipSchema = z
    .strictObject({
      role: z.enum(["customer", "supplier", "partner"]),
      starts_on: z.iso.date().nullable(),
      ends_on: z.iso.date().nullable(),
    })
    .refine(CustomerChangeValue.hasOrderedDates, "invalid relationship dates")

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      name: CustomerChangeValue.nameSchema,
      aliases: z.array(CustomerChangeValue.nameSchema).max(20).default([]),
      party_type: z.enum(["organization", "individual"]).optional(),
      subject: z.strictObject({
        type: z.enum(["organization", "person"]),
        id: z.uuid().lowercase(),
      }),
      relationships: z
        .array(CustomerChangeValue.relationshipSchema)
        .min(1)
        .max(100)
        .refine(CustomerChangeValue.hasSeparateRelationships, "overlapping relationship periods")
        .optional(),
      status: z.enum(["active", "inactive"]),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(3000).optional(),
    })
    .refine(CustomerChangeValue.isSubjectOfPartyType, "subject does not match party type")

  readonly id
  readonly expected_revision
  readonly name
  readonly aliases
  readonly subject
  readonly status
  readonly party_type
  readonly relationships
  readonly reason

  constructor(props: Props) {
    const value = CustomerChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.aliases = value.aliases
    this.subject = value.subject
    this.status = value.status

    this.party_type = value.party_type
    this.relationships = value.relationships
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CustomerChangeValue) {
    return sameJson(this, other)
  }

  /** 役割の期間の前後がそろっているか。端が null なら確かめない。 */
  static hasOrderedDates(
    this: void,
    relationship: { starts_on: string | null; ends_on: string | null },
  ) {
    return (
      !relationship.starts_on ||
      !relationship.ends_on ||
      relationship.starts_on <= relationship.ends_on
    )
  }

  /** 同じ役割の期間が重ならないか。 */
  static hasSeparateRelationships(
    this: void,
    items: ReadonlyArray<{ role: string; starts_on: string | null; ends_on: string | null }>,
  ) {
    return items.every((a, i) =>
      items
        .slice(i + 1)
        .every(
          (b) =>
            a.role !== b.role ||
            (a.ends_on !== null && b.starts_on !== null && a.ends_on < b.starts_on) ||
            (b.ends_on !== null && a.starts_on !== null && b.ends_on < a.starts_on),
        ),
    )
  }

  /** 区分を明示したときは、法人・団体なら組織を、個人なら人物を指す。 */
  static isSubjectOfPartyType(
    this: void,
    customer: {
      party_type?: "organization" | "individual" | undefined
      subject: { type: "organization" | "person" }
    },
  ) {
    return (
      customer.party_type === undefined ||
      (customer.party_type === "individual") === (customer.subject.type === "person")
    )
  }
}
