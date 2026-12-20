import { expect, test } from "vitest"
import { deleteLicense } from "@open-base/core/asset/license/application/delete-license"
import { deleteLicenseAssignment } from "@open-base/core/asset/license/application/delete-license-assignment"

type Result = Awaited<ReturnType<Parameters<typeof deleteLicense>[0]["delete"]>>

const fake = (result: Result) => ({ delete: async () => result })
const command = { id: crypto.randomUUID(), expected_revision: 2 }

test("契約を読んだ版で消し、割当が残る契約は参照として断る", async () => {
  expect(await deleteLicense(fake({ id: command.id, deleted_revisions: 2 }), command)).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  for (const [result, code] of [
    ["catalog_record_unavailable", "license_unavailable"],
    ["catalog_revision_conflict", "license_revision_conflict"],
    ["catalog_record_referenced", "license_referenced"],
  ] as const)
    expect(await deleteLicense(fake(result), command)).toBe(code)
})

test("割当を回収の版も含めて読んだ版で消す", async () => {
  expect(
    await deleteLicenseAssignment(fake({ id: command.id, deleted_revisions: 2 }), command),
  ).toEqual({ id: command.id, deleted_revisions: 2 })
  expect(await deleteLicenseAssignment(fake("catalog_record_unavailable"), command)).toBe(
    "license_assignment_unavailable",
  )
  expect(await deleteLicenseAssignment(fake("catalog_revision_conflict"), command)).toBe(
    "license_assignment_revision_conflict",
  )
})
