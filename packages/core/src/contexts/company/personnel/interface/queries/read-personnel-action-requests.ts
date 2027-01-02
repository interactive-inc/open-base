import { PersonnelActionRequestRecordAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-record.adapter"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import { UnexpectedError } from "@open-base/core/lib/errors"
import { ReadSystemWorkflowReferences } from "@open-base/core/approval/workflow/interface/queries/read-system-workflow-references"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

type Props = Readonly<{
  session: CompanySessionValue
  targetEmployeeCode?: string
  status?: PersonnelActionRequestRecord["status"]
  limit: number
}>

/** Company申請とSystemの判断状態を、現在の参加者scopeで一覧へ合成する。 */
export class ReadPersonnelActionRequests {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ReadonlyArray<PersonnelActionRequestRecord> | UnexpectedError> {
    try {
      const rows = await new PersonnelActionRequestRecordAdapter(this.c).list()

      if (rows instanceof Error) {
        return new UnexpectedError("人事変更申請の一覧を取得できません", { cause: rows })
      }

      const workflowReferences = new ReadSystemWorkflowReferences(this.c)

      const workflows = await workflowReferences.readSystemWorkflowReferences({
        numbers: rows.map((row) => row.application_id),
        actorAccountId: props.session.accountId,
        includeAll: props.session.hasPermission("employee:lifecycle:read:all"),
        at: new Date(this.c.env.NOW ?? Date.now()),
      })

      if (workflows instanceof Error) {
        return new UnexpectedError("人事変更申請の一覧を取得できません", { cause: workflows })
      }

      const workflowByNumber = new Map(workflows.map((workflow) => [workflow.number, workflow]))
      const visibleRows = rows.filter((row) => workflowByNumber.has(row.application_id))

      const employees = await new CompanyEmployeeDirectory(this.c).findForEmployeeIds(
        visibleRows.flatMap((row) =>
          row.target_employee_id === null
            ? [row.requested_by_employee_id]
            : [row.target_employee_id, row.requested_by_employee_id],
        ),
      )

      if (employees instanceof Error) {
        return new UnexpectedError("人事変更申請の人物情報を取得できません", { cause: employees })
      }

      const employeeById = new Map(employees.map((employee) => [employee.id, employee]))
      const requests: PersonnelActionRequestRecord[] = []

      for (const row of visibleRows) {
        const workflow = workflowByNumber.get(row.application_id)

        if (workflow === undefined) {
          continue
        }

        const target =
          row.target_employee_id === null ? null : employeeById.get(row.target_employee_id)

        const requester = employeeById.get(row.requested_by_employee_id)

        const targetCode =
          row.target_employee_id === null ? row.target_employee_code : target?.employeeCode

        const targetName =
          row.target_employee_id === null ? row.target_employee_name : target?.officialName

        if (targetCode == null || targetName == null || requester?.employeeCode == null) {
          return new UnexpectedError("人事変更申請の人物情報を取得できません")
        }

        if (props.targetEmployeeCode !== undefined && targetCode !== props.targetEmployeeCode) {
          continue
        }

        const action = PersonnelActionInputValue.create(JSON.parse(row.payload_json))

        if (
          action instanceof Error ||
          row.system_proposal_series_id === null ||
          row.system_proposal_series_id !== workflow.seriesId ||
          row.payload_fingerprint === null ||
          row.base_employee_revision === null
        ) {
          return new UnexpectedError("人事変更申請の保存データが不正です")
        }

        const withdrawnAt =
          row.withdrawn_at ??
          (workflow.cancelledAt === null
            ? null
            : Math.floor(workflow.cancelledAt.getTime() / 1_000))

        const status: PersonnelActionRequestRecord["status"] =
          withdrawnAt !== null
            ? "withdrawn"
            : workflow.status === "pending"
              ? "pending"
              : workflow.status === "approved" || workflow.status === "executed"
                ? "approved"
                : "rejected"

        if (props.status !== undefined && props.status !== status) {
          continue
        }

        requests.push({
          id: row.id,
          applicationId: row.application_id,
          systemProposalSeriesId: row.system_proposal_series_id,
          systemCaseId: workflow.caseId,
          proposalDigest: workflow.proposalDigest,
          targetEmployeeId: row.target_employee_id,
          targetEmployeeCode: targetCode,
          targetEmployeeName: targetName,
          targetDepartmentCode: row.target_department_code,
          kind: row.kind,
          action: action.action,
          payloadFingerprint: row.payload_fingerprint,
          requestedByEmployeeId: row.requested_by_employee_id,
          requestedByEmployeeCode: requester.employeeCode,
          requestedByEmployeeName: requester.officialName,
          baseEmployeeRevision: row.base_employee_revision,
          baseOrganizationRevision: row.base_organization_revision,
          baseCompanyRevision: row.base_company_revision,
          status,
          currentStep: workflow.currentTaskKey,
          createdAt: row.created_at,
          appliedActionId: row.applied_action_id,
          withdrawnAt,
        })

        if (requests.length === props.limit) {
          break
        }
      }

      return requests
    } catch (cause) {
      return new UnexpectedError("人事変更申請の一覧を取得できません", { cause })
    }
  }
}
