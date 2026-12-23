import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/domain/services/system-workflow-writer.service"
import { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type ApplicationError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { StartSystemProcedure } from "@open-base/core/system/workflow/interface/operations/start-system-procedure"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { PersonnelActionRequestRecordAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-record.adapter"
import { CompanyRevisionGuard } from "@open-base/core/company/revision/interface/operations/company-revision-guard"
import type { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"

type PersonnelActionRequest = Readonly<{
  id: string
  systemProposalSeriesId: string
  targetEmployeeId: EmployeeId | null
  subjectSnapshotJson: string | null
  targetDepartmentCode: string | null
  kind: string
  payloadJson: string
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

type FirstTask = Parameters<StartSystemProcedure["execute"]>[0]["firstTask"]

type StartProps = Readonly<{
  procedure: Readonly<{ key: string; revision: number }>
  body: unknown
  accountId: AccountIdValue["value"]
  createdAt: Date
  firstTask: FirstTask
  request: PersonnelActionRequest
  authorityGuards: ReadonlyArray<D1PreparedStatement>
  audit: SystemAuditEventValue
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

  start(props: StartProps) {
    return new StartSystemProcedure(this.c, { writer: this.createWriter(props) }).execute({
      seriesId: props.request.systemProposalSeriesId,
      version: 1,
      procedureKey: props.procedure.key,
      procedureRevision: props.procedure.revision,
      body: props.body,
      createdByAccountId: props.accountId,
      supersedesProposalId: null,
      createdAt: props.createdAt,
      firstTask: props.firstTask,
      subject: {
        context: "company",
        kind: "personnel-action-request",
        id: props.request.id,
        version: "1",
      },
    })
  }

  private createWriter(props: StartProps): SystemWorkflowWriter {
    const workflow = new SystemWorkflow(this.c).withGuards({ startGuards: props.authorityGuards })

    return {
      start: async (input) => {
        const systemStatements = workflow.prepareStartStatements(input)
        const finalNumberRead = systemStatements.at(-1)

        if (finalNumberRead === undefined) {
          return new Error("System proposal number read is missing")
        }

        const companyRevisionGuards = this.prepareCompanyRevisionGuards(
          props.request.baseCompanyRevision,
        )

        if (companyRevisionGuards instanceof Error) {
          return companyRevisionGuards
        }

        try {
          const results = await this.c.env.DB.batch<{ number: number }>([
            ...companyRevisionGuards,
            ...systemStatements.slice(0, -1),
            new PersonnelActionRequestRecordAdapter(this.c).prepareInsert(props.request),
            abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
            ...new SystemAuditWriter(this.c).prepareAppend(props.audit),
            finalNumberRead,
          ])

          return results.at(-1)?.results.at(0)?.number ?? new Error("proposal number is missing")
        } catch (cause) {
          return cause instanceof Error
            ? cause
            : new Error("failed to create personnel action request", { cause })
        }
      },
      decide: (input) => workflow.decide(input),
      cancel: (input) => workflow.cancel(input),
      reassign: (input) => workflow.reassign(input),
    }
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
