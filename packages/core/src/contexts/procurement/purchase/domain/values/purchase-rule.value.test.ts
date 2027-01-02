import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"
import { PurchaseRuleValue } from "@open-base/core/procurement/purchase/domain/values/purchase-rule.value"
import {
  notice,
  ordered,
  requested,
} from "@open-base/core/procurement/purchase/test/purchase-command.test-support"

const order = (ordered_on: string, payment_due_on = "2027-06-01") =>
  new PurchaseChangeValue({
    ...requested,
    expected_revision: 3,
    kind: "service",
    scale: {
      self_capital_yen: 1000,
      self_employees: 5,
      supplier_capital_yen: 1000,
      supplier_employees: 5,
      supplier_declared_on: "2025-01-01",
      supplier_declaration: "Written declaration",
    },
    notice: {
      ...notice,
      ordered_on,
      notified_on: ordered_on,
      delivery_due_on: "2027-04-02",
      delivery_place: "Office",
      inspects: false,
      inspection_due_on: null,
      payment_due_on,
      payment_method: "cash",
    },
    receipts: [
      { received_on: "2027-04-02", note: null },
      { received_on: "2027-04-04", note: null },
    ],
    inspections: [{ inspected_on: "2027-04-03", result: "rejected", note: "Broken" }],
    status: "received",
    change: { type: "received" },
  })

test("最初の版の施行日前と全委託への適用開始日の前後で判定を切り替える", () => {
  expect(PurchaseRuleValue.determine(order("2025-12-31"))).toBeNull()
  expect(PurchaseRuleValue.determine(order("2026-01-01"))?.version).toBe("2026-01-01")
  expect(PurchaseRuleValue.determine(order("2027-03-31"))?.payment_limit_days).toBeNull()
  expect(PurchaseRuleValue.determine(order("2027-04-01"))?.payment_limit_days).toBe(60)
})

test("再受領しても初回受領日を含めて数え、上限当日までを認める", () => {
  const purchase = order("2027-04-01")
  const rule = PurchaseRuleValue.determine(purchase)!

  expect(rule.paymentLimitOn(purchase)).toBe("2027-05-31")
  expect(rule.check(purchase)).toEqual(new ConflictError("purchase_payment_due_exceeds_limit"))
  expect(rule.check(order("2027-04-01", "2027-05-31"))).toBeNull()
})

test("従業員のいない発注法人の役員数と受注者の形態で明示と支払期限を分ける", () => {
  const individual = {
    form: "individual" as const,
    officers: 0,
    uses_employees: false,
    evidence_revision: "v1",
  }
  const company = { ...individual, form: "corporation" as const, officers: 2 }
  const solo = { ...company, officers: 1 }
  const purchase = (freelance?: PurchaseChangeValue["scale"]["freelance"]) =>
    new PurchaseChangeValue({
      ...ordered(),
      kind: "service",
      scale: {
        ...requested.scale,
        self_capital_yen: 1_000_000,
        self_employees: 0,
        supplier_capital_yen: null,
        supplier_employees: 0,
        freelance,
      },
      notice: { ...notice, payment_due_on: "2026-09-30" },
    })

  for (const command of [
    purchase(),
    purchase({ self: company, supplier: individual }),
    purchase({ self: company, supplier: solo }),
  ]) {
    expect(PurchaseRuleValue.determine(command)?.check(command)).toEqual(
      new ConflictError("purchase_payment_due_exceeds_limit"),
    )
  }

  expect(PurchaseRuleValue.determine(purchase({ self: solo, supplier: individual }))).toMatchObject(
    { freelance_act: true, payment_limit_days: null },
  )
  expect(PurchaseRuleValue.determine(purchase({ self: company, supplier: company }))).toMatchObject(
    { freelance_act: false, payment_limit_days: null },
  )
})
