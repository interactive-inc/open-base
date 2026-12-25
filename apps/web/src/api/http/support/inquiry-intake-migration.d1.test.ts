import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const read = (name: string) => readFileSync(join(directory, name), "utf8")
const intake = names.find((name) => name.endsWith("_inquiry_intake.sql"))!
const references = names.find((name) => name.endsWith("_inquiry_lead_and_opportunity.sql"))!
const prior = names
  .filter((name) => name < intake)
  .map(read)
  .join("\n")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const person = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d"

type Json = Record<string, unknown>

const requester = {
  type: "unknown",
  name: " Alex ",
  address: "1-1 Example",
  corporate_number: null,
}

/** 移行の前の版の形。台帳にいない相手は、名前、住所、法人番号だけを持つ。 */
const inquiryOf = (extra: Json = {}): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  subject: "Question about an order",
  body: "The delivery has not arrived yet.",
  channel: "email",
  received_at: "2026-01-01T09:00:00+09:00",
  requester,
  customer_type: null,
  assignee_id: null,
  status: "new",
  reason: "Received",
  ...extra,
})

const entryOf = (inquiryId: string, extra: Json = {}): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  inquiry_id: inquiryId,
  kind: "note",
  channel: null,
  corrects_id: null,
  body: "Checked the shipment status.",
  ...extra,
})

const linkOf = (inquiryId: string): Json => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  inquiry_id: inquiryId,
  target: { type: "person", person_id: person },
  basis: "human_confirmed",
  evidence: "reply",
  status: "proposed",
  reason: "Same signature",
})

/** 消去が null にする項目を、消去の処理と同じ文で置き換える。 */
const ERASED = {
  before:
    "'$.subject', NULL, '$.body', NULL, '$.reason', NULL, '$.requester.name', NULL, '$.requester.address', NULL",
  after:
    "'$.subject', NULL, '$.body', NULL, '$.reason', NULL, '$.requester.name', NULL, '$.requester.organization_name', NULL, '$.requester.title', NULL, '$.requester.email', NULL, '$.requester.phone', NULL, '$.requester.address', NULL",
}

/** 移行の前の表に、続いている問い合わせ、終えて消去した問い合わせ、経過と結び付けを入れ、移行を流したDBを返す。 */
async function prepare() {
  const db = await createLocalD1Database({ schema: prior })
  const insert = (table: string, snapshot: Json) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        snapshot.id,
        Number(snapshot.expected_revision) + 1,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-01-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
      .run()
  const erase = async (id: string, replaced: string) => {
    await db
      .prepare(
        "INSERT INTO inquiry_erasures(inquiry_id,actor_account_id,request_id,idempotency_key,erased_at,basis,revision) VALUES(?,?,?,?,?,'individual_number',1)",
      )
      .bind(id, account, crypto.randomUUID(), crypto.randomUUID(), "2026-02-01T00:00:00.000Z")
      .run()
    await db
      .prepare(
        `UPDATE inquiry_revisions SET snapshot_json = json_replace(snapshot_json, ${replaced}) WHERE record_id = ?`,
      )
      .bind(id)
      .run()
    await db
      .prepare(
        "UPDATE inquiry_entries SET snapshot_json = json_replace(snapshot_json, '$.body', NULL) WHERE json_extract(snapshot_json, '$.inquiry_id') = ?",
      )
      .bind(id)
      .run()
  }
  const rows = async () =>
    Object.fromEntries(
      await Promise.all(
        ["inquiry_revisions", "inquiry_entries", "inquiry_link_revisions", "inquiry_erasures"].map(
          async (table) => [
            table,
            (await db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all()).results,
          ],
        ),
      ),
    ) as Record<string, Json[]>

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()

  const open = inquiryOf()
  const erased = inquiryOf()
  const known = inquiryOf({ requester: { type: "person", person_id: person, contact_id: null } })
  const note = entryOf(open.id)
  await insert("inquiry_revisions", open)
  await insert("inquiry_entries", note)
  await insert("inquiry_entries", entryOf(open.id, { corrects_id: note.id, body: "Shipped." }))
  await insert("inquiry_link_revisions", linkOf(open.id))
  await insert("inquiry_revisions", { ...open, expected_revision: 1, status: "in_progress" })
  await insert("inquiry_revisions", erased)
  await insert("inquiry_entries", entryOf(erased.id, { kind: "response", channel: "phone" }))
  await insert("inquiry_revisions", { ...erased, expected_revision: 1, status: "closed" })
  await erase(erased.id, ERASED.before)
  await insert("inquiry_revisions", known)
  const triggers = async () =>
    (
      await db
        .prepare(
          "SELECT tbl_name, name FROM sqlite_master WHERE type = 'trigger' AND tbl_name LIKE 'inquiry_%' ORDER BY name",
        )
        .all()
    ).results
  const before = { rows: await rows(), triggers: await triggers() }

  await execSql(db, read(intake))
  return { db, insert, erase, rows, triggers, before, open, erased, known, note }
}

