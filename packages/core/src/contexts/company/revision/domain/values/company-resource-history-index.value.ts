import { groupBy } from "@open-base/core/lib/utils"

type Revision = Readonly<{
  organizationId: string
  type: string
  id: string
  revision: number
  effectiveFrom: string
}>

type Props<Version extends Revision> = Readonly<{
  ordered: ReadonlyArray<Version>
  groups: ReadonlyArray<ReadonlyArray<Version>>
  latest: ReadonlyMap<string, Version>
}>

/** 欠番のない原履歴。同じ発効日の最後の版は、訂正される前の属性を検査し直すときにも使う。 */
export class CompanyResourceHistoryIndexValue<Version extends Revision> {
  readonly ordered: ReadonlyArray<Version>
  readonly groups: ReadonlyArray<ReadonlyArray<Version>>
  private readonly latest: ReadonlyMap<string, Version>

  private constructor(props: Props<Version>) {
    this.ordered = Object.freeze(props.ordered)
    this.groups = Object.freeze(props.groups)
    this.latest = props.latest
    Object.freeze(this)
  }

  static create<Version extends Revision>(
    history: ReadonlyArray<Version>,
  ): CompanyResourceHistoryIndexValue<Version> | null {
    // 一つの資源を訂正するときは発効日だけで引ける。会社や種類が違う履歴は混ぜない。
    const first = history[0]

    const single =
      first !== undefined &&
      history.every((row) => CompanyResourceHistoryIndexValue.sameResource(first, row))

    const ordered = single
      ? history.toSorted((a, b) => a.revision - b.revision)
      : history.toSorted(
          (a, b) =>
            a.type.localeCompare(b.type) || a.id.localeCompare(b.id) || a.revision - b.revision,
        )

    const groups = single
      ? [ordered]
      : [
          ...groupBy(ordered, (row) =>
            JSON.stringify([row.organizationId, row.type, row.id]),
          ).values(),
        ]

    const latest = new Map<string, Version>()

    for (const group of groups) {
      for (const entry of group.entries()) {
        const row = entry[1]

        if (row.revision !== entry[0] + 1) {
          return null
        }

        latest.set(single ? row.effectiveFrom : CompanyResourceHistoryIndexValue.dateKey(row), row)
      }

      Object.freeze(group)
    }

    return new CompanyResourceHistoryIndexValue({ ordered, groups, latest })
  }

  latestOnSameDate(resource: Revision) {
    if (this.groups.length === 1) {
      const first = this.ordered[0]

      return first !== undefined && CompanyResourceHistoryIndexValue.sameResource(first, resource)
        ? this.latest.get(resource.effectiveFrom)
        : undefined
    }

    return this.latest.get(CompanyResourceHistoryIndexValue.dateKey(resource))
  }

  private static sameResource(left: Revision, right: Revision): boolean {
    return (
      left.organizationId === right.organizationId &&
      left.type === right.type &&
      left.id === right.id
    )
  }

  private static dateKey(resource: Revision): string {
    return JSON.stringify([
      resource.organizationId,
      resource.type,
      resource.id,
      resource.effectiveFrom,
    ])
  }
}
