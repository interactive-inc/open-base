import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"
import { sameJson } from "@open-base/core/lib/utils"
import type { OrganizationRegistrationValue } from "@open-base/core/external/organization/domain/values/organization-registration.value"
import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  name_kana?: string | null | undefined
  aliases: string[]
  corporate_number: string | null
  status: "active" | "inactive"
  links?: { kind: string; id: string }[] | undefined
  website?: string | null | undefined
  region?: string | null | undefined
  industry?: string | null | undefined
  employee_count?: number | null | undefined
  capital_yen?: number | null | undefined
  established_year?: number | null | undefined
  representative_name?: string | null | undefined
  annual_revenue_yen?: number | null | undefined
  fiscal_year_end_month?: number | null | undefined
  reason?: string | undefined
  verification?: z.infer<typeof sourceVerificationSchema> | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 一つの組織が持てる別名の上限。 */
const MAX_ORGANIZATION_ALIASES = 20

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

/** 都道府県か州、業種、代表者の名前。記録した書き方のまま持つ。 */
const label = z.string().trim().min(1)

/** 従業員数、資本金と売上高の円の額。 */
const amount = z.number().int().min(0)

/** 相手の仕事と規模。省けば前の版の値を引き継ぎ、null で外す。 */
const profile = {
  /** 画面がリンクとして開くので、スクリプトを動かす URL を断り、http か https に限る。 */
  website: z
    .url({ protocol: /^https?$/ })
    .nullable()
    .optional(),
  region: label.nullable().optional(),
  industry: label.nullable().optional(),
  employee_count: amount.nullable().optional(),
  capital_yen: amount.nullable().optional(),
  /** 設立の西暦の年。4桁までにして、年月日を数字で入れる誤りを断る。 */
  established_year: z.number().int().min(1).max(9999).nullable().optional(),
  representative_name: label.nullable().optional(),
  annual_revenue_yen: amount.nullable().optional(),
  /** 決算の月。 */
  fiscal_year_end_month: z.number().int().min(1).max(12).nullable().optional(),
}

const schema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  name_kana: label.nullable().optional(),
  aliases: z
    .array(name)
    .max(MAX_ORGANIZATION_ALIASES)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases"),
  links: links.optional(),
  corporate_number: z
    .string()
    .refine(
      (number) => OrganizationChangeValue.isCorporateNumber(number),
      "invalid corporate number",
    )
    .nullable(),
  status: z.enum(["active", "inactive"]),
  ...profile,
  reason,
  /** この版の内容を、何で、いつ確かめたか。 */
  verification: sourceVerificationSchema.optional(),
})

/**
 * 社外の法人か団体の版。法人番号は任意で、13桁で検査用数字が合うものだけを受け付ける。別の組織が使っている
 * 法人番号は持てない。外部リンクは別のシステムで同じ組織を指す種類と ID の組で、別の組織の最新の版が持つ外部リンクは
 * 持てない。外部リンクを省いた版は前の版の外部リンクを引き継ぎ、空の並びを渡すとすべて外す。ウェブサイト、都道府県か州、
 * 業種、従業員数、資本金、設立の年、代表者の名前、売上高、決算の月は、自社が調べた値で、相手の申告とは限らない。省いた版は
 * 前の版の値を引き継ぎ、null で外す。名称の読みも同じで、名称を変えた版だけは、前の名称の読みを引き継がない。同名や別名の
 * 一致だけで組織を統合しない。
 */
