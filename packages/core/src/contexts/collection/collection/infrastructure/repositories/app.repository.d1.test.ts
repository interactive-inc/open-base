import {
  UnavailableError,
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { CompileRecordSearch } from "@open-base/core/collection/collection/interface/queries/compile-record-search"
import { InspectApplication } from "@open-base/core/collection/collection/interface/queries/inspect-app"
import { countLocalD1Queries } from "@tests/system/count-local-d1-queries.test-support"
import { SearchRecords } from "@open-base/core/collection/collection/interface/queries/search-records"
import { test, expect } from "vitest"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { AppRepository } from "@open-base/core/collection/collection/infrastructure/repositories/app.repository"
import type { AppWriteAccess } from "@open-base/core/collection/collection/infrastructure/repositories/app-write-access"
import { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import { ChangeApp } from "@open-base/core/collection/collection/application/change-app"

type SearchQuery = Parameters<SearchRecords["execute"]>[0]["query"]

/** 入口が埋める既定の値で、省いた項目を補う。 */
function searchQuery(
  query: Pick<SearchQuery, "appId" | "collectionId"> & Partial<SearchQuery>,
): SearchQuery {
  return { state: "active", filters: [], limit: 50, offset: 0, ...query }
}

type FieldTerms = {
  id: string
  label: string
  kind: string
  visibility: string
  required: boolean
  target?: string
  unique?: string
}

function recordDisclosure(database: D1Database) {
  return (disclosure: unknown) => [
    database
      .prepare("INSERT INTO test_disclosures(payload) VALUES(?)")
      .bind(JSON.stringify(disclosure)),
  ]
}

async function setup() {
  const database = await createLocalD1Database()
  await database.prepare("CREATE TABLE test_disclosures(payload TEXT NOT NULL)").run()
  const actor = {
    channel: "api",
    organizationId: crypto.randomUUID(),
    accountId: crypto.randomUUID(),
    employeeId: null,
    credentialId: null,
    principalId: null,
    canManage: true,
    canDesign: true,
    canPublish: true,
    canWrite: true,
  }
  await database.batch([
    database
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
      )
      .bind(actor.accountId),
    database
      .prepare(
        "INSERT INTO company_organizations(id,revision,created_at,updated_at) VALUES (?,0,0,0)",
      )
      .bind(actor.organizationId),
  ])
  const execution = createContext(database)
  const repository = new AppRepository(execution)
  const service = new ChangeApp(execution, {
    appRepository: repository,
  })
  const access: AppWriteAccess = {
    actor,
    guards: [],
    audit: (change) => recordDisclosure(database)({ sequence: change.sequence }),
    auditRead: (_target, _view, metadata) => recordDisclosure(database)(metadata),
    canReferenceEmployees: async () => false,
  }

  type Command = Parameters<typeof service.execute>[0]
  type Operation<T> = T extends Command
    ? Omit<T, "appId" | "commandId" | "reason" | "access" | "now">
    : never
  const execute = (commandId: string, input: Operation<Command>) =>
    service.execute({ appId: "library", reason: "test", commandId, access, now: 100, ...input })
  const definition: {
    id: string
    label: string
    collections: { id: string; label: string; access: string; fields: FieldTerms[] }[]
  } = {
    id: "library",
    label: "図書",
    collections: [
      {
        id: "books",
        label: "蔵書",
        access: "members",
        fields: [
          { id: "title", label: "書名", kind: "text", visibility: "members", required: true },
        ],
      },
      {
        id: "loans",
        label: "貸出",
        access: "managers",
        fields: [
          {
            id: "book",
            label: "蔵書",
            kind: "record",
            target: "books",
            visibility: "managers",
            required: true,
            unique: "active",
          },
        ],
      },
    ],
  }
  return { database, actor, execute, definition }
}
test("同時貸出と再送は一件だけ確定し、古い返却で新しい占有を解除しない", async () => {
  const { database, execute, definition } = await setup()
  expect(await execute("draft", { action: "draft", definition, expectedVersion: 0 })).toMatchObject(
    { sequence: 1 },
  )
  expect(
    await execute("publish", { action: "publish", version: 1, expectedPublishedVersion: 0 }),
  ).toMatchObject({ sequence: 2 })
  expect(
    await execute("book", {
      action: "create",
      version: 1,
      collectionId: "books",
      recordId: "b1",
      values: { title: "Book" },
    }),
  ).toMatchObject({ sequence: 3 })
  const loan = (id: string) =>
    execute(id, {
      action: "create",
      version: 1,
      collectionId: "loans",
      recordId: id,
      values: { book: "b1" },
    })
  const results = await Promise.all([loan("a"), loan("b")])
  expect(results.filter((r) => r instanceof ConflictError && r.code === "conflict")).toHaveLength(1)
  const first = results[0] instanceof ConflictError ? "b" : "a"
  expect(await loan(first)).toMatchObject({ sequence: 4, replayed: true })
  expect(
    await execute("retire", {
      action: "void",
      version: 1,
      collectionId: "books",
      recordId: "b1",
      revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "conflict" })
  expect(await loan("third")).toMatchObject({ constructor: ConflictError, code: "conflict" })
  const close = () =>
    execute("close", {
      action: "close",
      version: 1,
      collectionId: "loans",
      recordId: first,
      revision: 1,
    })
  expect(await close()).toMatchObject({ sequence: 5 })
  expect(await loan("next")).toMatchObject({ sequence: 6 })
  expect(await close()).toMatchObject({ sequence: 5, replayed: true })
  expect(await loan("another")).toMatchObject({ constructor: ConflictError, code: "conflict" })
  expect(await database.prepare("SELECT count(*) FROM collection_events").first("count(*)")).toBe(6)
}, 30000)

test("既存の蔵書を残して出版社を追加し、検索と非公開列の制限を適用する", async () => {
  const { database, actor, execute, definition } = await setup()
  const publish = async (version: number) => {
    expect(
      await execute("draft" + version, {
        action: "draft",
        definition,
        expectedVersion: version - 1,
      }),
    ).toMatchObject({ replayed: false })
    return execute("publish" + version, {
      action: "publish",
      version,
      expectedPublishedVersion: version - 1,
    })
  }
  expect(await publish(1)).toMatchObject({ sequence: 2 })
  const create = (
    version: number,
    id: string,
    values: Extract<Parameters<typeof execute>[1], { action: "create" }>["values"],
  ) => execute(id, { action: "create", version, collectionId: "books", recordId: id, values })
  expect(await create(1, "old", { title: "A" })).toMatchObject({ sequence: 3 })
  const fields = definition.collections[0]!.fields
  fields.push(
    { id: "publisher", label: "出版社", kind: "text", visibility: "members", required: false },
    { id: "note", label: "管理用", kind: "text", visibility: "managers", required: false },
  )
  expect(await publish(2)).toMatchObject({ sequence: 5 })
  expect(await create(1, "stale", { title: "C" })).toMatchObject({
    constructor: ConflictError,
    code: "conflict",
  })
  expect(
    await create(2, "new", { title: "B", publisher: "星出版", note: "private" }),
  ).toMatchObject({ sequence: 6 })
  const search = (
    field: string,
    operator: SearchQuery["filters"][number]["operator"],
    value?: string,
  ) =>
    new SearchRecords(createContext(database)).execute({
      actor: { ...actor, canManage: false, employeeId: "employee" },
      guards: [],
      auditSearch: recordDisclosure(database),
      query: searchQuery({
        appId: "library",
        collectionId: "books",
        filters: [{ field, operator, value }],
      }),
    })
  expect(await search("publisher", "missing")).toMatchObject({
    records: [{ recordId: "old", version: 1 }],
  })
  const found = await search("publisher", "contains", "星")
  expect(found).toMatchObject({ records: [{ recordId: "new", values: { publisher: "星出版" } }] })
  expect(JSON.stringify(found)).not.toContain("private")
  expect(await search("note", "eq", "private")).toMatchObject({
    constructor: ForbiddenError,
    code: "forbidden",
  })
  expect(await create(2, "empty", { title: "C", publisher: "" })).toMatchObject({ sequence: 7 })
  expect(await create(2, "invalid", { title: "" })).toMatchObject({
    constructor: UnprocessableError,
    code: "invalid",
  })
  expect(await create(2, "null", { title: "D", publisher: null })).toMatchObject({
    constructor: UnprocessableError,
    code: "invalid",
  })
  expect(
    await execute("clear", {
      action: "correct",
      version: 2,
      collectionId: "books",
      recordId: "new",
      revision: 1,
      values: { publisher: null },
    }),
  ).toMatchObject({ sequence: 8 })
  expect(await search("publisher", "eq", "")).toMatchObject({
    records: [{ recordId: "empty", values: { publisher: "" } }],
  })
  expect(await search("publisher", "missing")).toMatchObject({ records: [{ recordId: "old" }] })
  expect(await search("publisher", "cleared")).toMatchObject({
    records: [{ recordId: "new", values: { title: "B", publisher: null } }],
  })
  expect(await search("note", "cleared")).toMatchObject({
    constructor: ForbiddenError,
    code: "forbidden",
  })
  fields.push({ id: "extra", label: "必須", kind: "text", visibility: "members", required: true })
  expect(await publish(3)).toMatchObject({ constructor: ConflictError, code: "migration_required" })
  expect(await search("publisher", "eq", "星出版")).toMatchObject({ version: 2 })
}, 30000)

test("参照先で絞り込み並べ替えても一件・十件・百件でSQL文数が変わらない", async () => {
  const { database, actor, execute, definition } = await setup()
  await execute("draft", { action: "draft", definition, expectedVersion: 0 })
  await execute("publish", { action: "publish", version: 1, expectedPublishedVersion: 0 })
  const counter = countLocalD1Queries(database)
  let size = 0
  for (const count of [1, 10, 100]) {
    while (size < count) {
      const id = String(++size).padStart(3, "0")
      for (const [collectionId, values] of [
        ["books", { title: "Book " + id }],
        ["loans", { book: id }],
      ] as const) {
        expect(
          await execute(collectionId + id, {
            action: "create",
            collectionId,
            recordId: id,
            version: 1,
            values,
          }),
        ).toMatchObject({ replayed: false })
      }
    }
    counter.reset()
    const page = await new SearchRecords(createContext(counter.database)).execute({
      actor,
      guards: [],
      auditSearch: recordDisclosure(counter.database),
      query: searchQuery({
        appId: "library",
        collectionId: "loans",
        limit: 100,
        references: [{ field: "book", display: "title", contains: "Book", order: "desc" }],
      }),
    })
    if (page instanceof ApplicationError) {
      throw page
    }
    expect(page.records.length).toBe(count)
    expect(page.records[0]?.references).toEqual({
      book: ["Book " + String(count).padStart(3, "0")],
    })
    expect(counter.count()).toBe(4)
    if (count !== 100) {
      continue
    }
    for (const [name, params] of [
      ["id", { collectionId: "books", recordId: "050" }],
      [
        "eq",
        { collectionId: "books", filters: [{ field: "title", operator: "eq", value: "Book 050" }] },
      ],
      [
        "contains",
        {
          collectionId: "books",
          filters: [{ field: "title", operator: "contains", value: "050" }],
        },
      ],
      [
        "references",
        {
          collectionId: "loans",
          references: [{ field: "book", display: "title", contains: "Book", order: "desc" }],
        },
      ],
    ] as const) {
      const prepared = new CompileRecordSearch({ actor }).execute({
        query: searchQuery({ appId: "library", limit: 100, ...params }),
        definition: AppDefinitionValue.restore(JSON.stringify(definition)),
        version: 1,
      })
      if (prepared instanceof ApplicationError) {
        throw prepared
      }
      const { query } = prepared
      const plan = await toD1Statement(database, sql`EXPLAIN QUERY PLAN ${query}`).all<{
        detail: string
      }>()
      const steps = plan.results.map((row) => row.detail)
      const timings: number[] = []
      let reads = 0
      for (let trial = 0; trial < 11; trial++) {
        const start = performance.now()
        const result = await toD1Statement(database, query).all()
        const elapsed = performance.now() - start
        if (trial > 0) {
          timings.push(elapsed)
        }
        reads = result.meta.rows_read
        expect(result.results.length).toBe(name === "references" ? 100 : 1)
      }
      expect(steps.some((step) => step.startsWith("SEARCH r "))).toBe(true)
      expect(reads).toBeGreaterThan(0)
      expect(reads).toBeLessThanOrEqual({ id: 5, eq: 15, contains: 130, references: 900 }[name])
      if (process.env.APP_QUERY_PROFILE === "1") {
        console.info(
          name,
          reads,
          timings
            .sort((a, b) => a - b)
            .slice(4, 6)
            .reduce((sum, value) => sum + value, 0) / 2,
          steps,
        )
      }
    }
  }
}, 30000)

test("必須列の移行は全件で確定し、重複・競合・型の不一致では旧版を残す", async () => {
  const { database, actor, execute, definition } = await setup()
  const draft = (version: number, fields: object[]) =>
    execute("draft" + version, {
      action: "draft",
      expectedVersion: version - 1,
      definition: {
        ...definition,
        collections: [{ ...definition.collections[0], fields }, definition.collections[1]],
      },
    })
  const publish = (
    version: number,
    migration?: Extract<Parameters<typeof execute>[1], { action: "publish" }>["migration"],
  ) =>
    execute("publish" + version, {
      action: "publish",
      version,
      expectedPublishedVersion: version - 1,
      migration,
    })
  const original = definition.collections[0]!.fields
  const required = {
    id: "shelf",
    label: "棚",
    kind: "number",
    visibility: "members",
    required: true,
    unique: "permanent",
  }
  await draft(1, original)
  await publish(1)
  for (const id of ["a", "b"]) {
    await execute(id, {
      action: "create",
      version: 1,
      collectionId: "books",
      recordId: id,
      values: { title: id },
    })
  }
  await execute("loan", {
    action: "create",
    version: 1,
    collectionId: "loans",
    recordId: "L1",
    values: { book: "b" },
  })
  await draft(2, [...original, required])
  expect(await publish(2, { expectedSequence: 5 })).toMatchObject({
    constructor: ConflictError,
    code: "conflict",
  })
  expect(await publish(2, { expectedSequence: 6 })).toMatchObject({
    constructor: UnprocessableError,
    code: "invalid",
  })
  expect(
    await publish(2, { expectedSequence: 6, defaults: { books: { shelf: 1 } } }),
  ).toMatchObject({ constructor: ConflictError, code: "conflict" })
  const read = () =>
    new SearchRecords(createContext(database)).execute({
      actor,
      guards: [],
      auditSearch: recordDisclosure(database),
      query: searchQuery({ appId: "library", collectionId: "books" }),
    })
  expect(await read()).toMatchObject({ version: 1, records: [{ revision: 1 }, { revision: 1 }] })
  const plan = {
    expectedSequence: 6,
    defaults: { books: { shelf: 1 } },
    overrides: [{ collectionId: "books", recordId: "b", revision: 1, values: { shelf: 2 } }],
  }
  expect(
    await publish(2, { ...plan, defaults: { books: { title: null, shelf: 1 } } }),
  ).toMatchObject({ constructor: UnprocessableError, code: "invalid" })
  expect(await publish(2, plan)).toMatchObject({ sequence: 7 })
  expect(await publish(2, plan)).toMatchObject({ replayed: true })
  expect(await read()).toMatchObject({
    version: 2,
    records: [
      { revision: 2, values: { shelf: 1 } },
      { revision: 2, values: { shelf: 2 } },
    ],
  })
  expect(
    await execute("dup", {
      action: "create",
      version: 2,
      collectionId: "loans",
      recordId: "L2",
      values: { book: "b" },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "conflict" })
  await draft(3, original)
  expect(
    await publish(3, { expectedSequence: 8, retire: [{ collectionId: "books", field: "shelf" }] }),
  ).toMatchObject({ sequence: 9 })
  expect(await read()).toMatchObject({ version: 3, records: [{ revision: 3 }, { revision: 3 }] })
  const history = await new InspectApplication(createContext(database)).execute({
    actor,
    guards: [],
    auditInspection: () => recordDisclosure(database)({ view: "history" }),
    query: { view: "history", appId: "library", collectionId: "books", recordId: "b", limit: 20 },
  })
  expect(history).toMatchObject({
    history: [
      { sequence: 9 },
      { sequence: 7, snapshot: { row: { values: { shelf: 2 } } } },
      { sequence: 4 },
    ],
  })
}, 30000)

test("複数参照を元の順序で一行に展開し、別会社と欠損・重複・循環を拒否する", async () => {
  const { database, actor, execute, definition } = await setup()
  const books = definition.collections[0]!
  const bundles = {
    id: "bundles",
    label: "特集",
    access: "members",
    fields: [
      {
        id: "titles",
        label: "本",
        kind: "record",
        target: "books",
        visibility: "members",
        required: true,
        many: true,
      },
    ],
  }
  const draft = (target: string) =>
    execute("draft", {
      action: "draft",
      expectedVersion: 0,
      definition: {
        ...definition,
        collections: [books, { ...bundles, fields: [{ ...bundles.fields[0], target }] }],
      },
    })
  expect(await draft("bundles")).toMatchObject({ constructor: UnprocessableError, code: "invalid" })
  expect(await draft("books")).toMatchObject({ sequence: 1 })
  await execute("publish", { action: "publish", version: 1, expectedPublishedVersion: 0 })
  for (const id of ["a", "b", "c"]) {
    await execute(id, {
      action: "create",
      collectionId: "books",
      recordId: id,
      version: 1,
      values: { title: id },
    })
  }
  const create = (id: string, titles: string[]) =>
    execute(id, {
      action: "create",
      collectionId: "bundles",
      recordId: id,
      version: 1,
      values: { titles },
    })
  expect(await create("bad", ["a", "a"])).toMatchObject({
    constructor: UnprocessableError,
    code: "invalid",
  })
  expect(await create("missing", ["a", "unknown"])).toMatchObject({
    constructor: ConflictError,
    code: "conflict",
  })
  expect(await create("one", ["c", "b", "a"])).toMatchObject({ sequence: 6 })
  expect(await create("two", ["a", "c"])).toMatchObject({ sequence: 7 })
  const query = searchQuery({
    appId: "library",
    collectionId: "bundles",
    references: [{ field: "titles", display: "title", contains: "a" }],
    limit: 1,
  })
  const c = { actor, guards: [], auditSearch: recordDisclosure(database) }
  expect(await new SearchRecords(createContext(database)).execute({ ...c, query })).toMatchObject({
    records: [{ recordId: "one", references: { titles: ["c", "b", "a"] } }],
    nextOffset: 1,
  })
  expect(
    await new SearchRecords(createContext(database)).execute({
      ...c,
      query: { ...query, offset: 1 },
    }),
  ).toMatchObject({
    records: [{ recordId: "two", references: { titles: ["a", "c"] } }],
    nextOffset: null,
  })
  expect(
    await new SearchRecords(createContext(database)).execute({
      ...c,
      actor: { ...actor, organizationId: crypto.randomUUID() },
      query,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "app_not_found" })
}, 30000)

test("監査を用意できない照会や書き込みは成功させない", async () => {
  const { database, actor, execute, definition } = await setup()
  await execute("draft", { action: "draft", definition, expectedVersion: 0 })
  await execute("publish", { action: "publish", version: 1, expectedPublishedVersion: 0 })
  const context = {
    actor,
    guards: [],
    auditInspection: () => [],
    auditSearch: () => [],
    audit: () => [],
    auditRead: () => [],
    canReferenceEmployees: async () => false,
  }
  expect(
    await new InspectApplication(createContext(database)).execute({
      ...context,
      query: { view: "definition", appId: "library" },
    }),
  ).toMatchObject({ constructor: UnavailableError, code: "app_audit_unavailable" })
  expect(
    await new SearchRecords(createContext(database)).execute({
      ...context,
      query: searchQuery({ appId: "library", collectionId: "books" }),
    }),
  ).toMatchObject({ constructor: UnavailableError, code: "app_audit_unavailable" })
  const execution = createContext(database)
  const change = new ChangeApp(execution, {
    appRepository: new AppRepository(execution),
  })
  const command = {
    action: "create" as const,
    version: 1,
    appId: "library",
    collectionId: "books",
    recordId: "one",
    values: { title: "Sample" },
    commandId: "create",
    reason: "test",
  }
  const rejected = await change
    .execute({ ...command, access: context, now: 100 })
    .catch((error: unknown) => error)
  expect(rejected).toBeInstanceOf(Error)
  expect(
    await database.prepare("SELECT count(*) AS n FROM collection_records").first<number>("n"),
  ).toBe(0)
})

test("定義の移行は次のページの上書きと余った指示も確認してから一括で確定する", async () => {
  const { database, execute, definition } = await setup()
  await execute("d1", { action: "draft", definition, expectedVersion: 0 })
  await execute("p1", { action: "publish", version: 1, expectedPublishedVersion: 0 })
  for (let i = 0; i < 101; i++) {
    const id = "r" + String(i).padStart(3, "0")
    expect(
      await execute(id, {
        action: "create",
        version: 1,
        collectionId: "books",
        recordId: id,
        values: { title: id },
      }),
    ).toMatchObject({ sequence: i + 3 })
  }
  const fields = [
    ...definition.collections[0]!.fields,
    { id: "shelf", label: "棚", kind: "number", visibility: "members", required: true },
  ]
  await execute("d2", {
    action: "draft",
    expectedVersion: 1,
    definition: {
      ...definition,
      collections: [{ ...definition.collections[0], fields }, definition.collections[1]],
    },
  })
  const migrate = (id: string) =>
    execute("p2", {
      action: "publish",
      version: 2,
      expectedPublishedVersion: 1,
      migration: {
        expectedSequence: 104,
        defaults: { books: { shelf: 1 } },
        overrides: [{ collectionId: "books", recordId: id, revision: 1, values: { shelf: 2 } }],
      },
    })
  expect(await migrate("unknown")).toBeInstanceOf(UnprocessableError)
  expect(
    await database.prepare("SELECT count(*) n FROM collection_records WHERE version=1").first("n"),
  ).toBe(101)
  expect(await migrate("r100")).toMatchObject({ sequence: 105 })
  expect(
    await database.prepare("SELECT count(*) n FROM collection_records WHERE version=2").first("n"),
  ).toBe(101)
  expect(
    await database
      .prepare(
        "SELECT json_extract(values_json,'$.shelf') shelf FROM collection_records WHERE record_id='r100'",
      )
      .first("shelf"),
  ).toBe(2)
}, 20000)
