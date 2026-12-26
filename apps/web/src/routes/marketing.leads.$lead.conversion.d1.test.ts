import { afterEach, expect, test, vi } from "vitest"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"
import { localStatementSql } from "@tests/system/local-d1-fetch-client.test-support"

const kinds = ["organization", "person", "affiliation", "contact", "counterparty", "opportunity"]
const features = [...kinds, "lead", "campaign"]
const permissions = [
  ...features.flatMap((feature) => [`${feature}:read`, `${feature}:write`]),
  "opportunity:stage",
]

/** 作る記録の版の表。 */
const tables = {
  organization: "organization_revisions",
  person: "person_revisions",
  affiliation: "affiliation_revisions",
  contact: "contact_revisions",
  counterparty: "counterparty_catalog_revisions",
  opportunity: "opportunity_catalog_revisions",
  lead: "lead_revisions",
}

type Json = Record<string, unknown>
type Kind = keyof typeof tables

const refusal = {
  on: "2027-03-01",
  evidence: { kind: "email" as const, reference: "Unsubscribe link" },
}
const consent = { on: "2027-02-01", evidence: { kind: "form" as const, reference: null } }

/** 会社と氏名と全ての連絡の手段が分かり、電話もFAXもメールも断られているリード。 */
const fullLead = (extra: Json = {}) => ({
  ...leadOf({
    company_name: "Example Trading",
    company_name_kana: "エグザンプルトレーディング",
    person_name: "Alex Example",
    department: "Sales Division 1",
    title: "Manager",
    phone: "03-0000-0000",
    mobile_phone: "090-0000-0000",
    fax: "03-0000-0001",
    email: "alex@example.com",
    email_undeliverable_on: "2026-04-01",
    address: { postal_code: "000-0000", region: "Tokyo", city: "Chiyoda", lines: ["1-1 Example"] },
    website: "https://example.com/",
    industry: "Wholesale",
    employee_count: 120,
    call_refusal: { on: "2027-03-02", note: "No sales calls" },
    fax_refusal: { on: "2027-03-03", note: "Stop sending" },
    marketing_email: { consent, refusal },
  }),
  ...extra,
})

/** 今ある相手を選ばず、商談も作らない取引開始。 */
const alone = { expected_revision: 1, organization_id: null, person_id: null, opportunity: null }

type Options = Readonly<{ key?: string; now?: string; enabled?: string[] }>

async function setup() {
  const api = await employedApiFixture("/", features.join(","), permissions)

  const send = async (path: string, body?: unknown, options: Options = {}) => {
    const response = await api.call(
      path,
      body,
      options.key,
      options.enabled?.join(","),
      undefined,
      undefined,
      options.now,
    )
    return { status: response.status, body: (await response.json()) as Json }
  }

  const convert = (id: string, conversion: Json, options?: Options) =>
    send(`marketing/leads/${id}/conversion`, conversion, options)

  /** リードを作り、その識別子を返す。 */
  const open = async (lead: Json) => {
    expect(await send("marketing/leads", lead)).toMatchObject({ status: 200 })
    return lead.id as string
  }

  /** 種類ごとの、保存した全ての版。 */
  const versions = async (kind: Kind) =>
    (
      await api.db
        .prepare(`SELECT snapshot_json FROM ${tables[kind]} ORDER BY rowid`)
        .all<{ snapshot_json: string }>()
    ).results.map((row) => JSON.parse(row.snapshot_json) as Json)

  const counts = async () =>
    Object.fromEntries(
      await Promise.all(
        (Object.keys(tables) as Kind[]).map(
          async (kind) => [kind, (await versions(kind)).length] as const,
        ),
      ),
    )

  const opportunityOf = (stage: { id: string }, extra: Json = {}) => ({
    name: "First order",
    stage_id: stage.id,
    close_on: null,
    amount_yen: 300_000,
    owner_employee_id: null,
    organization_unit_id: null,
    campaign_id: null,
    ...extra,
  })

  return { ...api, send, convert, open, versions, counts, opportunityOf }
}

