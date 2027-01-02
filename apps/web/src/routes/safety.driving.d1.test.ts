import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

type Json = Record<string, unknown>

const root = "safety/driving"
const checks = `${root}/alcohol-checks`

async function setup(
  permissions: string[] = ["vehicle:read", "vehicle:write", "driving:read", "driving:write"],
  database?: D1Database,
) {
  const api = await employedApiFixture(
    "/",
    "vehicle,driving",
    permissions,
    0,
    database ? { DB: database } : {},
  )
  const now = new Date(api.fixture.context.env.NOW)
  /** 会社の今日。会社の時刻は日本時間。 */
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
  const save = async (path: string, body: Json, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, text: await response.text() }
  }
  const list = async (path: string) => {
    const response = await api.call(path)
    if (response.status !== 200) {
      throw new Error(`${path} ${response.status} ${await response.text()}`)
    }
    return (await response.json()) as { data: Json[]; next_offset: number | null }
  }
  const remove = async (path: string, id: unknown, revision: number) => {
    const response = await api.call(
      `${path}/${String(id)}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
    return { status: response.status, text: await response.text() }
  }
  return { ...api, now, today, save, list, remove }
}

/** 車両と検知器を登録し、確認の本文を作る関数を返す。 */
async function prepared(permissions?: string[], database?: D1Database) {
  const api = await setup(permissions, database)
  const vehicle = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    registration_number: "Example 1",
    kind: "automobile",
    name: "Example van",
    capacity: 5,
    home_base: "Head office",
    holding: "owned",
    holding_reference: null,
    inspection_expires_on: null,
    compulsory_insurance_expires_on: null,
    voluntary_insurance_expires_on: null,
    status: "in_service",
    effective_on: "2020-04-01",
  }
  const detector = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    label: "Example 1",
    home_base: "Head office",
    status: "in_use",
    reason: null,
  }
  expect((await api.save("asset/vehicles", vehicle)).status).toBe(200)
  expect(await api.save(`${root}/detectors`, detector)).toMatchObject({ status: 200 })
  const [reader, driver, checker] = api.fixture.people.map((item) => item.employeeId)
  const checkOf = (driverId: unknown, patch: Json = {}): Json => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    phase: "before",
    driver_employee_id: driverId,
    checker_employee_id: checker,
    vehicle_id: vehicle.id,
    checked_at: "2020-05-01T08:00:00+09:00",
    observation: { method: "in_person", note: null },
    detector: { detector_id: detector.id, result: "absent" },
    instruction: null,
    recorded_on: api.today,
    status: "recorded",
    reason: null,
    ...patch,
  })
  return { ...api, vehicle, detector, reader, driver, checkOf }
}

test("酒気帯びの確認は本人にだけ見せ、選任中の管理者と全員を読む権限を持つ人には全員を見せる", async () => {
  const { save, list, call, grant, reader, driver, checkOf } = await prepared()
  const [own, other] = [checkOf(reader), checkOf(driver)]
  expect(await save(checks, own)).toMatchObject({ status: 200 })
  expect((await save(checks, other)).status).toBe(200)
  const mine = (await list(checks)).data
  expect(mine).toMatchObject([{ id: own.id }])
  expect(mine[0]?.retain_until).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect((await list(`${checks}?id=${String(other.id)}`)).data).toEqual([])
  expect((await list(`${checks}?id=${String(other.id)}&history=true`)).data).toEqual([])
  expect((await call(`${checks}?driver_employee_id=${driver}`)).status).toBe(403)

  const manager = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    role: "manager",
    employee_id: reader,
    home_base: "Head office",
    starts_on: "2020-04-01",
    ends_on: null as string | null,
    appointment_notice: null,
    dismissal_notice: null,
    status: "designated",
    reason: null as string | null,
  }
  expect(await save(`${root}/managers`, manager)).toMatchObject({ status: 200 })
  expect((await list(`${root}/managers?employee_id=${reader}`)).data).toMatchObject([
    { appointment_notice_due_on: "2020-04-16", dismissal_notice_due_on: null },
  ])
  expect((await list(checks)).data).toHaveLength(2)
  const dismissed = { ...manager, expected_revision: 1, ends_on: "2020-06-01", reason: "Moved" }
  expect(await save(`${root}/managers`, dismissed)).toMatchObject({ status: 200 })
  expect((await list(checks)).data).toHaveLength(1)
  await grant("driving:read:all").run()
  expect((await list(`${checks}?driver_employee_id=${driver}`)).data).toHaveLength(1)
})

test("確認は台帳の車両と名簿の従業員だけを指し、未来の時刻と車両を読めない人を拒む", async () => {
  const { save, driver, checkOf } = await prepared()
  for (const [patch, status, code] of [
    [{ vehicle_id: crypto.randomUUID() }, 404, "vehicle_not_found"],
    [{ checker_employee_id: crypto.randomUUID() }, 404, "employee_not_found"],
    [{ checked_at: "2999-01-01T00:00:00Z" }, 409, "alcohol_check_in_future"],
    [{ recorded_on: "2020-05-01" }, 409, "alcohol_check_date_invalid"],
  ] as const) {
    expect(await save(checks, checkOf(driver, patch))).toMatchObject({
      status,
      text: expect.stringContaining(code),
    })
  }
  const check = checkOf(driver, { detector: null })
  expect((await save(checks, check)).status).toBe(200)
  const voided = { ...check, expected_revision: 1, status: "voided", reason: "Mistake" }
  expect((await save(checks, voided)).status).toBe(200)
  expect((await save(checks, { ...voided, expected_revision: 2 })).status).toBe(409)

  const unable = await setup(["driving:read", "driving:write"])
  expect((await unable.save(checks, checkOf(driver))).status).toBe(403)
})

test("検知器の点検と運転の日誌を記録し、検知器と車両で絞れる", async () => {
  const { save, list, today, detector, vehicle, driver } = await prepared()
  const maintenance = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    detector_id: detector.id,
    performed_on: "2020-05-01",
    performer_employee_id: driver,
    kind: "operation_check",
    result: "working",
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
  }
  expect(await save(`${root}/maintenances`, maintenance)).toMatchObject({ status: 200 })
  expect((await list(`${root}/maintenances?detector_id=${detector.id}`)).data).toHaveLength(1)
  expect((await list(`${root}/maintenances?detector_id=${crypto.randomUUID()}`)).data).toEqual([])
  expect(
    await save(`${root}/maintenances`, {
      ...maintenance,
      id: crypto.randomUUID(),
      detector_id: crypto.randomUUID(),
    }),
  ).toMatchObject({ status: 404 })
  const log = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    driver_employee_id: driver,
    vehicle_id: vehicle.id,
    started_at: "2020-05-01T09:00:00+09:00",
    ended_at: "2020-05-01T10:00:00+09:00",
    distance_km: 12.5,
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
  }
  expect(await save(`${root}/logs`, log)).toMatchObject({ status: 200 })
  for (const [patch, code] of [
    [{ vehicle_id: crypto.randomUUID() }, "vehicle_not_found"],
    [{ driver_employee_id: crypto.randomUUID() }, "employee_not_found"],
  ] as const) {
    expect(await save(`${root}/logs`, { ...log, ...patch, id: crypto.randomUUID() })).toMatchObject(
      {
        status: 404,
        text: expect.stringContaining(code),
      },
    )
  }
  expect(
    await save("asset/vehicles", {
      ...vehicle,
      expected_revision: 1,
      status: "out_of_service",
      effective_on: "2020-05-02",
    }),
  ).toMatchObject({ status: 200 })
  expect(
    await save("asset/vehicles", {
      ...vehicle,
      expected_revision: 2,
      effective_on: "2020-05-03",
      voluntary_insurance_expires_on: "2030-01-01",
    }),
  ).toMatchObject({ status: 200 })
  expect((await list(`${root}/logs?vehicle_id=${vehicle.id}`)).data).toMatchObject([
    { id: log.id, distance_km: 12.5, vehicle_revision: 1 },
  ])
  expect((await list(`${root}/detectors?home_base=Branch`)).data).toEqual([])
})

test("確認の無い日誌は本人の分に絞り、前後を区別し、確認の取消を反映する", async () => {
  const { save, list, call, grant, vehicle, driver, reader, checkOf, today, detector } =
    await prepared()
  const path = `${root}/logs`
  const log = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    driver_employee_id: driver,
    vehicle_id: vehicle.id,
    started_at: "2020-05-01T09:00:00+09:00",
    ended_at: "2020-05-01T10:00:00+09:00",
    distance_km: null,
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
  }
  expect((await save(path, log)).status).toBe(200)
  const missing = async (phase: string) => (await list(`${path}?missing_check=${phase}`)).data
  expect(await missing("before")).toEqual([])
  expect((await call(`${path}?history=true&id=${log.id}&missing_check=after`)).status).toBe(400)
  await grant("driving:read:all").run()
  expect((await save(checks, checkOf(reader))).status).toBe(200)
  expect(await missing("before")).toMatchObject([{ id: log.id }])
  const inspect = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    detector_id: detector.id,
    performed_on: "2020-04-30",
    performer_employee_id: driver,
    kind: "operation_check",
    result: "working",
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
  }
  const check = checkOf(driver)
  expect((await save(checks, check)).status).toBe(200)
  expect(await missing("before")).toHaveLength(1)
  expect((await save(root + "/maintenances", inspect)).status).toBe(200)
  expect(await missing("before")).toEqual([])
  const failed = {
    ...inspect,
    id: crypto.randomUUID(),
    performed_on: "2020-05-01",
    result: "not_working",
  }
  expect((await save(root + "/maintenances", failed)).status).toBe(200)
  expect(await missing("before")).toHaveLength(1)
  expect(
    (
      await save(root + "/maintenances", {
        ...failed,
        expected_revision: 1,
        status: "voided",
        reason: "誤記",
      })
    ).status,
  ).toBe(200)
  expect(await missing("before")).toEqual([])
  expect(await missing("after")).toHaveLength(1)
  expect(
    (await save(checks, { ...check, expected_revision: 1, status: "voided", reason: "訂正" }))
      .status,
  ).toBe(200)
  expect(await missing("before")).toHaveLength(1)
  expect(
    (await save(checks, checkOf(driver, { checked_at: "2020-05-01T12:00:00+09:00" }))).status,
  ).toBe(200)
  expect(await missing("before")).toHaveLength(1)
  expect(
    (
      await save(
        checks,
        checkOf(driver, { checked_at: "2020-05-01T08:00:00+09:00", phase: "after" }),
      )
    ).status,
  ).toBe(200)
  expect(await missing("after")).toHaveLength(1)
  expect(
    (await save(checks, checkOf(driver, { checked_at: "2020-04-30T23:50:00+09:00" }))).status,
  ).toBe(200)
  expect(await missing("before")).toHaveLength(1)
  const duty = { from: "2020-04-30T23:30:00+09:00", to: "2020-05-01T10:30:00+09:00" }
  expect(
    (await save(path, { ...log, duty, expected_revision: 1, reason: "業務期間" })).status,
  ).toBe(200)
  expect(await missing("before")).toEqual([])
  expect(
    (await save(path, { ...log, expected_revision: 2, status: "voided", reason: "訂正" })).status,
  ).toBe(200)
  expect(await missing("after")).toEqual([])
})

test("選任中の管理者が計画を立て、計画の運転者と交代者の点呼を記録し、教育を受けた人ごとに履歴を残す", async () => {
  const { save, list, reader, driver, vehicle, today, db, remove, grant } = await prepared()
  const path = `${root}/activities`
  const manager = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    employee_id: reader,
    role: "manager",
    home_base: "Head office",
    starts_on: "2020-04-01",
    ends_on: null,
    appointment_notice: null,
    dismissal_notice: null,
    status: "designated",
    reason: null,
  }
  const common = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    driver_employee_id: driver,
    status: "recorded",
    recorded_on: today,
    reason: null,
  }
  const plan = {
    ...common,
    vehicle_id: vehicle.id,
    kind: "plan",
    relief_driver_employee_id: reader,
    started_at: "2021-04-01T08:00:00+09:00",
    ended_at: "2021-04-01T11:00:00+09:00",
    route: "Office to warehouse",
  }
  expect((await save(path, plan)).status).toBe(403)
  expect((await save(`${root}/managers`, manager)).status).toBe(200)
  expect((await save(path, { ...plan, vehicle_id: crypto.randomUUID() })).status).toBe(404)
  expect(
    (await save(path, { ...plan, relief_driver_employee_id: crypto.randomUUID() })).status,
  ).toBe(404)
  expect((await save(path, { ...plan, relief_driver_employee_id: driver })).status).toBe(409)
  expect((await save(path, { ...plan, ended_at: plan.started_at })).status).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await save(path, plan, key)).toMatchObject({ status: 200 })
  }
  expect((await save(path, { ...plan, route: "Changed" }, key)).status).toBe(409)
  expect((await remove("asset/vehicles", vehicle.id, 1)).status).toBe(409)
  const check = {
    ...common,
    id: crypto.randomUUID(),
    driver_employee_id: reader,
    vehicle_id: vehicle.id,
    kind: "roll_call",
    conducted_at: "2021-04-01T07:45:00+09:00",
    plan: { id: plan.id, revision: 1 },
    decision: "hold",
    instruction: "Wait for weather to clear",
  }
  expect((await save(path, { ...check, conducted_at: "2099-04-01T00:00:00Z" })).status).toBe(409)
  expect((await save(path, { ...check, plan: { id: plan.id, revision: 2 } })).status).toBe(409)
  expect((await save(path, check)).status).toBe(200)
  const revised = {
    ...plan,
    expected_revision: 1,
    relief_driver_employee_id: null,
    reason: "Reassigned",
  }
  expect((await save(path, revised)).status).toBe(200)
  expect((await save(path, { ...check, id: crypto.randomUUID() })).status).toBe(409)
  expect(
    (await save(path, { ...check, id: crypto.randomUUID(), plan: { id: plan.id, revision: 2 } }))
      .status,
  ).toBe(409)
  expect(
    (
      await save(path, {
        ...check,
        expected_revision: 1,
        status: "voided",
        reason: "Duplicate call",
      })
    ).status,
  ).toBe(200)
  const training = {
    ...common,
    id: crypto.randomUUID(),
    kind: "training",
    started_at: plan.started_at,
    ended_at: plan.ended_at,
    topic: "Turning safely",
    instructor_employee_id: reader,
  }
  expect((await save(path, { ...training, ended_at: "2099-04-01T00:00:00Z" })).status).toBe(409)
  expect((await save(path, training)).status).toBe(200)
  expect(
    (
      await save(path, {
        ...training,
        expected_revision: 1,
        status: "voided",
        reason: "Wrong event",
      })
    ).status,
  ).toBe(200)
  expect((await save(path, { ...training, expected_revision: 2, reason: "Attempt" })).status).toBe(
    409,
  )
  expect((await list(`${path}?kind=training`)).data).toMatchObject([
    { id: training.id, status: "voided" },
  ])
  expect((await list(`${path}?vehicle_id=${vehicle.id}`)).data).toHaveLength(2)
  expect((await list(`${path}?id=${plan.id}&history=true`)).data).toHaveLength(2)
  expect(
    (
      await save(`${root}/managers`, {
        ...manager,
        expected_revision: 1,
        ends_on: "2020-06-01",
        reason: "Reassigned",
      })
    ).status,
  ).toBe(200)
  expect((await save(path, { ...training, id: crypto.randomUUID() })).status).toBe(403)
  expect((await list(path)).data).toMatchObject([{ id: check.id }])
  expect((await list(`${path}?id=${plan.id}&history=true`)).data).toMatchObject([{ revision: 1 }])
  await grant("driving:read:all").run()
  expect((await list(path)).data).toHaveLength(3)
  expect((await save(path, { ...training, id: crypto.randomUUID() })).status).toBe(403)
  await expect(db.prepare("DELETE FROM driving_activity_revisions").run()).rejects.toThrow()
  await expect(
    db.prepare("UPDATE driving_activity_revisions SET recorded_at='changed'").run(),
  ).rejects.toThrow()
  expect(
    await db
      .prepare(
        "SELECT count(*) AS n FROM system_audit_events WHERE action = 'driving_activity.record.saved'",
      )
      .first("n"),
  ).toBe(6)
})

test("保存末日は確認日ではなく最新の記録日から求め、過ぎた分だけを権限の範囲で点検できる", async () => {
  const { checkOf, reader, driver, db, person, today, list, grant, save, call } = await prepared()
  const make = async (who: unknown, day: string) => {
    const record = checkOf(who, { recorded_on: day })
    await db
      .prepare(`INSERT INTO driving_alcohol_check_revisions
    (record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
    VALUES(?,1,?,?,?,?,?)`)
      .bind(
        record.id,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        day + "T12:00:00Z",
        JSON.stringify(record),
      )
      .run()
    return record
  }
  const old = await make(reader, "2022-04-01")
  await make(reader, "2022-03-31")
  const leap = await make(reader, "2024-02-29")
  await make(driver, "2022-04-01")
  const before = (day: string) => `${checks}?retention_ended_before=${day}`
  expect((await list(before("2023-04-01"))).data).toEqual([])
  expect((await list(before("2023-04-02"))).data).toMatchObject([
    { id: old.id, retain_until: "2023-04-01" },
  ])
  expect((await list(before("2025-03-01"))).data).toHaveLength(1)
  expect((await list(before("2025-03-02"))).data).toHaveLength(2)
  expect((await call(before("2099-01-01"))).status).toBe(400)
  expect((await call(before(today) + "&history=true&id=" + String(old.id))).status).toBe(400)
  expect((await call(before(today) + "&driver_employee_id=" + String(driver))).status).toBe(403)
  expect(
    (
      await save(checks, {
        ...old,
        expected_revision: 1,
        status: "voided",
        recorded_on: today,
        reason: "Corrected",
      })
    ).status,
  ).toBe(200)
  expect((await list(before(today))).data).toMatchObject([
    { id: leap.id, retain_until: "2025-03-01" },
  ])
  await grant("driving:read:all").run()
  expect((await list(before(today))).data).toHaveLength(2)
})

test("従業員IDの移行前の確認と日誌を版ごと保ち、移行後も本人の確認だけを開示する", async () => {
  const name = "0171_employee_ids_driving_targets.sql"
  const read = (file: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, file), "utf8")
  const schema = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql") && file < name)
    .sort()
    .map(read)
    .join("\n")
  const db = await createLocalD1Database({ schema })
  const api = await prepared(undefined, db)
  const key = crypto.randomUUID()
  const old = api.checkOf(api.reader)
  const log = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    driver_employee_id: api.reader,
    vehicle_id: api.vehicle.id,
    started_at: "2020-05-01T09:00:00+09:00",
    ended_at: "2020-05-01T10:00:00+09:00",
    distance_km: 12.5,
    note: null,
    recorded_on: api.today,
    status: "recorded",
    reason: null,
  }
  const logs = root + "/logs"
  expect(await api.save(checks, old, key)).toMatchObject({ status: 200 })
  expect(await api.save(logs, log)).toMatchObject({ status: 200 })
  expect(
    await api.save(logs, { ...log, expected_revision: 1, reason: "Correction", distance_km: 13 }),
  ).toMatchObject({ status: 200 })
  const rows = async () =>
    db
      .prepare(
        "SELECT * FROM driving_alcohol_check_revisions UNION ALL SELECT * FROM driving_log_revisions ORDER BY record_id,revision",
      )
      .all()
  const before = (await rows()).results
  expect(before).toHaveLength(3)
  await execSql(db, read(name))
  expect((await rows()).results).toEqual(before)
  expect(await api.save(checks, old, key)).toMatchObject({ status: 200 })
  expect((await api.list(logs + "?history=true&id=" + log.id)).data).toHaveLength(2)
  for (const table of ["driving_log_revisions", "driving_alcohol_check_revisions"]) {
    await expect(db.prepare("DELETE FROM " + table).run()).rejects.toThrow(
      /catalog_revision_retained/,
    )
    await expect(db.prepare("UPDATE " + table + " SET revision=revision").run()).rejects.toThrow(
      /catalog_revision_immutable/,
    )
  }
  const migrated = await addMigratedEmployee(api)
  const employee = migrated.employeeId
  const check = api.checkOf(employee)
  expect(await api.save(checks, check)).toMatchObject({ status: 200 })
  expect(
    await api.save(logs, { ...log, id: crypto.randomUUID(), driver_employee_id: employee }),
  ).toMatchObject({ status: 200 })
  const filtered = checks + "?driver_employee_id=" + encodeURIComponent(employee)
  expect((await api.call(filtered)).status).toBe(403)
  const mine = await api.call(filtered, undefined, undefined, undefined, undefined, migrated)
  expect(await mine.json()).toMatchObject({
    data: [{ driver_employee_id: employee, id: check.id }],
  })
  expect(
    await api.save(checks, api.checkOf(api.reader, { checker_employee_id: employee })),
  ).toMatchObject({ status: 200 })
  expect(await api.save(checks, api.checkOf(employee.toLowerCase()))).toMatchObject({ status: 404 })
  expect(await api.save(checks, api.checkOf("bad id"))).toMatchObject({ status: 400 })
})
