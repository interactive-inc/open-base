import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { calendarDate } from "@open-base/core/lib/utils"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  inquiriesRepository: InquiryRepository
  erasuresRepository: InquiryErasureRepository
}>

type Props = Readonly<{
  inquiry_id: string
  basis: "retention_expired" | "individual_number"
  /** 本人確認を済ませた消去の請求から引き渡す場合だけ、請求の本人を照合する。 */
  requester?: { type: "person"; person_id: string } | { type: "employee"; employee_id: string }
  key: string
  canReadEscalated: boolean
  /** 会社の営業日。 */
  today: string
  /** 最後の版を記録した時刻を日付にする、会社の時間帯。 */
  timeZone: string
  /** 設定した保存期間の日数。未設定なら null で、保存期間による消去をしない。 */
  retentionDays: number | null
}>

/**
 * 問い合わせの内容を消去する。同じ冪等キーの再送は記録済みの消去を返し、内容が違えば拒否する。消去済みの問い合わせを
 * 別の依頼で消そうとしたら、消去済みとして返す。再送と消去済みの答えも、今その問い合わせを見られる人にだけ返し、
 * 引き上げた事案を読めなくなった人には無いものとして答える。保存期間による消去は、終了した問い合わせで、最後の版の日から
 * 保存期間を過ぎたものに限り、読んだ版が保存の時にも最新であることを同じバッチで確かめる。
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

    if (!state || !isInquiryVisibleService.isInquiryVisible(state, props.canReadEscalated)) {
      return new NotFoundError("inquiry_not_found")
    }

    if (props.requester && !state.inquiry.isFrom(props.requester)) {
      return new NotFoundError("inquiry_not_found")
    }

    const loaded = await this.deps.erasuresRepository.load(props.inquiry_id, props.key)

    if (loaded.replay) {
      return loaded.replay.inquiry_id === props.inquiry_id && loaded.replay.basis === props.basis
        ? loaded.replay
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.erased) {
      return new ConflictError("inquiry_erased")
    }

    const erasure = InquiryErasureEntity.plan(
      { inquiry_id: props.inquiry_id, basis: props.basis },
      {
        revision: state.revision,
        status: state.inquiry.status,
        recordedOn: calendarDate(state.recordedAt, props.timeZone),
      },
      props.today,
      props.retentionDays,
    )

    if (erasure instanceof ApplicationError) {
      return erasure
    }

    return this.deps.erasuresRepository.save(erasure, props.key)
  }
}
