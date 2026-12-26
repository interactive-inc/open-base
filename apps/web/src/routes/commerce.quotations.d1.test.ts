import { expect, test } from "vitest"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

test("見積は提示条件と参照版を固定し、提出時の差替えと失注後の提出を拒否する", async () => {
  const { subjectOf, call, grant } = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization,offering",
    [
      "opportunity:read",
      "opportunity:write",
      "opportunity:stage",
      "counterparty:write",
      "organization:read",
      "counterparty:read",
      "offering:write",
      "quotation:read",
      "quotation:write",
    ],
  )
  const party = {
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    expected_revision: 0,
    reason: "Register",
  }
  const product = {
    ...party,
    id: crypto.randomUUID(),
    type: "service",
    name: "Example service",
    code: "SVC",
  }
  const open = await registerOpportunityStage(call)
  const lost = await registerOpportunityStage(call, { outcome: "lost", probability: 0 })
  const lead = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: party.id,
    stage_id: lost.id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    expected_revision: 0,
    reason: "Register",
  }
  const path = "commerce/quotations"
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call("catalog/offerings", product)).status).toBe(200)
  expect((await call("commerce/opportunities", lead)).status).toBe(200)
  const line = {
    offering_id: product.id,
    offering_revision: 1,
    offering_name: product.name,
    quantity: 2,
    unit_minor: 100,
    discount_minor: 10,
  }
  const draft = {
    id: crypto.randomUUID(),
    name: "Offer",
    opportunity_id: lead.id,
    customer_id: party.id,
    customer_name: party.name,
    customer_revision: 1,
    lines: [line],
    total_minor: 190,
    currency: "JPY",
    terms: "One delivery",
    valid_through: "2099-01-01",
    expected_revision: 0,
    status: "draft",
    reason: "Prepare",
  }
  expect((await call(path, draft)).status).toBe(403)
  await grant("offering:read").run()
  // 失注の段階にいる商談には、見積を出せない。
  expect((await call(path, draft)).status).toBe(409)
  const qualified = { ...lead, stage_id: open.id, expected_revision: 1 }
  expect((await call("commerce/opportunities", qualified)).status).toBe(200)
  for (const [invalid, code] of [
    [{ customer_name: "Other" }, "quotation_customer_outdated"],
    [{ customer_revision: 2 }, "quotation_customer_outdated"],
    [{ lines: [{ ...line, offering_name: "Other" }] }, "quotation_offering_outdated"],
    [{ valid_through: "2000-01-01" }, "quotation_expired"],
    [{ status: "submitted" }, "invalid_quotation_transition"],
  ] as const) {
    const refused = await call(path, { ...draft, ...invalid })
    expect(refused.status).toBe(409)
    expect(await refused.text()).toContain(code)
  }
  for (const invalid of [
    { total_minor: 180 },
    { status: "approved" },
    { lines: [{ ...line, quantity: 3, unit_minor: Number.MAX_SAFE_INTEGER }] },
    { lines: [{ ...line, discount_minor: 300 }] },
  ]) {
    expect((await call(path, { ...draft, ...invalid })).status).toBe(400)
  }
  expect((await call(path, draft)).status).toBe(200)
  const submitted = { ...draft, expected_revision: 1, status: "submitted" }
  expect((await call(path, { ...submitted, terms: "Other" })).status).toBe(409)
  const key = crypto.randomUUID()
  expect((await call(path, submitted, key)).status).toBe(200)
  const { id, expected_revision: _revision, reason: _reason, status: _status, ...terms } = submitted
  const response: { data: { approval_payload: { quotation_terms: string } }[] } = await (
    await call(path + "?id=" + draft.id)
  ).json()
  const payload = response.data[0]!.approval_payload
  expect(payload).toMatchObject({ quotation_id: id, quotation_revision: 2 })
  expect(JSON.parse(payload.quotation_terms)).toEqual(terms)

  expect(
    (await call("catalog/offerings", { ...product, name: "Revised", expected_revision: 1 })).status,
  ).toBe(200)
  expect((await call(path, submitted, key)).status).toBe(200)
  expect((await call(path, { ...submitted, reason: "Other" }, key)).status).toBe(409)
  expect((await call(path, { ...draft, expected_revision: 2 })).status).toBe(409)
  const revised = {
    ...draft,
    expected_revision: 2,
    lines: [{ ...line, offering_name: "Revised", offering_revision: 2 }],
  }
  expect((await call(path, revised)).status).toBe(200)
  expect(
    (
      await call("commerce/opportunities", {
        ...qualified,
        expected_revision: 2,
        stage_id: lost.id,
        loss_reason: "Budget",
      })
    ).status,
  ).toBe(200)
  expect((await call(path, { ...revised, status: "submitted", expected_revision: 3 })).status).toBe(
    409,
  )
  expect((await call(path, { ...revised, status: "withdrawn", expected_revision: 3 })).status).toBe(
    200,
  )
  expect((await call(path, { ...revised, expected_revision: 4 })).status).toBe(409)
  expect(await (await call(path + "?id=" + draft.id + "&history=true")).json()).toMatchObject({
    data: [
      { status: "withdrawn" },
      { status: "draft" },
      { status: "submitted", lines: [line] },
      { status: "draft" },
    ],
  })
  // 商談で絞ると、その商談の見積だけを返す。
  expect(await (await call(path + "?opportunity_id=" + lead.id)).json()).toMatchObject({
    data: [{ id: draft.id, revision: 4 }],
  })
  expect(await (await call(path + "?opportunity_id=" + crypto.randomUUID())).json()).toEqual({
    data: [],
    next_offset: null,
  })
  expect((await call(path + "?opportunity_id=other")).status).toBe(400)
})

