import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import {
  organizationChangeOperations,
  organizationLifecycleStates,
  organizationUnitPeriodVersions,
  organizationUnits,
} from "@open-base/core/database/schema/company/organization/organization"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { describe, expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { testLiteralId } from "@tests/system/system-test-id.test-support"

const companyPeriodId = testLiteralId("period:company")
const companyUnitId = testLiteralId("company")
const firstActionId = testLiteralId("action:1")
const secondActionId = testLiteralId("action:2")

async function createDatabase() {
  const binding = await createLocalD1Database({
    schema: `
    CREATE TABLE company_organization_units (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
    CREATE TABLE company_organization_change_operations (
      id TEXT PRIMARY KEY,
      expected_revision INTEGER NOT NULL,
      change_count INTEGER NOT NULL,
      applied_count INTEGER NOT NULL,
      resulting_revision INTEGER NOT NULL,
      status TEXT NOT NULL,
      recorded_at INTEGER NOT NULL
    );
    CREATE TABLE company_organization_unit_period_versions (
      id TEXT PRIMARY KEY,
      period_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      organization_unit_id TEXT NOT NULL,
      code TEXT NOT NULL,
      official_name TEXT NOT NULL,
      kind TEXT NOT NULL,
      parent_organization_unit_id TEXT,
      starts_on TEXT NOT NULL,
      ends_on TEXT,
      is_void INTEGER NOT NULL,
      recorded_by_action_id TEXT NOT NULL,
      recorded_at INTEGER NOT NULL,
      UNIQUE (period_id, revision)
    );
    CREATE TABLE company_organization_lifecycle_states (
      id INTEGER PRIMARY KEY,
      revision INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    INSERT INTO company_organization_lifecycle_states VALUES (1, 2, 2);
    INSERT INTO company_organization_units VALUES ('${companyUnitId}', 1);
    INSERT INTO company_organization_unit_period_versions VALUES
      ('${testLiteralId("version:1")}', '${companyPeriodId}', 1, '${companyUnitId}', 'OLD', 'Old', 'COMPANY', NULL,
       '2026-01-01', NULL, 0, '${firstActionId}', 1),
      ('${testLiteralId("version:2")}', '${companyPeriodId}', 2, '${companyUnitId}', 'ROOT', 'Company', 'COMPANY', NULL,
       '2026-01-01', NULL, 0, '${secondActionId}', 2);
  `,
  })
  const database = drizzle(binding, {
    schema: {
      organizationLifecycleStates,
      organizationChangeOperations,
      organizationUnitPeriodVersions,
      organizationUnits,
    },
  })
  return { database, binding }
}

describe("ReadOrganizationUnits", () => {
  test("最新revisionだけをopaque OrgUnit snapshotへ復元する", async () => {
    const { binding } = await createDatabase()
    const repository = new ReadOrganizationUnits(createContext(binding))

    expect(await repository.readSnapshot(CalendarDateValue.restore("2026-06-01"))).toEqual({
      ok: true,
      snapshot: {
        revision: 2,
        asOf: CalendarDateValue.restore("2026-06-01"),
        units: [
          {
            periodId: WorkforceIdValue.restore("period", companyPeriodId),
            revision: 2,
            organizationUnitId: WorkforceIdValue.restore("organization_unit", companyUnitId),
            code: "ROOT",
            officialName: "Company",
            kind: "COMPANY",
            parentOrganizationUnitId: null,
            startsOn: CalendarDateValue.restore("2026-01-01"),
            endsOn: null,
            isVoid: false,
            recordedByActionId: WorkforceIdValue.restore("personnel_action", secondActionId),
            recordedAt: 2,
          },
        ],
      },
    })
    expect(await repository.readRevision()).toEqual({ ok: true, revision: 2 })
  })

  test("singleton state欠損をfail closedにする", async () => {
    const binding = (await createDatabase()).binding
    await binding.prepare("DELETE FROM company_organization_lifecycle_states").run()

    const result = await new ReadOrganizationUnits(createContext(binding)).readRevision()
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.cause).toEqual(
        expect.objectContaining({ code: "invalid_organization_lifecycle_state" }),
      )
    }
  })

  test("未完了の原子変更があればsnapshotを返さない", async () => {
    const binding = (await createDatabase()).binding
    await binding
      .prepare(`INSERT INTO company_organization_change_operations
       VALUES ('action:pending', 2, 1, 0, 3, 'PENDING', 3)`)
      .run()

    const result = await new ReadOrganizationUnits(createContext(binding)).readSnapshot(
      CalendarDateValue.restore("2026-06-01"),
    )
    expect(result.ok).toBe(false)
  })
})
