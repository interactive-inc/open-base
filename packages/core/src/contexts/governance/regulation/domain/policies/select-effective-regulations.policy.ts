import type { RegulationSnapshot } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"

/** 確定の版と、指定の日までに記録した取り消していない周知の最初の日。 */
export type EstablishedRegulationVersion = Readonly<{
  revision: number
  snapshot: RegulationSnapshot
  /** 指定の日までの周知の最初の日。周知の記録が無ければ null。 */
  notified_on: string | null
}>

/** ある日に有効で、周知を記録した版。他の機能へはこの形で渡し、使った版を記録させる。 */
export type EffectiveRegulation = Readonly<{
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
export type WithheldRegulation = Readonly<{
  regulation_id: string
  revision: number
  version: number
  kind: RegulationSnapshot["kind"]
  title: string
}>

const isEffectiveOn = (snapshot: RegulationSnapshot, day: string) =>
  snapshot.effective_from <= day &&
  (snapshot.effective_until === null || day <= snapshot.effective_until)

/**
 * 規程ごとに、指定の日に有効な確定の版を選ぶ。有効な版が複数あれば施行日の最も遅い版を当てる。選んだ版にその日までの
 * 周知の記録が無ければ、前の版に戻さず、施行済みとして渡さない。
 */
export function selectEffectiveRegulations(
  versions: readonly EstablishedRegulationVersion[],
  day: string,
) {
  const chosen = new Map<string, EstablishedRegulationVersion>()
  for (const version of versions) {
    const { snapshot } = version
    if (snapshot.status !== "established" || !isEffectiveOn(snapshot, day)) continue
    const current = chosen.get(snapshot.id)
    if (
      !current ||
      snapshot.effective_from > current.snapshot.effective_from ||
      (snapshot.effective_from === current.snapshot.effective_from &&
        version.revision > current.revision)
    )
      chosen.set(snapshot.id, version)
  }
  const effective: EffectiveRegulation[] = []
  const withheld: WithheldRegulation[] = []
  for (const { revision, snapshot, notified_on } of [...chosen.values()].sort((left, right) =>
    left.snapshot.id.localeCompare(right.snapshot.id),
  )) {
    const version = snapshot.version ?? 0
    if (notified_on === null || notified_on > day) {
      withheld.push({
        regulation_id: snapshot.id,
        revision,
        version,
        kind: snapshot.kind,
        title: snapshot.title,
      })
      continue
    }
    effective.push({
      regulation_id: snapshot.id,
      revision,
      version,
      application_number: snapshot.established?.application_number ?? 0,
      kind: snapshot.kind,
      title: snapshot.title,
      body: snapshot.body,
      effective_from: snapshot.effective_from,
      effective_until: snapshot.effective_until,
      limits: snapshot.limits,
      documents: snapshot.documents,
      notified_on,
    })
  }
  return { effective, withheld }
}
