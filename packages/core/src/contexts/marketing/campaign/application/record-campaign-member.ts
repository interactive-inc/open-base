import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CampaignMemberChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-member-change.value"

type Deps = Readonly<{
  campaignMemberRepository: CampaignMemberRepository
}>

type Props = Readonly<{
  campaign_id: string
  type: "lead" | "person"
  id: string
  expected_revision: number
  status: "pending" | "working" | "done"
  responded_on: string | null
  assignee_employee_id: string | null
  key: string
  /** 担当の従業員が今日在籍しているか。担当を変えるときだけ使う。 */
  isAssigneeActive: boolean
}>

/**
 * 名簿の一人の状態、反応があった日、担当を、全ての項目を入れ替えて直す。名簿に居ない相手は足さない。最後に直した依頼の
 * 再送は今の番号を返し、内容が違えば拒否する。
 */
export class RecordCampaignMember {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CampaignMemberChangeValue({
      campaign_id: props.campaign_id,
      type: props.type,
      id: props.id,
      expected_revision: props.expected_revision,
      status: props.status,
      responded_on: props.responded_on,
      assignee_employee_id: props.assignee_employee_id,
    })

    const loaded = await this.deps.campaignMemberRepository.load(command, props.key)

    if (loaded.latest === null) {
      return new NotFoundError("campaign_member_not_found")
    }

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const member = loaded.latest.change(command)

    if (member instanceof ApplicationError) {
      return member
    }

    if (command.changesAssignee(loaded.latest.version) && !props.isAssigneeActive) {
      return new ConflictError("campaign_assignee_unavailable")
    }

    return this.deps.campaignMemberRepository.save(member, props.key)
  }
}
