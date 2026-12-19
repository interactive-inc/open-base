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

  initializeBootstrapRevision(input: Readonly<{ employeeId: string; updatedAt: number }>): SQL {
    return sql`INSERT INTO company_employee_lifecycle_revisions
             (employee_id, revision, updated_at)
           VALUES (${input.employeeId}, 0, ${input.updatedAt})`
  },

  recordTermination(payload: string): SQL {
    return sql`INSERT INTO company_personnel_actions
        (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id,
         requested_by_employee_id, source_type, source_application_id, corrects_action_id,
         operation_id, payload_fingerprint, summary_json)
        SELECT json_extract(value, '$.termination.actionId'), json_extract(value, '$.employeeId'),
          'employment_revised', json_extract(value, '$.observedOn'), CAST(json_extract(value, '$.recordedAt') / 1000 AS INTEGER),
          json_extract(value, '$.actorAccountId'), NULL, 'direct', NULL,
          json_extract(value, '$.termination.previousActionId'), json_extract(value, '$.commandId'),
          json_extract(value, '$.fingerprint'),
          json_object('kind', 'employment_revised', 'eventOn', json_extract(value, '$.observedOn'),
            'employeeId', json_extract(value, '$.employeeId'), 'status', 'retired',
            'resourceId', json_extract(value, '$.termination.resource.id'),
            'resourceRevision', json_extract(value, '$.termination.resource.revision'),
            'resource', json_extract(value, '$.termination.resource.attributes'),
            'reason', json_extract(value, '$.reason'))
        FROM json_each(${payload}) WHERE json_type(value, '$.termination') = 'object'`
  },

  endEmployeeStatus(payload: string): SQL {
    return sql`INSERT INTO company_employee_status_period_versions
        (period_id, revision, employment_period_id, employee_id, status, starts_on, ends_on,
         is_void, recorded_by_action_id, recorded_at)
        SELECT json_extract(value, '$.termination.status.periodId'), 2,
          json_extract(value, '$.termination.status.employmentPeriodId'), json_extract(value, '$.employeeId'),
          json_extract(value, '$.termination.status.status'), json_extract(value, '$.termination.status.startsOn'),
          json_extract(value, '$.termination.status.endsOn'), 0, json_extract(value, '$.termination.actionId'),
          CAST(json_extract(value, '$.recordedAt') / 1000 AS INTEGER)
        FROM json_each(${payload}) WHERE json_type(value, '$.termination') = 'object'`
  },

  advanceTerminationRevision(payload: string): SQL {
    return sql`UPDATE company_employee_lifecycle_revisions SET revision = revision + 1,
        updated_at = (SELECT CAST(json_extract(value, '$.recordedAt') / 1000 AS INTEGER)
          FROM json_each(${payload}) WHERE json_extract(value, '$.employeeId') = employee_id)
        WHERE EXISTS (
          SELECT 1 FROM json_each(${payload})
          WHERE json_type(value, '$.termination') = 'object'
            AND json_extract(value, '$.employeeId') = employee_id
            AND json_extract(value, '$.lifecycleRevision') = revision + 1
        )`
  },

  advanceEmploymentRevision(
    input: Readonly<{ updatedAt: number; employeeId: string; expectedRevision: number }>,
  ): SQL {
    return sql`UPDATE company_employee_lifecycle_revisions SET revision = revision + 1, updated_at = ${input.updatedAt}
        WHERE employee_id = ${input.employeeId} AND revision = ${input.expectedRevision}`
  },

  recordEmploymentAction(
    input: Readonly<{
      actionId: string
      employeeId: string
      kind: string
      eventOn: string
      recordedAt: number
      recordedByAccountId: string
      correctsActionId: string | null
      operationId: string
      payloadFingerprint: string
      summaryJson: string
    }>,
  ): SQL {
    return sql`INSERT INTO company_personnel_actions
        (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id, requested_by_employee_id,
         source_type, source_application_id, corrects_action_id, operation_id, payload_fingerprint, summary_json)
        VALUES (${input.actionId}, ${input.employeeId}, ${input.kind}, ${input.eventOn}, ${input.recordedAt}, ${input.recordedByAccountId}, NULL, 'system', NULL, ${input.correctsActionId}, ${input.operationId}, ${input.payloadFingerprint}, ${input.summaryJson})`
  },

  appendEmployeeStatus(
    input: Readonly<{
      periodId: string
      revision: number
      employmentPeriodId: string
      employeeId: string
      status: string
      startsOn: string
      endsOn: string | null
      isVoid: number
      recordedByActionId: string
      recordedAt: number
    }>,
  ): SQL {
    return sql`INSERT INTO company_employee_status_period_versions
        (period_id, revision, employment_period_id, employee_id, status, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (${input.periodId}, ${input.revision}, ${input.employmentPeriodId}, ${input.employeeId}, ${input.status}, ${input.startsOn}, ${input.endsOn}, ${input.isVoid}, ${input.recordedByActionId}, ${input.recordedAt})`
  },

  recordInitialAction(
    input: Readonly<{
      actionId: string
      employeeId: string
      eventOn: string
      recordedAt: number
      recordedByAccountId: string | null
      operationId: string
      payloadFingerprint: string
      summaryJson: string
    }>,
  ): SQL {
    return sql`INSERT INTO company_personnel_actions
          (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id, requested_by_employee_id,
           source_type, source_application_id, corrects_action_id, operation_id, payload_fingerprint, summary_json)
          SELECT ${input.actionId}, ${input.employeeId}, 'initial_state', ${input.eventOn}, ${input.recordedAt}, ${input.recordedByAccountId}, NULL, 'system', NULL, NULL, ${input.operationId}, ${input.payloadFingerprint}, ${input.summaryJson}
          WHERE NOT EXISTS (SELECT 1 FROM company_personnel_actions WHERE employee_id = ${input.employeeId})
            AND NOT EXISTS (SELECT 1 FROM company_employment_period_versions WHERE employee_id = ${input.employeeId})
            AND NOT EXISTS (SELECT 1 FROM company_employee_lifecycle_revisions WHERE employee_id = ${input.employeeId})`
  },
})
