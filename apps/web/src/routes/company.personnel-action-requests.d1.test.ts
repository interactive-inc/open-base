import { afterEach, expect, test, vi } from "vitest"
import { z } from "zod"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { PersonnelActionRequestWorkflowAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-workflow.adapter"
import { captureMethod } from "@tests/capture-method"
import { crowdDecisionTask } from "@tests/company/crowd-decision-task.test-support"
import { startLeave } from "@tests/company/start-leave.test-support"
import { employedApiFixture } from "@tests/employed-api"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"

/** 申請者、判断する人、発令の対象になる人。 */
const [requester, approver, target] = [0, 1, 3]
const leave = { kind: "leave_started", employeeCode: "W4", eventOn: "2027-01-01" }

async function setup() {
  const api = await employedApiFixture(
    "/",
    "",
    ["employee:lifecycle:request", "employee:lifecycle:read:all", "application_template:manage"],
    requester,
  )
  const employees = await new RevisionFixture({ database: api.db }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employee"],
  })
  if (!employees.ok) {
    throw employees.cause
  }
  await api.fixture.write(
    employees.resources.map((employee) => ({
      organizationId: employee.organizationId,
      type: employee.type,
      id: employee.id,
      state: employee.state,
      effectiveFrom: employee.effectiveFrom,
      effectiveTo: employee.effectiveTo,
      revision: employee.revision + 1,
      attributes: {
        ...employee.attributes,
        employeeCode: `W${api.fixture.people.findIndex((person) => person.employeeId === employee.id) + 1}`,
      },
    })),
  )
  const { governance_authority: _authority, ...step } = api.fixture.step
  const template = {
    code: "personnel_action_request",
    name: "Personnel request",
    category: "company",
    schema_json: { fields: [] },
    completion_operation_key: "company.personnel-action.apply",
  }
  const path = "company/application-templates"
  expect((await api.call(path, { ...template, code: "other" })).status).toBe(422)
  expect((await api.call(path, { ...template, completion_operation_key: undefined })).status).toBe(
    422,
  )
  expect(
    (
      await api.call(path, {
        ...template,
        code: "erase",
        completion_operation_key: "system.attachment.erase",
      })
    ).status,
  ).toBe(403)
  const created = await api.call(path, template)
  expect(created.status, await created.clone().text()).toBe(201)
  const configured = await api.call(
    path + "/personnel_action_request/workflow",
    {
      expected_revision: 0,
      version: 1,
      steps: [{ ...step, approvers: [{ type: "employee", employee_code: `W${approver + 1}` }] }],
    },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {},
    "PUT",
  )
  expect(configured.status, await configured.clone().text()).toBe(200)

  const first = (sql: string, ...values: string[]) =>
    api.db
      .prepare(sql)
      .bind(...values)
      .first<number>("value")
  /** 今の会社を見て、対象の人の休職を申請する。 */
  const request = async (key?: string, subject = target, assign = false) =>
    api.call(
      "company/personnel-action-requests",
      {
        action: assign
          ? {
              kind: "primary_assignment_started",
              employeeCode: `W${subject + 1}`,
              eventOn: leave.eventOn,
              departmentCode: "COMPANY",
              positionCode: null,
              managerEmployeeCode: null,
            }
          : { ...leave, employeeCode: `W${subject + 1}` },
        base_company_revision: await first(
          "SELECT revision AS value FROM company_organizations WHERE id = ?",
          CompanyOrganizationIdValue.DEFAULT,
        ),
        base_employee_revision: await first(
          "SELECT revision AS value FROM company_employee_lifecycle_revisions WHERE employee_id = ?",
          api.fixture.people[subject]!.employeeId,
        ),
        base_organization_revision: assign
          ? await first(
              "SELECT revision AS value FROM company_organization_lifecycle_states WHERE id=1",
            )
          : null,
      },
      key,
    )
  const approve = async (applicationId: number) => {
    const path = `company/application-requests/${applicationId}`
    const as = (route: string, record?: unknown) =>
      api.call(route, record, undefined, undefined, undefined, api.fixture.people[approver]!)
    const { decision_target } = z
      .object({ decision_target: z.unknown() })
      .parse(await (await as(path)).json())
    return as(`${path}/approve`, { decision_target, comment: "Reviewed" })
  }
  const audits = async (action: string) =>
    (
      await api.db
        .prepare(
          `SELECT actor_account_id, target_type, target_id, authorization_json, before_json, after_json, metadata_json
           FROM system_audit_events WHERE action = ?`,
        )
        .bind(action)
        .all<Record<string, string | null>>()
    ).results.map((row) => ({
      actor: row.actor_account_id,
      target: [row.target_type, row.target_id],
      authorization: JSON.parse(row.authorization_json ?? "null"),
      before: JSON.parse(row.before_json ?? "null"),
      after: JSON.parse(row.after_json ?? "null"),
      metadata: JSON.parse(row.metadata_json ?? "null"),
    }))
  const actions = async () =>
    (
      await api.db
        .prepare(
          "SELECT kind, input, source_type FROM company_personnel_actions WHERE employee_id = ? AND source_type = 'application'",
        )
        .bind(api.fixture.people[target]!.employeeId)
        .all<{ kind: string; input: string; source_type: string }>()
    ).results.map((row) => ({ ...row, input: JSON.parse(row.input) }))
  return { ...api, request, approve, audits, actions }
}

