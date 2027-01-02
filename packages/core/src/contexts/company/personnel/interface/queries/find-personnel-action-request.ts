import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { personnelActionRequests } from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { sql } from "drizzle-orm"
import { ReadSystemWorkflowReferences } from "@open-base/core/approval/workflow/interface/queries/read-system-workflow-references"
import { CompanyEmployeeProfileSql } from "@open-base/core/company/workforce/interface/queries/company-employee-profile-sql"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import {
  CompanyUnexpectedError,
  CompanyConflictError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

type Props = Readonly<
  { session: CompanyPersonnelSession } & ({ id: string } | { applicationId: number })
>

export class FindPersonnelActionRequest {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** Company申請1件とSystem判断状態を、認可済みの表示recordへ合成する。 */
  async execute(
    props: Props,
  ): Promise<PersonnelActionRequestRecord | null | CompanyOperationError> {
    try {
      const byId = "id" in props

      // 対象者と申請者の従業員 code と氏名は、会社営業日の正本から読む。
      const effectiveOn = new ResolveCompanyBusinessDateService().resolve({
        now: this.c.var.now().toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

      if (effectiveOn instanceof Error) {
        return new CompanyUnexpectedError("人事変更申請を取得できません", { cause: effectiveOn })
      }

      const row = await toD1Statement(
        this.c.env.DB,
        sql`${new CompanyEmployeeProfileSql().execute({ businessDate: effectiveOn })}
       SELECT request.id, request.application_id, request.system_proposal_series_id,
              request.target_employee_id, request.target_department_code,
              COALESCE(target.employee_code, json_extract(request.subject_snapshot_json, '$.employeeCode'))
                AS target_employee_code,
              COALESCE(target.official_name, json_extract(request.subject_snapshot_json, '$.employeeName'))
                AS target_employee_name,
              request.kind, request.payload_json, request.payload_fingerprint,
              request.requested_by_employee_id,
              requester.employee_code AS requested_by_employee_code,
              requester.official_name AS requested_by_employee_name,
              request.base_employee_revision, request.base_organization_revision, request.base_company_revision,
              request.created_at, request.applied_action_id, request.withdrawn_at
       FROM ${personnelActionRequests} AS request
       LEFT JOIN employee_profiles AS target ON target.id = request.target_employee_id
       JOIN employee_profiles AS requester ON requester.id = request.requested_by_employee_id
       WHERE ${byId ? sql`request.id` : sql`request.application_id`} = ${byId ? props.id : props.applicationId}`,
      ).first<{
        id: string
        application_id: number
        system_proposal_series_id: string | null
        target_employee_id: EmployeeId | null
        target_department_code: string | null
        target_employee_code: string | null
        target_employee_name: string | null
        kind: string
        payload_json: string
        payload_fingerprint: string | null
        requested_by_employee_id: EmployeeId
        requested_by_employee_code: string
        requested_by_employee_name: string | null
        base_employee_revision: number | null
        base_organization_revision: number | null
        base_company_revision: number | null
        created_at: number
        applied_action_id: string | null
        withdrawn_at: number | null
      }>()

      if (row === null) {
        return null
      }

      if (row.requested_by_employee_name === null) {
        return new CompanyUnexpectedError("人事変更申請の申請者を解決できません")
      }

      const workflows = await new ReadSystemWorkflowReferences(this.c).readSystemWorkflowReferences(
        {
          numbers: [row.application_id],
          actorAccountId: props.session.accountId,
          includeAll: props.session.hasPermission("employee:lifecycle:read:all"),
          at: this.c.var.now(),
        },
      )

      if (workflows instanceof Error) {
        return new CompanyUnexpectedError("人事変更申請を取得できません", { cause: workflows })
      }

      const workflow = workflows.at(0)

      if (workflow === undefined) {
        return null
      }

      const payload: unknown = JSON.parse(row.payload_json)

      const missingContract = z.object({
        kind: z.enum(["hire", "rehire"]),
        employmentType: z.undefined().optional(),
      })

      if (
        z
          .union([
            missingContract,
            z.object({ kind: z.literal("corrected"), replacementAction: missingContract }),
          ])
          .safeParse(payload).success
      ) {
        return new CompanyConflictError(
          "雇用区分のない申請は実行できません。区分を確認して新しく申請してください",
          "personnel_action_contract_required",
        )
      }

      const action = PersonnelActionInputValue.create(payload)

      if (
        action instanceof Error ||
        row.system_proposal_series_id === null ||
        row.system_proposal_series_id !== workflow.seriesId ||
        row.payload_fingerprint === null ||
        row.target_employee_code === null ||
        row.target_employee_name === null ||
        row.base_employee_revision === null
      ) {
        return new CompanyUnexpectedError("人事変更申請の保存データが不正です")
      }

      const withdrawnAt =
        row.withdrawn_at ??
        (workflow.cancelledAt === null ? null : Math.floor(workflow.cancelledAt.getTime() / 1_000))

      return {
        id: row.id,
        applicationId: row.application_id,
        systemProposalSeriesId: row.system_proposal_series_id,
        systemCaseId: workflow.caseId,
        proposalDigest: workflow.proposalDigest,
        targetEmployeeId: row.target_employee_id,
        targetEmployeeCode: row.target_employee_code,
        targetEmployeeName: row.target_employee_name,
        targetDepartmentCode: row.target_department_code,
        kind: row.kind,
        action: action.action,
        payloadFingerprint: row.payload_fingerprint,
        requestedByEmployeeId: row.requested_by_employee_id,
        requestedByEmployeeCode: row.requested_by_employee_code,
        requestedByEmployeeName: row.requested_by_employee_name,
        baseEmployeeRevision: row.base_employee_revision,
        baseOrganizationRevision: row.base_organization_revision,
        baseCompanyRevision: row.base_company_revision,
        status:
          withdrawnAt !== null
            ? "withdrawn"
            : workflow.status === "pending"
              ? "pending"
              : workflow.status === "approved" || workflow.status === "executed"
                ? "approved"
                : "rejected",
        currentStep: workflow.currentTaskKey,
        createdAt: row.created_at,
        appliedActionId: row.applied_action_id,
        withdrawnAt,
      }
    } catch (cause) {
      return new CompanyUnexpectedError("人事変更申請を取得できません", { cause })
    }
  }
}
