import { sql, type SQL } from "drizzle-orm"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const employmentChanges = Object.freeze({
  endEmploymentPeriod(payload: string): SQL {
    return sql`INSERT INTO company_employment_period_versions
        (period_id, revision, employee_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        SELECT json_extract(value, '$.termination.employment.periodId'), 2, json_extract(value, '$.employeeId'),
          json_extract(value, '$.termination.employment.startsOn'), json_extract(value, '$.termination.employment.endsOn'),
          0, json_extract(value, '$.termination.actionId'), CAST(json_extract(value, '$.recordedAt') / 1000 AS INTEGER)
        FROM json_each(${payload}) WHERE json_type(value, '$.termination') = 'object'`
  },

  endEmployment(
    input: Readonly<{
      employmentId: string
      endsOn: string | null
      isVoid: number
      updatedAt: number
    }>,
  ): SQL {
    return sql`UPDATE company_employments
               SET termination_date = CASE WHEN ${input.endsOn} IS NULL THEN NULL ELSE date(${input.endsOn}, '-1 day') END,
                   status = CASE WHEN ${input.endsOn} IS NULL AND ${input.isVoid} = 0 THEN status ELSE 'TERMINATED' END,
                   updated_at = max(updated_at, ${input.updatedAt})
               WHERE id = ${input.employmentId}`
  },
})
