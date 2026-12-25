import { expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { BindGroupRole } from "@open-base/core/system/authorization/application/bind-group-role"
import { GroupRoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/group-role-binding.entity"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { GroupRoleBindingRepository } from "@open-base/core/system/authorization/infrastructure/repositories/group-role-binding.repository"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-role-catalog.repository"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { employedApiFixture } from "@tests/employed-api"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"

const administrator = [
  "iam:read",
  "iam:write",
  "employee:read",
  "org:manage",
  "report:read",
  "report:write",
]

type Options = Readonly<{
  method?: "PUT" | "PATCH" | "DELETE"
  headers?: Readonly<Record<string, string>>
}>

/** ロールを管理する人（admin）と、まだ何もできない人（member、other）を用意する。会社の最初の管理者は別にいる。 */
async function open(permissions: string[] = administrator) {
  const api = await employedApiFixture("/", "", permissions)
  const admin = api.person
  const member = api.fixture.people[2]!
  const other = api.fixture.people[3]!
  const now = new Date(api.fixture.context.env.NOW ?? Date.now())
  const root = crypto.randomUUID()
  await api.db.batch([
    api.db
      .prepare("UPDATE system_role_bindings SET revoked_at = ? WHERE role_id <> ?")
      .bind(now.getTime(), api.role),
    api.db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:root','custom','Root',0,0)",
      )
      .bind(root),
    api.db
      .prepare(
        "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,'system:admin')",
      )
      .bind(root),
    api.db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), api.fixture.people[0]!.accountId, root),
  ])
  const steps = new Map<string, string>()
  for (const person of [admin, member, other]) {
    steps.set(
      person.accountId,
      await seedSystemStepUpGrant({ database: api.db }, person.accountId, now),
    )
  }
  /** 直前の本人確認を済ませた人として送る。 */
  const as =
    (person: typeof admin) =>
    async (path: string, body?: unknown, options: Options = {}) => {
      const response = await api.call(
        path,
        body,
        undefined,
        undefined,
        undefined,
        person,
        undefined,
        { "x-system-step-up": steps.get(person.accountId)!, ...options.headers },
        options.method,
      )
      const text = await response.text()

      return { status: response.status, body: JSON.parse(text || "null") }
    }
  const role = async (keys: string[], resourceType: string | null = null) => {
    const id = crypto.randomUUID()
    await api.db.batch([
      api.db
        .prepare(
          "INSERT INTO system_iam_roles(id,key,kind,resource_type,name,created_at,updated_at) VALUES(?,?,'custom',?,'Reader',0,0)",
        )
        .bind(id, `custom:${id}`, resourceType),
      ...keys.map((key) =>
        api.db
          .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
          .bind(id, key),
      ),
    ])
    return id
  }
  /** `owner` が持ち主のチームを作る。 */
  const team = async (owner: typeof admin, undisclosed = false) => {
    const id = crypto.randomUUID()
    await api.db.batch([
      api.db
        .prepare(
          "INSERT INTO company_units(id,code,name,kind,membership,is_private,is_undisclosed) VALUES(?,?,'Launch','TEAM','chosen',?,?)",
        )
        .bind(id, id, undisclosed ? 1 : 0, undisclosed ? 1 : 0),
      api.db
        .prepare(
          "INSERT INTO company_unit_members(unit_id,account_id,role,added_at,added_by_account_id) VALUES(?,?,'owner','2026-01-01T00:00:00.000Z',?)",
        )
        .bind(id, owner.accountId, owner.accountId),
    ])
    return id
  }
  const put = (unit: string, id: string, person = admin) =>
    as(person)(`company/units/${unit}/roles/${id}`, undefined, { method: "PUT" })
  const remove = (unit: string, id: string, person = admin) =>
    as(person)(`company/units/${unit}/roles/${id}`, undefined, { method: "DELETE" })
  const list = (unit?: string, person = admin) =>
    as(person)(`company/unit-roles${unit === undefined ? "" : `?unit_id=${unit}`}`)
  const audits = async () =>
    (
      await api.db
        .prepare(
          `SELECT actor_account_id, action, target_type, authorization_json, before_json, after_json
             FROM system_audit_events WHERE action LIKE 'system.iam.group_role_binding.%' ORDER BY rowid`,
        )
        .all<Record<string, string | null>>()
    ).results
  return { api, now, admin, member, other, as, role, team, put, remove, list, audits }
}

