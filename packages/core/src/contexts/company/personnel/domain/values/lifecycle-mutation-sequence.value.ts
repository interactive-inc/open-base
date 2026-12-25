import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"

type Props = Readonly<{ mutations: ReadonlyArray<LifecycleVersionMutation> }>

const closingOrder = { responsibility: 0, assignment: 1, status: 2, employment: 3 } as const
const openingOrder = { employment: 4, status: 5, assignment: 6, responsibility: 7 } as const

/** 一つの発令が足す版の並び。保存の途中でも、親の雇用の外に子の期間が残らない順序を決める。 */
export class LifecycleMutationSequenceValue {
  readonly mutations

  constructor(props: Props) {
    this.mutations = Object.freeze([...props.mutations])
    Object.freeze(this)
  }

  /** 組織の版を進める変更。所属と責任だけが組織の記録に当たる。 */
  get organizational(): ReadonlyArray<LifecycleVersionMutation> {
    return this.mutations.filter(
      (mutation) =>
        mutation.periodType === "assignment" || mutation.periodType === "responsibility",
    )
  }

  /** 親を開いてから子を開き、子を閉じてから親を閉じる順。 */
  get inWriteOrder(): ReadonlyArray<LifecycleVersionMutation> {
    // 同じ期間の次版を候補に出す前に前版を保存する。訂正による再開と再終了でも順序を逆転させない。
    const groups = new Map<string, LifecycleVersionMutation[]>()

    for (const mutation of this.mutations) {
      const key = `${mutation.periodType}:${mutation.after.periodId}`
      const versions = groups.get(key) ?? []

      versions.push(mutation)
      groups.set(key, versions)
    }

    for (const versions of groups.values()) {
      versions.sort((left, right) => left.after.revision - right.after.revision)
    }

    const ordered: LifecycleVersionMutation[] = []

    while (groups.size > 0) {
      const next = [...groups.entries()].toSorted((left, right) => {
        const a = left[1][0]
        const b = right[1][0]

        return a === undefined || b === undefined ? 0 : LifecycleMutationSequenceValue.compare(a, b)
      })[0]

      if (next === undefined) {
        break
      }

      const mutation = next[1].shift()

      if (mutation !== undefined) {
        ordered.push(mutation)
      }

      if (next[1].length === 0) {
        groups.delete(next[0])
      }
    }

    return ordered
  }

  /**
   * 訂正では競合する新旧期間を一つのoperation内で差し替える。DBの各statementでも不変条件を保てるよう、無効化、
   * 既存期間更新、新規期間の順にする。無効にした期間の復元は、訂正の訂正で起き、新規期間と同じく最後にする。退職時は配属・責務を先に閉じてから雇用を閉じ、採用時は雇用を先に開く。
   */
  private static compare(left: LifecycleVersionMutation, right: LifecycleVersionMutation): number {
    return (
      LifecycleMutationSequenceValue.typeOrder(left) -
        LifecycleMutationSequenceValue.typeOrder(right) ||
      LifecycleMutationSequenceValue.phase(left) - LifecycleMutationSequenceValue.phase(right)
    )
  }

  private static typeOrder(mutation: LifecycleVersionMutation): number {
    const previous = mutation.before
    const next = mutation.after

    const closesPeriod =
      next.isVoid ||
      (previous !== null &&
        !previous.isVoid &&
        next.startsOn >= previous.startsOn &&
        next.endsOn !== null &&
        (previous.endsOn === null || next.endsOn <= previous.endsOn))

    return closesPeriod ? closingOrder[mutation.periodType] : openingOrder[mutation.periodType]
  }

  private static phase(mutation: LifecycleVersionMutation): number {
    if (mutation.after.isVoid) {
      return 0
    }

    return mutation.before === null || mutation.before.isVoid ? 2 : 1
  }
}
