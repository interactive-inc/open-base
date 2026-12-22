import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsPersonContact } from "@open-base/core/external/contact/interface/queries/is-person-contact"
import type { IsKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/read-known-counterparty"
import type { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import type { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  directory: InquiryDirectoryAdapter
  inquiriesRepository: InquiryRepository
  isKnownPerson: IsKnownPerson
  isPersonContact: IsPersonContact
  isKnownOrganization: IsKnownOrganization
  isKnownCounterparty: IsKnownCounterparty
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
    | { type: "unknown"; name: string; address: string | null; corporate_number: string | null }
  customer_type: "consumer" | "business" | null
  assignee_id: string | null
  status: "closed" | "in_progress" | "reopened" | "new" | "waiting_on_customer" | "resolved"
  reason: string
  key: string
  now: Date
  /** 引き上げた事案を読めるか。読めない人は引き上げた事案の問い合わせを無いものとして扱う。 */
  canReadEscalated: boolean
  /** 相手が従業員のとき、Companyの名簿にいるか。入口が確かめて渡す。ほかの相手では使わない。 */
  isKnownEmployee: boolean
}>

/**
 * 問い合わせの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では台帳の相手を
 * 確かめ、台帳にいない相手はそのまま受け付ける。担当者が変わる版ではSystemの主体を確かめる。引き上げた事案を読めない
 * 人には、引き上げた事案の問い合わせを無いものとして扱う。消去した問い合わせには版を足さない。
 */
export class RecordInquiry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "now", "canReadEscalated", "isKnownEmployee"])
    const loaded = await this.deps.inquiriesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (latest) {
      const state = await this.deps.inquiriesRepository.readState(props.id)

      if (!isInquiryVisibleService.isInquiryVisible(state, props.canReadEscalated)) {
        return new NotFoundError("inquiry_not_found")
      }

      if (state?.erased) {
        return new ConflictError("inquiry_erased")
      }
    }

    const inquiry = InquiryEntity.change(latest, command, props.now)

    if (inquiry instanceof ApplicationError) {
      return inquiry
    }

    const failure = latest ? null : await this.checkRequester(props)

    if (failure) {
      return failure
    }

    if (inquiry.assigneeChanged && props.assignee_id !== null) {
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
  private async checkRequester(props: Props): Promise<NotFoundError | null> {
    const requester = props.requester

    if (requester.type === "person") {
      if (!(await this.deps.isKnownPerson.execute({ id: requester.person_id }))) {
        return new NotFoundError("person_not_found")
      }

      if (
        requester.contact_id !== null &&
        !(await this.deps.isPersonContact.execute({
          contactId: requester.contact_id,
          personId: requester.person_id,
        }))
      ) {
        return new NotFoundError("contact_not_found")
      }
    }

    if (
      requester.type === "organization" &&
      !(await this.deps.isKnownOrganization.execute({ id: requester.organization_id }))
    ) {
      return new NotFoundError("organization_not_found")
    }

    if (
      requester.type === "counterparty" &&
      !(await this.deps.isKnownCounterparty.execute({ id: requester.counterparty_id }))
    ) {
      return new NotFoundError("counterparty_not_found")
    }

    if (requester.type === "employee" && !props.isKnownEmployee) {
      return new NotFoundError("employee_not_found")
    }

    return null
  }
}
