import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { type InquiryRequester } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  directory: InquiryDirectoryAdapter

  inquiriesRepository: InquiryRepository
}> &
  InquiryChecks<WriteEffect>

/** 合成側が人物、組織、取引先、Companyの名簿、Systemの主体の公開操作から用意する。 */
export type InquiryChecks<Effect extends object> = Readonly<{
  now: Date
  /** 引き上げた事案を読めるか。読めない人は引き上げた事案の問い合わせを無いものとして扱う。 */
  canReadEscalated: boolean
  /**
   * 台帳の相手が記録されていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。人物の連絡先は、その人物の
   * 連絡先であることも確かめる。台帳にいない相手は確かめない。
   */
  checkRequester: (requester: InquiryRequester) => Promise<readonly Effect[] | NotFoundError>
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
    const loaded = await this.deps.inquiriesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (latest) {
      const state = await this.deps.inquiriesRepository.readState(props.id)

      if (!isInquiryVisibleService.isInquiryVisible(state, this.deps.canReadEscalated)) {
        return new NotFoundError("inquiry_not_found")
      }

      if (state?.erased) {
        return new ConflictError("inquiry_erased")
      }
    }

    const inquiry = InquiryEntity.change(latest, omitKeys(props, ["key"]), this.deps.now)

    if (inquiry instanceof ApplicationError) {
      return inquiry
    }

    const references: WriteEffect[] = []

    if (!latest) {
      const requester = await this.deps.checkRequester(props.requester)

      if (requester instanceof ApplicationError) {
        return requester
      }

      references.push(...requester)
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

      references.push(directory.activePrincipalGuard(props.assignee_id, ["human", "agent"]))
    }

    return this.deps.inquiriesRepository.save(inquiry, props.key, references)
  }
}
