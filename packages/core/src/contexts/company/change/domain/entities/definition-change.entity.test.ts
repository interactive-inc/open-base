import { describe, expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { DefinitionChangeEntity } from "@open-base/core/company/change/domain/entities/definition-change.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

function actor(
  capabilities: CompanyActorValue["capabilities"],
  permissions: CompanyActorValue["permissions"],
): CompanyActorValue {
  return CompanyActorValue.restore({
    accountId: "4a6f1c2e-8b3d-4e5f-9a0b-1c2d3e4f5a6b",
    employeeId: null,
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities,
    permissions,
  })
}

/** 権限の検査を通るか。属性は空なので、通った変更はこの後の検証で断られる。 */
function canWrite(
  editor: CompanyActorValue,
  types: ReadonlyArray<ResourceRevisionValue["type"]>,
): boolean {
  const result = DefinitionChangeEntity.plan("create", editor, {
    commandId: "command",
    expectedRevision: 1,
    reason: "Update definitions",
    recordedAt: 1,
    resources: types.map((type) => ({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type,
      id: `${type}-1`,
      revision: 1,
      state: "active",
      effectiveFrom: CalendarDateValue.restore("2030-01-01"),
      effectiveTo: null,
      attributes: {},
    })),
  })

  return !(result instanceof CompanyForbiddenError)
}

const organizationDefinitionTypes: ReadonlyArray<ResourceRevisionValue["type"]> = [
  "site",
  "workplace",
  "job",
  "organizational-office",
  "responsibility",
  "authority-scope",
  "collective-body",
]

describe("定義を書き込む権限", () => {
  test("会社全体の変更資格と従業員の編集だけでは、どの定義も書き込めない", () => {
    const employeeEditor = actor(["company:read", "company:write"], ["employee:write"])

    for (const type of [...organizationDefinitionTypes, "grade", "position"] as const) {
      expect(canWrite(employeeEditor, [type])).toBe(false)
    }
  })

  test("組織の定義は組織かマスタの編集で書き込める", () => {
    for (const permission of ["org:write", "master:org:write"] as const) {
      const editor = actor(["company:write"], [permission])

      for (const type of organizationDefinitionTypes) {
        expect(canWrite(editor, [type])).toBe(true)
      }
      expect(canWrite(editor, ["grade"])).toBe(false)
      expect(canWrite(editor, ["position"])).toBe(false)
    }
  })

  test("等級と役職はそれぞれのマスタの編集だけで書き込める", () => {
    expect(canWrite(actor([], ["master:grade:write"]), ["grade"])).toBe(true)
    expect(canWrite(actor([], ["master:position:write"]), ["position"])).toBe(true)
    expect(canWrite(actor([], ["master:grade:write"]), ["position"])).toBe(false)
  })

  test("書き込むすべての種別の権限を要求する", () => {
    const gradeEditor = actor(["company:write"], ["master:grade:write"])

    expect(canWrite(gradeEditor, ["grade", "site"])).toBe(false)
    expect(
      canWrite(actor(["company:write"], ["org:write", "master:grade:write"]), ["grade", "site"]),
    ).toBe(true)
  })

  test("会社を初期化する資格だけでは、どの定義も書き込めない", () => {
    const admin = actor(["company:admin"], [])

    for (const type of [...organizationDefinitionTypes, "grade", "position"] as const) {
      expect(canWrite(admin, [type])).toBe(false)
    }
  })

  test("種別が空、または定義でない種別は拒否する", () => {
    const editor = actor(["company:write"], ["org:write", "employee:write"])

    expect(canWrite(editor, [])).toBe(false)
    expect(canWrite(editor, ["employee"])).toBe(false)
  })
})
