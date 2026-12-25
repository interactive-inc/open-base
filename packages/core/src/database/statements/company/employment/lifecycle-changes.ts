import { sql, type SQL } from "drizzle-orm"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const lifecycleChanges = Object.freeze({
  recordBootstrapAction(
    input: Readonly<{
      actionId: string
      employeeId: string
      eventOn: string
      recordedAt: number
      recordedByAccountId: string
      payloadFingerprint: string
      summaryJson: string
    }>,
  ): SQL {
    return sql`INSERT INTO company_personnel_actions
             (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id,
              requested_by_employee_id, source_type, source_application_id,
              corrects_action_id, operation_id, payload_fingerprint, summary_json)
           VALUES (${input.actionId}, ${input.employeeId}, 'initial_state', ${input.eventOn}, ${input.recordedAt}, ${input.recordedByAccountId}, NULL, 'system', NULL,
                   NULL, ${input.actionId}, ${input.payloadFingerprint}, ${input.summaryJson})`
  },

  /** 改訂番号が無い従業員にだけ 0 を置く。既にある番号は変えない。 */
  ensureRevision(input: Readonly<{ employeeId: string; updatedAt: number }>): SQL {
    return sql`INSERT OR IGNORE INTO company_employee_lifecycle_revisions
           (employee_id, revision, updated_at) VALUES (${input.employeeId}, 0, ${input.updatedAt})`
  },

  initializeBootstrapRevision(input: Readonly<{ employeeId: string; updatedAt: number }>): SQL {
    return sql`INSERT INTO company_employee_lifecycle_revisions
             (employee_id, revision, updated_at)
           VALUES (${input.employeeId}, 0, ${input.updatedAt})`
  },

  /** 会社の変更で従業員の版を進める。同時の変更は会社の版が断るので、番号は確かめない。 */
  advanceFromCompanyChange(input: Readonly<{ employeeId: string; updatedAt: number }>): SQL {
    return sql`INSERT INTO company_employee_lifecycle_revisions (employee_id, revision, updated_at)
        VALUES (${input.employeeId}, 1, ${input.updatedAt})
        ON CONFLICT (employee_id) DO UPDATE SET revision = revision + 1, updated_at = excluded.updated_at`
  },

  advanceRevision(
    input: Readonly<{ updatedAt: number; employeeId: string; expectedRevision: number }>,
  ): SQL {
    return sql`UPDATE company_employee_lifecycle_revisions SET revision = revision + 1, updated_at = ${input.updatedAt}
        WHERE employee_id = ${input.employeeId} AND revision = ${input.expectedRevision}`
  },

  recordAction(
    input: Readonly<{
      actionId: string
      employeeId: string
      kind: string
      eventOn: string
      recordedAt: number
      recordedByAccountId: string | null
      requestedByEmployeeId: string | null
      sourceType: "application" | "direct" | "system"
      sourceApplicationId: number | null
      correctsActionId: string | null
      operationId: string
      payloadFingerprint: string
      /** 発令した人が指定した内容。会社の変更から起こした発令は、変更の台帳が内容を持つので null。 */
      input: string | null
      summaryJson: string
    }>,
  ): SQL {
    return sql`INSERT INTO company_personnel_actions
        (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id, requested_by_employee_id,
         source_type, source_application_id, corrects_action_id, operation_id, payload_fingerprint, input, summary_json)
        VALUES (${input.actionId}, ${input.employeeId}, ${input.kind}, ${input.eventOn}, ${input.recordedAt}, ${input.recordedByAccountId}, ${input.requestedByEmployeeId}, ${input.sourceType}, ${input.sourceApplicationId}, ${input.correctsActionId}, ${input.operationId}, ${input.payloadFingerprint}, ${input.input}, ${input.summaryJson})`
  },
})
