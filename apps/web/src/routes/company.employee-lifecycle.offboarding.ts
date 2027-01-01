import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { zEmployeeId } from "@/api/http/company/employee-id.schema"
import { toHttpException } from "@/api/http/company/to-http-exception"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { ReadEmployeeLifecycleState } from "@open-base/core/company/personnel/interface/queries/read-employee-lifecycle-state"
import { ListLinkedAccountIds } from "@open-base/core/company/revision/interface/queries/list-linked-account-ids"
import { CountOpenAccounts } from "@open-base/core/system/identity/interface/queries/count-open-accounts"
import { CountRemainingRoles } from "@open-base/core/system/authorization/interface/queries/count-remaining-roles"
import { CountRemainingDelegations } from "@open-base/core/system/workflow/interface/queries/count-remaining-delegations"
import { ListLentEquipment } from "@open-base/core/asset/equipment/interface/queries/list-lent-equipment"
import { ListHeldAssignments } from "@open-base/core/asset/license/interface/queries/list-held-assignments"

// @authorization permission - 在籍中の人事・権限・申請の管理者に限り、有効な貸与台帳の権限も要求する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", z.strictObject({ employee_id: zEmployeeId })),
  async (c) => {
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })
    const equipment = !disabled.includes("equipment")
    const licenses = !disabled.includes("license")
    const required = [
      "iam:read",
      "application:read:all",
      ...(equipment ? ["equipment:read"] : []),
      ...(licenses ? ["license:read"] : []),
    ]
    const actor = await c.var.requireEmployedActor("employee:read", ...required)
    const employeeId = c.req.valid("query").employee_id
    const state = await new ReadEmployeeLifecycleState(c).execute({ employeeId })
    if (state instanceof CompanyOperationError) {
      throw toHttpException(state)
    }
    const listLinkedAccountIds = new ListLinkedAccountIds(c)
    const countOpenAccounts = new CountOpenAccounts(c)
    const countRemainingRoles = new CountRemainingRoles(c)
    const countRemainingDelegations = new CountRemainingDelegations(c)
    const listLentEquipment = new ListLentEquipment(c)
    const listHeldAssignments = new ListHeldAssignments(c)
    const accountIds = await listLinkedAccountIds.execute({ employeeId })
    const scope = { accountIds, at: actor.now }
    const [accounts, roles, delegations, lent, assigned] = await Promise.all([
      countOpenAccounts.execute(scope),
      countRemainingRoles.execute(scope),
      countRemainingDelegations.execute(scope),
      equipment ? listLentEquipment.execute({ employeeId }) : null,
      licenses ? listHeldAssignments.execute({ employeeId }) : null,
    ])
    const pending =
      accounts.open +
      accounts.locked +
      roles.direct +
      roles.group +
      delegations.given +
      delegations.received +
      (lent?.length ?? 0) +
      (assigned?.length ?? 0)
    const incomplete =
      accounts.known === 0 ||
      accounts.known !== accountIds.length ||
      lent === null ||
      assigned === null
    await actor.disclose("employee_offboarding", [
      { id: employeeId, revision: state.employeeRevision },
    ])
    return c.json({
      employee_id: employeeId,
      as_of: state.asOf,
      employment: state.status,
      employee_revision: state.employeeRevision,
      recovery: pending > 0 ? "pending" : incomplete ? "unchecked" : "clear",
      accounts: { linked: accountIds.length, ...accounts },
      roles,
      delegations,
      equipment: lent,
      license_assignments: assigned,
    })
  },
)
