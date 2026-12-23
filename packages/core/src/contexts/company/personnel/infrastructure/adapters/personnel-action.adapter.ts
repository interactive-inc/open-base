import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"
import type { PersonnelActionKind } from "@open-base/core/company/employment/domain/values/personnel-action-kind.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"

type ListedAction = PersonnelActionRecord & {
  rowId: number
  corrected: boolean
}

type PersonnelActionRow = {
  id: string
  employee_id: EmployeeId
  kind: PersonnelActionKind
  event_on: string
  recorded_at: number
  recorded_by_account_id: string | null
  requested_by_employee_id: EmployeeId | null
  source_type: PersonnelActionRecord["sourceType"]
  source_application_id: number | null
  corrects_action_id: string | null
  operation_id: string
  payload_fingerprint: string
  summary_json: string
}

type PersonnelActionListRow = PersonnelActionRow & {
  action_row_id: number
  is_corrected: number
}

type BaseVersionRow = {
  period_id: string
  revision: number
  starts_on: string
  ends_on: string | null
  is_void: number
  recorded_by_action_id: string
  recorded_at: number
}

type EmploymentVersionRow = BaseVersionRow & { employee_id: EmployeeId }
type StatusVersionRow = EmploymentVersionRow & {
  employment_period_id: string
  status: "active" | "leave"
}
type AssignmentVersionRow = EmploymentVersionRow & {
  employment_id: EmploymentId
  organization_unit_id: string
  organization_unit_code: string
  assignment_type: "PRIMARY" | "CONCURRENT"
  position_title: string | null
  manager_employee_id: EmployeeId | null
}
type ResponsibilityVersionRow = BaseVersionRow & {
  employment_id: EmploymentId
  organization_unit_id: string
  organization_unit_code: string
  responsibility_type: string
  employee_id: EmployeeId
}

function repositoryError(cause: unknown): CompanyOperationError {
  return new CompanyUnexpectedError("人事発令の読み取りに失敗しました", { cause })
}

function toAction(row: PersonnelActionRow): PersonnelActionRecord | CompanyOperationError {
  try {
    return {
      id: row.id,
      employeeId: row.employee_id,
      kind: row.kind,
      eventOn: row.event_on,
      recordedAt: row.recorded_at,
      recordedByAccountId:
        row.recorded_by_account_id === null
          ? null
          : new AccountIdValue({ value: row.recorded_by_account_id }).value,
      requestedByEmployeeId: row.requested_by_employee_id,
      sourceType: row.source_type,
      sourceApplicationId: row.source_application_id,
      correctsActionId: row.corrects_action_id,
      operationId: row.operation_id,
      payloadFingerprint: row.payload_fingerprint,
      summary: PersonnelActionSummaryValue.restore(JSON.parse(row.summary_json)).detail,
    }
  } catch (cause) {
    return repositoryError(cause)
  }
}

function base(row: BaseVersionRow) {
  return {
    periodId: row.period_id,
    revision: row.revision,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    isVoid: row.is_void === 1,
    recordedByActionId: row.recorded_by_action_id,
    recordedAt: row.recorded_at,
  }
}

function employment(row: EmploymentVersionRow): LifecycleSchedule["employments"][number] {
  return {
    ...base(row),
    employeeId: row.employee_id,
    employmentId: WorkforceIdValue.restoreOpaque("employment", row.period_id),
  }
}

function status(row: StatusVersionRow): LifecycleSchedule["statuses"][number] {
  return {
    ...employment(row),
    employmentPeriodId: WorkforceIdValue.restoreOpaque("employment", row.employment_period_id),
    status: row.status,
  }
}

function assignment(row: AssignmentVersionRow): LifecycleSchedule["assignments"][number] {
  return {
    ...employment(row),
    employmentPeriodId: row.employment_id,
    organizationUnitId: WorkforceIdValue.restoreOpaque(
      "organization_unit",
      row.organization_unit_id,
    ),
    departmentCode: row.organization_unit_code,
    assignmentType: row.assignment_type === "PRIMARY" ? "primary" : "concurrent",
    positionTitle: row.position_title,
    managerEmployeeId: row.manager_employee_id,
  }
}

function responsibility(
  row: ResponsibilityVersionRow,
): LifecycleSchedule["responsibilities"][number] {
  return {
    ...base(row),
    employmentId: row.employment_id,
    organizationUnitId: WorkforceIdValue.restoreOpaque(
      "organization_unit",
      row.organization_unit_id,
    ),
    departmentCode: row.organization_unit_code,
    responsibilityType:
      row.responsibility_type === "MANAGER"
        ? "department_manager"
        : new WorkforceResponsibilityTypeValue({ type: row.responsibility_type }).type,
    employeeId: row.employee_id,
  }
}

