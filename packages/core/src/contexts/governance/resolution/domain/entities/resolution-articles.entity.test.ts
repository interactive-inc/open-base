import { ConflictError } from "@open-base/core/lib/errors"
import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"
import { expect, test } from "vitest"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import {
  articlesOf,
  saved,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

test("定款の定めは会社に一つの記録へ版を足し、有効日を前の版より前にしない", () => {
  const first = saved(ResolutionArticlesEntity.open(articlesOf(1).version))
  expect(first.id).toBe(ResolutionArticlesValue.RESOLUTION_ARTICLES_ID)
  const resolutionArticlesEffectiveBackward = first.change(
    articlesOf(2, { board_written_resolution: false, effective_on: "2027-03-31" }).version,
  )
  expect(resolutionArticlesEffectiveBackward).toBeInstanceOf(ConflictError)
  expect(resolutionArticlesEffectiveBackward).toMatchObject({
    code: "resolution_articles_effective_backward",
  })
  const resolutionArticlesRevisionConflict = first.change(first.version)
  expect(resolutionArticlesRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionArticlesRevisionConflict).toMatchObject({
    code: "resolution_articles_revision_conflict",
  })
  expect(
    first.change(
      articlesOf(2, { board_written_resolution: false, effective_on: "2028-04-01" }).version,
    ),
  ).toBeInstanceOf(ResolutionArticlesEntity)
})

test("ある日に有効な版は、その日までに有効になった最後の版", () => {
  const versions = [
    articlesOf(1),
    articlesOf(2, { board_written_resolution: false, effective_on: "2028-04-01" }),
  ]
  expect(ResolutionArticlesEntity.selectEffective(versions, "2027-03-31")).toBeNull()
  expect(ResolutionArticlesEntity.selectEffective(versions, "2028-03-31")?.revision).toBe(1)
  expect(ResolutionArticlesEntity.selectEffective(versions, "2028-04-01")?.revision).toBe(2)
})
