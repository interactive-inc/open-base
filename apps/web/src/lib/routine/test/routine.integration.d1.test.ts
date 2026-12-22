import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@/lib/company/test/governance-task.test-support"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { definitionInput, executionInput } from "@open-base/core/work/routine/interface/work-input"
import {
  WorkExecutionRepository,
  type RoutineAccess,
} from "@open-base/core/work/routine/infrastructure/repositories/work.repository"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"

test("records only assigned agent executions and retains idempotent history after retirement", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const owner = fixture.people[0]
  if (!owner) throw new Error("owner fixture unavailable")
  const database = fixture.database
  const seedAgent = async () => {
    const accountId = crypto.randomUUID()
    const principalId = crypto.randomUUID()
    await database.batch([
      database
        .prepare(
          "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,100,100)",
        )
        .bind(accountId),
      database
        .prepare(
          "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?,?,'agent','Example agent',1,100,100)",
        )
        .bind(principalId, accountId),
    ])
    return { accountId, principalId }
  }
  const assigned = await seedAgent()
  const unrelated = await seedAgent()
  const repository = new WorkExecutionRepository(createContext(database))
  const accessFor = (accountId: string, machine = true): RoutineAccess => ({
    accountId,
    machine,
    now: new Date(),
    guards: [],
    audit: () => [],
  })
  const definitions = accessFor(owner.accountId, false)
  const definition = definitionInput.parse({
    slug: "example-follow-up",
    expected_revision: 0,
    name: "Follow up",
    description: "",
    tags: ["customer"],
    agent_id: assigned.principalId,
    owner_employee_id: owner.employeeId,
    status: "active",
    reason: "Register work",
  })
  const created = await repository.saveDefinition(definitions, definition)
  if (created instanceof ApplicationError) throw created
  expect(await repository.saveDefinition(definitions, definition)).toEqual(created)
  const run = executionInput.parse({
    id: crypto.randomUUID(),
    slug: definition.slug,
    definition_revision: 1,
    started_at: "2026-11-04T00:00:00.000Z",
    finished_at: "2026-11-04T00:01:00.000Z",
    outcome: "succeeded",
    summary: "Completed",
  })
  expect(await repository.record(accessFor(unrelated.accountId), run)).toMatchObject({
    constructor: ConflictError,
    code: "work_execution_conflict",
  })
  const agent = accessFor(assigned.accountId)
  const [first, second] = await Promise.all([
    repository.record(agent, run),
    repository.record(agent, run),
  ])
  expect(first).toEqual(second)
  const manual = await repository.record(definitions, {
    ...run,
    id: crypto.randomUUID(),
    ai_assisted: true,
    trigger: "scheduled",
  })
  if (manual instanceof ApplicationError) throw manual
  expect(await repository.record(agent, { ...run, summary: "Different" })).toMatchObject({
    constructor: ConflictError,
    code: "work_execution_conflict",
  })
  await repository.saveDefinition(definitions, {
    ...definition,
    expected_revision: 1,
    status: "retired",
    tags: ["archive"],
    reason: "Retire work",
  })
  expect(await repository.record(agent, run)).toEqual(first)
  expect(await repository.record(agent, { ...run, id: crypto.randomUUID() })).toMatchObject({
    constructor: ConflictError,
    code: "work_execution_conflict",
  })
  expect(
    await repository.executions(definitions, {
      tag: "customer",
      agent_id: assigned.principalId,
      limit: 10,
      offset: 0,
    }),
  ).toMatchObject([
    {
      id: run.id,
      agent_id: assigned.principalId,
      definition_id: created.id,
      definition_revision: 1,
    },
  ])
  expect(
    await repository.executions(definitions, { slug: definition.slug, limit: 10, offset: 0 }),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: manual.id,
        agent_id: null,
        reporter_account_id: owner.accountId,
        ai_assisted: true,
      }),
    ]),
  )
}, 60_000)

