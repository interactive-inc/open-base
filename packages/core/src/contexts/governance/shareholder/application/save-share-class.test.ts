import { expect, test } from "vitest"
import { saveShareClass } from "@open-base/core/governance/shareholder/application/save-share-class"
import { saveShareholder } from "@open-base/core/governance/shareholder/application/save-shareholder"
import { saveShareholderInspection } from "@open-base/core/governance/shareholder/application/save-shareholder-inspection"
import type { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import type { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import type { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"
import {
  inspectionOf,
  shareClassOf,
  shareholderOf,
  today,
} from "@open-base/core/governance/shareholder/domain/shareholder.test-support"

/** 版を読む偽物。保存したものを返す。 */
function versioned<T extends { id: string; expected_revision: number }, E extends { snapshot: T }>(
  state: { latest?: T; replay?: { snapshot: T; revision: number } } = {},
) {
  const saved: E[] = []
  return {
    saved,
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    save: async (entity: E) => {
      saved.push(entity)
      return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
    },
  }
}

test("種類の版は記録済みの異動の最後の有効日を読んで確かめ、再送は保存済みの版を返す", async () => {
  const first = shareClassOf()
  const classes = versioned<typeof first, ShareClassEntity>({ latest: first })
  const next = { ...first, expected_revision: 1, issued_shares: 2000, effective_on: "2021-04-01" }
  expect(
    await saveShareClass(
      { classes, movements: { readLatestEffectiveOn: async () => "2022-01-01" } },
      next,
      "key",
    ),
  ).toBe("shareholder_class_before_movement")
  expect(
    await saveShareClass(
      { classes, movements: { readLatestEffectiveOn: async () => "2021-04-01" } },
      next,
      "key",
    ),
  ).toEqual({ id: first.id, revision: 2 })
  const replayed = versioned<typeof first, ShareClassEntity>({
    replay: { snapshot: first, revision: 1 },
  })
  const movements = { readLatestEffectiveOn: async () => null }
  expect(await saveShareClass({ classes: replayed, movements }, first, "key")).toEqual({
    id: first.id,
    revision: 1,
  })
  expect(
    await saveShareClass({ classes: replayed, movements }, { ...first, name: "Other" }, "key"),
  ).toBe("idempotency_key_reused")
})

test("記載の版と請求の版は前の版を読んで確かめて保存する", async () => {
  const first = shareholderOf()
  const shareholders = versioned<typeof first, ShareholderEntity>({ latest: first })
  expect(
    await saveShareholder(
      { shareholders },
      { ...first, expected_revision: 1, kind: "corporation" },
      "key",
    ),
  ).toBe("shareholder_kind_fixed")
  expect(shareholders.saved).toEqual([])
  const received = inspectionOf()
  const inspections = versioned<typeof received, ShareholderInspectionEntity>({ latest: received })
  const refused = {
    ...received,
    expected_revision: 1,
    status: "refused" as const,
    responded_on: today,
    refusal_reason: "purpose_other_than_rights" as const,
  }
  expect(
    await saveShareholderInspection({ inspections }, refused, "key", {
      today,
      decidedByHuman: false,
    }),
  ).toBe("shareholder_human_decision_required")
  expect(
    await saveShareholderInspection({ inspections }, refused, "key", {
      today,
      decidedByHuman: true,
    }),
  ).toEqual({ id: received.id, revision: 2 })
})
