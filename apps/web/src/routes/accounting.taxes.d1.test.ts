import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

const setup = (
  permissions = ["counterparty:write", "organization:read", "tax:read", "tax:write"],
) => employedApiFixture("/", "counterparty,organization,tax", permissions)

const party = {
  id: crypto.randomUUID(),
  name: "Example Supplier",
  status: "active",
  relationships: [{ role: "supplier", starts_on: null, ends_on: null }],
  expected_revision: 0,
  reason: "Register",
}
const self = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Company",
  subject: { type: "self" },
  taxable: "taxable",
  registrations: [{ number: "T1234567890123", effective_on: "2023-10-01", expires_on: null }],
  confirmation: null,
  invoice_rounding: "floor",
  status: "active",
  change: { type: "registered" } as Record<string, string>,
  reason: "Register",
}
const supplier = {
  ...self,
  id: crypto.randomUUID(),
  name: "Example Supplier",
  subject: {
    type: "counterparty",
    counterparty_id: party.id,
    counterparty_revision: 1,
    counterparty_name: party.name,
  },
  registrations: [
    { number: "T9876543210987", effective_on: "2023-10-01", expires_on: "2027-04-01" },
  ],
  taxable: "exempt",
  confirmation: { checked_on: "2026-12-01", source: "public_registry", note: null },
  invoice_rounding: null,
}
const profiles = "accounting/taxes/profiles"
const invoice = {
  currency: "JPY",
  price_basis: "exclusive",
  lines: [
    { category: "reduced_food", amount_minor: 1050, taxed_on: "2027-03-31" },
    { category: "reduced_food", amount_minor: 1050, taxed_on: "2027-04-01" },
    { category: "standard", amount_minor: 1050, taxed_on: "2027-04-01" },
  ].map((line) => ({ ...line, date_basis: "delivery", transitional: null })),
}

test("登録情報は機能と権限を確かめ、自社は一つだけ登録し、再送は同じ版を返す", async () => {
  const { call } = await setup()
  expect((await call(profiles, undefined, undefined, "counterparty")).status).toBe(404)
  expect((await call("accounting/taxes/rules", undefined, undefined, "counterparty")).status).toBe(
    404,
  )
  for (const invalid of [
    { registrations: [{ number: "T123", effective_on: "2023-10-01", expires_on: null }] },
    { taxable: "exempt" },
    { status: "voided" },
  ]) {
    expect((await call(profiles, { ...self, ...invalid })).status).toBe(400)
  }
  expect((await call(profiles, { ...self, change: { type: "updated" } })).status).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(profiles, self, key)).json()).toEqual({ id: self.id, revision: 1 })
  }
  expect((await call(profiles, { ...self, name: "Other" }, key)).status).toBe(409)
  expect((await call(profiles, self)).status).toBe(409)
  const second = { ...self, id: crypto.randomUUID() }
  expect(await (await call(profiles, second)).json()).toEqual({
    error: "catalog_write_conflict",
    code: "catalog_write_conflict",
  })
})

test("読む権限だけでは登録情報を変えられず、参照の権限が無ければ読めない", async () => {
  const reader = await setup(["tax:read"])
  expect((await reader.call(profiles, self)).status).toBe(403)
  expect((await reader.call(profiles)).status).toBe(200)
  const writer = await setup(["tax:write"])
  expect((await writer.call(profiles, self)).status).toBe(403)
  expect((await writer.call(profiles)).status).toBe(403)
  expect((await writer.call("accounting/taxes/calculations", invoice)).status).toBe(403)
})

test("取引先の登録情報は取引先の機能と権限、版と名称を確かめる", async () => {
  const { subjectOf, call, grant, db } = await setup()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call(profiles, supplier)).status).toBe(403)
  await grant("counterparty:read").run()
  expect((await call(profiles, supplier, undefined, "tax")).status).toBe(403)
  for (const invalid of [
    { counterparty_revision: 2 },
    { counterparty_name: "Other" },
    { counterparty_id: crypto.randomUUID() },
  ]) {
    const outdated = await call(profiles, {
      ...supplier,
      subject: { ...supplier.subject, ...invalid },
    })
    expect(outdated.status).toBe(409)
    expect(await outdated.text()).toContain("tax_profile_counterparty_outdated")
  }
  expect((await call(profiles, { ...supplier, invoice_rounding: "floor" })).status).toBe(400)
  expect((await call(profiles, { ...supplier, confirmation: null })).status).toBe(400)
  const uppercase = { ...supplier.subject, counterparty_id: party.id.toUpperCase() }
  expect((await call(profiles, { ...supplier, subject: uppercase })).status).toBe(400)
  expect((await call(profiles, supplier)).status).toBe(200)
  const found: { data: unknown[] } = await (await call(profiles + "?search=T9876543210987")).json()
  expect(found.data).toMatchObject([{ id: supplier.id, subject_key: `counterparty:${party.id}` }])
  const audited = await db
    .prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action IN ('tax_profile.record.saved','tax_profile.records.read') AND (target_id=? OR target_id IS NULL)",
    )
    .bind(supplier.id)
    .first<number>("n")
  expect(audited).toBe(2)
})

