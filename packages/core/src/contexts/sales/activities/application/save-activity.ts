import {
  activityCommandSchema,
  type ActivityCommand,
} from "@/contexts/sales/activities/domain/activity-command"
import { ActivityEntity } from "@/contexts/sales/activities/domain/entities/activity.entity"
import type { ActivityRepository } from "@/contexts/sales/activities/infrastructure/repositories/activity.repository"

export async function saveActivity(
  repository: ActivityRepository,
  input: ActivityCommand,
  key: string,
  prepareReference: (id: string) => D1PreparedStatement,
) {
  const command = activityCommandSchema.parse(input)
  const previous = await repository.load(command.id, command.expected_revision)
  if (!previous && command.expected_revision !== 0) return "activity_revision_conflict"
  const entity = ActivityEntity.change(previous, command)
  if (!entity) return "invalid_activity_transition"
  return repository.save(
    entity,
    key,
    entity.command.expected_revision === 0 ? [prepareReference(entity.command.opportunity_id)] : [],
  )
}