export class OrganizationChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly name_kana
  readonly aliases
  readonly corporate_number
  readonly status
  readonly links
  readonly website
  readonly region
  readonly industry
  readonly employee_count
  readonly capital_yen
  readonly established_year
  readonly representative_name
  readonly annual_revenue_yen
  readonly fiscal_year_end_month
  readonly reason
  readonly verification

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.name_kana = value.name_kana
    this.aliases = value.aliases
    this.corporate_number = value.corporate_number
    this.status = value.status
    this.links = value.links
    this.website = value.website
    this.region = value.region
    this.industry = value.industry
    this.employee_count = value.employee_count
    this.capital_yen = value.capital_yen
    this.established_year = value.established_year
    this.representative_name = value.representative_name
    this.annual_revenue_yen = value.annual_revenue_yen
    this.fiscal_year_end_month = value.fiscal_year_end_month
    this.reason = value.reason
    this.verification = value.verification

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: OrganizationChangeValue) {
    return sameJson(this, other)
  }

  /**
   * 省いた項目に、前の版の値を引き継ぐ。前の版が無ければ、外部リンクは空の並びにし、ほかは省いたままにする。
   */
  carriedFrom(previous: OrganizationChangeValue | null) {
    return new OrganizationChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      name: this.name,
      name_kana:
        this.name_kana === undefined && this.name === previous?.name
          ? previous.name_kana
          : this.name_kana,
      aliases: this.aliases,
      corporate_number: this.corporate_number,
      status: this.status,
      links: this.links ?? previous?.links ?? [],
      website: this.website === undefined ? previous?.website : this.website,
      region: this.region === undefined ? previous?.region : this.region,
      industry: this.industry === undefined ? previous?.industry : this.industry,
      employee_count:
        this.employee_count === undefined ? previous?.employee_count : this.employee_count,
      capital_yen: this.capital_yen === undefined ? previous?.capital_yen : this.capital_yen,
      established_year:
        this.established_year === undefined ? previous?.established_year : this.established_year,
      representative_name:
        this.representative_name === undefined
          ? previous?.representative_name
          : this.representative_name,
      annual_revenue_yen:
        this.annual_revenue_yen === undefined
          ? previous?.annual_revenue_yen
          : this.annual_revenue_yen,
      fiscal_year_end_month:
        this.fiscal_year_end_month === undefined
          ? previous?.fiscal_year_end_month
          : this.fiscal_year_end_month,
      reason: this.reason,
      verification: this.verification,
    })
  }

  /** 同じ種類と ID の外部リンクを持つか。 */
  holds(link: Readonly<{ kind: string; id: string }>) {
    return (this.links ?? []).some((held) => held.kind === link.kind && held.id === link.id)
  }

  /**
   * 登録を受け、足りない外部リンクと、渡した名称を含む別名を足した次の版。足すものが無ければ null を返す。
   */
  absorb(
    registration: OrganizationRegistrationValue,
  ): OrganizationChangeValue | ConflictError | null {
    const heldAliases = this.aliases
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

    if (aliases.length > MAX_ORGANIZATION_ALIASES || links.length > MAX_EXTERNAL_LINKS) {
      return new ConflictError("organization_registration_limit_exceeded")
    }

    return new OrganizationChangeValue({
      id: this.id,
      expected_revision: this.revision,
      name: this.name,
      name_kana: this.name_kana,
      aliases,
      corporate_number: this.corporate_number,
      status: this.status,
      links,
      website: this.website,
      region: this.region,
      industry: this.industry,
      employee_count: this.employee_count,
      capital_yen: this.capital_yen,
      established_year: this.established_year,
      representative_name: this.representative_name,
      annual_revenue_yen: this.annual_revenue_yen,
      fiscal_year_end_month: this.fiscal_year_end_month,
      reason: registration.reason,
    })
  }

  /**
   * 13桁で検査用数字が合う法人番号か。先頭の1桁が検査用数字、続く12桁が基礎番号。法人番号の指定等に関する省令2条の
   * 算式で、基礎番号の最下位の桁を1桁目としたn桁目の数字をPn、nが奇数なら1、偶数なら2をQnとし、検査用数字を
   * 9 − (Σ Pn×Qn を9で割った余り) とする。
   */
  static isCorporateNumber(this: void, number: string): boolean {
    if (!/^[1-9]\d{12}$/.test(number)) {
      return false
    }

    let sum = 0

    for (let n = 1; n <= 12; n++) {
      sum += Number(number[13 - n]) * (n % 2 === 1 ? 1 : 2)
    }

    return Number(number[0]) === 9 - (sum % 9)
  }
}