test("チームにロールを付けると一員ができることが増え、外すと次の要求から元に戻る", async () => {
  const f = await open()
  const reader = await f.role(["employee:read"])
  const team = await f.team(f.member)
  expect((await f.as(f.member)("company/units")).status).toBe(403)

  const given = await f.put(team, reader)
  expect(given).toEqual({
    status: 200,
    body: { unit_id: team, role_id: reader, created_at: f.now.toISOString() },
  })
  expect(await f.put(team, reader)).toEqual(given)
  expect((await f.as(f.member)("company/units")).status).toBe(200)
  expect((await f.as(f.other)("company/units")).status).toBe(403)
  const row = {
    unit_id: team,
    unit_name: "Launch",
    role_id: reader,
    role_key: `custom:${reader}`,
    role_name: "Reader",
    created_at: f.now.toISOString(),
  }
  expect(await f.list()).toEqual({ status: 200, body: { data: [row] } })
  expect(await f.list(team)).toEqual({ status: 200, body: { data: [row] } })
  expect(await f.list("missing")).toEqual({ status: 200, body: { data: [] } })

  // 本人への割り当てと、チームの割り当てを、どこから来たかと一緒に返す。
  const bindings = await f.as(f.admin)(`system/accounts/${f.member.accountId}/role-bindings`)
  expect(bindings.body).toMatchObject({
    total: 2,
    role_bindings: expect.arrayContaining([
      expect.objectContaining({ group_id: null, revoked_at: expect.any(String) }),
      expect.objectContaining({
        account_id: f.member.accountId,
        group_id: team,
        role_id: reader,
        resource: null,
        revoked_at: null,
      }),
    ]),
  })

  expect((await f.remove(team, reader)).status).toBe(204)
  expect((await f.remove(team, reader)).status).toBe(204)
  expect((await f.as(f.member)("company/units")).status).toBe(403)
  expect((await f.list()).body).toEqual({ data: [] })
  expect((await f.put(team, reader)).status).toBe(200)
  expect((await f.as(f.member)("company/units")).status).toBe(200)

  const change = JSON.stringify({ group_id: team, role_id: reader })
  const audited = {
    actor_account_id: f.admin.accountId,
    target_type: "system:group-role-binding",
    authorization_json: expect.stringContaining("iam:write"),
  }
  expect(await f.audits()).toEqual([
    expect.objectContaining({
      ...audited,
      action: "system.iam.group_role_binding.created",
      before_json: null,
      after_json: change,
    }),
    expect.objectContaining({
      ...audited,
      action: "system.iam.group_role_binding.revoked",
      before_json: change,
      after_json: null,
    }),
    expect.objectContaining({ action: "system.iam.group_role_binding.created" }),
  ])
  expect(
    await f.api.db
      .prepare("SELECT token_version FROM system_accounts WHERE id = ?")
      .bind(f.member.accountId)
      .first("token_version"),
  ).toBe(0)
})

test("権限の足りない人、直前の本人確認の無い人、持っていない権限を渡そうとする人を断る", async () => {
  const f = await open()
  const reader = await f.role(["employee:read"])
  const team = await f.team(f.member)

  expect((await f.put(team, reader, f.member)).status).toBe(403)
  expect((await f.remove(team, reader, f.member)).status).toBe(403)
  expect((await f.list(team, f.member)).status).toBe(403)
  const missing = await f.as(f.admin)(`company/units/${team}/roles/${reader}`, undefined, {
    method: "PUT",
    headers: { "x-system-step-up": "" },
  })
  expect(missing.status).toBe(403)
  expect(JSON.stringify(missing.body)).toContain("step_up_required")

  const strong = await f.role(["employee:read", "payment:write"])
  expect(await f.put(team, strong)).toMatchObject({ status: 403, body: { code: "forbidden" } })
  await f.api.db
    .prepare(
      "INSERT INTO system_group_role_bindings(id,group_id,role_id,created_at) VALUES(?,?,?,0)",
    )
    .bind(crypto.randomUUID(), team, strong)
    .run()
  expect(await f.remove(team, strong)).toMatchObject({ status: 403, body: { code: "forbidden" } })
  expect((await f.list(team)).body.data).toHaveLength(1)
  expect(await f.audits()).toEqual([])
})

