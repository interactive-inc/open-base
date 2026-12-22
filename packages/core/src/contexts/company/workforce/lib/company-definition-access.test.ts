import { describe, expect, test } from "vitest"
import type { CompanyPermissionKey } from "@open-base/core/company/workforce/lib/iam/company-permission-key"
import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { canWriteCompanyDefinition } from "@open-base/core/company/workforce/lib/company-definition-access"
import {
  CompanyActorValue,
  type CompanyCapability,
} from "@open-base/core/company/workforce/domain/values/company-actor.value"

function actor(
  capabilities: ReadonlyArray<CompanyCapability>,
  permissions: ReadonlyArray<CompanyPermissionKey>,
): CompanyActorValue {
  return CompanyActorValue.restore({
    accountId: "4a6f1c2e-8b3d-4e5f-9a0b-1c2d3e4f5a6b",
    employeeId: null,
    organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
    capabilities,
    permissions,
  })
}

const organizationDefinitionTypes: ReadonlyArray<CompanyResourceType> = [
  "site",
  "workplace",
  "job",
  "organizational-office",
  "responsibility",
  "authority-scope",
  "collective-body",
]

describe("canWriteCompanyDefinitions", () => {
  test("会社全体の変更資格と従業員の編集だけでは、どの定義も書き込めない", () => {
    const employeeEditor = actor(["company:read", "company:write"], ["employee:write"])

    for (const type of [...organizationDefinitionTypes, "grade", "position"] as const) {
      expect(canWriteCompanyDefinition(employeeEditor, [type])).toBe(false)
    }
  })

  test("組織の定義は組織かマスタの編集で書き込める", () => {
    for (const permission of ["org:write", "master:org:write"] as const) {
      const editor = actor(["company:write"], [permission])

      for (const type of organizationDefinitionTypes) {
        expect(canWriteCompanyDefinition(editor, [type])).toBe(true)
      }
      expect(canWriteCompanyDefinition(editor, ["grade"])).toBe(false)
      expect(canWriteCompanyDefinition(editor, ["position"])).toBe(false)
    }
  })

  test("等級と役職はそれぞれのマスタの編集だけで書き込める", () => {
    expect(canWriteCompanyDefinition(actor([], ["master:grade:write"]), ["grade"])).toBe(true)
    expect(canWriteCompanyDefinition(actor([], ["master:position:write"]), ["position"])).toBe(true)
    expect(canWriteCompanyDefinition(actor([], ["master:grade:write"]), ["position"])).toBe(false)
  })

  test("書き込むすべての種別の権限を要求する", () => {
    const gradeEditor = actor(["company:write"], ["master:grade:write"])

    expect(canWriteCompanyDefinition(gradeEditor, ["grade", "site"])).toBe(false)
    expect(
      canWriteCompanyDefinition(actor(["company:write"], ["org:write", "master:grade:write"]), [
        "grade",
        "site",
      ]),
    ).toBe(true)
  })

  test("管理者はすべての定義を書き込める", () => {
    const admin = actor(["company:admin"], [])

    expect(
      canWriteCompanyDefinition(admin, [...organizationDefinitionTypes, "grade", "position"]),
    ).toBe(true)
  })

  test("種別が空、または定義でない種別は拒否する", () => {
    const editor = actor(["company:write"], ["org:write", "employee:write"])

    expect(canWriteCompanyDefinition(editor, [])).toBe(false)
    expect(canWriteCompanyDefinition(editor, ["employee"])).toBe(false)
  })
})