function mutationsFromRows<Row extends BaseVersionRow, Period>(props: {
  rows: ReadonlyArray<Row>
  actionId: string
  periodType: LifecycleVersionMutation["periodType"]
  convert: (row: Row) => Period
}): ReadonlyArray<LifecycleVersionMutation> {
  const byKey = new Map(props.rows.map((row) => [`${row.period_id}:${row.revision}`, row]))

  return props.rows
    .filter((row) => row.recorded_by_action_id === props.actionId)
    .map((row) => ({
      periodType: props.periodType,
      before:
        row.revision === 1
          ? null
          : props.convert(byKey.get(`${row.period_id}:${row.revision - 1}`) as Row),
      after: props.convert(row),
    })) as ReadonlyArray<LifecycleVersionMutation>
}

const actionColumns = `
  id, employee_id, kind, event_on, recorded_at, recorded_by_account_id,
  requested_by_employee_id, source_type, source_application_id, corrects_action_id,
  operation_id, payload_fingerprint, summary_json`
// 列の一覧は上の固定の文字列だけから作る。値を含まない。
const selectedActionColumns = sql.raw(actionColumns)
const qualifiedActionColumns = sql.raw(
  actionColumns
    .split(",")
    .map((column) => `action.${column.trim()}`)
    .join(", "),
)