/** 台帳への `position` 番目からの保存の直前に、毎回割り込む。`pattern` を渡すと、保存の代わりにその文を待つ。 */
function interruptWritesFrom(
  db: D1Database,
  position: number,
  interrupt: () => void | Promise<void>,
  pattern = /^\s*INSERT INTO "?\w+_revisions/i,
) {
  const batch = db.batch.bind(db)
  let matched = 0
  return vi.spyOn(db, "batch").mockImplementation(async (statements) => {
    const isMatched = statements.some((statement) => pattern.test(localStatementSql(statement)))
    if (isMatched && matched++ >= position) {
      await interrupt()
    }
    return batch(statements)
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

test("リードの言葉を落とさずに全ての記録へ写し、最後にリードを取引開始にする", async () => {
  const { send, convert, open, versions, counts, opportunityOf, call, person, db } = await setup()
  const stage = await registerOpportunityStage(call)
  const campaign = campaignOf()
  expect(await send("marketing/campaigns", campaign)).toMatchObject({ status: 200 })
  const lead = fullLead({ owner_employee_id: person.employeeId })
  const id = await open(lead)
  const key = crypto.randomUUID()
  const conversion = {
    ...alone,
    corporate_number: "9999999999990",
    opportunity: opportunityOf(stage, { campaign_id: campaign.id }),
  }

  const started = await convert(id, conversion, { key })
  expect(started).toEqual({
    status: 200,
    body: {
      id,
      revision: 2,
      organization_id: expect.any(String),
      person_id: expect.any(String),
      counterparty_id: expect.any(String),
      opportunity_id: expect.any(String),
    },
  })
  const { organization_id, person_id, counterparty_id, opportunity_id } = started.body

  expect(await versions("organization")).toMatchObject([
    {
      id: organization_id,
      name: "Example Trading",
      name_kana: "エグザンプルトレーディング",
      corporate_number: "9999999999990",
      status: "active",
      website: "https://example.com/",
      region: "Tokyo",
      industry: "Wholesale",
      employee_count: 120,
    },
  ])
  expect(await versions("person")).toMatchObject([{ id: person_id, name: "Alex Example" }])
  expect(await versions("affiliation")).toMatchObject([
    {
      person_id,
      organization_id,
      department_id: null,
      department_name: "Sales Division 1",
      title: "Manager",
      starts_on: null,
      status: "active",
    },
  ])

  const owner = { type: "person", person_id }
  const contact = {
    owner,
    purpose: "work",
    marketing_email: null,
    call_refusal: null,
    fax_refusal: null,
    undeliverable_on: null,
  }
  expect(await versions("contact")).toMatchObject([
    {
      ...contact,
      channel: { type: "phone", number: "03-0000-0000" },
      call_refusal: lead.call_refusal,
    },
    {
      ...contact,
      channel: { type: "phone", number: "090-0000-0000" },
      call_refusal: lead.call_refusal,
    },
    {
      ...contact,
      channel: { type: "fax", number: "03-0000-0001" },
      fax_refusal: lead.fax_refusal,
    },
    {
      ...contact,
      channel: { type: "email", address: "alex@example.com" },
      marketing_email: lead.marketing_email,
      undeliverable_on: "2026-04-01",
    },
    { ...contact, channel: { type: "address", country: null, ...lead.address } },
  ])
  expect(await versions("counterparty")).toMatchObject([
    {
      id: counterparty_id,
      name: "Example Trading",
      subject: { type: "organization", id: organization_id },
      owner_employee_id: person.employeeId,
      status: "active",
    },
  ])
  expect(await versions("opportunity")).toMatchObject([
    {
      id: opportunity_id,
      name: "First order",
      customer_id: counterparty_id,
      stage_id: stage.id,
      amount_yen: 300_000,
      stakeholders: [{ person_id, role: null }],
      lead_id: id,
      campaign_id: campaign.id,
    },
  ])

  // リードは、相手と状態と日のほかを変えずに残る。
  const { id: _id, expected_revision: _expected, ...facts } = lead
  expect((await versions("lead"))[1]).toEqual({
    ...facts,
    id,
    expected_revision: 1,
    organization_id,
    person_id,
    status: "converted",
    converted_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  })
  const people = `person_id=${person_id as string}`
  expect((await send(`marketing/leads?status=converted&${people}`)).body).toMatchObject({
    data: [{ id }],
  })

  // 監査を残す台帳では、記録ごとに自分の変更権限が残る。
  const audits = await db
    .prepare(
      "SELECT DISTINCT action, json_extract(authorization_json, '$.permission') AS permission FROM system_audit_events WHERE json_extract(metadata_json, '$.request_id') = (SELECT request_id FROM lead_revisions WHERE revision = 2) ORDER BY action",
    )
    .all<{ action: string; permission: string }>()
  expect(audits.results.map((row) => [row.action, row.permission])).toEqual([
    ["affiliation.record.saved", "affiliation:write"],
    ["contact.record.saved", "contact:write"],
    ["customer.record.saved", "counterparty:write"],
    ["lead.record.saved", "lead:write"],
    ["person.record.saved", "person:write"],
  ])

  // 終わった後の再送は同じ答えを返し、何も足さない。
  const made = await counts()
  expect(made).toMatchObject({ contact: 5, opportunity: 1, lead: 2 })
  expect(await convert(id, conversion, { key })).toEqual(started)
  expect(await counts()).toEqual(made)
})

test("会社だけのリードは組織を、人だけのリードは人物を取引先の主体にする", async () => {
  const { convert, open, versions, counts } = await setup()
  const company = await open(fullLead({ person_name: null }))
  const started = await convert(company, alone)
  expect(started).toMatchObject({ status: 200, body: { person_id: null, opportunity_id: null } })
  const { organization_id } = started.body
  expect(await versions("counterparty")).toMatchObject([
    { name: "Example Trading", subject: { type: "organization", id: organization_id } },
  ])
  for (const contact of await versions("contact")) {
    expect(contact).toMatchObject({
      owner: { type: "organization", organization_id },
      purpose: "general",
    })
  }
  expect(await counts()).toEqual({
    organization: 1,
    person: 0,
    affiliation: 0,
    contact: 5,
    counterparty: 1,
    opportunity: 0,
    lead: 2,
  })

  const individual = await open(leadOf({ company_name: null, person_name: "Alex Example" }))
  const other = await convert(individual, alone)
  expect(other).toMatchObject({ status: 200, body: { organization_id: null } })
  expect((await versions("counterparty")).at(-1)).toMatchObject({
    name: "Alex Example",
    subject: { type: "person", id: other.body.person_id },
  })
  expect(await counts()).toMatchObject({
    organization: 1,
    person: 1,
    affiliation: 0,
    contact: 5,
    counterparty: 2,
  })
})

test("作る記録のどれかの権限か機能が欠ければ、何も作る前に断る", async () => {
  const { send, convert, open, counts, opportunityOf, call, db, grant } = await setup()
  const campaign = campaignOf()
  expect(await send("marketing/campaigns", campaign)).toMatchObject({ status: 200 })
  const conversion = {
    ...alone,
    opportunity: opportunityOf(await registerOpportunityStage(call), { campaign_id: campaign.id }),
  }
  const id = await open(fullLead())
  const untouched = await counts()
  const refused = async (options?: Options) => {
    const answer = await convert(id, conversion, options)
    expect(await counts()).toEqual(untouched)
    return [answer.status, answer.body.error]
  }

  for (const kind of [...kinds, "campaign"]) {
    expect(await refused({ enabled: features.filter((feature) => feature !== kind) })).toEqual([
      403,
      `${kind}_reference_forbidden`,
    ])
  }
  for (const permission of [
    ...kinds.flatMap((kind) => [`${kind}:read`, `${kind}:write`]),
    "campaign:read",
    "lead:write",
  ]) {
    await db
      .prepare("DELETE FROM system_iam_role_permissions WHERE permission_key = ?")
      .bind(permission)
      .run()
    expect(await refused()).toEqual([
      403,
      permission.endsWith(":read")
        ? `${permission.replace(":read", "")}_reference_forbidden`
        : "permission_required",
    ])
    await grant(permission).run()
  }

  expect(await convert(id, conversion)).toMatchObject({ status: 200 })
})

test("似た組織があれば候補を返して選ばせ、確かめたうえでなら新しく作る", async () => {
  const { send, convert, open, counts, versions } = await setup()
  const organization = (extra: Json) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Trading",
    aliases: [],
    corporate_number: null,
    status: "active",
    ...extra,
  })
  const named = organization({ name: "EXAMPLE　trading" })
  const aliased = organization({ name: "Renamed", aliases: ["Example Trading"] })
  const numbered = organization({ name: "Other", corporate_number: "9999999999990" })
  for (const known of [named, aliased, numbered, organization({ name: "Example Trading 2" })]) {
    expect(await send("external/organizations", known)).toMatchObject({ status: 200 })
  }
  const id = await open(fullLead())
  const untouched = await counts()

  for (const [conversion, candidates] of [
    [alone, [named.id, aliased.id]],
    [{ ...alone, corporate_number: "9999999999990" }, [named.id, aliased.id, numbered.id]],
  ] as const) {
    expect(await convert(id, conversion)).toEqual({
      status: 409,
      body: {
        error: "organization_ambiguous",
        code: "organization_ambiguous",
        organization_ids: candidates.toSorted(),
      },
    })
  }
  // 法人番号が同じ組織は別の相手ではありえないので、確かめたと言っても作らない。
  expect(
    await convert(id, {
      ...alone,
      corporate_number: "9999999999990",
      allow_similar_organization: true,
    }),
  ).toMatchObject({ status: 409, body: { error: "organization_corporate_number_taken" } })
  expect(await counts()).toEqual(untouched)

  const started = await convert(id, { ...alone, allow_similar_organization: true })
  expect(started).toMatchObject({ status: 200 })
  expect((await versions("organization")).at(-1)).toMatchObject({
    id: started.body.organization_id,
    name: "Example Trading",
  })
})

test("今ある相手を選ぶと、その記録を直さずに使い、連絡先には足りない拒否だけを足す", async () => {
  const { send, convert, open, counts, versions } = await setup()
  const organization = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    aliases: [],
    corporate_number: null,
    status: "active",
  }
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alexandra Example",
    kana: null,
    status: "active",
  }
  // 終わった所属でも、同じ組織の期間の分からない所属は並べられない。
  const affiliation = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    person_id: person.id,
    organization_id: organization.id,
    department_id: null,
    title: "Former title",
    starts_on: null,
    ends_on: "2026-01-01",
    ending: { type: "unknown" },
    status: "active",
  }
  const counterparty = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    subject: { type: "organization", id: organization.id },
    status: "active",
  }
  const contact = (channel: Json, extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    owner: { type: "person", person_id: person.id },
    channel,
    purpose: "billing",
    valid_from: null,
    valid_until: null,
    marketing_email: null,
    call_refusal: null,
    status: "active",
    ...extra,
  })
  const phone = contact({ type: "phone", number: "03 0000 0000" })
  const mobile = contact({ type: "phone", number: "090-0000-0000" })
  const email = contact(
    { type: "email", address: "Alex@Example.com" },
    { marketing_email: { consent, refusal } },
  )
  for (const [path, body] of [
    ["external/organizations", organization],
    ["external/people", person],
    ["external/affiliations", affiliation],
    ["external/counterparties", counterparty],
    ["external/contacts", phone],
    ["external/contacts", mobile],
    ["external/contacts", { ...mobile, expected_revision: 1, status: "voided" }],
    ["external/contacts", email],
  ] as const) {
    expect(await send(path, body)).toMatchObject({ status: 200 })
  }

  const id = await open(fullLead({ fax: null, address: null, email_undeliverable_on: null }))
  const pointing = await open(leadOf({ organization_id: organization.id }))
  const individual = await open(leadOf({ company_name: null, person_name: "Alex Example" }))
  const before = await counts()
  for (const [target, chosen, error] of [
    [id, { organization_id: crypto.randomUUID() }, "lead_organization_unavailable"],
    [id, { person_id: crypto.randomUUID() }, "lead_person_unavailable"],
    // 新しく作る組織が無ければ、法人番号を捨てずに断る。
    [pointing, { corporate_number: "9999999999990" }, "lead_corporate_number_unexpected"],
    [individual, { corporate_number: "9999999999990" }, "lead_corporate_number_unexpected"],
  ] as const) {
    expect(await convert(target, { ...alone, ...chosen })).toMatchObject({
      status: 409,
      body: { error },
    })
  }
  const started = await convert(id, {
    ...alone,
    organization_id: organization.id,
    person_id: person.id,
  })
  expect(started).toMatchObject({
    status: 200,
    body: {
      organization_id: organization.id,
      person_id: person.id,
      counterparty_id: counterparty.id,
    },
  })
  // 取り消した番号は新しい連絡先にし、もうある番号には拒否を足し、もう拒否を持つアドレスには何も足さない。
  expect(await counts()).toEqual({ ...before, contact: (before.contact ?? 0) + 2, lead: 4 })
  expect((await versions("contact")).slice(-2)).toMatchObject([
    {
      id: phone.id,
      expected_revision: 1,
      channel: { type: "phone", number: "03 0000 0000" },
      purpose: "billing",
      call_refusal: { on: "2027-03-02", note: "No sales calls" },
    },
    {
      expected_revision: 0,
      channel: { type: "phone", number: "090-0000-0000" },
      purpose: "work",
      call_refusal: { on: "2027-03-02", note: "No sales calls" },
    },
  ])
})

