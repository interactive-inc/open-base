import { z } from "zod"
import { catalogQueryShape } from "@/api/http/catalog-query.schema"
import {
  externalLinkIdSchema,
  externalLinkKindSchema,
  externalLinkSchema,
} from "@open-base/core/lib/validation/external-link.schema"

/**
 * 外部リンクで引ける台帳の一覧の問い合わせ。`link_kind` と `link_id` は組で渡し、最新の版がその外部リンクを持つ記録
 * だけを返す。履歴とは組み合わせない。メールの ID は小文字にそろえてから照合する。
 */
export const linkedCatalogQuerySchema = z
  .strictObject({
    ...catalogQueryShape,
    link_kind: externalLinkKindSchema.optional(),
    link_id: externalLinkIdSchema.optional(),
  })
  .refine((query) => !query.history || query.id !== undefined)
  .refine((query) => (query.link_kind === undefined) === (query.link_id === undefined))
  .refine((query) => query.link_kind === undefined || !query.history)
  .transform(({ link_kind, link_id, ...query }) => ({
    ...query,
    link:
      link_kind === undefined || link_id === undefined
        ? undefined
        : externalLinkSchema.parse({ kind: link_kind, id: link_id }),
  }))
