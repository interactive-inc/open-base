import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { UndecidableWorkflowStepError } from "@open-base/core/company/procedure/domain/errors"
import { ApplicationSubjectValue } from "@open-base/core/company/procedure/domain/values/application-subject.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { ReadProcedureParticipantsAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/read-procedure-participants.adapter"
import { ResolveCompanyProcedureTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-task.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import {
  type InvalidProcedurePayloadError,
  InvalidSystemProposalError,
  InvalidSystemWorkflowError,
} from "@open-base/core/approval/workflow/domain/errors"
import { ProcedureInputSchemaValue } from "@open-base/core/approval/workflow/domain/values/procedure-input-schema.value"
import { PrepareWorkflowStart } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-start"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"
import { ReadSystemProcedure } from "@open-base/core/approval/workflow/interface/queries/read-system-procedure"

type Props = Readonly<{
  procedureKey: string
  /** 呼ぶ業務が承認の後に行う操作。普通の申請では null。違う操作の手続きは断る。 */
  completionOperationKey: string | null
  body: unknown
  /** 業務が自分の記録を案件の対象にするとき、その記録と版を渡す。null なら申請の案件になる。 */
  subject: Readonly<{ context: string; kind: string; id: string; version: string }> | null
  /** 新しい申請の系列。再送を見分けるときに渡し、null なら採番する。 */
  seriesId: string | null
  /** 出し直す前の版の案件。新しく出すときは null。 */
  previousCaseId: string | null
  applicant: Readonly<{ accountId: AccountIdValue["value"]; employeeId: EmployeeId }>
  /** 判断する人の資格を、誰に対して見るか。null なら申請者。 */
  authoritySubject: ProcedureAuthoritySubject | null
  startedAt: Date
}>

/**
 * 会社の手続きに沿って申請を出す文を作る。手続きは今の版を使い、最初の段階と判断できる人を、今の会社から決める。
 * 保存はしない。返す `guards` を先頭に、業務の文と並べて `SaveWorkflowCase` で保存する。
 */
export class PrepareProcedureStart {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const procedure = await new ReadSystemProcedure(this.c).execute({ key: props.procedureKey })

    if (procedure instanceof Error) {
      return new UnexpectedError("failed to find application template", { cause: procedure })
    }

    if (procedure === null) {
      return new NotFoundError("template not found", "template_not_found")
    }

    if (procedure.completionOperationKey !== props.completionOperationKey) {
      return new ConflictError(
        "system template requires its dedicated request route",
        "system_template_requires_dedicated_route",
      )
    }

    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(procedure.decisionPolicyJson))

    if (policy instanceof Error) {
      return new UnexpectedError("invalid application template", { cause: policy })
    }

    // 承認の後の操作がある手続きの本文は、作った業務が確かめている。
    const body =
      procedure.completionOperationKey === null
        ? this.normalize(procedure.inputSchemaJson, props.body)
        : props.body

    if (body instanceof Error) {
      return new UnprocessableError("payload does not match template schema", "invalid_payload", {
        cause: body,
      })
    }

    const participants = await new ReadProcedureParticipantsAdapter(this.c).execute({
      accountIds: [props.applicant.accountId],
      at: props.startedAt,
    })

    if (participants instanceof Error) {
      return new UnexpectedError("failed to find applicant", { cause: participants })
    }

    const applicant = participants.get(props.applicant.accountId)

    if (applicant?.id !== props.applicant.employeeId) {
      return new ForbiddenError("cannot submit as another employee", "forbidden")
    }

    const first = await new ResolveCompanyProcedureTaskAdapter(this.c).execute({
      policy,
      payload: body,
      applicant,
      authoritySubject: props.authoritySubject,
      priorDeciderIds: [],
      afterTaskKey: null,
      openedAt: props.startedAt,
    })

    if (first === null || first instanceof Error) {
      return this.unresolvable(first)
    }

    const previous =
      props.previousCaseId === null
        ? null
        : await new FindWorkflowCase(this.c).execute({ caseId: props.previousCaseId })

    // 前の版を読めないまま進めると、別の系列の申請になる。
    if (previous instanceof Error || (previous === null && props.previousCaseId !== null)) {
      return new UnexpectedError("failed to load the previous System case", { cause: previous })
    }

    const seriesId = previous?.proposal.seriesId ?? props.seriesId ?? this.c.var.uuid()

    const started = await new PrepareWorkflowStart(this.c).execute({
      seriesId,
      previous,
      procedureKey: procedure.key,
      procedureRevision: procedure.revision,
      body,
      createdByAccountId: props.applicant.accountId,
      createdAt: props.startedAt,
      firstTask: first.task,
      subject:
        props.subject ??
        new ApplicationSubjectValue({
          seriesId,
          version: (previous?.proposal.version ?? 0) + 1,
        }),
    })

    // 候補が多すぎるなどで最初の段階を開けない。手続きを直せば出せる。
    if (started instanceof InvalidSystemWorkflowError) {
      return this.unresolvable(started)
    }

    if (started instanceof InvalidSystemProposalError && started.code === "payload_too_large") {
      return new PayloadTooLargeError("application payload is too large", "record_too_large", {
        cause: started,
      })
    }

    return started instanceof Error
      ? new UnexpectedError("failed to prepare System procedure", { cause: started })
      : { ...started, guards: first.guards }
  }

  private normalize(
    inputSchemaJson: string,
    body: unknown,
  ): Readonly<Record<string, unknown>> | InvalidProcedurePayloadError {
    const schema = ProcedureInputSchemaValue.create(JSON.parse(inputSchemaJson))

    return schema instanceof Error ? schema : schema.normalize(body)
  }

  private unresolvable(cause: Error | null): UnprocessableError {
    return new UnprocessableError(
      // 足りない項目が分かれば、申請者は書き足して出し直せる。
      cause instanceof UndecidableWorkflowStepError
        ? cause.message
        : "application workflow has no eligible decision step",
      "workflow_unresolvable",
      { cause },
    )
  }
}
