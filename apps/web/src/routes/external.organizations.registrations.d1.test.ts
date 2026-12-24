import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

type Json = Record<string, unknown>

const registrations = "organizations/registrations"
const crm = { kind: "crm-account", id: "A-1" }
const page = { kind: "doc-page", id: "p-1" }
const other = { kind: "crm-account", id: "B-2" }

const registrationOf = (extra: Json = {}) => ({
  name: "Example Holdings",
  aliases: [],
  links: [crm],
  reason: "Imported from the CRM",
  ...extra,
})

const organizationOf = (extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Other Holdings",
  aliases: [],
  corporate_number: null,
  status: "active",
  reason: "Register",
  ...extra,
})

async function setup(permissions = ["organization:read", "organization:write"]) {
  const api = await employedApiFixture("/external/", "organization", permissions)
  const send = async (path: string, body?: unknown, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, body: (await response.json()) as Json }
  }
  const links = async () =>
    (
      await api.db
        .prepare(
          "SELECT kind, external_id, organization_id, revision FROM organization_links ORDER BY kind, external_id",
        )
        .all()
    ).results
  return { ...api, send, links }
}

test("登録は変更の権限を求め、参照の権限だけでは書けず、外部リンクで引くことはできる", async () => {
  const { call, send, grant } = await setup(["organization:read"])
  expect((await call(registrations, registrationOf(), undefined, "none")).status).toBe(404)
  expect((await send(registrations, registrationOf())).status).toBe(403)
  expect((await send(`organizations?link_kind=${crm.kind}&link_id=${crm.id}`)).body).toMatchObject({
    data: [],
  })
  await grant("organization:write").run()
  expect((await send(registrations, registrationOf())).status).toBe(200)
})

test("外部リンクで探し、無ければ作り、あれば足りない外部リンクと別名だけを足し、足すものが無ければ版を足さない", async () => {
  const { db, send, links } = await setup()
  const key = crypto.randomUUID()
  const created = await send(registrations, registrationOf(), key)
  expect(created).toMatchObject({ status: 200, body: { revision: 1, outcome: "created" } })
  const id = created.body.id as string
  expect(await links()).toEqual([
    { kind: crm.kind, external_id: crm.id, organization_id: id, revision: 1 },
  ])
  const found = await send(`organizations?link_kind=${crm.kind}&link_id=${crm.id}`)
  expect(found.body).toMatchObject({ data: [{ id, revision: 1, links: [crm] }] })
  // 同じ冪等キーの再送は同じ結果を返し、内容が違えば拒否する。
  expect(await send(registrations, registrationOf(), key)).toEqual(created)
  expect(await send(registrations, registrationOf({ name: "Other" }), key)).toMatchObject({
    status: 409,
    body: { error: "idempotency_key_reused" },
  })
  const updated = await send(
    registrations,
    registrationOf({ name: "Example Holdings Co.", links: [crm, page] }),
  )
  expect(updated.body).toEqual({ id, revision: 2, outcome: "updated" })
  expect(await links()).toEqual([
    { kind: crm.kind, external_id: crm.id, organization_id: id, revision: 2 },
    { kind: page.kind, external_id: page.id, organization_id: id, revision: 2 },
  ])
  const unchangedKey = crypto.randomUUID()
  const unchanged = await send(
    registrations,
    registrationOf({ name: "Example Holdings Co.", links: [page] }),
    unchangedKey,
  )
  expect(unchanged.body).toEqual({ id, revision: 2, outcome: "unchanged" })
  expect(
    await send(
      registrations,
      registrationOf({ name: "Example Holdings Co.", links: [page] }),
      unchangedKey,
    ),
  ).toEqual(unchanged)
  const versions = await db
    .prepare(
      "SELECT revision, snapshot_json FROM organization_revisions WHERE record_id=? ORDER BY revision",
    )
    .bind(id)
    .all<{ revision: number; snapshot_json: string }>()
  expect(versions.results.map((row) => row.revision)).toEqual([1, 2])
  expect(JSON.parse(versions.results[1]!.snapshot_json)).toMatchObject({
    name: "Example Holdings",
    aliases: ["Example Holdings Co."],
    links: [crm, page],
  })
  const receipts = await db
    .prepare("SELECT outcome FROM organization_registration_receipts ORDER BY revision, outcome")
    .all<{ outcome: string }>()
  expect(receipts.results.map((row) => row.outcome)).toEqual(["created", "unchanged", "updated"])
})

test("点と下線で区切った種類の外部リンクで登録し、その種類で引ける", async () => {
  const { send } = await setup()
  const link = { kind: "crm.region_account", id: "A-1" }
  const created = await send(registrations, registrationOf({ links: [link] }))
  expect(created).toMatchObject({ status: 200, body: { outcome: "created" } })
  expect(
    (await send(`organizations?link_kind=${link.kind}&link_id=${link.id}`)).body,
  ).toMatchObject({
    data: [{ id: created.body.id, links: [link] }],
  })
  // 種類の一部だけが同じ外部リンクは、別の外部リンクとして扱う。
  expect((await send(`organizations?link_kind=crm&link_id=${link.id}`)).body).toMatchObject({
    data: [],
  })
  expect(
    (await send(registrations, registrationOf({ links: [{ kind: "crm..account", id: "A-1" }] })))
      .status,
  ).toBe(400)
})

