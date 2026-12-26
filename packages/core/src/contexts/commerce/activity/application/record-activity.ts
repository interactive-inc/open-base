import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"
import type { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"

type Deps = Readonly<{
  activityRepository: ActivityRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  channel: "call" | "email" | "meeting" | "visit" | "task" | "other"
  status: "planned" | "done" | "cancelled"
  outcome: "connected" | "absent" | "unanswered" | "refused" | null
  owner_employee_id: string | null
  /** 予定ならする日、済みならした日。会社の暦日。 */
  activity_on: string
  starts_at: string | null
  ends_at: string | null
  location: string | null
  /** 指す記録。先頭が主な相手。 */
  references: ReadonlyArray<
    Readonly<{
      type:
        | "person"
        | "organization"
        | "lead"
        | "opportunity"
        | "contract"
        | "campaign"
        | "employee"
      id: string
    }>
  >
  notes: string
  key: string
  /** 会社の暦日。 */
  today: string
  /** 担当の従業員が今日在籍しているか。担当を変えるときだけ使う。 */
  isOwnerActive: boolean
  /** 指す記録が全てあるか。 */
  areReferencesKnown: boolean
  /** 指す商談のうち、取り消したものの識別子。 */
  cancelledOpportunityIds: ReadonlyArray<string>
}>

/**
 * 活動を作るか、全ての項目を入れ替えて直す。最後に直した依頼の再送は今の番号を返し、内容が違えば拒否する。担当の
 * 在籍は担当を変えるときだけ確かめるので、退職した人の活動も直せる。取り消した商談は新しく指せず、前から指す活動は直せる。
 */
export class RecordActivity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ActivityChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      channel: props.channel,
      status: props.status,
      outcome: props.outcome,
      owner_employee_id: props.owner_employee_id,
      activity_on: props.activity_on,
      starts_at: props.starts_at,
      ends_at: props.ends_at,
      location: props.location,
      references: props.references,
      notes: props.notes,
    })

    const loaded = await this.deps.activityRepository.load(command.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const activity = loaded.latest
      ? loaded.latest.change(command, props.today)
      : ActivityEntity.open(command, props.today)

    if (activity instanceof ApplicationError) {
      return activity
    }

    if (
      command.owner_employee_id !== null &&
      command.owner_employee_id !== loaded.latest?.version.owner_employee_id &&
      !props.isOwnerActive
    ) {
      return new ConflictError("activity_owner_unavailable")
    }

    if (!props.areReferencesKnown) {
      return new ConflictError("activity_reference_unavailable")
    }

    const isAddingCancelled = command
      .opportunitiesAddedTo(loaded.latest?.version ?? null)
      .some((id) => props.cancelledOpportunityIds.includes(id))

    if (isAddingCancelled) {
      return new ConflictError("activity_opportunity_cancelled")
    }

    return this.deps.activityRepository.save(activity, props.key)
  }
}
