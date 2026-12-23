import { type ShareholderInspectionValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"
import {
  type ShareholderMovementValue,
  type ShareholderMovementLine,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"
import { type ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { type ShareClassValue } from "@open-base/core/governance/shareholder/domain/values/share-class.value"
import type {
  StoredShareClass,
  StoredShareholder,
  StoredShareholderMovement,
} from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"

export const today = "2027-04-10"

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `dddddddd-dddd-4ddd-8ddd-${sequence.toString(16).padStart(12, "0")}`
}

/** 普通株式の種類の最初の版。 */
export function shareClassOf(extra: Partial<ShareClassValue> = {}): Readonly<ShareClassValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    name: "Common",
    issued_shares: 1000,
    effective_on: "2020-04-01",
    reason: "Incorporation",
    ...extra,
  }
}

/** 個人の株主の記載の最初の版。 */
export function shareholderOf(
  extra: Partial<ShareholderChangeValue> = {},
): Readonly<ShareholderChangeValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    kind: "individual",
    name: "Example Person",
    address: "1-1 Example Town",
    effective_on: "2020-04-01",
    reason: "Incorporation",
    ...extra,
  }
}

/** 異動の一行。増える行には取得した日を付ける。 */
export function lineOf(
  shareholderId: string,
  classId: string,
  shares: number,
  extra: Partial<ShareholderMovementLine> = {},
): ShareholderMovementLine {
  return {
    shareholder_id: shareholderId,
    class_id: classId,
    shares,
    acquired_on: shares > 0 ? "2020-04-01" : null,
    certificate_numbers: [],
    ...extra,
  }
}

/** 異動の記録。 */
export function movementOf(
  kind: ShareholderMovementValue["kind"],
  effectiveOn: string,
  lines: ShareholderMovementLine[],
  extra: Partial<ShareholderMovementValue> = {},
): Readonly<ShareholderMovementValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    kind,
    effective_on: effectiveOn,
    lines,
    evidence: [{ type: "document", description: "Minutes of the board meeting" }],
    decision: null,
    note: null,
    ...extra,
  }
}

/** 閲覧の請求を受け付けた最初の版。 */
export function inspectionOf(
  extra: Partial<ShareholderInspectionValue> = {},
): Readonly<ShareholderInspectionValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    requester: { type: "shareholder", name: "Example Requester" },
    kinds: ["inspection"],
    stated_reason: "To call a general meeting",
    received_on: "2027-04-01",
    status: "received",
    responded_on: null,
    refusal_reason: null,
    note: null,
    ...extra,
  }
}

/** 保存した版の形に直す。 */
export function stored<T extends { expected_revision: number }>(
  command: T,
  recordedAt = "2027-04-01T00:00:00.000Z",
) {
  const { expected_revision, ...rest } = command
  return { ...rest, revision: expected_revision + 1, recorded_at: recordedAt }
}

/** 記録済みの名簿。種類と記載は版の並び、異動は記録した順。 */
export function registerOf(
  input: Readonly<{
    classes?: ShareClassValue[][]
    shareholders?: ShareholderChangeValue[][]
    movements?: ShareholderMovementValue[]
  }>,
) {
  const classes = new Map<string, StoredShareClass[]>()
  for (const versions of input.classes ?? []) {
    classes.set(
      versions[0]!.id,
      versions.map((version) => stored(version)),
    )
  }
  const shareholders = new Map<string, StoredShareholder[]>()
  for (const versions of input.shareholders ?? []) {
    shareholders.set(
      versions[0]!.id,
      versions.map((version) => stored(version)),
    )
  }
  const movements: StoredShareholderMovement[] = (input.movements ?? []).map((movement, index) =>
    stored(movement, `2027-04-01T00:00:${String(index).padStart(2, "0")}.000Z`),
  )
  return { classes, shareholders, movements }
}
