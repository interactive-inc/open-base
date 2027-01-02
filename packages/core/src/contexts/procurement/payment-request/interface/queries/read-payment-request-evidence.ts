import type { PaymentRequestEntity } from "@open-base/core/procurement/payment-request/domain/entities/payment-request.entity"
import { PaymentRequestRepository } from "@open-base/core/procurement/payment-request/infrastructure/repositories/payment-request.repository"
import { ReadBankAccountVersions } from "@open-base/core/party/bank-account/interface/queries/read-bank-account-versions"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"
import { AuthorizeSubmissionDecider } from "@open-base/core/approval/workflow/interface/queries/authorize-submission-decider"

type Reference = Pick<
  Props,
  "paymentRequestId" | "revision" | "applicationNumber" | "procedure"
> & { version?: number }

type Props = Readonly<{
  paymentRequestId: string
  revision: number
  attachmentId: string
  /** 全ての依頼を読めるか。読めなければ、自分の依頼と、自分が判断する申請の版だけを見せる。 */
  canReadAll: boolean
  /** 判断する人として開くときの、申請の番号。 */
  applicationNumber: number | undefined
  /** 支払依頼の承認と取り消しに使う手続き。 */
  procedure: string | undefined
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/**
 * 支払依頼の版が指す証憑を、取り出しを監査に残してから開く。依頼した本人と全ての依頼を読める人のほかに、その版の承認か
 * 取り消しの申請を判断する人が開ける。判断する人に見せるのは申請が指す版の証憑だけで、ほかの依頼は見せない。
 */
export class ReadPaymentRequestEvidence {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 判断者に限り、申請と一致する版の証憑の書誌情報を、開示の監査と同じ時点で確かめて返す。 */
  async describe(props: Reference & { version: number }) {
    const request = await new PaymentRequestRepository(this.c).find(
      props.paymentRequestId,
      props.revision,
    )

    if (!request) {
      return null
    }

    const guard = await this.authorizeDecider(request, props)

    if (!guard || guard instanceof Error) {
      return guard
    }

    await this.c.var.revisions.access.disclose(
      "payment_request",
      [{ id: props.paymentRequestId, revision: props.revision }],
      [guard],
    )

    return request.version.evidence.map((item) => ({
      attachment_id: item.attachment_id,
      file_name: item.file_name,
      content_type: item.content_type,
    }))
  }

  async execute(props: Props) {
    const request = await new PaymentRequestRepository(this.c).find(
      props.paymentRequestId,
      props.revision,
    )

    const isVisible =
      props.canReadAll || request?.requestedBy === this.c.var.revisions.access.accountId

    const decider = isVisible ? null : await this.authorizeDecider(request, props)

    if (decider instanceof Error) {
      return decider
    }

    return new ReadLinkedAttachment(this.c).execute({
      reference:
        isVisible || decider !== null
          ? request?.version.evidence.find((item) => item.attachment_id === props.attachmentId)
          : undefined,
      audit: {
        targetType: "payment_request",
        targetId: props.paymentRequestId,
        revision: props.revision,
        action: "payment_request.evidence.read",
        ...(decider === null ? {} : { metadata: { applicationNumber: props.applicationNumber } }),
      },
      guards: decider === null ? [] : [decider],
      storage: props.storage,
      range: props.range,
    })
  }

  /** 版の承認か取り消しの申請を判断する人か。承認の申請は、依頼した本人が出したものに限る。 */
  private async authorizeDecider(request: PaymentRequestEntity | null, props: Reference) {
    if (!request || props.applicationNumber === undefined) {
      return null
    }

    const payload = request.approvalPayload(
      await new ReadBankAccountVersions(this.c).execute({
        versions: request.version.bank_account ? [request.version.bank_account] : [],
        isShown: false,
      }),
    )

    if (!payload) {
      return null
    }

    return new AuthorizeSubmissionDecider(this.c).execute({
      number: props.applicationNumber,
      ...(props.version === undefined ? {} : { version: props.version }),
      procedure: props.procedure,
      payload,
      author: request.version.status === "draft" ? request.requestedBy : null,
    })
  }
}
