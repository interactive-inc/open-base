import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordOpportunity } from "@open-base/core/commerce/opportunity/application/record-opportunity"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_opportunity_lead_and_campaign.sql"))
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")

test("前からある商談の行を変えず、後から足した項目の無い、取り消していない商談として読め、再送が通り、リードを指す版を足せる", async () => {
  const db = await createLocalD1Database({ schema: names.slice(0, target).map(read).join("\n") })
  const account = crypto.randomUUID()
  const stage = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "First meeting",
    outcome: "open",
    probability: 10,
    position: 1,
    status: "active",
  }
  const deal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example",
    customer_id: null,
    stage_id: stage.id,
    close_on: null,
    amount_yen: 1000,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
  }
  const renamed = { ...deal, expected_revision: 1, name: "Renamed", reason: "Typo" }
  const key = crypto.randomUUID()
  const insert = (table: string, snapshot: typeof stage | typeof deal, sent: string) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        snapshot.id,
        snapshot.expected_revision + 1,
        account,
        crypto.randomUUID(),
        sent,
        "2027-04-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(account),
    insert("opportunity_stage_revisions", stage, crypto.randomUUID()),
    insert("opportunity_catalog_revisions", deal, crypto.randomUUID()),
    insert("opportunity_catalog_revisions", renamed, key),
  ])
  const rows = async () =>
    (await db.prepare("SELECT * FROM opportunity_catalog_revisions ORDER BY revision").all())
      .results
  const before = await rows()
  await execSql(db, names.slice(target).map(read).join("\n"))
  expect(before).toHaveLength(2)
  expect(await rows()).toEqual(before)

  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: account,
    requestId: crypto.randomUUID(),
    now: new Date("2027-07-01T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const opportunityRepository = new OpportunityRepository(context)
  const opportunityStageRepository = new OpportunityStageRepository(context)
  const record = new RecordOpportunity(context, {
    opportunityRepository,
    opportunityStageRepository,
  })
  const answers = {
    today: "2027-07-01",
    isCustomerActive: false,
    isOwnerActive: false,
    isOrganizationUnitActive: false,
    areStakeholdersKnown: true,
    isLeadKnown: true,
    isCampaignKnown: true,
  }
  expect((await opportunityRepository.load(deal.id, key)).latest?.version).toMatchObject({
    name: "Renamed",
    lead_id: null,
    campaign_id: null,
    opened_on: null,
    description: null,
    status: "active",
  })
  expect(await record.execute({ ...renamed, ...answers, key })).toEqual({
    id: deal.id,
    revision: 2,
  })
  const lead_id = crypto.randomUUID()
  expect(
    await record.execute({
      ...deal,
      ...answers,
      expected_revision: 2,
      lead_id,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: deal.id, revision: 3 })
  expect((await rows()).slice(0, 2)).toEqual(before)
  expect(
    await opportunityRepository.list({ history: false, offset: 0, limit: 50, lead_id }),
  ).toMatchObject([
    { id: deal.id, revision: 3, lead_id, campaign_id: null, opened_on: null, status: "active" },
  ])
})
