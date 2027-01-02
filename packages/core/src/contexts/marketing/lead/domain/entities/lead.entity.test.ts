import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

const lead = leadOf()
const organization_id = crypto.randomUUID()
const person_id = crypto.randomUUID()
type Fields = Parameters<typeof leadOf>[0]

const today = "2027-06-30"

const open = (extra: Fields = {}) =>
  LeadEntity.open(new LeadChangeValue({ ...lead, ...extra }), today) as LeadEntity

/** 今日、次の版を足す。 */
const change = (current: LeadEntity, command: LeadChangeValue) => current.change(command, today)

const next = (extra: Fields = {}) =>
  new LeadChangeValue({ ...lead, expected_revision: 1, ...extra })

const event = (on: string) => ({ on, evidence: { kind: "email" as const, reference: null } })

test("最初の版は版0から始め、次の版は今の版を前提にする", () => {
  expect(LeadEntity.open(next(), today)).toMatchObject({ code: "lead_revision_conflict" })
  expect(change(open(), next({ expected_revision: 2 }))).toMatchObject({
    code: "lead_revision_conflict",
  })
  expect(change(open(), next())).toBeInstanceOf(LeadEntity)
})

/** 取引を始めた、2番目の版のリード。 */
const converted = (extra: Fields = {}) =>
  open(extra).convert({
    expected_revision: 1,
    organization_id,
    person_id,
    converted_on: "2027-04-01",
  }) as LeadEntity

test("状態はどの向きにも直せる。取引を始めた状態には、取引開始だけでする", () => {
  const states = [
    { status: "new", excluded_reason: null },
    { status: "working", excluded_reason: null },
    { status: "nurturing", excluded_reason: null },
    { status: "excluded", excluded_reason: "unreachable" },
  ] as const

  for (const from of states) {
    for (const to of states) {
      expect(change(open(from), next(to))).toBeInstanceOf(LeadEntity)
    }
    expect(change(open(from), next({ status: "converted" }))).toMatchObject({
      constructor: ConflictError,
      code: "lead_conversion_required",
    })
    expect(change(converted(), next({ ...from, expected_revision: 2 }))).toBeInstanceOf(LeadEntity)
  }
  expect(
    LeadEntity.open(new LeadChangeValue({ ...lead, status: "converted" }), today),
  ).toMatchObject({
    code: "lead_conversion_required",
  })
})

test("取引を始めた版は、相手と日のほかを今の版のまま残し、理由は引き継がない", () => {
  const facts = { department: "Sales", call_refusal: { on: "2027-03-01", note: null } }
  const working = open({ ...facts, status: "working", reason: "Called back" })
  const conversion = { expected_revision: 1, organization_id, converted_on: "2027-04-01" }

  expect((working.convert({ ...conversion, person_id: null }) as LeadEntity).version).toEqual(
    new LeadChangeValue({
      ...lead,
      ...facts,
      ...conversion,
      company_name_kana: null,
      email_undeliverable_on: null,
      status: "converted",
    }),
  )
})

test("取引を始めたリード、古い版、対象外のリードからは始められない", () => {
  const conversion = {
    expected_revision: 1,
    organization_id,
    person_id,
    converted_on: "2027-04-01",
  }

  expect(converted().convert({ ...conversion, expected_revision: 2 })).toMatchObject({
    constructor: ConflictError,
    code: "lead_converted",
  })
  expect(open().convert({ ...conversion, expected_revision: 2 })).toMatchObject({
    constructor: ConflictError,
    code: "lead_revision_conflict",
  })
  expect(
    open({ status: "excluded", excluded_reason: "unreachable" }).convert(conversion),
  ).toMatchObject({ constructor: ConflictError, code: "lead_excluded" })
})

test("取引を始めた日は後の版が引き継ぎ、状態を戻すと消え、もう一度始められる", () => {
  const corrected = change(
    converted(),
    next({ expected_revision: 2, status: "converted", note: "Corrected" }),
  ) as LeadEntity
  expect(corrected.version).toMatchObject({ status: "converted", converted_on: "2027-04-01" })

  const reopened = change(
    corrected,
    next({ expected_revision: 3, status: "working" }),
  ) as LeadEntity
  expect(reopened.version).toMatchObject({ status: "working", converted_on: null })

  expect(
    (
      reopened.convert({
        expected_revision: 4,
        organization_id,
        person_id,
        converted_on: "2027-05-01",
      }) as LeadEntity
    ).version,
  ).toMatchObject({ expected_revision: 4, status: "converted", converted_on: "2027-05-01" })
})