test("同じ番号かアドレスを持つ別のリードが断っていれば、その記録も連絡先へ写し、名簿に足せるようにしない", async () => {
  const { send, convert, open, versions } = await setup()
  const other = {
    on: "2027-05-01",
    evidence: { kind: "form" as const, reference: "Asked to stop" },
  }
  await open(
    leadOf({
      phone: "（03）0000 0000",
      mobile_phone: "-",
      email: "ALEX@example.com",
      call_refusal: { on: "2027-05-02", note: "Asked again" },
      marketing_email: { consent: null, refusal: other },
    }),
  )
  const campaigns = [campaignOf({ channel: "call" }), campaignOf({ channel: "email" })]
  for (const campaign of campaigns) {
    expect(await send("marketing/campaigns", campaign)).toMatchObject({ status: 200 })
  }
  const add = (member: Json) =>
    Promise.all(
      campaigns.map(async (campaign) => {
        const members = { campaign_id: campaign.id, assignee_employee_id: null, members: [member] }
        return (await send("marketing/campaigns/members/additions", members)).body
      }),
    )
  const refused = { added: 0, already_members: 0, skipped: 1 }

  // 名簿を入れ直して、断られた記録の無いリードとして入った相手。携帯電話の欄の記号は、番号とみなさない。
  const id = await open(
    fullLead({
      mobile_phone: "-",
      call_refusal: null,
      marketing_email: { consent, refusal: null },
    }),
  )
  expect(await add({ type: "lead", id })).toEqual([refused, refused])
  const started = await convert(id, alone)
  expect(started).toMatchObject({ status: 200 })
  expect(await versions("contact")).toMatchObject([
    {
      channel: { type: "phone", number: "03-0000-0000" },
      call_refusal: { on: "2027-05-02", note: "Asked again" },
    },
    { channel: { type: "fax" }, call_refusal: null },
    { channel: { type: "email" }, marketing_email: { consent, refusal: other } },
    { channel: { type: "address" } },
  ])
  expect(await add({ type: "person", id: started.body.person_id })).toEqual([refused, refused])
})

