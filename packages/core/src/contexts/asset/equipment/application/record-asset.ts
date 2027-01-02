import { ConflictError } from "@open-base/core/lib/errors"
import type { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { AssetEntity } from "@open-base/core/asset/equipment/domain/entities/asset.entity"
import { AssetChangeValue } from "@open-base/core/asset/equipment/domain/values/asset-change.value"

type Deps = Readonly<{
  assetRepository: AssetRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  tag: string
  kind: "equipment" | "facility"
  name: string
  location: string | null
  action: "repair" | "register" | "return" | "amend" | "inspect" | "lend" | "restore" | "retire"
  holder_id: string | null
  due_on: string | null
  inspection?:
    | { on: string; result: "present" | "damaged" | "missing"; note: string | null }
    | undefined
  reason?: string | undefined
  key: string
  employeeId: string
  now: Date
  /** 会社の暦日。 */
  today: string
  /** 貸し出す相手が在籍しているか。 */
  isHolderActive: boolean
  /** 施設に、まだ終わっていない予約があるか。予約は施設を参照する側なので、入口が読んで渡す。 */
  isFacilityBooked: boolean
  bookingGuard?: Parameters<AssetRepository["save"]>[2]
}>

/**
 * 備品か施設の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。点検で確かめた日が今日より
 * 後でないこと、貸し出す相手の在籍、修理か廃棄にする施設にまだ終わっていない予約が無いことを確かめる。
 */
export class RecordAsset {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new AssetChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      tag: props.tag,
      kind: props.kind,
      name: props.name,
      location: props.location,
      action: props.action,
      holder_id: props.holder_id,
      due_on: props.due_on,
      inspection: props.inspection,
      reason: props.reason,
    })

    const loaded = await this.deps.assetRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.performedBy === props.employeeId &&
        sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (command.action === "lend" && loaded.latest?.inspection?.result === "missing") {
      return new ConflictError("asset_missing")
    }

    const actor = { employeeId: props.employeeId, now: props.now, today: props.today }

    const asset = loaded.latest
      ? loaded.latest.change(command, actor)
      : AssetEntity.open(command, actor)

    if (!asset) {
      return new ConflictError("asset_unavailable")
    }

    if (command.isInspectedAfter(props.today)) {
      return new ConflictError("asset_inspected_in_future")
    }

    if (props.action === "lend" && !props.isHolderActive) {
      return new ConflictError("asset_holder_unavailable")
    }

    if (command.closesFacility && props.isFacilityBooked) {
      return new ConflictError("asset_facility_booked")
    }

    return this.deps.assetRepository.save(
      asset,
      props.key,
      command.closesFacility ? props.bookingGuard : undefined,
    )
  }
}
