import type { ShareholderInspectionValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"
import { ShareholderMovementValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"
import { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { ShareClassValue } from "@open-base/core/governance/shareholder/domain/values/share-class.value"
import { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import { ShareholderRegisterEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-register.entity"

type ShareClassFields = ConstructorParameters<typeof ShareClassValue>[0]
type ShareholderFields = ConstructorParameters<typeof ShareholderChangeValue>[0]
type MovementFields = ConstructorParameters<typeof ShareholderMovementValue>[0]
type InspectionFields = ConstructorParameters<typeof ShareholderInspectionValue>[0]

export const today = "2027-04-10"

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `dddddddd-dddd-4ddd-8ddd-${sequence.toString(16).padStart(12, "0")}`
}

/** 普通株式の種類の最初の版。 */
export function shareClassOf(extra: Partial<ShareClassFields> = {}): ShareClassFields {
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
export function shareholderOf(extra: Partial<ShareholderFields> = {}): ShareholderFields {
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
  extra: Partial<MovementFields["lines"][number]> = {},
): MovementFields["lines"][number] {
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
  kind: MovementFields["kind"],
  effectiveOn: string,
  lines: MovementFields["lines"][number][],
  extra: Partial<MovementFields> = {},
): MovementFields {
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
export function inspectionOf(extra: Partial<InspectionFields> = {}): InspectionFields {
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

/** 記録済みの名簿。種類と記載は版の並び、異動は記録した順。 */
export function registerOf(
  input: Readonly<{
    classes?: ShareClassFields[][]
    shareholders?: ShareholderFields[][]
    movements?: MovementFields[]
  }>,
) {
  return new ShareholderRegisterEntity(versionsOf(input))
}

/** 台帳から読んだ、すべての種類、記載、異動。 */
export function versionsOf(
  input: Readonly<{
    classes?: ShareClassFields[][]
    shareholders?: ShareholderFields[][]
    movements?: MovementFields[]
  }>,
) {
  return {
    classes: (input.classes ?? [])
      .flat()
      .map((fields) => new ShareClassEntity({ version: new ShareClassValue(fields) })),
    shareholders: (input.shareholders ?? []).flat().map(
      (fields) =>
        new ShareholderEntity({
          version: new ShareholderChangeValue(fields),
          recorded: {
            accountId: "dddddddd-dddd-4ddd-8ddd-ffffffffffff",
            requestId: "request",
            at: "2027-04-01T00:00:00.000Z",
          },
        }),
    ),
    movements: (input.movements ?? []).map(
      (fields) => new ShareholderMovementEntity({ version: new ShareholderMovementValue(fields) }),
    ),
  }
}
