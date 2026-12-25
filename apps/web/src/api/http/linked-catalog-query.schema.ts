import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"
import { z } from "zod"

const id = z.uuid().lowercase()

/**
 * 外部リンクで引ける台帳の一覧の問い合わせ。`link_kind` と `link_id` は組で渡し、最新の版がその外部リンクを持つ記録
 * だけを返す。履歴とは組み合わせない。メールの ID は小文字にそろえてから照合する。
 */
export const linkedCatalogQuerySchema = z
  .strictObject({
    id: id.optional(),
    /** 繰り返すと、そのどれかの記録を返す。名簿や活動が指す記録を、一度に読む。 */
    ids: z.union([id.transform((value) => [value]), z.array(id)]).optional(),
    search: z.string().trim().min(1).max(200).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    link_kind: z
      .string()
      .max(100)
      .regex(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/, "invalid link kind")
      .optional(),
    link_id: z.string().trim().min(1).max(500).optional(),
  })
  .refine((query) => !query.history || query.id !== undefined)
  .refine((query) => (query.link_kind === undefined) === (query.link_id === undefined))
  .refine((query) => query.link_kind === undefined || !query.history)
  .transform(({ link_kind, link_id, ...query }) => ({
    ...query,
    link:
      link_kind === undefined || link_id === undefined
        ? undefined
        : new ExternalLinkValue({ kind: link_kind, id: link_id }),
  }))
