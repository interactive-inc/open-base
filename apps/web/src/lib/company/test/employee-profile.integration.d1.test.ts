import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { createContext } from "@open-base/core/lib/database/create-context"
import { OrganizationResourceAdoptionEntity } from "@open-base/core/company/organization/domain/entities/organization-resource-adoption.entity"
import { OrganizationResourceAdoptionSnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/organization-resource-adoption-snapshot.adapter"
import { OrganizationResourceAdoptionRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/organization-resource-adoption.repository"
import * as employeeText from "@open-base/core/company/kernel/lib/employee-text"
import { CurrentOrganizationReadModelAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/current-organization-read-model.adapter"
import { POST as POST_PEOPLE } from "@/routes/company.people"
import { execSql } from "@system/test/local-d1/exec-sql.test-support"
import { describe, expect, vi, test } from "vitest"
import { testAccountId } from "@system/test/system-test-id.test-support"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { Hono } from "hono"
import { drizzle } from "drizzle-orm/d1"
import { z } from "zod"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { employeeProfileVersionSchema } from "@open-base/core/company/workforce/lib/employee-profile-version"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { ReadCompanyAccountDisplayNamesAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/read-company-account-display-names.adapter"
import { CompanyEmployeeDirectoryReadAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-directory-read.adapter"
import { EmployeeProfileSnapshotAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-profile-snapshot.adapter"
import { readCompanyEmployeeProfiles } from "@/lib/company/operations/read-company-employee-profiles"
import { GET as GET_NAME, PUT as PUT_NAME } from "@/routes/company.employee-directory.$code"
import { GET as GET_PHONE, PUT as PUT_PHONE } from "@/routes/company.my-profile"
import type { CompanyHttpEnvironment } from "@/lib/company/request-environment/company-request-environment"
import { CompanyHTTPException } from "@/lib/company/errors"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { COMPANY_TEST_MIGRATIONS_DIR } from "@/lib/company/test/migrations-directory.test-support"
import {
  COMPANY_DEFAULT_ORGANIZATION_ID,
  COMPANY_ROOT_ORGANIZATION_UNIT_ID,
} from "@open-base/core/company/kernel/lib/company-organization-identity"

const schemaSql = readdirSync(COMPANY_TEST_MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => readFileSync(join(COMPANY_TEST_MIGRATIONS_DIR, file), "utf8"))
  .join("\n")
const employeeId = "ac40a5a7-eb38-4dde-bd13-dfc0a5613148"
const responseSchema = z.object({
  name: z.string(),
  phone: z.string().nullable(),
  profile: employeeProfileVersionSchema.nullable(),
})

async function fixture() {
  const database = await createLocalD1Database({ schema: schemaSql })
  await execSql(
    database,
    `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
    VALUES ('e419466c-18a7-4fec-a665-7bf591769bf4', 'active', 0, 0, 0), ('2ccf9e1e-fbf0-4aae-a773-d07276461938', 'active', 0, 0, 0)`,
  )
  const clock = { now: new Date("2026-06-01T15:00:00Z") }
  const actor = CompanyActorValue.restore({
    accountId: "e419466c-18a7-4fec-a665-7bf591769bf4",
    employeeId,
    organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
    capabilities: [],
    permissions: ["employee:read", "employee:write:basic"],
  })
  const actors = { current: actor }
  const environment = { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo" }
  const app = new Hono<CompanyHttpEnvironment>()
  app.use("*", async (context, next) => {
    context.set("companyActor", actors.current)
    context.set("now", () => clock.now)
    context.set("wallTime", () => Date.now())
    context.set("uuid", () => crypto.randomUUID())
    context.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
    context.set("companyClock", context.var.now)
    context.set("database", drizzle(database))
    context.set("auditContext", {
      requestId: crypto.randomUUID(),
      clientName: "api",
      clientIp: null,
      externalRequestId: null,
    })
    await next()
  })
  app.onError((error, context) => {
    if (!(error instanceof CompanyHTTPException)) {
      throw error
    }
    return context.json({ code: error.code }, error.status)
  })
  app
    .get("/company/employee-directory/:code", ...GET_NAME)
    .put("/company/employee-directory/:code", ...PUT_NAME)
    .get("/company/my-profile", ...GET_PHONE)
    .put("/company/my-profile", ...PUT_PHONE)
    .post("/company/people", ...POST_PEOPLE)
  const initial = CompanyChangeValue.create({
    commandId: "profile:initial",
    expectedRevision: 0,
    actorAccountId: actor.accountId,
    reason: "Record confirmed workforce facts",
    recordedAt: 0,
    resources: [
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "person",
        id: "person:profile",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: {
          officialName: "Example Person",
          email: "you@example.com",
          phone: "010-1000-1000",
        },
      },
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "employee",
        id: employeeId,
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: { personId: "person:profile", employeeCode: "PROFILE-001" },
      },
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "employment",
        id: "5b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a41",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: { employeeId, status: "ACTIVE", employmentType: "FULL_TIME" },
      },
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "account-employee-link",
        id: "5b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a42",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: { accountId: "e419466c-18a7-4fec-a665-7bf591769bf4", employeeId },
      },
    ],
  })
  if (initial instanceof Error) {
    throw initial
  }
  expect(await new RevisionFixture({ database }).write(initial)).toMatchObject({
    kind: "applied",
  })
  await execSql(
    database,
    `INSERT INTO company_account_profiles (organization_id, account_id, display_name, created_at, updated_at)
      VALUES ('${COMPANY_DEFAULT_ORGANIZATION_ID}', 'e419466c-18a7-4fec-a665-7bf591769bf4', 'Example Person', 0, 0),
      ('${COMPANY_DEFAULT_ORGANIZATION_ID}', '2ccf9e1e-fbf0-4aae-a773-d07276461938', 'Unlinked Person', 0, 0);`,
  )
  const read = (path = "/company/my-profile") => app.request(path, {}, environment)
  const version = async () => {
    const response = await read()
    expect(response.status).toBe(200)
    const profile = responseSchema.parse(await response.json()).profile
    if (profile === null) {
      throw new Error("missing profile")
    }
    return profile
  }
  const write = (
    body: Record<string, unknown>,
    key = "profile-change",
    path = "/company/my-profile",
  ) =>
    app.request(
      path,
      {
        method: "PUT",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify({ reason: "Confirm corrected personal details", ...body }),
      },
      environment,
    )
  const counts = () =>
    database
      .prepare(`SELECT
    (SELECT count(*) FROM company_resource_revisions WHERE resource_type = 'person') AS revisions,
    (SELECT count(*) FROM company_command_receipts) AS receipts,
    (SELECT revision FROM company_organizations WHERE id = '${COMPANY_DEFAULT_ORGANIZATION_ID}') AS organization_revision`)
      .first<{ revisions: number; receipts: number; organization_revision: number }>()
  const rows = () =>
    database
      .prepare("SELECT official_name, email, phone FROM company_employees WHERE id = ?1")
      .bind(employeeId)
      .first<{ official_name: string; email: string | null; phone: string | null }>()
  return { database, clock, actors, actor, read, version, write, counts, rows, app, environment }
}

test("Account表示名も会社営業日の人物履歴を使い、将来の改名を先に表示しない", async () => {
  const context = await fixture()
  const change = CompanyChangeValue.create({
    commandId: "future-name",
    expectedRevision: 1,
    actorAccountId: context.actor.accountId,
    reason: "Confirmed future name",
    recordedAt: context.clock.now.getTime(),
    resources: [
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "person",
        id: "person:profile",
        revision: 2,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-07-01"),
        effectiveTo: null,
        attributes: {
          officialName: "Future Person",
          email: "you@example.com",
          phone: "010-1000-1000",
        },
      },
    ],
  })
  if (change instanceof Error) {
    throw change
  }
  expect(await new RevisionFixture({ database: context.database }).write(change)).toMatchObject({
    kind: "applied",
  })
  for (const instant of ["2026-06-30T14:59:59Z", "2026-06-30T15:00:00Z"]) {
    const names = await new ReadCompanyAccountDisplayNamesAdapter(
      createContext(context.database),
    ).readCompanyAccountDisplayNames({
      organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
      accountIds: ["e419466c-18a7-4fec-a665-7bf591769bf4", "2ccf9e1e-fbf0-4aae-a773-d07276461938"],
      now: instant,
      timeZone: "Asia/Tokyo",
    })
    if (names instanceof Error) {
      throw names
    }
    expect(names.get("e419466c-18a7-4fec-a665-7bf591769bf4")).toBe(
      instant.endsWith("14:59:59Z") ? "Example Person" : "Future Person",
    )
    expect(names.get("2ccf9e1e-fbf0-4aae-a773-d07276461938")).toBe("Unlinked Person")
  }
})

test("人物履歴の開始前は接続済みAccountの古いprofileを表示せず、未接続profileだけを返す", async () => {
  const context = await fixture()
  const names = await new ReadCompanyAccountDisplayNamesAdapter(
    createContext(context.database),
  ).readCompanyAccountDisplayNames({
    organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
    accountIds: ["e419466c-18a7-4fec-a665-7bf591769bf4", "2ccf9e1e-fbf0-4aae-a773-d07276461938"],
    now: "2025-12-31T14:59:59Z",
    timeZone: "Asia/Tokyo",
  })
  expect([...names]).toEqual([["2ccf9e1e-fbf0-4aae-a773-d07276461938", "Unlinked Person"]])
})

test("旧Account対応表と互換ビューを除いても公開対応と人物履歴から表示名を取得する", async () => {
  const context = await fixture()
  // 移行後の旧台帳撤去を再現するため、テストDBだけの削除ガードを外す。
  await execSql(
    context.database,
    "DROP TRIGGER IF EXISTS company_account_employee_links_delete_guard",
  )
  await context.database
    .prepare(
      "DELETE FROM company_account_employee_links WHERE account_id = 'e419466c-18a7-4fec-a665-7bf591769bf4'",
    )
    .run()
  await execSql(context.database, "DROP VIEW IF EXISTS company_account_employee_link_periods")
  const names = await new ReadCompanyAccountDisplayNamesAdapter(
    createContext(context.database),
  ).readCompanyAccountDisplayNames({
    organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
    accountIds: ["e419466c-18a7-4fec-a665-7bf591769bf4"],
    now: "2026-06-01T00:00:00Z",
    timeZone: "Asia/Tokyo",
  })
  expect(names.get("e419466c-18a7-4fec-a665-7bf591769bf4")).toBe("Example Person")
})

test("Account表示名の参照範囲と複数会社の優先順を守り、大量のIDも一つの参照で扱う", async () => {
  const context = await fixture()
  await execSql(
    context.database,
    `INSERT INTO company_organizations
    (id, revision, name, representative_name, created_at, updated_at)
    VALUES ('01900060-0000-7000-8000-3feeb980fa36', 0, 'Other', 'Other', 0, 0);
    INSERT INTO company_account_profiles (organization_id, account_id, display_name, created_at, updated_at) VALUES ('01900060-0000-7000-8000-3feeb980fa36', 'e419466c-18a7-4fec-a665-7bf591769bf4', 'Other organization name', 0, 0)`,
  )
  const accountIds = Array.from({ length: 150 }, (_, index) => testAccountId(`bulk-${index}`))
  for (const id of accountIds) {
    await context.database.batch([
      context.database
        .prepare(
          "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?1, 'active', 0, 0, 0)",
        )
        .bind(id),
      context.database
        .prepare(
          `INSERT INTO company_account_profiles (organization_id, account_id, display_name, created_at, updated_at) VALUES ('${COMPANY_DEFAULT_ORGANIZATION_ID}', ?1, ?1, 0, 0)`,
        )
        .bind(id),
    ])
  }
  for (const organizationIds of [
    [COMPANY_DEFAULT_ORGANIZATION_ID],
    [COMPANY_DEFAULT_ORGANIZATION_ID, "01900060-0000-7000-8000-3feeb980fa36"],
    ["*"],
    ["01900060-0000-7000-8000-fc74928b5e2f"],
    [],
  ]) {
    const names = await new ReadCompanyAccountDisplayNamesAdapter(
      createContext(context.database),
    ).readCompanyAccountDisplayNames({
      organizationIds,
      accountIds: [
        "e419466c-18a7-4fec-a665-7bf591769bf4",
        ...accountIds,
        "e419466c-18a7-4fec-a665-7bf591769bf4",
      ],
      now: "2026-06-01T00:00:00Z",
      timeZone: "Asia/Tokyo",
    })
    if (
      organizationIds.length === 0 ||
      organizationIds.includes("01900060-0000-7000-8000-fc74928b5e2f")
    ) {
      expect(names.size).toBe(0)
    } else {
      expect(names.size).toBe(151)
      expect(names.get("e419466c-18a7-4fec-a665-7bf591769bf4")).toBe(
        organizationIds.length === 1 && organizationIds[0] === COMPANY_DEFAULT_ORGANIZATION_ID
          ? "Example Person"
          : "Other organization name",
      )
      expect(names.get(accountIds[149]!)).toBe(accountIds[149])
    }
  }
})

test("会社timezoneが不明なAccount名を推測して返さない", async () => {
  const context = await fixture()
  for (const timeZone of [undefined, "invalid/timezone"]) {
    const rejected = await new ReadCompanyAccountDisplayNamesAdapter(
      createContext(context.database),
    )
      .readCompanyAccountDisplayNames({
        organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
        accountIds: ["e419466c-18a7-4fec-a665-7bf591769bf4"],
        now: "2026-06-01T00:00:00Z",
        timeZone,
      })
      .catch((error: unknown) => error)
    expect(rejected).toBeInstanceOf(Error)
  }
})

test("Account対応の終了日には古いprofile名へ戻らず、会社上の表示を閉じる", async () => {
  const context = await fixture()
  const link = CompanyChangeValue.create({
    commandId: "confirmed-account-period",
    expectedRevision: 1,
    actorAccountId: context.actor.accountId,
    reason: "Confirmed correspondence period",
    recordedAt: 1,
    resources: [
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "account-employee-link",
        id: "5b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a42",
        revision: 2,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: CalendarDateValue.restore("2026-07-01"),
        attributes: { accountId: "e419466c-18a7-4fec-a665-7bf591769bf4", employeeId },
      },
    ],
  })
  if (link instanceof Error) {
    throw link
  }
  expect(await new RevisionFixture({ database: context.database }).write(link)).toMatchObject({
    kind: "applied",
  })
  const names = await new ReadCompanyAccountDisplayNamesAdapter(
    createContext(context.database),
  ).readCompanyAccountDisplayNames({
    organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
    accountIds: ["e419466c-18a7-4fec-a665-7bf591769bf4"],
    now: "2026-06-30T15:00:00Z",
    timeZone: "Asia/Tokyo",
  })
  expect(names.size).toBe(0)
  expect(
    await context.database
      .prepare(
        "SELECT display_name FROM company_account_profiles WHERE account_id = 'e419466c-18a7-4fec-a665-7bf591769bf4'",
      )
      .first<string>("display_name"),
  ).toBe("Example Person")
})

test("Account対応の空白期間と再接続を公開revisionだけで判定する", async () => {
  const context = await fixture()
  for (const [revision, expectedRevision, state, effectiveFrom] of [
    [2, 1, "void", "2026-07-01"],
    [3, 2, "active", "2026-09-01"],
  ] as const) {
    const change = CompanyChangeValue.create({
      commandId: `account-link:${revision}`,
      expectedRevision,
      actorAccountId: context.actor.accountId,
      reason: "Confirmed Account correspondence",
      recordedAt: revision,
      resources: [
        {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "account-employee-link",
          id: "5b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a42",
          revision,
          state,
          effectiveFrom: CalendarDateValue.restore(effectiveFrom),
          effectiveTo: null,
          attributes: { accountId: "e419466c-18a7-4fec-a665-7bf591769bf4", employeeId },
        },
      ],
    })
    if (change instanceof Error) {
      throw change
    }
    expect(await new RevisionFixture({ database: context.database }).write(change)).toMatchObject({
      kind: "applied",
    })
  }
  for (const [now, expectedName] of [
    ["2026-06-30T14:59:59Z", "Example Person"],
    ["2026-06-30T15:00:00Z", undefined],
    ["2026-08-31T15:00:00Z", "Example Person"],
  ] as const) {
    const names = await new ReadCompanyAccountDisplayNamesAdapter(
      createContext(context.database),
    ).readCompanyAccountDisplayNames({
      organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
      accountIds: ["e419466c-18a7-4fec-a665-7bf591769bf4"],
      now,
      timeZone: "Asia/Tokyo",
    })
    expect(names.get("e419466c-18a7-4fec-a665-7bf591769bf4")).toBe(expectedName)
  }
})

describe("employee profile writes share the public Person history", () => {
  test("氏名の成功応答、名簿、人物履歴、Account表示名が一致し、過去の氏名を保全する", async () => {
    const context = await fixture()
    const profile = await context.version()
    await execSql(
      context.database,
      "DROP TRIGGER IF EXISTS company_account_employee_links_delete_guard",
    )
    await context.database
      .prepare(
        "DELETE FROM company_account_employee_links WHERE account_id = 'e419466c-18a7-4fec-a665-7bf591769bf4'",
      )
      .run()
    const response = await context.write(
      { name: "Changed Person", profile },
      "name-change",
      "/company/employee-directory/PROFILE-001",
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ name: "Changed Person", replayed: false })
    expect(
      await (await context.read("/company/employee-directory/PROFILE-001")).json(),
    ).toMatchObject({ name: "Changed Person" })
    expect(await context.rows()).toEqual({
      official_name: "Changed Person",
      email: "you@example.com",
      phone: "010-1000-1000",
    })
    expect(
      (
        await context.database
          .prepare(
            "SELECT account_id, display_name FROM company_account_profiles ORDER BY account_id",
          )
          .all<{ account_id: string; display_name: string }>()
      ).results,
    ).toEqual([
      { account_id: "2ccf9e1e-fbf0-4aae-a773-d07276461938", display_name: "Unlinked Person" },
      { account_id: "e419466c-18a7-4fec-a665-7bf591769bf4", display_name: "Changed Person" },
    ])
    const history = await new RevisionFixture({ database: context.database }).findMany({
      organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
      types: ["person"],
      effectiveOn: CalendarDateValue.restore("2026-06-01"),
    })
    expect(history.ok && history.resources[0]?.readText("officialName")).toBe("Example Person")
    expect(
      await context.database
        .prepare(
          "SELECT actor_account_id, reason, effective_from FROM company_resource_revisions WHERE resource_type = 'person' AND revision = 2",
        )
        .first<{ actor_account_id: string; reason: string; effective_from: string }>(),
    ).toEqual({
      actor_account_id: "e419466c-18a7-4fec-a665-7bf591769bf4",
      reason: "officialName: Confirm corrected personal details",
      effective_from: "2026-06-02",
    })
  })

  test("電話番号だけを変え、nullで削除でき、氏名とemailを巻き戻さない", async () => {
    const context = await fixture()
    expect(
      (
        await context.write(
          { name: "Changed Person", profile: await context.version() },
          "rename",
          "/company/employee-directory/PROFILE-001",
        )
      ).status,
    ).toBe(200)
    expect(
      (await context.write({ phone: "020-2000-2000", profile: await context.version() })).status,
    ).toBe(200)
    expect(await context.rows()).toEqual({
      official_name: "Changed Person",
      email: "you@example.com",
      phone: "020-2000-2000",
    })
    expect(
      (await context.write({ phone: null, profile: await context.version() }, "clear-phone"))
        .status,
    ).toBe(200)
    expect(await (await context.read()).json()).toMatchObject({
      name: "Changed Person",
      phone: null,
    })
  })

  test("古い画面の更新を拒否し、後続変更後の再送も元の結果を返して履歴を増やさない", async () => {
    const context = await fixture()
    const profile = await context.version()
    const body = { phone: "020-2000-2000", profile }
    expect((await context.write(body)).status).toBe(200)
    expect((await context.write({ phone: "030-3000-3000", profile }, "stale")).status).toBe(409)
    expect(
      (await context.write({ phone: null, profile: await context.version() }, "clear")).status,
    ).toBe(200)
    const before = await context.counts()
    const replay = await context.write(body)
    expect(replay.status).toBe(200)
    expect(await replay.json()).toMatchObject({ phone: "020-2000-2000", replayed: true })
    expect(await context.counts()).toEqual(before)
    expect(await context.rows()).toMatchObject({ phone: null })
    expect((await context.write({ ...body, phone: "040-4000-4000" })).status).toBe(409)
  })

  test("他人の電話、会社範囲外、氏名変更権限なし、従業員番号の取り違えを拒否する", async () => {
    const context = await fixture()
    const profile = await context.version()
    expect(
      (
        await context.write({
          phone: null,
          profile: { ...profile, employeeId: "1953cffc-119b-42c7-bbab-82c56499e4ac" },
        })
      ).status,
    ).toBe(403)
    context.actors.current = CompanyActorValue.restore({
      accountId: "e419466c-18a7-4fec-a665-7bf591769bf4",
      employeeId,
      organizationIds: ["01900060-0000-7000-8000-12268fccf2cc"],
      capabilities: ["company:admin"],
    })
    expect((await context.write({ phone: null, profile })).status).toBe(403)
    context.actors.current = CompanyActorValue.restore({
      accountId: "e419466c-18a7-4fec-a665-7bf591769bf4",
      employeeId,
      organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
      capabilities: [],
    })
    expect(
      (
        await context.write(
          { name: "Changed Person", profile },
          "name",
          "/company/employee-directory/PROFILE-001",
        )
      ).status,
    ).toBe(403)
    context.actors.current = context.actor
    expect(
      (
        await context.write(
          { name: "Changed Person", profile },
          "wrong-code",
          "/company/employee-directory/WRONG",
        )
      ).status,
    ).toBe(409)
    expect(await context.counts()).toEqual({ revisions: 1, receipts: 1, organization_revision: 1 })
  })

  test("版・冪等キーのない旧契約と未知の項目を受け付けない", async () => {
    const context = await fixture()
    expect((await context.write({ phone: null })).status).toBe(400)
    expect(
      (
        await context.write({
          phone: null,
          profile: await context.version(),
          email: "other@example.com",
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await context.app.request(
          "/company/my-profile",
          {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              phone: null,
              profile: await context.version(),
              reason: "Confirmed change",
            }),
          },
          context.environment,
        )
      ).status,
    ).toBe(400)
  })

  test("Account表示名の保存失敗は人物履歴・従業員表示・commandも取り消す", async () => {
    const context = await fixture()
    const profile = await context.version()
    const before = await context.counts()
    await execSql(
      context.database,
      "CREATE TRIGGER reject_profile_update BEFORE UPDATE ON company_account_profiles BEGIN SELECT RAISE(ABORT, 'profile_update_rejected'); END;",
    )
    expect(
      (
        await context.write(
          { name: "Changed Person", profile },
          "failed",
          "/company/employee-directory/PROFILE-001",
        )
      ).status,
    ).toBe(503)
    expect(await context.counts()).toEqual(before)
    expect(await context.rows()).toMatchObject({ official_name: "Example Person" })
    await execSql(context.database, "DROP TRIGGER reject_profile_update;")
    expect(
      (
        await context.write(
          { name: "Changed Person", profile },
          "failed",
          "/company/employee-directory/PROFILE-001",
        )
      ).status,
    ).toBe(200)
  })

  test("200文字の氏名を切り詰めず保存する", async () => {
    const context = await fixture()
    const name = "名".repeat(200)
    expect(
      (
        await context.write(
          { name, profile: await context.version() },
          "long-name",
          "/company/employee-directory/PROFILE-001",
        )
      ).status,
    ).toBe(200)
    expect(await context.rows()).toMatchObject({ official_name: name })
  })

  test("営業日を越えた未保存の編集を拒否し、前日の成功操作は再送できる", async () => {
    const context = await fixture()
    const profile = await context.version()
    const body = { phone: null, profile }
    expect((await context.write(body)).status).toBe(200)
    context.clock.now = new Date("2026-06-02T15:00:00Z")
    expect((await context.write(body, "new-after-midnight")).status).toBe(409)
    expect((await context.write(body)).status).toBe(200)
  })
  test("保存直前の公開Person更新と競合しても片方だけを確定する", async () => {
    const context = await fixture()
    const profile = await context.version()
    const competing = CompanyChangeValue.create({
      commandId: "competing-person",
      expectedRevision: profile.organizationRevision,
      actorAccountId: context.actor.accountId,
      reason: "Correct confirmed email",
      recordedAt: context.clock.now.getTime(),
      resources: [
        {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "person",
          id: "person:profile",
          revision: 2,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(profile.effectiveOn),
          effectiveTo: null,
          attributes: {
            officialName: "Example Person",
            email: "changed@example.com",
            phone: "010-1000-1000",
          },
        },
      ],
    })
    if (competing instanceof Error) {
      throw competing
    }
    const batch = context.database.batch.bind(context.database)
    const interception = vi
      .spyOn(context.database, "batch")
      .mockImplementationOnce(async (statements) => {
        expect(
          await new RevisionFixture({ database: context.database }).write(competing),
        ).toMatchObject({ kind: "applied" })
        return batch(statements)
      })
    try {
      expect((await context.write({ phone: null, profile })).status).toBe(409)
      expect(await context.rows()).toEqual({
        official_name: "Example Person",
        email: "changed@example.com",
        phone: "010-1000-1000",
      })
      expect(await context.counts()).toEqual({
        revisions: 2,
        receipts: 2,
        organization_revision: 2,
      })
    } finally {
      interception.mockRestore()
    }
  })

  test("将来の人物変更があっても現在の値を編集し、予約された区間を保全する", async () => {
    const context = await fixture()
    const future = CompanyChangeValue.create({
      commandId: "future-person",
      expectedRevision: 1,
      actorAccountId: context.actor.accountId,
      reason: "Schedule confirmed name",
      recordedAt: context.clock.now.getTime(),
      resources: [
        {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "person",
          id: "person:profile",
          revision: 2,
          state: "active",
          effectiveFrom: CalendarDateValue.restore("2026-07-01"),
          effectiveTo: null,
          attributes: {
            officialName: "Future Person",
            email: "you@example.com",
            phone: "010-1000-1000",
          },
        },
      ],
    })
    if (future instanceof Error) {
      throw future
    }
    expect(await new RevisionFixture({ database: context.database }).write(future)).toMatchObject({
      kind: "applied",
    })
    expect(await (await context.read()).json()).toMatchObject({
      name: "Example Person",
      profile: { personRevision: 2 },
    })
    expect((await context.write({ phone: null, profile: await context.version() })).status).toBe(
      200,
    )
    expect(await context.rows()).toEqual({
      official_name: "Example Person",
      email: "you@example.com",
      phone: null,
    })
    const scheduled = await new RevisionFixture({
      database: context.database,
    }).findMany({
      organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
      types: ["person"],
      effectiveOn: CalendarDateValue.restore("2026-07-01"),
    })
    expect(scheduled.ok && scheduled.resources[0]?.readText("officialName")).toBe("Future Person")
    expect(scheduled.ok && scheduled.resources[0]?.readText("phone")).toBe("010-1000-1000")
  })

  test("公開正本に未接続の従業員は版を返さず、片方だけ更新しない", async () => {
    const context = await fixture()
    await execSql(
      context.database,
      "INSERT INTO company_employees (id, official_name, employee_code, email, phone, created_at, updated_at) VALUES ('f16bf60f-1a1b-4eaf-96be-b9006f755c00', 'Legacy Person', 'LEGACY-001', NULL, NULL, 0, 0);",
    )
    context.actors.current = CompanyActorValue.restore({
      accountId: "e419466c-18a7-4fec-a665-7bf591769bf4",
      employeeId: "f16bf60f-1a1b-4eaf-96be-b9006f755c00",
      organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
      capabilities: [],
    })
    expect(responseSchema.parse(await (await context.read()).json())).toEqual({
      name: "Legacy Person",
      phone: null,
      profile: null,
    })
    expect(
      (
        await context.write({
          phone: "020-2000-2000",
          profile: {
            employeeId: "f16bf60f-1a1b-4eaf-96be-b9006f755c00",
            personRevision: 1,
            organizationRevision: 1,
            effectiveOn: "2026-06-02",
          },
        })
      ).status,
    ).toBe(409)
    expect(await context.counts()).toEqual({ revisions: 1, receipts: 1, organization_revision: 1 })
    expect(
      await context.database
        .prepare(
          "SELECT phone FROM company_employees WHERE id = 'f16bf60f-1a1b-4eaf-96be-b9006f755c00'",
        )
        .first<{ phone: string | null }>(),
    ).toEqual({ phone: null })
  })
})

