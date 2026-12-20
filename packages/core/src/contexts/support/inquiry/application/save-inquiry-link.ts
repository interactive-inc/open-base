import {
  inquiryLinkCommandSchema,
  type InquiryLinkCommand,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { isInquiryVisible } from "@open-base/core/support/inquiry/domain/policies/is-inquiry-visible.policy"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryLinkRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-link.repository"

type Context = Readonly<{
  inquiries: Pick<InquiryRepository, "readState">
  links: Pick<InquiryLinkRepository, "load" | "hasOtherConfirmed" | "save">
}>

/** 結び付け先を確かめた結果。保存と同じバッチで同じ条件を確かめる文と、組織の法人番号を持つ。 */
export type InquiryLinkTarget = Readonly<{
  statements: readonly D1PreparedStatement[]
  corporateNumber: string | null
}>

/** 合成側が人物と組織の公開操作と、要求の主体から用意する。 */
export type InquiryLinkPreparation = Readonly<{
  canReadEscalated: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  confirmedByHuman: boolean
  /** 結び付け先が記録されていることを確かめ、組織なら法人番号を読む。 */
  checkTarget: (
    target: InquiryLinkCommand["target"],
  ) => Promise<InquiryLinkTarget | "person_not_found" | "organization_not_found">
}>

/**
 * 台帳にいない相手の結び付けの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は
 * 人の本人の確認か、名乗った法人番号と組織の法人番号の一致に限り、法人番号は読んだ値が保存の時にも同じであることを
 * 同じバッチで確かめる。一つの問い合わせで確定できる結び付けは一つで、同時の確定はtriggerが後の方を取り消す。
 */
export async function saveInquiryLink(
  c: Context,
  input: InquiryLinkCommand,
  key: string,
  preparation: InquiryLinkPreparation,
) {
  const command = inquiryLinkCommandSchema.parse(input)
  const { replay, latest } = await c.links.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const state = await c.inquiries.readState(command.inquiry_id)
  if (!state || !isInquiryVisible(state, preparation.canReadEscalated)) return "inquiry_not_found"
  if (state.erased) return "inquiry_erased"
  const target = await preparation.checkTarget(command.target)
  if (typeof target === "string") return target
  const link = InquiryLinkEntity.change(latest, command, state.inquiry, {
    confirmedByHuman: preparation.confirmedByHuman,
    organizationCorporateNumber: target.corporateNumber,
  })
  if (typeof link === "string") return link
  if (
    command.status === "confirmed" &&
    (await c.links.hasOtherConfirmed(command.inquiry_id, command.id))
  )
    return "inquiry_link_already_confirmed"
  return c.links.save(link, key, target.statements)
}
