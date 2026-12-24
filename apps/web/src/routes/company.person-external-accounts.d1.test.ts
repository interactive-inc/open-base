import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { employedApiFixture } from "@tests/employed-api"

const organizationId = CompanyOrganizationIdValue.DEFAULT
const path = "company/person-external-accounts"

const account = (id: string, attributes: Record<string, unknown> = {}) => ({
  organizationId,
  type: "person-external-account",
  id,
  revision: 1,
  state: "active",
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  attributes: { personId: "person:first", provider: "chat", subject: "U1", ...attributes },
})

const personOf = (id: string) => ({
  organizationId,
  type: "person" as const,
  id,
  revision: 1,
  state: "active" as const,
  effectiveFrom: CalendarDateValue.restore("2020-01-01"),
  effectiveTo: null,
  attributes: { officialName: "Example Person" },
})

async function openAs(permissions: string[]) {
  const api = await employedApiFixture("/", "", permissions)
  await api.fixture.write([personOf("person:first"), personOf("person:second")])
  const revision = async () =>
    (await api.db
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision")) ?? 0
  const request = async (target: string, body?: unknown) => {
    const response = await api.call(
      target,
      body,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { "x-company-organization-id": organizationId, "if-match": `"${await revision()}"` },
    )

    return { status: response.status, body: await response.json() }
  }
  const save = (...resources: unknown[]) =>
    request(path, { reason: "Confirmed with the person", resources })

  return { save, request, read: () => request(path) }
}

test("登録、変更、取消ができ、読むと属性をそのまま返す", async () => {
  const api = await openAs(["employee:read", "employee:update"])
  const first = account("external:first", {
    workspace: "T1",
    handle: "example",
    displayName: "Example Person",
    url: "https://example.com/u/1",
  })
  expect(await api.save(first)).toMatchObject({ status: 201 })
  expect(await api.read()).toMatchObject({
    status: 200,
    body: { resources: [{ id: "external:first", revision: 1, attributes: first.attributes }] },
  })

  const renamed = { ...first, revision: 2, attributes: { ...first.attributes, handle: "renamed" } }
  expect(await api.save(renamed)).toMatchObject({ status: 201 })
  expect(await api.save({ ...renamed, revision: 3, state: "void" })).toMatchObject({ status: 201 })
})

test("有効な同じアカウントを二人に付けず、取り消した後と、取消と一緒の付け替えは通す", async () => {
  const api = await openAs(["employee:read", "employee:update"])
  const first = account("external:first")
  const second = account("external:second", { personId: "person:second" })
  expect(await api.save(first)).toMatchObject({ status: 201 })
  expect(await api.save(second)).toMatchObject({
    status: 422,
    body: { code: "external_account_in_use" },
  })
  expect(
    await api.save(account("external:other", { personId: "person:second", workspace: "T1" })),
  ).toMatchObject({ status: 201 })
  expect(await api.save({ ...first, revision: 2, state: "void" }, second)).toMatchObject({
    status: 201,
  })
})

test("人物が無ければ断り、有効な外部アカウントが残る人物は取り消せない", async () => {
  const api = await openAs([
    "employee:read",
    "employee:update",
    "org:manage",
    "employee:lifecycle:apply",
  ])
  expect(await api.save(account("external:nobody", { personId: "person:nobody" }))).toMatchObject({
    status: 422,
  })
  expect(await api.save(account("external:first"))).toMatchObject({ status: 201 })
  const cancelPerson = () =>
    api.request("company/people", {
      reason: "Registered by mistake",
      resources: [{ ...personOf("person:first"), revision: 2, state: "void" }],
    })
  expect(await cancelPerson()).toMatchObject({ status: 422 })
  expect(
    await api.save({ ...account("external:first"), revision: 2, state: "void" }),
  ).toMatchObject({ status: 201 })
  expect(await cancelPerson()).toMatchObject({ status: 201 })
})

test("従業員の閲覧だけ、組織の管理だけの人は書き込めない", async () => {
  const reader = await openAs(["employee:read"])
  expect(await reader.save(account("external:first"))).toMatchObject({ status: 403 })
  expect(await reader.read()).toMatchObject({ status: 200, body: { resources: [] } })

  const organizer = await openAs(["org:manage"])
  expect(await organizer.save(account("external:first"))).toMatchObject({ status: 403 })
})

test("提供元の書式、知らない属性、httpでない場所を断る", async () => {
  const api = await openAs(["employee:read", "employee:update"])
  for (const attributes of [
    { provider: "Chat" },
    { subject: "has space" },
    { url: "javascript:alert(1)" },
    { password: "secret" },
  ]) {
    expect(await api.save(account("external:first", attributes))).toMatchObject({ status: 400 })
  }
})
