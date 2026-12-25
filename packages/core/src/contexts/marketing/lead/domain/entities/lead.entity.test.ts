import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

const lead = leadOf()
type Fields = Parameters<typeof leadOf>[0]

const open = (extra: Fields = {}) =>
  LeadEntity.open(new LeadChangeValue({ ...lead, ...extra })) as LeadEntity

const next = (extra: Fields = {}) =>
  new LeadChangeValue({ ...lead, expected_revision: 1, ...extra })

const event = (on: string) => ({ on, evidence: { kind: "email" as const, reference: null } })

test("最初の版は版0から始め、次の版は今の版を前提にする", () => {
  expect(LeadEntity.open(next())).toMatchObject({ code: "lead_revision_conflict" })
  expect(open().change(next({ expected_revision: 2 }))).toMatchObject({
    code: "lead_revision_conflict",
  })
  expect(open().change(next())).toBeInstanceOf(LeadEntity)
})

test("状態はどの向きにも直せる", () => {
  const states = [
    { status: "new", excluded_reason: null },
    { status: "working", excluded_reason: null },
    { status: "nurturing", excluded_reason: null },
    { status: "excluded", excluded_reason: "unreachable" },
  ] as const

  for (const from of states) {
    for (const to of states) {
      expect(open(from).change(next(to))).toBeInstanceOf(LeadEntity)
    }
  }
})

test("電話を断られた記録は消さず、日を前に戻さず、状態を戻しても残す", () => {
  const refused = open({ call_refusal: { on: "2027-04-01", note: null } })

  for (const call_refusal of [null, { on: "2027-03-31", note: null }]) {
    const failure = refused.change(next({ call_refusal }))
    expect(failure).toBeInstanceOf(ConflictError)
    expect(failure).toMatchObject({ code: "lead_call_refusal_removed" })
  }

  expect(
    refused.change(next({ status: "working", call_refusal: { on: "2027-04-02", note: "Again" } })),
  ).toBeInstanceOf(LeadEntity)
})

test("宣伝のメールの同意と拒否は消さず、日を前に戻さない", () => {
  const consented = open({ marketing_email: { consent: event("2027-04-01"), refusal: null } })
  const refusal = event("2027-05-01")

  for (const marketing_email of [
    null,
    { consent: null, refusal },
    { consent: event("2027-03-31"), refusal: null },
  ]) {
    expect(consented.change(next({ marketing_email }))).toMatchObject({
      code: "lead_marketing_record_removed",
    })
  }

  expect(
    consented.change(next({ marketing_email: { consent: event("2027-04-01"), refusal } })),
  ).toBeInstanceOf(LeadEntity)
  expect(
    open({ marketing_email: { consent: null, refusal } }).change(next({ marketing_email: null })),
  ).toMatchObject({ code: "lead_marketing_record_removed" })
})

test("断られた記録か同意の記録を持つリードだけを残す", () => {
  const marketing = (consent: boolean, refusal: boolean) => ({
    consent: consent ? event("2027-04-01") : null,
    refusal: refusal ? event("2027-04-01") : null,
  })

  expect(open({ call_refusal: { on: "2027-04-01", note: null } }).isRetained).toBe(true)
  expect(open({ marketing_email: marketing(true, false) }).isRetained).toBe(true)
  expect(open({ marketing_email: marketing(false, true) }).isRetained).toBe(true)
  expect(open({ marketing_email: marketing(false, false) }).isRetained).toBe(false)
  expect(open({ status: "excluded", excluded_reason: "unreachable" }).isRetained).toBe(false)
  expect(open().isRetained).toBe(false)
})

test("断られた記録を、残した方が同じ日かそれより後で持つかを見分ける", () => {
  const called = open({ call_refusal: { on: "2027-04-01", note: null } })
  const mailed = open({
    marketing_email: { consent: event("2027-03-01"), refusal: event("2027-04-01") },
  })
  const consented = open({ marketing_email: { consent: event("2027-05-01"), refusal: null } })

  for (const lead of [called, mailed]) {
    expect(lead.isRefusalKeptBy(open())).toBe(false)
    expect(lead.isRefusalKeptBy(consented)).toBe(false)
    expect(lead.isRefusalKeptBy(lead)).toBe(true)
    expect(open().isRefusalKeptBy(lead)).toBe(true)
  }
  expect(called.isRefusalKeptBy(open({ call_refusal: { on: "2027-03-31", note: null } }))).toBe(
    false,
  )
  expect(
    mailed.isRefusalKeptBy(
      open({ marketing_email: { consent: null, refusal: event("2027-04-02") } }),
    ),
  ).toBe(true)
  // 同意だけなら、残した方に写さなくても、断られた相手に声を掛けることは無い。
  expect(consented.isRefusalKeptBy(open())).toBe(true)
})
