import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"

type Context = Readonly<{ vehicles: Pick<VehicleRepository, "delete"> }>

/** 合成側が他の業務の公開操作から用意する。 */
export type VehicleDeletionPreparation = Readonly<{
  /** 運転の記録など他の業務の記録がこの車両を指していないことを、削除と同じバッチで確かめる文。 */
  unreferenced: (vehicleId: string) => readonly D1PreparedStatement[]
}>

/**
 * 車両を全ての版ごと消す。社用車は危険度の低い記録なので、手放した車両も誤って登録した車両も消せる。酒気帯びの確認と
 * 運転の日誌のどれかの版が車両を指している間は消さない。運転の記録は法令が保存を求める記録なので、こちらからは消さない。
 * 読んだ最新の版を前提にし、消したことは監査に残す。再送は無い車両として返す。
 */
export async function deleteVehicle(
  c: Context,
  input: CatalogDeletionCommand,
  preparation: VehicleDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await c.vehicles.delete(command, preparation.unreferenced(command.id))
  if (result === "catalog_record_unavailable") return "vehicle_unavailable"
  if (result === "catalog_revision_conflict") return "vehicle_revision_conflict"
  if (typeof result === "string") return "vehicle_referenced"
  return result
}
