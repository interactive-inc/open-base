import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type ApplicationError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { PrepareWorkflowStart } from "@open-base/core/system/workflow/interface/operations/prepare-workflow-start"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { PersonnelActionRequestRecordAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-record.adapter"
import { CompanyRevisionGuard } from "@open-base/core/company/revision/interface/operations/company-revision-guard"
import type { ResolvedDecisionTask } from "@open-base/core/system/workflow/domain/values/resolved-decision-task.value"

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

type FirstTaskProps = Omit<
  Parameters<ResolveCompanyProcedureTask["resolveCompanyProcedureTask"]>[0],
  "afterTaskKey"
>

type StartProps = Readonly<{
  procedure: Readonly<{ key: string; revision: number }>
  body: unknown
  accountId: AccountIdValue["value"]
  createdAt: Date
  firstTask: ResolvedDecisionTask
  request: PersonnelActionRequest
  effectiveOn: string
  authorityGuards: ReadonlyArray<D1PreparedStatement>
}>

/** 人事変更の申請が使う手続きを読み、Systemの提案と同じD1 batchで、申請、確認した会社版、監査を保存する。 */
export class PersonnelActionRequestWorkflowAdapter {
  private static readonly procedureKey = new ProcedureKeyValue({
    value: "personnel_action_request",
  }).value
  private static readonly operationKey = "company.personnel-action.apply"

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 公開中の人事変更申請の手続きを、会社の判断方針に読み替えて返す。 */
  async readProcedure(): Promise<
    | Readonly<{ key: string; revision: number; policy: CompanyProcedureDecisionValue }>
    | ApplicationError
  > {
    const procedure = await new ReadSystemProcedure(this.c).execute({
      key: PersonnelActionRequestWorkflowAdapter.procedureKey,
    })

    if (procedure instanceof Error) {
      return new UnexpectedError("人事変更申請手続を取得できません", { cause: procedure })
    }

    if (
      procedure === null ||
      procedure.completionOperationKey !== PersonnelActionRequestWorkflowAdapter.operationKey
    ) {
      return new UnprocessableError("人事変更申請手続が構成されていません", "workflow_unresolvable")
    }

    let policyInput: unknown

    try {
      policyInput = JSON.parse(procedure.decisionPolicyJson)
    } catch (cause) {
      return new UnexpectedError("人事変更申請手続が不正です", { cause })
    }

    const policy = CompanyProcedureDecisionValue.parse(policyInput)

    return policy instanceof Error
      ? new UnexpectedError("人事変更申請手続が不正です", { cause: policy })
      : { key: procedure.key, revision: procedure.revision, policy }
  }

  /** 最初に判断する人と、その資格の証拠を決める。 */
  async resolveFirstTask(props: FirstTaskProps) {
    const task = await new ResolveCompanyProcedureTask(this.c).resolveCompanyProcedureTask({
      ...props,
      afterTaskKey: null,
    })

    return task instanceof Error || task === null
      ? new UnprocessableError("適用可能な承認手順がありません", "workflow_unresolvable", {
          cause: task instanceof Error ? task : undefined,
        })
      : task
  }

  /** 保存できた申請の番号を返す。 */
  async start(props: StartProps): Promise<number | Error> {
    const guards = this.prepareCompanyRevisionGuards(props.request.baseCompanyRevision)

    if (guards instanceof Error) {
      return guards
    }

    const started = await new PrepareWorkflowStart(this.c).execute({
      seriesId: props.request.systemProposalSeriesId,
      previous: null,
      procedureKey: props.procedure.key,
      procedureRevision: props.procedure.revision,
      body: props.body,
      createdByAccountId: props.accountId,
      createdAt: props.createdAt,
      firstTask: props.firstTask,
      subject: {
        context: "company",
        kind: "personnel-action-request",
        id: props.request.id,
        version: "1",
      },
    })

    if (started instanceof Error) {
      return started
    }

    const records = new PersonnelActionRequestRecordAdapter(this.c)

    const saved = await new SaveWorkflowCase(this.c).execute({
      before: [...this.c.var.revisions.access.guards, ...guards, ...props.authorityGuards],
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

    return saved instanceof Error ? saved : records.readApplicationId(props.request.id)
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
