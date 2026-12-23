import { describe, expect, test } from "vitest"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const employee = {
  organizationId: CompanyOrganizationIdValue.DEFAULT,
  type: "employee",
  id: "employee:1",
  revision: 1,
  state: "active",
  effectiveFrom: CalendarDateValue.restore("2026-01-01"),
  effectiveTo: null,
  attributes: { personId: "person:1" },
} as const satisfies CompanyResourceDraft

describe("CompanyChangeValue", () => {
  test("一command内の同一resource重複を拒否する", () => {
    expect(
      CompanyChangeValue.create({
        commandId: "command:1",
        expectedRevision: 0,
        actorAccountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
        reason: "initial import",
        recordedAt: 1,
        resources: [employee, employee],
      }),
    ).toEqual(expect.objectContaining({ code: "invalid_change" }))
  })

  test("検証済みresourceだけをdeep freezeして保持する", () => {
    const change = CompanyChangeValue.create({
      commandId: "command:1",
      expectedRevision: 0,
      actorAccountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
      reason: "initial import",
      recordedAt: 1,
      resources: [employee],
    })
    expect(change).toBeInstanceOf(CompanyChangeValue)
    if (!(change instanceof CompanyChangeValue)) {
      return
    }
    expect(Object.isFrozen(change)).toBe(true)
    expect(Object.isFrozen(change.resources)).toBe(true)
  })

  test("原資料参照を検証して不変の変更記録に保持する", () => {
    const reference = { context: "system", kind: "document", id: "hire:1", version: "2" }
    const change = CompanyChangeValue.create({
      commandId: "command:evidence",
      expectedRevision: 0,
      actorAccountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
      reason: "corrected from original document",
      recordedAt: 1,
      evidenceReferences: [reference],
      resources: [employee],
    })
    expect(change).toBeInstanceOf(CompanyChangeValue)
    if (!(change instanceof CompanyChangeValue)) {
      return
    }
    expect(change.evidenceReferences).toEqual([reference])
    expect(Object.isFrozen(change.evidenceReferences[0])).toBe(true)
    expect(
      CompanyChangeValue.create({
        commandId: "command:invalid-evidence",
        expectedRevision: 0,
        actorAccountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
        reason: "invalid evidence",
        recordedAt: 1,
        evidenceReferences: [{ ...reference, id: " hire:1" }],
        resources: [employee],
      }),
    ).toMatchObject({ code: "invalid_change" })
  })

  test("訂正元revisionは同一command内の対象資源と原資料に結び付ける", () => {
    const props = {
      commandId: "command:correction",
      expectedRevision: 1,
      actorAccountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
      reason: "correct old employee fact",
      recordedAt: 2,
      resources: [{ ...employee, revision: 2 }],
      corrections: [
        { type: "employee" as const, id: employee.id, revision: 2, correctsRevision: 1 },
      ],
    }
    expect(CompanyChangeValue.create(props)).toMatchObject({ code: "invalid_change" })
    const withEvidence = {
      ...props,
      evidenceReferences: [{ context: "system", kind: "document", id: "hire:1", version: "1" }],
    }
    const change = CompanyChangeValue.create(withEvidence)
    expect(change).toBeInstanceOf(CompanyChangeValue)
    if (!(change instanceof CompanyChangeValue)) {
      return
    }
    expect(change.corrections).toEqual(props.corrections)
    expect(Object.isFrozen(change.corrections[0])).toBe(true)
    for (const corrections of [
      [{ ...props.corrections[0]!, id: "employee:other" }],
      [{ ...props.corrections[0]!, correctsRevision: 2 }],
      [props.corrections[0]!, props.corrections[0]!],
    ]) {
      expect(CompanyChangeValue.create({ ...withEvidence, corrections })).toMatchObject({
        code: "invalid_change",
      })
    }
  })
})

test("人事履歴の内部batchは同じ資源の連続版を受け付け、通常commandは重複を拒否する", () => {
  const props = {
    commandId: "command:history",
    expectedRevision: 1,
    actorAccountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
    reason: "confirmed personnel history",
    recordedAt: 2,
    resources: [employee, { ...employee, revision: 2 }],
  }
  expect(CompanyChangeValue.create(props)).toMatchObject({ code: "invalid_change" })
  expect(CompanyChangeValue.createHistoryBatch(props)).toBeInstanceOf(CompanyChangeValue)
  for (const revisions of [
    [1, 1],
    [1, 3],
    [2, 1],
  ]) {
    expect(
      CompanyChangeValue.createHistoryBatch({
        ...props,
        resources: revisions.map((revision) => ({ ...employee, revision })),
      }),
    ).toMatchObject({ code: "invalid_change" })
  }
})
