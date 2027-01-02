import { z } from "zod"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

/**
 * 勤務実績と勤務予定の一覧の問い合わせ。`everyone` を省くと本人の記録だけになるので、従業員と業務日（両端を含む）の
 * 絞り込みは全員を読むときだけ受け取る。
 */
export const attendanceRecordsQuerySchema = catalogQuerySchema
  .safeExtend({
    everyone: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(
    (query) =>
      query.everyone ||
      (query.employee_id === undefined && query.from === undefined && query.to === undefined),
  )
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to)