const createdSchema = z.object({ application_id: z.number() })

test.each([false, true])(
  "別人の所属を続けて確定でき、発令先自体の変更は検出する（部署変更 %s）",
  async (changed) => {
    const f = await setup()
    await publishCompanyRoot(f.db, {
      actorAccountId: f.fixture.creator.accountId,
      recordedAt: f.fixture.at.getTime(),
    })
    const assign = async (who: number) => {
      const response = await f.request(undefined, who, true)
      expect(response.status, await response.clone().text()).toBe(201)
      return createdSchema.parse(await response.json()).application_id
    }
    const first = await assign(target)
    const second = await assign(2)
    const accepted = await f.approve(first)
    expect(accepted.status, await accepted.clone().text()).toBe(200)
    if (changed) {
      const units = await new RevisionFixture({ database: f.db }).findMany({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        types: ["organization-unit"],
      })
      if (!units.ok) {
        throw units.cause
      }
      const unit = units.resources.find((item) => item.readText("code") === "COMPANY")!
      await f.fixture.write([
        {
          organizationId: unit.organizationId,
          type: unit.type,
          id: unit.id,
          state: unit.state,
          effectiveFrom: unit.effectiveFrom,
          effectiveTo: unit.effectiveTo,
          revision: unit.revision + 1,
          attributes: { ...unit.attributes, officialName: "Renamed" },
        },
      ])
    }
    const decided = await f.approve(second)
    expect(decided.status, await decided.clone().text()).toBe(changed ? 409 : 200)
    if (changed) {
      expect(await decided.text()).toContain("personnel_action_stale")
    }
    expect(await f.audits("employee.lifecycle.applied")).toHaveLength(changed ? 1 : 2)
  },
)

afterEach(() => {
  vi.restoreAllMocks()
})

test.each([false, true])(
  "別の人の発令が先でも同じ人への二重反映を防ぐ（同時承認 %s）",
  async (parallel) => {
    const f = await setup()
    const first = createdSchema.parse(await (await f.request()).json()).application_id
    const another = createdSchema.parse(await (await f.request(undefined, 2)).json()).application_id
    const same = createdSchema.parse(await (await f.request()).json()).application_id
    const results = parallel
      ? await Promise.all([f.approve(first), f.approve(another)])
      : [await f.approve(first), await f.approve(another)]
    for (const result of results) {
      expect(result.status, await result.clone().text()).toBe(200)
    }
    const refused = await f.approve(same)
    expect(refused.status).toBe(409)
    expect(await refused.text()).toContain("personnel_action_stale")
    expect(await f.actions()).toHaveLength(1)
    expect(await f.audits("employee.lifecycle.applied")).toHaveLength(2)
  },
)

test("申請と承認後の発令を、それぞれの保存と同じバッチで監査に残し、発令には申請の内容を残す", async () => {
  const f = await setup()
  const response = await f.request()
  expect(response.status, await response.clone().text()).toBe(201)
  const { application_id } = createdSchema.parse(await response.json())
  const subject = ["employee", f.fixture.people[target]!.employeeId]
  expect(await f.audits("employee.lifecycle.requested")).toMatchObject([
    {
      actor: f.fixture.people[requester]!.accountId,
      target: subject,
      authorization: { permission: "employee:lifecycle:request" },
      metadata: {
        actionKind: leave.kind,
        effectiveOn: leave.eventOn,
        actorEmployeeId: f.fixture.people[requester]!.employeeId,
        requestId: expect.any(String),
      },
    },
  ])

  const approved = await f.approve(application_id)
  expect(approved.status, await approved.clone().text()).toBe(200)
  expect(await f.actions()).toEqual([
    { kind: leave.kind, input: leave, source_type: "application" },
  ])
  const applied = await f.audits("employee.lifecycle.applied")
  expect(applied).toMatchObject([
    {
      actor: f.fixture.people[approver]!.accountId,
      target: subject,
      authorization: { workflowTask: true, applicationId: application_id },
      metadata: { actionKind: leave.kind, effectiveOn: leave.eventOn },
    },
  ])
  expect(applied[0]?.after.employeeRevision).toBeGreaterThan(applied[0]?.before.employeeRevision)
})

test("同じ冪等キーの人事変更の申請は、保存済みの申請を返す", async () => {
  const f = await setup()
  const key = crypto.randomUUID()

  const first = await f.request(key)
  const again = await f.request(key)

  expect([first.status, again.status]).toEqual([201, 200])
  expect(await again.json()).toMatchObject({ id: key, replayed: true })
  expect(await f.db.prepare("SELECT count(*) AS n FROM system_cases").first("n")).toBe(1)
})

