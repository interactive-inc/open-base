import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { testDerivedId } from "@tests/system/system-test-id.test-support"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { describe, expect, vi, test } from "vitest"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { createEmployeeEmploymentTestDatabase } from "@open-base/core/company/employment/test/create-employee-employment-test-database.test-support"
import { testAccountId } from "@tests/system/system-test-id.test-support"

const legacyAccount = testAccountId("account:legacy")

function directory(database: D1Database, now: string) {
  return new CompanyEmployeeDirectory({
    ...createContext(database, () => new Date(now)),
    env: { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo" },
  })
}

const publicAccountLinkSchema = `
  CREATE TABLE company_account_employee_resource_bindings (
    resource_id TEXT, organization_id TEXT, account_id TEXT, employee_id TEXT
  );
`

function publicAccountLink(accountId: string, employeeId: string, resourceId = accountId) {
  return `
    INSERT INTO company_account_employee_resource_bindings VALUES
      ('${resourceId}', '${CompanyOrganizationIdValue.DEFAULT}', '${accountId}', '${employeeId}');
    INSERT INTO company_resource_revisions VALUES
      ('${CompanyOrganizationIdValue.DEFAULT}', 'account-employee-link', '${resourceId}', 1, 'active',
       '2026-01-01', NULL, '{"accountId":"${accountId}","employeeId":"${employeeId}"}');
  `
}

const page = {
  query: null,
  organizationUnit: null,
  status: null,
  limit: 10,
  offset: 0,
}

describe("Company directoryの在籍時点", () => {
  test("公開履歴に未接続の従業員が残る場合は一覧・単体・一括・Account参照を同じ読取の中で拒否する", async () => {
    const database = await createEmployeeEmploymentTestDatabase(publicAccountLinkSchema, false)
    const reader = directory(database, "2026-09-01T00:00:00Z")
    const employeeId = WorkforceIdValue.restoreOpaque("employee", "employee:1")
    const batch = vi.spyOn(database, "batch")
    const prepare = vi.spyOn(database, "prepare")
    for (const read of [
      reader.findById(employeeId),
      reader.list(page),
      reader.findForEmployeeIds([employeeId]),
      reader.findForAccountIds([new AccountIdValue({ value: legacyAccount }).value]),
    ]) {
      const result = await read
      expect(result).toBeInstanceOf(Error)
      expect((result as Error).message).toBe("Company employee public binding is incomplete")
    }
    // 束縛の確認は読取と同じbatchに入り、別の往復を増やさない。
    expect(batch).toHaveBeenCalledTimes(4)
    expect(prepare.mock.calls.some(([query]) => /LIMIT 1\s*$/u.test(String(query)))).toBe(true)
    batch.mockRestore()
    prepare.mockRestore()
  })

  test("Employee IDの一括参照は重複を除き、100件を超えても指定した基準日を使う", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_employees VALUES ('employee:200', 'Another Person', NULL, NULL, NULL);
      INSERT INTO company_workforce_resource_bindings VALUES
        ('employee', 'employee:200', '${CompanyOrganizationIdValue.DEFAULT}', 'employee:200');
      INSERT INTO company_resource_revisions VALUES
        ('${CompanyOrganizationIdValue.DEFAULT}', 'person', 'person:200', 1, 'active', '2026-01-01', NULL, '{"officialName":"Another Person"}'),
        ('${CompanyOrganizationIdValue.DEFAULT}', 'employee', 'employee:200', 1, 'active', '2026-01-01', NULL, '{"personId":"person:200","employeeCode":null}');
    `)
    const employeeId = WorkforceIdValue.restoreOpaque("employee", "employee:1")
    const ids = Array.from({ length: 201 }, (_, index) =>
      WorkforceIdValue.restoreOpaque("employee", `employee:${index}`),
    )
    const result = await new CompanyEmployeeDirectory(createContext(database)).findForEmployeeIds(
      [...ids, employeeId],
      CalendarDateValue.restore("2026-09-01"),
    )
    expect(result).toMatchObject([
      { id: employeeId, employment: { status: "ACTIVE" } },
      { id: "employee:200", employment: null },
    ])
    expect(result).toHaveLength(2)
    expect(await directory(database, "2026-12-01T00:00:00Z").findForEmployeeIds([])).toEqual([])
  })

  test("検索語があるときは、照合に当たらない職員の不整合や氏名の欠けで検索全体を止めない", async () => {
    const database = await createEmployeeEmploymentTestDatabase()
    const reader = directory(database, "2026-09-01T00:00:00Z")
    const listed = await reader.list(page)
    if (listed instanceof Error) {
      throw listed
    }
    const name = listed.employees[0]!.officialName
    const batch = database.batch.bind(database)
    const withBroken = vi
      .spyOn(database, "batch")
      .mockImplementation(async <T>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> => {
        const results = await batch<T>(statements)
        const rows = results[1]
        const first = rows?.results[0]
        if (rows === undefined || first === undefined) {
          return results
        }
        const broken = {
          ...(first as Record<string, unknown>),
          id: "employee:broken",
          official_name: "不整合 職員",
          employment_valid: 0,
        }
        const unnamed = {
          ...(first as Record<string, unknown>),
          id: "employee:unnamed",
          official_name: null,
          employee_code: "UNNAMED-1",
        }
        return results.map((result, index) =>
          index === 1
            ? { ...result, results: [...result.results, broken as T, unnamed as T] }
            : result,
        )
      })
    try {
      const found = await reader.list({ ...page, query: name.replace(/\s/g, "") })
      expect(found).toMatchObject({ employees: [{ officialName: name }], total: 1 })
      expect(await reader.list({ ...page, query: "該当なし" })).toEqual({ employees: [], total: 0 })
      expect(await reader.list({ ...page, query: "不整合" })).toBeInstanceOf(Error)
      // 氏名の欠けた行は、番号で当たったときだけ検査して拒否する。
      expect(await reader.list({ ...page, query: "UNNAMED" })).toBeInstanceOf(Error)
    } finally {
      withBroken.mockRestore()
    }
  })

  test("Employee ID一括参照の一部が欠けた場合は成功分だけを返さない", async () => {
    const database = await createEmployeeEmploymentTestDatabase()
    const batch = database.batch.bind(database)
    const incomplete = vi
      .spyOn(database, "batch")
      .mockImplementation(
        async <T>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> =>
          (await batch<T>(statements)).slice(0, -1),
      )
    try {
      const ids = Array.from({ length: 100 }, (_, index) =>
        WorkforceIdValue.restoreOpaque("employee", testDerivedId("employee", index)),
      )
      expect(
        await directory(database, "2026-09-01T00:00:00Z").findForEmployeeIds(ids),
      ).toBeInstanceOf(Error)
    } finally {
      incomplete.mockRestore()
    }
  })

  test("Accountの解決も同じ在籍と所属の終了境界を使う", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      ${publicAccountLinkSchema}
      ${publicAccountLink("c0975461-26d2-43a1-86d2-124bd000d9c9", "employee:1")}
      INSERT INTO company_organization_unit_period_versions VALUES
        ('unit-period:1', 1, '0190005f-0000-7000-8000-2fcb85764fe2', 'UNIT', 'Example Unit', '2026-01-01', '2026-10-01', 0);
      INSERT INTO company_organization_assignment_period_versions VALUES
        ('assignment:1', 1, 'employee:1', '0190005f-0000-7000-8000-2fcb85764fe2', 'PRIMARY', NULL, 'employment:1', '2026-01-01', '2026-10-01', 0);
    `)
    const accountId = new AccountIdValue({ value: "c0975461-26d2-43a1-86d2-124bd000d9c9" }).value
    const before = await directory(database, "2026-09-30T14:59:59Z").findForAccountIds([
      accountId,
      accountId,
    ])
    expect(before).toMatchObject([
      {
        accountId,
        employee: {
          employment: { status: "ACTIVE" },
          primaryAssignment: { organizationUnitName: "Example Unit" },
        },
      },
    ])
    const after = await directory(database, "2026-09-30T15:00:00Z").findForAccountIds([accountId])
    expect(after).toMatchObject([
      {
        accountId,
        employee: {
          employment: { status: "TERMINATED" },
          primaryAssignment: null,
        },
      },
    ])
  })

  test("一つのAccountに複数の従業員がある場合は選ばずに拒否する", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      ${publicAccountLinkSchema}
      INSERT INTO company_employees VALUES ('employee:2', 'Another Person', 'E002', NULL, NULL);
      INSERT INTO company_workforce_resource_bindings VALUES
        ('employee', 'employee:2', '${CompanyOrganizationIdValue.DEFAULT}', 'employee:2');
      INSERT INTO company_resource_revisions VALUES
        ('${CompanyOrganizationIdValue.DEFAULT}', 'person', 'person:2', 1, 'active', '2026-01-01', NULL, '{"officialName":"Another Person"}'),
        ('${CompanyOrganizationIdValue.DEFAULT}', 'employee', 'employee:2', 1, 'active', '2026-01-01', NULL, '{"personId":"person:2","employeeCode":"E002"}');
      ${publicAccountLink("c0975461-26d2-43a1-86d2-124bd000d9c9", "employee:1", "link:1")}
      ${publicAccountLink("c0975461-26d2-43a1-86d2-124bd000d9c9", "employee:2", "link:2")}
    `)
    expect(
      await directory(database, "2026-09-01T00:00:00Z").findForAccountIds([
        new AccountIdValue({ value: "c0975461-26d2-43a1-86d2-124bd000d9c9" }).value,
      ]),
    ).toBeInstanceOf(Error)
  })

  test("100件を超えるAccountも分割し、未紐付けは候補に含めない", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      ${publicAccountLinkSchema}
      ${publicAccountLink("6d819592-afad-4669-a64e-5ce92ac9809b", "employee:1")}
    `)
    const accountIds = Array.from(
      { length: 201 },
      (_, index) => new AccountIdValue({ value: testDerivedId("account", index) }).value,
    )
    expect(
      await directory(database, "2026-09-01T00:00:00Z").findForAccountIds(accountIds),
    ).toMatchObject([
      {
        accountId: "6d819592-afad-4669-a64e-5ce92ac9809b",
        employee: { employment: { status: "ACTIVE" } },
      },
    ])
  })

  test("旧対応表だけのAccountは従業員として解決しない", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      ${publicAccountLinkSchema}
      CREATE TABLE company_account_employee_links (account_id TEXT, employee_id TEXT);
      INSERT INTO company_account_employee_links VALUES ('${legacyAccount}', 'employee:1');
    `)
    expect(
      await directory(database, "2026-09-01T00:00:00Z").findForAccountIds([
        new AccountIdValue({ value: legacyAccount }).value,
      ]),
    ).toEqual([])
  })

  test("退職予約済みでも発効前は在籍し、発効後は退職と表示する", async () => {
    const database = await createEmployeeEmploymentTestDatabase()
    expect(await directory(database, "2026-09-30T14:59:59Z").findByCode("E001")).toMatchObject({
      employment: { id: "employment:1", status: "ACTIVE" },
    })
    expect(await directory(database, "2026-09-30T15:00:00Z").findByCode("E001")).toMatchObject({
      employment: { id: "employment:1", status: "TERMINATED" },
    })
  })

  test("一覧の状態フィルタと件数も期間履歴に一致する", async () => {
    const database = await createEmployeeEmploymentTestDatabase()
    const reader = directory(database, "2026-09-01T00:00:00Z")
    expect(await reader.list({ ...page, status: "active" })).toMatchObject({
      total: 1,
      employees: [{ id: "employee:1", employment: { status: "ACTIVE" } }],
    })
    expect(await reader.list({ ...page, status: "retired" })).toEqual({ total: 0, employees: [] })
  })

  test("将来の再雇用予約を現在の雇用として表示しない", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_employments VALUES
        ('employment:rehire', 'employee:1', 'ACTIVE', '2026-12-01', NULL);
      INSERT INTO company_employment_period_versions VALUES
        ('employment:rehire', 1, 'employee:1', '2026-12-01', NULL, 0);
      INSERT INTO company_employee_status_period_versions VALUES
        ('status:rehire', 1, 'employment:rehire', 'employee:1', 'active', '2026-12-01', NULL, 0);
    `)
    expect(await directory(database, "2026-10-01T00:00:00Z").findByCode("E001")).toMatchObject({
      employment: { id: "employment:1", status: "TERMINATED" },
    })
    expect(await directory(database, "2026-12-01T00:00:00Z").findByCode("E001")).toMatchObject({
      employment: { id: "employment:rehire", status: "ACTIVE" },
    })
  })

  test("初回入社前の人を在籍中として表示しない", async () => {
    const database = await createEmployeeEmploymentTestDatabase()
    expect(await directory(database, "2025-12-31T00:00:00Z").findByCode("E001")).toBeNull()
  })

  test("最新訂正で取り消した雇用を表示用tableから復活させない", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_employment_period_versions VALUES
        ('employment:1', 2, 'employee:1', '2026-01-01', '2026-10-01', 1);
    `)
    expect(await directory(database, "2026-09-01T00:00:00Z").findByCode("E001")).toMatchObject({
      employment: null,
    })
  })

  test("雇用中の状態が欠落した場合は一覧と単体の両方をエラーにする", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_employee_status_period_versions VALUES
        ('status:1', 2, 'employment:1', 'employee:1', 'active', '2026-01-01', '2026-10-01', 1);
    `)
    const reader = directory(database, "2026-09-01T00:00:00Z")
    expect(await reader.findByCode("E001")).toBeInstanceOf(Error)
    expect(await reader.list({ ...page, status: "active" })).toBeInstanceOf(Error)
  })

  test("重複する雇用状態を一件に丸めずエラーにする", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_employee_status_period_versions VALUES
        ('status:duplicate', 1, 'employment:1', 'employee:1', 'leave', '2026-07-01', '2026-10-01', 0);
    `)
    const reader = directory(database, "2026-09-01T00:00:00Z")
    expect(await reader.findByCode("E001")).toBeInstanceOf(Error)
    expect(await reader.list(page)).toBeInstanceOf(Error)
  })

  test("主務が重複する場合は先頭の所属だけを返さない", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_organization_unit_period_versions VALUES
        ('unit-period:1', 1, '0190005f-0000-7000-8000-2fcb85764fe2', 'UNIT', 'Example Unit', '2026-01-01', NULL, 0);
      INSERT INTO company_organization_assignment_period_versions VALUES
        ('assignment:1', 1, 'employee:1', '0190005f-0000-7000-8000-2fcb85764fe2', 'PRIMARY', NULL, 'employment:1', '2026-01-01', NULL, 0),
        ('assignment:2', 1, 'employee:1', '0190005f-0000-7000-8000-2fcb85764fe2', 'PRIMARY', NULL, 'employment:1', '2026-01-01', NULL, 0);
    `)
    const reader = directory(database, "2026-09-01T00:00:00Z")
    expect(await reader.findByCode("E001")).toBeInstanceOf(Error)
    expect(await reader.list(page)).toBeInstanceOf(Error)
  })
})

