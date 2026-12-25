import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  directory: InquiryDirectoryAdapter
  inquiriesRepository: InquiryRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  subject: string
  body: string
  channel: "other" | "email" | "form" | "phone" | "chat" | "in_person"
  received_at: string
  requester:
    | { type: "person"; person_id: string; contact_id: string | null }
    | { type: "organization"; organization_id: string }
    | { type: "counterparty"; counterparty_id: string }
    | { type: "employee"; employee_id: string }
    | {
        type: "unknown"
        name: string | null
        organization_name: string | null
        title: string | null
        email: string | null
        phone: string | null
        address: string | null
        corporate_number: string | null
      }
  customer_type: "consumer" | "business" | null
  assignee_id: string | null
  lead_id?: string | null | undefined
  opportunity_id?: string | null | undefined
  status: "closed" | "in_progress" | "reopened" | "new" | "waiting_on_customer" | "resolved"
  reason?: string | undefined
  key: string
  now: Date
  /** 引き上げた事案を読めるか。読めない人は引き上げた事案の問い合わせを無いものとして扱う。 */
  canReadEscalated: boolean
  /** 相手が従業員のとき、Companyの名簿にいるか。入口が確かめて渡す。ほかの相手では使わない。 */
  isKnownEmployee: boolean
  /** 相手が人物、組織、取引先のとき、それぞれの台帳にいるか。最初の版だけに使う。 */
  isKnownRequester: boolean
  /** 人物の連絡先を指すとき、その人物の連絡先か。最初の版だけに使う。 */
  isRequesterContact: boolean
  /** リードを書いた版で、そのリードが記録されているか。 */
  isKnownLead: boolean
  /** 商談を書いた版で、その商談が記録されているか。 */
  isKnownOpportunity: boolean
}>

/**
 * 問い合わせの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では台帳の相手を
 * 確かめ、台帳にいない相手はそのまま受け付ける。担当者が変わる版ではSystemの主体を、リードか商談を書いた版ではその記録が
 * あることを確かめる。引き上げた事案を読めない人には、引き上げた事案の問い合わせを無いものとして扱う。消去した問い合わせには
 * 版を足さない。
 */
export class RecordInquiry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new InquiryChangeValue(
      omitKeys(props, [
        "key",
        "now",
        "canReadEscalated",
        "isKnownEmployee",
        "isKnownRequester",
        "isRequesterContact",
        "isKnownLead",
        "isKnownOpportunity",
      ]),
    )

    const loaded = await this.deps.inquiriesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest) {
      const state = await this.deps.inquiriesRepository.readState(props.id)

      if (!isInquiryVisibleService.isInquiryVisible(state, props.canReadEscalated)) {
        return new NotFoundError("inquiry_not_found")
      }

      if (state?.erased) {
        return new ConflictError("inquiry_erased")
      }
    }

    const inquiry = loaded.latest
      ? loaded.latest.change(command)
      : InquiryEntity.open(command, { now: props.now })

    if (inquiry instanceof ApplicationError) {
      return inquiry
    }

    const failure = loaded.latest ? null : this.checkRequester(props)

    if (failure) {
      return failure
    }

    if (typeof props.lead_id === "string" && !props.isKnownLead) {
      return new NotFoundError("lead_not_found")
    }

    if (typeof props.opportunity_id === "string" && !props.isKnownOpportunity) {
      return new NotFoundError("opportunity_not_found")
    }

    if (props.assignee_id !== null && inquiry.assignsAfter(loaded.latest)) {
      const directory = this.deps.directory
      const principal = await directory.findPrincipal(props.assignee_id)

      if (principal instanceof Error) {
        return new UnavailableError("principal_directory_unavailable", undefined, {
          cause: principal,
        })
      }

      if (!principal) {
        return new NotFoundError("inquiry_assignee_not_found")
      }

      if (principal.kind !== "human" && principal.kind !== "agent") {
        return new ConflictError("inquiry_assignee_kind_invalid")
      }

      const status = await directory.accountStatus(principal.accountId)

      if (status instanceof Error) {
        return new UnavailableError("principal_directory_unavailable", undefined, { cause: status })
      }

      if (status !== "active") {
        return new ConflictError("inquiry_assignee_inactive")
      }
    }

    return this.deps.inquiriesRepository.save(inquiry, props.key)
  }

  /** 台帳の相手が記録されていることを確かめる。台帳にいない相手はそのまま受け付ける。 */
  private checkRequester(props: Props): NotFoundError | null {
    if (props.requester.type === "person") {
      if (!props.isKnownRequester) {
        return new NotFoundError("person_not_found")
      }

      if (props.requester.contact_id !== null && !props.isRequesterContact) {
        return new NotFoundError("contact_not_found")
      }
    }

    if (props.requester.type === "organization" && !props.isKnownRequester) {
      return new NotFoundError("organization_not_found")
    }

    if (props.requester.type === "counterparty" && !props.isKnownRequester) {
      return new NotFoundError("counterparty_not_found")
    }

    if (props.requester.type === "employee" && !props.isKnownEmployee) {
      return new NotFoundError("employee_not_found")
    }

    return null
  }
}
