import { test, expect } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

test("社外担当者の閲覧権限、所属、訂正、再送と履歴をHTTPで検査する", async () => {
  const { db, person, role, grant, call } = await employedApiFixture(
    "/external/",
    "counterparty,contact",
    ["counterparty:read", "counterparty:write"],
  )
  const party = {
    id: crypto.randomUUID(),
    name: "Example",
    expected_revision: 0,
    status: "active",
    reason: "Register",
  }
  const affiliation = { customer_id: party.id, starts_on: "2026-10-01", ends_on: null }
  const contact = {
    ...party,
    id: crypto.randomUUID(),
    email: "you@example.com",
    affiliations: [affiliation],
  }
  expect((await call("contacts", undefined, undefined, "none")).status).toBe(404)
  expect((await call("contacts")).status).toBe(403)
  await grant("contact:read").run()
  expect((await call("contacts", contact)).status).toBe(403)
  await grant("contact:write").run()
  const key = crypto.randomUUID()
  expect((await call("contacts", contact, key)).status).toBe(409)
  expect((await call("counterparties", party)).status).toBe(200)
  expect(
    (await call("contacts", { ...contact, affiliations: [affiliation, affiliation] })).status,
  ).toBe(400)
  for (let i = 0; i < 2; i++)
    expect(await (await call("contacts", contact, key)).json()).toMatchObject({
      id: contact.id,
      revision: 1,
    })
  expect((await call("contacts", { ...contact, name: "Other" }, key)).status).toBe(409)
  const corrected = {
    ...contact,
    expected_revision: 1,
    affiliations: [{ ...affiliation, ends_on: "2026-11-01" }],
  }
  expect((await call("contacts", corrected)).status).toBe(200)
  expect((await call("contacts", corrected)).status).toBe(409)
  const history = "contacts?id=" + contact.id + "&history=true"
  expect(await (await call(history)).json()).toMatchObject({
    data: [
      { revision: 2, affiliations: corrected.affiliations },
      { revision: 1, affiliations: contact.affiliations },
    ],
  })
  const log = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='contact.records.read' AND actor_account_id=?",
    )
    .bind(person.accountId)
    .first<string>("metadata_json")
  expect(JSON.parse(log ?? "null")).toMatchObject({
    records: [
      { id: contact.id, revision: 2 },
      { id: contact.id, revision: 1 },
    ],
  })
  expect(log).not.toContain(contact.email)
  await db
    .prepare(
      "CREATE TRIGGER block_contact_reads BEFORE INSERT ON system_audit_events WHEN NEW.action='contact.records.read' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const failed = await call(history)
  expect(failed.status).toBe(503)
  expect(await failed.text()).not.toContain(contact.email)
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='contact:read'",
    )
    .bind(role)
    .run()
  expect((await call(history)).status).toBe(403)
  expect((await call("contacts", corrected)).status).toBe(403)
})

test("取引形態の脱落による顧客化と商品からサービスへのすり替えを拒否する", async () => {
  const { call } = await employedApiFixture("/", "counterparty,contact,offering", [
    "counterparty:read",
    "counterparty:write",
    "offering:read",
    "offering:write",
  ])
  const basic = {
    id: crypto.randomUUID(),
    name: "Example",
    expected_revision: 0,
    status: "active",
    reason: "Register",
  }
  const party = {
    ...basic,
    party_type: "organization",
    relationships: [{ role: "supplier", starts_on: null, ends_on: null }],
  }
  const customers = "external/counterparties"
  expect((await call(customers, party)).status).toBe(200)
  expect(
    (await call(customers, { ...basic, party_type: "organization", expected_revision: 1 })).status,
  ).toBe(409)
  expect(
    (await call(customers, { ...party, party_type: "individual", expected_revision: 1 })).status,
  ).toBe(409)
  expect((await call(customers, { ...party, name: "Updated", expected_revision: 1 })).status).toBe(
    200,
  )
  const product = { ...basic, code: "UNIT", type: "product" }
  const offerings = "catalog/offerings"
  expect((await call(offerings, product)).status).toBe(200)
  expect(
    (await call(offerings, { ...product, type: "service", expected_revision: 1 })).status,
  ).toBe(409)
  expect(
    (await call(offerings, { ...product, name: "Updated", expected_revision: 1 })).status,
  ).toBe(200)
})