test("どこで止まっても、同じ要求をもう一度送れば続きから終わり、どの記録も一つになる", async () => {
  const { convert, open, counts, opportunityOf, call, db } = await setup()
  const conversion = {
    ...alone,
    opportunity: opportunityOf(await registerOpportunityStage(call)),
  }
  // 組織、人物、所属、5つの連絡先、取引先、商談、リードの順に保存する。
  const writes = 11

  for (let position = 0; position < writes; position += 1) {
    const id = await open(fullLead({ company_name: `Example ${position}` }))
    const key = crypto.randomUUID()
    const stopped = interruptWritesFrom(db, position, () => {
      throw new Error("stopped")
    })
    expect(await convert(id, conversion, { key })).toMatchObject({ status: 500 })
    stopped.mockRestore()

    expect(await convert(id, conversion, { key })).toMatchObject({
      status: 200,
      body: { id, revision: 2 },
    })
    const done = position + 1
    expect(await counts()).toEqual({
      organization: done,
      person: done,
      affiliation: done,
      contact: done * 5,
      counterparty: done,
      opportunity: done,
      lead: done * 2,
    })
  }
})

test("二人が同時に始めても、どの保存の間に割り込まれても、どの記録も一つになる", async () => {
  const { convert, open, counts, opportunityOf, call, db } = await setup()
  const conversion = {
    ...alone,
    opportunity: opportunityOf(await registerOpportunityStage(call)),
  }
  const writes = 11
  let leads = 0
  const expectSingles = async () => {
    leads += 1
    expect(await counts()).toEqual({
      organization: leads,
      person: leads,
      affiliation: leads,
      contact: leads * 5,
      counterparty: leads,
      opportunity: leads,
      lead: leads * 2,
    })
  }

  for (let position = 0; position < writes; position += 1) {
    const id = await open(fullLead({ company_name: `Interrupted ${position}` }))
    const key = crypto.randomUUID()
    // 偶数番目は別の人の要求、奇数番目は同じ要求が、先に終わる。
    const isSame = position % 2 === 1
    let other: Awaited<ReturnType<typeof convert>> | null = null
    const interrupted = interruptWritesFrom(db, position, async () => {
      interrupted.mockRestore()
      other = await convert(id, conversion, isSame ? { key } : {})
    })
    const answer = await convert(id, conversion, { key })
    expect(other).toMatchObject({ status: 200, body: { id, revision: 2 } })
    if (isSame) {
      expect(answer).toEqual(other)
    } else {
      expect(answer).toMatchObject({ status: 409, body: { error: "lead_converted" } })
    }
    await expectSingles()
  }

  // 似た組織を探す直前に先に作られた組織は、同じ依頼が作るものなので、似た別の組織として返さない。
  const late = await open(fullLead({ company_name: "Read late" }))
  const interrupted = interruptWritesFrom(
    db,
    0,
    async () => {
      interrupted.mockRestore()
      expect(await convert(late, conversion)).toMatchObject({ status: 200 })
    },
    /INDEXED BY organization_search/,
  )
  expect(await convert(late, conversion)).toMatchObject({
    status: 409,
    body: { error: "lead_converted" },
  })
  await expectSingles()

  const id = await open(fullLead({ company_name: "Simultaneous" }))
  const answers = await Promise.all([convert(id, conversion), convert(id, conversion)])
  expect(answers.map((answer) => answer.status).toSorted()).toEqual([200, 409])
  await expectSingles()
})

