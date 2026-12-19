/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const lifecycleChanges = Object.freeze({
  prepareRecordBootstrapAction(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_personnel_actions
             (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id,
              requested_by_employee_id, source_type, source_application_id,
              corrects_action_id, operation_id, payload_fingerprint, summary_json)
           VALUES (?1, ?2, 'initial_state', ?3, ?4, ?5, NULL, 'system', NULL,
                   NULL, ?1, ?6, ?7)`)
  },

  prepareInitializeBootstrapRevision(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_employee_lifecycle_revisions
             (employee_id, revision, updated_at)
           VALUES (?1, 0, ?2)`)
  },

  prepareRecordTermination(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_personnel_actions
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
        FROM json_each(?1) WHERE json_type(value, '$.termination') = 'object'`)
  },

  prepareEndEmployeeStatus(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_employee_status_period_versions
        (period_id, revision, employment_period_id, employee_id, status, starts_on, ends_on,
         is_void, recorded_by_action_id, recorded_at)
        SELECT json_extract(value, '$.termination.status.periodId'), 2,
          json_extract(value, '$.termination.status.employmentPeriodId'), json_extract(value, '$.employeeId'),
          json_extract(value, '$.termination.status.status'), json_extract(value, '$.termination.status.startsOn'),
          json_extract(value, '$.termination.status.endsOn'), 0, json_extract(value, '$.termination.actionId'),
          CAST(json_extract(value, '$.recordedAt') / 1000 AS INTEGER)
        FROM json_each(?1) WHERE json_type(value, '$.termination') = 'object'`)
  },

  prepareAdvanceTerminationRevision(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_employee_lifecycle_revisions SET revision = revision + 1,
        updated_at = (SELECT CAST(json_extract(value, '$.recordedAt') / 1000 AS INTEGER)
          FROM json_each(?1) WHERE json_extract(value, '$.employeeId') = employee_id)
        WHERE EXISTS (
          SELECT 1 FROM json_each(?1)
          WHERE json_type(value, '$.termination') = 'object'
            AND json_extract(value, '$.employeeId') = employee_id
            AND json_extract(value, '$.lifecycleRevision') = revision + 1
        )`)
  },

  prepareAdvanceEmploymentRevision(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE company_employee_lifecycle_revisions SET revision = revision + 1, updated_at = ?1
        WHERE employee_id = ?2 AND revision = ?3`)
  },

  prepareRecordEmploymentAction(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_personnel_actions
        (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id, requested_by_employee_id,
         source_type, source_application_id, corrects_action_id, operation_id, payload_fingerprint, summary_json)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, 'system', NULL, ?7, ?8, ?9, ?10)`)
  },

  prepareAppendEmployeeStatus(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_employee_status_period_versions
        (period_id, revision, employment_period_id, employee_id, status, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`)
  },

  prepareRecordInitialAction(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO company_personnel_actions
          (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id, requested_by_employee_id,
           source_type, source_application_id, corrects_action_id, operation_id, payload_fingerprint, summary_json)
          SELECT ?1, ?2, 'initial_state', ?3, ?4, ?5, NULL, 'system', NULL, NULL, ?6, ?7, ?8
          WHERE NOT EXISTS (SELECT 1 FROM company_personnel_actions WHERE employee_id = ?2)
            AND NOT EXISTS (SELECT 1 FROM company_employment_period_versions WHERE employee_id = ?2)
            AND NOT EXISTS (SELECT 1 FROM company_employee_lifecycle_revisions WHERE employee_id = ?2)`)
  },
})
