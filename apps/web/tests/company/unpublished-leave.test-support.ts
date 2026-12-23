type Props = Readonly<{
  employeeId: string
  employmentId: string
  startsOn: string
  occurredAt: Date
  actorAccountId: string
}>

const actionId = "5b1f0a52-8a35-4c3d-9f8a-0a3e2f6d7c11"
const periodId = "9c0d6b8e-2f4e-4a57-8a0b-6a5b0c1d2e33"

/** 公開履歴へ接続していない雇用に、過去の休職の発令が残した行を用意する。今の発令はこの形を作らない。 */
export function prepareUnpublishedLeave(
  database: D1Database,
  props: Props,
): ReadonlyArray<D1PreparedStatement> {
  const recordedAt = Math.floor(props.occurredAt.getTime() / 1000)

  return [
    database
      .prepare(
        "UPDATE company_employee_lifecycle_revisions SET revision = revision + 1, updated_at = ?2 WHERE employee_id = ?1",
      )
      .bind(props.employeeId, recordedAt),
    database
      .prepare(`INSERT INTO company_personnel_actions
      (id, employee_id, kind, event_on, recorded_at, recorded_by_account_id, requested_by_employee_id,
       source_type, source_application_id, corrects_action_id, operation_id, payload_fingerprint, summary_json)
      VALUES (?1, ?2, 'leave_started', ?3, ?4, ?5, NULL, 'direct', NULL, NULL, 'legacy-leave', ?6, ?7)`)
      .bind(
        actionId,
        props.employeeId,
        props.startsOn,
        recordedAt,
        props.actorAccountId,
        "a".repeat(64),
        JSON.stringify({ kind: "leave_started", eventOn: props.startsOn, status: "leave" }),
      ),
    database
      .prepare(`INSERT INTO company_employee_status_period_versions
      (period_id, revision, employment_period_id, employee_id, status, starts_on, ends_on, is_void,
       recorded_by_action_id, recorded_at)
      SELECT period_id, 2, employment_period_id, employee_id, status, starts_on, ?2, 0, ?3, ?4
      FROM company_employee_status_period_versions WHERE employment_period_id = ?1 AND revision = 1`)
      .bind(props.employmentId, props.startsOn, actionId, recordedAt),
    database
      .prepare(`INSERT INTO company_employee_status_period_versions
      (period_id, revision, employment_period_id, employee_id, status, starts_on, ends_on, is_void,
       recorded_by_action_id, recorded_at)
      VALUES (?1, 1, ?2, ?3, 'leave', ?4, NULL, 0, ?5, ?6)`)
      .bind(periodId, props.employmentId, props.employeeId, props.startsOn, actionId, recordedAt),
    database
      .prepare("UPDATE company_employments SET status = 'ON_LEAVE', updated_at = ?2 WHERE id = ?1")
      .bind(props.employmentId, props.occurredAt.getTime()),
  ]
}
