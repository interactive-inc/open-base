import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { describe, expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/interface/ports/company-resources"
import { OfficerChangeRepository } from "@open-base/core/company/officer/infrastructure/repositories/officer-change.repository"
import { CreateOfficerTerms } from "@open-base/core/company/officer/application/create-officer-terms"
import { UpdateOfficerTerms } from "@open-base/core/company/officer/application/update-officer-terms"
import { DeleteOfficerTerms } from "@open-base/core/company/officer/application/delete-officer-terms"
import {
  officerActor,
  officerResource,
} from "@open-base/core/company/officer/test/officer.test-support"

const useCases = {
  register: CreateOfficerTerms,
  revise: UpdateOfficerTerms,
  void: DeleteOfficerTerms,
}

/** 一つの操作の名前から、その操作の使い方を返す。 */
function recordWith(context: ConstructorParameters<typeof CreateOfficerTerms>[1]) {
  return {
    execute: (
      action: keyof typeof useCases,
      change: Parameters<CreateOfficerTerms["execute"]>[0],
    ) => new useCases[action](unitContext, context).execute(change),
  }
}

/** 保存した変更を覚え、同じ冪等キーの再送には同じ会社版を返す型付きの偽物。 */
function fakeRevisions(result?: CompanyResourceWriteResult) {
  const saved: CompanyChangeValue[] = []
  const receipts = new Map<string, number>()
  let revision = 4
  const append = async (change: CompanyChangeValue): Promise<CompanyResourceWriteResult> => {
    if (result !== undefined) {
      return result
    }
    const replayed = receipts.get(change.commandId)
    if (replayed !== undefined) {
      return { kind: "applied", organizationRevision: replayed, replayed: true }
    }
    if (change.expectedRevision !== revision) {
      return { kind: "conflict", actualRevision: revision }
    }
    saved.push(change)
    revision += 1
    receipts.set(change.commandId, revision)
    return { kind: "applied", organizationRevision: revision, replayed: false }
  }
  return { saved, append }
}

const change = (resources = [officerResource()], extra: object = {}) => ({
  commandId: "command:officer-1",
  expectedRevision: 4,
  reason: "Appointed at the general meeting",
  recordedAt: 1,
  resources,
  ...extra,
})

describe("officer term use cases", () => {
  test("registers a term and replays the same command without saving twice", async () => {
    const { saved, append } = fakeRevisions()
    const record = recordWith({
      actor: officerActor(),
      officerChangeRepository: new OfficerChangeRepository(unitContext),
      companyRevisionRepository: { append },
    })
    expect(await record.execute("register", change())).toEqual({
      kind: "applied",
      organizationRevision: 5,
      replayed: false,
    })
    expect(await record.execute("register", change())).toEqual({
      kind: "applied",
      organizationRevision: 5,
      replayed: true,
    })
    expect(saved).toHaveLength(1)
    expect(saved[0]?.actorAccountId).toBe(officerActor().accountId)
  })

  test("refuses without the officer permission before saving", async () => {
    const { saved, append } = fakeRevisions()
    const actor = officerActor(["org:write", "employee:write"])
    expect(
      await recordWith({
        actor,
        officerChangeRepository: new OfficerChangeRepository(unitContext),
        companyRevisionRepository: { append },
      }).execute("register", change()),
    ).toEqual({
      kind: "forbidden",
    })
    expect(saved).toHaveLength(0)
  })

  test("returns a conflict for a stale organization revision", async () => {
    const { append } = fakeRevisions()
    const record = recordWith({
      actor: officerActor(),
      officerChangeRepository: new OfficerChangeRepository(unitContext),
      companyRevisionRepository: { append },
    })
    expect(await record.execute("register", change(undefined, { expectedRevision: 3 }))).toEqual({
      kind: "conflict",
      actualRevision: 4,
    })
  })

  test("records an end and a correction that carries evidence", async () => {
    const { saved, append } = fakeRevisions()
    const record = recordWith({
      actor: officerActor(),
      officerChangeRepository: new OfficerChangeRepository(unitContext),
      companyRevisionRepository: { append },
    })
    const ended = officerResource({
      revision: 2,
      effectiveTo: CalendarDateValue.restore("2027-04-01"),
      attributes: { endedOn: "2027-03-31", endReason: "resigned" },
    })
    expect((await record.execute("revise", change([ended]))).kind).toBe("applied")
    const corrected = officerResource({
      revision: 3,
      effectiveTo: CalendarDateValue.restore("2027-03-31"),
      attributes: { endedOn: "2027-03-30", endReason: "resigned" },
    })
    const correction = {
      type: "officer" as const,
      id: corrected.id,
      revision: 3,
      correctsRevision: 2,
    }
    expect(
      await record.execute(
        "revise",
        change([corrected], {
          commandId: "command:officer-2",
          expectedRevision: 5,
          corrections: [correction],
        }),
      ),
    ).toMatchObject({ kind: "invalid" })
    expect(
      (
        await record.execute(
          "revise",
          change([corrected], {
            commandId: "command:officer-2",
            expectedRevision: 5,
            corrections: [correction],
            evidenceReferences: [
              { context: "governance", kind: "resignation-letter", id: "letter-1", version: "1" },
            ],
          }),
        )
      ).kind,
    ).toBe("applied")
    expect(saved.map((entry) => entry.corrections.length)).toEqual([0, 1])
  })

  test.each([
    ["a register action with a later revision", "register", officerResource({ revision: 2 })],
    ["a revise action with a first revision", "revise", officerResource()],
    ["a void action with an active revision", "void", officerResource({ revision: 2 })],
    [
      "a term that ends without a recorded end",
      "register",
      officerResource({ effectiveTo: CalendarDateValue.restore("2027-01-01") }),
    ],
  ] as const)("rejects %s", async (_, action, resource) => {
    const { saved, append } = fakeRevisions()
    const record = recordWith({
      actor: officerActor(),
      officerChangeRepository: new OfficerChangeRepository(unitContext),
      companyRevisionRepository: { append },
    })
    expect(await record.execute(action, change([resource]))).toMatchObject({ kind: "invalid" })
    expect(saved).toHaveLength(0)
  })

  test("returns unavailable when the store throws", async () => {
    const append = () => Promise.reject(new Error("down"))
    expect(
      await recordWith({
        actor: officerActor(),
        officerChangeRepository: new OfficerChangeRepository(unitContext),
        companyRevisionRepository: { append },
      }).execute("register", change()),
    ).toMatchObject({ kind: "unavailable" })
  })
})
