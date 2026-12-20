import {
  inquiryCommandSchema,
  type InquiryCommand,
  type InquiryRequester,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import { isInquiryVisible } from "@open-base/core/support/inquiry/domain/policies/is-inquiry-visible.policy"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

type Context = Readonly<{
  inquiries: Pick<InquiryRepository, "load" | "readState" | "save">
}>

export type InquiryRequesterFailure =
  | "person_not_found"
  | "contact_not_found"
  | "organization_not_found"
  | "counterparty_not_found"
  | "employee_not_found"

export type InquiryAssigneeFailure =
  | "inquiry_assignee_not_found"
  | "inquiry_assignee_kind_invalid"
  | "inquiry_assignee_inactive"

/** 合成側が人物、組織、取引先、Companyの名簿、Systemの主体の公開操作から用意する。 */
export type InquiryPreparation = Readonly<{
  now: Date
  /** 引き上げた事案を読めるか。読めない人は引き上げた事案の問い合わせを無いものとして扱う。 */
  canReadEscalated: boolean
  /**
   * 台帳の相手が記録されていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。人物の連絡先は、その人物の
   * 連絡先であることも確かめる。台帳にいない相手は確かめない。
   */
  checkRequester: (
    requester: InquiryRequester,
  ) => Promise<readonly D1PreparedStatement[] | InquiryRequesterFailure>
  /** 担当者がSystemの人かエージェントの主体で、アカウントが有効なことを確かめ、同じ条件の文を返す。 */
  checkAssignee: (
    principalId: string,
  ) => Promise<readonly D1PreparedStatement[] | InquiryAssigneeFailure>
}>

/**
 * 問い合わせの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では台帳の相手を
 * 確かめ、台帳にいない相手はそのまま受け付ける。担当者が変わる版ではSystemの主体を確かめる。引き上げた事案を読めない
 * 人には、引き上げた事案の問い合わせを無いものとして扱う。消去した問い合わせには版を足さない。
 */
export async function saveInquiry(
  c: Context,
  input: InquiryCommand,
  key: string,
  preparation: InquiryPreparation,
) {
  const command = inquiryCommandSchema.parse(input)
  const { replay, latest } = await c.inquiries.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (latest) {
    const state = await c.inquiries.readState(command.id)
    if (!isInquiryVisible(state, preparation.canReadEscalated)) return "inquiry_not_found"
    if (state?.erased) return "inquiry_erased"
  }
  const inquiry = InquiryEntity.change(latest, command, preparation.now)
  if (typeof inquiry === "string") return inquiry
  const references: D1PreparedStatement[] = []
  if (!latest) {
    const requester = await preparation.checkRequester(command.requester)
    if (typeof requester === "string") return requester
    references.push(...requester)
  }
  if (inquiry.assigneeChanged && command.assignee_id !== null) {
    const assignee = await preparation.checkAssignee(command.assignee_id)
    if (typeof assignee === "string") return assignee
    references.push(...assignee)
  }
  return c.inquiries.save(inquiry, key, references)
}
