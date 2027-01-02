import { AssetChangeValue } from "@open-base/core/asset/equipment/domain/values/asset-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: AssetChangeValue
  status: "available" | "lent" | "repair" | "retired"
  /** この版を記録した従業員。 */
  performedBy: string
  /** 最後の点検を記録した時刻。点検していなければ null。 */
  inspectedAt: string | null
  /** 最後の点検で確かめた日と結果。点検していないか、結果を残す前の点検なら null。 */
  inspection: NonNullable<AssetChangeValue["inspection"]> | null
}>

type Actor = Readonly<{
  employeeId: string
  now: Date
  /** 会社の暦日。 */
  today: string
}>

/**
 * 備品か施設の版。貸し出せるのは使える備品だけで、貸与中は廃棄できない。廃棄した記録には版を足さず、管理番号と種類は
 * 最初の版から変えない。
 */
export class AssetEntity {
  readonly version
  readonly status
  readonly performedBy
  readonly inspectedAt
  readonly inspection

  constructor(props: Props) {
    this.version = props.version
    this.status = props.status
    this.performedBy = props.performedBy
    this.inspectedAt = props.inspectedAt
    this.inspection = props.inspection
    Object.freeze(this)
  }

  /** 登録の版。登録でない版からは始められない。 */
  static open(command: AssetChangeValue, context: Actor) {
    if (
      command.action !== "register" ||
      command.expected_revision !== 0 ||
      command.holder_id !== null ||
      command.due_on !== null ||
      !AssetChangeValue.isConsistent(command)
    ) {
      return null
    }

    return new AssetEntity({
      version: command,
      status: "available",
      performedBy: context.employeeId,
      inspectedAt: null,
      inspection: null,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。認められない遷移なら null。 */
  change(command: AssetChangeValue, context: Actor) {
    if (
      command.id !== this.id ||
      command.tag !== this.version.tag ||
      command.kind !== this.version.kind ||
      command.expected_revision !== this.revision ||
      this.status === "retired"
    ) {
      return null
    }

    if (command.action !== "amend" && !command.hasSameDescription(this.version)) {
      return null
    }

    if (!AssetChangeValue.isConsistent(command)) {
      return null
    }

    const status = this.statusAfter(command, context.today)

    if (status === null) {
      return null
    }

    // 貸与中のほかは、借りた人と返す日を残さない。
    if (status !== "lent" && (command.holder_id !== null || command.due_on !== null)) {
      return null
    }

    const newest =
      command.inspection && (!this.inspection || command.inspection.on >= this.inspection.on)

    return new AssetEntity({
      version: command,
      status,
      performedBy: context.employeeId,
      inspectedAt: newest ? context.now.toISOString() : this.inspectedAt,
      inspection: newest ? (command.inspection ?? null) : this.inspection,
    })
  }

  /** 版を足した後の状態。今の状態から進めない版なら null。 */
  private statusAfter(command: AssetChangeValue, today: string): Props["status"] | null {
    switch (command.action) {
      case "register":
        return null
      case "lend":
        return this.canLend(command, today) ? "lent" : null
      case "return":
        return this.status === "lent" ? "available" : null
      case "repair":
        return this.status === "available" ? "repair" : null
      case "restore":
        return this.status === "repair" ? "available" : null
      case "retire":
        return this.status === "lent" ? null : "retired"
      case "inspect":
      case "amend":
        return command.hasSameHolder(this.version) ? this.status : null
    }
  }

  private canLend(command: AssetChangeValue, today: string) {
    return (
      this.version.kind === "equipment" &&
      this.status === "available" &&
      this.inspection?.result !== "missing" &&
      command.holder_id !== null &&
      (command.due_on === null || command.due_on >= today)
    )
  }
}
