import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"
import { sameJson } from "@open-base/core/lib/utils"
import type { PersonRegistrationValue } from "@open-base/core/external/person/domain/values/person-registration.value"
import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  kana: string | null
  status: "active" | "inactive"
  aliases?: string[] | undefined
  links?: { kind: string; id: string }[] | undefined
  reason?: string | undefined
  verification?: z.infer<typeof sourceVerificationSchema> | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 一人の人物が持てる別名の上限。 */
const MAX_PERSON_ALIASES = 20

/** 一つの記録が持てる外部リンクの上限。 */
const MAX_EXTERNAL_LINKS = 50

/** 外部リンク。種類は小文字の英字と数字を点、下線、ハイフンの一つでつなぎ、意味は解釈しない。同じ組は二度持てない。 */
const links = z
  .array(
    z
      .strictObject({
        kind: z
          .string()
          .max(100)
          .regex(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/, "invalid link kind"),
        id: z.string().trim().min(1).max(500),
      })
      .overwrite((link) => new ExternalLinkValue(link)),
  )
  .max(MAX_EXTERNAL_LINKS)
  .refine(ExternalLinkValue.areDistinct, "duplicate links")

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
  links: links.optional(),
  status: z.enum(["active", "inactive"]),
  reason,
  /** この版の内容を、何で、いつ確かめたか。 */
  verification: sourceVerificationSchema.optional(),
})

/**
 * 社外の人物の版。氏名と任意の読み、別名、外部リンク、状態を持つ。連絡先と所属は持たない。外部リンクは別のシステムで
 * 同じ人物を指す種類と ID の組で、別の人物の最新の版が持つ外部リンクは持てない。別名と外部リンクを省いた版は前の版の
 * 値を引き継ぎ、空の並びを渡すとすべて外す。同名やメールアドレスの一致だけで人物を統合せず、社内の人とも自動で
 * 結び付けない。
 */
export class PersonChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly kana
  readonly status
  readonly aliases
  readonly links
  readonly reason
  readonly verification

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.kana = value.kana
    this.status = value.status
    this.aliases = value.aliases
    this.links = value.links
    this.reason = value.reason
    this.verification = value.verification

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: PersonChangeValue) {
    return sameJson(this, other)
  }

  /** 別名と外部リンクを省いた版に、前の版の値を引き継ぐ。前の版が無ければ空の並びにする。 */
  carriedFrom(previous: PersonChangeValue | null) {
    return new PersonChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      name: this.name,
      kana: this.kana,
      status: this.status,
      aliases: this.aliases ?? previous?.aliases ?? [],
      links: this.links ?? previous?.links ?? [],
      reason: this.reason,
      verification: this.verification,
    })
  }

  /** 同じ種類と ID の外部リンクを持つか。 */
  holds(link: Readonly<{ kind: string; id: string }>) {
    return (this.links ?? []).some((held) => held.kind === link.kind && held.id === link.id)
  }

  /**
   * 登録を受け、足りない外部リンクと、渡した氏名を含む別名を足した次の版。足すものが無ければ null を返す。
   */
  absorb(registration: PersonRegistrationValue): PersonChangeValue | ConflictError | null {
    const heldAliases = this.aliases ?? []
    const known = new Set([this.name, ...heldAliases])

    const aliases = [
      ...heldAliases,
      ...new Set([registration.name, ...registration.aliases].filter((alias) => !known.has(alias))),
    ]

    const heldLinks = this.links ?? []
    const links = [...heldLinks, ...registration.links.filter((link) => !this.holds(link))]

    if (aliases.length === heldAliases.length && links.length === heldLinks.length) {
      return null
    }

    if (aliases.length > MAX_PERSON_ALIASES || links.length > MAX_EXTERNAL_LINKS) {
      return new ConflictError("person_registration_limit_exceeded")
    }

    return new PersonChangeValue({
      id: this.id,
      expected_revision: this.revision,
      name: this.name,
      kana: this.kana,
      status: this.status,
      aliases,
      links,
      reason: registration.reason,
    })
  }
}
