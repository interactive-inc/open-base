import { describe, expect, test } from "vitest"
import {
  RegulationEntity,
  regulationApprovalPayloadOf,
  regulationCommandOf,
} from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import {
  approvalFor,
  approver,
  documentOf,
  draftOf,
  drafter,
  establishedOf,
} from "@open-base/core/governance/regulation/test/regulation.test-support"

const context = { accountId: drafter, approval: null }

describe("一つの版の形", () => {
  test("時間外・休日労働の協定は終了日を持ち、上限の値と更新の担当者は協定だけが持つ", () => {
    expect(RegulationChangeValue.schema.safeParse(draftOf()).success).toBe(true)
    expect(RegulationChangeValue.schema.safeParse(draftOf({ effective_until: null })).success).toBe(
      false,
    )
    const rules = draftOf({ kind: "work_rules", effective_until: null, renewal: null })
    expect(RegulationChangeValue.schema.safeParse(rules).success).toBe(false)
    expect(RegulationChangeValue.schema.safeParse({ ...rules, limits: [] }).success).toBe(true)
    expect(
      RegulationChangeValue.schema.safeParse({
        ...rules,
        limits: [],
        renewal: { owner_employee_id: crypto.randomUUID(), notice_days: 10 },
      }).success,
    ).toBe(false)
  })

  test("終了日は施行日より前にできず、上限のキーと原本は重複できない", () => {
    expect(
      RegulationChangeValue.schema.safeParse(
        draftOf({ effective_from: "2027-04-01", effective_until: "2027-03-31" }),
      ).success,
    ).toBe(false)
    const limit = { key: "monthly_overtime", label: "Monthly", value: 45, unit: "hours" } as const
    expect(
      RegulationChangeValue.schema.safeParse(draftOf({ limits: [limit, limit] })).success,
    ).toBe(false)
    const document = documentOf()
    expect(
      RegulationChangeValue.schema.safeParse(draftOf({ documents: [document, document] })).success,
    ).toBe(false)
  })
})

