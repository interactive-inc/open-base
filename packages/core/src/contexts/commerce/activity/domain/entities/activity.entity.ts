import {
  activityCommandSchema,
  type ActivityCommand,
} from "@open-base/core/commerce/activity/domain/activity-command"

export class ActivityEntity {
  private constructor(readonly command: Readonly<ActivityCommand>) {}
  static change(previous: ActivityCommand | null, input: ActivityCommand) {
    const next = Object.freeze(activityCommandSchema.parse(input))
    if (previous === null) {
      if (next.expected_revision !== 0 || next.status !== "recorded") return null
    } else if (
      previous.id !== next.id ||
      previous.expected_revision + 1 !== next.expected_revision ||
      previous.opportunity_id !== next.opportunity_id ||
      previous.status === "void"
    )
      return null
    return new ActivityEntity(next)
  }
}