test("配る力のあるロール、対象を限ったロール、無いロール、無い集まりには付けない", async () => {
  const f = await open()
  const reader = await f.role(["employee:read"])
  const team = await f.team(f.member)

  expect(await f.put(team, await f.role(["iam:write"]))).toMatchObject({
    status: 409,
    body: { code: "role_grants_roles" },
  })
  expect(await f.put(team, await f.role(["system:admin"]))).toMatchObject({
    status: 409,
    body: { code: "role_grants_roles" },
  })
  expect(await f.put(team, await f.role(["report:read"], "example:report"))).toMatchObject({
    status: 400,
    body: { code: "invalid_role_binding" },
  })
  expect(await f.put(team, crypto.randomUUID())).toMatchObject({
    status: 404,
    body: { code: "role_not_found" },
  })
  expect(await f.put(team, "missing")).toMatchObject({
    status: 404,
    body: { code: "role_not_found" },
  })
  expect(await f.put("missing", reader)).toMatchObject({
    status: 404,
    body: { code: "unit_not_found" },
  })
  expect((await f.list()).body).toEqual({ data: [] })
})

test("見えないチームには付けられず、付いているロールは名前を伏せて返し、外せる", async () => {
  const f = await open(administrator.filter((permission) => permission !== "org:manage"))
  const reader = await f.role(["employee:read"])
  const hidden = await f.team(f.member, true)
  expect(await f.put(hidden, reader)).toMatchObject({
    status: 404,
    body: { code: "unit_not_found" },
  })
  await f.api.db
    .prepare(
      "INSERT INTO system_group_role_bindings(id,group_id,role_id,created_at) VALUES(?,?,?,0)",
    )
    .bind(crypto.randomUUID(), hidden, reader)
    .run()
  expect((await f.list(hidden)).body.data).toEqual([
    expect.objectContaining({ unit_id: hidden, unit_name: null, role_id: reader }),
  ])
  expect((await f.remove(hidden, reader)).status).toBe(204)
  expect((await f.list(hidden)).body.data).toEqual([])
})

/** ロールの権限を、読んだ時の内容から書き換える。 */
async function revise(f: Awaited<ReturnType<typeof open>>, id: string, keys: string[]) {
  const roles = new SystemRoleCatalogRepository(f.api.fixture.context)
  const role = await roles.find(new IamRoleIdValue({ value: id }).value)
  if (role === null || role instanceof Error) {
    throw new Error("role missing")
  }
  const revised = role.revise({
    name: role.name,
    description: role.description,
    permissionKeys: keys,
    at: f.now,
  })
  if (revised instanceof Error) {
    throw revised
  }
  return roles.update(f.admin.accountId, role, revised, [])
}

test("グループに付いたロールへ配る力を足すことは断り、外した後なら足せる", async () => {
  const f = await open()
  const reader = await f.role(["report:read"])
  const team = await f.team(f.member)
  const admin = f.as(f.admin)
  const patch = (keys: string[]) =>
    admin(
      `system/roles/${reader}`,
      { name: "Reader", description: null, permission_keys: keys },
      { method: "PATCH" },
    )
  expect((await f.put(team, reader)).status).toBe(200)

  expect((await patch(["report:read", "report:write"])).status).toBe(200)
  expect(await patch(["iam:write", "report:read"])).toMatchObject({
    status: 409,
    body: { error: "a role given to a group cannot grant roles to others" },
  })
  expect((await admin(`system/roles/${reader}`)).body.permission_keys).toEqual([
    "report:read",
    "report:write",
  ])
  expect((await f.remove(team, reader)).status).toBe(204)
  expect((await patch(["iam:write", "report:read"])).status).toBe(200)
})