test("変更、訂正、取消を版として足し、取り消した取引先は登録をやり直せる", async () => {
  const { subjectOf, call, grant, db } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call(profiles, supplier)).status).toBe(200)
  const renewed = {
    ...supplier,
    expected_revision: 1,
    taxable: "taxable",
    registrations: [
      ...supplier.registrations,
      { number: "T9876543210987", effective_on: "2027-10-01", expires_on: null },
    ],
    confirmation: { checked_on: "2027-10-02", source: "public_registry", note: null },
    change: { type: "updated" },
    reason: "Registered again",
  }
  const rewritten = {
    ...renewed,
    registrations: [{ ...supplier.registrations[0], effective_on: "2024-01-01" }],
    taxable: "exempt",
  }
  expect((await call(profiles, rewritten)).status).toBe(409)
  expect((await call(profiles, { ...rewritten, change: { type: "corrected" } })).status).toBe(200)
  expect((await call(profiles, { ...renewed, expected_revision: 2 })).status).toBe(409)
  const corrected = { ...renewed, expected_revision: 2, change: { type: "corrected" } }
  expect((await call(profiles, corrected)).status).toBe(200)
  const voided = {
    ...corrected,
    expected_revision: 3,
    status: "voided",
    change: { type: "voided" },
    reason: "Duplicate",
  }
  expect(
    (
      await call(
        "external/counterparties",
        await subjectOf({
          ...party,
          status: "inactive",
          expected_revision: 1,
          reason: "Closed",
        }),
      )
    ).status,
  ).toBe(200)
  expect((await call(profiles, voided)).status).toBe(200)
  expect(await (await call(profiles, { ...voided, expected_revision: 4 })).json()).toEqual({
    error: "tax_profile_voided",
    code: "tax_profile_voided",
  })
  expect(
    (await call(profiles, { ...corrected, expected_revision: 4, reason: "Again" })).status,
  ).toBe(409)
  const history: { data: { revision: number; change: { type: string } }[] } = await (
    await call(profiles + "?id=" + supplier.id + "&history=true")
  ).json()
  expect(
    history.data.map((row: { revision: number; change: { type: string } }) => [
      row.revision,
      row.change.type,
    ]),
  ).toEqual([
    [4, "voided"],
    [3, "corrected"],
    [2, "corrected"],
    [1, "registered"],
  ])
  const again = {
    ...supplier,
    id: crypto.randomUUID(),
    subject: { ...supplier.subject, counterparty_revision: 2 },
  }
  expect((await call(profiles, again)).status).toBe(200)
  for (const sql of [
    "UPDATE tax_profile_revisions SET recorded_at='x' WHERE record_id=?",
    "DELETE FROM tax_profile_revisions WHERE record_id=?",
  ]) {
    await expect(db.prepare(sql).bind(supplier.id).run()).rejects.toThrow()
  }
})

test("通信販売の経過措置は準備完了と実際の提示の根拠を別に返す", async () => {
  const { call } = await setup()
  const claim = {
    type: "mail_order",
    prepared_on: "2026-12-25",
    preparation_evidence: "print-v1",
    presented_on: "2027-01-05",
    presentation_evidence: "catalog-v3",
    applied_on: "2027-03-01",
  }
  const sale = { ...invoice.lines[1], amount_minor: 10000, transitional: claim }
  const response = await call("accounting/taxes/calculations", {
    ...invoice,
    rounding: "floor",
    lines: [sale],
  })
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({
    tax_minor: 800,
    lines: [{ rule_version: "2027-04-01", transitional: claim }],
  })
})