test("途中で止まった後か、終わった後に内容を変えて送ると、変えた内容を捨てずに断る", async () => {
  const { send, convert, open, versions, counts, opportunityOf, call, db } = await setup()
  const opportunity = opportunityOf(await registerOpportunityStage(call))
  const conversion = { ...alone, corporate_number: "9999999999990", opportunity }
  const changed = [
    [
      { ...conversion, opportunity: { ...opportunity, amount_yen: 1 } },
      "lead_opportunity_recorded",
    ],
    [{ ...conversion, corporate_number: "9999999999999" }, "organization_ambiguous"],
  ] as const
  const id = await open(fullLead())
  const key = crypto.randomUUID()
  // 商談まで作り、リードを閉じる直前で止まる。
  const stopped = interruptWritesFrom(db, 10, () => {
    throw new Error("stopped")
  })
  expect(await convert(id, conversion, { key })).toMatchObject({ status: 500 })
  stopped.mockRestore()
  const made = await counts()
  expect(made).toMatchObject({ opportunity: 1, lead: 1 })

  for (const [another, error] of changed) {
    expect(await convert(id, another, { key })).toMatchObject({ status: 409, body: { error } })
  }
  expect(await counts()).toEqual(made)

  // 途中で取り消した商談は、新しく始めた商談として返さない。戻せば続きから始められる。
  const [opened] = await versions("opportunity")
  const cancelled = { ...opened, expected_revision: 1, status: "cancelled" }
  expect(await send("commerce/opportunities", cancelled)).toMatchObject({ status: 200 })
  expect(await convert(id, conversion, { key })).toMatchObject({
    status: 409,
    body: { error: "lead_opportunity_cancelled" },
  })
  const restored = { ...opened, expected_revision: 2, status: "active" }
  expect(await send("commerce/opportunities", restored)).toMatchObject({ status: 200 })

  const started = await convert(id, conversion, { key })
  expect(started).toMatchObject({ status: 200 })
  for (const [another] of changed) {
    expect(await convert(id, another, { key })).toMatchObject({
      status: 409,
      body: { error: "idempotency_key_reused" },
    })
  }

  // 後で商談を直しても、始めたときの内容と比べて、同じ要求の再送だと分かる。
  const corrected = { ...opened, expected_revision: 3, amount_yen: 1 }
  expect(await send("commerce/opportunities", corrected)).toMatchObject({ status: 200 })
  expect(await convert(id, conversion, { key })).toEqual(started)
  expect(await counts()).toEqual({ ...made, opportunity: 4, lead: 2 })
})

