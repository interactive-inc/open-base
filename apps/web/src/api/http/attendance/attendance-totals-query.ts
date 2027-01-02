import { z } from "zod"

const monthSchema = z.string().regex(/^(18|19|[2-9]\d)\d{2}-(0[1-9]|1[0-2])$/)

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5)) -
  Number(from.slice(5))

export const attendanceTotalsQuerySchema = z
  .strictObject({
    week_start: z.coerce.number().int().min(0).max(6).optional(),
    statutory_holiday: z.coerce.number().int().min(0).max(6).optional(),
    include_agreement: z.literal("true").optional(),
    agreement_id: z.uuid().lowercase().optional(),
    include_leave: z.literal("true").optional(),
    from: monthSchema,
    to: monthSchema,
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    cursor: z
      .string()
      .regex(/^\S{1,128}:\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
    offset: z.coerce.number().int().min(0).optional(),
    // ページごとに期間の全部を集計し直すので、台帳の一覧より多くを一度に返す。
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .refine(
    ({ week_start, statutory_holiday }) =>
      (week_start === undefined) === (statutory_holiday === undefined),
  )
  .refine(({ cursor, offset }) => cursor === undefined || offset === undefined)
  .refine(({ from, to }) => from <= to && monthsBetween(from, to) < 12)
