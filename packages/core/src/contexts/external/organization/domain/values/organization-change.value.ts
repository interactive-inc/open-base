import { z } from "zod"
import { corporateNumberRules } from "@open-base/core/external/organization/lib/corporate-number-rules"
import {
  externalLinksSchema,
  type ExternalLink,
} from "@open-base/core/lib/validation/external-link.schema"

/**
 * 外部リンクで組織を探し、無ければ作る登録。渡した外部リンクのどれかを最新の版に持つ組織があれば、足りない外部リンク
 * と、渡した名称を含む別名を足す。名称、法人番号、状態は変えない。照合は外部リンクの種類と ID の完全一致だけで、
 * 名称や別名の一致では照合しない。
 */
export type OrganizationRegistration = Readonly<{
  name: string
  aliases: string[]
  links: ExternalLink[]
  reason?: string
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  aliases: string[]
  corporate_number: string | null
  status: "active" | "inactive"
  links?: { kind: string; id: string }[] | undefined
  reason?: string | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 一つの組織が持てる別名の上限。 */
const MAX_ORGANIZATION_ALIASES = 20

const schema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  aliases: z
    .array(name)
    .max(MAX_ORGANIZATION_ALIASES)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases"),
  links: externalLinksSchema.optional(),
  corporate_number: z
    .string()
    .refine(corporateNumberRules.isCorporateNumber, "invalid corporate number")
    .nullable(),
  status: z.enum(["active", "inactive"]),
  reason,
})

/**
 * 社外の法人か団体の版。法人番号は任意で、13桁で検査用数字が合うものだけを受け付ける。別の組織が使っている
 * 法人番号は持てない。外部リンクは別のシステムで同じ組織を指す種類と ID の組で、別の組織の最新の版が持つ外部リンクは
 * 持てない。外部リンクを省いた版は前の版の外部リンクを引き継ぎ、空の並びを渡すとすべて外す。同名や別名の一致だけで
 * 組織を統合しない。
 */
export class OrganizationChangeValue {
  /** 一つの組織に置ける部署の上限。部署の木の検査は組織の全部署を一度に読む。 */
  static readonly MAX_ORGANIZATION_DEPARTMENTS = 500

  static readonly MAX_ORGANIZATION_ALIASES = MAX_ORGANIZATION_ALIASES

  readonly id
  readonly expected_revision
  readonly name
  readonly aliases
  readonly corporate_number
  readonly status
  declare readonly links?: Props["links"]
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.aliases = value.aliases
    this.corporate_number = value.corporate_number
    this.status = value.status

    if (value.links !== undefined) {
      this.links = value.links
    }

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }
}