describe("版の遷移", () => {
  test("最初の版は下書きで、改定の要点を持たず、種類は変えられない", () => {
    const draft = draftOf()
    expect(
      RegulationEntity.change(
        null,
        { ...draft, change: { type: "established", application_number: 1 } },
        context,
      ),
    ).toBe("invalid_regulation_transition")
    expect(RegulationEntity.change(null, { ...draft, amendment_summary: "x" }, context)).toBe(
      "invalid_regulation_transition",
    )
    const first = RegulationEntity.change(null, draft, context)
    if (typeof first === "string") throw new Error(first)
    expect(toRegulationRecord(first)).toMatchObject({
      status: "draft",
      drafted_by: drafter,
      version: null,
      established: null,
    })
    expect(
      RegulationEntity.change(
        toRegulationRecord(first),
        { ...draft, expected_revision: 1, kind: "agreement" },
        context,
      ),
    ).toBe("invalid_regulation_transition")
    expect(
      RegulationEntity.change(
        toRegulationRecord(first),
        { ...draft, expected_revision: 0 },
        context,
      ),
    ).toBe("regulation_revision_conflict")
  })

  test("確定は直前の下書きを本人以外が承認したときだけで、下書きの内容を変えない", () => {
    const draft = draftOf()
    const first = RegulationEntity.change(null, draft, context)
    if (typeof first === "string") throw new Error(first)
    const payload = regulationApprovalPayloadOf(toRegulationRecord(first))!
    const establish = {
      ...draft,
      expected_revision: 1,
      change: { type: "established" as const, application_number: 7 },
      reason: "Approved",
    }
    expect(RegulationEntity.change(toRegulationRecord(first), establish, context)).toBe(
      "regulation_approval_invalid",
    )
    expect(
      RegulationEntity.change(toRegulationRecord(first), establish, {
        accountId: drafter,
        approval: approvalFor(payload, { number: 8 }),
      }),
    ).toBe("regulation_approval_invalid")
    expect(
      RegulationEntity.change(
        toRegulationRecord(first),
        { ...establish, title: "Changed" },
        { accountId: drafter, approval: approvalFor(payload) },
      ),
    ).toBe("invalid_regulation_transition")
    expect(() => approvalFor(payload, { decider: drafter })).toThrow()
    const established = RegulationEntity.change(toRegulationRecord(first), establish, {
      accountId: approver,
      approval: approvalFor(payload),
    })
    if (typeof established === "string") throw new Error(established)
    expect(toRegulationRecord(established)).toMatchObject({
      status: "established",
      drafted_by: drafter,
      version: 1,
      established: {
        version: 1,
        revision: 2,
        application_number: 7,
        effective_from: "2027-04-01",
        effective_until: "2028-03-31",
      },
    })
    expect(regulationApprovalPayloadOf(toRegulationRecord(established))).toBeNull()
    expect(regulationCommandOf(toRegulationRecord(established))).toEqual(establish)
  })

  test("改定は要点を持つ下書きで、前の確定の版の施行日より後に施行し、確定するまで前の確定を残す", () => {
    const draft = draftOf()
    const { established } = establishedOf(draft)
    const amendment = {
      ...draft,
      expected_revision: 2,
      effective_from: "2028-04-01",
      effective_until: "2029-03-31",
      reason: "Renew for the next year",
    }
    expect(RegulationEntity.change(established, amendment, context)).toBe(
      "regulation_amendment_summary_required",
    )
    expect(
      RegulationEntity.change(
        established,
        { ...amendment, effective_from: "2027-04-01", amendment_summary: "Renew" },
        context,
      ),
    ).toBe("regulation_effective_from_not_after_previous")
    const drafted = RegulationEntity.change(
      established,
      { ...amendment, amendment_summary: "Renew" },
      context,
    )
    if (typeof drafted === "string") throw new Error(drafted)
    expect(toRegulationRecord(drafted)).toMatchObject({
      status: "draft",
      version: null,
      established: { version: 1, revision: 2 },
    })
    expect(
      JSON.parse(regulationApprovalPayloadOf(toRegulationRecord(drafted))!.regulation_terms),
    ).toMatchObject({ version: 2, amendment_summary: "Renew" })
    // 一度確定した規程は取り消せない。
    expect(
      RegulationEntity.change(
        toRegulationRecord(drafted),
        {
          ...amendment,
          amendment_summary: "Renew",
          expected_revision: 3,
          change: { type: "cancelled" },
        },
        context,
      ),
    ).toBe("invalid_regulation_transition")
    const { established: second } = establishedOf(
      { ...amendment, amendment_summary: "Renew" },
      established,
    )
    expect(second).toMatchObject({ version: 2, established: { version: 2, revision: 4 } })
  })

  test("取消は一度も確定していない下書きだけで、取り消した規程には版を足さない", () => {
    const draft = draftOf()
    const first = RegulationEntity.change(null, draft, context)
    if (typeof first === "string") throw new Error(first)
    const cancelled = RegulationEntity.change(
      toRegulationRecord(first),
      { ...draft, expected_revision: 1, change: { type: "cancelled" }, reason: "Not needed" },
      context,
    )
    if (typeof cancelled === "string") throw new Error(cancelled)
    expect(cancelled.status).toBe("cancelled")
    expect(
      RegulationEntity.change(
        toRegulationRecord(cancelled),
        { ...draft, expected_revision: 2 },
        context,
      ),
    ).toBe("regulation_cancelled")
  })

  test("前の版に無い原本だけを新しく紐付け、同じ添付を別の内容で指す版を拒否する", () => {
    const kept = documentOf()
    const draft = draftOf({ documents: [kept] })
    const first = RegulationEntity.change(null, draft, context)
    if (typeof first === "string") throw new Error(first)
    expect(first.addedDocuments).toEqual([kept])
    const added = documentOf()
    const next = RegulationEntity.change(
      toRegulationRecord(first),
      { ...draft, expected_revision: 1, documents: [kept, added] },
      context,
    )
    if (typeof next === "string") throw new Error(next)
    expect(next.addedDocuments).toEqual([added])
    expect(
      RegulationEntity.change(
        toRegulationRecord(first),
        { ...draft, expected_revision: 1, documents: [{ ...kept, byte_size: 2048 }] },
        context,
      ),
    ).toBe("invalid_regulation_transition")
    const many = Array.from({ length: 11 }, documentOf)
    expect(RegulationEntity.change(null, draftOf({ documents: many }), context)).toBe(
      "invalid_regulation_transition",
    )
  })
})

function toRegulationRecord(value: RegulationEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    kind: value.kind,
    title: value.title,
    body: value.body,
    effective_from: value.effectiveFrom,
    effective_until: value.effectiveUntil,
    limits: value.limits,
    documents: value.documents,
    renewal: value.renewal,
    amendment_summary: value.amendmentSummary,
    change: value.change,
    reason: value.reason,
    status: value.status,
    drafted_by: value.draftedBy,
    version: value.version,
    established: value.established,
  }
}
