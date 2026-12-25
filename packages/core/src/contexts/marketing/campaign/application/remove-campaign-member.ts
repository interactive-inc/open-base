import type { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  campaignMemberRepository: CampaignMemberRepository
}>

type Props = Readonly<{
  campaign_id: string
  type: "lead" | "person"
  id: string
  expected_revision: number
}>

/** 名簿から一人を外す。相手そのものは消さない。読んだ番号を前提にし、再送は名簿に居ない相手として返す。 */
export class RemoveCampaignMember {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    return this.deps.campaignMemberRepository.delete(props)
  }
}
