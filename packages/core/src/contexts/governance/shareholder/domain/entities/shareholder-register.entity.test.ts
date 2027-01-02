import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import { ShareholderMovementValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"
import {
  lineOf,
  movementOf,
  registerOf,
  shareClassOf,
  shareholderOf,
  today,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

/** 普通株式1,000株をすべて一人に発行した名簿。 */
function founded() {
  const common = shareClassOf()
  const alice = shareholderOf()
  const bob = shareholderOf({ name: "Another Person" })
  const issuance = movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 1000)])
  return { common, alice, bob, issuance }
}

const context = (register: ReturnType<typeof registerOf>, extra = {}) => ({
  today,
  decidedByHuman: true,
  certificatesIssued: false,
  ...extra,
  register,
})

const record = (fields: ReturnType<typeof movementOf>, input: ReturnType<typeof context>) =>
  input.register.record(new ShareholderMovementValue(fields), input)

test("持株が負になる異動と、種類の合計が発行済みの総数と合わない異動を拒む", () => {
  const { common, alice, bob, issuance } = founded()
  const empty = registerOf({ classes: [[common]], shareholders: [[alice], [bob]] })
  const shareholderClassTotalMismatch = record(
    movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 999)]),
    context(empty),
  )
  expect(shareholderClassTotalMismatch).toBeInstanceOf(ConflictError)
  expect(shareholderClassTotalMismatch).toMatchObject({ code: "shareholder_class_total_mismatch" })
  expect(record(issuance, context(empty))).toBeInstanceOf(ShareholderMovementEntity)
  const recorded = registerOf({
    classes: [[common]],
    shareholders: [[alice], [bob]],
    movements: [issuance],
  })
  const shareholderHoldingNegative = record(
    movementOf("transfer", "2021-04-01", [
      lineOf(alice.id, common.id, -1001),
      lineOf(bob.id, common.id, 1001),
    ]),
    context(recorded),
  )
  expect(shareholderHoldingNegative).toBeInstanceOf(ConflictError)
  expect(shareholderHoldingNegative).toMatchObject({ code: "shareholder_holding_negative" })
  expect(
    record(
      movementOf("transfer", "2021-04-01", [
        lineOf(alice.id, common.id, -1000),
        lineOf(bob.id, common.id, 1000),
      ]),
      context(recorded),
    ),
  ).toBeInstanceOf(ShareholderMovementEntity)
})

test("発行済みの総数は異動の有効日に有効な種類の版で比べる", () => {
  const { common, alice, issuance } = founded()
  const increased = {
    ...common,
    expected_revision: 1,
    issued_shares: 1500,
    effective_on: "2022-04-01",
  }
  const register = registerOf({
    classes: [[common, increased]],
    shareholders: [[alice]],
    movements: [issuance],
  })
  const more = (on: string) => movementOf("issuance", on, [lineOf(alice.id, common.id, 500)])
  const shareholderClassTotalMismatch = record(more("2022-03-31"), context(register))
  expect(shareholderClassTotalMismatch).toBeInstanceOf(ConflictError)
  expect(shareholderClassTotalMismatch).toMatchObject({ code: "shareholder_class_total_mismatch" })
  expect(record(more("2022-04-01"), context(register))).toBeInstanceOf(ShareholderMovementEntity)
})

