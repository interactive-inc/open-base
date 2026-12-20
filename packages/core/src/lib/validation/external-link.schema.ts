import { z } from "zod"

/** 一つの記録が持てる外部リンクの上限。 */
export const MAX_EXTERNAL_LINKS = 50

/** 外部リンクの種類。小文字の英字と数字を、間のハイフンでつなぐ。種類の意味は解釈しない。 */
export const externalLinkKindSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "invalid link kind")

/** 外部リンクの ID。前後の空白を除く。 */
export const externalLinkIdSchema = z.string().trim().min(1).max(500)

/**
 * 別のシステムで同じ記録を指す「種類と ID」の組。同じ記録かは、種類と ID の完全一致だけで決める。種類が `email`
 * の ID だけは小文字にそろえる。名前やメールの似方からは同じ記録と推測しない。
 */
export const externalLinkSchema = z
  .strictObject({ kind: externalLinkKindSchema, id: externalLinkIdSchema })
  .overwrite((link) => (link.kind === "email" ? { ...link, id: link.id.toLowerCase() } : link))
export type ExternalLink = z.infer<typeof externalLinkSchema>

/** 同じ種類と ID を二度持たない外部リンクの並び。 */
export const externalLinksSchema = z
  .array(externalLinkSchema)
  .max(MAX_EXTERNAL_LINKS)
  .refine(
    (links) =>
      new Set(links.map((link) => JSON.stringify([link.kind, link.id]))).size === links.length,
    "duplicate links",
  )
