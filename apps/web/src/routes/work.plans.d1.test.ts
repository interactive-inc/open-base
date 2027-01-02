import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { RecordPlanPhase } from "@open-base/core/delivery/plan/application/record-plan-phase"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"

const phases = "work/plans/phases"
const reports = "work/plans/reports"
const projects = "work/projects"
const features = "plan,project,counterparty,organization"
const all = ["plan:read", "plan:write", "plan:report"]

type Json = Record<string, unknown>
type Person = Readonly<{ employeeId: string; accountId: string }>

/** 一人目に全ての権限と案件の権限を、残りの人に `others` の権限を付け、進行中の案件を一つ作る。 */
async function setup(others: string[] = all, database?: D1Database) {
  const api = await employedApiFixture(
    "/",
    features,
    [
      ...all,
      "project:read",
      "project:write",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
    ],
    0,
    database ? { DB: database } : {},
  )
  const { subjectOf, db, fixture, call } = api
  const role = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:member','custom','Member',0,0)",
      )
      .bind(role),
    ...others.map((key) =>
      db
        .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
        .bind(role, key),
    ),
    ...fixture.people
      .slice(1)
      .map((person) =>
        db
          .prepare(
            "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
          )
          .bind(crypto.randomUUID(), person.accountId, role),
      ),
  ])
  const as = (who: Person, path: string, record?: unknown, key?: string, enabled?: string) =>
    call(path, record, key, enabled, undefined, who as never)
  const remove = (who: Person, path: string, revision: number) =>
    call(
      `${path}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      who as never,
      undefined,
      {},
      "DELETE",
    )
  const read = async (who: Person, path: string) => {
    const response = await as(who, path)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Json[] }).data
  }
  const message = async (response: Response) => {
    expect(response.status).toBe(409)
    return (await response.json()) as { error?: { message?: string }; message?: string }
  }
  const [owner, member, other] = fixture.people as unknown as [Person, Person, Person]
  const customer = {
    id: crypto.randomUUID(),
    name: "Example Customer",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  expect((await as(owner, "external/counterparties", await subjectOf(customer))).status).toBe(200)
  const project = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "project",
    name: "Website renewal",
    customer_id: customer.id,
    offering_id: null,
    owner_employee_id: owner.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    work_items: [],
    reason: "Start",
  }
  expect((await as(owner, projects, project)).status).toBe(200)
  return { ...api, as, remove, read, message, owner, member, other, project }
}

function phase(projectId: string, extra: Json = {}) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    project_id: projectId,
    parent_id: null,
    kind: "phase" as const,
    name: "Design",
    description: "",
    assignee_id: null,
    starts_on: "2020-04-01",
    ends_on: "2020-04-30",
    depends_on: [] as string[],
    progress: "not_started" as const,
    action: "register" as const,
    reason: "Plan",
    ...extra,
  }
}

function report(phaseId: string, extra: Json = {}) {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    phase_id: phaseId,
    reported_on: "2020-04-02",
    minutes: 240,
    work: "Drafted the screen list",
    issues: "Waiting for the logo files",
    action: "record",
    reason: "Daily report",
    ...extra,
  }
}

/** HTTP を通さずに工程の保存を呼ぶための部品。 */
function direct(db: D1Database, owner: Person) {
  return withRevisionAccess(createContext(db), {
    db,
    guards: [],
    accountId: owner.accountId,
    requestId: crypto.randomUUID(),
    now: new Date(),
    disclose: async () => {},
    audit: () => [],
  })
}

const revise = (record: ReturnType<typeof phase>, revision: number, extra: Json = {}) => ({
  ...record,
  expected_revision: revision,
  action: "revise" as const,
  reason: "Replan",
  ...extra,
})

const refused = async (response: Response, code: string) => {
  expect(response.status).toBe(409)
  expect(await response.text()).toContain(code)
}

test("工程と節目の当初の予定と現在の予定を比べ、遅れの影響を後の工程と親の工程へたどる", async () => {
  const { as, read, owner, project } = await setup()
  const design = phase(project.id)
  const screens = phase(project.id, { parent_id: design.id, name: "Screens" })
  const build = phase(project.id, {
    name: "Build",
    starts_on: "2020-05-01",
    ends_on: "2020-06-30",
    depends_on: [design.id],
  })
  const launch = phase(project.id, {
    kind: "milestone",
    name: "Launch",
    starts_on: "2020-07-01",
    ends_on: "2020-07-01",
    depends_on: [build.id],
  })
  const dropped = phase(project.id, { name: "Dropped", depends_on: [design.id] })
  for (const record of [design, screens, build, launch, dropped]) {
    expect((await as(owner, phases, record)).status).toBe(200)
  }
  // 節目は一日で、子を持たない。木は3段まで。
  expect(
    (await as(owner, phases, phase(project.id, { kind: "milestone", ends_on: "2020-04-02" })))
      .status,
  ).toBe(400)
  expect((await as(owner, phases, phase(project.id, { parent_id: launch.id }))).status).toBe(409)
  const wireframes = phase(project.id, { parent_id: screens.id, name: "Wireframes" })
  expect((await as(owner, phases, wireframes)).status).toBe(200)
  const deeper = await as(owner, phases, phase(project.id, { parent_id: wireframes.id }))
  expect(deeper.status).toBe(409)
  expect(await deeper.text()).toContain("plan_hierarchy_too_deep")
  expect(
    (await as(owner, phases, { ...dropped, expected_revision: 1, action: "cancel" })).status,
  ).toBe(200)

  const delayed = revise(design, 1, { ends_on: "2020-05-10" })
  expect((await as(owner, phases, delayed)).status).toBe(200)
  const [current] = await read(owner, `${phases}?id=${design.id}`)
  expect(current).toMatchObject({
    revision: 2,
    ends_on: "2020-05-10",
    baseline: { starts_on: "2020-04-01", ends_on: "2020-04-30" },
    start_variance_days: 0,
    end_variance_days: 10,
  })
  expect(
    (await read(owner, `${phases}?id=${design.id}&history=true`)).map((row) => row.revision),
  ).toEqual([2, 1])
  expect((await read(owner, `${phases}?parent_id=${design.id}`)).map((row) => row.id)).toEqual([
    screens.id,
  ])

  const impact = await as(owner, `${phases}/${wireframes.id}/impact`)
  expect(impact.status).toBe(200)
  const body = (await impact.json()) as { affected: Json[] }
  // 取り消した工程は数えず、遅れを伝えない。
  expect(body.affected.map((row) => [row.id, row.distance, row.relation])).toEqual([
    [screens.id, 1, "parent"],
    [design.id, 2, "parent"],
    [build.id, 3, "dependency"],
    [launch.id, 4, "dependency"],
  ])
  expect((await as(owner, `${phases}/${crypto.randomUUID()}/impact`)).status).toBe(404)
})

test("依存の循環はドメインとデータベースの両方で拒否し、取り消した工程を新しく前に置かない", async () => {
  const { as, db, owner, project } = await setup()
  const first = phase(project.id)
  const second = phase(project.id, { depends_on: [first.id] })
  const third = phase(project.id, { depends_on: [second.id] })
  for (const record of [first, second, third]) {
    expect((await as(owner, phases, record)).status).toBe(200)
  }
  const cycle = await as(owner, phases, revise(first, 1, { depends_on: [third.id] }))
  expect(cycle.status).toBe(409)
  expect(await cycle.text()).toContain("plan_dependency_cycle")
  expect((await as(owner, phases, revise(first, 1, { depends_on: [first.id] }))).status).toBe(400)
  // 無い工程は前に置けない。
  expect(
    (await as(owner, phases, revise(first, 1, { depends_on: [crypto.randomUUID()] }))).status,
  ).toBe(409)

  // API を通さない書込みでも、データベースが循環を拒否する。
  const snapshot = {
    ...revise(first, 1, { depends_on: [third.id] }),
    depth: 1,
    status: "active",
  }
  await expect(
    db
      .prepare(
        "INSERT INTO plan_phase_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,2,?,?,?,?,?)",
      )
      .bind(
        first.id,
        owner.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run(),
  ).rejects.toThrow(/plan_dependency_cycle/)

  // 取り消した工程に依存していた工程は記録を残し、その依存のまま変更できるが、新しくは前に置けない。
  expect(
    (await as(owner, phases, { ...second, expected_revision: 1, action: "cancel", reason: "Drop" }))
      .status,
  ).toBe(200)
  expect((await as(owner, phases, revise(third, 1, { name: "Renamed" }))).status).toBe(200)
  const unavailable = await as(owner, phases, phase(project.id, { depends_on: [second.id] }))
  expect(unavailable.status).toBe(409)
  expect(await unavailable.text()).toContain("plan_dependency_unavailable")
  expect((await as(owner, phases, revise(second, 2, {}))).status).toBe(409)
})

test("同時に逆向きの依存を足すと、一方だけが保存される", async () => {
  const { as, read, owner, project } = await setup()
  const left = phase(project.id, { name: "Left" })
  const right = phase(project.id, { name: "Right" })
  for (const record of [left, right]) {
    expect((await as(owner, phases, record)).status).toBe(200)
  }
  const racing = [
    revise(left, 1, { depends_on: [right.id] }),
    revise(right, 1, { depends_on: [left.id] }),
  ]
  const raced = await Promise.all(racing.map((body) => as(owner, phases, body)))
  expect(raced.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await raced.find((response) => response.status === 409)!.text()).toContain(
    "plan_dependency_cycle",
  )
  const rows = await read(owner, `${phases}?project_id=${project.id}`)
  expect(rows.filter((row) => (row.depends_on as string[]).length > 0)).toHaveLength(1)
})

test("両方が循環の無い依存の図を読んだ後に保存しても、データベースが後の保存を取り消す", async () => {
  const { as, db, owner, project } = await setup()
  const left = phase(project.id, { name: "Left" })
  const right = phase(project.id, { name: "Right" })
  for (const record of [left, right]) {
    expect((await as(owner, phases, record)).status).toBe(200)
  }
  const context = direct(db, owner)
  const repository = new PlanPhaseRepository(context)
  // 二つの保存は、どちらも相手の依存を読み終えるまで保存を待つ。
  let release: () => void = () => {}
  const barrier = new Promise<void>((resolve) => {
    let waiting = 2
    release = () => {
      waiting -= 1
      if (waiting === 0) {
        resolve()
      }
    }
  })
  const phasesPort = Object.assign(new PlanPhaseRepository(createContext(db)), {
    load: repository.load.bind(repository),
    graph: async (projectId: string) => {
      const graph = await repository.graph(projectId)
      release()
      return graph
    },
    save: async (...args: Parameters<PlanPhaseRepository["save"]>) => {
      await barrier
      return repository.save(...args)
    },
  })
  const results = await Promise.all(
    [revise(left, 1, { depends_on: [right.id] }), revise(right, 1, { depends_on: [left.id] })].map(
      (command) =>
        new RecordPlanPhase(context, {
          phasesRepository: phasesPort,
        }).execute({
          ...command,
          key: crypto.randomUUID(),
          isAssigneeActive: true,
          isProjectOpen: true,
        }),
    ),
  )
  expect(results.filter((result) => !(result instanceof ApplicationError))).toHaveLength(1)
  expect(results.filter((result) => result instanceof ApplicationError)).toMatchObject([
    { constructor: ConflictError, code: "plan_dependency_cycle" },
  ])
})

test("作業報告は工程の担当者が今日までの日に一件だけ記録し、本人だけが訂正し、工数を書き換えない", async () => {
  const { as, read, owner, member, other, project } = await setup()
  const unknown = await as(owner, phases, phase(project.id, { assignee_id: crypto.randomUUID() }))
  expect(unknown.status).toBe(409)
  expect(await unknown.text()).toContain("plan_assignee_unavailable")
  const work = phase(project.id, { assignee_id: member.employeeId })
  expect((await as(owner, phases, work)).status).toBe(200)

  const daily = report(work.id)
  const notAssigned = await as(other, reports, daily)
  expect(notAssigned.status).toBe(409)
  expect(await notAssigned.text()).toContain("plan_reporter_not_assigned")
  expect((await as(member, reports, { ...daily, reported_on: "2999-01-01" })).status).toBe(409)
  const key = crypto.randomUUID()
  expect((await as(member, reports, daily, key)).status).toBe(200)
  // 同じ鍵の再送は同じ版を返し、内容を変えた再送は拒否する。
  expect(await (await as(member, reports, daily, key)).json()).toEqual({
    id: daily.id,
    revision: 1,
  })
  expect((await as(member, reports, { ...daily, minutes: 60 }, key)).status).toBe(409)
  const duplicate = await as(member, reports, { ...daily, id: crypto.randomUUID() })
  expect(duplicate.status).toBe(409)
  expect(await duplicate.text()).toContain("plan_report_duplicate")

  const corrected = { ...daily, expected_revision: 1, action: "correct", minutes: 300 }
  expect((await as(other, reports, corrected)).status).toBe(409)
  expect((await as(member, reports, { ...corrected, reported_on: "2020-04-03" })).status).toBe(409)
  expect((await as(member, reports, corrected)).status).toBe(200)
  const voided = { ...corrected, expected_revision: 2, action: "void", reason: "Wrong phase" }
  expect((await as(member, reports, { ...voided, work: "Other" })).status).toBe(409)
  expect((await as(member, reports, voided)).status).toBe(200)
  expect((await as(member, reports, { ...voided, expected_revision: 3 })).status).toBe(409)
  // 取り消した後は、同じ日にもう一度記録できる。
  expect((await as(member, reports, { ...daily, id: crypto.randomUUID() })).status).toBe(200)

  const listed = await read(owner, `${reports}?phase_id=${work.id}&from=2020-04-01&to=2020-04-30`)
  expect(listed).toHaveLength(2)
  expect(listed[0]).toMatchObject({ project_id: project.id, reporter_id: member.employeeId })
  expect(await read(owner, `${reports}?reporter_id=${other.employeeId}`)).toEqual([])
  // 報告の時間は案件の実績に数えない。
  const [current] = await read(owner, `${projects}?kind=project&id=${project.id}`)
  expect(current).toMatchObject({ actual_minutes: 0 })

  // 担当を外れた人は新しく記録できない。
  expect((await as(owner, phases, revise(work, 1, { assignee_id: other.employeeId }))).status).toBe(
    200,
  )
  expect((await as(member, reports, report(work.id, { reported_on: "2020-04-05" }))).status).toBe(
    409,
  )
  expect((await as(other, reports, report(work.id, { reported_on: "2020-04-05" }))).status).toBe(
    200,
  )
})

test("担当交代後の訂正と、受注割当のない案件の再開後の訂正を別の版に残す", async () => {
  const { as, read, owner, member, other, project } = await setup()
  const work = phase(project.id, { assignee_id: member.employeeId })
  expect((await as(owner, phases, work)).status).toBe(200)
  const daily = report(work.id)
  expect((await as(member, reports, daily)).status).toBe(200)
  expect((await as(owner, phases, revise(work, 1, { assignee_id: other.employeeId }))).status).toBe(
    200,
  )
  const change = {
    ...daily,
    expected_revision: 1,
    action: "correct",
    minutes: 300,
    reason: "First correction",
  }
  expect((await as(other, reports, change)).status).toBe(409)
  expect((await as(member, reports, change)).status).toBe(200)
  const close = { ...project, status: "completed", expected_revision: 1, reason: "Done" }
  expect((await as(owner, projects, close)).status).toBe(200)
  const final = {
    ...change,
    expected_revision: 2,
    minutes: 290,
    reason: "Correct time after review",
  }
  expect((await as(member, reports, final)).status).toBe(409)
  expect(
    (
      await as(owner, projects, {
        ...project,
        expected_revision: 2,
        reason: "Reopen to correct report",
      })
    ).status,
  ).toBe(200)
  expect((await as(member, reports, final)).status).toBe(200)
  expect(
    (await as(owner, projects, { ...close, expected_revision: 3, reason: "Checked correction" }))
      .status,
  ).toBe(200)
  const history = await read(owner, reports + "?id=" + daily.id + "&history=true")
  expect(history.map((item) => item.revision)).toEqual([3, 2, 1])
})

test("完了した案件には工程も作業報告も足せず、締める前に保存した版の再送は同じ版を返す", async () => {
  const { as, read, owner, project } = await setup()
  const work = phase(project.id, { assignee_id: owner.employeeId })
  const phaseKey = crypto.randomUUID()
  const reportKey = crypto.randomUUID()
  expect((await as(owner, phases, work, phaseKey)).status).toBe(200)
  const daily = report(work.id)
  expect((await as(owner, reports, daily, reportKey)).status).toBe(200)
  const completed = { ...project, expected_revision: 1, status: "completed", reason: "Done" }
  expect((await as(owner, projects, completed)).status).toBe(200)

  for (const response of [
    await as(owner, phases, phase(project.id)),
    await as(owner, phases, revise(work, 1, { progress: "done" })),
    await as(owner, reports, report(work.id, { reported_on: "2020-04-03" })),
    await as(owner, reports, { ...daily, expected_revision: 1, action: "correct", minutes: 1 }),
  ]) {
    expect(response.status).toBe(409)
    expect(await response.text()).toContain("plan_project_unavailable")
  }
  // 締めた後も記録は読める。
  expect(await read(owner, `${phases}?project_id=${project.id}`)).toHaveLength(1)
  expect(await read(owner, `${reports}?project_id=${project.id}`)).toHaveLength(1)
  // 無い案件にも作れない。
  await refused(await as(owner, phases, phase(crypto.randomUUID())), "plan_project_unavailable")
  // 工程の案件は、送られた案件ではなく保存済みの版の案件で確かめる。
  const elsewhere = { ...project, id: crypto.randomUUID() }
  expect((await as(owner, projects, elsewhere)).status).toBe(200)
  await refused(
    await as(owner, phases, revise(work, 1, { project_id: elsewhere.id })),
    "plan_project_unavailable",
  )
  // 無い工程には報告できない。
  await refused(await as(owner, reports, report(crypto.randomUUID())), "plan_phase_unavailable")
  for (const [path, record, key] of [
    [phases, work, phaseKey],
    [reports, daily, reportKey],
  ] as const) {
    const resent = await as(owner, path, record, key)
    expect(resent.status).toBe(200)
    expect(await resent.json()).toEqual({ id: record.id, revision: 1 })
  }
})

test("参照、管理、記録の権限と前提の機能を分け、版の更新と参照の残る工程の削除はデータベースが拒否する", async () => {
  const { as, db, owner, member, project } = await setup(["plan:read"])
  const work = phase(project.id, { assignee_id: member.employeeId })
  expect((await as(member, phases, work)).status).toBe(403)
  expect((await as(owner, phases, work)).status).toBe(200)
  expect((await as(member, `${phases}?project_id=${project.id}`)).status).toBe(200)
  expect((await as(member, reports, report(work.id))).status).toBe(403)
  // 案件の機能が無効なら、工程の機能も無効になる。
  expect(
    (await as(owner, phases, undefined, undefined, "plan,counterparty,organization")).status,
  ).toBe(404)
  expect(
    (await as(owner, phases, undefined, undefined, "project,counterparty,organization")).status,
  ).toBe(404)

  const parent = phase(project.id, { name: "Parent" })
  expect((await as(owner, phases, parent)).status).toBe(200)
  const child = phase(project.id, { parent_id: parent.id, name: "Child" })
  expect((await as(owner, phases, child)).status).toBe(200)
  const busy = await as(owner, phases, { ...parent, expected_revision: 1, action: "cancel" })
  expect(busy.status).toBe(409)
  expect(await busy.text()).toContain("plan_phase_has_children")
  // 案件、親、種類は変えられない。
  expect((await as(owner, phases, revise(child, 1, { parent_id: null }))).status).toBe(409)
  expect(
    (await as(owner, phases, revise(child, 1, { project_id: crypto.randomUUID() }))).status,
  ).toBe(409)

  await expect(
    db
      .prepare("UPDATE plan_phase_revisions SET recorded_at = 'x' WHERE record_id = ?")
      .bind(work.id)
      .run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  // 子の残る工程は、API を通さない削除でもデータベースが拒否する。
  await expect(
    db.prepare("DELETE FROM plan_phase_revisions WHERE record_id = ?").bind(parent.id).run(),
  ).rejects.toThrow(/plan_phase_referenced/)
})

const audited = (db: D1Database, action: string, id: string) =>
  db
    .prepare("SELECT count(*) AS count FROM system_audit_events WHERE action = ? AND target_id = ?")
    .bind(action, id)
    .first<number>("count")

test("工程は子、後の工程、作業報告が残らなければ全ての版ごと消せる", async () => {
  const { as, remove, read, db, owner, member, project } = await setup(["plan:read"])
  const parent = phase(project.id, { name: "Parent" })
  const child = phase(project.id, { parent_id: parent.id, name: "Child" })
  const after = phase(project.id, { name: "After", depends_on: [parent.id] })
  const reported = phase(project.id, { name: "Reported", assignee_id: owner.employeeId })
  for (const record of [parent, child, after, reported]) {
    expect((await as(owner, phases, record)).status).toBe(200)
  }
  expect((await as(owner, reports, report(reported.id))).status).toBe(200)

  // 管理の権限が無い人は消せず、無い工程は 404 にする。
  expect((await remove(member, `${phases}/${parent.id}`, 1)).status).toBe(403)
  expect((await remove(owner, `${phases}/${crypto.randomUUID()}`, 1)).status).toBe(404)
  // 古い版を前提にした削除は拒否する。
  await refused(await remove(owner, `${phases}/${parent.id}`, 2), "plan_phase_revision_conflict")
  // 子、後の工程、作業報告の残る工程は消さない。
  await refused(await remove(owner, `${phases}/${parent.id}`, 1), "plan_phase_has_children")
  // 取り消した子も残る限り親を消さない。子を消せば次は後の工程が残る。
  expect(
    (await as(owner, phases, { ...child, expected_revision: 1, action: "cancel" })).status,
  ).toBe(200)
  await refused(await remove(owner, `${phases}/${parent.id}`, 1), "plan_phase_has_children")
  const removed = await remove(owner, `${phases}/${child.id}`, 2)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: child.id, deleted_revisions: 2 })
  await refused(await remove(owner, `${phases}/${parent.id}`, 1), "plan_phase_has_dependents")
  await refused(await remove(owner, `${phases}/${reported.id}`, 1), "plan_phase_has_reports")
  // 依存を外せば消せる。
  expect((await as(owner, phases, revise(after, 1, { depends_on: [] }))).status).toBe(200)
  expect((await remove(owner, `${phases}/${parent.id}`, 1)).status).toBe(200)
  expect(await read(owner, `${phases}?id=${parent.id}&history=true`)).toEqual([])
  expect((await remove(owner, `${phases}/${parent.id}`, 1)).status).toBe(404)
  expect(await audited(db, "plan_phase.record.deleted", parent.id)).toBe(0)
  expect(await audited(db, "plan_phase.record.deleted", child.id)).toBe(0)
  // 断った削除は記録を残さない。
  expect(await audited(db, "plan_phase.record.deleted", reported.id)).toBe(0)

  // 消した工程は依存の先にできない。
  const dangling = await as(owner, phases, revise(after, 2, { depends_on: [parent.id] }))
  expect(dangling.status).toBe(409)
})

test("作業報告は誰でも消せ、訂正で同じ案件の自分が担当する工程へ移せる", async () => {
  const { as, remove, read, db, owner, member, other, project } = await setup()
  const wrong = phase(project.id, { name: "Wrong", assignee_id: member.employeeId })
  const right = phase(project.id, { name: "Right", assignee_id: member.employeeId })
  const others = phase(project.id, { name: "Others", assignee_id: other.employeeId })
  for (const record of [wrong, right, others]) {
    expect((await as(owner, phases, record)).status).toBe(200)
  }
  const daily = report(wrong.id)
  expect((await as(member, reports, daily)).status).toBe(200)

  const move = {
    ...daily,
    expected_revision: 1,
    action: "correct",
    phase_id: right.id,
    reason: "Wrong phase",
  }
  // 自分が担当していない工程へは移せない。
  const notAssigned = await as(member, reports, { ...move, phase_id: others.id })
  await refused(notAssigned, "plan_reporter_not_assigned")
  // 同じ工程と日に自分の報告があれば移せない。
  const sameDay = report(right.id)
  expect((await as(member, reports, sameDay)).status).toBe(200)
  await refused(await as(member, reports, move), "plan_report_duplicate")
  expect(
    (await as(member, reports, { ...sameDay, expected_revision: 1, action: "void" })).status,
  ).toBe(200)
  expect((await as(member, reports, move)).status).toBe(200)
  expect((await read(owner, `${reports}?phase_id=${right.id}`)).map((row) => row.id)).toEqual(
    expect.arrayContaining([daily.id]),
  )
  expect(await read(owner, `${reports}?phase_id=${wrong.id}`)).toEqual([])
  // 移した後は元の工程を消せる。
  expect((await remove(owner, `${phases}/${wrong.id}`, 1)).status).toBe(200)

  // 古い版を前提にした削除は拒否し、報告した人でなくても消せる。
  await refused(await remove(member, `${reports}/${daily.id}`, 1), "plan_report_revision_conflict")
  const removed = await remove(other, `${reports}/${daily.id}`, 2)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: daily.id, deleted_revisions: 2 })
  // 取り消した報告も消せる。
  expect((await remove(member, `${reports}/${sameDay.id}`, 2)).status).toBe(200)
  expect(await read(owner, `${reports}?project_id=${project.id}`)).toEqual([])
  expect(await audited(db, "plan_report.record.deleted", daily.id)).toBe(0)
  expect(await audited(db, "plan_report.record.deleted", sameDay.id)).toBe(0)
  // 報告が無くなった工程は消せる。
  expect((await remove(owner, `${phases}/${right.id}`, 1)).status).toBe(200)
})

test("作業報告の記録の権限が無い人は消せず、締めた案件の工程と作業報告は消せる", async () => {
  const { as, remove, owner, member, project } = await setup(["plan:read"])
  const work = phase(project.id, { assignee_id: owner.employeeId })
  expect((await as(owner, phases, work)).status).toBe(200)
  const daily = report(work.id)
  expect((await as(owner, reports, daily)).status).toBe(200)
  expect((await remove(member, `${reports}/${daily.id}`, 1)).status).toBe(403)
  const completed = { ...project, expected_revision: 1, status: "completed", reason: "Done" }
  expect((await as(owner, projects, completed)).status).toBe(200)
  expect((await remove(owner, `${reports}/${daily.id}`, 1)).status).toBe(200)
  expect((await remove(owner, `${phases}/${work.id}`, 1)).status).toBe(200)
})

test("依存の起点と待ち日数を使って余裕を計算し、指定した基準版と期限で読める", async () => {
  const { as, read, owner, project } = await setup()
  const previous = phase(project.id)
  const rule = { phase_id: previous.id, relation: "start_start", lag_days: 5 }
  const later = phase(project.id, {
    starts_on: "2020-04-04",
    depends_on: [previous.id],
    dependency_rules: [rule],
  })
  expect((await as(owner, phases, previous)).status).toBe(200)
  expect((await as(owner, phases, { ...later, depends_on: [] })).status).toBe(400)
  expect((await as(owner, phases, { ...later, dependency_rules: [rule, rule] })).status).toBe(400)
  expect((await as(owner, phases, later)).status).toBe(200)
  const impact = async () => (await as(owner, `${phases}/${previous.id}/impact`)).json()
  expect(await impact()).toMatchObject({
    affected: [{ id: later.id, constraints: [{ ...rule, slack_days: -2 }] }],
  })
  const revised = {
    ...later,
    action: "revise",
    expected_revision: 1,
    ends_on: "2020-05-05",
    dependency_rules: [{ ...rule, relation: "finish_finish" }],
  }
  expect((await as(owner, phases, revised)).status).toBe(200)
  expect(await impact()).toMatchObject({
    affected: [{ constraints: [{ relation: "finish_finish", slack_days: 0 }] }],
  })
  expect((await read(owner, `${phases}?overdue_on=2020-05-05`)).map((row) => row.id)).toEqual([
    previous.id,
  ])
  expect(await read(owner, `${phases}?id=${later.id}&baseline_revision=2`)).toMatchObject([
    { baseline_revision: 2, end_variance_days: 0 },
  ])
  expect((await as(owner, `${phases}?baseline_revision=1`)).status).toBe(400)
})

test("案件の担当を外すと工程、依存先、作業報告の過去版と再送も対象外になる", async () => {
  const { as, remove, read, owner, member, project } = await setup()
  const task = phase(project.id, { assignee_id: member.employeeId })
  const result = report(task.id)
  const key = crypto.randomUUID()
  expect((await as(owner, phases, task)).status).toBe(200)
  expect((await as(member, reports, result, key)).status).toBe(200)
  expect(
    (await as(owner, projects, { ...project, expected_revision: 1, member_employee_ids: [] }))
      .status,
  ).toBe(200)
  for (const [path, id] of [
    [phases, task.id],
    [reports, result.id],
  ] as const) {
    expect(await read(member, `${path}?id=${id}&history=true`)).toEqual([])
    expect(await read(owner, `${path}?id=${id}`)).toHaveLength(1)
    expect((await remove(member, `${path}/${id}`, 1)).status).toBe(404)
  }
  expect((await as(member, `${phases}/${task.id}/impact`)).status).toBe(404)
  expect((await as(member, phases, phase(project.id))).status).toBe(409)
  expect((await as(member, reports, result, key)).status).toBe(409)
})

test("工程と報告の移行は版・索引・参照を保ち、会社の従業員IDで担当と公開範囲を検査する", async () => {
  const name = "0174_plan_employees.sql"
  const source = (file: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, file), "utf8")
  const schema = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql") && file < name)
    .sort()
    .map(source)
    .join("\n")
  const db = await createLocalD1Database({ schema })
  const api = await setup(all, db)
  const { as, owner, member, read, project } = api
  const task = phase(project.id, { assignee_id: member.employeeId })
  expect((await as(owner, phases, task)).status).toBe(200)
  expect((await as(member, reports, report(task.id))).status).toBe(200)
  const snapshot = () =>
    Promise.all(
      [
        "SELECT * FROM plan_phase_revisions ORDER BY record_id,revision",
        "SELECT * FROM plan_report_revisions ORDER BY record_id,revision",
        "SELECT type,name FROM sqlite_master WHERE name LIKE 'plan_%' ORDER BY type,name",
      ].map(async (query) => (await db.prepare(query).all()).results),
    )
  const original = await snapshot()
  await execSql(db, source(name))
  expect(await snapshot()).toEqual(original)
  await expect(db.prepare("DELETE FROM plan_phase_revisions").run()).rejects.toThrow(
    /plan_phase_referenced/,
  )
  const migrated = await addMigratedEmployee(api)
  const short = phase(project.id, { assignee_id: migrated.employeeId })
  expect((await as(owner, phases, { ...short, id: migrated.employeeId })).status).toBe(400)
  expect((await as(owner, phases, { ...short, assignee_id: "EMP 1" })).status).toBe(400)
  expect((await as(owner, phases, short)).status).toBe(200)
  const entry = report(short.id)
  expect((await as(member, reports, entry)).status).toBe(409)
  expect((await as(migrated, reports, entry)).status).toBe(200)
  const query = reports + "?reporter_id=" + encodeURIComponent(migrated.employeeId)
  expect(await read(owner, query)).toMatchObject([
    { id: entry.id, reporter_id: migrated.employeeId },
  ])
  expect(
    (await as(owner, projects, { ...project, expected_revision: 1, member_employee_ids: [] }))
      .status,
  ).toBe(200)
  expect(await read(migrated, query)).toEqual([])
  expect(
    (await as(migrated, reports, { ...entry, action: "correct", expected_revision: 1 })).status,
  ).toBe(409)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
})