/** 氏名の変更が予約された人物の履歴。表の氏名は、先の氏名へ書き換えておく。 */
const nameHistory = `
  UPDATE company_employees SET official_name = 'Stale Person';
  INSERT INTO company_resource_revisions VALUES
    ('${CompanyOrganizationIdValue.DEFAULT}', 'person', 'person:1', 2, 'active', '2026-07-01', NULL, '{"officialName":"Future Person"}');
`

describe("Company directoryの氏名と状態の期間参照", () => {
  test("会社営業日に氏名を切り替え、同日の訂正を優先する", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      ${nameHistory}
      INSERT INTO company_resource_revisions VALUES
        ('${CompanyOrganizationIdValue.DEFAULT}', 'person', 'person:1', 3, 'active', '2026-07-01', NULL, '{"officialName":"Corrected Person"}');
    `)
    const employeeId = WorkforceIdValue.restoreOpaque("employee", "employee:1")
    expect(await directory(database, "2026-06-30T14:59:59Z").findById(employeeId)).toMatchObject({
      officialName: "Example Person",
    })
    expect(await directory(database, "2026-06-30T15:00:00Z").findById(employeeId)).toMatchObject({
      officialName: "Corrected Person",
    })
  })

  test("人物や従業員の終了・取消・欠落では旧氏名へ戻さない", async () => {
    const employeeId = WorkforceIdValue.restoreOpaque("employee", "employee:1")
    for (const mutation of [
      "UPDATE company_resource_revisions SET effective_to = '2026-07-01' WHERE resource_type = 'employee';",
      "UPDATE company_resource_revisions SET effective_to = '2026-07-01' WHERE resource_type = 'person';",
      "UPDATE company_resource_revisions SET state = 'void' WHERE resource_type = 'person' AND revision = 2;",
      "DELETE FROM company_resource_revisions WHERE resource_type = 'person';",
    ]) {
      const database = await createEmployeeEmploymentTestDatabase(nameHistory + mutation)
      expect(
        await directory(database, "2026-07-01T00:00:00Z").findForEmployeeIds([employeeId]),
      ).toEqual([])
    }
  })

  test("会社timezoneが不明なら、DBを読まずに拒否する", async () => {
    const database = await createEmployeeEmploymentTestDatabase()
    const batch = vi.spyOn(database, "batch")
    const prepare = vi.spyOn(database, "prepare")
    try {
      for (const timeZone of [undefined, "Invalid/Zone"]) {
        const reader = new CompanyEmployeeDirectory({
          ...createContext(database, () => new Date("2026-07-01T00:00:00Z")),
          env: { DB: database, COMPANY_TIME_ZONE: timeZone },
        })
        expect(await reader.findByCode("E001")).toBeInstanceOf(Error)
      }
      expect(batch).not.toHaveBeenCalled()
      expect(prepare).not.toHaveBeenCalled()
    } finally {
      batch.mockRestore()
      prepare.mockRestore()
    }
  })

  test("同じ従業員への重複した公開対応は一つを選ばず拒否する", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_workforce_resource_bindings VALUES
        ('employee', 'employee:1', '${CompanyOrganizationIdValue.DEFAULT}', 'employee:1');
    `)
    expect(await directory(database, "2026-07-01T00:00:00Z").findByCode("E001")).toBeInstanceOf(
      Error,
    )
  })

  test("将来の休職も開始日に切り替え、訂正された状態期間を優先する", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      UPDATE company_employments SET status = 'ON_LEAVE';
      INSERT INTO company_employee_status_period_versions VALUES
        ('status:1', 2, 'employment:1', 'employee:1', 'active', '2026-01-01', '2026-09-01', 0),
        ('status:leave', 1, 'employment:1', 'employee:1', 'leave', '2026-09-01', '2026-10-01', 0);
    `)
    expect(await directory(database, "2026-08-31T14:59:59Z").findByCode("E001")).toMatchObject({
      employment: { id: "employment:1", status: "ACTIVE" },
    })
    expect(await directory(database, "2026-08-31T15:00:00Z").findByCode("E001")).toMatchObject({
      employment: { id: "employment:1", status: "ON_LEAVE" },
    })
  })

  test("雇用期間が重複する場合は対象の契約を任意に選ばず拒否する", async () => {
    const database = await createEmployeeEmploymentTestDatabase(`
      INSERT INTO company_employments VALUES ('employment:other', 'employee:1', 'ACTIVE', '2026-01-01', NULL);
      INSERT INTO company_employment_period_versions VALUES ('employment:other', 1, 'employee:1', '2026-01-01', NULL, 0);
      INSERT INTO company_employee_status_period_versions VALUES ('status:other', 1, 'employment:other', 'employee:1', 'active', '2026-01-01', NULL, 0);
    `)
    expect(await directory(database, "2026-08-01T00:00:00Z").findByCode("E001")).toBeInstanceOf(
      Error,
    )
  })
})
