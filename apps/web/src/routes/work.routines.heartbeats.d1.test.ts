import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { app } from "@/api/app"
import { rethrowRoutineFailure } from "@/api/http/work/rethrow-routine-failure"
import { SystemSecretValue } from "@open-base/core/access/identity/domain/values/system-secret.value"
import { z } from "zod"

test("有効な機械資格で報告でき、同じ権限を持つ人は報告できない", async () => {
  const { fixture, db, call, role, person, grant } = await employedApiFixture(
    "/work/routines/",
    "routine",
    ["routine:manage", "routine:record"],
  )
  const account = crypto.randomUUID()
  const principal = crypto.randomUUID()
  const credential = crypto.randomUUID()
  const secret = crypto.randomUUID().replaceAll("-", "").repeat(2)
  const hash = await new SystemSecretValue({ value: secret }).hash()
  if (hash instanceof Error) {
    throw hash
  }
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,100,100)",
      )
      .bind(account),
    db
      .prepare(
        "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?,?,'agent','Example',1,100,100)",
      )
      .bind(principal, account),
    db
      .prepare(
        "INSERT INTO system_machine_credentials(id,principal_id,name,secret_hash,status,created_at,updated_at) VALUES (?,?,'Test',?,'active',100,100)",
      )
      .bind(credential, principal, hash),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), account, role),
  ])
  const host = crypto.randomUUID()
  const definition = await call("definitions", {
    slug: "heartbeat",
    expected_revision: 0,
    name: "Check",
    description: "",
    owner_employee_id: person.employeeId,
    agent_id: principal,
    status: "active",
    reason: "Register",
    monitor: { host_id: host, interval_seconds: 60, config_revision: null },
  })
  expect(definition.status).toBe(200)
  const id = await db
    .prepare("SELECT id FROM routine_definitions WHERE slug='heartbeat'")
    .first<string>("id")
  const report = {
    definition_id: id,
    definition_revision: 1,
    host_id: host,
    instance_id: crypto.randomUUID(),
    sequence: 1,
    state: "ready",
    applied_revision: null,
  }
  expect((await call("heartbeats")).status).toBe(403)
  expect((await call("heartbeats", report)).status).toBe(403)
  await grant("routine:read").run()
  expect((await call("heartbeats?limit=101")).status).toBe(400)
  const env = {
    ...fixture.context.env,
    ENABLED_OPT_IN_APPS: "routine",
    JWT_SECRET: crypto.randomUUID(),
    AUDIT_HMAC_SECRET: crypto.randomUUID(),
  }
  const session = await app.request(
    "/system/machine-sessions",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential_id: credential, secret }),
    },
    env,
  )
  expect(session.status).toBe(201)
  const token = z.object({ access_token: z.string() }).parse(await session.json()).access_token
  const send = (sequence: number) =>
    app.request(
      "/work/routines/heartbeats",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + token },
        body: JSON.stringify({ ...report, sequence }),
      },
      env,
    )
  expect((await send(1)).status).toBe(200)
  const list = await call("heartbeats?slug=heartbeat")
  expect(list.status).toBe(200)
  expect(await list.json()).toMatchObject({
    data: [{ instance_id: report.instance_id, is_alive: true, config_applied: null }],
    next_offset: null,
  })
  await db
    .prepare(
      "UPDATE system_machine_credentials SET status='revoked',revoked_at=updated_at WHERE id=?",
    )
    .bind(credential)
    .run()
  expect([401, 403]).toContain((await send(2)).status)
  expect(await db.prepare("SELECT sequence FROM routine_heartbeats").first("sequence")).toBe(1)
  const rejected = db.prepare("SELECT json_extract('{}', 'system_read_authorization_changed')")
  await expect(db.batch([rejected]).catch(rethrowRoutineFailure)).rejects.toMatchObject({
    status: 403,
  })
  const failure = new Error("unavailable")
  expect(() => rethrowRoutineFailure(failure)).toThrow(failure)
})
