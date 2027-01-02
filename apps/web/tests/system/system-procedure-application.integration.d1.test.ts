import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import { ConflictError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { describe, expect, test } from "vitest"
import { PublishSystemProcedure } from "@open-base/core/approval/workflow/application/publish-system-procedure"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"

async function createFixture(): Promise<{
  database: D1Database
  repository: SystemProcedureRepository
}> {
  const database = await createLocalD1Database()
  await database
    .prepare(
      `INSERT INTO system_accounts
         (id, status, token_version, created_at, updated_at)
       VALUES ('3ba00d8d-82f5-498d-b03a-bf4f72a88a4d', 'active', 0, 100, 100)`,
    )
    .run()

  return {
    database,
    repository: new SystemProcedureRepository(createContext(database)),
  }
}

describe("System procedure application", () => {
  test("初版と次版を公開し、現在版だけを読む", async () => {
    const fixture = await createFixture()
    const publish = new PublishSystemProcedure(createContext(fixture.database), {
      systemProcedureRepository: fixture.repository,
    })
    const first = await publish.execute({
      key: "change",
      expectedRevision: 0,
      title: "Change",
      category: "operation",
      description: null,
      inputSchema: { type: "object" },
      decisionPolicy: { steps: [] },
      completionOperationKey: null,
      createdByAccountId: new AccountIdValue({ value: "3ba00d8d-82f5-498d-b03a-bf4f72a88a4d" })
        .value,
      createdAt: new Date(100),
    })
    const second = await publish.execute({
      key: "change",
      expectedRevision: 1,
      title: "Change v2",
      category: "operation",
      description: "safe",
      inputSchema: { required: ["reason"], type: "object" },
      decisionPolicy: { steps: [{ key: "review" }] },
      completionOperationKey: "apply-change",
      createdByAccountId: new AccountIdValue({ value: "3ba00d8d-82f5-498d-b03a-bf4f72a88a4d" })
        .value,
      createdAt: new Date(110),
    })

    expect(first).not.toBeInstanceOf(Error)
    expect(second).not.toBeInstanceOf(Error)
    expect(
      await fixture.repository.findNumber(new ProcedureKeyValue({ value: "change" }).value),
    ).toBe(1)
    const current = await fixture.repository.find(new ProcedureKeyValue({ value: "change" }).value)
    expect(current).toMatchObject({ revision: 2, title: "Change v2" })
    expect(
      await fixture.database
        .prepare("SELECT count(*) AS count FROM system_procedure_definition_revisions")
        .first<number>("count"),
    ).toBe(2)
  })

  test("同じexpected revisionの並行公開は一方だけを受理する", async () => {
    const fixture = await createFixture()
    const publish = new PublishSystemProcedure(createContext(fixture.database), {
      systemProcedureRepository: fixture.repository,
    })
    const initial = await publish.execute({
      key: "change",
      expectedRevision: 0,
      title: "Change",
      category: "operation",
      description: null,
      inputSchema: {},
      decisionPolicy: {},
      completionOperationKey: null,
      createdByAccountId: new AccountIdValue({ value: "3ba00d8d-82f5-498d-b03a-bf4f72a88a4d" })
        .value,
      createdAt: new Date(100),
    })
    if (initial instanceof Error) {
      throw initial
    }

    const results = await Promise.all([
      publish.execute({
        key: "change",
        expectedRevision: 1,
        title: "Left",
        category: "operation",
        description: null,
        inputSchema: {},
        decisionPolicy: {},
        completionOperationKey: null,
        createdByAccountId: new AccountIdValue({ value: "3ba00d8d-82f5-498d-b03a-bf4f72a88a4d" })
          .value,
        createdAt: new Date(110),
      }),
      publish.execute({
        key: "change",
        expectedRevision: 1,
        title: "Right",
        category: "operation",
        description: null,
        inputSchema: {},
        decisionPolicy: {},
        completionOperationKey: null,
        createdByAccountId: new AccountIdValue({ value: "3ba00d8d-82f5-498d-b03a-bf4f72a88a4d" })
          .value,
        createdAt: new Date(111),
      }),
    ])

    const rejected = results.filter((result) => result instanceof Error)
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toBeInstanceOf(ConflictError)
    expect(rejected[0]).toMatchObject({ code: "revision_conflict" })
    expect(results.filter((result) => !(result instanceof Error))).toHaveLength(1)
    expect(
      await fixture.database
        .prepare("SELECT count(*) AS count FROM system_procedure_definition_revisions")
        .first<number>("count"),
    ).toBe(2)
  })

  test("retire後は一覧と新規提案から除外する", async () => {
    const fixture = await createFixture()
    const publish = new PublishSystemProcedure(createContext(fixture.database), {
      systemProcedureRepository: fixture.repository,
    })
    const definition = await publish.execute({
      key: "change",
      expectedRevision: 0,
      title: "Change",
      category: "operation",
      description: null,
      inputSchema: {},
      decisionPolicy: {},
      completionOperationKey: null,
      createdByAccountId: new AccountIdValue({ value: "3ba00d8d-82f5-498d-b03a-bf4f72a88a4d" })
        .value,
      createdAt: new Date(100),
    })
    if (definition instanceof Error) {
      throw definition
    }
    const retired = await fixture.repository.retire({
      key: definition.key,
      expectedRevision: 1,
      retiredAt: new Date(120),
    })

    expect(retired).toBe(true)
    expect(await fixture.repository.find(definition.key)).toBeNull()
    expect(
      await fixture.repository.findMany({
        category: null,
        limit: 10,
        offset: 0,
      }),
    ).toEqual({ definitions: [], total: 0 })
  })
})