test("選んだ組織か人物が始める途中で消えたら、無い相手を指す記録を作らずに断る", async () => {
  const { send, convert, open, counts, call, db } = await setup()
  const organization = { name: "Example Trading", aliases: [], corporate_number: null }
  const person = { name: "Alex Example", kana: null }

  for (const [path, record, choice, error] of [
    ["external/organizations", organization, "organization_id", "organization_not_found"],
    ["external/people", person, "person_id", "person_not_found"],
  ] as const) {
    const chosen = { ...record, id: crypto.randomUUID(), expected_revision: 0, status: "active" }
    expect(await send(path, chosen)).toMatchObject({ status: 200 })
    const id = await open(fullLead())
    const interrupted = interruptWritesFrom(db, 0, async () => {
      interrupted.mockRestore()
      expect(await deleteRecord(call, `${path}/${chosen.id}`, 1)).toMatchObject({ status: 200 })
    })
    expect(await convert(id, { ...alone, [choice]: chosen.id })).toMatchObject({
      status: 404,
      body: { error },
    })
    expect(await counts()).toMatchObject({ affiliation: 0, contact: 0, counterparty: 0 })
  }
})

test("商談が指す取引先かキャンペーンが始める途中で消えても、無いものを指す商談を作らない", async () => {
  const { send, convert, open, versions, opportunityOf, call, db } = await setup()
  const stage = await registerOpportunityStage(call)
  const active = { expected_revision: 0, name: "Example Trading", status: "active" }
  const organization = { ...active, id: crypto.randomUUID(), aliases: [], corporate_number: null }
  const subject = { type: "organization", id: organization.id }
  const counterparty = { ...active, id: crypto.randomUUID(), subject }
  const campaign = campaignOf()
  for (const [path, record] of [
    ["external/organizations", organization],
    ["external/counterparties", counterparty],
    ["marketing/campaigns", campaign],
  ] as const) {
    expect(await send(path, record)).toMatchObject({ status: 200 })
  }
  const convertWhileDeleting = async (path: string, extra?: Json) => {
    const id = await open(fullLead())
    const interrupted = interruptWritesFrom(db, 0, async () => {
      interrupted.mockRestore()
      expect(await deleteRecord(call, path, 1)).toMatchObject({ status: 200 })
    })
    const opportunity = opportunityOf(stage, extra)
    return convert(id, { ...alone, organization_id: organization.id, opportunity })
  }

  // 取引先は、読み直して新しく作る。
  const started = await convertWhileDeleting(`external/counterparties/${counterparty.id}`)
  expect(started).toMatchObject({ status: 200 })
  const { counterparty_id } = started.body
  expect(await versions("counterparty")).toMatchObject([{ id: counterparty_id, subject }])
  expect(await versions("opportunity")).toMatchObject([{ customer_id: counterparty_id }])

  // キャンペーンは人が選んだので、断る。
  const extra = { campaign_id: campaign.id }
  expect(await convertWhileDeleting(`marketing/campaigns/${campaign.id}`, extra)).toMatchObject({
    status: 409,
    body: { error: "opportunity_campaign_unavailable" },
  })
  expect(await versions("opportunity")).toHaveLength(1)
})

