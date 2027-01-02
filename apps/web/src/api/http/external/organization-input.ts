import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const name = z.string().trim().min(1).max(200)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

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
  .max(50)
  .refine(ExternalLinkValue.areDistinct, "duplicate links")

/** 名称の読み、都道府県か州、業種、代表者の名前。渡した書き方のまま持つ。 */
const label = z.string().trim().min(1)

/** 従業員数、資本金と売上高の円の額。 */
const amount = z.number().int().min(0)

/**
 * 社外の組織の一つの版。外部リンクを省くと前の版の外部リンクを引き継ぎ、空の並びを渡すとすべて外す。ウェブサイトから
 * 決算の月までは、省くと前の版の値を引き継ぎ、null を渡すと外す。名称の読みも同じで、名称を変えた版だけは引き継がない。
 */
export const organizationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  name_kana: label.nullable().optional(),
  aliases: z
    .array(name)
    .max(20)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases"),
  links: links.optional(),
  corporate_number: z
    .string()
    .refine(OrganizationChangeValue.isCorporateNumber, "invalid corporate number")
    .nullable(),
  status: z.enum(["active", "inactive"]),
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
  reason,
  /** この版の内容を、何で、いつ確かめたか。省くと確かめていない版になる。前の版からは引き継がない。 */
  verification: sourceVerificationSchema.optional(),
})
