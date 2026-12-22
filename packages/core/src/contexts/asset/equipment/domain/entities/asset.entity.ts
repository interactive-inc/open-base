import { AssetChangeValue } from "@open-base/core/asset/equipment/domain/values/asset-change.value"
import { assetChange } from "@open-base/core/asset/equipment/lib/asset-constraints"
import { z } from "zod"

export const assetSnapshotSchema = assetChange.extend({
  status: z.enum(["available", "lent", "repair", "retired"]),
  performed_by: z.uuid(),
  inspected_at: z.iso.datetime().nullable(),
})
export type AssetSnapshot = z.infer<typeof assetSnapshotSchema>

type Props = Readonly<{
  id: string
  expectedRevision: number
  tag: string
  kind: "equipment" | "facility"
  name: string
  location: string
  action: "repair" | "register" | "amend" | "inspect" | "lend" | "return" | "restore" | "retire"
  holderId: string | null
  dueOn: string | null
  status: "repair" | "available" | "lent" | "retired"
  performedBy: string
  inspectedAt: string | null
  reason: string | undefined
}>

export class AssetEntity {
  readonly id
  readonly expectedRevision
  readonly tag
  readonly kind
  readonly name
  readonly location
  readonly action
  readonly holderId
  readonly dueOn
  readonly status
  readonly performedBy
  readonly inspectedAt
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.tag = props.tag
    this.kind = props.kind
    this.name = props.name
    this.location = props.location
    this.action = props.action
    this.holderId = props.holderId
    this.dueOn = props.dueOn
    this.status = props.status
    this.performedBy = props.performedBy
    this.inspectedAt = props.inspectedAt
    this.reason = props.reason
    Object.freeze(this)
  }
  static change(
    previous: AssetSnapshot | null,
    input: AssetChangeValue,
    employeeId: string,
    now: Date,
  ) {
    const next = new AssetChangeValue(input)
    let status: AssetSnapshot["status"] = previous?.status ?? "available"

    if (!previous) {
      if (next.action !== "register" || next.expected_revision !== 0) {
        return null
      }
    } else {
      if (
        previous.id !== next.id ||
        previous.tag !== next.tag ||
        previous.kind !== next.kind ||
        previous.expected_revision + 1 !== next.expected_revision ||
        previous.status === "retired"
      ) {
        return null
      }

      if (
        next.action !== "amend" &&
        (previous.name !== next.name || previous.location !== next.location)
      ) {
        return null
      }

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
          ) {
            return null
          }

          status = "lent"

          break
        case "return":
          if (status !== "lent") {
            return null
          }

          status = "available"

          break
        case "repair":
          if (status !== "available") {
            return null
          }

          status = "repair"

          break
        case "restore":
          if (status !== "repair") {
            return null
          }

          status = "available"

          break
        case "retire":
          if (status === "lent") {
            return null
          }

          status = "retired"

          break
        case "inspect":
        case "amend":
          if (next.holder_id !== previous.holder_id || next.due_on !== previous.due_on) {
            return null
          }

          break
      }
    }

    if (status !== "lent" && (next.holder_id !== null || next.due_on !== null)) {
      return null
    }

    const fields: Readonly<AssetSnapshot> = Object.freeze({
      id: next.id,
      expected_revision: next.expected_revision,
      tag: next.tag,
      kind: next.kind,
      name: next.name,
      location: next.location,
      action: next.action,
      holder_id: next.holder_id,
      due_on: next.due_on,
      ...(next.reason === undefined ? {} : { reason: next.reason }),
      status,
      performed_by: employeeId,
      inspected_at:
        next.action === "inspect" ? now.toISOString() : (previous?.inspected_at ?? null),
    })

    return new AssetEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      tag: fields.tag,
      kind: fields.kind,
      name: fields.name,
      location: fields.location,
      action: fields.action,
      holderId: fields.holder_id,
      dueOn: fields.due_on,
      status: fields.status,
      performedBy: fields.performed_by,
      inspectedAt: fields.inspected_at,
      reason: fields.reason,
    })
  }
}