test("始める途中で別の人がリードを直したら断り、読み直して始めれば、できた記録を使って終わる", async () => {
  const { send, convert, open, counts, opportunityOf, call, db } = await setup()
  const conversion = {
    ...alone,
    opportunity: opportunityOf(await registerOpportunityStage(call)),
  }
  const lead = fullLead()
  const id = await open(lead)
  // 商談まで作り、リードを閉じる直前に割り込む。
  const interrupted = interruptWritesFrom(db, 10, async () => {
    interrupted.mockRestore()
    expect(
      await send("marketing/leads", { ...lead, expected_revision: 1, note: "Asked for a quote" }),
    ).toMatchObject({ status: 200 })
  })
  expect(await convert(id, conversion)).toMatchObject({
    status: 409,
    body: { error: "lead_revision_conflict" },
  })
  const made = await counts()
  expect(made).toMatchObject({ organization: 1, contact: 5, opportunity: 1, lead: 2 })

  expect(await convert(id, { ...conversion, expected_revision: 2 })).toMatchObject({
    status: 200,
    body: { revision: 3 },
  })
  expect(await counts()).toEqual({ ...made, lead: 3 })
})

test("状態を戻して始め直すと同じ相手を使って商談だけを新しく作り、名前を直して指す先を外すと別の相手になる", async () => {
  const { send, convert, open, counts, opportunityOf, call } = await setup()
  const opportunity = opportunityOf(await registerOpportunityStage(call))
  const lead = fullLead()
  const id = await open(lead)
  const first = await convert(id, { ...alone, opportunity })
  expect(await convert(id, { ...alone, opportunity })).toMatchObject({
    status: 409,
    body: { error: "lead_converted" },
  })
  const made = await counts()
  const { organization_id, person_id } = first.body
  const reopen = async (expected_revision: number, extra: Json) => {
    const reopened = { ...lead, expected_revision, status: "working", ...extra }
    expect(await send("marketing/leads", reopened)).toMatchObject({ status: 200 })
  }

  await reopen(2, { organization_id, person_id })
  expect(await convert(id, { ...alone, expected_revision: 3 })).toEqual({
    status: 200,
    body: { ...first.body, revision: 4, opportunity_id: null },
  })
  expect(await counts()).toEqual({ ...made, lead: 4 })

  // 前の商談を直したり返したりせず、頼まれた商談を足す。
  await reopen(4, { organization_id, person_id })
  const again = await convert(id, { ...alone, expected_revision: 5, opportunity })
  expect(again).toEqual({
    status: 200,
    body: { ...first.body, revision: 6, opportunity_id: expect.any(String) },
  })
  expect(again.body.opportunity_id).not.toBe(first.body.opportunity_id)
  expect(await counts()).toEqual({ ...made, opportunity: 2, lead: 6 })

  await reopen(6, { company_name: "Another Trading" })
  const other = await convert(id, { ...alone, expected_revision: 7, opportunity })
  expect(other).toMatchObject({ status: 200, body: { person_id } })
  expect(other.body.organization_id).not.toBe(organization_id)
  expect(other.body.counterparty_id).not.toBe(first.body.counterparty_id)
  // 氏名は変えていないので人物と連絡先は同じまま、新しい会社の所属と取引先と商談ができる。
  expect(await counts()).toEqual({
    organization: 2,
    person: 1,
    affiliation: 2,
    contact: 5,
    counterparty: 2,
    opportunity: 3,
    lead: 8,
  })
})

test("取引開始を取り消したら、作った記録を一件ずつ消せて、もう一度始められる", async () => {
  const { send, convert, open, versions, counts, opportunityOf, call } = await setup()
  const opportunity = opportunityOf(await registerOpportunityStage(call))
  const lead = fullLead({ call_refusal: null, fax_refusal: null, marketing_email: null })
  const id = await open(lead)
  const untouched = await counts()
  const started = await convert(id, { ...alone, opportunity })
  const paths = {
    opportunity: "commerce/opportunities",
    contact: "external/contacts",
    affiliation: "external/affiliations",
    counterparty: "external/counterparties",
    person: "external/people",
    organization: "external/organizations",
  }
  const removeAll = async (kind: keyof typeof paths) => {
    const removed = []
    for (const record of await versions(kind)) {
      removed.push((await deleteRecord(call, `${paths[kind]}/${record.id as string}`, 1)).status)
    }
    return new Set(removed)
  }

  for (const kind of ["opportunity", "contact", "affiliation", "counterparty"] as const) {
    expect(await removeAll(kind)).toEqual(new Set([200]))
  }
  // リードが指している間は消せず、外して状態を戻すと消せる。
  expect(await removeAll("person")).toEqual(new Set([409]))
  expect(await removeAll("organization")).toEqual(new Set([409]))
  const reopened = { ...lead, expected_revision: 2, status: "working" }
  expect(await send("marketing/leads", reopened)).toMatchObject({ status: 200 })
  expect(await removeAll("person")).toEqual(new Set([200]))
  expect(await removeAll("organization")).toEqual(new Set([200]))
  expect(await counts()).toEqual({ ...untouched, lead: 3 })

  expect(await convert(id, { ...alone, expected_revision: 3, opportunity })).toEqual({
    status: 200,
    body: { ...started.body, revision: 4, opportunity_id: expect.any(String) },
  })
  expect(await counts()).toMatchObject({ organization: 1, person: 1, contact: 5, opportunity: 1 })
})

