import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"
import { expect, test } from "vitest"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"

const first = {
  expected_revision: 0,
  board_written_resolution: true,
  effective_on: "2027-04-01",
  article_reference: "Article 25",
  document: null,
  reason: "Amended at the general meeting",
}

test("定款の定めは会社に一つの記録へ版を足し、有効日を前の版より前にしない", () => {
  const saved = ResolutionArticlesEntity.change(null, first)
  if (saved instanceof ApplicationError) {
    throw saved
  }
  expect(saved.id).toBe(ResolutionArticlesValue.RESOLUTION_ARTICLES_ID)
  const next = { ...first, expected_revision: 1, board_written_resolution: false }
  const resolutionArticlesEffectiveBackward = ResolutionArticlesEntity.change(first, {
    ...next,
    effective_on: "2027-03-31",
  })
  expect(resolutionArticlesEffectiveBackward).toBeInstanceOf(ConflictError)
  expect(resolutionArticlesEffectiveBackward).toMatchObject({
    code: "resolution_articles_effective_backward",
  })
  const resolutionArticlesRevisionConflict = ResolutionArticlesEntity.change(first, first)
  expect(resolutionArticlesRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionArticlesRevisionConflict).toMatchObject({
    code: "resolution_articles_revision_conflict",
  })
  expect(
    ResolutionArticlesEntity.change(first, { ...next, effective_on: "2028-04-01" }),
  ).toBeInstanceOf(ResolutionArticlesEntity)
})

test("ある日に有効な版は、その日までに有効になった最後の版", () => {
  const versions = [
    { revision: 1, ...first },
    { revision: 2, ...first, board_written_resolution: false, effective_on: "2028-04-01" },
  ]
  expect(ResolutionArticlesEntity.selectEffective(versions, "2027-03-31")).toBeNull()
  expect(ResolutionArticlesEntity.selectEffective(versions, "2028-03-31")?.revision).toBe(1)
  expect(ResolutionArticlesEntity.selectEffective(versions, "2028-04-01")?.revision).toBe(2)
})
