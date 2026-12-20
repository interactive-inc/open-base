import { expect, test } from "vitest"
import { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import {
  nextId,
  shareClassOf,
  shareholderOf,
} from "@open-base/core/governance/shareholder/domain/shareholder.test-support"

test("記載は名簿に書いたとおりに残し、区分を変えず、有効日を前の版より前にしない", () => {
  const first = shareholderOf({ name: " Example  Person " })
  const created = ShareholderEntity.change(null, first)
  expect(created).toBeInstanceOf(ShareholderEntity)
  expect((created as ShareholderEntity).snapshot.name).toBe(" Example  Person ")
  const next = { ...first, expected_revision: 1, reason: "Moved" }
  expect(ShareholderEntity.change(first, { ...next, kind: "corporation" })).toBe(
    "shareholder_kind_fixed",
  )
  expect(ShareholderEntity.change(first, { ...next, effective_on: "2020-03-31" })).toBe(
    "shareholder_effective_backward",
  )
  expect(ShareholderEntity.change(first, first)).toBe("shareholder_revision_conflict")
  expect(() => ShareholderEntity.change(null, shareholderOf({ name: "   " }))).toThrow()
})

test("種類の有効日は前の版と記録済みの異動の最後の有効日より前にしない", () => {
  const first = shareClassOf()
  const next = { ...first, expected_revision: 1, issued_shares: 2000, effective_on: "2022-04-01" }
  expect(ShareClassEntity.change(first, next, { latestMovementOn: "2022-04-02" })).toBe(
    "shareholder_class_before_movement",
  )
  expect(ShareClassEntity.change(first, next, { latestMovementOn: "2022-04-01" })).toBeInstanceOf(
    ShareClassEntity,
  )
  expect(
    ShareClassEntity.change(
      first,
      { ...next, effective_on: "2019-01-01" },
      {
        latestMovementOn: null,
      },
    ),
  ).toBe("shareholder_class_effective_backward")
})

test("結び付けは人の本人が記録し、同じ相手への結び直しと結び付けの無い記載を外す版は記録しない", () => {
  const shareholderId = nextId()
  const link = {
    shareholder_id: shareholderId,
    expected_revision: 0,
    subject: { type: "person" as const, person_id: nextId() },
    evidence: "document" as const,
    evidence_note: "Checked the resident record",
    reason: "Same person",
  }
  expect(ShareholderLinkEntity.change(null, link, { decidedByHuman: false })).toBe(
    "shareholder_human_decision_required",
  )
  expect(ShareholderLinkEntity.change(null, link, { decidedByHuman: true })).toBeInstanceOf(
    ShareholderLinkEntity,
  )
  expect(
    ShareholderLinkEntity.change(null, { ...link, subject: null }, { decidedByHuman: true }),
  ).toBe("shareholder_link_unchanged")
  expect(
    ShareholderLinkEntity.change(link, { ...link, expected_revision: 1 }, { decidedByHuman: true }),
  ).toBe("shareholder_link_unchanged")
})
