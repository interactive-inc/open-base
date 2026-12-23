import { z } from "zod"
import {
  externalLinksSchema,
  type ExternalLink,
} from "@open-base/core/lib/validation/external-link.schema"

/**
 * 外部リンクで人物を探し、無ければ作る登録。渡した外部リンクのどれかを最新の版に持つ人物があれば、足りない外部リンクと、
 * 渡した氏名を含む別名を足す。氏名、読み、状態は変えない。照合は外部リンクの種類と ID の完全一致だけで、氏名の一致では
 * 照合しない。メールアドレスは種類 `email` の外部リンクとして明示的に渡したときだけ照合に使い、連絡先の記録とは
 * 突き合わせない。
 */
export type PersonRegistration = Readonly<{
  name: string
  kana: string | null
  aliases: string[]
  links: ExternalLink[]
  reason?: string
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  kana: string | null
  status: "active" | "inactive"
  aliases?: string[] | undefined
  links?: { kind: string; id: string }[] | undefined
  reason?: string | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 一人の人物が持てる別名の上限。 */
const MAX_PERSON_ALIASES = 20

const schema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  kana: name.nullable(),
  aliases: z
    .array(name)
    .max(MAX_PERSON_ALIASES)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases")
    .optional(),
  links: externalLinksSchema.optional(),
  status: z.enum(["active", "inactive"]),
  reason,
})

/**
 * 社外の人物の版。氏名と任意の読み、別名、外部リンク、状態を持つ。連絡先と所属は持たない。外部リンクは別のシステムで
 * 同じ人物を指す種類と ID の組で、別の人物の最新の版が持つ外部リンクは持てない。別名と外部リンクを省いた版は前の版の
 * 値を引き継ぎ、空の並びを渡すとすべて外す。同名やメールアドレスの一致だけで人物を統合せず、社内の人とも自動で
 * 結び付けない。
 */
export class PersonChangeValue {
  static readonly MAX_PERSON_ALIASES = MAX_PERSON_ALIASES

  readonly id
  readonly expected_revision
  readonly name
  readonly kana
  readonly status
  declare readonly aliases?: Props["aliases"]
  declare readonly links?: Props["links"]
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.kana = value.kana
    this.status = value.status

    if (value.aliases !== undefined) {
      this.aliases = value.aliases
    }

    if (value.links !== undefined) {
      this.links = value.links
    }

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }
}
