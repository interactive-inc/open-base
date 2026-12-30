type Revision = Readonly<{
  revision: number
  state: "active" | "void"
  effectiveFrom: string
  effectiveTo: string | null
}>

type Props<Version extends Revision> = Readonly<{
  versions: ReadonlyArray<Version>
  unit: "effective-date" | "resource"
  correctsRevision: (version: Version) => number | null | undefined
}>

/** 一つの資源の版。訂正された版と訂正のための取消を除き、通常の取消は期間を閉じるために残す。 */
export class CompanyRevisionSeriesValue<Version extends Revision> {
  readonly versions: ReadonlyArray<Version>

  constructor(props: Props<Version>) {
    const latest = new Map<string | null, Version>()
    const excluded = new Set<number>()

    for (const version of props.versions) {
      const target = props.correctsRevision(version)

      if (target !== undefined && target !== null) {
        excluded.add(target)

        if (version.state === "void") {
          excluded.add(version.revision)
        }
      }

      const slot = props.unit === "resource" ? null : version.effectiveFrom
      const current = latest.get(slot)

      if (current === undefined || current.revision < version.revision) {
        latest.set(slot, version)
      }
    }

    this.versions = Object.freeze(
      [...latest.values()].filter((version) => !excluded.has(version.revision)),
    )

    Object.freeze(this)
  }

  /** 後の版で閉じた期間は、その版が終了しても復活しない。 */
  at(date: string): Version | null {
    let last: Version | null = null

    for (const version of this.versions) {
      if (
        version.effectiveFrom <= date &&
        (last === null || last.effectiveFrom < version.effectiveFrom)
      ) {
        last = version
      }
    }

    return last !== null &&
      last.state === "active" &&
      (last.effectiveTo === null || date < last.effectiveTo)
      ? last
      : null
  }
}
