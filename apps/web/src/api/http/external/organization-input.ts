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

/** 社外の組織の一つの版。外部リンクを省くと前の版の外部リンクを引き継ぎ、空の並びを渡すとすべて外す。 */
export const organizationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  name,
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
  reason,
})
