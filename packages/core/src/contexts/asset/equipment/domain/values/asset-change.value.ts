import { assetChange } from "@open-base/core/asset/equipment/lib/asset-constraints"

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
}>

export class AssetChangeValue {
  readonly id
  readonly expected_revision
  readonly tag
  readonly kind
  readonly name
  readonly location
  readonly action
  readonly holder_id
  readonly due_on
  readonly reason?

  constructor(props: Props) {
    const change = assetChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.tag = change.tag
    this.kind = change.kind
    this.name = change.name
    this.location = change.location
    this.action = change.action
    this.holder_id = change.holder_id
    this.due_on = change.due_on
    this.reason = change.reason
    Object.freeze(this)
  }
}
