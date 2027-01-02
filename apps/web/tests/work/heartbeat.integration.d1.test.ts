import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { definitionInput } from "@/api/http/work/routine-definition-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { RoutineDefinitionValue } from "@open-base/core/work/routine/domain/values/routine-definition.value"
import { RoutineHeartbeatRepository } from "@open-base/core/work/routine/infrastructure/repositories/routine-heartbeat.repository"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"
import { ReadRoutineHeartbeats } from "@open-base/core/work/routine/interface/queries/read-routine-heartbeats"

test("担当と端末を固定し、再送、停止、遅着、定義の差し替えで応答を復活させない", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const owner = fixture.people[0]!
  const database = fixture.database
  const accountId = crypto.randomUUID()
  const agentId = crypto.randomUUID()
  await database.batch([
    database
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,100,100)",
      )
      .bind(accountId),
    database
      .prepare(
        "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?,?,'agent','Example',1,100,100)",
      )
      .bind(agentId, accountId),
  ])
  const c = createContext(database)
  const registration = new WorkExecutionRepository(c)
  const repository = new RoutineHeartbeatRepository(c)
  const reader = new ReadRoutineHeartbeats(c)
  const at = (seconds: number) => new Date(Date.UTC(2027, 0, 1, 0, 0, seconds))
  const access = { accountId: owner.accountId, machine: false, guards: [], now: at(0) }
  const agent = { ...access, accountId, machine: true }
  const host = crypto.randomUUID()
  const revision = crypto.randomUUID()
  const definition = definitionInput.parse({
    slug: "heartbeat",
    expected_revision: 0,
    name: "Follow up",
    description: "",
    agent_id: agentId,
    owner_employee_id: owner.employeeId,
    status: "active",
    reason: "Register",
    monitor: { host_id: host, interval_seconds: 30, config_revision: revision },
  })
  expect(definitionInput.safeParse({ ...definition, agent_id: null }).success).toBe(false)
  const registered = await registration.saveDefinition(
    access,
    new RoutineDefinitionValue(definition),
  )
  if (registered instanceof ApplicationError) {
    throw registered
  }
  const report = {
    definition_id: registered.id,
    definition_revision: 1,
    host_id: host,
    instance_id: crypto.randomUUID(),
    sequence: 1,
    state: "ready" as const,
    applied_revision: revision,
  }
  const read = (seconds: number) =>
    reader.execute({
      access: { ...access, now: at(seconds) },
      slug: "heartbeat",
      limit: 20,
      offset: 0,
    })
  expect(await read(0)).toMatchObject([{ is_alive: null, instance_id: null }])
  expect(await repository.record(access, report)).toMatchObject({
    code: "agent_credentials_required",
  })
  expect(await repository.record({ ...agent, accountId: owner.accountId }, report)).toMatchObject({
    code: "agent_assignment_required",
  })
  expect(await repository.record(agent, { ...report, host_id: crypto.randomUUID() })).toMatchObject(
    { code: "agent_assignment_required" },
  )
  expect(await repository.record(agent, { ...report, sequence: 0 })).toMatchObject({
    code: "invalid_heartbeat",
  })
  const result = await repository.record(agent, report)
  expect(result).toMatchObject({
    last_heartbeat_at: at(0).toISOString(),
    next_report_at: at(30).toISOString(),
  })
  expect(await repository.record({ ...agent, now: at(200) }, report)).toEqual(result)
  expect(await repository.record(agent, { ...report, state: "degraded" })).toMatchObject({
    code: "heartbeat_conflict",
  })
  expect(await read(329)).toMatchObject([
    { is_alive: true, config_applied: true, sequence: 1, owner_employee_id: owner.employeeId },
  ])
  expect(await read(330)).toMatchObject([{ is_alive: false }])
  const changed = { ...report, sequence: 2, applied_revision: crypto.randomUUID() }
  expect(await repository.record({ ...agent, now: at(331) }, changed)).toMatchObject({
    sequence: 2,
  })
  expect(await read(331)).toMatchObject([{ is_alive: true, config_applied: false }])
  expect(await repository.record({ ...agent, now: at(332) }, report)).toMatchObject({
    code: "heartbeat_conflict",
  })
  const stop = { ...report, state: "stopped" as const, sequence: 3 }
  expect(await repository.record({ ...agent, now: at(333) }, stop)).toMatchObject({ sequence: 3 })
  expect(
    await repository.record({ ...agent, now: at(334) }, { ...report, sequence: 4 }),
  ).toMatchObject({ code: "heartbeat_conflict" })
  expect(await read(334)).toMatchObject([{ is_alive: false, state: "stopped", sequence: 3 }])
  const updated = {
    ...definition,
    expected_revision: 1,
    monitor: { ...definition.monitor!, host_id: crypto.randomUUID() },
  }
  expect(
    await registration.saveDefinition(access, new RoutineDefinitionValue(updated)),
  ).toMatchObject({ revision: 2 })
  expect(await repository.record(agent, report)).toMatchObject({
    code: "agent_assignment_required",
  })
  expect(await read(335)).toMatchObject([{ definition_revision: 2, is_alive: null }])
  const newHost = { ...report, definition_revision: 2, host_id: updated.monitor.host_id }
  expect(await repository.record(agent, newHost)).toMatchObject({ code: "heartbeat_conflict" })
  const again = { ...newHost, instance_id: crypto.randomUUID() }
  expect(await repository.record(agent, again)).toMatchObject({ sequence: 1 })
  expect(
    await registration.saveDefinition(
      access,
      new RoutineDefinitionValue({ ...updated, expected_revision: 2, status: "retired" }),
    ),
  ).toMatchObject({ revision: 3 })
  expect(await repository.record(agent, again)).toMatchObject({ code: "agent_assignment_required" })
  expect(await read(336)).toEqual([])
  expect(await registration.deleteDefinition(access, definition.slug, 3)).toEqual({
    slug: definition.slug,
    deleted_revisions: 3,
    deleted_runs: 0,
  })
  expect(await database.prepare("SELECT count(*) AS n FROM routine_heartbeats").first("n")).toBe(0)
  const recreate = await registration.saveDefinition(access, new RoutineDefinitionValue(definition))
  if (recreate instanceof ApplicationError) {
    throw recreate
  }
  expect(recreate.id).not.toBe(registered.id)
  expect(await repository.record(agent, report)).toMatchObject({
    code: "agent_assignment_required",
  })
  expect(await repository.record(agent, { ...report, definition_id: recreate.id })).toMatchObject({
    sequence: 1,
  })
  await registration.saveDefinition(
    access,
    new RoutineDefinitionValue({
      ...definition,
      slug: "replacement",
      agent_id: null,
      monitor: undefined,
    }),
  )
  expect(
    await registration.replaceDefinition({
      access,
      slug: definition.slug,
      expected_revision: 1,
      target_slug: "replacement",
      target_expected_revision: 1,
    }),
  ).toMatchObject({ deleted_revisions: 1, moved_runs: 0 })
  expect(await database.prepare("SELECT count(*) AS n FROM routine_heartbeats").first("n")).toBe(0)
})
