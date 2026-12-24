import { createHash } from "node:crypto"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import { FingerprintPersonnelActionRequestService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action-request.service"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { expect, test } from "vitest"

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex")
const service = new FingerprintPersonnelActionService()
const employee = WorkforceIdValue.restoreOpaque("employee", "employee:one")
const retired: PersonnelActionInputValue["action"] = {
  kind: "retired",
  employeeCode: "E-1",
  retirementOn: CalendarDateValue.restore("2026-03-31"),
}
const expected = { company: 7, employee: 2, organization: 5 }

// 保存済みの発令と照らす値なので、文字列の形ごと固定する。式を変えると、過去の発令の再送を見分けられなくなる。
test("発令の指紋は、対象、指定された内容、読んだ三つの版だけから作る", async () => {
  expect(await service.fingerprint({ employee, action: retired, expected })).toBe(
    sha256(
      '{"action":{"employeeCode":"E-1","kind":"retired","retirementOn":"2026-03-31"},"employee":"employee:one","expected":{"company":7,"employee":2,"organization":5}}',
    ),
  )
})

test("役職は、解決した名前ではなく指定された符号で比べる", async () => {
  const action: PersonnelActionInputValue["action"] = {
    kind: "position_changed",
    employeeCode: "E-1",
    eventOn: CalendarDateValue.restore("2026-04-01"),
    departmentCode: "SALES",
    assignmentType: "primary",
    changeType: "promotion",
    positionTitle: "Lead",
    positionReference: {
      organizationId: "organization:one",
      organizationRevision: 7,
      resourceId: "position:lead",
      resourceRevision: 3,
      code: "LEAD",
      effectiveOn: "2026-04-01",
    },
  }

  expect(await service.fingerprint({ employee, action, expected })).toBe(
    sha256(
      '{"action":{"assignmentType":"primary","changeType":"promotion","departmentCode":"SALES","employeeCode":"E-1","eventOn":"2026-04-01","kind":"position_changed","positionCode":"LEAD"},"employee":"employee:one","expected":{"company":7,"employee":2,"organization":5}}',
    ),
  )
})

test("対象、内容、三つの版のどれか一つが違えば、違う指紋になる", async () => {
  const fingerprints = await Promise.all(
    [
      { employee, action: retired, expected },
      {
        employee: WorkforceIdValue.restoreOpaque("employee", "employee:two"),
        action: retired,
        expected,
      },
      {
        employee,
        action: { ...retired, retirementOn: CalendarDateValue.restore("2026-04-30") },
        expected,
      },
      { employee, action: retired, expected: { ...expected, company: 8 } },
      { employee, action: retired, expected: { ...expected, employee: 3 } },
      { employee, action: retired, expected: { ...expected, organization: null } },
    ].map((props) => service.fingerprint(props)),
  )

  expect(new Set(fingerprints).size).toBe(fingerprints.length)
})

test("申請の指紋は、申請の行に残した値と照らせる形のまま変えない", async () => {
  const request = new FingerprintPersonnelActionRequestService()

  expect(
    await request.fingerprint({
      employeeId: employee,
      action: retired,
      expectedCompanyRevision: 7,
    }),
  ).toBe(
    sha256(
      '{"employeeId":"employee:one","expectedCompanyRevision":7,"input":{"employeeCode":"E-1","kind":"retired","retirementOn":"2026-03-31"}}',
    ),
  )
  expect(
    await request.fingerprint({
      employeeId: employee,
      action: retired,
      expectedCompanyRevision: null,
    }),
  ).toBe(
    sha256(
      '{"employeeId":"employee:one","input":{"employeeCode":"E-1","kind":"retired","retirementOn":"2026-03-31"}}',
    ),
  )
})