test("一度でも付けたロールは、外した後も消せず、付けたことの無いロールは消せる", async () => {
  const f = await open()
  const team = await f.team(f.member)
  const erase = (id: string) => f.as(f.admin)(`system/roles/${id}`, undefined, { method: "DELETE" })
  const inUse = { status: 409, body: { code: "role_in_use" } }

  const given = await f.role(["report:read"])
  expect((await f.put(team, given)).status).toBe(200)
  expect(await erase(given)).toMatchObject(inUse)
  expect((await f.remove(team, given)).status).toBe(204)
  expect(await erase(given)).toMatchObject(inUse)

  const own = await f.role(["report:read"])
  await f.api.db
    .prepare(
      "INSERT INTO system_role_bindings(id,account_id,role_id,created_at,revoked_at) VALUES(?,?,?,0,0)",
    )
    .bind(crypto.randomUUID(), f.member.accountId, own)
    .run()
  expect(await erase(own)).toMatchObject(inUse)

  expect((await erase(await f.role(["report:read"]))).status).toBe(204)
})

test("付けるのと強くするのが同時に届いても、強いロールはグループに付かない", async () => {
  const f = await open()
  const team = await f.team(f.member)
  const context = f.api.fixture.context
  const system = withRevisionAccess(context, {
    ...context.var.revisions.access,
    accountId: f.admin.accountId,
  })
  const deps = {
    bindings: new GroupRoleBindingRepository(system),
    roles: new SystemRoleCatalogRepository(system),
  }

  const stale = await f.role(["report:read"])
  const role = await deps.roles.find(new IamRoleIdValue({ value: stale }).value)
  if (role === null || role instanceof Error) {
    throw new Error("role missing")
  }
  const binding = GroupRoleBindingEntity.bind({
    id: crypto.randomUUID(),
    groupId: team,
    role,
    at: f.now,
  })
  if (binding instanceof Error) {
    throw binding
  }
  expect(await revise(f, stale, ["iam:write", "report:read"])).toBe("updated")
  expect(await deps.bindings.create(binding)).toMatchObject({ code: "role_grants_roles" })

  for (const attempt of [1, 2, 3, 4]) {
    const contested = await f.role(["report:read"])
    const bind = () => new BindGroupRole(system, deps).execute({ groupId: team, roleId: contested })
    const strengthen = () => revise(f, contested, ["iam:write", "report:read"])
    await Promise.all(attempt % 2 === 0 ? [bind(), strengthen()] : [strengthen(), bind()])
  }
  expect(
    await f.api.db
      .prepare(
        `SELECT count(*) AS total FROM system_group_role_bindings AS binding
           JOIN system_iam_role_permissions AS permission ON permission.role_id = binding.role_id
          WHERE binding.revoked_at IS NULL AND permission.permission_key = 'iam:write'`,
      )
      .first("total"),
  ).toBe(0)
})

test("同じロールを同時に付けても外しても、一つの割り当てだけを残す", async () => {
  const f = await open()
  const reader = await f.role(["report:read"])
  const team = await f.team(f.member)

  const given = await Promise.all([f.put(team, reader), f.put(team, reader), f.put(team, reader)])
  expect(given.map((response) => response.status)).toEqual([200, 200, 200])
  expect((await f.list(team)).body.data).toHaveLength(1)
  const taken = await Promise.all([f.remove(team, reader), f.remove(team, reader)])
  expect(taken.map((response) => response.status)).toEqual([204, 204])
  expect((await f.audits()).map((audit) => audit["action"])).toEqual([
    "system.iam.group_role_binding.created",
    "system.iam.group_role_binding.revoked",
  ])
})