test("実行履歴のない業務定義は全revisionごと削除でき、実行履歴のある定義は指定したときだけ消す", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const owner = fixture.people[0]
  if (!owner) throw new Error("owner fixture unavailable")
  const database = fixture.database
  const execution = createContext(database)
  const repository = new WorkExecutionRepository(execution)
  const access: RoutineAccess = {
    accountId: owner.accountId,
    machine: false,
    now: new Date(),
    guards: [],
    audit: () => [],
  }
  const define = (slug: string) =>
    definitionInput.parse({
      slug,
      expected_revision: 0,
      name: "Trial",
      description: "",
      owner_employee_id: owner.employeeId,
      status: "active",
      reason: "Register work",
    })
  const trial = define("example-trial")
  await repository.saveDefinition(access, trial)
  await repository.saveDefinition(access, {
    ...trial,
    expected_revision: 1,
    status: "retired",
    reason: "Retire",
  })

  expect(await repository.deleteDefinition(access, trial.slug, 1)).toMatchObject({
    constructor: ConflictError,
    code: "work_execution_conflict",
  })
  expect(await repository.deleteDefinition(access, trial.slug, 2)).toEqual({
    slug: trial.slug,
    deleted_revisions: 2,
    deleted_runs: 0,
  })
  expect(await repository.definitions(access, { slug: trial.slug, limit: 10, offset: 0 })).toEqual(
    [],
  )
  expect(await repository.deleteDefinition(access, trial.slug, 2)).toBeNull()
  // 削除したslugは新しい定義として登録し直せる
  expect(await repository.saveDefinition(access, trial)).toMatchObject({ revision: 1 })

  const used = define("example-used")
  await repository.saveDefinition(access, used)
  await repository.record(
    access,
    executionInput.parse({
      id: crypto.randomUUID(),
      slug: used.slug,
      definition_revision: 1,
      started_at: "2026-11-04T00:00:00.000Z",
      finished_at: "2026-11-04T00:01:00.000Z",
      outcome: "succeeded",
      summary: "Completed",
    }),
  )
  expect(await repository.deleteDefinition(access, used.slug, 1)).toMatchObject({
    constructor: ConflictError,
    code: "work_execution_definition_has_runs",
  })
  await expect(
    database.prepare("DELETE FROM routine_definitions WHERE slug = ?").bind(used.slug).run(),
  ).rejects.toThrow("work_execution_definition_retained")
  // 古い版を前提にすれば、実行履歴ごとでも消さない。
  expect(await repository.deleteDefinition(access, used.slug, 2, true)).toMatchObject({
    constructor: ConflictError,
    code: "work_execution_conflict",
  })
  expect(await repository.deleteDefinition(access, used.slug, 1, true)).toEqual({
    slug: used.slug,
    deleted_revisions: 1,
    deleted_runs: 1,
  })
  expect(await repository.executions(access, { slug: used.slug, limit: 10, offset: 0 })).toEqual([])
}, 60_000)

