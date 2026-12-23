import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

/** 保存した株式の種類の版。版の番号と記録した時刻を持つ。 */
export type StoredShareClass = Readonly<{
  id: string
  name: string
  issued_shares: number
  effective_on: string
  reason: string
  revision: number
  recorded_at: string
}>

/** 保存した名簿の記載の版。版の番号と記録した時刻を持つ。 */
export type StoredShareholder = Readonly<{
  id: string
  kind: "individual" | "corporation"
  name: string
  address: string
  effective_on: string
  reason: string
  revision: number
  recorded_at: string
}>

/** 異動の一行。株主と種類ごとの株式の数の増減。 */
type StoredShareholderMovementLine = Readonly<{
  shareholder_id: string
  class_id: string
  shares: number
  acquired_on: string | null
  certificate_numbers: readonly string[]
}>

/** 保存した異動。版の番号と記録した時刻を持つ。 */
export type StoredShareholderMovement = Readonly<{
  id: string
  kind: "transfer" | "issuance" | "cancellation" | "split" | "consolidation" | "other"
  effective_on: string
  lines: readonly StoredShareholderMovementLine[]
  evidence: ReadonlyArray<
    | Readonly<{ type: "attachment"; attachment_id: string; sha256: string }>
    | Readonly<{ type: "document"; description: string }>
  >
  decision: Readonly<{ decided_on: string; decided_by: string; reference: string }> | null
  note: string | null
  revision: number
  recorded_at: string
}>

/** 株主と種類ごとの持株。取得した日は、持株が無い状態から最後に増えた行の取得した日。 */
type ShareholderHolding = Readonly<{
  shareholder_id: string
  class_id: string
  shares: number
  acquired_on: string | null
  certificate_numbers: readonly string[]
}>

/** 異動を当てている途中の持株。株券の番号は種類の中で持つ。 */
type MutableHolding = {
  shares: number
  acquired_on: string | null
  certificates: Set<string>
}

/** ある日の株式の種類。発行済みの総数と持株の合計、両者が一致するか。 */
type RegisterClass = Readonly<{
  id: string
  revision: number
  name: string
  issued_shares: number
  held_shares: number
  balanced: boolean
}>

/** ある日の名簿の一件。版は、その日に有効な名簿の記載の版。 */
type RegisterEntry = Readonly<{
  shareholder: StoredShareholder
  holdings: readonly ShareholderHolding[]
}>

/** 持株の鍵。 */
const holdingKey = (shareholderId: string, classId: string) => `${shareholderId}:${classId}`

/**
 * 有効日の付いた版の並び（版の番号の昇順で、有効日は前の版より前にならない）から、ある日に有効な版を選ぶ。各版は
 * 次の版の有効日の前日まで有効で、同じ有効日の版が続くときは後の版を当てる。有効な版が無ければ null。
 */
function versionOn<T extends Readonly<{ effective_on: string }>>(
  versions: readonly T[],
  date: string,
): T | null {
  for (const entry of versions.entries()) {
    const period = {
      startsOn: entry[1].effective_on,
      endsOn: versions[entry[0] + 1]?.effective_on ?? null,
    }
    if (new HalfOpenPeriod(period).containsDate(date)) {
      return entry[1]
    }
  }
  return null
}

/** 異動を有効日の順に並べる。同じ有効日では記録した順。 */
function orderMovements<
  T extends Readonly<{ effective_on: string; recorded_at: string; id: string }>,
>(movements: readonly T[]): T[] {
  return movements.toSorted(
    (left, right) =>
      left.effective_on.localeCompare(right.effective_on) ||
      left.recorded_at.localeCompare(right.recorded_at) ||
      left.id.localeCompare(right.id),
  )
}

/**
 * 一つの異動を持株に当てる。減る行を先に当て、手放した株券の番号を外してから、増える行の株式の数と受け取った株券の
 * 番号を足す。持株が無い状態から増えた行の取得した日を持株の取得した日にする。持株の数は負にもなり、確かめるのは
 * 呼び出し側。
 */
function applyMovement(
  holdings: Map<string, MutableHolding>,
  movement: Readonly<{ lines: readonly StoredShareholderMovementLine[] }>,
) {
  const holdingOf = (key: string) => {
    const current = holdings.get(key)
    if (current) {
      return current
    }
    const created: MutableHolding = { shares: 0, acquired_on: null, certificates: new Set() }
    holdings.set(key, created)
    return created
  }
  const ordered = movement.lines.toSorted((left, right) => left.shares - right.shares)
  for (const line of ordered) {
    const holding = holdingOf(holdingKey(line.shareholder_id, line.class_id))
    const before = holding.shares
    holding.shares += line.shares
    if (line.shares > 0) {
      if (before <= 0) {
        holding.acquired_on = line.acquired_on
      }
      for (const number of line.certificate_numbers) {
        holding.certificates.add(number)
      }
    } else {
      for (const number of line.certificate_numbers) {
        holding.certificates.delete(number)
      }
      if (holding.shares <= 0) {
        holding.acquired_on = null
      }
    }
  }
}

