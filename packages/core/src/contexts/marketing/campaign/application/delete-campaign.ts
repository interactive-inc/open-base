import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  campaignRepository: CampaignRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 活動か、商談の最新の版が指しているか、ファイルが付いているか。指す側は別の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/**
 * キャンペーンを、名簿と全ての版ごと消す。名簿に居たリードと人物は消さない。下にほかのキャンペーンを置いたものと、活動か
 * 商談が指すものは、先に置き直すまで断る。読んだ最新の版を前提にする。再送は無いキャンペーンとして返す。
 */
export class DeleteCampaign {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    const campaign = await this.deps.campaignRepository.find(command.id)

    if (campaign === null) {
      return new NotFoundError("campaign_not_found")
    }

    if (campaign.revision !== command.expected_revision) {
      return new ConflictError("campaign_revision_conflict")
    }

    if (props.isReferenced || (await this.deps.campaignRepository.hasChildren(command.id))) {
      return new ConflictError("campaign_referenced")
    }

    const result = await this.deps.campaignRepository.delete(command)

    if (result instanceof NotFoundError) {
      return new NotFoundError("campaign_not_found", undefined, { cause: result })
    }

    // 同じバッチで断られるのは、読んだ後に版が進んだときだけ。
    if (result instanceof ApplicationError) {
      return new ConflictError("campaign_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
