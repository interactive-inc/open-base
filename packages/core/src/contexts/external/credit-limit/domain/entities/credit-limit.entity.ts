import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"

type Props = Readonly<{
  version: CreditLimitChangeValue
  /** 申請した人のアカウント。最初の版を記録した人から変わらない。 */
  requestedBy: string
}>

/**
 * 与信の限度額の一回の決定。申請は、申請した人だけが直せ、直すと承認を取り直す。承認されるか取り下げた後は版を足さず、額を
 * 改めるときは新しい決定を作る。取引先と通貨は最初の版から変えない。読んだ版が古いことは、承認を確かめる前にユースケースが断る。
 */
export class CreditLimitEntity {
  readonly version
  readonly requestedBy

  constructor(props: Props) {
    this.version = props.version
    this.requestedBy = props.requestedBy
    Object.freeze(this)
  }

  /** 最初の版。申請か、`waivesApproval` が真のときに限り、承認の番号の無い承認済みの決定を受ける。 */
  static open(
    command: CreditLimitChangeValue,
    context: Readonly<{ accountId: string; waivesApproval: boolean }>,
  ) {
    if (command.status === "withdrawn") {
      return new ConflictError("invalid_credit_limit_transition")
    }

    // 承認の番号は、承認に回した申請の版があって初めて確かめられる。
    if (command.application_number !== null) {
      return new ConflictError("credit_limit_approval_invalid")
    }

    if (command.status === "approved" && !context.waivesApproval) {
      return new ConflictError("credit_limit_approval_required")
    }

    return new CreditLimitEntity({ version: command, requestedBy: context.accountId })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /**
   * 承認に回す本文。申請の版でなければ null。版は追記だけで変えないので、決定の識別子と版で、承認する内容が一つに決まる。
   * 通貨と額は、額の大きさで承認する人を変えられるように、項目としても渡す。
   */
  get approvalPayload() {
    return this.version.status === "requested"
      ? {
          credit_limit_id: this.id,
          credit_limit_revision: this.revision,
          credit_limit_terms: JSON.stringify(this.version.terms),
          currency: this.version.currency,
          limit_minor: this.version.limit_minor,
        }
      : null
  }

  /** 次の版。承認の記録と取り下げは、申請の内容を変えない。 */
  change(
    command: CreditLimitChangeValue,
    context: Readonly<{
      accountId: string
      /** 承認の記録で、直前の申請の版を本文にした承認。 */
      approval: ApprovedSubmission | null
    }>,
  ) {
    const payload = this.approvalPayload

    if (!payload) {
      return new ConflictError("credit_limit_final")
    }

    if (command.status === "requested") {
      return this.correct(command, context.accountId)
    }

    if (!sameJson(command.terms, this.version.terms)) {
      return new ConflictError("invalid_credit_limit_transition")
    }

    if (
      command.status === "approved" &&
      !context.approval?.matches(command.application_number ?? undefined, payload)
    ) {
      return new ConflictError("credit_limit_approval_invalid")
    }

    return new CreditLimitEntity({ version: command, requestedBy: this.requestedBy })
  }

  /** 申請を直す。ほかの人が直せると、額を決めた人が自分で承認できてしまうので、本人に限る。 */
  private correct(command: CreditLimitChangeValue, accountId: string) {
    if (accountId !== this.requestedBy) {
      return new ConflictError("credit_limit_requester_only")
    }

    if (
      command.counterparty_id !== this.version.counterparty_id ||
      command.currency !== this.version.currency
    ) {
      return new ConflictError("invalid_credit_limit_transition")
    }

    return new CreditLimitEntity({ version: command, requestedBy: this.requestedBy })
  }
}