test("問い合わせと経過の行を消去した版まで変えずに残し、内容と理由の無い版と分けた相手の項目を受け付ける", async () => {
  const { db, insert, rows, before, open } = await prepare()
  expect(before.rows.inquiry_revisions).toHaveLength(5)
  expect(before.rows.inquiry_entries).toHaveLength(3)
  expect(await rows()).toEqual(before.rows)
  expect(
    (await db.prepare("SELECT name FROM sqlite_master WHERE name LIKE '_stage_%'").all()).results,
  ).toEqual([])

  // 分けた項目を null で持つ版は、前からある版と同じ相手とみなす。
  const split = { ...requester, organization_name: null, title: null, email: null, phone: null }
  const next = { ...open, expected_revision: 2, status: "closed", reason: undefined }
  await expect(
    insert("inquiry_revisions", { ...next, requester: { ...split, email: "you@example.com" } }),
  ).rejects.toThrow(/inquiry_content_fixed/)
  await insert("inquiry_revisions", { ...next, requester: split })

  await insert("inquiry_revisions", inquiryOf({ body: "", reason: undefined }))
  for (const known of [
    { name: "Alex" },
    { organization_name: "Example" },
    { email: "you@example.com" },
    { phone: "03-0000-0000" },
  ]) {
    await insert(
      "inquiry_revisions",
      inquiryOf({ requester: { ...split, name: null, ...known }, subject: "a".repeat(1000) }),
    )
  }
  await expect(
    insert("inquiry_revisions", inquiryOf({ requester: { ...split, name: null } })),
  ).rejects.toThrow(/inquiry_text_required/)
  for (const extra of [{ body: null }, { subject: null }, { reason: null }]) {
    await expect(insert("inquiry_revisions", inquiryOf(extra))).rejects.toThrow(
      /inquiry_text_required/,
    )
  }
  for (const extra of [{ subject: "a".repeat(1001) }, { reason: "" }, { reason: 1 }]) {
    await expect(insert("inquiry_revisions", inquiryOf(extra))).rejects.toThrow(
      /CHECK constraint failed/,
    )
  }
})

test("版と経過の追記だけ、状態の遷移、訂正の一意、消去した問い合わせを守るtriggerが残る", async () => {
  const { db, insert, erase, triggers, before, open, erased, known, note } = await prepare()
  expect(await triggers()).toEqual(before.triggers)

  const next = { ...open, expected_revision: 2, status: "in_progress" }
  await expect(insert("inquiry_revisions", { ...next, expected_revision: 3 })).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await expect(insert("inquiry_revisions", inquiryOf({ status: "closed" }))).rejects.toThrow(
    /inquiry_status_invalid/,
  )
  await expect(insert("inquiry_revisions", { ...next, status: "reopened" })).rejects.toThrow(
    /inquiry_transition_invalid/,
  )
  await expect(insert("inquiry_revisions", { ...next, body: "Edited" })).rejects.toThrow(
    /inquiry_content_fixed/,
  )
  await expect(
    insert("inquiry_revisions", { ...erased, expected_revision: 2, status: "reopened" }),
  ).rejects.toThrow(/catalog_revision_conflict/)

  for (const table of ["inquiry_revisions", "inquiry_entries"]) {
    await expect(db.prepare(`UPDATE ${table} SET request_id = 'changed'`).run()).rejects.toThrow(
      /catalog_revision_immutable/,
    )
    await expect(db.prepare(`DELETE FROM ${table}`).run()).rejects.toThrow(
      /catalog_revision_retained/,
    )
  }

  await insert("inquiry_entries", entryOf(open.id, { body: "a".repeat(20_001) }))
  await expect(insert("inquiry_entries", entryOf(open.id, { body: "" }))).rejects.toThrow(
    /CHECK constraint failed/,
  )
  await expect(
    insert("inquiry_entries", entryOf(open.id, { corrects_id: note.id })),
  ).rejects.toThrow(/inquiry_entry_correction_invalid/)
  await expect(insert("inquiry_entries", entryOf(erased.id))).rejects.toThrow(/inquiry_closed/)
  await expect(insert("inquiry_link_revisions", linkOf(known.id))).rejects.toThrow(
    /inquiry_requester_not_unknown/,
  )

  // 前からある版も、分けた項目を消す文で消去できる。
  await erase(open.id, ERASED.after)
  const left = await db
    .prepare("SELECT snapshot_json FROM inquiry_revisions WHERE record_id = ? AND revision = 1")
    .bind(open.id)
    .first<{ snapshot_json: string }>()
  expect(JSON.parse(left!.snapshot_json)).toEqual({
    ...open,
    subject: null,
    body: null,
    reason: null,
    requester: { ...requester, name: null, address: null },
  })
})

test("リードと商談を指せるようにする移行も行を変えず、終了した問い合わせに終了のまま版を足せる", async () => {
  const { db, insert, rows, triggers, open, erased } = await prepare()
  const closed = { ...open, expected_revision: 2, status: "closed" }
  await insert("inquiry_revisions", closed)
  const linked = {
    ...closed,
    expected_revision: 3,
    lead_id: crypto.randomUUID(),
    opportunity_id: crypto.randomUUID(),
  }
  await expect(insert("inquiry_revisions", linked)).rejects.toThrow(/inquiry_transition_invalid/)
  const before = { rows: await rows(), triggers: await triggers() }

  await execSql(db, read(references))
  expect({ rows: await rows(), triggers: await triggers() }).toEqual(before)

  await insert("inquiry_revisions", linked)
  const found = await db
    .prepare(
      "SELECT record_id, revision FROM inquiry_revisions WHERE json_extract(snapshot_json, '$.lead_id') = ? AND json_extract(snapshot_json, '$.opportunity_id') = ?",
    )
    .bind(linked.lead_id, linked.opportunity_id)
    .all()
  expect(found.results).toEqual([{ record_id: open.id, revision: 4 }])
  await expect(
    insert("inquiry_revisions", { ...linked, expected_revision: 4, status: "in_progress" }),
  ).rejects.toThrow(/inquiry_transition_invalid/)
  await insert("inquiry_revisions", { ...linked, expected_revision: 4, status: "reopened" })
  await expect(
    insert("inquiry_revisions", { ...erased, expected_revision: 2, status: "closed" }),
  ).rejects.toThrow(/catalog_revision_conflict/)
})
