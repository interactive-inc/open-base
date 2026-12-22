import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryEntryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-entry.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/object/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  inquiriesRepository: InquiryRepository
  entriesRepository: InquiryEntryRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  inquiry_id: string
  kind: "note" | "response"
  channel: "other" | "email" | "form" | "phone" | "chat" | "in_person" | null
  corrects_id: string | null
  body: string
  key: string
  canReadEscalated: boolean
}>

/**
 * 問い合わせに対応の経過を一件足す。同じ冪等キーの再送は記録済みの経過を返し、内容が違えば拒否する。同じ識別子の
 * 経過は足さない。終了した問い合わせには追記せず、読んだ問い合わせの版が保存の時にも最新であることを同じバッチで
 * 確かめる。訂正は同じ問い合わせの同じ種類の記録を一度だけ指し、元の記録は残す。
 */
export class AppendInquiryEntry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.entriesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "canReadEscalated"]))
        ? { id: props.id, revision: replay.revision }
        : "idempotency_key_reused"
    if (existing) return "inquiry_entry_exists"
    const state = await this.deps.inquiriesRepository.readState(props.inquiry_id)
    if (!state || !isInquiryVisibleService.isInquiryVisible(state, props.canReadEscalated))
      return "inquiry_not_found"
    if (state.erased) return "inquiry_erased"
    const correction =
      props.corrects_id === null
        ? { corrected: null, alreadyCorrected: false }
        : await this.deps.entriesRepository.readCorrected(props.corrects_id)
    const entry = InquiryEntryEntity.append(omitKeys(props, ["key", "canReadEscalated"]), {
      status: state.inquiry.status,
      ...correction,
    })
    if (typeof entry === "string") return entry
    return this.deps.entriesRepository.save(entry, props.key, [
      this.deps.inquiriesRepository.requireRevision(props.inquiry_id, state.revision),
    ])
  }
}
