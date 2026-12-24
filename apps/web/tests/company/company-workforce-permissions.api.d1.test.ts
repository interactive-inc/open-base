import { describe, expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { employedApiFixture } from "@tests/employed-api"

const organizationId = CompanyOrganizationIdValue.DEFAULT

/** 一組の人、従業員、雇用。参照される側から順に並べる。 */
function workforceOf(set: number) {
  const id = (kind: number) => `0190005f-0000-7000-8000-0000000${kind}000${set}`
  const base = { organizationId, revision: 1, state: "active", effectiveTo: null } as const
  return [
    {
      ...base,
      type: "person",
      id: id(1),
      effectiveFrom: "2020-01-01",
      attributes: { officialName: `Example ${set}` },
    },
    {
      ...base,
      type: "employee",
      id: id(2),
      effectiveFrom: "2020-01-01",
      attributes: { personId: id(1), employeeCode: `W00${set}` },
    },
    {
      ...base,
      type: "employment",
      id: id(3),
      effectiveFrom: "2020-04-01",
      attributes: { employeeId: id(2), status: "ACTIVE", employmentType: "FULL_TIME" },
    },
  ] as const
}

type Workforce = ReturnType<typeof workforceOf>[number]

const ownPaths = {
  person: "company/people",
  employee: "company/employees",
  employment: "company/employments",
} as const satisfies Record<Workforce["type"], string>

/** 種類ごとの入口と組織の変更で、登録、更新、取消、開始日の訂正を一件ずつ試した応答の状態。 */
async function attempt(props: { permissions: string[]; roleKey?: string }) {
  const api = await employedApiFixture("/", "", props.permissions)

  if (props.roleKey !== undefined) {
    await api.db
      .prepare(
        "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) SELECT ?,?,id,0 FROM system_iam_roles WHERE key = ?",
      )
      .bind(crypto.randomUUID(), api.person.accountId, props.roleKey)
      .run()
  }

  const send = async (path: string, body: Record<string, unknown>) => {
    const revision = await api.db
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision")
    const response = await api.call(
      path,
      { reason: "Confirmed change", ...body },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { "x-company-organization-id": organizationId, "if-match": `"${revision}"` },
    )
    if (response.status === 403) {
      expect(await response.json()).toMatchObject({ code: "company_access_denied" })
    }
    return response.status
  }
  const next = async (resource: Workforce) => {
    const head = await api.db
      .prepare(
        "SELECT revision FROM company_resource_heads WHERE resource_type = ? AND resource_id = ?",
      )
      .bind(resource.type, resource.id)
      .first<number>("revision")
    return { ...resource, revision: (head ?? 0) + 1 }
  }
  const seed = async (set: number) => {
    const workforce = workforceOf(set)
    await api.fixture.write(
      workforce.map((resource) => ({
        ...resource,
        effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
      })),
    )
    return workforce
  }
  const tryAll = async (pathOf: (resource: Workforce) => string, set: number) => {
    const registered = await seed(set)
    const register: number[] = []
    for (const resource of workforceOf(set + 1)) {
      register.push(await send(pathOf(resource), { resources: [resource] }))
    }
    const update: number[] = []
    for (const resource of registered) {
      update.push(await send(pathOf(resource), { resources: [await next(resource)] }))
    }
    const cancel: number[] = []
    for (const resource of registered.toReversed()) {
      cancel.push(
        await send(pathOf(resource), {
          resources: [{ ...(await next(resource)), state: "void" }],
        }),
      )
    }
    return { register, update, cancel }
  }

  const corrected = await seed(9)

  return {
    own: await tryAll((resource) => ownPaths[resource.type], 1),
    organizationChange: await tryAll(() => "company/organization-changes", 5),
    startCorrection: await send("company/employment-start-corrections", {
      employmentId: corrected[2].id,
      correctsRevision: 1,
      startsOn: "2020-05-01",
      evidenceReferences: [
        { context: "system", kind: "document", id: "hire:original", version: "1" },
      ],
    }),
  }
}

const all = { register: [201, 201, 201], update: [201, 201, 201], cancel: [201, 201, 201] }
const none = { register: [403, 403, 403], update: [403, 403, 403], cancel: [403, 403, 403] }
const updateOnly = { ...none, update: [201, 201, 201] }

describe("人、従業員、雇用を変える権限", () => {
  for (const [label, props, expected, startCorrection] of [
    ["組織の管理だけ", { permissions: ["org:manage"] }, none, 403],
    ["人事発令の確定だけ", { permissions: ["employee:lifecycle:apply"] }, none, 403],
    [
      "組織の管理と人事発令の確定",
      { permissions: ["org:manage", "employee:lifecycle:apply"] },
      all,
      201,
    ],
    ["従業員の編集だけ", { permissions: ["employee:update"] }, updateOnly, 201],
    [
      "組織の管理と従業員の編集",
      { permissions: ["org:manage", "employee:update"] },
      updateOnly,
      201,
    ],
    ["管理者", { permissions: ["system:admin"] }, all, 201],
    ["用意している人事管理者のロール", { permissions: [], roleKey: "company:hr" }, all, 201],
    [
      "用意している業務管理者のロール",
      { permissions: [], roleKey: "company:manager" },
      updateOnly,
      201,
    ],
    ["用意しているシステム管理者のロール", { permissions: [], roleKey: "company:root" }, all, 201],
  ] as const) {
    test(`${label}は、種類ごとの入口と組織の変更で同じ答えになる`, async () => {
      expect(await attempt({ ...props, permissions: [...props.permissions] })).toEqual({
        own: expected,
        organizationChange: expected,
        startCorrection,
      })
    })
  }
})
