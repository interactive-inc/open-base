import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { ReadCompanyResourceRevisions } from "@open-base/core/company/revision/interface/queries/read-company-resource-revisions"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadSystemPrincipal } from "@open-base/core/access/identity/interface/queries/read-system-principal"
import { ReadSystemIdentityByEmail } from "@open-base/core/access/identity/interface/queries/read-system-identity-by-email"
import { SystemProvisionedIdentities } from "@open-base/core/access/identity/interface/queries/system-provisioned-identities"
import { countLocalD1Queries } from "@tests/system/count-local-d1-queries.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createExternalIdentityImportTestContext } from "@tests/company/external-identity-import.test-support"
import { interceptWriteBatch } from "@tests/system/intercept-write-batch.test-support"
import { expect, test, vi } from "vitest"

type Input = Awaited<ReturnType<typeof createExternalIdentityImportTestContext>>["input"]

function employees(input: Input, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...input.identities[0]!,
    subject: `subject-${index}`,
    name: `Person ${index}`,
    email: `person-${index}@example.com`,
  }))
}

async function measuredImport() {
  const database = await createLocalD1Database()
  const counted = countLocalD1Queries(database)
  const c = await createExternalIdentityImportTestContext("oidc", counted.database)
  const measure = async (
    revision: number,
    identities: Input["identities"],
    outcome: "updated" | "created",
  ) => {
    counted.reset()
    let reads = -1
    const write = interceptWriteBatch(database, async (statements, batch) => {
      // 保存のバッチには各人の認可再検査と監査が必ず含まれるので、その手前までの実行数を比べる。
      reads = counted.count() - statements.length
      return batch(statements)
    })
    try {
      expect(
        await c.application.execute({
          ...c.input,
          commandId: `import:batch:${revision}`,
          expectedRevision: c.input.expectedRevision + revision,
          identities,
        }),
      ).toMatchObject({ kind: "applied", summary: { [outcome]: identities.length } })
      expect(reads).toBeGreaterThan(0)
      return reads
    } finally {
      write.mockRestore()
    }
  }
  return { ...c, measure }
}

test("一人と複数人の更新で保存前の照会数が変わらず、入力順が違っても本人の版を直す", async () => {
  const c = await measuredImport()
  const identities = employees(c.input, 4)
  expect(await c.application.execute({ ...c.input, identities })).toMatchObject({
    kind: "applied",
    summary: { created: 4 },
  })

  const update = (count: number) =>
    identities
      .slice(0, count)
      .reverse()
      .map((entry) => ({
        ...entry,
        name: `${entry.name} v${count}`,
        sourceRevision: count + 1,
      }))
  const one = await c.measure(1, update(1), "updated")
  expect(await c.measure(2, update(4), "updated")).toBe(one)
  const people = await c.database
    .prepare("SELECT email, name FROM company_employees ORDER BY email")
    .all()
  expect(people.results).toEqual(
    identities.map((entry) => ({ email: entry.email, name: `${entry.name} v4` })),
  )
})

test("複数人の失敗は入力順で返し、同じ外部版は未来の入社でも飛ばせる", async () => {
  const c = await createExternalIdentityImportTestContext()
  const identities = employees(c.input, 2)
  const future = {
    ...identities[1]!,
    newEmployee: { hireDate: "2099-01-01", employmentType: "FULL_TIME" as const },
  }
  const first = identities[0]!
  expect((await c.application.execute({ ...c.input, identities: [first, future] })).kind).toBe(
    "applied",
  )
  const request = {
    ...c.input,
    commandId: "import:again",
    expectedRevision: c.input.expectedRevision + 1,
  }
  const stale = { ...first, name: "Changed" }
  const unbound = { ...future, sourceRevision: 2 }
  expect(await c.application.execute({ ...request, identities: [unbound, stale] })).toEqual({
    kind: "conflict",
    reason: "unbound_workforce",
  })
  expect(await c.application.execute({ ...request, identities: [stale, unbound] })).toEqual({
    kind: "conflict",
    reason: "source_revision",
  })
  expect(
    await c.application.execute({
      ...request,
      identities: [future, { ...stale, sourceRevision: 2 }],
    }),
  ).toMatchObject({
    kind: "applied",
    summary: { updated: 1, skipped: 1 },
  })
})

test("同じ初期ロールの社員を増やしてもメールとロールはまとめて照会する", async () => {
  const c = await measuredImport()
  const identities = employees(c.input, 5)
  const one = await c.measure(0, identities.slice(0, 1), "created")
  expect(await c.measure(1, identities.slice(1), "created")).toBe(one)
})

test("対象が空のとき社員・人物の全件照会へ進まず、一括照会も文を発行しない", async () => {
  const counted = countLocalD1Queries(await createLocalD1Database())
  const c = await createExternalIdentityImportTestContext("oidc", counted.database)
  const resources = vi.spyOn(ReadCompanyResources.prototype, "findMany")
  try {
    expect((await c.application.execute(c.input)).kind).toBe("applied")
    const first = c.input.identities[0]!
    const request = {
      ...c.input,
      commandId: "import:wrong-owner",
      expectedRevision: c.input.expectedRevision + 1,
    }
    expect(
      await c.application.execute({
        ...request,
        identities: [{ ...first, accountId: c.actor.accountId, sourceRevision: 2 }],
      }),
    ).toEqual({ kind: "conflict", reason: "identity_owner" })
    expect(resources).not.toHaveBeenCalled()
  } finally {
    resources.mockRestore()
  }

  const context = createContext(counted.database)
  const identities = new SystemProvisionedIdentities(context)
  const emails = new ReadSystemIdentityByEmail(context)
  const first = c.input.identities[0]!
  const existing = await identities.find("oidc", first.subject)
  const email = await emails.execute({ email: first.email.toUpperCase() })
  expect(existing).toMatchObject({ email: first.email })
  expect(email).toMatchObject({ accountId: expect.any(String), identityId: expect.any(String) })
  expect(existing).toMatchObject(email!)

  counted.reset()
  const query = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "person",
    ids: [],
  } as const
  expect(await new ReadCompanyResources(context).latestRevisions(query)).toEqual(new Map())
  expect(await new ReadCompanyResourceRevisions(context).listVersions(query)).toEqual([])
  expect(await identities.findMany("oidc", [])).toEqual(new Map())
  expect(await emails.findMany([])).toEqual(new Map())
  expect(await new ReadSystemPrincipal(context).nonHumanAccountIds([])).toEqual(new Set())
  expect(counted.count()).toBe(0)
})
