import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  inquiriesRepository: InquiryRepository
  erasuresRepository: InquiryErasureRepository
}> &
  InquiryErasureReferences

/** 合成側が設定と会社の日付から用意する。 */
export type InquiryErasureReferences = Readonly<{
  canReadEscalated: boolean
  /** 会社の営業日。 */
  today: string
  /** 設定した保存期間の日数。未設定なら null で、保存期間による消去をしない。 */
  retentionDays: number | null
  /** 記録した時刻を会社の日付にする。 */
  businessDateOf: (recordedAt: string) => string
}>

type Props = Readonly<{
  inquiry_id: string
  basis: "retention_expired" | "individual_number"
  key: string
}>

/**
 * 問い合わせの内容を消去する。同じ冪等キーの再送は記録済みの消去を返し、内容が違えば拒否する。消去済みの問い合わせを
 * 別の依頼で消そうとしたら、消去済みとして返す。再送と消去済みの答えも、今その問い合わせを見られる人にだけ返し、
 * 引き上げた事案を読めなくなった人には無いものとして答える。保存期間による消去は、終了した日から保存期間を過ぎた問い合わせに限り、
 * 読んだ版が保存の時にも最新であることを同じバッチで確かめる。
 */
export class EraseInquiry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const state = await this.deps.inquiriesRepository.readState(props.inquiry_id)

    if (!state || !isInquiryVisibleService.isInquiryVisible(state, this.deps.canReadEscalated)) {
      return new NotFoundError("inquiry_not_found")
    }

    const loaded = await this.deps.erasuresRepository.load(props.inquiry_id, props.key)
    const replay = loaded.replay
    const erased = loaded.erased

    if (replay) {
      return replay.inquiry_id === props.inquiry_id && replay.basis === props.basis
        ? replay
        : new ConflictError("idempotency_key_reused")
    }

    if (erased) {
      return new ConflictError("inquiry_erased")
    }

    const erasure = InquiryErasureEntity.plan(
      omitKeys(props, ["key"]),
      {
        revision: state.revision,
        status: state.inquiry.status,
        recordedOn: this.deps.businessDateOf(state.recordedAt),
      },
      this.deps.today,
      this.deps.retentionDays,
    )

    if (erasure instanceof ApplicationError) {
      return erasure
    }

    return this.deps.erasuresRepository.save(erasure, props.key)
  }
}
