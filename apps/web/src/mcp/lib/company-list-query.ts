import { z } from "zod"
import { numericText } from "@/mcp/lib/numeric-text"

const identifier = z.string().regex(/^\S{1,255}$/)

/** Company正本の一覧に共通する問い合わせ。`id` は繰り返しで送る。 */
export const companyListQuery = {
  id: z.union([identifier, z.array(identifier).max(100)]).optional(),
  organization_revision: numericText.optional(),
  effective_on: z.iso.date().optional(),
  as_of: z.iso.date().optional(),
}
