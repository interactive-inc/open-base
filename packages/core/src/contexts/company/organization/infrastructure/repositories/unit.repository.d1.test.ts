import { CompanyConflictError } from "@open-base/core/company/kernel/domain/errors"
import { UnitEntity } from "@open-base/core/company/organization/domain/entities/unit.entity"
import { UnitRepository } from "@open-base/core/company/organization/infrastructure/repositories/unit.repository"
import { ReadUnitAccess } from "@open-base/core/company/organization/interface/queries/read-unit-access"
import { CompanyLedgerFixture } from "@open-base/core/company/revision/test/company-ledger-fixture.test-support"
import { openCompanyAccess } from "@open-base/core/company/revision/test/open-company-access.test-support"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

const now = "2026-04-01T00:00:00Z"
const rootId = testLiteralId("unit:root")
const salesId = testLiteralId("unit:sales")
const employeeId = testLiteralId("employee:member")
const memberId = testLiteralId("account:member")
const ownerId = testLiteralId("account:owner")
const outsiderId = testLiteralId("account:outsider")

/** 会社の全体の下に営業の部署があり、一人が主務で所属する会社。 */
async function company() {
  const fixture = await CompanyLedgerFixture.create()
  const unit = (id: string, code: string, to?: string) =>
    fixture.record(
      "organization-unit",
      id,
      {
        organizationUnitId: id,
        code,
        officialName: code,
        kind: id === rootId ? "COMPANY" : "DEPARTMENT",
        parentOrganizationUnitId: id === rootId ? null : rootId,
      },
      { to },
    )

  const refused = await fixture.write(now, [
    unit(rootId, "COMPANY"),
    unit(salesId, "SALES", "2026-05-01"),
    fixture.record("person", "person:1", { officialName: "Member", email: null, phone: null }),
    fixture.record("employee", employeeId, { personId: "person:1", employeeCode: "E001" }),
    fixture.record("employment", testLiteralId("employment:member"), {
      employeeId,
      status: "ACTIVE",
      employmentType: "FULL_TIME",
    }),
    fixture.record(
      "assignment",
      testLiteralId("assignment:member"),
      {
        employeeId,
        employmentId: testLiteralId("employment:member"),
        organizationUnitId: salesId,
        assignmentType: "PRIMARY",
        positionTitle: null,
      },
      { to: "2026-05-01" },
    ),
    fixture.record("account-employee-link", testLiteralId("link:member"), {
      accountId: memberId,
      employeeId,
    }),
  ])
  expect(refused).toBeNull()

  const units = new UnitRepository(openCompanyAccess(fixture.context(now)))

  const find = async (id: string) => {
    const found = await units.find(id)

    if (!(found instanceof UnitEntity)) {
      throw new Error("unit missing", { cause: found })
    }

    return found
  }

  const createTeam = async (
    name: string,
    parentId: string | null,
    changes: Partial<Parameters<typeof UnitEntity.createTeam>[0]> = {},
  ) => {
    const unit = await units.save({
      unit: UnitEntity.createTeam({
        id: testLiteralId(`team:${name}`),
        name,
        purpose: "",
        parentId,
        isPrivate: false,
        isUndisclosed: false,
        isCharted: true,
        ownerAccountId: ownerId,
        ...changes,
      }),
      before: null,
    })

    if (!(unit instanceof UnitEntity)) {
      throw unit
    }

    return unit
  }

  const access = async (accountId: string, at = now) => {
    const read = await new ReadUnitAccess(fixture.context(at)).execute({ accountId })

    if (read instanceof Error) {
      throw read
    }

    return read
  }

  return { fixture, units, find, createTeam, access }
}

test("読めるのは、置いた集まりから最初の非公開の集まりまでの一員だけになる", async () => {
  const { units, find, createTeam, access } = await company()
  const open = await createTeam("open", salesId)
  const closed = await createTeam("closed", open.id, { isPrivate: true })
  expect(await access(outsiderId)).toEqual({
    hiddenUnitIds: [closed.id],
    writableUnitIds: [rootId],
    defaultUnitId: rootId,
  })

  const sales = await find(salesId)
  const marked = sales.withPrivacy(true)
  expect(marked).toBeInstanceOf(UnitEntity)
  expect(await units.save({ unit: marked as UnitEntity, before: sales })).toMatchObject({
    version: 2,
  })

  expect(new Set((await access(outsiderId)).hiddenUnitIds)).toEqual(
    new Set([salesId, open.id, closed.id]),
  )
  // 部署の一員は、下の公開のチームは読めるが、下の非公開のチームは読めない。
  expect(await access(memberId)).toEqual({
    hiddenUnitIds: [closed.id],
    writableUnitIds: [salesId, rootId],
    defaultUnitId: salesId,
  })
  expect((await access(ownerId)).hiddenUnitIds).toEqual([salesId])
})

test("日付が変わって写しが古い間も、部署を閉じた後も、非公開の範囲は変わらない", async () => {
  const { units, find, createTeam, access } = await company()
  const open = await createTeam("open", salesId)
  const sales = await find(salesId)
  await units.save({ unit: sales.withPrivacy(true) as UnitEntity, before: sales })

  for (const at of ["2026-04-02T00:00:00Z", "2026-05-01T00:00:00Z"]) {
    expect(new Set((await access(outsiderId, at)).hiddenUnitIds)).toEqual(
      new Set([salesId, open.id]),
    )
  }
  expect((await access(memberId, "2026-05-01T00:00:00Z")).writableUnitIds).toEqual([rootId])
})

test("読んだ後に変わった集まりと、同時に輪を作る変更は保存しない", async () => {
  const { units, find, createTeam } = await company()
  const first = await createTeam("first", null)
  const second = await createTeam("second", null)
  const under = (unit: UnitEntity, parentId: string) =>
    unit.withSettings({ ...unit, parentId }) as UnitEntity

  expect(await units.save({ unit: under(first, second.id), before: first })).toMatchObject({
    version: 2,
    parentId: second.id,
  })

  for (const refused of [
    await units.save({ unit: first.withPrivacy(true) as UnitEntity, before: first }),
    await units.save({ unit: under(second, first.id), before: second }),
  ]) {
    expect(refused).toBeInstanceOf(CompanyConflictError)
    expect(refused).toMatchObject({ code: "unit_changed" })
  }
  expect(await find(second.id)).toEqual(second)
})
