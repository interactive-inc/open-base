import { z } from "zod"

/** 台帳の一覧の問い合わせの項目。一覧ごとに項目を足すときに使う。 */
export const catalogQueryShape = {
  id: z.uuid().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}

export const catalogQuerySchema = z
  .strictObject(catalogQueryShape)
  .refine((query) => !query.history || query.id !== undefined)
