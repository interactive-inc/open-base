import { z } from "zod"
import {
  externalLinksSchema,
  type ExternalLink,
} from "@open-base/core/lib/validation/external-link.schema"

export type PersonNoteCommand = z.infer<typeof PersonChangeValue.personNoteCommandSchema>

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

export class PersonChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly kana
  readonly status
  declare readonly aliases?: Props["aliases"]
  declare readonly links?: Props["links"]
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = PersonChangeValue.schema.parse(props)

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

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  /** 理由。省ける。書いたときは版に残す。 */
  private static readonly reason = z.string().trim().min(1).max(3000).optional()

  private static readonly name = z.string().trim().min(1).max(200)

  private static readonly kana = z.string().trim().min(1).max(200).nullable()

  /** メモの本文の上限の文字数。 */
  static readonly MAX_PERSON_NOTE_BODY = 10000

  /** 一人の人物が持てる別名の上限。 */
  static readonly MAX_PERSON_ALIASES = 20

  private static readonly aliases = z
    .array(PersonChangeValue.name)
    .max(PersonChangeValue.MAX_PERSON_ALIASES)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases")

  /**
   * 社外の人物の版。氏名と任意の読み、別名、外部リンク、状態を持つ。連絡先と所属は持たない。外部リンクは別のシステムで
   * 同じ人物を指す種類と ID の組で、別の人物の最新の版が持つ外部リンクは持てない。別名と外部リンクを省いた版は前の版の
   * 値を引き継ぎ、空の並びを渡すとすべて外す。同名やメールアドレスの一致だけで人物を統合せず、社内の人とも自動で
   * 結び付けない。
   */
  static readonly schema = z.strictObject({
    id: PersonChangeValue.id,
    expected_revision: PersonChangeValue.revision,
    name: PersonChangeValue.name,
    kana: PersonChangeValue.kana,
    aliases: PersonChangeValue.aliases.optional(),
    links: externalLinksSchema.optional(),
    status: z.enum(["active", "inactive"]),
    reason: PersonChangeValue.reason,
  })

  /**
   * 社外の人物へのメモ。個人情報として読める人を絞る。人物は最初の版から変えず、取り下げ（retracted）たメモには版を
   * 足さない。本文は監査に含めない。
   */
  static readonly personNoteCommandSchema = z.strictObject({
    id: PersonChangeValue.id,
    expected_revision: PersonChangeValue.revision,
    person_id: PersonChangeValue.id,
    body: z.string().trim().min(1).max(PersonChangeValue.MAX_PERSON_NOTE_BODY),
    status: z.enum(["active", "retracted"]),
    reason: PersonChangeValue.reason,
  })
}