test("始められないリード、使えない段階や担当、写せない値は、何も作る前に理由を返す", async () => {
  const { send, convert, open, counts, opportunityOf, call } = await setup()
  const refused = async (id: string, conversion: Json) => {
    const untouched = await counts()
    const answer = await convert(id, conversion)
    expect(await counts()).toEqual(untouched)
    return [answer.status, answer.body.code]
  }

  expect(await refused(crypto.randomUUID(), alone)).toEqual([404, "lead_not_found"])
  const id = await open(fullLead())
  expect(await refused(id, { ...alone, expected_revision: 2 })).toEqual([
    409,
    "lead_revision_conflict",
  ])
  const excluded = await open(leadOf({ status: "excluded", excluded_reason: "unreachable" }))
  expect(await refused(excluded, alone)).toEqual([409, "lead_excluded"])

  const stage = await registerOpportunityStage(call)
  const retired = await registerOpportunityStage(call)
  expect(
    await send("commerce/opportunities/stages", {
      ...retired,
      expected_revision: 1,
      status: "inactive",
    }),
  ).toMatchObject({ status: 200 })
  const won = await registerOpportunityStage(call, { outcome: "won", probability: 100 })
  for (const [opportunity, status, code] of [
    [{ stage_id: crypto.randomUUID() }, 409, "opportunity_stage_unavailable"],
    [{ stage_id: retired.id }, 409, "opportunity_stage_unavailable"],
    [{ stage_id: won.id }, 422, "opportunity_won_incomplete"],
    [{ owner_employee_id: "unknown" }, 409, "opportunity_owner_unavailable"],
    [{ organization_unit_id: "unknown" }, 409, "opportunity_organization_unavailable"],
    [{ campaign_id: crypto.randomUUID() }, 409, "opportunity_campaign_unavailable"],
  ] as const) {
    expect(
      await refused(id, { ...alone, opportunity: { ...opportunityOf(stage), ...opportunity } }),
    ).toEqual([status, code])
  }

  // リードは項目ごとの長さを限らないので、写す先に入らない項目を全て並べて返す。
  const long = fullLead({
    company_name: "a".repeat(201),
    person_name: "b".repeat(201),
    title: "c".repeat(201),
    mobile_phone: "0".repeat(51),
    // 全体の長さに数えない項目を除く。
    company_name_kana: undefined,
    email_undeliverable_on: undefined,
    note: "",
  })
  // 相手の識別子を書き足す余地の無い、上限ちょうどの長さにする。
  long.note = "d".repeat(20_000 - JSON.stringify(long).length)
  const answer = await convert(await open(long), alone)
  expect(answer).toMatchObject({ status: 422, body: { code: "lead_unconvertible" } })
  for (const item of [
    "organization.name",
    "person.name",
    "affiliation.title",
    "mobile_phone.channel.number",
    "counterparty.name",
    "lead",
  ]) {
    expect(answer.body.error).toContain(item)
  }

  // 別の取引開始に使った冪等キーでは、前の答えを返さない。
  const key = crypto.randomUUID()
  const company = await open(leadOf({ company_name: "First" }))
  const other = await open(leadOf({ company_name: "Second" }))
  const started = await convert(company, alone, { key })
  expect(started).toMatchObject({ status: 200 })
  for (const [target, conversion] of [
    [other, alone],
    [company, { ...alone, opportunity: opportunityOf(stage) }],
    [company, { ...alone, expected_revision: 2 }],
  ] as const) {
    expect(await convert(target, conversion, { key })).toMatchObject({
      status: 409,
      body: { error: "idempotency_key_reused" },
    })
  }
  expect(await convert(company, alone, { key })).toEqual(started)
})

test("取引を始めた日は、世界の標準時でなく会社の暦で決める", async () => {
  const { send, convert, open, versions } = await setup()
  for (const [instant, today] of [
    ["2099-03-31T14:59:59.999Z", "2099-03-31"],
    ["2099-03-31T15:00:00.000Z", "2099-04-01"],
    ["2099-03-31T23:59:59.999Z", "2099-04-01"],
  ] as const) {
    const lead = leadOf({ company_name: `Example ${instant}` })
    const { body } = await convert(await open(lead), alone, { now: instant })
    expect((await versions("lead")).at(-1)).toMatchObject({ id: lead.id, converted_on: today })

    // 始めた後の訂正は、始めた日を変えない。
    const corrected = {
      ...lead,
      expected_revision: 2,
      organization_id: body.organization_id,
      status: "converted",
      note: "Corrected",
    }
    expect(
      await send("marketing/leads", corrected, { now: "2099-05-01T00:00:00.000Z" }),
    ).toMatchObject({ status: 200, body: { revision: 3 } })
    expect((await versions("lead")).at(-1)).toMatchObject({
      note: "Corrected",
      converted_on: today,
    })
  }
})
