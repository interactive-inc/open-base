import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, NotFoundError, UnprocessableError } from "@open-base/core/lib/errors"
import { PrepareProcedureStart } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-start"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { PersonnelActionRequestRecordAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-record.adapter"
import { CompanyRevisionGuard } from "@open-base/core/company/revision/interface/operations/company-revision-guard"

type PersonnelActionRequest = Readonly<{
  id: string
  systemProposalSeriesId: string
  targetEmployeeId: EmployeeId | null
  subjectSnapshotJson: string | null
  targetDepartmentCode: string | null
  kind: string
  payloadFingerprint: string
  requestedByEmployeeId: EmployeeId
  baseEmployeeRevision: number
  baseOrganizationRevision: number | null
  baseCompanyRevision: number | null
  createdAt: number
}>

type StartProps = Readonly<{
  body: unknown
  accountId: AccountIdValue["value"]
  createdAt: Date
  request: PersonnelActionRequest
  effectiveOn: string
}>

/** 人事変更の申請を会社の手続きで始め、同じD1 batchで、申請、確認した会社版、監査を保存する。 */
export class PersonnelActionRequestWorkflowAdapter {
  private static readonly procedureKey = new ProcedureKeyValue({
    value: "personnel_action_request",
  }).value
  private static readonly operationKey = "company.personnel-action.apply"

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 保存できた申請の番号と、最初の段階を返す。 */
  async start(
    props: StartProps,
  ): Promise<Readonly<{ applicationId: number; currentStep: string | null }> | Error> {
    const guards = this.prepareCompanyRevisionGuards(props.request.baseCompanyRevision)

    if (guards instanceof Error) {
      return guards
    }

    const started = await new PrepareProcedureStart(this.c).execute({
      procedureKey: PersonnelActionRequestWorkflowAdapter.procedureKey,
      completionOperationKey: PersonnelActionRequestWorkflowAdapter.operationKey,
      body: props.body,
      subject: {
        context: "company",
        kind: "personnel-action-request",
        id: props.request.id,
        version: "1",
      },
      seriesId: props.request.systemProposalSeriesId,
      previousCaseId: null,
      applicant: {
        accountId: props.accountId,
        employeeId: props.request.requestedByEmployeeId,
      },
      authoritySubject: {
        employeeId: props.request.targetEmployeeId,
        departmentCode: props.request.targetDepartmentCode,
        excludedEmployeeIds: new Set(
          props.request.targetEmployeeId === null ? [] : [props.request.targetEmployeeId],
        ),
      },
      startedAt: props.createdAt,
    })

    if (started instanceof NotFoundError || started instanceof ConflictError) {
      return new UnprocessableError(
        "人事変更申請手続が構成されていません",
        "workflow_unresolvable",
        { cause: started },
      )
    }

    if (started instanceof Error) {
      return started
    }

    const records = new PersonnelActionRequestRecordAdapter(this.c)

    const saved = await new SaveWorkflowCase(this.c).execute({
      before: [...this.c.var.revisions.access.guards, ...guards, ...started.guards],
      statements: started.statements,
      after: [
        // DBが、提案の本文と一字も違わないことを確かめる。
        records.prepareInsert({
          ...props.request,
          payloadJson: started.workflowCase.proposal.bodyJson,
        }),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
        ...this.c.var.revisions.access.audit({
          targetType: "employee",
          targetId: props.request.targetEmployeeId,
          revision: props.request.baseEmployeeRevision,
          action: "employee.lifecycle.requested",
          metadata: { actionKind: props.request.kind, effectiveOn: props.effectiveOn },
        }),
      ],
    })

    if (saved instanceof Error) {
      return saved
    }

    const applicationId = await records.readApplicationId(props.request.id)

    return applicationId instanceof Error
      ? applicationId
      : { applicationId, currentStep: started.workflowCase.pendingTask?.key ?? null }
  }

  private prepareCompanyRevisionGuards(
    expectedRevision: number | null,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    if (expectedRevision === null) {
      return []
    }

    const guard = new CompanyRevisionGuard(this.c).statement({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      expectedRevision,
    })

    return guard instanceof Error ? guard : [guard]
  }
}
