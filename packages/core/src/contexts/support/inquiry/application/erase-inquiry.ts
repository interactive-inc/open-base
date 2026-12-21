import {
  inquiryErasureCommandSchema,
  type InquiryErasureCommand,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { isInquiryVisible } from "@open-base/core/support/inquiry/domain/policies/is-inquiry-visible.policy"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"

type Context = Readonly<{
  inquiries: Pick<InquiryRepository, "readState">
  erasures: Pick<InquiryErasureRepository, "load" | "save">
}>

/** 合成側が設定と会社の日付から用意する。 */
export type InquiryErasurePreparation = Readonly<{
  canReadEscalated: boolean
  /** 会社の営業日。 */
  today: string
  /** 設定した保存期間の日数。未設定なら null で、保存期間による消去をしない。 */
  retentionDays: number | null
  /** 記録した時刻を会社の日付にする。 */
  businessDateOf: (recordedAt: string) => string
}>

/**
 * 問い合わせの内容を消去する。同じ冪等キーの再送は記録済みの消去を返し、内容が違えば拒否する。消去済みの問い合わせを
 * 別の依頼で消そうとしたら、消去済みとして返す。再送と消去済みの答えも、今その問い合わせを見られる人にだけ返し、
 * 引き上げた事案を読めなくなった人には無いものとして答える。保存期間による消去は、終了した日から保存期間を過ぎた問い合わせに限り、
 * 読んだ版が保存の時にも最新であることを同じバッチで確かめる。
 */
export async function eraseInquiry(
  c: Context,
  input: InquiryErasureCommand,
  key: string,
  preparation: InquiryErasurePreparation,
) {
  const command = inquiryErasureCommandSchema.parse(input)
  // 再送と消去済みの答えも消去の記録を渡すので、今も問い合わせを見られる人にだけ返す。
  const state = await c.inquiries.readState(command.inquiry_id)
  if (!state || !isInquiryVisible(state, preparation.canReadEscalated)) return "inquiry_not_found"
  const { replay, erased } = await c.erasures.load(command.inquiry_id, key)
  if (replay)
    return replay.inquiry_id === command.inquiry_id && replay.basis === command.basis
      ? replay
      : "idempotency_key_reused"
  if (erased) return "inquiry_erased"
  const erasure = InquiryErasureEntity.plan(
    command,
    {
      revision: state.revision,
      status: state.inquiry.status,
      recordedOn: preparation.businessDateOf(state.recordedAt),
    },
    preparation.today,
    preparation.retentionDays,
  )
  if (typeof erasure === "string") return erasure
  return c.erasures.save(erasure, key)
}