/**
 * 取引先、商談、価格表、標準価格と価格表の料金があるプランを持つ商品を一つずつ登録し、その価格表の単価から値引きした
 * 見積の下書きを返す。
 */
async function prepareOffer() {
  const features = "opportunity,quotation,counterparty,organization,offering,person"
  const api = await employedApiFixture("/", features, [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
    "counterparty:read",
    "counterparty:write",
    "organization:read",
    "offering:read",
    "offering:write",
    "quotation:read",
    "quotation:write",
    "person:write",
  ])
  const answer = async (path: string, body: unknown, enabled?: string) => {
    const response = await api.call(path, body, undefined, enabled)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  const party = await api.subjectOf({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Buyer",
    status: "active",
  })
  const priceList = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Wholesale",
    status: "active",
  }
  const period = { currency: "JPY", starts_on: "2020-01-01", ends_on: null }
  const plan = {
    id: crypto.randomUUID(),
    name: "Standard",
    prices: [
      { ...period, amount_minor: 120 },
      { ...period, amount_minor: 100, price_list_id: priceList.id },
    ],
  }
  const product = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example service",
    code: "SVC",
    type: "service",
    status: "active",
    plans: [plan],
  }
  const deal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example",
    customer_id: party.id,
    stage_id: (await registerOpportunityStage(api.call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
  }
  for (const [path, body] of [
    ["external/counterparties", party],
    ["catalog/price-lists", priceList],
    ["catalog/offerings", product],
    ["commerce/opportunities", deal],
  ] as const) {
    expect(await answer(path, body), path).toMatchObject({ status: 200, revision: 1 })
  }
  const line = {
    offering_id: product.id,
    offering_revision: 1,
    offering_name: product.name,
    plan_id: plan.id,
    quantity: 2,
    list_unit_minor: 100,
    unit_minor: 90,
    discount_minor: 0,
  }
  const draft = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Offer",
    opportunity_id: deal.id,
    customer_id: party.id,
    customer_revision: 1,
    customer_name: party.name,
    currency: "JPY",
    price_list_id: priceList.id,
    valid_through: "2099-01-01",
    lines: [line],
    total_minor: 180,
    discount_reason: "Annual contract",
    terms: "One delivery",
    status: "draft",
    reason: "Prepare",
  }
  const quote = (body: unknown, enabled?: string) => answer("commerce/quotations", body, enabled)

  return { ...api, features, answer, quote, priceList, line, draft }
}