test("ロールの付いたチームには、組織を管理する人も自分を足せない", async () => {
  const f = await open()
  const reader = await f.role(["report:read"])
  const [bare, given] = [await f.team(f.member), await f.team(f.member)]
  expect((await f.put(given, reader)).status).toBe(200)
  const join = (unit: string, person: typeof f.admin, role: "owner" | "member" = "member") =>
    f.as(f.admin)(
      `company/units/${unit}/members/${person.accountId}`,
      { role, records_by_default: false },
      { method: "PUT" },
    )

  expect(await join(given, f.admin)).toMatchObject({
    status: 403,
    body: { code: "self_assignment" },
  })
  expect((await join(given, f.other)).status).toBe(200)
  expect((await join(bare, f.admin)).status).toBe(200)

  // 先に一員だった人は、後からロールが付いても、自分の役を変えられる。
  expect((await f.put(bare, reader)).status).toBe(200)
  expect((await join(bare, f.admin, "owner")).status).toBe(200)
  // 一度抜けると、自分では戻れない。
  expect(
    (
      await f.as(f.admin)(`company/units/${bare}/members/${f.admin.accountId}`, undefined, {
        method: "DELETE",
      })
    ).status,
  ).toBe(204)
  expect((await join(bare, f.admin)).status).toBe(403)
  // 閉じたチームでも、開き直せば効くので断る。
  await f.api.db
    .prepare("UPDATE company_units SET archived_at = '2026-01-02T00:00:00.000Z' WHERE id = ?")
    .bind(given)
    .run()
  expect(await join(given, f.admin)).toMatchObject({
    status: 403,
    body: { code: "self_assignment" },
  })
})

test("部署のロールで組織を管理する人は自分を異動でき、異動の後は管理できない", async () => {
  const f = await open()
  const managing = await f.role(["employee:read", "org:manage", "employee:lifecycle:apply"])
  const { organizationUnitId: company } = await publishCompanyRoot(f.api.db, {
    actorAccountId: f.admin.accountId,
    recordedAt: f.api.fixture.at.getTime(),
  })
  const today = await f.api.db
    .prepare(
      "SELECT effective_from AS day FROM company_resource_revisions WHERE resource_type = 'employment'",
    )
    .first<string>("day")
  const employment = await f.api.db
    .prepare("SELECT employment_id AS id FROM company_employees WHERE id = ?")
    .bind(f.member.employeeId)
    .first<string>("id")
  const base = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active",
    effectiveFrom: today,
    effectiveTo: null,
  }
  const [from, to, post] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]
  const department = (id: string, code: string) => ({
    ...base,
    type: "organization-unit",
    id: crypto.randomUUID(),
    attributes: {
      organizationUnitId: id,
      code,
      officialName: code,
      kind: "DEPARTMENT",
      parentOrganizationUnitId: company,
    },
  })
  const assignment = (unit: string, revision: number) => ({
    ...base,
    type: "assignment",
    id: post,
    revision,
    attributes: {
      employeeId: f.member.employeeId,
      employmentId: employment,
      organizationUnitId: unit,
      assignmentType: "PRIMARY",
      positionTitle: "Coordinator",
    },
  })
  const change = async (person: typeof f.admin, resources: unknown[]) =>
    f.as(person)(
      "company/organization-changes",
      { reason: "Confirmed change", resources },
      {
        headers: {
          "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
          "if-match": String(
            await f.api.db.prepare("SELECT revision FROM company_organizations").first("revision"),
          ),
        },
      },
    )
  expect(
    await change(f.admin, [department(from, "FROM"), department(to, "TO"), assignment(from, 1)]),
  ).toMatchObject({ status: 201 })
  await f.api.db
    .prepare(
      "INSERT INTO system_group_role_bindings(id,group_id,role_id,created_at) VALUES(?,?,?,0)",
    )
    .bind(crypto.randomUUID(), from, managing)
    .run()

  expect(await change(f.member, [assignment(to, 2)])).toMatchObject({ status: 201 })
  expect(await change(f.member, [assignment(from, 3)])).toMatchObject({ status: 403 })
})