test("種類ごとの増減の向き、有効日の順、今日より後、人の本人を確かめる", () => {
  const { common, alice, bob, issuance } = founded()
  const register = registerOf({
    classes: [[common]],
    shareholders: [[alice], [bob]],
    movements: [issuance],
  })
  const transfer = (on: string) =>
    movementOf("transfer", on, [
      lineOf(alice.id, common.id, -10),
      lineOf(bob.id, common.id, 10, { acquired_on: on }),
    ])
  const shareholderMovementOutOfOrder = record(transfer("2019-12-31"), context(register))
  expect(shareholderMovementOutOfOrder).toBeInstanceOf(ConflictError)
  expect(shareholderMovementOutOfOrder).toMatchObject({ code: "shareholder_movement_out_of_order" })
  const shareholderMovementInFuture = record(transfer("2027-04-11"), context(register))
  expect(shareholderMovementInFuture).toBeInstanceOf(ConflictError)
  expect(shareholderMovementInFuture).toMatchObject({ code: "shareholder_movement_in_future" })
  const shareholderHumanDecisionRequired = record(
    transfer("2021-01-01"),
    context(register, { decidedByHuman: false }),
  )
  expect(shareholderHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(shareholderHumanDecisionRequired).toMatchObject({
    code: "shareholder_human_decision_required",
  })
  for (const [kind, lines] of [
    ["issuance", [lineOf(alice.id, common.id, -10)]],
    ["cancellation", [lineOf(alice.id, common.id, 10)]],
    ["transfer", [lineOf(alice.id, common.id, -10)]],
    ["split", [lineOf(alice.id, common.id, -10)]],
    ["consolidation", [lineOf(alice.id, common.id, 10)]],
  ] as const) {
    const shareholderMovementKindInvalid = record(
      movementOf(kind, "2021-01-01", [...lines]),
      context(register),
    )
    expect(shareholderMovementKindInvalid).toBeInstanceOf(ConflictError)
    expect(shareholderMovementKindInvalid).toMatchObject({
      code: "shareholder_movement_kind_invalid",
    })
  }
})

test("行の株主と種類は、有効日に記載と版があるものに限る", () => {
  const { common, alice, issuance } = founded()
  const late = shareholderOf({ effective_on: "2023-01-01" })
  const carol = shareholderOf({ name: "Third Person" })
  const register = registerOf({
    classes: [[common]],
    shareholders: [[alice], [late], [carol]],
    movements: [issuance],
  })
  const to = (id: string, classId = common.id) =>
    movementOf("transfer", "2022-01-01", [lineOf(alice.id, classId, -10), lineOf(id, classId, 10)])
  const shareholderNotEffective = record(to(late.id), context(register))
  expect(shareholderNotEffective).toBeInstanceOf(ConflictError)
  expect(shareholderNotEffective).toMatchObject({ code: "shareholder_not_effective" })
  const shareholderNotFound = record(to("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"), context(register))
  expect(shareholderNotFound).toBeInstanceOf(NotFoundError)
  expect(shareholderNotFound).toMatchObject({ code: "shareholder_not_found" })
  const shareholderClassNotFound = record(
    to(carol.id, "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"),
    context(register),
  )
  expect(shareholderClassNotFound).toBeInstanceOf(NotFoundError)
  expect(shareholderClassNotFound).toMatchObject({ code: "shareholder_class_not_found" })
})

test("株券発行会社では株券の番号を持つ人を確かめ、設定が無ければ番号を受け付けない", () => {
  const { common, alice, bob } = founded()
  const issuance = movementOf("issuance", "2020-04-01", [
    lineOf(alice.id, common.id, 1000, { certificate_numbers: ["A-1", "A-2"] }),
  ])
  const register = registerOf({
    classes: [[common]],
    shareholders: [[alice], [bob]],
    movements: [issuance],
  })
  const issued = context(register, { certificatesIssued: true })
  const transfer = (out: string[], incoming: string[]) =>
    movementOf("transfer", "2021-01-01", [
      lineOf(alice.id, common.id, -500, { certificate_numbers: out }),
      lineOf(bob.id, common.id, 500, { certificate_numbers: incoming }),
    ])
  const shareholderCertificateNotHeld = record(transfer(["A-9"], []), issued)
  expect(shareholderCertificateNotHeld).toBeInstanceOf(ConflictError)
  expect(shareholderCertificateNotHeld).toMatchObject({ code: "shareholder_certificate_not_held" })
  const shareholderCertificateDuplicate = record(transfer([], ["A-1"]), issued)
  expect(shareholderCertificateDuplicate).toBeInstanceOf(ConflictError)
  expect(shareholderCertificateDuplicate).toMatchObject({
    code: "shareholder_certificate_duplicate",
  })
  expect(record(transfer(["A-1"], ["A-1"]), issued)).toBeInstanceOf(ShareholderMovementEntity)
  const shareholderCertificatesNotIssued = record(transfer(["A-1"], ["A-1"]), context(register))
  expect(shareholderCertificatesNotIssued).toBeInstanceOf(ConflictError)
  expect(shareholderCertificatesNotIssued).toMatchObject({
    code: "shareholder_certificates_not_issued",
  })
})

test("同じ株主と種類の行を重ねた異動と、有効日より後に取得した行は受け付けない", () => {
  const { common, alice } = founded()
  expect(() =>
    record(
      movementOf("issuance", "2020-04-01", [
        lineOf(alice.id, common.id, 500),
        lineOf(alice.id, common.id, 500),
      ]),
      context(registerOf({ classes: [[common]], shareholders: [[alice]] })),
    ),
  ).toThrow()
  expect(() =>
    record(
      movementOf("issuance", "2020-04-01", [
        lineOf(alice.id, common.id, 1000, { acquired_on: "2020-04-02" }),
      ]),
      context(registerOf({ classes: [[common]], shareholders: [[alice]] })),
    ),
  ).toThrow()
})

test("ある日に有効な版は次の版の有効日の前日までで、同じ有効日の版が続けば後の版を当てる", () => {
  const first = shareClassOf({ effective_on: "2020-04-01" })
  const register = registerOf({
    classes: [
      [
        first,
        { ...first, expected_revision: 1, effective_on: "2021-04-01" },
        { ...first, expected_revision: 2, effective_on: "2021-04-01" },
      ],
    ],
  })
  expect(register.shareClassOn(first.id, "2020-03-31")).toBeNull()
  expect(register.shareClassOn(first.id, "2021-03-31")?.revision).toBe(1)
  expect(register.shareClassOn(first.id, "2021-04-01")?.revision).toBe(3)
  expect(register.shareClassOn(first.id, "2030-01-01")?.revision).toBe(3)
})

test("取得した日は、持株が無い状態から最後に増えた行の取得した日にする", () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const register = registerOf({
    movements: [
      movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 100)]),
      movementOf("issuance", "2021-04-01", [
        lineOf(alice.id, common.id, 50, { acquired_on: "2021-04-01" }),
      ]),
      movementOf("cancellation", "2022-04-01", [lineOf(alice.id, common.id, -150)]),
      movementOf("issuance", "2023-04-01", [
        lineOf(alice.id, common.id, 10, { acquired_on: "2023-03-15" }),
      ]),
    ],
  })
  const on = (date: string) => register.holdingsOn(date).list()
  expect(on("2021-12-31")).toEqual([
    {
      shareholder_id: alice.id,
      class_id: common.id,
      shares: 150,
      acquired_on: "2020-04-01",
      certificate_numbers: [],
    },
  ])
  expect(on("2022-12-31")).toEqual([])
  expect(on("2023-04-01")[0]).toMatchObject({ shares: 10, acquired_on: "2023-03-15" })
})