test("価格表、プラン、価格表の単価、値引きの理由、見積日、契約の期間は承認に回す条件に入り、提出では変えられない", async () => {
  const { call, answer, quote, priceList, draft: offer } = await prepareOffer()
  const refused = (error: string) => ({ status: 409, error })
  // 見積日は、有効期限までなら先の日でもよい。
  const draft = { ...offer, issued_on: offer.valid_through, term_months: 12 }
  for (const change of [{ issued_on: "2099-01-02" }, { term_months: 0 }, { term_months: 1.5 }]) {
    expect(await quote({ ...draft, ...change })).toMatchObject({ status: 400 })
  }
  expect(await quote(draft)).toMatchObject({ status: 200, revision: 1 })
  const submitted = { ...draft, expected_revision: 1, status: "submitted" }
  for (const change of [
    { discount_reason: "Other" },
    { discount_reason: undefined },
    { issued_on: "2098-12-01" },
    { term_months: undefined },
  ]) {
    expect(await quote({ ...submitted, ...change })).toMatchObject(
      refused("invalid_quotation_transition"),
    )
  }
  expect(await quote(submitted)).toMatchObject({ status: 200, revision: 2 })
  const { id, expected_revision: _revision, status: _status, reason: _reason, ...terms } = submitted
  const listed: { data: { approval_payload: { quotation_terms: string } }[] } = await (
    await call(`commerce/quotations?id=${id}`)
  ).json()
  expect(listed.data).toMatchObject([terms])
  expect(JSON.parse(listed.data[0]!.approval_payload.quotation_terms)).toEqual(terms)

  // 使わなくなった価格表では新しく見積もれない。出した見積は取り下げられる。
  expect(
    await answer("catalog/price-lists", { ...priceList, expected_revision: 1, status: "inactive" }),
  ).toMatchObject({ status: 200 })
  expect(await quote({ ...draft, id: crypto.randomUUID() })).toMatchObject(
    refused("quotation_price_list_unavailable"),
  )
  expect(await quote({ ...submitted, expected_revision: 2, status: "withdrawn" })).toMatchObject({
    status: 200,
  })
})

test("番号は後の版でも付けられて変えられず、取り下げた見積の番号もほかの見積に使えない", async () => {
  const { call, quote, draft } = await prepareOffer()
  const listed = async (query: string) => await (await call(`commerce/quotations?${query}`)).json()
  expect(await quote(draft)).toMatchObject({ status: 200, revision: 1 })
  const numbered = { ...draft, expected_revision: 1, number: "Q-001" }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    const response = await call("commerce/quotations", numbered, key)
    expect(await response.json()).toMatchObject({ id: draft.id, revision: 2 })
  }
  for (const number of ["Q-002", undefined]) {
    expect(await quote({ ...numbered, expected_revision: 2, number })).toMatchObject({
      status: 409,
      error: "invalid_quotation_transition",
    })
  }
  expect(await quote({ ...numbered, number: " " })).toMatchObject({ status: 400 })
  const taken = { status: 409, error: "quotation_number_taken" }
  const other = { ...draft, id: crypto.randomUUID() }
  expect(await quote({ ...other, number: "Q-001" })).toMatchObject(taken)
  expect(await quote({ ...numbered, expected_revision: 2, status: "withdrawn" })).toMatchObject({
    status: 200,
  })
  expect(await quote({ ...other, number: "Q-001" })).toMatchObject(taken)

  const answers = await Promise.all(
    [other, { ...draft, id: crypto.randomUUID() }].map((quotation) =>
      quote({ ...quotation, number: "Q-002" }),
    ),
  )
  expect(answers.filter((answer) => answer.status === 200)).toHaveLength(1)
  expect(answers.find((answer) => answer.status !== 200)).toMatchObject(taken)

  // 番号は、途中までや別の書き方では当たらない。
  expect(await listed("number=Q-001")).toMatchObject({
    data: [{ id: draft.id, revision: 3, number: "Q-001" }],
    next_offset: null,
  })
  for (const number of ["Q-00", "q-001"]) {
    expect(await listed(`number=${number}`)).toEqual({ data: [], next_offset: null })
  }
  expect(await listed(`number=Q-001&opportunity_id=${crypto.randomUUID()}`)).toMatchObject({
    data: [],
  })
})

test("価格表の単価は、指した商品の版の、その価格表と通貨の今日の料金と同じでなければ断る", async () => {
  const { quote, line, draft } = await prepareOffer()
  const standard = { price_list_id: undefined, lines: [{ ...line, list_unit_minor: 120 }] }
  for (const [change, error] of [
    [{ lines: [{ ...line, list_unit_minor: 120 }] }, "quotation_list_price_mismatch"],
    [{ lines: [{ ...line, plan_id: crypto.randomUUID() }] }, "quotation_list_price_mismatch"],
    [{ price_list_id: undefined }, "quotation_list_price_mismatch"],
    [{ ...standard, currency: "USD" }, "quotation_list_price_mismatch"],
    [{ price_list_id: crypto.randomUUID() }, "quotation_price_list_unavailable"],
  ] as const) {
    expect(await quote({ ...draft, ...change })).toMatchObject({ status: 409, error })
  }
  expect(await quote({ ...draft, lines: [{ ...line, plan_id: undefined }] })).toMatchObject({
    status: 400,
  })
  for (const change of [standard, { lines: [{ ...line, list_unit_minor: undefined }] }]) {
    expect(await quote({ ...draft, ...change, id: crypto.randomUUID() })).toMatchObject({
      status: 200,
    })
  }
})

