import { expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { employedApiFixture } from "@tests/employed-api"

const employeeId = WorkforceIdValue.restore("employee", "EMP/1:社員")
const accountId = new AccountIdValue({ value: "0190005f-0000-7000-8000-000000000001" }).value

/** 別の台帳から移した、UUIDでないIDの従業員がサインインできる状態を作る。 */
async function setup() {
  const api = await employedApiFixture("/company/", "", [
    "audit:read",
    "audit:export",
    "application:read:all",
    "notification:send",
  ])
  await api.db.batch([
    api.db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(accountId),
    api.db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), accountId, api.role),
  ])
  const base = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active",
    effectiveFrom: api.fixture.resources[0]!.effectiveFrom,
    effectiveTo: null,
  } as const
  await api.fixture.write([
    { ...base, type: "person", id: "person:1", attributes: { officialName: "Example" } },
    {
      ...base,
      type: "employee",
      id: employeeId,
      attributes: { personId: "person:1", employeeCode: "W001" },
    },
  ])
  await api.fixture.write([
    {
      ...base,
      type: "employment",
      id: "employment:1",
      attributes: { employeeId, status: "ACTIVE", employmentType: "CONTRACT" },
    },
    {
      ...base,
      type: "account-employee-link",
      id: "link:1",
      attributes: { accountId, employeeId },
    },
  ])
  const send = async (path: string, body?: unknown) => {
    const response = await api.call(path, body, undefined, undefined, undefined, {
      accountId,
      employeeId,
    })
    const text = await response.text()
    expect(response.status, text).toBeLessThan(300)
    return text
  }
  return { ...api, send }
}

/** 書き出しの範囲は、秒までの日時で受ける。 */
const second = (at: Date, offset: number) =>
  new Date(at.getTime() + offset).toISOString().replace(/\.\d+Z$/, "Z")

test("UUIDでないIDの従業員も、本人の情報と監査を読み、通知を受け取り、申請の絞り込みに使える", async () => {
  const f = await setup()

  expect(JSON.parse(await f.send("current-profile"))).toMatchObject({ id: employeeId })

  await f.send("audit-events")
  const listed = JSON.parse(await f.send("audit-events"))
  expect(listed.data).toMatchObject([
    { action: "audit.event.searched", actor_employee_id: employeeId },
  ])
  expect(JSON.parse(await f.send(`audit-events/${listed.data[0].event_id}`))).toMatchObject({
    actor_employee_id: employeeId,
  })
  expect(
    await f.send("audit-event-exports", {
      from: second(f.fixture.at, -86_400_000),
      to: second(f.fixture.at, 86_400_000),
    }),
  ).toContain(employeeId)

  expect(
    JSON.parse(
      await f.send("notifications", { recipient_employee_code: "W001", title: "Example" }),
    ),
  ).toMatchObject({ recipient_employee_id: employeeId })

  const applicant = encodeURIComponent(employeeId)
  expect(
    JSON.parse(await f.send(`application-requests/admin?applicant_id=${applicant}`)),
  ).toMatchObject({ data: [] })
})
