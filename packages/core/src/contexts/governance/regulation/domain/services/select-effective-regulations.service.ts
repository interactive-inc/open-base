import type { RegulationSnapshot } from "@open-base/core/governance/regulation/lib/stored-regulation-rules"

/** 確定の版と、指定の日までに記録した取り消していない周知の最初の日。 */
type EstablishedRegulationVersion = Readonly<{
  revision: number
  snapshot: RegulationSnapshot
  /** 指定の日までの周知の最初の日。周知の記録が無ければ null。 */
  notified_on: string | null
}>

/** ある日に有効で、周知を記録した版。他の機能へはこの形で渡し、使った版を記録させる。 */
type EffectiveRegulation = Readonly<{
  regulation_id: string
  revision: number
  version: number
  application_number: number
  kind: RegulationSnapshot["kind"]
  title: string
  body: string
  effective_from: string
  effective_until: string | null
  limits: RegulationSnapshot["limits"]
  documents: RegulationSnapshot["documents"]
  notified_on: string
}>

/** ある日に有効な版はあるが、その日までに周知を記録していない規程。他の機能へは渡さない。 */
type WithheldRegulation = Readonly<{
  regulation_id: string
  revision: number
  version: number
  kind: RegulationSnapshot["kind"]
  title: string
}>

export class SelectEffectiveRegulationsService {
  private static readonly isEffectiveOn = (snapshot: RegulationSnapshot, day: string) =>
    snapshot.effective_from <= day &&
    (snapshot.effective_until === null || day <= snapshot.effective_until)

  /**
   * 規程ごとに、指定の日に有効な確定の版を選ぶ。有効な版が複数あれば施行日の最も遅い版を当てる。選んだ版にその日までの
   * 周知の記録が無ければ、前の版に戻さず、施行済みとして渡さない。
   */
  selectEffectiveRegulations(versions: readonly EstablishedRegulationVersion[], day: string) {
    const chosen = new Map<string, EstablishedRegulationVersion>()

    for (const version of versions) {
      if (
        version.snapshot.status !== "established" ||
        !SelectEffectiveRegulationsService.isEffectiveOn(version.snapshot, day)
      ) {
        continue
      }

      const current = chosen.get(version.snapshot.id)

      if (
        !current ||
        version.snapshot.effective_from > current.snapshot.effective_from ||
        (version.snapshot.effective_from === current.snapshot.effective_from &&
          version.revision > current.revision)
      ) {
        chosen.set(version.snapshot.id, version)
      }
    }

    const effective: EffectiveRegulation[] = []
    const withheld: WithheldRegulation[] = []

    for (const item of [...chosen.values()].sort((left, right) =>
      left.snapshot.id.localeCompare(right.snapshot.id),
    )) {
      const version = item.snapshot.version ?? 0

      if (item.notified_on === null || item.notified_on > day) {
        withheld.push({
          regulation_id: item.snapshot.id,
          revision: item.revision,
          version,
          kind: item.snapshot.kind,
          title: item.snapshot.title,
        })

        continue
      }

      effective.push({
        regulation_id: item.snapshot.id,
        revision: item.revision,
        version,
        application_number: item.snapshot.established?.application_number ?? 0,
        kind: item.snapshot.kind,
        title: item.snapshot.title,
        body: item.snapshot.body,
        effective_from: item.snapshot.effective_from,
        effective_until: item.snapshot.effective_until,
        limits: item.snapshot.limits,
        documents: item.snapshot.documents,
        notified_on: item.notified_on,
      })
    }

    return { effective, withheld }
  }
}
