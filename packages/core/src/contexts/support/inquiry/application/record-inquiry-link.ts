import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryLinkRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-link.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  inquiriesRepository: InquiryRepository
  linksRepository: InquiryLinkRepository
}> &
  InquiryLinkReferences<WriteEffect>

/** 結び付け先を確かめた結果。保存と同じバッチで同じ条件を確かめる文と、組織の法人番号を持つ。 */
type InquiryLinkTarget<Effect extends object> = Readonly<{
  statements: readonly Effect[]
  corporateNumber: string | null
}>

/** 合成側が人物と組織の公開操作と、要求の主体から用意する。 */
export type InquiryLinkReferences<Effect extends object> = Readonly<{
  canReadEscalated: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  confirmedByHuman: boolean
  /** 結び付け先が記録されていることを確かめ、組織なら法人番号を読む。 */
  checkTarget: (target: Props["target"]) => Promise<InquiryLinkTarget<Effect> | NotFoundError>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  inquiry_id: string
  target: { type: "person"; person_id: string } | { type: "organization"; organization_id: string }
  basis: "human_confirmed" | "corporate_number_match"
  evidence: "other" | "document" | "call" | "meeting" | "reply" | "corporate_number"
  status: "rejected" | "confirmed" | "withdrawn" | "proposed"
  reason: string
  key: string
}>

/**
 * 台帳にいない相手の結び付けの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は
 * 人の本人の確認か、名乗った法人番号と組織の法人番号の一致に限り、法人番号は読んだ値が保存の時にも同じであることを
 * 同じバッチで確かめる。一つの問い合わせで確定できる結び付けは一つで、同時の確定はtriggerが後の方を取り消す。
 */
export class RecordInquiryLink {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.linksRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.inquiriesRepository.readState(props.inquiry_id)

    if (!state || !isInquiryVisibleService.isInquiryVisible(state, this.deps.canReadEscalated)) {
      return new NotFoundError("inquiry_not_found")
    }

    if (state.erased) {
      return new ConflictError("inquiry_erased")
    }

    const target = await this.deps.checkTarget(props.target)

    if (target instanceof ApplicationError) {
      return target
    }

    const link = InquiryLinkEntity.change(latest, omitKeys(props, ["key"]), state.inquiry, {
      confirmedByHuman: this.deps.confirmedByHuman,
      organizationCorporateNumber: target.corporateNumber,
    })

    if (link instanceof ApplicationError) {
      return link
    }

    if (
      props.status === "confirmed" &&
      (await this.deps.linksRepository.hasOtherConfirmed(props.inquiry_id, props.id))
    ) {
      return new ConflictError("inquiry_link_already_confirmed")
    }

    return this.deps.linksRepository.save(link, props.key, target.statements)
  }
}