test("申請の途中で権限を外された人の申請は、何も残さずに403で断る", async () => {
  const f = await setup()
  const start = captureMethod(PersonnelActionRequestWorkflowAdapter.prototype, "start")
  vi.spyOn(PersonnelActionRequestWorkflowAdapter.prototype, "start").mockImplementationOnce(
    async function (this: PersonnelActionRequestWorkflowAdapter, props) {
      await f.db
        .prepare("DELETE FROM system_iam_role_permissions WHERE role_id = ?")
        .bind(f.role)
        .run()
      return start(this, props)
    },
  )
  expect((await f.request()).status).toBe(403)
  expect(
    await f.db.prepare("SELECT count(*) AS total FROM company_personnel_action_requests").first(),
  ).toEqual({ total: 0 })
  expect(await f.audits("employee.lifecycle.requested")).toEqual([])
})

test("休職している承認者が認めた人事変更も、発令まで進む", async () => {
  const f = await setup()
  await startLeave(f.fixture, f.fixture.people[approver]!.employeeId)
  const { application_id } = createdSchema.parse(await (await f.request()).json())

  const approved = await f.approve(application_id)
  expect(approved.status, await approved.clone().text()).toBe(200)
  expect(await f.actions()).toHaveLength(1)
})

test("判断者の候補が多すぎる人事変更の申請は、何も残さずに断る", async () => {
  const f = await setup()
  crowdDecisionTask()

  const refused = await f.request()
  expect(refused.status).toBe(422)
  expect(await refused.json()).toMatchObject({ code: "workflow_unresolvable" })
  expect(await f.db.prepare("SELECT count(*) AS n FROM system_cases").first("n")).toBe(0)
})

test("判断を待つ人事変更の申請は、申請者が取り下げられ、取り下げとして一覧に載る", async () => {
  const f = await setup()
  const { application_id } = createdSchema.parse(await (await f.request()).json())
  const withdraw = (index: number) =>
    f.call(
      `company/application-requests/${application_id}`,
      undefined,
      undefined,
      undefined,
      undefined,
      f.fixture.people[index]!,
      undefined,
      {},
      "DELETE",
    )

  const refused = await withdraw(approver)
  expect([refused.status, await refused.json()]).toMatchObject([403, { code: "not_applicant" }])
  expect((await withdraw(requester)).status).toBe(204)
  const again = await withdraw(requester)
  expect([again.status, await again.json()]).toMatchObject([409, { code: "not_pending" }])

  const listed = await f.call("company/personnel-action-requests?status=withdrawn")
  // 一覧の日時は秒まで。
  const withdrawn_at = new Date(f.fixture.at).setMilliseconds(0)
  expect(await listed.json()).toMatchObject({
    requests: [
      { application_id, status: "withdrawn", withdrawn_at: new Date(withdrawn_at).toISOString() },
    ],
  })
  expect(await f.actions()).toEqual([])
})

/** 承認した後、発令を保存する直前に一度だけ、判断した人の資格を変える。 */
function interrupt(change: () => Promise<unknown>) {
  const execute = captureMethod(PersonnelActionPersistenceAdapter.prototype, "executeAuthorized")
  return vi
    .spyOn(PersonnelActionPersistenceAdapter.prototype, "executeAuthorized")
    .mockImplementationOnce(async function (this: PersonnelActionPersistenceAdapter, props) {
      await change()
      return execute(this, props)
    })
}

test("承認後の発令の途中で判断した人の権限が変わったら、発令を残さず、承認し直すと一度だけ確定する", async () => {
  const f = await setup()
  const { application_id } = createdSchema.parse(await (await f.request()).json())
  interrupt(() =>
    f.db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), f.fixture.people[approver]!.accountId, f.role)
      .run(),
  )
  expect((await f.approve(application_id)).status).toBe(403)
  expect(await f.actions()).toEqual([])
  expect(await f.audits("employee.lifecycle.applied")).toEqual([])

  expect((await f.approve(application_id)).status).toBe(200)
  expect(await f.actions()).toHaveLength(1)
  expect(await f.audits("employee.lifecycle.applied")).toHaveLength(1)
})

test("承認後の発令の途中で判断した人のサインインが無効になったら、発令を残さない", async () => {
  const f = await setup()
  const { application_id } = createdSchema.parse(await (await f.request()).json())
  interrupt(() =>
    f.db
      .prepare("UPDATE system_accounts SET token_version = token_version + 1 WHERE id = ?")
      .bind(f.fixture.people[approver]!.accountId)
      .run(),
  )
  expect([401, 403]).toContain((await f.approve(application_id)).status)
  expect(await f.actions()).toEqual([])
  expect(await f.audits("employee.lifecycle.applied")).toEqual([])
})
