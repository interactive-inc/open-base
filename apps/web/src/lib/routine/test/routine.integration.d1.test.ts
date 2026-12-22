import { createContext } from "@open-base/core/lib/database/execution-context"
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
  await expect(repository.record(accessFor(unrelated.accountId), run)).rejects.toThrow(
    "work_execution_conflict",
  )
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
  await expect(repository.record(agent, { ...run, summary: "Different" })).rejects.toThrow(
    "work_execution_conflict",
  )
  await repository.saveDefinition(definitions, {
    ...definition,
    expected_revision: 1,
    status: "retired",
    tags: ["archive"],
    reason: "Retire work",
  })
  expect(await repository.record(agent, run)).toEqual(first)
  await expect(repository.record(agent, { ...run, id: crypto.randomUUID() })).rejects.toThrow(
    "work_execution_conflict",
  )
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

  await expect(repository.deleteDefinition(access, trial.slug, 1)).rejects.toThrow(
    "work_execution_conflict",
  )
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
  await expect(repository.deleteDefinition(access, used.slug, 1)).rejects.toThrow(
    "work_execution_definition_has_runs",
  )
  await expect(
    database.prepare("DELETE FROM routine_definitions WHERE slug = ?").bind(used.slug).run(),
  ).rejects.toThrow("work_execution_definition_retained")
  // 古い版を前提にすれば、実行履歴ごとでも消さない。
  await expect(repository.deleteDefinition(access, used.slug, 2, true)).rejects.toThrow(
    "work_execution_conflict",
  )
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

  await expect(repository.deleteRun(access, owner.accountId, original.id)).rejects.toThrow(
    "work_execution_run_has_corrections",
  )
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
