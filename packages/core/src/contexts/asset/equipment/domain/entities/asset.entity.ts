import { z } from "zod"
import {
  assetCommandSchema,
  type AssetCommand,
} from "@open-base/core/asset/equipment/domain/asset-command"

export const assetSnapshotSchema = assetCommandSchema.extend({
  status: z.enum(["available", "lent", "repair", "retired"]),
  performed_by: z.uuid(),
  inspected_at: z.iso.datetime().nullable(),
})
export type AssetSnapshot = z.infer<typeof assetSnapshotSchema>

export class AssetEntity {
  private constructor(readonly snapshot: Readonly<AssetSnapshot>) {}
  static change(
    previous: AssetSnapshot | null,
    input: AssetCommand,
    employeeId: string,
    now: Date,
  ) {
    const next = assetCommandSchema.parse(input)
    let status: AssetSnapshot["status"] = previous?.status ?? "available"
    if (!previous) {
      if (next.action !== "register" || next.expected_revision !== 0) return null
    } else {
      if (
        previous.id !== next.id ||
        previous.tag !== next.tag ||
        previous.kind !== next.kind ||
        previous.expected_revision + 1 !== next.expected_revision ||
        previous.status === "retired"
      )
        return null
      if (
        next.action !== "amend" &&
        (previous.name !== next.name || previous.location !== next.location)
      )
        return null
      switch (next.action) {
        case "register":
          return null
        case "lend":
          if (
            previous.kind !== "equipment" ||
            status !== "available" ||
            !next.holder_id ||
            !next.due_on ||
            next.due_on < now.toISOString().slice(0, 10)
          )
            return null
          status = "lent"
          break
        case "return":
          if (status !== "lent") return null
          status = "available"
          break
        case "repair":
          if (status !== "available") return null
          status = "repair"
          break
        case "restore":
          if (status !== "repair") return null
          status = "available"
          break
        case "retire":
          if (status === "lent") return null
          status = "retired"
          break
        case "inspect":
        case "amend":
          if (next.holder_id !== previous.holder_id || next.due_on !== previous.due_on) return null
          break
      }
    }
    if (status !== "lent" && (next.holder_id !== null || next.due_on !== null)) return null
    return new AssetEntity(
      Object.freeze({
        ...next,
        status,
        performed_by: employeeId,
        inspected_at:
          next.action === "inspect" ? now.toISOString() : (previous?.inspected_at ?? null),
      }),
    )
  }
}
