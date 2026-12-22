import { ConflictError } from "@open-base/core/lib/errors"
import type { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { AssetEntity } from "@open-base/core/asset/equipment/domain/entities/asset.entity"

type Deps = Readonly<{
  isActive: (id: string) => Promise<boolean>
  unbooked: (id: string) => WriteEffect
  assetRepository: AssetRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  tag: string
  kind: "equipment" | "facility"
  name: string
  location: string
  action: "repair" | "register" | "return" | "amend" | "inspect" | "lend" | "restore" | "retire"
  holder_id: string | null
  due_on: string | null
  reason?: string | undefined
  key: string
  employeeId: string
  now: Date
}>

export class RecordAsset {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.assetRepository.load(props.id, props.key)
    const original = loaded.original
    const replay = loaded.replay
    if (replay) {
      const performed_by = replay.snapshot.performed_by
      const stored = omitKeys(replay.snapshot, ["performed_by", "status", "inspected_at"])
      return performed_by === props.employeeId &&
        sameJson(stored, omitKeys(props, ["key", "employeeId", "now"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    const entity = AssetEntity.change(
      original,
      omitKeys(props, ["key", "employeeId", "now"]),
      props.employeeId,
      props.now,
    )
    if (
      !entity ||
      (props.action === "lend" &&
        (!props.holder_id || !(await this.deps.isActive(props.holder_id))))
    )
      return new ConflictError("asset_unavailable")
    return this.deps.assetRepository.save(
      entity,
      props.key,
      props.kind === "facility" && (props.action === "repair" || props.action === "retire")
        ? [this.deps.unbooked(props.id)]
        : [],
    )
  }
}
