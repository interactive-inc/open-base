import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import type { PersonnelActionKind } from "@open-base/core/company/employment/domain/values/personnel-action-kind.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"

type ListedAction = PersonnelActionRecord & {
  rowId: number
  corrected: boolean
}

type CorrectedAction = Pick<PersonnelActionRecord, "id" | "employeeId" | "kind">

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
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT ${selectedActionColumns} FROM company_personnel_actions WHERE operation_id = ${operationId}`,
      ).first<PersonnelActionRow>()

      return row === null ? null : toAction(row)
    } catch (cause) {
      return repositoryError(cause)
    }
  }

  /** `id` の発令と、それが訂正した発令。訂正の訂正では、最初の発令までさかのぼる。 */
  async listCorrected(id: string): Promise<ReadonlyArray<CorrectedAction> | CompanyOperationError> {
    try {
      const actions = await toD1Statement(
        this.c.env.DB,
        sql`WITH RECURSIVE corrected (id, employeeId, kind, corrects_action_id) AS (
            SELECT id, employee_id, kind, corrects_action_id FROM company_personnel_actions WHERE id = ${id}
            UNION
            SELECT action.id, action.employee_id, action.kind, action.corrects_action_id
            FROM corrected JOIN company_personnel_actions AS action ON action.id = corrected.corrects_action_id
          )
          SELECT id, employeeId, kind FROM corrected`,
      ).all<CorrectedAction>()

      return actions.results
    } catch (cause) {
      return repositoryError(cause)
    }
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
}
