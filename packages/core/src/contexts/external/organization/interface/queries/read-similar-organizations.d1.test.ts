import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { ReadSimilarOrganizations } from "@open-base/core/external/organization/interface/queries/read-similar-organizations"
import { organizationOf } from "@open-base/core/external/organization/test/organization.test-support"

/** 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: db.batch.bind(db),
    }),
    {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )

  const save = async (extra: Parameters<typeof organizationOf>[0]) => {
    const version = new OrganizationChangeValue(
      organizationOf({ id: crypto.randomUUID(), aliases: [], corporate_number: null, ...extra }),
    )
    const saved = await new OrganizationRepository(context).save(
      new OrganizationEntity({ version }),
      crypto.randomUUID(),
    )
    expect(saved).toEqual({ id: version.id, revision: version.revision })
    return version.id
  }

  const similar = (name: string, corporateNumber: string | null = null) =>
    new ReadSimilarOrganizations(context).execute({ name, corporateNumber })

  return { db, issued, save, similar }
}

test("名称か別名の全体か法人番号が同じ組織を、空白と大文字と小文字の違いを無視して全て返す", async () => {
  const { save, similar } = await setup()
  const named = await save({ name: "Example Trading", corporate_number: "9999999999990" })
  const aliased = await save({ name: "Sample Works", aliases: ["Other", "EXAMPLE　trading"] })
  const inactive = await save({ name: "ExampleTrading", status: "inactive" })
  const japanese = await save({ name: "株式会社　例" })
  await save({ name: "Example Trading Holdings" })

  expect(await similar("example trading")).toEqual([named, aliased, inactive].toSorted())
  expect(await similar("株式会社例")).toEqual([japanese])
  expect(await similar("Trading")).toEqual([])
  expect(await similar("Unknown", "9999999999990")).toEqual([named])
  expect(await similar("Unknown", "8000000000001")).toEqual([])
})

test("最新の版の名称、別名、法人番号だけで比べる", async () => {
  const { save, similar } = await setup()
  const id = await save({ name: "Old Name", aliases: ["Alias"], corporate_number: "9999999999990" })
  await save({ id, expected_revision: 1, name: "New Name" })

  expect(await similar("Old Name")).toEqual([])
  expect(await similar("Alias", "9999999999990")).toEqual([])
  expect(await similar("New Name")).toEqual([id])
})

test("版の本文を読まず、名前の索引を一度だけ通して選ぶ", async () => {
  const { db, issued, similar } = await setup()
  await similar("Example", "9999999999990")

  const query = issued.at(-1)!
  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${query}`)
    .bind(...Array.from(query.matchAll(/\?/g), () => "x"))
    .all<{ detail: string }>()
  const steps = plan.results.map((step) => step.detail)

  expect(steps.filter((step) => /^(SCAN|SEARCH) (matched|head)/.test(step))).toEqual([
    "SCAN matched USING INDEX organization_search",
    expect.stringContaining("SEARCH head USING"),
  ])
  expect(steps).not.toContain("USE TEMP B-TREE FOR ORDER BY")
})
