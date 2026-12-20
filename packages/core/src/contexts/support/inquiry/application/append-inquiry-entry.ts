import {
  inquiryEntryCommandSchema,
  type InquiryEntryCommand,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import { isInquiryVisible } from "@open-base/core/support/inquiry/domain/policies/is-inquiry-visible.policy"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryEntryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-entry.repository"

type Context = Readonly<{
  inquiries: Pick<InquiryRepository, "readState" | "requireRevision">
  entries: Pick<InquiryEntryRepository, "load" | "readCorrected" | "save">
}>

/**
 * 問い合わせに対応の経過を一件足す。同じ冪等キーの再送は記録済みの経過を返し、内容が違えば拒否する。同じ識別子の
 * 経過は足さない。終了した問い合わせには追記せず、読んだ問い合わせの版が保存の時にも最新であることを同じバッチで
 * 確かめる。訂正は同じ問い合わせの同じ種類の記録を一度だけ指し、元の記録は残す。
 */
export async function appendInquiryEntry(
  c: Context,
  input: InquiryEntryCommand,
  key: string,
  canReadEscalated: boolean,
) {
  const command = inquiryEntryCommandSchema.parse(input)
  const { replay, existing } = await c.entries.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "inquiry_entry_exists"
  const state = await c.inquiries.readState(command.inquiry_id)
  if (!state || !isInquiryVisible(state, canReadEscalated)) return "inquiry_not_found"
  if (state.erased) return "inquiry_erased"
  const correction =
    command.corrects_id === null
      ? { corrected: null, alreadyCorrected: false }
      : await c.entries.readCorrected(command.corrects_id)
  const entry = InquiryEntryEntity.append(command, {
    status: state.inquiry.status,
    ...correction,
  })
  if (typeof entry === "string") return entry
  return c.entries.save(entry, key, [
    c.inquiries.requireRevision(command.inquiry_id, state.revision),
  ])
}
