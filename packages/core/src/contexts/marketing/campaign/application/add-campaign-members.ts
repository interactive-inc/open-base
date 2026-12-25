import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import type { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CampaignChannelValue } from "@open-base/core/marketing/campaign/domain/values/campaign-channel.value"

type Deps = Readonly<{
  campaignRepository: CampaignRepository
  campaignMemberRepository: CampaignMemberRepository
}>

type Props = Readonly<{
  campaign_id: string
  /** 足した相手の担当。もう名簿に居る相手の担当は変えない。 */
  assignee_employee_id: string | null
  members: ReadonlyArray<
    Readonly<{
      type: "lead" | "person"
      id: string
      is_excluded: boolean
      refuses_calls: boolean
      refuses_fax: boolean
      cannot_receive_email: boolean
    }>
  >
  key: string
  /** 名指しされた相手が全て記録されているか。 */
  areMembersKnown: boolean
  /** 担当の従業員が今日在籍しているか。担当を付けるときだけ使う。 */
  isAssigneeActive: boolean
}>

/**
 * 相手を何人でもまとめて名簿に足す。対象外の相手と、キャンペーンの手段を断ったか受け取れない相手は足さず、数だけを返す。もう
 * 居る相手の行は変えないので、同じ依頼を送り直しても増えない。途中で失敗したら一人も足さない。
 */
export class AddCampaignMembers {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const campaign = await this.deps.campaignRepository.find(props.campaign_id)

    if (campaign === null) {
      return new NotFoundError("campaign_not_found")
    }

    if (!props.areMembersKnown) {
      return new ConflictError("campaign_member_unavailable")
    }

    if (props.assignee_employee_id !== null && !props.isAssigneeActive) {
      return new ConflictError("campaign_assignee_unavailable")
    }

    const channel = new CampaignChannelValue({ name: campaign.version.channel })
    const accepted = props.members.filter((member) => channel.accepts(member))

    const added = await this.deps.campaignMemberRepository.add(
      {
        campaign_id: campaign.id,
        assignee_employee_id: props.assignee_employee_id,
        members: accepted,
      },
      props.key,
    )

    if (added instanceof ApplicationError) {
      return added
    }

    return {
      added,
      already_members: accepted.length - added,
      skipped: props.members.length - accepted.length,
    }
  }
}