test("版を足さなかった登録に使った冪等キーで、版を足すことを断る", async () => {
  const { send } = await setup()
  const created = await send(registrations, registrationOf())
  const key = crypto.randomUUID()
  expect((await send(registrations, registrationOf(), key)).body).toMatchObject({
    id: created.body.id,
    outcome: "unchanged",
  })
  // 見つけた組織に版を足す要求も、別の組織を足す要求も、登録とは別の依頼なので断る。
  const renamed = organizationOf({ id: created.body.id, expected_revision: 1 })
  for (const command of [renamed, organizationOf()]) {
    expect(await send("organizations", command, key)).toMatchObject({
      status: 409,
      body: { error: "idempotency_key_reused" },
    })
  }
  expect((await send("organizations")).body).toMatchObject({
    data: [{ id: created.body.id, revision: 1 }],
  })
  // 断った後の登録の再送は、受付の結果を返す。
  expect((await send(registrations, registrationOf(), key)).body).toMatchObject({
    id: created.body.id,
    outcome: "unchanged",
  })
  expect((await send("organizations", renamed)).status).toBe(200)
})

test("一つの外部リンクは一つの組織にだけ属し、別々の組織に付いた外部リンクでは選ばず、名称の一致では探さない", async () => {
  const { db, send, links, person } = await setup()
  const first = await send(registrations, registrationOf())
  const second = organizationOf({ links: [other] })
  expect((await send("organizations", second)).status).toBe(200)
  // 別の組織の最新の版が持つ外部リンクは持てない。
  expect(await send("organizations", organizationOf({ links: [crm] }))).toMatchObject({
    status: 409,
    body: { error: "organization_link_taken" },
  })
  const ambiguous = await send(registrations, registrationOf({ links: [crm, other] }))
  expect(ambiguous).toMatchObject({ status: 409, body: { error: "organization_ambiguous" } })
  expect(ambiguous.body.organization_ids).toHaveLength(2)
  expect(ambiguous.body.organization_ids).toEqual(
    expect.arrayContaining([first.body.id, second.id]),
  )
  expect(await links()).toHaveLength(2)
  // 同じ名称でも外部リンクが違えば別の組織として作る。
  const namesake = await send(registrations, registrationOf({ links: [page] }))
  expect(namesake.body).toMatchObject({ outcome: "created" })
  expect(namesake.body.id).not.toBe(first.body.id)
  // データベースも、別の組織が持つ外部リンクを持つ版と、最新でない版の外部リンクを拒む。
  await expect(
    db
      .prepare(
        "INSERT INTO organization_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,2,?,?,?,?,?)",
      )
      .bind(
        second.id,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify({ ...second, expected_revision: 1, links: [other, crm] }),
      )
      .run(),
  ).rejects.toThrow(/organization_link_taken/)
  await expect(
    db
      .prepare(
        "INSERT INTO organization_links(kind,external_id,organization_id,revision) VALUES('crm-account','C-3',?,1)",
      )
      .bind(second.id)
      .run(),
  ).rejects.toThrow(/organization_link_not_latest/)
  await expect(db.prepare("DELETE FROM organization_links").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
})

test("外部リンクを省いた訂正は外部リンクを引き継ぎ、空の並びで外すと外部リンクで引けなくなる", async () => {
  const { send, links } = await setup()
  const organization = organizationOf({ links: [crm] })
  expect((await send("organizations", organization)).status).toBe(200)
  const renamed = { ...organization, expected_revision: 1, name: "Renamed" }
  delete (renamed as Json).links
  expect((await send("organizations", renamed)).status).toBe(200)
  expect(await links()).toMatchObject([{ organization_id: organization.id, revision: 2 }])
  expect(
    (await send("organizations", { ...organization, expected_revision: 2, links: [] })).status,
  ).toBe(200)
  expect(await links()).toEqual([])
  expect((await send(`organizations?link_kind=${crm.kind}&link_id=${crm.id}`)).body).toMatchObject({
    data: [],
  })
  // 外していた外部リンクは、別の組織が持てる。
  expect((await send(registrations, registrationOf())).body).toMatchObject({ outcome: "created" })
})

test("外部リンクの形を確かめ、外部リンクで引いた閲覧の監査に外部リンクを残さない", async () => {
  const { db, send, person } = await setup()
  for (const links of [[], [{ kind: "CRM", id: "1" }], [crm, crm]]) {
    expect((await send(registrations, registrationOf({ links }))).status).toBe(400)
  }
  expect((await send(`organizations?link_kind=${crm.kind}`)).status).toBe(400)
  expect((await send(`organizations?link_kind=${crm.kind}&link_id=1&history=true`)).status).toBe(
    400,
  )
  await send(registrations, registrationOf())
  await send(`organizations?link_kind=${crm.kind}&link_id=${crm.id}`)
  const log = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='organization.records.read' AND actor_account_id=? ORDER BY occurred_at DESC LIMIT 1",
    )
    .bind(person.accountId)
    .first<string>("metadata_json")
  expect(log).toContain("records")
  expect(log).not.toContain(crm.id)
})