describe("人物の発効日を訂正した後の読み取りと保存", () => {
  const accountId = "e419466c-18a7-4fec-a665-7bf591769bf4"
  const detailSchema = z.object({ name: z.string(), email: z.string() })
  type Fixture = Awaited<ReturnType<typeof fixture>>

  /** 人物の版を一つ足す。訂正元を渡すと、原資料付きの訂正として保存する。 */
  async function writePerson(
    context: Fixture,
    props: Readonly<{
      revision: number
      effectiveFrom: string
      officialName: string
      email: string
      phone: string
      correctsRevision?: number
    }>,
  ) {
    const counts = await context.counts()
    if (counts === null) {
      throw new Error("missing company revision")
    }
    const change = CompanyChangeValue.create({
      commandId: `person:${props.revision}`,
      expectedRevision: counts.organization_revision,
      actorAccountId: context.actor.accountId,
      reason: "Record confirmed personal details",
      recordedAt: context.clock.now.getTime(),
      ...(props.correctsRevision === undefined
        ? {}
        : {
            evidenceReferences: [
              { context: "system", kind: "document", id: "person:original", version: "1" },
            ],
            corrections: [
              {
                type: "person",
                id: "person:profile",
                revision: props.revision,
                correctsRevision: props.correctsRevision,
              },
            ],
          }),
      resources: [
        {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "person",
          id: "person:profile",
          revision: props.revision,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(props.effectiveFrom),
          effectiveTo: null,
          attributes: {
            officialName: props.officialName,
            email: props.email,
            phone: props.phone,
          },
        },
      ],
    })
    if (change instanceof Error) {
      throw change
    }
    expect(await new RevisionFixture({ database: context.database }).write(change)).toMatchObject({
      kind: "applied",
    })
  }

  /** 会社営業日の人物を、正本と、氏名を表示する各読み取りから読む。 */
  async function readPerson(context: Fixture) {
    const now = context.clock.now.toISOString()
    const canonical = await new RevisionFixture({
      database: context.database,
    }).findMany({
      organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
      types: ["person"],
      effectiveOn: CalendarDateValue.restore((await context.version()).effectiveOn),
    })
    if (!canonical.ok) {
      throw new Error("failed to read canonical person")
    }
    const person = canonical.resources[0]
    const myProfile = responseSchema.parse(await (await context.read()).json())
    const detail = detailSchema.parse(
      await (await context.read("/company/employee-directory/PROFILE-001")).json(),
    )
    const profiles = await readCompanyEmployeeProfiles({
      database: context.database,
      employeeIds: [employeeId],
      now,
      timeZone: "Asia/Tokyo",
    })
    if (profiles instanceof Error) {
      throw profiles
    }
    const staffNames = await CompanyEmployeeDirectoryReadAdapter.findNames({
      database: drizzle(context.database),
      now,
      timeZone: "Asia/Tokyo",
      employeeIds: [restoreOpaqueWorkforceId("employee", employeeId)],
    })
    if (staffNames instanceof Error) {
      throw staffNames
    }
    const accountNames = await new ReadCompanyAccountDisplayNamesAdapter(
      createContext(context.database),
    ).readCompanyAccountDisplayNames({
      organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
      accountIds: [accountId],
      now,
      timeZone: "Asia/Tokyo",
    })
    return {
      canonical: {
        name: person?.readText("officialName"),
        email: person?.readNullableText("email"),
        phone: person?.readNullableText("phone"),
      },
      myProfile: { name: myProfile.name, phone: myProfile.phone },
      personRevision: myProfile.profile?.personRevision,
      detail,
      profileName: [...profiles.values()][0]?.officialName,
      staffName: [...staffNames.values()][0],
      accountName: accountNames.get(accountId),
    }
  }

  /** 5 月 1 日に発効した誤った版を、4 月 1 日に発効する版で訂正する。 */
  async function correctEffectiveDate(context: Fixture) {
    await writePerson(context, {
      revision: 2,
      effectiveFrom: "2026-05-01",
      officialName: "Mistaken Person",
      email: "mistaken@example.com",
      phone: "020-2000-2000",
    })
    await writePerson(context, {
      revision: 3,
      effectiveFrom: "2026-04-01",
      officialName: "Corrected Person",
      email: "corrected@example.com",
      phone: "030-3000-3000",
      correctsRevision: 2,
    })
  }

  test("プロフィール・職員名・Accountの表示名が訂正後の値を返し、訂正前の会社版は元の値を返す", async () => {
    const context = await fixture()
    await correctEffectiveDate(context)

    expect(await readPerson(context)).toEqual({
      canonical: {
        name: "Corrected Person",
        email: "corrected@example.com",
        phone: "030-3000-3000",
      },
      myProfile: { name: "Corrected Person", phone: "030-3000-3000" },
      personRevision: 3,
      detail: { name: "Corrected Person", email: "corrected@example.com" },
      profileName: "Corrected Person",
      staffName: "Corrected Person",
      accountName: "Corrected Person",
    })
    // 訂正を保存する前の会社版を指定した読み取りは、その時点の値を返す。
    const beforeCorrection = await new EmployeeProfileSnapshotAdapter(
      createContext(context.database),
    ).find({
      employeeId,
      effectiveOn: "2026-06-02",
      organizationRevision: 2,
    })
    if (beforeCorrection === null || beforeCorrection instanceof Error) {
      throw new Error("missing profile before the correction")
    }
    expect({
      name: beforeCorrection.person.readText("officialName"),
      personRevision: beforeCorrection.version.personRevision,
    }).toEqual({ name: "Mistaken Person", personRevision: 2 })
  })

  test("電話番号だけの保存で、訂正元の氏名とメールを新しい版へ戻さない", async () => {
    const context = await fixture()
    await correctEffectiveDate(context)

    expect(
      (await context.write({ phone: "040-4000-4000", profile: await context.version() })).status,
    ).toBe(200)
    expect(await readPerson(context)).toEqual({
      canonical: {
        name: "Corrected Person",
        email: "corrected@example.com",
        phone: "040-4000-4000",
      },
      myProfile: { name: "Corrected Person", phone: "040-4000-4000" },
      personRevision: 4,
      detail: { name: "Corrected Person", email: "corrected@example.com" },
      profileName: "Corrected Person",
      staffName: "Corrected Person",
      accountName: "Corrected Person",
    })
    expect(await context.rows()).toEqual({
      official_name: "Corrected Person",
      email: "corrected@example.com",
      phone: "040-4000-4000",
    })
  })

  test("同じ発効日の旧い版は、その日の最新の版が訂正されても戻らない", async () => {
    const context = await fixture()
    await writePerson(context, {
      revision: 2,
      effectiveFrom: "2026-05-01",
      officialName: "First Mistake",
      email: "first@example.com",
      phone: "020-2000-2000",
    })
    await writePerson(context, {
      revision: 3,
      effectiveFrom: "2026-05-01",
      officialName: "Second Mistake",
      email: "second@example.com",
      phone: "020-2000-2000",
    })
    await writePerson(context, {
      revision: 4,
      effectiveFrom: "2026-04-01",
      officialName: "Corrected Person",
      email: "corrected@example.com",
      phone: "030-3000-3000",
      correctsRevision: 3,
    })

    expect(await readPerson(context)).toEqual({
      canonical: {
        name: "Corrected Person",
        email: "corrected@example.com",
        phone: "030-3000-3000",
      },
      myProfile: { name: "Corrected Person", phone: "030-3000-3000" },
      personRevision: 4,
      detail: { name: "Corrected Person", email: "corrected@example.com" },
      profileName: "Corrected Person",
      staffName: "Corrected Person",
      accountName: "Corrected Person",
    })
    // 会社版を指定した読み取りは、その会社版より後に保存された同じ発効日の版と訂正を数えない。
    const names: Array<string | null> = []
    for (const organizationRevision of [2, 3]) {
      const snapshot = await new EmployeeProfileSnapshotAdapter(
        createContext(context.database),
      ).find({
        employeeId,
        effectiveOn: "2026-06-02",
        organizationRevision,
      })
      if (snapshot === null || snapshot instanceof Error) {
        throw new Error("missing profile at the company revision")
      }
      names.push(snapshot.person.readText("officialName"))
    }
    expect(names).toEqual(["First Mistake", "Second Mistake"])
  })

  test("訂正を伴わない版は、これまでどおり発効日で切り替わる", async () => {
    const context = await fixture()
    await writePerson(context, {
      revision: 2,
      effectiveFrom: "2026-05-01",
      officialName: "Renamed Person",
      email: "renamed@example.com",
      phone: "020-2000-2000",
    })

    expect(await readPerson(context)).toEqual({
      canonical: { name: "Renamed Person", email: "renamed@example.com", phone: "020-2000-2000" },
      myProfile: { name: "Renamed Person", phone: "020-2000-2000" },
      personRevision: 2,
      detail: { name: "Renamed Person", email: "renamed@example.com" },
      profileName: "Renamed Person",
      staffName: "Renamed Person",
      accountName: "Renamed Person",
    })
    context.clock.now = new Date("2026-04-14T15:00:00Z")
    expect(await readPerson(context)).toEqual({
      canonical: { name: "Example Person", email: "you@example.com", phone: "010-1000-1000" },
      myProfile: { name: "Example Person", phone: "010-1000-1000" },
      personRevision: 2,
      detail: { name: "Example Person", email: "you@example.com" },
      profileName: "Example Person",
      staffName: "Example Person",
      accountName: "Example Person",
    })
  })
})

