import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { FrozenShareholder } from "@open-base/core/governance/resolution/lib/frozen-references-rules"
import type { ShareholderFreeze } from "@open-base/core/governance/resolution/domain/services/resolution-references.service"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { ReadShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import { RequireShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/require-shareholder-revisions-on"
import { NotFoundError } from "@open-base/core/lib/errors"

export class ResolutionShareholders {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {}
  readonly freeze: ShareholderFreeze<D1PreparedStatement> = async (references, on) => {
    const actor = this.actor
    const c = this.c
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })

    const shareholders: FrozenShareholder[] = []
    const statements: D1PreparedStatement[] = []
    if (references.length > 0) {
      if (disabled.includes("shareholder") || !actor.permissionKeys.has("shareholder:read")) {
        throw new HTTPException(403, { message: "shareholder_reference_forbidden" })
      }
      const reader = new ReadShareholderRevisionsOn(withRevisionAccess(this.c, this.actor))
      const revisions = await reader.execute({
        ids: references.map((holder) => holder.shareholder_id),
        on,
      })
      for (const holder of references) {
        const revision = revisions.get(holder.shareholder_id)
        if (revision === undefined) {
          return new NotFoundError("shareholder_not_found")
        }
        shareholders.push({ ...holder, shareholder_revision: revision })
      }
      const guard = new RequireShareholderRevisionsOn(this.c)
      statements.push(
        guard.execute({
          entries: shareholders.map((holder) => ({
            shareholder_id: holder.shareholder_id,
            revision: holder.shareholder_revision,
          })),
          on,
        }),
      )
    }
    return { shareholders, statements }
  }
}
