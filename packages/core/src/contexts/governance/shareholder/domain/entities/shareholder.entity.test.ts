import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ShareClassValue } from "@open-base/core/governance/shareholder/domain/values/share-class.value"
import { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { ShareholderLinkValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-link.value"
import { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import {
  nextId,
  shareClassOf,
  shareholderOf,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

type ShareholderFields = ConstructorParameters<typeof ShareholderChangeValue>[0]
type ShareClassFields = ConstructorParameters<typeof ShareClassValue>[0]
type LinkFields = ConstructorParameters<typeof ShareholderLinkValue>[0]

const changeShareholder = (previous: ShareholderFields | null, next: ShareholderFields) => {
  const command = new ShareholderChangeValue(next)
  return previous
    ? new ShareholderEntity({
        version: new ShareholderChangeValue(previous),
        recorded: null,
      }).change(command)
    : ShareholderEntity.open(command)
}

const changeShareClass = (
  previous: ShareClassFields,
  next: ShareClassFields,
  context: { latestMovementOn: string | null },
) =>
  new ShareClassEntity({ version: new ShareClassValue(previous) }).change(
    new ShareClassValue(next),
    context,
  )

const changeLink = (
  previous: LinkFields | null,
  next: LinkFields,
  context: { decidedByHuman: boolean },
) => {
  const command = new ShareholderLinkValue(next)
  return previous
    ? new ShareholderLinkEntity({ version: new ShareholderLinkValue(previous) }).change(
        command,
        context,
      )
    : ShareholderLinkEntity.open(command, context)
}

test("記載は名簿に書いたとおりに残し、区分を変えず、有効日を前の版より前にしない", () => {
  const first = shareholderOf({ name: " Example  Person " })
  const created = changeShareholder(null, first)
  expect(created).toBeInstanceOf(ShareholderEntity)
  expect(created).toMatchObject({ version: { name: " Example  Person " } })
  const next = { ...first, expected_revision: 1, reason: "Moved" }
  const shareholderKindFixed = changeShareholder(first, { ...next, kind: "corporation" })
  expect(shareholderKindFixed).toBeInstanceOf(ConflictError)
  expect(shareholderKindFixed).toMatchObject({ code: "shareholder_kind_fixed" })
  const shareholderEffectiveBackward = changeShareholder(first, {
    ...next,
    effective_on: "2020-03-31",
  })
  expect(shareholderEffectiveBackward).toBeInstanceOf(ConflictError)
  expect(shareholderEffectiveBackward).toMatchObject({ code: "shareholder_effective_backward" })
  const shareholderRevisionConflict = changeShareholder(first, first)
  expect(shareholderRevisionConflict).toBeInstanceOf(ConflictError)
  expect(shareholderRevisionConflict).toMatchObject({ code: "shareholder_revision_conflict" })
  expect(() => changeShareholder(null, shareholderOf({ name: "   " }))).toThrow()
})

test("種類の有効日は前の版と記録済みの異動の最後の有効日より前にしない", () => {
  const first = shareClassOf()
  const next = { ...first, expected_revision: 1, issued_shares: 2000, effective_on: "2022-04-01" }
  const shareholderClassBeforeMovement = changeShareClass(first, next, {
    latestMovementOn: "2022-04-02",
  })
  expect(shareholderClassBeforeMovement).toBeInstanceOf(ConflictError)
  expect(shareholderClassBeforeMovement).toMatchObject({
    code: "shareholder_class_before_movement",
  })
  expect(changeShareClass(first, next, { latestMovementOn: "2022-04-01" })).toBeInstanceOf(
    ShareClassEntity,
  )
  const shareholderClassEffectiveBackward = changeShareClass(
    first,
    { ...next, effective_on: "2019-01-01" },
    {
      latestMovementOn: null,
    },
  )
  expect(shareholderClassEffectiveBackward).toBeInstanceOf(ConflictError)
  expect(shareholderClassEffectiveBackward).toMatchObject({
    code: "shareholder_class_effective_backward",
  })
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
  const shareholderHumanDecisionRequired = changeLink(null, link, {
    decidedByHuman: false,
  })
  expect(shareholderHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(shareholderHumanDecisionRequired).toMatchObject({
    code: "shareholder_human_decision_required",
  })
  expect(changeLink(null, link, { decidedByHuman: true })).toBeInstanceOf(ShareholderLinkEntity)
  const shareholderLinkUnchanged = changeLink(
    null,
    { ...link, subject: null },
    { decidedByHuman: true },
  )
  expect(shareholderLinkUnchanged).toBeInstanceOf(ConflictError)
  expect(shareholderLinkUnchanged).toMatchObject({ code: "shareholder_link_unchanged" })
  const shareholderLinkUnchanged2 = changeLink(
    link,
    { ...link, expected_revision: 1 },
    { decidedByHuman: true },
  )
  expect(shareholderLinkUnchanged2).toBeInstanceOf(ConflictError)
  expect(shareholderLinkUnchanged2).toMatchObject({ code: "shareholder_link_unchanged" })
})