test("料金の切り替えと見積の期限は、会社の時間帯の日付で決まる", async () => {
  const { call, answer, line, draft } = await prepareOffer()
  const price = { currency: "JPY", starts_on: "2020-01-01", ends_on: null }
  const plan = {
    id: crypto.randomUUID(),
    name: "Standard",
    prices: [
      { ...price, amount_minor: 120, ends_on: "2099-03-31" },
      { ...price, amount_minor: 130, starts_on: "2099-04-01" },
    ],
  }
  const product = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Repriced service",
    code: "NEW",
    type: "service",
    status: "active",
    plans: [plan],
  }
  expect(await answer("catalog/offerings", product)).toMatchObject({ status: 200 })
  const item = { ...line, offering_id: product.id, offering_name: product.name, plan_id: plan.id }
  const offer = { ...draft, price_list_id: undefined, valid_through: "2099-04-30" }
  const quoteAt = async (now: string, list_unit_minor: number, change: object = {}) => {
    const lines = [{ ...item, list_unit_minor }]
    const response = await call(
      "commerce/quotations",
      { ...offer, id: crypto.randomUUID(), lines, ...change },
      undefined,
      undefined,
      undefined,
      undefined,
      now,
    )
    return response.status === 200 ? "saved" : response.text()
  }
  // 会社の時間帯で3月31日の終わりと、4月1日の始まり。
  const [before, after] = ["2099-03-31T14:59:59.999Z", "2099-03-31T15:00:00.000Z"]
  expect(await quoteAt(before, 120, { valid_through: "2099-03-31" })).toBe("saved")
  expect(await quoteAt(before, 130)).toContain("quotation_list_price_mismatch")
  expect(await quoteAt(after, 130)).toBe("saved")
  expect(await quoteAt(after, 120)).toContain("quotation_list_price_mismatch")
  expect(await quoteAt(after, 130, { valid_through: "2099-03-31" })).toContain("quotation_expired")
})

test("見積で使った価格表は、商品がどれも指していなくても消せない", async () => {
  const { call, answer, quote, priceList, line, draft } = await prepareOffer()
  const unused = { ...priceList, id: crypto.randomUUID(), name: "Retail" }
  expect(await answer("catalog/price-lists", unused)).toMatchObject({ status: 200 })
  const individual = { ...line, plan_id: undefined, list_unit_minor: undefined }
  const quotation = { ...draft, price_list_id: unused.id, lines: [individual] }
  expect(await quote(quotation)).toMatchObject({ status: 200 })
  const remove = () => deleteRecord(call, `catalog/price-lists/${unused.id}`, 1)
  expect(await remove()).toMatchObject({ status: 409, error: "price_list_referenced" })
  // 使う価格表を替えても、前の版が指している。
  expect(
    await quote({ ...quotation, expected_revision: 1, price_list_id: undefined }),
  ).toMatchObject({ status: 200 })
  expect(await remove()).toMatchObject({ status: 409, error: "price_list_referenced" })
})

test("宛先は人物の台帳を読める人だけが入れ、宛先になった人物は、外した後も消せない", async () => {
  const { call, grant, features, answer, quote, draft } = await prepareOffer()
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
  }
  const addressed = { ...draft, recipient_person_id: person.id }
  const forbidden = { status: 403, error: "person_reference_forbidden" }
  expect(await quote(addressed)).toMatchObject(forbidden)
  await grant("person:read").run()
  expect(await quote(addressed, features.replace(",person", ""))).toMatchObject(forbidden)
  expect(await quote(addressed)).toMatchObject({
    status: 409,
    error: "quotation_recipient_unavailable",
  })
  expect(await answer("external/people", person)).toMatchObject({ status: 200 })
  expect(await quote(addressed)).toMatchObject({ status: 200, revision: 1 })
  expect(await (await call(`commerce/quotations?id=${draft.id}`)).json()).toMatchObject({
    data: [{ recipient_person_id: person.id }],
  })
  const remove = () => deleteRecord(call, `external/people/${person.id}`, 1)
  expect(await remove()).toMatchObject({ status: 409, error: "person_referenced" })
  expect(await quote({ ...draft, expected_revision: 1 })).toMatchObject({ status: 200 })
  expect(await remove()).toMatchObject({ status: 409, error: "person_referenced" })
})
