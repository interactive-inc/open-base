import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { CampaignEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign.entity"

type Deps = Readonly<{
  campaignRepository: CampaignRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  channel: "call" | "email" | "fax" | "post" | "event" | "web" | "other"
  status: "planned" | "active" | "finished" | "cancelled"
  starts_on: string | null
  ends_on: string | null
  parent_id: string | null
  owner_employee_id: string | null
  note: string | null
  reason?: string | undefined
  key: string
  /** 担当者が今日在籍しているか。担当者を新しく指すときだけ使う。 */
  isOwnerActive: boolean
}>

/**
 * キャンペーンの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。親は、決めるときと替える
 * ときに、記録されていて、たどってもこのキャンペーンに戻らないことを確かめる。二人が同時に互いを親にすると、
 * どちらの確かめも通るので、戻らないことは保存と同じバッチでも確かめる。
 */
export class RecordCampaign {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CampaignChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      channel: props.channel,
      status: props.status,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      parent_id: props.parent_id,
      owner_employee_id: props.owner_employee_id,
      note: props.note,
      reason: props.reason,
    })

    const loaded = await this.deps.campaignRepository.load(command.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const campaign = loaded.latest ? loaded.latest.change(command) : CampaignEntity.open(command)

    if (campaign instanceof ApplicationError) {
      return campaign
    }

    if (command.changesOwner(loaded.latest?.version ?? null) && !props.isOwnerActive) {
      return new ConflictError("campaign_owner_unavailable")
    }

    if (command.parent_id !== null && command.parent_id !== loaded.latest?.version.parent_id) {
      if ((await this.deps.campaignRepository.find(command.parent_id)) === null) {
        return new ConflictError("campaign_parent_unavailable")
      }

      if (await this.deps.campaignRepository.isUnder(command.parent_id, command.id)) {
        return new ConflictError("campaign_cycle")
      }
    }

    const result = await this.deps.campaignRepository.save(campaign, props.key)

    return result instanceof ApplicationError && result.code === "reference_unavailable"
      ? new ConflictError("campaign_cycle", undefined, { cause: result })
      : result
  }
}
