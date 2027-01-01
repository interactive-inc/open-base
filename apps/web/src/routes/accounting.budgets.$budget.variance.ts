import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ApplicationError, UnavailableError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadBudgetVariance } from "@open-base/core/accounting/budget/interface/queries/read-budget-variance"

const params = z.strictObject({ budget: z.uuid().lowercase() })
const querySchema = z.strictObject({
  compare_revision: z.coerce.number().int().min(1).max(2147483647).optional(),
  descendants_on: z.iso.date().refine(CalendarDateValue.isValid).optional(),
  revision: z.coerce.number().int().min(1).max(2147483647).optional(),
})

// @authorization permission - 在籍、予算の参照権限、仕訳の参照権限を検査し、確定した会社または部門の予算と締めた月の計上した仕訳の実績との差を返し、読んだ予算と科目の版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("budget:read")
    requireReadableFeature(c, actor, {
      key: "journal",
      message: "journal_reference_forbidden",
    })
    const context = withRevisionAccess(c, actor)
    const { budget: id } = c.req.valid("param")
    const readBudgetVariance = new ReadBudgetVariance(context)
    const query = c.req.valid("query")
    const snapshot = query.descendants_on
      ? await new ReadOrganizationUnits(context).readSnapshot()
      : null
    if (snapshot instanceof Error) {
      throw toHttpException(new UnavailableError("organization_unavailable"))
    }
    const result = await readBudgetVariance.execute({
      compareRevision: query.compare_revision,
      tree:
        snapshot && query.descendants_on
          ? {
              on: query.descendants_on,
              revision: snapshot.revision,
              units: snapshot.activeOn(CalendarDateValue.restore(query.descendants_on)),
            }
          : undefined,
      id,
      asOf: actor.now.toISOString(),
      revision: query.revision,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    await actor.disclose("budget", [
      { id, revision: result.budget.revision },
      ...(result.changes && result.changes.base_revision !== result.budget.revision
        ? [{ id, revision: result.changes.base_revision }]
        : []),
    ])
    return c.json(result)
  },
)