test("実行履歴は訂正として参照されていなければ一件ずつ消せ、消したことを監査に残す", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const owner = fixture.people[0]
  if (!owner) throw new Error("owner fixture unavailable")
  const database = fixture.database
  const now = new Date()
  const execution = createContext(database)
  const repository = new WorkExecutionRepository(execution)
  const access: RoutineAccess = {
    accountId: owner.accountId,
    machine: false,
    now,
    guards: [],
    audit: (targetType, targetId, revision, action = "work_execution.recorded", details = {}) => {
      const event = createAuditEvent(crypto.randomUUID(), {
        actorAccountId: owner.accountId,
        action,
        targetType,
        targetId,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ permission: "routine:manage" }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({ ...details, revision }),
        occurredAt: now,
      })
      if (event instanceof Error) throw event
      return new OpenAuditWriter(execution).prepareAppend(event)
    },
  }
  const definition = definitionInput.parse({
    slug: "example-daily",
    expected_revision: 0,
    name: "Daily",
    description: "",
    owner_employee_id: owner.employeeId,
    status: "active",
    reason: "Register work",
  })
  await repository.saveDefinition(access, definition)
  const run = (extra: Record<string, unknown> = {}) =>
    executionInput.parse({
      id: crypto.randomUUID(),
      slug: definition.slug,
      definition_revision: 1,
      started_at: "2026-11-04T00:00:00.000Z",
      finished_at: "2026-11-04T00:01:00.000Z",
      outcome: "failed",
      summary: "Wrong input",
      ...extra,
    })
  const original = run()
  const correction = run({ corrects_id: original.id, outcome: "succeeded", summary: "Fixed" })
  await repository.record(access, original)
  await repository.record(access, correction)

  expect(await repository.deleteRun(access, owner.accountId, original.id)).toMatchObject({
    constructor: ConflictError,
    code: "work_execution_run_has_corrections",
  })
  expect(await repository.deleteRun(access, owner.accountId, crypto.randomUUID())).toBeNull()
  expect(await repository.deleteRun(access, owner.accountId, correction.id)).toEqual({
    id: correction.id,
    reporter_account_id: owner.accountId,
    deleted_runs: 1,
  })
  expect(await repository.deleteRun(access, owner.accountId, original.id)).toMatchObject({
    deleted_runs: 1,
  })
  expect(await repository.deleteRun(access, owner.accountId, original.id)).toBeNull()
  expect(
    await repository.executions(access, { slug: definition.slug, limit: 10, offset: 0 }),
  ).toEqual([])

  // 実行の記録の書き換えは引き続き拒否する。
  await repository.record(access, original)
  await expect(
    database
      .prepare("UPDATE routine_runs SET received_at = 'x' WHERE id = ?")
      .bind(original.id)
      .run(),
  ).rejects.toThrow("work_execution_run_immutable")
  expect(await repository.deleteDefinition(access, definition.slug, 1, true)).toMatchObject({
    deleted_runs: 1,
  })
  const events = await database
    .prepare(
      "SELECT action, target_id, json_extract(metadata_json, '$.deleted_runs') AS runs FROM system_audit_events WHERE action LIKE 'work_execution.%deleted' ORDER BY action, target_id",
    )
    .all<{ action: string; target_id: string; runs: number | null }>()
  expect(events.results).toEqual([
    { action: "work_execution.definition_deleted", target_id: definition.slug, runs: 1 },
    ...[original.id, correction.id]
      .sort()
      .map((id) => ({ action: "work_execution.run_deleted", target_id: id, runs: null })),
  ])
}, 60_000)

