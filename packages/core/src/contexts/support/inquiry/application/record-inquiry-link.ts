import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryLinkRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-link.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { InquiryLinkValue } from "@open-base/core/support/inquiry/domain/values/inquiry-link.value"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  inquiriesRepository: InquiryRepository
  linksRepository: InquiryLinkRepository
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
  canReadEscalated: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  confirmedByHuman: boolean
  /** 結び付け先が人物のとき、台帳にいるか。 */
  isKnownPerson: boolean
  /** 結び付け先が組織のとき、最新の版の法人番号。台帳に無い組織と、人物への結び付けでは null。 */
  organization: { corporate_number: string | null } | null
}>

/**
 * 台帳にいない相手の結び付けの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は
 * 人の本人の確認か、名乗った法人番号と組織の法人番号の一致に限る。一つの問い合わせで確定できる結び付けは一つで、同時の確定はtriggerが後の方を取り消す。
 */
export class RecordInquiryLink {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new InquiryLinkValue(
      omitKeys(props, [
        "key",
        "canReadEscalated",
        "confirmedByHuman",
        "isKnownPerson",
        "organization",
      ]),
    )

    const loaded = await this.deps.linksRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.inquiriesRepository.readState(props.inquiry_id)

    if (!state || !isInquiryVisibleService.isInquiryVisible(state, props.canReadEscalated)) {
      return new NotFoundError("inquiry_not_found")
    }

    if (state.erased) {
      return new ConflictError("inquiry_erased")
    }

    if (props.target.type === "person" && !props.isKnownPerson) {
      return new NotFoundError("person_not_found")
    }

    if (props.target.type === "organization" && !props.organization) {
      return new NotFoundError("organization_not_found")
    }

    const context = {
      inquiry: state.inquiry,
      confirmedByHuman: props.confirmedByHuman,
      organizationCorporateNumber: props.organization?.corporate_number ?? null,
    }

    const link = loaded.latest
      ? loaded.latest.change(command, context)
      : InquiryLinkEntity.open(command, context)

    if (link instanceof ApplicationError) {
      return link
    }

    if (
      props.status === "confirmed" &&
      (await this.deps.linksRepository.hasOtherConfirmed(props.inquiry_id, props.id))
    ) {
      return new ConflictError("inquiry_link_already_confirmed")
    }

    return this.deps.linksRepository.save(link, props.key)
  }
}
