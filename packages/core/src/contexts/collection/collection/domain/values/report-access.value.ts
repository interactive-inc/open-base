type Props = Readonly<{
  dataset: string
  permission: string
  personalPermission: string | null
  selections: readonly Readonly<{
    name: string
    permissions: readonly string[]
    personal: boolean
  }>[]
}>

/** 集計の実行条件。定義を共有しても、保存した人の権限では実行しない。 */
export class ReportAccessValue {
  private readonly dataset
  private readonly personalPermission
  private readonly personal
  readonly requirements

  constructor(props: Props) {
    const required = new Map([[props.permission, props.dataset]])

    for (const selection of props.selections) {
      for (const permission of selection.permissions) {
        if (!required.has(permission)) {
          required.set(permission, selection.name)
        }
      }
    }

    this.dataset = props.dataset
    this.personalPermission = props.personalPermission
    this.personal = props.selections.some((item) => item.personal)

    this.requirements = Object.freeze(
      Array.from(required, (item) => Object.freeze({ permission: item[0], requiredBy: item[1] })),
    )

    Object.freeze(this)
  }

  missing(permissions: ReadonlySet<string>) {
    return this.requirements.filter((item) => !permissions.has(item.permission))
  }

  /** 列の権限が欠ける場合は集計を拒否する。個人別の全件参照だけが欠ける場合は本人に絞る。 */
  scopeFor(
    permissions: ReadonlySet<string>,
    employment: Readonly<{ employeeId: string; active: boolean }> | null,
  ) {
    const missing = this.missing(permissions)

    if (missing.length > 0) {
      return { scope: "denied" as const, missing }
    }

    if (this.personal && employment?.active === false) {
      return { scope: "inactive" as const }
    }

    if (
      !this.personal ||
      this.personalPermission === null ||
      permissions.has(this.personalPermission)
    ) {
      return { scope: "all" as const }
    }

    if (!employment?.employeeId) {
      return {
        scope: "denied" as const,
        missing: [{ permission: this.personalPermission, requiredBy: this.dataset }],
      }
    }

    return { scope: "own" as const, employeeId: employment.employeeId }
  }
}
