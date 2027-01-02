import { z } from "zod"
import { hasTwelveDigits, sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  code?: string | null | undefined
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
  owner_employee_id?: string | null | undefined
  reason?: string | undefined
}>

/**
 * 取引先の版。主体（subject）は取引の相手そのもので、社外の組織（organization）か社外の人物（person）を指す。取引先は
 * 自社から見た取引の立場だけを持ち、名称や連絡先の正本は組織と人物が持つ。主体は最初の版から変えず、一つの組織か人物を
 * 二つの取引先から指さない。担当の従業員（owner_employee_id）は、相手から連絡が来たときに知らせる一人で、会社が付ける番号
 * （code）は、別の取引先の最新の版と重ならない。どちらも、省いた版は前の版の値を引き継ぎ、null で外す。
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
      code: z.string().overwrite(CustomerChangeValue.plainCode).min(1).nullable().optional(),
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
      /** 担当の従業員。会社の従業員の ID の形に合わせる。 */
      owner_employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .nullable()
        .optional(),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(3000).optional(),
    })
    .refine(CustomerChangeValue.isSubjectOfPartyType, "subject does not match party type")

  readonly id
  readonly expected_revision
  readonly name
  readonly code
  readonly aliases
  readonly subject
  readonly status
  readonly party_type
  readonly relationships
  readonly owner_employee_id
  readonly reason

  constructor(props: Props) {
    const value = CustomerChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.code = value.code
    this.aliases = value.aliases
    this.subject = value.subject
    this.status = value.status

    this.party_type = value.party_type
    this.relationships = value.relationships
    this.owner_employee_id = value.owner_employee_id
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

  /** 省いた会社の番号と担当を、前の版から引き継ぐ。 */
  carriedFrom(previous: CustomerChangeValue) {
    return new CustomerChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      name: this.name,
      code: this.code === undefined ? previous.code : this.code,
      aliases: this.aliases,
      subject: this.subject,
      status: this.status,
      party_type: this.party_type,
      relationships: this.relationships,
      owner_employee_id:
        this.owner_employee_id === undefined ? previous.owner_employee_id : this.owner_employee_id,
      reason: this.reason,
    })
  }

  /**
   * 会社が付ける番号の書き方をそろえる。全角の英数字と記号を半角に、ハイフンの代わりに打たれる横線、マイナス、仮名に続かない
   * 長音をハイフンにし、写したときに紛れる見えない文字を除く。見た目の同じ番号を、二つの取引先に付けることを防ぐ。
   */
  static plainCode(this: void, value: string) {
    return value
      .normalize("NFKC")
      .replaceAll(/[\u2010-\u2015\u2212\u2500]|(?<![\p{scx=Hira}\p{scx=Kana}])\u30fc/gu, "-")
      .replaceAll(/\p{Cf}/gu, "")
      .trim()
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

  /** 保存する自由記述を検査する。過去の版は読み出して訂正・消去できるよう、復元時には適用しない。 */
  static acceptsText(this: void, props: Props) {
    return !hasTwelveDigits(props.name, props.reason, props.code, ...props.aliases)
  }
}
