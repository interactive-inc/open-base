import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { lifecycleChanges } from "@open-base/core/database/statements/company/personnel/lifecycle-changes"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { companyId } from "@open-base/core/company/kernel/lib/company-id"

type Props = Readonly<{
  employeeId: string
  employmentId: string
  effectiveOn: CalendarDate
  status: "active" | "leave"
  occurredAt: Date
  actorAccountId: string | null
  operationId: string
  reason: string
}>

export type InitialEmploymentAction = Readonly<{
  actionId: string
  /** 発令の行と改訂番号 0 の文。従業員の投影の後、雇用の投影の前に置く。 */
  statements: ReadonlyArray<D1PreparedStatement>
}>

/**
 * 最初の雇用の発令（initial_state）と改訂番号だけを記録する。
 *
 * 従業員と雇用の表、期間は公開 resource の投影が書く。発令は、その従業員にまだ発令、雇用期間、
 * 改訂番号が無いときだけ記録し、既にあれば batch 全体を中断する。
 */
export class InitialEmploymentActionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(props: Props): Promise<InitialEmploymentAction | Error> {
    if (
      !CalendarDateValue.isValid(props.effectiveOn) ||
      !Number.isFinite(props.occurredAt.getTime()) ||
      props.operationId.length === 0 ||
      props.operationId.length > 128 ||
      props.reason.trim().length === 0 ||
      props.reason.length > 2000
    ) {
      return new Error("invalid initial employment fact")
    }
    const summary = CanonicalSystemJsonValue.create({
      kind: "initial_state",
      department: null,
      positionTitle: null,
      managerEmployeeCode: null,
      eventOn: props.effectiveOn,
      status: props.status,
      employeeId: props.employeeId,
      employmentId: props.employmentId,
      actorAccountId: props.actorAccountId,
      reason: props.reason,
    })
    if (summary instanceof Error) return summary
    const fingerprint = await ProposalDigestValue.create(summary)
    if (fingerprint instanceof Error) return fingerprint
    const actionId = companyId.generateCompanyId("initial-employment", fingerprint.toString())
    const recordedAt = Math.floor(props.occurredAt.getTime() / 1000)

    return {
      actionId,
      statements: [
        toD1Statement(
          this.c.env.DB,
          lifecycleChanges.recordInitialAction({
            actionId,
            employeeId: props.employeeId,
            eventOn: props.effectiveOn,
            recordedAt,
            recordedByAccountId: props.actorAccountId,
            operationId: props.operationId,
            payloadFingerprint: fingerprint.toString(),
            summaryJson: summary.toString(),
          }),
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
        toD1Statement(
          this.c.env.DB,
          lifecycleChanges.initializeBootstrapRevision({
            employeeId: props.employeeId,
            updatedAt: recordedAt,
          }),
        ),
      ],
    }
  }
}
