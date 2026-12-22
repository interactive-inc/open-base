import { ConflictError } from "@open-base/core/lib/errors"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"
import type { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"

type Deps = Readonly<{
  prepareReference: (id: string) => WriteEffect
  activityRepository: ActivityRepository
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

    const previous = await this.deps.activityRepository.load(change.id, change.expectedRevision)

    if (!previous && change.expectedRevision !== 0) {
      return new ConflictError("activity_revision_conflict")
    }

    const entity = ActivityEntity.change(previous, change)

    if (!entity) {
      return new ConflictError("invalid_activity_transition")
    }

    return this.deps.activityRepository.save(
      entity,
      props.key,
      entity.expectedRevision === 0 ? [this.deps.prepareReference(entity.opportunityId)] : [],
    )
  }
}
