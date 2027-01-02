import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadRoutineStatistics } from "@open-base/core/work/routine/interface/queries/read-routine-statistics"

test("実行統計は権限を守り、訂正の分岐・期間外への訂正・一覧の上限をまたいでも一実行を一度だけ数える", async () => {
  const { db, call, person, grant, role } = await employedApiFixture("/work/routines/", "routine", [
    "routine:manage",
    "routine:record",
  ])
  const since = "2026-11-01T00:00:00.000Z"
  const until = "2026-12-01T00:00:00.000Z"
  const query = `statistics?since=${since}&until=${until}`
  expect((await call(query)).status).toBe(403)
  await grant("routine:read").run()
  expect((await call(`statistics?since=${until}&until=${since}`)).status).toBe(400)
  expect((await call(query + "&limit=1")).status).toBe(400)

  const agent = crypto.randomUUID()
  const machine = crypto.randomUUID()
  const unknown = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,100,100),(?,'active',0,100,100)",
      )
      .bind(machine, unknown),
    db
      .prepare(
        "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?,?,'agent','Example agent',1,100,100)",
      )
      .bind(agent, machine),
  ])
  const slug = "scheduled-check"
  const definition = await call("definitions", {
    slug,
    expected_revision: 0,
    name: "Check",
    description: "",
    owner_employee_id: person.employeeId,
    agent_id: agent,
    status: "active",
    reason: "Schedule check",
  })
  expect(definition.status).toBe(200)
  const id = await db
    .prepare("SELECT id FROM routine_definitions WHERE slug = ?")
    .bind(slug)
    .first<string>("id")
  const first = crypto.randomUUID()
  const second = crypto.randomUUID()
  const moved = crypto.randomUUID()
  const insert = (
    account: string,
    run: string,
    outcome: string,
    corrects: string | null,
    started = since,
    received = since,
  ) =>
    db
      .prepare(
        "INSERT INTO routine_runs (reporter_account_id,agent_id,id,definition_id,definition_revision,snapshot_json,received_at) VALUES (?,?,?,?,1,?,?)",
      )
      .bind(
        account,
        account === machine ? agent : null,
        run,
        id,
        JSON.stringify({
          id: run,
          slug,
          definition_revision: 1,
          started_at: started,
          finished_at: started,
          outcome,
          corrects_id: corrects,
          summary: "Internal",
          ai_assisted: true,
        }),
        received,
      )
  await db.batch([
    insert(person.accountId, first, "failed", null),
    insert(person.accountId, second, "failed", first),
    insert(person.accountId, crypto.randomUUID(), "needs_review", first),
    insert(person.accountId, crypto.randomUUID(), "succeeded", second, since, until),
    insert(person.accountId, moved, "failed", null),
    insert(person.accountId, crypto.randomUUID(), "succeeded", moved, until),
    insert(machine, first, "needs_review", null),
    insert(unknown, first, "failed", null),
  ])
  for (let i = 0; i < 2; i++) {
    await db.batch(
      Array.from({ length: 51 }, () =>
        insert(person.accountId, crypto.randomUUID(), "succeeded", null),
      ),
    )
  }
  const result = await call(query + "&slug=" + slug)
  expect(result.status).toBe(200)
  expect(await result.json()).toEqual({
    since,
    until,
    totals: { succeeded: 103, failed: 1, needs_review: 1, total: 105 },
    data: expect.arrayContaining([
      {
        definition_id: id,
        slug,
        reporter_account_id: person.accountId,
        agent_id: null,
        executor_kind: "human",
        succeeded: 103,
        failed: 0,
        needs_review: 0,
        total: 103,
      },
      {
        definition_id: id,
        slug,
        reporter_account_id: machine,
        agent_id: agent,
        executor_kind: "agent",
        succeeded: 0,
        failed: 0,
        needs_review: 1,
        total: 1,
      },
      {
        definition_id: id,
        slug,
        reporter_account_id: unknown,
        agent_id: null,
        executor_kind: "unknown",
        succeeded: 0,
        failed: 1,
        needs_review: 0,
        total: 1,
      },
    ]),
  })
  expect(await (await call(query + "&slug=other")).json()).toMatchObject({
    data: [],
    totals: { total: 0 },
  })

  const guard = db
    .prepare(
      "SELECT CASE WHEN EXISTS(SELECT 1 FROM system_iam_role_permissions WHERE role_id=? AND permission_key='routine:read') THEN 1 ELSE json_extract('{}','revoked') END",
    )
    .bind(role)
  const read = new ReadRoutineStatistics(createContext(db))
  const access = { now: new Date(), accountId: person.accountId, machine: false, guards: [guard] }
  expect((await read.execute({ access, since, until })).totals.total).toBe(105)
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='routine:read'",
    )
    .bind(role)
    .run()
  await expect(read.execute({ access, since, until })).rejects.toThrow()
})
