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

type Actor = Readonly<{ permissions: string[]; roleKey?: string }>

/** 指定した権限の主体で、従業員の台帳へ書くAPIを呼ぶ組み立て。 */
async function openAs(props: Actor) {
  const api = await employedApiFixture("/", "", props.permissions)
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

  const personnelManager = api.fixture.people[2]!
  await bindRole(personnelManager.accountId, "company:hr")

  const readRevision = async () => {
    const revision = await api.db
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision")
    return revision ?? 0
  }
  const send = async (
    path: string,
    body: Record<string, unknown>,
    /** 省くと、試す主体が、いまの会社の版を前提にした新しい依頼を送る。 */
    request: Readonly<{ by?: typeof personnelManager; key?: string; revision?: number }> = {},
  ) => {
    const revision = request.revision ?? (await readRevision())
    const response = await api.call(
      path,
      { reason: "Confirmed change", ...body },
      request.key,
      undefined,
      undefined,
      request.by,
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

  return { personnelManager, readRevision, send, next, seed }
}

/** 種類ごとの入口と組織の変更で、登録、更新、取消、開始日の訂正を一件ずつ試した応答の状態。 */
async function attempt(props: Actor) {
  const opened = await openAs(props)
  const tryAll = async (pathOf: (resource: Workforce) => string, set: number) => {
    const registered = await opened.seed(set)
    const register: number[] = []
    for (const resource of workforceOf(set + 1)) {
      register.push(await opened.send(pathOf(resource), { resources: [resource] }))
    }
    const update: number[] = []
    for (const resource of registered) {
      update.push(await opened.send(pathOf(resource), { resources: [await opened.next(resource)] }))
    }
    const cancel: number[] = []
    for (const resource of registered.toReversed()) {
      cancel.push(
        await opened.send(pathOf(resource), {
          resources: [{ ...(await opened.next(resource)), state: "void" }],
        }),
      )
    }
    return { register, update, cancel }
  }

  const corrected = await opened.seed(9)

  return {
    own: await tryAll((resource) => ownPaths[resource.type], 1),
    organizationChange: await tryAll(() => "company/organization-changes", 5),
    startCorrection: await opened.send("company/employment-start-corrections", {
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
    ["管理者の権限だけ", { permissions: ["system:admin"] }, none, 403],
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

/** 人事管理者が一組を取り消した後に、同じ記録を有効な版で書き直した応答の状態。 */
async function restoreCancelled(props: Actor) {
  const opened = await openAs(props)
  const by = opened.personnelManager
  const restore = async (pathOf: (resource: Workforce) => string, set: number) => {
    const workforce = await opened.seed(set)
    for (const resource of workforce.toReversed()) {
      const cancelled = { ...(await opened.next(resource)), state: "void" }
      expect(await opened.send(pathOf(resource), { resources: [cancelled] }, { by })).toBe(201)
    }
    const statuses: number[] = []
    for (const resource of workforce) {
      statuses.push(
        await opened.send(pathOf(resource), { resources: [await opened.next(resource)] }),
      )
    }
    return statuses
  }

  return {
    own: await restore((resource) => ownPaths[resource.type], 1),
    organizationChange: await restore(() => "company/organization-changes", 5),
  }
}

describe("取り消した人、従業員、雇用を有効に戻す権限", () => {
  test("従業員の編集だけの人と業務管理者には、登録と同じく断る", async () => {
    const refused = { own: [403, 403, 403], organizationChange: [403, 403, 403] }

    expect(await restoreCancelled({ permissions: ["employee:update"] })).toEqual(refused)
    expect(await restoreCancelled({ permissions: [], roleKey: "company:manager" })).toEqual(refused)
  })

  test("登録できる人は戻せる", async () => {
    expect(
      await restoreCancelled({ permissions: ["org:manage", "employee:lifecycle:apply"] }),
    ).toEqual({ own: [201, 201, 201], organizationChange: [201, 201, 201] })
  })

  test("一部の期間だけを取り消した雇用は、従業員の編集だけの人も更新できる", async () => {
    const opened = await openAs({ permissions: ["employee:update"] })
    const employment = (await opened.seed(1))[2]
    const leave = {
      ...employment,
      revision: 2,
      effectiveFrom: "2030-04-01",
      attributes: { ...employment.attributes, status: "ON_LEAVE" },
    }
    const path = ownPaths.employment
    const by = opened.personnelManager

    expect(await opened.send(path, { resources: [leave] }, { by })).toBe(201)
    expect(
      await opened.send(path, { resources: [{ ...leave, revision: 3, state: "void" }] }, { by }),
    ).toBe(201)
    expect(await opened.send(path, { resources: [{ ...employment, revision: 4 }] })).toBe(201)
  })

  test("確定済みの更新の再送は、後で取り消されていても保存済みの結果を返す", async () => {
    const opened = await openAs({ permissions: ["employee:update"] })
    const person = {
      organizationId,
      type: "person",
      id: "0190005f-0000-7000-8000-000000090001",
      revision: 1,
      state: "active",
      effectiveFrom: "2020-01-01",
      effectiveTo: null,
      attributes: { officialName: "Example" },
    }
    const path = ownPaths.person
    const by = opened.personnelManager
    expect(await opened.send(path, { resources: [person] }, { by })).toBe(201)

    const update = { resources: [{ ...person, revision: 2 }] }
    const request = { key: crypto.randomUUID(), revision: await opened.readRevision() }
    expect(await opened.send(path, update, request)).toBe(201)
    expect(
      await opened.send(path, { resources: [{ ...person, revision: 3, state: "void" }] }, { by }),
    ).toBe(201)
    expect(await opened.send(path, update, request)).toBe(200)
  })
})