export class PersonnelActionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findByOperationId(
    operationId: string,
  ): Promise<PersonnelActionRecord | null | CompanyOperationError> {
    return this.findWhere("operation_id", operationId)
  }

  async findById(id: string): Promise<PersonnelActionRecord | null | CompanyOperationError> {
    return this.findWhere("id", id)
  }

  async maxRowIdForEmployee(props: {
    employeeId: EmployeeId
    from: string | null
    to: string | null
  }): Promise<number | CompanyOperationError> {
    try {
      return (
        (await toD1Statement(
          this.c.env.DB,
          sql`SELECT COALESCE(MAX(rowid), 0) AS max_row_id
             FROM company_personnel_actions
             WHERE employee_id = ${props.employeeId}
               AND (${props.from} IS NULL OR event_on >= ${props.from})
               AND (${props.to} IS NULL OR event_on <= ${props.to})`,
        ).first<number>("max_row_id")) ?? 0
      )
    } catch (cause) {
      return repositoryError(cause)
    }
  }

  async listForEmployee(props: {
    employeeId: EmployeeId
    from: string | null
    to: string | null
    anchorRowId: number
    position: { eventOn: string; recordedAt: number; id: string } | null
    limit: number
  }): Promise<ReadonlyArray<ListedAction> | CompanyOperationError> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT action.rowid AS action_row_id, ${qualifiedActionColumns},
                EXISTS (
                  SELECT 1 FROM company_personnel_actions AS correction
                  WHERE correction.corrects_action_id = action.id
                    AND correction.rowid <= ${props.anchorRowId}
                ) AS is_corrected
           FROM company_personnel_actions AS action
           WHERE action.employee_id = ${props.employeeId}
             AND (${props.from} IS NULL OR action.event_on >= ${props.from})
             AND (${props.to} IS NULL OR action.event_on <= ${props.to})
             AND action.rowid <= ${props.anchorRowId}
             AND (
               ${props.position?.eventOn ?? null} IS NULL
               OR action.event_on < ${props.position?.eventOn ?? null}
               OR (action.event_on = ${props.position?.eventOn ?? null} AND action.recorded_at < ${props.position?.recordedAt ?? null})
               OR (action.event_on = ${props.position?.eventOn ?? null} AND action.recorded_at = ${props.position?.recordedAt ?? null} AND action.id < ${props.position?.id ?? null})
             )
           ORDER BY action.event_on DESC, action.recorded_at DESC, action.id DESC
           LIMIT ${props.limit}`,
      ).all<PersonnelActionListRow>()

      const result: Array<ListedAction> = []

      for (const row of rows.results) {
        const action = toAction(row)

        if (action instanceof CompanyOperationError) {
          return action
        }

        result.push({ ...action, rowId: row.action_row_id, corrected: row.is_corrected === 1 })
      }

      return result
    } catch (cause) {
      return repositoryError(cause)
    }
  }

  private async findWhere(
    column: "id" | "operation_id",
    value: string,
  ): Promise<PersonnelActionRecord | null | CompanyOperationError> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT ${selectedActionColumns} FROM company_personnel_actions WHERE ${sql.identifier(column)} = ${value}`,
      ).first<PersonnelActionRow>()

      return row === null ? null : toAction(row)
    } catch (cause) {
      return repositoryError(cause)
    }
  }

  async hasCorrection(actionId: string): Promise<boolean | CompanyOperationError> {
    try {
      return (
        ((await toD1Statement(
          this.c.env.DB,
          sql`SELECT COUNT(*) AS count FROM company_personnel_actions WHERE corrects_action_id = ${actionId}`,
        ).first<number>("count")) ?? 0) > 0
      )
    } catch (cause) {
      return repositoryError(cause)
    }
  }

  async loadMutationsForAction(
    actionId: string,
  ): Promise<ReadonlyArray<LifecycleVersionMutation> | CompanyOperationError> {
    try {
      const db = this.c.env.DB

      const results2 = await Promise.all([
        toD1Statement(
          db,
          sql`SELECT period_id, revision, employee_id, starts_on, ends_on, is_void,
                    recorded_by_action_id, recorded_at
             FROM company_employment_period_versions
             WHERE period_id IN (
               SELECT period_id FROM company_employment_period_versions WHERE recorded_by_action_id = ${actionId}
             ) ORDER BY period_id, revision`,
        ).all<EmploymentVersionRow>(),
        toD1Statement(
          db,
          sql`SELECT period_id, revision, employment_period_id, employee_id, status,
                    starts_on, ends_on, is_void, recorded_by_action_id, recorded_at
             FROM company_employee_status_period_versions
             WHERE period_id IN (
               SELECT period_id FROM company_employee_status_period_versions WHERE recorded_by_action_id = ${actionId}
             ) ORDER BY period_id, revision`,
        ).all<StatusVersionRow>(),
        toD1Statement(
          db,
          sql`SELECT period_id, revision, employment_id, employee_id, organization_unit_id,
                    (
                      SELECT unit.code
                      FROM company_organization_unit_period_versions AS unit
                      WHERE unit.organization_unit_id = assignment.organization_unit_id
                        AND unit.is_void = 0
                        AND unit.starts_on <= assignment.starts_on
                        AND (unit.ends_on IS NULL OR assignment.starts_on < unit.ends_on)
                        AND unit.revision = (
                          SELECT MAX(candidate.revision)
                          FROM company_organization_unit_period_versions AS candidate
                          WHERE candidate.period_id = unit.period_id
                        )
                      ORDER BY unit.starts_on DESC, unit.period_id DESC
                      LIMIT 1
                    ) AS organization_unit_code,
                    assignment_type, position_title, manager_employee_id, starts_on, ends_on,
                    is_void, recorded_by_action_id, recorded_at
             FROM company_organization_assignment_period_versions AS assignment
             WHERE period_id IN (
               SELECT period_id FROM company_organization_assignment_period_versions WHERE recorded_by_action_id = ${actionId}
             ) ORDER BY period_id, revision`,
        ).all<AssignmentVersionRow>(),
        toD1Statement(
          db,
          sql`SELECT period_id, revision, employment_id, employee_id, organization_unit_id,
                    (
                      SELECT unit.code
                      FROM company_organization_unit_period_versions AS unit
                      WHERE unit.organization_unit_id = responsibility.organization_unit_id
                        AND unit.is_void = 0
                        AND unit.starts_on <= responsibility.starts_on
                        AND (unit.ends_on IS NULL OR responsibility.starts_on < unit.ends_on)
                        AND unit.revision = (
                          SELECT MAX(candidate.revision)
                          FROM company_organization_unit_period_versions AS candidate
                          WHERE candidate.period_id = unit.period_id
                        )
                      ORDER BY unit.starts_on DESC, unit.period_id DESC
                      LIMIT 1
                    ) AS organization_unit_code,
                    responsibility_type,
                    starts_on, ends_on, is_void, recorded_by_action_id, recorded_at
             FROM company_organization_responsibility_period_versions AS responsibility
             WHERE period_id IN (
               SELECT period_id FROM company_organization_responsibility_period_versions WHERE recorded_by_action_id = ${actionId}
             ) ORDER BY period_id, revision`,
        ).all<ResponsibilityVersionRow>(),
      ])

      const employmentRows = results2[0]
      const statusRows = results2[1]
      const assignmentRows = results2[2]
      const responsibilityRows = results2[3]

      return [
        ...mutationsFromRows({
          rows: employmentRows.results,
          actionId,
          periodType: "employment",
          convert: employment,
        }),
        ...mutationsFromRows({
          rows: statusRows.results,
          actionId,
          periodType: "status",
          convert: status,
        }),
        ...mutationsFromRows({
          rows: assignmentRows.results,
          actionId,
          periodType: "assignment",
          convert: assignment,
        }),
        ...mutationsFromRows({
          rows: responsibilityRows.results,
          actionId,
          periodType: "responsibility",
          convert: responsibility,
        }),
      ]
    } catch (cause) {
      return repositoryError(cause)
    }
  }
}
