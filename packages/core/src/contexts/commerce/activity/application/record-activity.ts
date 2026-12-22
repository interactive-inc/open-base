import { ConflictError } from "@open-base/core/lib/errors"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"
import type { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsOpportunityOpen } from "@open-base/core/commerce/opportunity/interface/queries/is-opportunity-open"
import { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"

type Deps = Readonly<{
  activityRepository: ActivityRepository
  isOpportunityOpen: IsOpportunityOpen
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  opportunity_id: string
  name: string
  channel: "other" | "call" | "meeting" | "visit" | "email"
  occurred_at: string
  notes: string
  status: "void" | "recorded"
  reason?: string | undefined
  key: string
}>

/**
 * 営業活動の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。商談が進行中かは、新しく
 * 記録するときだけ確かめる。
 */
export class RecordActivity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = new ActivityChangeValue({
      id: props.id,
      expectedRevision: props.expected_revision,
      opportunityId: props.opportunity_id,
      name: props.name,
      channel: props.channel,
      occurredAt: props.occurred_at,
      notes: props.notes,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.activityRepository.load(change.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isResultOf(change)
        ? { id: loaded.replay.id, revision: loaded.replay.expectedRevision + 1 }
        : new ConflictError("idempotency_key_reused")
    }

    const latestRevision = loaded.latest ? loaded.latest.expectedRevision + 1 : 0

    if (latestRevision !== change.expectedRevision) {
      return new ConflictError("activity_revision_conflict")
    }

    const activity = ActivityEntity.change(loaded.latest, change)

    if (!activity) {
      return new ConflictError("invalid_activity_transition")
    }

    if (
      activity.expectedRevision === 0 &&
      !(await this.deps.isOpportunityOpen.execute({ id: activity.opportunityId }))
    ) {
      return new ConflictError("activity_opportunity_unavailable")
    }

    return this.deps.activityRepository.save(activity, props.key)
  }
}
