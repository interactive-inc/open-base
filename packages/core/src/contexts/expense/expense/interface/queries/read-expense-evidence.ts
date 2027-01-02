import type { ExpenseEntity } from "@open-base/core/expense/expense/domain/entities/expense.entity"
import { ExpenseRepository } from "@open-base/core/expense/expense/infrastructure/repositories/expense.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"
import { AuthorizeSubmissionDecider } from "@open-base/core/approval/workflow/interface/queries/authorize-submission-decider"

type Reference = Pick<Props, "expenseId" | "revision" | "applicationNumber" | "procedure"> & {
  version?: number
}

type Props = Readonly<{
  expenseId: string
  revision: number
  attachmentId: string
  /** 全員の経費を見られるか。見られなければ、自分が立て替えた経費と、自分が判断する申請の版だけを見せる。 */
  readsEveryExpense: boolean
  /** 判断する人として開くときの、申請の番号。 */
  applicationNumber: number | undefined
  /** 経費の承認と取消に使う手続き。 */
  procedure: string | undefined
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/**
 * 経費の版が指す証憑を、取り出しを監査に残してから開く。立て替えた本人と全員の経費を見られる人のほかに、その版の承認か
 * 取消の申請を判断する人が開ける。判断する人に見せるのは申請が指す版の証憑だけで、ほかの経費は見せない。
 */
export class ReadExpenseEvidence {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 判断者に限り、申請と一致する版の証憑の書誌情報を、開示の監査と同じ時点で確かめて返す。 */
  async describe(props: Reference & { version: number }) {
    const expense = await new ExpenseRepository(this.c).find(props.expenseId, props.revision)

    if (!expense) {
      return null
    }

    const guard = await this.authorizeDecider(expense, props)

    if (!guard || guard instanceof Error) {
      return guard
    }

    await this.c.var.revisions.access.disclose(
      "expense",
      [{ id: props.expenseId, revision: props.revision }],
      [guard],
    )

    return expense.version.evidence.map((item) => ({
      attachment_id: item.attachment_id,
      file_name: item.file_name,
      content_type: item.content_type,
    }))
  }

  async execute(props: Props) {
    const expense = await new ExpenseRepository(this.c).find(props.expenseId, props.revision)

    const isVisible =
      props.readsEveryExpense ||
      expense?.claimant.account_id === this.c.var.revisions.access.accountId

    const decider = isVisible ? null : await this.authorizeDecider(expense, props)

    if (decider instanceof Error) {
      return decider
    }

    return new ReadLinkedAttachment(this.c).execute({
      reference:
        isVisible || decider !== null
          ? expense?.version.evidence.find((item) => item.attachment_id === props.attachmentId)
          : undefined,
      audit: {
        targetType: "expense",
        targetId: props.expenseId,
        revision: props.revision,
        action: "expense.evidence.read",
        ...(decider === null ? {} : { metadata: { applicationNumber: props.applicationNumber } }),
      },
      guards: decider === null ? [] : [decider],
      storage: props.storage,
      range: props.range,
    })
  }

  /** 版の承認か取消の申請を判断する人か。承認の申請は、版を記録した本人が出したものに限る。 */
  private async authorizeDecider(expense: ExpenseEntity | null, props: Reference) {
    const payload = expense?.approvalPayload

    if (!expense || !payload || props.applicationNumber === undefined) {
      return null
    }

    return new AuthorizeSubmissionDecider(this.c).execute({
      number: props.applicationNumber,
      ...(props.version === undefined ? {} : { version: props.version }),
      procedure: props.procedure,
      payload,
      author: expense.version.isDraft ? expense.preparedBy : null,
    })
  }
}
