import type { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"

/** 確定の版と、指定の日までに記録した取り消していない周知の最初の日。 */
type EstablishedRegulationVersion = Readonly<{
  regulation: RegulationEntity
  /** 指定の日までの周知の最初の日。周知の記録が無ければ null。 */
  notified_on: string | null
}>

/** ある日に有効で、周知を記録した版。他の機能へはこの形で渡し、使った版を記録させる。 */
type EffectiveRegulation = Readonly<{
  regulation_id: string
  revision: number
  version: number
  application_number: number
  kind: RegulationEntity["version"]["kind"]
  title: string
  body: string
  effective_from: string
  effective_until: string | null
  limits: RegulationEntity["version"]["limits"]
  documents: RegulationEntity["version"]["documents"]
  notified_on: string
}>

/** ある日に有効な版はあるが、その日までに周知を記録していない規程。他の機能へは渡さない。 */
type WithheldRegulation = Readonly<{
  regulation_id: string
  revision: number
  version: number
  kind: RegulationEntity["version"]["kind"]
  title: string
}>

export class SelectEffectiveRegulationsService {
  /**
   * 規程ごとに、指定の日に有効な確定の版を選ぶ。有効な版が複数あれば施行日の最も遅い版を当てる。選んだ版にその日までの
   * 周知の記録が無ければ、前の版に戻さず、施行済みとして渡さない。
   */
  selectEffectiveRegulations(versions: readonly EstablishedRegulationVersion[], day: string) {
    const chosen = new Map<string, EstablishedRegulationVersion>()

    for (const version of versions) {
      if (!version.regulation.isEffectiveOn(day)) {
        continue
      }

      const current = chosen.get(version.regulation.id)

      if (
        !current ||
        version.regulation.version.effective_from > current.regulation.version.effective_from ||
        (version.regulation.version.effective_from === current.regulation.version.effective_from &&
          version.regulation.revision > current.regulation.revision)
      ) {
        chosen.set(version.regulation.id, version)
      }
    }

    const effective: EffectiveRegulation[] = []
    const withheld: WithheldRegulation[] = []

    for (const item of [...chosen.values()].sort((left, right) =>
      left.regulation.id.localeCompare(right.regulation.id),
    )) {
      const version = item.regulation.establishedVersion ?? 0

      if (item.notified_on === null || item.notified_on > day) {
        withheld.push({
          regulation_id: item.regulation.id,
          revision: item.regulation.revision,
          version,
          kind: item.regulation.version.kind,
          title: item.regulation.version.title,
        })

        continue
      }

      effective.push({
        regulation_id: item.regulation.id,
        revision: item.regulation.revision,
        version,
        application_number: item.regulation.established?.application_number ?? 0,
        kind: item.regulation.version.kind,
        title: item.regulation.version.title,
        body: item.regulation.version.body,
        effective_from: item.regulation.version.effective_from,
        effective_until: item.regulation.version.effective_until,
        limits: item.regulation.version.limits,
        documents: item.regulation.version.documents,
        notified_on: item.notified_on,
      })
    }

    return { effective, withheld }
  }
}
