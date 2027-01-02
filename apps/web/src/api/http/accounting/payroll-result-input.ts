import { z } from "zod"
import { PayrollResultChangeValue } from "@open-base/core/accounting/payroll/domain/values/payroll-result-change.value"

const yen = z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000)
const text = z.string().trim().min(1).max(200)
const minutes = z.number().int().min(0).max(527_040)
const items = z.array(z.strictObject({ name: text, amount_yen: yen })).max(100)

/** 給与の結果の一つの版。計算した仕組みの結果をそのまま渡す。 */
export const payrollResultInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 従業員、種類、期間は最初の版から変えない。 */
    employee_id: z.string().regex(/^\S{1,128}$/),
    kind: z.enum(["salary", "bonus", "other"]),
    /** 賃金計算期間。両端を含む。 */
    period: z
      .strictObject({ starts_on: z.iso.date(), ends_on: z.iso.date() })
      .refine((period) => period.starts_on <= period.ends_on, "period order"),
    paid_on: z.iso.date(),
    /** 計算した仕組みの名前と、その中の番号。 */
    source: z.strictObject({ name: text, reference: text.nullable() }),
    /** 労働日数と時間。給与では必ず渡す。 */
    attendance: z
      .strictObject({
        /** 労働日数の100倍。半日は 50。 */
        work_days_hundredths: z.number().int().min(0).max(36_600),
        work_minutes: minutes,
        overtime_minutes: minutes,
        holiday_minutes: minutes,
        night_minutes: minutes,
      })
      .nullable(),
    /** 支給の項目。欠勤の控除のように支給を減らす項目は負の額にする。 */
    earnings: items.min(1),
    deductions: items,
    /** 社会保険料の会社の負担のように、本人の差引に入らない額。 */
    employer_costs: items,
    gross_yen: yen,
    deductions_yen: yen,
    net_yen: yen,
    status: z.enum(["recorded", "voided"]),
    /** この版を足した理由。本人も読む。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(PayrollResultChangeValue.isConsistent, "inconsistent payroll result")
