type Revision = Readonly<{
  organizationId: string
  type: string
  id: string
  revision: number
  effectiveFrom: string
}>

type Props<Version extends Revision> = Readonly<{
  ordered: ReadonlyArray<Version>
  latest: ReadonlyMap<string, Version>
}>

/** 欠番のない原履歴。同じ発効日の最後の版は、訂正される前の属性を検査し直すときにも使う。 */
export class CompanyResourceHistoryIndexValue<Version extends Revision> {
  readonly ordered: ReadonlyArray<Version>
  private readonly latest: ReadonlyMap<string, Version>

  private constructor(props: Props<Version>) {
    this.ordered = Object.freeze(props.ordered)
    this.latest = props.latest
    Object.freeze(this)
  }

  static create<Version extends Revision>(
    history: ReadonlyArray<Version>,
  ): CompanyResourceHistoryIndexValue<Version> | null {
    const revisions = new Map<string, number>()
    const latest = new Map<string, Version>()

    const ordered = history.toSorted(
      (a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id) || a.revision - b.revision,
    )

    for (const resource of ordered) {
      const key = JSON.stringify([resource.organizationId, resource.type, resource.id])

      if (resource.revision !== (revisions.get(key) ?? 0) + 1) {
        return null
      }

      revisions.set(key, resource.revision)
      latest.set(JSON.stringify([key, resource.effectiveFrom]), resource)
    }

    return new CompanyResourceHistoryIndexValue({ ordered, latest })
  }

  latestOnSameDate(resource: Version) {
    const key = JSON.stringify([resource.organizationId, resource.type, resource.id])

    return this.latest.get(JSON.stringify([key, resource.effectiveFrom]))
  }
}