test("取引開始の再送は、日を除いてリードと版と相手が同じときだけ同じとみなす", () => {
  const conversion = { id: lead.id, expected_revision: 1, organization_id, person_id }

  expect(converted().isConversionOf(conversion)).toBe(true)
  for (const other of [
    { id: crypto.randomUUID() },
    { expected_revision: 2 },
    { organization_id: null },
    { person_id: organization_id },
  ]) {
    expect(converted().isConversionOf({ ...conversion, ...other })).toBe(false)
  }
  expect(open({ organization_id, person_id }).isConversionOf(conversion)).toBe(false)
})

test("保存の再送は、引き継いだ日を除いて比べる", () => {
  const command = next({ expected_revision: 2, status: "converted", note: "Corrected" })
  const corrected = change(converted(), command) as LeadEntity

  expect(corrected.isRecordOf(command)).toBe(true)
  expect(corrected.isRecordOf(next({ expected_revision: 2, status: "converted" }))).toBe(false)
})

test("電話を断られた記録は消さず、日を前に戻さず、状態を戻しても残す", () => {
  const refused = open({ call_refusal: { on: "2027-04-01", note: null } })

  for (const call_refusal of [null, { on: "2027-03-31", note: null }]) {
    const failure = change(refused, next({ call_refusal }))
    expect(failure).toBeInstanceOf(ConflictError)
    expect(failure).toMatchObject({ code: "lead_call_refusal_removed" })
  }

  expect(
    change(refused, next({ status: "working", call_refusal: { on: "2027-04-02", note: "Again" } })),
  ).toBeInstanceOf(LeadEntity)
})

test("FAXを断られた記録も、消さず、日を前に戻さず、残した方も持つことを確かめ、持つリードを残す", () => {
  const fax_refusal = { on: "2027-04-01", note: null }
  const refused = open({ fax_refusal })

  for (const recorded of [undefined, null, { on: "2027-03-31", note: null }]) {
    expect(change(refused, next({ fax_refusal: recorded }))).toMatchObject({
      constructor: ConflictError,
      code: "lead_fax_refusal_removed",
    })
  }
  expect(change(refused, next({ fax_refusal, status: "working" }))).toBeInstanceOf(LeadEntity)
  expect(refused.isRetained).toBe(true)
  expect(refused.isRefusalKeptBy(open())).toBe(false)
  expect(refused.isRefusalKeptBy(refused)).toBe(true)
})

test("会社名の読みと届かなかった日は、会社名とアドレスが同じ版だけが引き継ぎ、null で外す", () => {
  const known = { email: "you@example.com" }
  const first = open({
    ...known,
    company_name_kana: "エグザンプルホールディングス",
    email_undeliverable_on: today,
  })
  const carried = (extra: Fields) => {
    const command = next({ ...known, ...extra })
    const changed = change(first, command)
    if (changed instanceof ConflictError) {
      return changed.code
    }
    expect(changed.isRecordOf(command)).toBe(true)
    return [changed.version.company_name_kana, changed.version.email_undeliverable_on]
  }

  expect(carried({ note: "Call back", email: "YOU@example.com" })).toEqual([
    "エグザンプルホールディングス",
    today,
  ])
  expect(carried({ company_name: "Renamed", email: "other@example.com" })).toEqual([null, null])
  expect(carried({ company_name_kana: null, email_undeliverable_on: null })).toEqual([null, null])
  expect(carried({ email_undeliverable_on: "2027-07-01" })).toBe("lead_undeliverable_in_future")
  expect(
    LeadEntity.open(
      new LeadChangeValue({ ...lead, ...known, email_undeliverable_on: "2027-07-01" }),
      today,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "lead_undeliverable_in_future" })
})

test("宣伝のメールの同意と拒否は消さず、日を前に戻さない", () => {
  const consented = open({ marketing_email: { consent: event("2027-04-01"), refusal: null } })
  const refusal = event("2027-05-01")

  for (const marketing_email of [
    null,
    { consent: null, refusal },
    { consent: event("2027-03-31"), refusal: null },
  ]) {
    expect(change(consented, next({ marketing_email }))).toMatchObject({
      code: "lead_marketing_record_removed",
    })
  }

  expect(
    change(consented, next({ marketing_email: { consent: event("2027-04-01"), refusal } })),
  ).toBeInstanceOf(LeadEntity)
  expect(
    change(open({ marketing_email: { consent: null, refusal } }), next({ marketing_email: null })),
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

test("同意を新しいメールアドレスに移さない", () => {
  const marketing_email = { consent: event("2027-04-01"), refusal: null }
  const current = open({ email: "you@example.com", marketing_email })
  expect(change(current, next({ email: "YOU@example.com", marketing_email }))).toBeInstanceOf(
    LeadEntity,
  )
  expect(change(current, next({ email: "other@example.com", marketing_email }))).toMatchObject({
    code: "lead_marketing_address_fixed",
  })
})
