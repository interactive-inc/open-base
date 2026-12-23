type Props = Readonly<{
  relations: ReadonlyArray<Readonly<{ employeeId: string; managerEmployeeId: string }>>
}>

/** 同じ時点の上長関係。一人が何人の上長を持っていてもよい。 */
export class ManagementGraphValue {
  private readonly managersByEmployee: ReadonlyMap<string, ReadonlyArray<string>>

  constructor(props: Props) {
    const managersByEmployee = new Map<string, string[]>()

    for (const relation of props.relations) {
      const managers = managersByEmployee.get(relation.employeeId)

      if (managers === undefined) {
        managersByEmployee.set(relation.employeeId, [relation.managerEmployeeId])
      } else {
        managers.push(relation.managerEmployeeId)
      }
    }

    this.managersByEmployee = managersByEmployee
    Object.freeze(this)
  }

  /** 全ての上長関係を検査する。経路の列挙や再帰を使わず、分岐の多い組織も扱う。 */
  get hasCycle(): boolean {
    const incoming = new Map<string, number>()

    for (const employeeId of this.managersByEmployee.keys()) {
      incoming.set(employeeId, incoming.get(employeeId) ?? 0)

      for (const manager of this.managersOf(employeeId)) {
        incoming.set(manager, (incoming.get(manager) ?? 0) + 1)
      }
    }

    const pending = [...incoming.keys()].filter((employeeId) => incoming.get(employeeId) === 0)

    for (const employeeId of pending) {
      for (const manager of this.managersOf(employeeId)) {
        const remaining = (incoming.get(manager) ?? 0) - 1

        incoming.set(manager, remaining)

        if (remaining === 0) {
          pending.push(manager)
        }
      }
    }

    return pending.length !== incoming.size
  }

  /** 上長をたどって届くか。在籍していない上長の先へはたどらない。 */
  isManagedBy(
    props: Readonly<{
      employeeId: string
      managerEmployeeId: string
      eligibleEmployeeIds: ReadonlySet<string>
    }>,
  ): boolean {
    const pending = [...this.managersOf(props.employeeId)]
    const visited = new Set([props.employeeId])

    for (const employeeId of pending) {
      if (visited.has(employeeId)) {
        continue
      }

      if (employeeId === props.managerEmployeeId) {
        return true
      }

      visited.add(employeeId)

      if (props.eligibleEmployeeIds.has(employeeId)) {
        pending.push(...this.managersOf(employeeId))
      }
    }

    return false
  }

  private managersOf(employeeId: string): ReadonlyArray<string> {
    return this.managersByEmployee.get(employeeId) ?? []
  }
}
