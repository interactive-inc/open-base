/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const employmentChanges = Object.freeze({
  prepareEndEmploymentPeriod(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_employment_period_versions
        (period_id, revision, employee_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        SELECT json_extract(value, '$.termination.employment.periodId'), 2, json_extract(value, '$.employeeId'),
          json_extract(value, '$.termination.employment.startsOn'), json_extract(value, '$.termination.employment.endsOn'),
          0, json_extract(value, '$.termination.actionId'), CAST(json_extract(value, '$.recordedAt') / 1000 AS INTEGER)
        FROM json_each(?1) WHERE json_type(value, '$.termination') = 'object'`)
  },

  prepareEndEmployment(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_employments
               SET termination_date = CASE WHEN ?2 IS NULL THEN NULL ELSE date(?2, '-1 day') END,
                   status = CASE WHEN ?2 IS NULL AND ?3 = 0 THEN status ELSE 'TERMINATED' END,
                   updated_at = max(updated_at, ?4)
               WHERE id = ?1`)
  },

  prepareAppendEmploymentPeriod(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_employment_period_versions
             (period_id, revision, employee_id, starts_on, ends_on, is_void,
              recorded_by_action_id, recorded_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`)
  },

  prepareRegisterEmployment(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_employments
               (id, employee_id, contract_name, employment_type, hire_date, status,
                termination_date, created_at, updated_at)
             SELECT ?1, ?2, employee.official_name, ?7, ?3,
                    CASE WHEN ?4 IS NULL AND ?5 = 0 THEN 'ACTIVE' ELSE 'TERMINATED' END,
                    CASE WHEN ?4 IS NULL THEN NULL ELSE date(?4, '-1 day') END,
                    ?6, ?6
             FROM company_employees AS employee
             WHERE employee.id = ?2`)
  },

  prepareChangeEmploymentStatus(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_employments
             SET status = ?2, updated_at = max(updated_at, ?3)
             WHERE id = ?1
               AND ?4 = 0
               AND ?5 <= ?6
               AND (?7 IS NULL OR ?6 < ?7)`)
  },
})
