import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { expect, test } from "vitest"
import { RegisterOrganization } from "@open-base/core/external/organization/application/register-organization"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

const former = { kind: "crm", id: "A-1" }
const qualified = { kind: "crm.region_account", id: "A-1" }

async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId,
    requestId: crypto.randomUUID(),
    now: new Date("2026-04-01T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const organizationsRepository = new OrganizationRepository(context)
  const registerOrganization = new RegisterOrganization(context, {
    organizationsRepository,
    registrationsRepository: new OrganizationRegistrationRepository(context),
  })
  const linksOf = async (id: string) =>
    (await organizationsRepository.load(id, crypto.randomUUID())).latest?.version.links
  return { registerOrganization, linksOf }
}

test("種類の付け方を変えた後も、照合だけに使う前の種類で組織を見つけ、新しい種類だけを足す", async () => {
  const { registerOrganization, linksOf } = await setup()
  const created = await registerOrganization.execute({
    name: "Example Holdings",
    links: [former],
    key: crypto.randomUUID(),
  })
  if (created instanceof Error) {
    throw created
  }

  const key = crypto.randomUUID()
  const command = { name: "Example Holdings", links: [qualified], matchLinks: [former], key }
  const updated = { id: created.id, revision: 2, outcome: "updated" }
  expect(await registerOrganization.execute(command)).toEqual(updated)
  expect(await linksOf(created.id)).toEqual([former, qualified])
  // 同じ冪等キーの再送は、照合だけに使う外部リンクを省いても同じ結果を返す。
  expect(
    await registerOrganization.execute({ name: "Example Holdings", links: [qualified], key }),
  ).toEqual(updated)
})

test("照合だけに使う外部リンクは、作る組織に足さず、別の組織に当たれば選ばない", async () => {
  const { registerOrganization, linksOf } = await setup()
  const created = await registerOrganization.execute({
    name: "Example Holdings",
    links: [qualified],
    matchLinks: [former],
    key: crypto.randomUUID(),
  })
  if (created instanceof Error) {
    throw created
  }
  expect(created.outcome).toBe("created")
  expect(await linksOf(created.id)).toEqual([qualified])

  // 前の種類の外部リンクは誰も持たないので、別の組織として登録できる。
  const other = await registerOrganization.execute({
    name: "Other Holdings",
    links: [former],
    key: crypto.randomUUID(),
  })
  if (other instanceof Error) {
    throw other
  }
  expect(other).toMatchObject({ revision: 1, outcome: "created" })

  const ambiguous = await registerOrganization.execute({
    name: "Example Holdings",
    links: [qualified],
    matchLinks: [former],
    key: crypto.randomUUID(),
  })
  expect(ambiguous).toMatchObject({
    code: "organization_ambiguous",
    organizationIds: [created.id, other.id].toSorted(),
  })
})
