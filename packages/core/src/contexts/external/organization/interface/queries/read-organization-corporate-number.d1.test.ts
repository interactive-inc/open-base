import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadOrganizationCorporateNumber } from "@open-base/core/external/organization/interface/queries/read-organization-corporate-number"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

test("組織の最新の版で法人番号を読む", async () => {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const organizationId = crypto.randomUUID()

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const record = (revision: number, corporateNumber: string | null) =>
    db
      .prepare(
        "INSERT INTO organization_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        organizationId,
        revision,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-04-01T00:00:00.000Z",
        JSON.stringify({
          id: organizationId,
          expected_revision: revision - 1,
          name: "Example",
          status: "active",
          corporate_number: corporateNumber,
        }),
      )
      .run()

  const read = new ReadOrganizationCorporateNumber(
    withRevisionAccess(createContext(db), {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2026-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    }),
  )

  expect(await read.execute({ id: organizationId })).toBeNull()

  await record(1, "9999999999990")
  await record(2, "8000000000001")
  expect(await read.execute({ id: organizationId })).toEqual({ corporate_number: "8000000000001" })

  await record(3, null)
  expect(await read.execute({ id: organizationId })).toEqual({ corporate_number: null })
})