/** ある日までの異動を当てた持株。日付が null ならすべての異動を当てる。 */
function holdingsOn(
  movements: ReadonlyArray<StoredShareholderMovement>,
  date: string | null,
): Map<string, MutableHolding> {
  const holdings = new Map<string, MutableHolding>()
  for (const movement of orderMovements(movements)) {
    if (date !== null && movement.effective_on > date) {
      break
    }
    applyMovement(holdings, movement)
  }
  return holdings
}

/** 持株を一覧の形に直す。持株の無い組は除く。 */
function listHoldings(holdings: ReadonlyMap<string, MutableHolding>): ShareholderHolding[] {
  return [...holdings.entries()]
    .filter((entry) => entry[1].shares > 0)
    .map((entry) => {
      const parts = entry[0].split(":")
      const shareholder_id = parts[0] ?? ""
      const class_id = parts[1] ?? ""
      return {
        shareholder_id,
        class_id,
        shares: entry[1].shares,
        acquired_on: entry[1].acquired_on,
        certificate_numbers: [...entry[1].certificates].toSorted(),
      }
    })
    .toSorted(
      (left, right) =>
        left.shareholder_id.localeCompare(right.shareholder_id) ||
        left.class_id.localeCompare(right.class_id),
    )
}

/** 種類ごとの持株の合計。 */
function heldSharesByClass(holdings: ReadonlyMap<string, MutableHolding>) {
  const totals = new Map<string, number>()
  for (const entry of holdings) {
    const classId = entry[0].split(":")[1] ?? ""
    totals.set(classId, (totals.get(classId) ?? 0) + entry[1].shares)
  }
  return totals
}

/** 版を記録ごとにまとめ、版の番号の昇順に並べる。 */
function groupVersions<T extends Readonly<{ id: string; revision: number }>>(
  rows: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>()
  for (const row of rows) {
    grouped.set(row.id, [...(grouped.get(row.id) ?? []), row])
  }
  for (const versions of grouped.values()) {
    versions.sort((a, b) => a.revision - b.revision)
  }
  return grouped
}

/**
 * ある日の株主名簿を組み立てる。種類はその日に有効な版の発行済みの総数と、その日までの異動を当てた持株の合計を並べ、
 * 一致しなければ `balanced` を false にする。株主はその日に持株のある人だけを、その日に有効な記載の版で返す。
 */
function composeShareholderRegister(
  input: Readonly<{
    asOf: string
    classes: ReadonlyMap<string, readonly StoredShareClass[]>
    shareholders: ReadonlyMap<string, readonly StoredShareholder[]>
    movements: readonly StoredShareholderMovement[]
  }>,
) {
  const holdings = holdingsOn(input.movements, input.asOf)
  const held = heldSharesByClass(holdings)
  const classes: RegisterClass[] = []
  for (const entry of input.classes) {
    const version = versionOn(entry[1], input.asOf)
    if (!version) {
      continue
    }
    const heldShares = held.get(entry[0]) ?? 0
    classes.push({
      id: entry[0],
      revision: version.revision,
      name: version.name,
      issued_shares: version.issued_shares,
      held_shares: heldShares,
      balanced: heldShares === version.issued_shares,
    })
  }
  const byShareholder = new Map<string, ShareholderHolding[]>()
  for (const holding of listHoldings(holdings)) {
    byShareholder.set(holding.shareholder_id, [
      ...(byShareholder.get(holding.shareholder_id) ?? []),
      holding,
    ])
  }
  const entries: RegisterEntry[] = []
  for (const entry of byShareholder) {
    const versions = input.shareholders.get(entry[0]) ?? []
    const shareholder = versionOn(versions, input.asOf) ?? versions[0]
    if (shareholder) {
      entries.push({ shareholder, holdings: entry[1] })
    }
  }
  return {
    as_of: input.asOf,
    classes: classes.toSorted((left, right) => left.id.localeCompare(right.id)),
    entries: entries.toSorted((left, right) =>
      left.shareholder.id.localeCompare(right.shareholder.id),
    ),
  }
}
export const shareholderRegisterRules = Object.freeze({
  holdingKey,
  versionOn,
  orderMovements,
  applyMovement,
  holdingsOn,
  listHoldings,
  heldSharesByClass,
  groupVersions,
  composeShareholderRegister,
})