test("業務定義を別の定義へ置き換えると、実行履歴を移す先の最新の版へ移して元の定義を消し、報告した内容は変えない", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const owner = fixture.people[0]
  if (!owner) throw new Error("owner fixture unavailable")
  const database = fixture.database
  const audits: unknown[][] = []
  const repository = new WorkExecutionRepository(createContext(database))
  const access: RoutineAccess = {
    accountId: owner.accountId,
    machine: false,
    now: new Date(),
    guards: [],
    audit: (...args) => {
      audits.push(args)
      return []
    },
  }
  const define = (slug: string) =>
    definitionInput.parse({
      slug,
      expected_revision: 0,
      name: "Work",
      description: "",
      owner_employee_id: owner.employeeId,
      status: "active",
      reason: "Register work",
    })
  const old = define("example-old")
  const target = define("example-new")
  const retired = define("example-retired")
  await repository.saveDefinition(access, old)
  await repository.saveDefinition(access, {
    ...old,
    expected_revision: 1,
    name: "Old work",
    reason: "Rename",
  })
  const created = await repository.saveDefinition(access, target)
  if (created instanceof ApplicationError) throw created
  await repository.saveDefinition(access, {
    ...target,
    expected_revision: 1,
    name: "New",
    reason: "Rename",
  })
  await repository.saveDefinition(access, retired)
  await repository.saveDefinition(access, {
    ...retired,
    expected_revision: 1,
    status: "retired",
    reason: "Retire",
  })
  const run = (extra: Record<string, unknown> = {}) =>
    executionInput.parse({
      id: crypto.randomUUID(),
      slug: old.slug,
      definition_revision: 2,
      started_at: "2026-11-04T00:00:00.000Z",
      finished_at: "2026-11-04T00:01:00.000Z",
      outcome: "failed",
      summary: "Wrong input",
      ...extra,
    })
  const original = run()
  const correction = run({ corrects_id: original.id, outcome: "succeeded", summary: "Fixed" })
  const first = await repository.record(access, original)
  await repository.record(access, correction)
  const recorded = audits.length

  // 同じ定義どうし、移す先が無いか利用停止の定義、読んだ後に変わった版は断り、何も変えない。
  expect(
    await repository.replaceDefinition({
      access,
      slug: old.slug,
      expected_revision: 2,
      target_slug: old.slug,
      target_expected_revision: 2,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "work_execution_replace_same_definition" })
  expect(
    await repository.replaceDefinition({
      access,
      slug: old.slug,
      expected_revision: 2,
      target_slug: "example-missing",
      target_expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "work_execution_replace_target_not_found" })
  expect(
    await repository.replaceDefinition({
      access,
      slug: old.slug,
      expected_revision: 2,
      target_slug: retired.slug,
      target_expected_revision: 2,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "work_execution_replace_target_retired" })
  expect(
    await repository.replaceDefinition({
      access,
      slug: old.slug,
      expected_revision: 1,
      target_slug: target.slug,
      target_expected_revision: 2,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "work_execution_conflict" })
  expect(
    await repository.replaceDefinition({
      access,
      slug: old.slug,
      expected_revision: 2,
      target_slug: target.slug,
      target_expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "work_execution_conflict" })
  expect(
    await repository.replaceDefinition({
      access,
      slug: "example-missing",
      expected_revision: 1,
      target_slug: target.slug,
      target_expected_revision: 2,
    }),
  ).toBeNull()
  expect(
    await repository.executions(access, { slug: old.slug, limit: 10, offset: 0 }),
  ).toHaveLength(2)
  expect(audits).toHaveLength(recorded)

  expect(
    await repository.replaceDefinition({
      access,
      slug: old.slug,
      expected_revision: 2,
      target_slug: target.slug,
      target_expected_revision: 2,
    }),
  ).toEqual({
    slug: old.slug,
    replaced_by: target.slug,
    replaced_by_revision: 2,
    moved_runs: 2,
    deleted_revisions: 2,
  })
  expect(audits.at(-1)).toEqual([
    "work_definition",
    old.slug,
    2,
    "work_execution.definition_replaced",
    { replaced_by: target.slug, replaced_by_revision: 2, moved_runs: 2 },
  ])
  expect(await repository.definitions(access, { slug: old.slug, limit: 10, offset: 0 })).toEqual([])
  const moved = await repository.executions(access, { slug: target.slug, limit: 10, offset: 0 })
  expect(moved).toHaveLength(2)
  // 移した実行は移す先の定義に付くが、報告した定義と版はそのまま残る。
  for (const row of moved)
    expect(row).toMatchObject({ definition_id: created.id, slug: old.slug, definition_revision: 2 })
  const filed = await database
    .prepare("SELECT DISTINCT definition_revision FROM routine_runs")
    .all<{ definition_revision: number }>()
  expect(filed.results).toEqual([{ definition_revision: 2 }])
  // 再送は報告した時と同じ答えを返し、移した実行の訂正は移す先の定義で記録できる。
  expect(await repository.record(access, original)).toEqual(first)
  await repository.record(access, {
    ...run({ corrects_id: correction.id, summary: "Fixed again" }),
    slug: target.slug,
  })
  expect(
    await repository.executions(access, { slug: target.slug, limit: 10, offset: 0 }),
  ).toHaveLength(3)
  // 元の定義の名前は新しい定義として登録し直せる。
  expect(await repository.saveDefinition(access, old)).toMatchObject({ revision: 1 })

  // 実行の書き換えは、利用中の別の定義の最新の版へ付け替えることだけを受け付ける。
  const change = (assignment: string) =>
    database.prepare(`UPDATE routine_runs SET ${assignment} WHERE id = ?`).bind(original.id).run()
  await expect(change("received_at = 'x'")).rejects.toThrow("work_execution_run_immutable")
  await expect(change("snapshot_json = '{}'")).rejects.toThrow("work_execution_run_immutable")
  await expect(
    change(
      `definition_id = (SELECT id FROM routine_definitions WHERE slug = '${retired.slug}' AND revision = 2), definition_revision = 2`,
    ),
  ).rejects.toThrow("work_execution_run_immutable")
  await expect(
    change(
      `definition_id = (SELECT id FROM routine_definitions WHERE slug = '${old.slug}'), definition_revision = 1`,
    ),
  ).resolves.toBeDefined()
  await expect(change("definition_revision = 2")).rejects.toThrow()
}, 60_000)