test("税額は自社の端数処理を使い、端数処理が無ければ計算せず、規則の無い日付は断る", async () => {
  const { call } = await setup()
  const path = "accounting/taxes/calculations"
  expect((await call(path, invoice)).status).toBe(409)
  expect((await call(profiles, { ...self, invoice_rounding: null })).status).toBe(200)
  expect(await (await call(path, invoice)).json()).toEqual({ error: "tax_rounding_unset" })
  const explicit = await (await call(path, { ...invoice, rounding: "half_up" })).json()
  expect(explicit).toMatchObject({
    rounding: "half_up",
    rounding_source: "request",
    profile: null,
    groups: [
      { rate_percent: 10, tax_minor: 105 },
      { rate_percent: 8, tax_minor: 84 },
      { rate_percent: 1, tax_minor: 11 },
    ],
    tax_minor: 200,
  })
  expect(
    (
      await call(profiles, {
        ...self,
        expected_revision: 1,
        invoice_rounding: "floor",
        change: { type: "updated" },
        reason: "Choose rounding",
      })
    ).status,
  ).toBe(200)
  expect(await (await call(path, invoice)).json()).toMatchObject({
    rounding: "floor",
    rounding_source: "profile",
    profile: { id: self.id, revision: 2 },
    groups: [{ tax_minor: 105 }, { tax_minor: 84 }, { tax_minor: 10 }],
  })
  const early = { ...invoice, lines: [{ ...invoice.lines[0], taxed_on: "2019-09-30" }] }
  expect(await (await call(path, early)).json()).toEqual({
    error: "tax_rule_unavailable",
    code: "tax_rule_unavailable",
  })
  expect((await call(path, { ...invoice, currency: "USD" })).status).toBe(400)
})

test("仕入の控除の割合は、取引先の登録の期間で取引の日付ごとに判定する", async () => {
  const { subjectOf, call, grant } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call(profiles, supplier)).status).toBe(200)
  const path = "accounting/taxes/deductions"
  const purchase = {
    category: "standard",
    taxed_on: "2027-03-31",
    inclusive_minor: 11000,
    supplier: { counterparty_id: party.id },
    records_kept: true,
    period: { starts_on: "2026-10-01", prior_inclusive_minor: 0 },
  }
  expect(await (await call(path, purchase)).json()).toMatchObject({
    supplier: "registered",
    reason: "registered",
    portions: [{ inclusive_minor: 11000, ratio: { numerator: 1, denominator: 1 } }],
    registration: {
      registration: { number: "T9876543210987" },
      profile: { id: supplier.id, revision: 1 },
    },
  })
  expect(await (await call(path, { ...purchase, taxed_on: "2027-04-01" })).json()).toMatchObject({
    supplier: "unregistered",
    rule_version: "2026-10-01",
    cap_version: "2026-10-01",
    portions: [{ ratio: { numerator: 70, denominator: 100 } }],
    registration: { registration: null, profile: { id: supplier.id } },
  })
  // 大文字の識別子は登録情報と一致しない。未登録とみなして控除を減らさず、断る。
  const uppercase = { ...purchase, supplier: { counterparty_id: party.id.toUpperCase() } }
  expect((await call(path, uppercase)).status).toBe(400)
  const unknown = { ...purchase, supplier: { counterparty_id: crypto.randomUUID() } }
  expect(await (await call(path, unknown)).json()).toMatchObject({
    supplier: "unregistered",
    registration: { profile: null },
  })
  expect(
    await (await call(path, { ...purchase, taxed_on: "2027-04-01", period: null })).json(),
  ).toEqual({ error: "tax_period_required" })
  expect(
    await (await call(path, { ...purchase, supplier: "registered", period: null })).json(),
  ).toMatchObject({ supplier: "registered", registration: null })
  const early = { ...purchase, supplier: "registered", taxed_on: "2019-09-30", period: null }
  expect(await (await call(path, early)).json()).toEqual({
    error: "tax_rule_unavailable",
    code: "tax_rule_unavailable",
  })
})

test("規則の版を、全ての版と取引の日付で選んだ版で返す", async () => {
  const { call } = await setup(["tax:read"])
  const all: { rates: { id: string }[] } = await (await call("accounting/taxes/rules")).json()
  expect(all.rates.map((version: { id: string }) => version.id)).toEqual([
    "2019-10-01",
    "2027-04-01",
    "2029-04-01",
  ])
  expect(
    await (await call("accounting/taxes/rules?on=2029-03-31&period_starts_on=2028-04-01")).json(),
  ).toMatchObject({
    on: "2029-03-31",
    rate: { id: "2027-04-01" },
    deduction: { id: "2028-10-01" },
    cap: { id: "2026-10-01" },
  })
  expect((await call("accounting/taxes/rules?on=2029-13-01")).status).toBe(400)
})