test("ある日の名簿は種類の合計と発行済みの総数の一致を示し、持株のある株主だけを並べる", () => {
  const common = shareClassOf({ issued_shares: 100 })
  const raised = { ...common, expected_revision: 1, issued_shares: 150, effective_on: "2022-04-01" }
  const alice = shareholderOf()
  const moved = {
    ...alice,
    expected_revision: 1,
    address: "2-2 Example Town",
    effective_on: "2021-01-01",
  }
  const bob = shareholderOf({ name: "Another Person" })
  const register = registerOf({
    classes: [[common, raised]],
    shareholders: [[alice, moved], [bob]],
    movements: [movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 100)])],
  })
  const before = register.on("2020-12-31")
  expect(before.classes).toEqual([
    {
      id: common.id,
      revision: 1,
      name: "Common",
      issued_shares: 100,
      held_shares: 100,
      difference_shares: 0,
      balanced: true,
    },
  ])
  expect(before.entries.map((entry) => entry.shareholder.version.address)).toEqual([
    "1-1 Example Town",
  ])
  const after = register.on("2022-04-01")
  expect(after.classes[0]).toMatchObject({ issued_shares: 150, held_shares: 100, balanced: false })
  expect(after.entries.map((entry) => [entry.shareholder.id, entry.shareholder.revision])).toEqual([
    [alice.id, 2],
  ])
})
