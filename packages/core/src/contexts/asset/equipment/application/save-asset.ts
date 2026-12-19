import { AssetEntity } from "@open-base/core/asset/equipment/domain/entities/asset.entity"
import {
  assetCommandSchema,
  type AssetCommand,
} from "@open-base/core/asset/equipment/domain/asset-command"
import type { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"

export async function saveAsset(
  repository: AssetRepository,
  input: AssetCommand,
  key: string,
  employeeId: string,
  now: Date,
  isActive: (id: string) => Promise<boolean>,
  unbooked: (id: string) => D1PreparedStatement,
) {
  const command = assetCommandSchema.parse(input)
  const { original, replay } = await repository.load(command.id, key)
  if (replay) {
    const { performed_by, status: _status, inspected_at: _at, ...stored } = replay.snapshot
    return performed_by === employeeId && JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const entity = AssetEntity.change(original, command, employeeId, now)
  if (
    !entity ||
    (command.action === "lend" && (!command.holder_id || !(await isActive(command.holder_id))))
  )
    return "asset_unavailable"
  return repository.save(
    entity,
    key,
    command.kind === "facility" && (command.action === "repair" || command.action === "retire")
      ? [unbooked(command.id)]
      : [],
  )
}
