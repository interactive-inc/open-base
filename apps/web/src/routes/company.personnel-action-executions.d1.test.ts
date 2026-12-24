import { Hono } from "hono"
import { afterEach, describe, expect, test, vi } from "vitest"
import { z } from "zod"
import { app } from "@/api/app"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { CompanyAccessDeniedError, CompanyHTTPException } from "@/api/http/company/errors"
import { POST } from "@/routes/company.personnel-action-executions"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { openCompanyAccess } from "@open-base/core/company/revision/test/open-company-access.test-support"
import { AuthorizeMachineOperation } from "@open-base/core/system/authorization/interface/queries/authorize-machine-operation"
import { SystemAccessTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-access-token.adapter"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { captureMethod } from "@tests/capture-method"
import { employedApiFixture } from "@tests/employed-api"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"

const organizationId = CompanyOrganizationIdValue.DEFAULT
const path = "company/personnel-action-executions"
const employeeCode = "W001"
const id = (kind: number) => `0190005f-0000-7000-8000-0000000${kind}0`

/** 外部同期の試験の組み立てが作る、サービスの機械の主体。 */
const machine = {
  accountId: "26c690b3-a723-4977-b299-36862160bfce",
  credentialId: "a5a88835-2a43-4022-bc5c-370a679ccb3c",
}

const retired = { kind: "retired", employeeCode, retirementOn: "2021-12-31" }

/** 雇用の無い従業員へ、この順で続けて確定できる発令の全ての種類。訂正は直前の退職を直す。 */
const actions = [
  {
    kind: "hire",
    employeeCode,
    employmentType: "FULL_TIME",
    employeeName: "Example",
    eventOn: "2021-01-01",
  },
  {
    kind: "primary_assignment_started",
    employeeCode,
    eventOn: "2021-02-01",
    departmentCode: "TEAM-A",
    positionCode: null,
    managerEmployeeCode: null,
  },
  {
    kind: "position_changed",
    employeeCode,
    eventOn: "2021-03-01",
    departmentCode: "TEAM-A",
    assignmentType: "primary",
    positionCode: "LEAD",
    changeType: "promotion",
  },
  {
    kind: "transferred",
    employeeCode,
    eventOn: "2021-04-01",
    departmentCode: "TEAM-B",
    positionCode: null,
    managerEmployeeCode: null,
  },
  {
    kind: "concurrent_assignment_started",
    employeeCode,
    eventOn: "2021-05-01",
    departmentCode: "TEAM-A",
    positionCode: null,
    managerEmployeeCode: null,
  },
  {
    kind: "assignment_ended",
    employeeCode,
    eventOn: "2021-06-01",
    departmentCode: "TEAM-A",
    assignmentType: "concurrent",
  },
  {
    kind: "manager_changed",
    employeeCode,
    eventOn: "2021-07-01",
    departmentCode: "TEAM-B",
    assignmentType: "primary",
    managerEmployeeCode: null,
  },
  {
    kind: "department_responsibility_started",
    employeeCode,
    eventOn: "2021-08-01",
    departmentCode: "TEAM-B",
  },
  {
    kind: "department_responsibility_ended",
    employeeCode,
    eventOn: "2021-09-01",
    departmentCode: "TEAM-B",
  },
  { kind: "leave_started", employeeCode, eventOn: "2021-10-01" },
  { kind: "returned", employeeCode, eventOn: "2021-11-01" },
  retired,
  {
    kind: "corrected",
    eventOn: "2021-12-01",
    correctsActionId: id(9000),
    reason: "Confirmed correction",
    replacementAction: { ...retired, retirementOn: "2022-01-31" },
  },
  { kind: "rehire", employeeCode, employmentType: "FULL_TIME", eventOn: "2022-04-01" },
] as const

const hire = actions[0]

type Actor = Readonly<{ permissions?: ReadonlyArray<string>; roleKey?: string }>

/** 指定した権限の人が、雇用の無い従業員に発令するAPIを呼ぶ組み立て。 */
async function openAs(props: Actor) {
  const api = await employedApiFixture("/", "", [...(props.permissions ?? [])])
  const root = await publishCompanyRoot(api.db, {
    actorAccountId: api.fixture.creator.accountId,
    recordedAt: api.fixture.at.getTime(),
  })
  const base = {
    organizationId,
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore("2020-01-01"),
    effectiveTo: null,
  } as const
  await api.fixture.write([
    { ...base, type: "person", id: id(1000), attributes: { officialName: "Example" } },
    {
      ...base,
      type: "employee",
      id: id(2000),
      attributes: { personId: id(1000), employeeCode },
    },
    ...["TEAM-A", "TEAM-B"].map((code, index) => ({
      ...base,
      type: "organization-unit" as const,
      id: id(3000 + index),
      attributes: {
        organizationUnitId: id(4000 + index),
        code,
        officialName: code,
        kind: "TEAM",
        parentOrganizationUnitId: root.organizationUnitId,
      },
    })),
    {
      ...base,
      type: "position",
      id: "position:lead",
      attributes: { code: "LEAD", officialName: "Lead" },
    },
  ])
  const bindRole = (accountId: string, roleKey: string) =>
    api.db
      .prepare(
        "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) SELECT ?,?,id,0 FROM system_iam_roles WHERE key = ?",
      )
      .bind(crypto.randomUUID(), accountId, roleKey)
      .run()
  if (props.roleKey !== undefined) {
    await bindRole(api.person.accountId, props.roleKey)
  }

  const count = async (table: "company_personnel_actions" | "company_resource_revisions") =>
    (await api.db.prepare(`SELECT count(*) AS total FROM ${table}`).first<number>("total")) ?? 0
  const written = async () => ({
    actions: await count("company_personnel_actions"),
    resources: await count("company_resource_revisions"),
  })
  /** いまの版を前提にした依頼の本文。 */
  const bodyOf = async (action: Readonly<Record<string, unknown>>, targetId = id(2000)) => ({
    action,
    expected_company_revision: await api.db
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision"),
    expected_employee_revision:
      (await api.db
        .prepare("SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ?")
        .bind(targetId)
        .first<number>("revision")) ?? 0,
    expected_organization_revision: await api.db
      .prepare("SELECT revision FROM company_organization_lifecycle_states WHERE id = 1")
      .first<number>("revision"),
  })
  const send = async (body: Awaited<ReturnType<typeof bodyOf>>, key?: string) => {
    const response = await api.call(path, body, key)
    return {
      status: response.status,
      body: z
        .object({ id: z.string().optional(), code: z.string().optional() })
        .parse(await response.json()),
    }
  }

  /** 発令に残した、発令した人が指定した内容。 */
  const declared = async (actionId: string | undefined) =>
    JSON.parse(
      (await api.db
        .prepare("SELECT input FROM company_personnel_actions WHERE id = ?")
        .bind(actionId)
        .first<string>("input")) ?? "null",
    )

  return { ...api, written, bodyOf, send, declared }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("人事発令を直接確定する権限", () => {
  test.each<[string, Actor]>([
    ["用意している人事管理者のロール", { roleKey: "company:hr" }],
    ["用意しているシステム管理者のロール", { roleKey: "company:root" }],
    ["人事変更の確定だけ", { permissions: ["employee:lifecycle:apply"] }],
  ])("%sの人は、全ての種類の発令を確定できる", async (_label, actor) => {
    const f = await openAs(actor)
    const before = await f.written()
    let latest: string | undefined
    for (const action of actions) {
      const correction = action.kind === "corrected" ? { correctsActionId: latest } : {}
      const requested = { ...action, ...correction }
      const confirmed = await f.send(await f.bodyOf(requested))
      expect({ kind: action.kind, status: confirmed.status }).toEqual({
        kind: action.kind,
        status: 201,
      })
      latest = confirmed.body.id
      expect(await f.declared(confirmed.body.id)).toEqual(requested)
    }
    expect((await f.written()).actions).toBe(before.actions + actions.length)
  })

  test.each<[string, Actor]>([
    ["従業員の更新だけ", { permissions: ["employee:update"] }],
    ["組織の管理だけ", { permissions: ["org:manage"] }],
    ["閲覧だけ", { permissions: ["employee:read", "employee:lifecycle:read:all"] }],
    ["人事変更の申請だけ", { permissions: ["employee:lifecycle:request"] }],
    ["組織の管理と従業員の更新", { permissions: ["org:manage", "employee:update"] }],
    ["Companyの中だけの権限の名前", { permissions: ["employee:write"] }],
    ["用意している業務管理者のロール", { roleKey: "company:manager" }],
  ])("%sの人には、どの種類の発令も403で断り、何も残さない", async (_label, actor) => {
    const f = await openAs(actor)
    const before = await f.written()
    for (const action of actions) {
      expect({ kind: action.kind, ...(await f.send(await f.bodyOf(action))) }).toEqual({
        kind: action.kind,
        status: 403,
        body: { code: "company_access_denied" },
      })
    }
    expect(await f.written()).toEqual(before)
  })

  test.each([
    ["発令する会社そのもの", "company:organization", organizationId],
    ["ほかの会社", "company:organization", id(9100)],
    ["発令先の組織", "company:organization_unit", id(4000)],
  ])("%sに限って割り当てた権限では、403で断る", async (_label, resourceType, resourceId) => {
    const f = await openAs({})
    const before = await f.written()
    const roleId = crypto.randomUUID()
    await f.db.batch([
      f.db
        .prepare(
          "INSERT INTO system_iam_roles(id,key,kind,resource_type,name,created_at,updated_at) VALUES(?,'custom:scoped','custom',?,'Scoped',0,0)",
        )
        .bind(roleId, resourceType),
      ...["employee:lifecycle:apply", "system:admin"].map((permission) =>
        f.db
          .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
          .bind(roleId, permission),
      ),
      f.db
        .prepare(
          "INSERT INTO system_role_bindings(id,account_id,role_id,resource_type,resource_id,created_at) VALUES(?,?,?,?,?,0)",
        )
        .bind(crypto.randomUUID(), f.person.accountId, roleId, resourceType, resourceId),
    ])
    for (const action of [hire, actions[1]]) {
      expect(await f.send(await f.bodyOf(action))).toEqual({
        status: 403,
        body: { code: "company_access_denied" },
      })
    }
    expect(await f.written()).toEqual(before)
  })

  test("人事管理者は、管理者と同じく自分自身への発令も確定できる", async () => {
    for (const roleKey of ["company:root", "company:hr"]) {
      const f = await openAs({ roleKey })
      const own = f.person.employeeId
      const head = await f.db
        .prepare(
          "SELECT revision, effective_from, attributes_json FROM company_resource_heads WHERE resource_type = 'employee' AND resource_id = ?",
        )
        .bind(own)
        .first<{ revision: number; effective_from: string; attributes_json: string }>()
      if (head === null) {
        throw new Error("employee missing")
      }
      const attributes = z.object({ personId: z.string() }).parse(JSON.parse(head.attributes_json))
      await f.fixture.write([
        {
          organizationId,
          type: "employee",
          id: own,
          revision: head.revision + 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(head.effective_from),
          effectiveTo: null,
          attributes: { ...attributes, employeeCode: "OWN" },
        },
      ])
      const started = {
        kind: "primary_assignment_started",
        employeeCode: "OWN",
        eventOn: "2027-01-01",
        departmentCode: "TEAM-A",
        positionCode: null,
        managerEmployeeCode: null,
      }
      expect((await f.send(await f.bodyOf(started, own))).status).toBe(201)
    }
  })
})

describe("確定の途中で変わった権限", () => {
  test.each([
    [
      "ロールの割当を外された",
      "UPDATE system_role_bindings SET revoked_at = ?2 WHERE account_id = ?1",
    ],
    [
      "ロールから権限を外された",
      "DELETE FROM system_iam_role_permissions WHERE permission_key = 'employee:lifecycle:apply' AND ?1 <> '' AND ?2 > 0",
    ],
    [
      "アカウントのサインインを無効にされた",
      "UPDATE system_accounts SET token_version = token_version + 1, updated_at = ?2 WHERE id = ?1",
    ],
  ])("%s人は確定できず、後の再送も断る", async (_label, change) => {
    const f = await openAs({ permissions: ["employee:lifecycle:apply"] })
    const before = await f.written()
    const write = captureMethod(PersonnelActionPersistenceAdapter.prototype, "write")
    const intercepted = vi
      .spyOn(PersonnelActionPersistenceAdapter.prototype, "write")
      .mockImplementationOnce(async function (this: PersonnelActionPersistenceAdapter, confirmed) {
        await f.db.prepare(change).bind(f.person.accountId, f.fixture.at.getTime()).run()
        return write(this, confirmed)
      })
    const body = await f.bodyOf(hire)
    const key = crypto.randomUUID()
    // 保存が断ったあと、入口が一度だけ実行し直して、今の権限で断る。
    expect(await f.send(body, key)).toEqual({
      status: 403,
      body: { code: "company_access_denied" },
    })
    expect(intercepted).toHaveBeenCalledTimes(1)
    expect(await f.written()).toEqual(before)

    expect([401, 403]).toContain((await f.send(body, key)).status)
    expect(await f.written()).toEqual(before)
  })

  test("確定した後に権限を外された人の再送には、保存済みの結果も返さない", async () => {
    const f = await openAs({ permissions: ["employee:lifecycle:apply"] })
    const body = await f.bodyOf(hire)
    const key = crypto.randomUUID()
    expect((await f.send(body, key)).status).toBe(201)
    expect((await f.send(body, key)).status).toBe(200)
    await f.db
      .prepare("DELETE FROM system_iam_role_permissions WHERE role_id = ?")
      .bind(f.role)
      .run()
    expect(await f.send(body, key)).toEqual({
      status: 403,
      body: { code: "company_access_denied" },
    })
  })
})

describe("機械の資格とほかの組織", () => {
  /** 機械の主体に、確定の権限と従業員との対応を付ける。 */
  async function openMachine(props: Readonly<{ permission: string }>) {
    const f = await openAs({ permissions: [props.permission] })
    await f.db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), machine.accountId, f.role)
      .run()
    return f
  }

  test("機械の資格は、確定の権限と従業員との対応があっても、公開のAPIから確定できない", async () => {
    const f = await openMachine({ permission: "employee:lifecycle:apply" })
    const base = {
      organizationId,
      revision: 1,
      state: "active",
      effectiveFrom: CalendarDateValue.restore("2020-04-01"),
      effectiveTo: null,
    } as const
    await f.fixture.write([
      {
        ...base,
        type: "employment",
        id: id(5000),
        attributes: { employeeId: id(2000), status: "ACTIVE", employmentType: "FULL_TIME" },
      },
      {
        ...base,
        type: "account-employee-link",
        id: id(6000),
        attributes: { accountId: machine.accountId, employeeId: id(2000) },
      },
    ])
    const secret = "local-test-signing-secret-value"
    const token = await new SystemAccessTokenAdapter(f.fixture.context).issue({
      accountId: new AccountIdValue({ value: machine.accountId }).value,
      tokenVersion: 0,
      machineCredentialId: machine.credentialId,
      secret,
      now: f.fixture.at,
    })
    if (token instanceof Error) {
      throw token
    }
    const before = await f.written()
    const response = await app.request(
      `/${path}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify(
          await f.bodyOf({ kind: "leave_started", employeeCode, eventOn: "2021-10-01" }),
        ),
      },
      {
        ...f.fixture.context.env,
        JWT_SECRET: secret,
        AUDIT_HMAC_SECRET: "local-test-audit-secret-value",
      },
    )
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ code: "company_access_denied" })
    expect(await f.written()).toEqual(before)
  })

  /** 機械の主体を渡す組み立ての入口で、発令を送る。 */
  async function sendAsMachine(
    f: Awaited<ReturnType<typeof openMachine>>,
    actorOrganizationId: string = organizationId,
  ) {
    const response = await new Hono<CompanyHttpEnvironment>()
      .use("*", async (c, next) => {
        const execution = f.fixture.context.var
        c.set("now", execution.now)
        c.set("wallTime", execution.wallTime)
        c.set("uuid", execution.uuid)
        c.set("database", execution.database)
        c.set("revisions", execution.revisions)
        c.set("auditContext", execution.auditContext)
        c.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
        c.set("requireCompanyAccess", async () => {
          const guards = await new AuthorizeMachineOperation(f.fixture.context).prepare({
            actor: {
              accountId: new AccountIdValue({ value: machine.accountId }).value,
              tokenVersion: 0,
              credentialId: machine.credentialId,
              issuedAtMs: f.fixture.at.getTime(),
            },
            resource: null,
            permissions: ["employee:lifecycle:apply"],
            now: f.fixture.at,
          })
          if (guards instanceof Error) {
            throw guards
          }
          if (guards === "forbidden") {
            throw new CompanyAccessDeniedError()
          }
          return openCompanyAccess(f.fixture.context, { guards }).var.revisions.access
        })
        c.set(
          "companyActor",
          CompanyActorValue.restore({
            accountId: machine.accountId,
            employeeId: f.person.employeeId,
            organizationIds: [actorOrganizationId],
            capabilities: [],
            permissions: ["employee:write"],
          }),
        )
        await next()
      })
      .onError((error, c) => {
        if (!(error instanceof CompanyHTTPException)) {
          throw error
        }
        return c.json({ code: error.code }, error.status)
      })
      .post("/", ...POST)
      .request(
        "/",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify(await f.bodyOf(hire)),
        },
        f.fixture.context.env,
      )
    return response.status
  }

  test("機械の主体を渡す組み立てでも、Systemの確定の権限があるときだけ通す", async () => {
    const allowed = await openMachine({ permission: "employee:lifecycle:apply" })
    expect(await sendAsMachine(allowed, id(9100))).toBe(403)
    expect(await sendAsMachine(allowed)).toBe(201)

    const denied = await openMachine({ permission: "employee:update" })
    const before = await denied.written()
    expect(await sendAsMachine(denied)).toBe(403)
    expect(await denied.written()).toEqual(before)
  })

  test("確定の途中で権限を外された機械の主体は確定できない", async () => {
    const f = await openMachine({ permission: "employee:lifecycle:apply" })
    const before = await f.written()
    const write = captureMethod(PersonnelActionPersistenceAdapter.prototype, "write")
    const intercepted = vi
      .spyOn(PersonnelActionPersistenceAdapter.prototype, "write")
      .mockImplementationOnce(async function (this: PersonnelActionPersistenceAdapter, confirmed) {
        await f.db
          .prepare("DELETE FROM system_iam_role_permissions WHERE role_id = ?")
          .bind(f.role)
          .run()
        return write(this, confirmed)
      })
    // この組み立ては断られた書き込みを実行し直さないので、保存の失敗として返る。
    expect(await sendAsMachine(f)).toBe(503)
    expect(intercepted).toHaveBeenCalledTimes(1)
    expect(await f.written()).toEqual(before)
  })
})
