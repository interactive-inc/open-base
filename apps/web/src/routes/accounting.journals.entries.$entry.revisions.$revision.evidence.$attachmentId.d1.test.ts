import { createAttachmentStorage } from "@tests/attachment-storage"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { expect, test } from "vitest"

const root = "accounting/journals"

const account = (code: string, category: string) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  code,
  name: code,
  category,
  valid_from: "2020-01-01",
  valid_until: null,
  sub_accounts: [],
  status: "active",
  change: { type: "registered" },
  reason: "Register",
})
const line = (side: "debit" | "credit", code: string) => ({
  side,
  account_code: code,
  sub_account_code: null,
  amount_minor: 1000,
  role: "amount",
  tax: null,
  memo: null,
})

test("仕訳を読める人は、版が指す証憑を取り出せ、版が指さない証憑は無いのと同じに答える", async () => {
  const storage = createAttachmentStorage()
  const { call, db, fixture, person } = await employedApiFixture(
    "/",
    "journal,tax",
    ["journal:read", "journal:write", "journal:chart", "tax:read"],
    0,
    storage.env,
  )
  const [, reader, other] = fixture.people as [typeof person, typeof person, typeof person]
  await grantPermissions(db, reader.accountId, ["journal:read"])
  const upload = (content: string) =>
    storage.store(db, {
      ownerAccountId: person.accountId,
      name: "receipt.pdf",
      content,
      at: fixture.at,
    })
  const send = async (resource: string, body: unknown) => {
    const response = await call(`${root}/${resource}`, body)
    expect(response.status, await response.clone().text()).toBe(200)
  }
  for (const item of [account("100", "asset"), account("400", "revenue")]) {
    await send("accounts", item)
  }
  const receipt = await upload("%PDF-1.7 receipt")
  const added = await upload("%PDF-1.7 added receipt")
  const entry = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    entry_date: "2027-04-10",
    description: "Sale of services",
    counterparty: null,
    lines: [line("debit", "100"), line("credit", "400")],
    tax: null,
    source: null,
    corrects: null,
    evidence: [receipt],
    status: "draft",
    change: { type: "drafted" },
    reason: "Record the sale",
  }
  await send("entries", entry)
  await send("entries", {
    ...entry,
    expected_revision: 1,
    evidence: [receipt, added],
    change: { type: "revised" },
    reason: "Add a receipt",
  })
  const open = (revision: number, attachmentId: string, as = reader, id = entry.id) =>
    call(
      `${root}/entries/${id}/revisions/${revision}/evidence/${attachmentId}`,
      undefined,
      undefined,
      undefined,
      undefined,
      as,
    )
  const response = await open(2, added.attachment_id)
  expect(response.status).toBe(200)
  expect(await response.text()).toBe("%PDF-1.7 added receipt")
  expect((await open(1, receipt.attachment_id, other)).status).toBe(403)
  for (const refused of [
    await open(1, added.attachment_id),
    await open(3, receipt.attachment_id),
    await open(1, receipt.attachment_id, reader, crypto.randomUUID()),
  ]) {
    expect(refused.status).toBe(404)
    expect(await refused.json()).toEqual({
      error: "attachment not found",
      code: "attachment_not_found",
    })
  }
  expect(
    await db
      .prepare(
        "SELECT actor_account_id,target_type,target_id,json_extract(metadata_json,'$.revision') AS revision,json_extract(metadata_json,'$.attachmentId') AS attachment_id FROM system_audit_events WHERE action='journal_entry.evidence.read'",
      )
      .all(),
  ).toMatchObject({
    results: [
      {
        actor_account_id: reader.accountId,
        target_type: "journal_entry",
        target_id: entry.id,
        revision: 2,
        attachment_id: added.attachment_id,
      },
    ],
  })
})
