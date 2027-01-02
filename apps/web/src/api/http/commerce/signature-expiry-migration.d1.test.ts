import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordSignature } from "@open-base/core/contract/signature/application/record-signature"
import { SignatureRepository } from "@open-base/core/contract/signature/infrastructure/repositories/signature.repository"
import {
  completedAfter,
  sentAfter,
  signatureOf,
} from "@open-base/core/contract/signature/test/signature.test-support"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_signature_expiry.sql"))
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

test("前からある署名の記録の行を変えず、期限も取引の検索項目も無い記録として読め、再送と追記ができる", async () => {
  const db = await createLocalD1Database({ schema: names.slice(0, target).map(read).join("\n") })
  const account = crypto.randomUUID()
  const [draft, waiting] = [signatureOf(), signatureOf()]
  const sent = sentAfter(waiting)
  const key = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  await db.batch(
    [draft, waiting, sent].map((version) =>
      db
        .prepare(
          "INSERT INTO signature_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
        )
        .bind(
          version.id,
          version.expected_revision + 1,
          account,
          crypto.randomUUID(),
          version === sent ? key : crypto.randomUUID(),
          "2027-04-01T00:00:00.000Z",
          JSON.stringify(version),
        ),
    ),
  )
  const rows = async () =>
    (await db.prepare("SELECT * FROM signature_revisions ORDER BY rowid").all()).results
  const before = await rows()
  await execSql(db, names.slice(target).map(read).join("\n"))
  expect(before).toHaveLength(3)
  expect(await rows()).toEqual(before)

  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: account,
    requestId: crypto.randomUUID(),
    now: new Date("2027-04-10T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const signatureRepository = new SignatureRepository(context)
  const record = new RecordSignature(context, { signatureRepository })
  const answers = {
    today: "2027-04-10",
    isSubjectKnown: true,
    isSubjectCancelled: false,
    areContactsKnown: true,
  }
  const page = { history: false, offset: 0, limit: 50 }
  expect(await signatureRepository.list({ ...page, status: "sent" })).toMatchObject([
    { id: waiting.id, expires_on: null, transaction: null },
  ])
  expect(await signatureRepository.list({ ...page, expires_by: "2099-12-31" })).toEqual([])
  expect(await record.execute({ ...sent, ...answers, key })).toEqual({
    id: waiting.id,
    revision: 2,
  })
  expect(
    await signatureRepository.list({ ...page, transaction_status: "unrecorded" }),
  ).toHaveLength(2)
  expect(await signatureRepository.list({ ...page, transaction_status: "unpriced" })).toEqual([])
  const transaction = {
    on: "2027-04-03",
    counterparty_name: "Supplier",
    currency: null,
    amount_minor: null,
  }
  for (const version of [
    { ...completedAfter(sent), transaction },
    { ...draft, expected_revision: 1, expires_on: "2027-04-30" },
  ]) {
    expect(
      await record.execute({ ...version, ...answers, key: crypto.randomUUID() }),
    ).toMatchObject({ id: version.id })
  }
  expect(await signatureRepository.list({ ...page, expires_by: "2099-12-31" })).toMatchObject([
    { id: draft.id, revision: 2, expires_on: "2027-04-30" },
  ])
  expect(
    await signatureRepository.list({
      ...page,
      transaction_status: "unpriced",
      counterparty_name: "Supplier",
    }),
  ).toMatchObject([{ id: waiting.id, revision: 3, transaction }])
  expect(
    await signatureRepository.list({ ...page, transaction_status: "unrecorded" }),
  ).toMatchObject([{ id: draft.id, revision: 2, transaction: null }])
  expect((await rows()).slice(0, 3)).toEqual(before)
})
