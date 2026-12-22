import { expect, test } from "vitest"
import { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import {
  ApplicationError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/talent/review/interface/ports/review-context"

const sheet = ReviewSheetEntity.create(
  {
    id: crypto.randomUUID(),
    cycle_id: crypto.randomUUID(),
    owner_account_id: crypto.randomUUID(),
    employee_id: crypto.randomUUID(),
    goals: [{ id: crypto.randomUUID(), title: "目標", success_criteria: "完了条件", weight: 100 }],
  },
  "2026-10-01T00:00:00.000Z",
)
if (sheet instanceof ApplicationError) {
  throw sheet
}

test("再送の確かめでシートを読めない理由は、どれもシートが無いものとして答える", async () => {
  const session = {} as ReviewSession
  const adapter = new ReviewAccessAdapter({} as Context)
  for (const code of ["review_not_visible", "permission_required", "active_employment_required"]) {
    adapter.read = async () => new ForbiddenError(code)
    expect(await adapter.revealReplay(session, sheet)).toMatchObject({
      constructor: NotFoundError,
      code: "sheet_not_found",
    })
  }
  expect(await adapter.revealReplay(session, null)).toMatchObject({
    constructor: NotFoundError,
    code: "sheet_not_found",
  })
  adapter.read = async () => new UnavailableError("authorization_unavailable")
  expect(await adapter.revealReplay(session, sheet)).toMatchObject({
    constructor: UnavailableError,
    code: "authorization_unavailable",
  })
  adapter.read = async () => ({ permissions: new Set<string>(), guards: [] })
  expect(await adapter.revealReplay(session, sheet)).toEqual({ sheet, guards: [] })
})