for (const character of ["\n", "\t", "\u007f"]) {
  test(`一般職員の電話番号に制御文字を保存せず版と投影を保つ（${JSON.stringify(character)}）`, async () => {
    const context = await fixture()
    context.actors.current = CompanyActorValue.restore({
      accountId: context.actor.accountId,
      employeeId,
      organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
      capabilities: [],
      permissions: [],
    })
    const profile = await context.version()
    const counts = await context.counts()
    const employee = await context.rows()
    const response = await context.write({ phone: `010${character}12345678`, profile })
    expect(response.status).toBe(400)
    expect(await context.counts()).toEqual(counts)
    expect(await context.rows()).toEqual(employee)
    expect((await context.read()).status).toBe(200)
  })
}

async function readOrganization(context: Awaited<ReturnType<typeof fixture>>) {
  return new CurrentOrganizationReadModelAdapter({
    env: {
      DB: context.database,
      COMPANY_TIME_ZONE: "Asia/Tokyo",
      NOW: context.clock.now.toISOString(),
    },
    var: {
      ...createContext(context.database, () => context.clock.now).var,
      auditContext: {
        requestId: "profile-validation",
        clientName: "api",
        clientIp: null,
        externalRequestId: null,
      },
    },
  }).loadCurrentOrganization()
}

