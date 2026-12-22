import { z } from "zod"

export type CounterpartySubject = z.infer<typeof CustomerChangeValue.counterpartySubjectSchema>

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
    const value = CustomerChangeValue.schema.parse(props)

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

  private static readonly name = z.string().trim().min(1).max(200)

  private static readonly relationship = z
    .strictObject({
      role: z.enum(["customer", "supplier", "partner"]),
      starts_on: z.iso.date().nullable(),
      ends_on: z.iso.date().nullable(),
    })
    .refine(
      (item) => !item.starts_on || !item.ends_on || item.starts_on <= item.ends_on,
      "invalid relationship dates",
    )

  private static readonly relationships = z
    .array(CustomerChangeValue.relationship)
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
  static readonly counterpartySubjectSchema = z.strictObject({
    type: z.enum(["organization", "person"]),
    id: z.uuid().lowercase(),
  })

  /** 区分を明示したときは、法人・団体なら組織を、個人なら人物を指す。 */
  static isSubjectOfPartyType(
    this: void,
    value: {
      party_type?: "organization" | "individual" | undefined
      subject: CounterpartySubject
    },
  ) {
    return (
      value.party_type === undefined ||
      (value.party_type === "individual") === (value.subject.type === "person")
    )
  }

  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      name: CustomerChangeValue.name,
      aliases: z.array(CustomerChangeValue.name).max(20).default([]),
      party_type: z.enum(["organization", "individual"]).optional(),
      subject: CustomerChangeValue.counterpartySubjectSchema,
      relationships: CustomerChangeValue.relationships.optional(),
      status: z.enum(["active", "inactive"]),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(3000).optional(),
    })
    .refine(CustomerChangeValue.isSubjectOfPartyType, "subject does not match party type")
}
