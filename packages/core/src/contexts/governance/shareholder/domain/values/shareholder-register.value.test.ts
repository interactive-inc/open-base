import { expect, test } from "vitest"
import { shareholderRegisterRules } from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"
import {
  lineOf,
  movementOf,
  registerOf,
  shareClassOf,
  shareholderOf,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

test("ある日に有効な版は次の版の有効日の前日までで、同じ有効日の版が続けば後の版を当てる", () => {
  const versions = [
    { effective_on: "2020-04-01", revision: 1 },
    { effective_on: "2021-04-01", revision: 2 },
    { effective_on: "2021-04-01", revision: 3 },
  ]
  expect(shareholderRegisterRules.versionOn(versions, "2020-03-31")).toBeNull()
  expect(shareholderRegisterRules.versionOn(versions, "2021-03-31")?.revision).toBe(1)
  expect(shareholderRegisterRules.versionOn(versions, "2021-04-01")?.revision).toBe(3)
  expect(shareholderRegisterRules.versionOn(versions, "2030-01-01")?.revision).toBe(3)
})

test("取得した日は、持株が無い状態から最後に増えた行の取得した日にする", () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const { movements } = registerOf({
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
  const on = (date: string) =>
    shareholderRegisterRules.listHoldings(shareholderRegisterRules.holdingsOn(movements, date))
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
  const before = shareholderRegisterRules.composeShareholderRegister({
    asOf: "2020-12-31",
    ...register,
  })
  expect(before.classes).toEqual([
    {
      id: common.id,
      revision: 1,
      name: "Common",
      issued_shares: 100,
      held_shares: 100,
      balanced: true,
    },
  ])
  expect(before.entries.map((entry) => entry.shareholder.address)).toEqual(["1-1 Example Town"])
  const after = shareholderRegisterRules.composeShareholderRegister({
    asOf: "2022-04-01",
    ...register,
  })
  expect(after.classes[0]).toMatchObject({ issued_shares: 150, held_shares: 100, balanced: false })
  expect(after.entries.map((entry) => [entry.shareholder.id, entry.shareholder.revision])).toEqual([
    [alice.id, 2],
  ])
})