test("過去に保存された不正な電話番号は、有効な新しい人物の版で訂正して組織の参照を復旧できる", async () => {
  const context = await fixture()
  const rootSnapshot = await new OrganizationResourceAdoptionSnapshotAdapter(
    createContext(context.database),
  ).find(COMPANY_ROOT_ORGANIZATION_UNIT_ID)
  if (rootSnapshot === null || rootSnapshot instanceof Error) {
    throw new Error("missing root snapshot")
  }
  const adoption = OrganizationResourceAdoptionEntity.create({
    commandId: "profile:root",
    organizationUnitId: COMPANY_ROOT_ORGANIZATION_UNIT_ID,
    expectedRevision: 1,
    snapshotDigest: rootSnapshot.digest,
    observedOn: "2026-06-02",
    reason: "Confirmed organization history",
    actorAccountId: context.actor.accountId,
    recordedAt: context.clock.now.getTime(),
    initializationConfirmation: {
      startsOn: "2020-01-01",
      evidenceReferences: [
        { context: "company", kind: "confirmed-test-history", id: "root-start", version: "1" },
      ],
    },
  })
  if (adoption instanceof Error) {
    throw adoption
  }
  const adopted = await new OrganizationResourceAdoptionRepository({
    ...createContext(context.database),
    env: context.environment,
  }).adopt(adoption)
  if (adopted instanceof Error) {
    throw adopted
  }
  const otherEmployeeId = "a05c2a5c-f2b1-45e2-9f8e-1f567f660f24"
  const other = CompanyChangeValue.create({
    commandId: "profile:other",
    expectedRevision: adopted.organizationRevision,
    actorAccountId: context.actor.accountId,
    reason: "Confirmed other employee",
    recordedAt: context.clock.now.getTime(),
    resources: [
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "person",
        id: "person:other",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: { officialName: "Other Person", phone: "010-2000-2000" },
      },
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "employee",
        id: otherEmployeeId,
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: { personId: "person:other", employeeCode: "OTHER-002" },
      },
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "employment",
        id: "ca3c67d9-3a55-4e12-8d22-3cdce0bd86d2",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: { employeeId: otherEmployeeId, status: "ACTIVE", employmentType: "FULL_TIME" },
      },
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "organization-unit",
        id: "ef423e42-6eba-48db-8587-41b2505874cd",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: {
          organizationUnitId: "f37f8fe2-8cf4-488f-bb08-d8f8daa7b4ab",
          code: "OTHER",
          officialName: "Other Unit",
          kind: "DEPARTMENT",
          parentOrganizationUnitId: COMPANY_ROOT_ORGANIZATION_UNIT_ID,
        },
      },
      {
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "assignment",
        id: "6bca3222-3a4f-4c18-a680-788a9026cb47",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: {
          employeeId: otherEmployeeId,
          employmentId: "ca3c67d9-3a55-4e12-8d22-3cdce0bd86d2",
          organizationUnitId: "f37f8fe2-8cf4-488f-bb08-d8f8daa7b4ab",
          assignmentType: "PRIMARY",
          positionTitle: null,
        },
      },
    ],
  })
  if (other instanceof Error) {
    throw other
  }
  expect(await new RevisionFixture({ database: context.database }).write(other)).toMatchObject({
    kind: "applied",
  })
  const beforeOrganization = await readOrganization(context)
  if (beforeOrganization instanceof Error) {
    throw beforeOrganization
  }
  expect(beforeOrganization.employeesByCode.get("OTHER-002")?.name).toBe("Other Person")
  const beforeCounts = await context.counts()
  if (beforeCounts === null) {
    throw new Error("missing revision counts")
  }
  const profile = await context.version()
  // 過去の緩い入力検証で保存された状態を、実際の保存経路で準備する。
  const oldValidation = vi.spyOn(employeeText, "isCanonicalEmployeeText").mockReturnValue(true)
  try {
    expect((await context.write({ phone: "010\n12345678", profile })).status).toBe(200)
  } finally {
    oldValidation.mockRestore()
  }
  expect(await readOrganization(context)).toBeInstanceOf(Error)
  context.actors.current = CompanyActorValue.restore({
    accountId: context.actor.accountId,
    employeeId: null,
    organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
    capabilities: ["company:workforce:update"],
    permissions: [],
  })
  const corrected = await context.app.request(
    "/company/people",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-company-organization-id": COMPANY_DEFAULT_ORGANIZATION_ID,
        "if-match": JSON.stringify(profile.organizationRevision + 1),
        "idempotency-key": "repair-profile",
      },
      body: JSON.stringify({
        reason: "Confirmed corrected phone",
        resources: [
          {
            organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
            type: "person",
            id: "person:profile",
            revision: 3,
            state: "active",
            effectiveFrom: profile.effectiveOn,
            effectiveTo: null,
            attributes: {
              officialName: "例示 太郎",
              email: "you@example.com",
              phone: "010-1234-5678",
            },
          },
        ],
      }),
    },
    context.environment,
  )
  expect(corrected.status).toBe(201)
  expect(await context.rows()).toMatchObject({ official_name: "例示 太郎", phone: "010-1234-5678" })
  const repairedOrganization = await readOrganization(context)
  if (repairedOrganization instanceof Error) {
    throw repairedOrganization
  }
  expect(repairedOrganization.employeesByCode.get("OTHER-002")?.name).toBe("Other Person")
  expect(await context.counts()).toEqual({
    revisions: beforeCounts.revisions + 2,
    receipts: beforeCounts.receipts + 2,
    organization_revision: beforeCounts.organization_revision + 2,
  })
})
