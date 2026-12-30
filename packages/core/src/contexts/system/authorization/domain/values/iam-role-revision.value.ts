type Attributes = Readonly<{
  name: string
  description: string | null
  permissionKeys: readonly string[]
}>

type Props = Attributes & Readonly<{ at: Date }>
type Current = Attributes & Readonly<{ kind: "managed" | "custom" }>

/** ロールを改訂するときの判定。権限の名称や、誰が割り当てられるかはここで決めない。 */
export class IamRoleRevisionValue {
  private readonly name: string
  private readonly description: string | null
  private readonly permissionKeys: readonly string[]
  private readonly at: Date

  constructor(props: Props) {
    this.name = props.name
    this.description = props.description
    this.permissionKeys = props.permissionKeys
    this.at = props.at
    Object.freeze(this)
  }

  /** 重複と並び順の両方が不正なら、先に重複を報告する。既に整列していれば集合を作らない。 */
  static permissionIssue(
    keys: readonly string[],
  ): "duplicate_permissions" | "permissions_not_sorted" | null {
    for (let i = 1; i < keys.length; i++) {
      if (keys[i - 1] === keys[i]) {
        return "duplicate_permissions"
      }

      if (keys[i - 1]! > keys[i]!) {
        return new Set(keys).size === keys.length
          ? "permissions_not_sorted"
          : "duplicate_permissions"
      }
    }

    return null
  }

  decide(
    current: Current,
    updatedAtMs: number,
  ):
    | "managed_role_mutation"
    | "invalid_shape"
    | "update_before_last_update"
    | "unchanged"
    | "changed" {
    if (current.kind === "managed") {
      return "managed_role_mutation"
    }

    const time = this.at.getTime()

    if (!Number.isFinite(time)) {
      return "invalid_shape"
    }

    if (time < updatedAtMs) {
      return "update_before_last_update"
    }

    return this.name === current.name &&
      this.description === current.description &&
      this.permissionKeys.length === current.permissionKeys.length &&
      this.permissionKeys.every((key, index) => current.permissionKeys[index] === key)
      ? "unchanged"
      : "changed"
  }
}
