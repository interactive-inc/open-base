import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { CompanyHeadersInvalidError } from "@/api/http/company/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadEmployeeRecovery } from "@open-base/core/company/personnel/interface/queries/read-employee-recovery"
import { SaveEmployeeRecovery } from "@open-base/core/company/personnel/interface/operations/save-employee-recovery"
import { employeeRecoveryInput } from "@/api/http/company/employee-recovery-input"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { zEmployeeId } from "@/api/http/company/employee-id.schema"
import { toHttpException as toCompanyHttpException } from "@/api/http/company/to-http-exception"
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
  zValidator(
    "query",
    z.strictObject({
      employee_id: zEmployeeId,
      history_before: z.coerce.number().int().positive().optional(),
    }),
  ),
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
      throw toCompanyHttpException(state)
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
    const context = withRevisionAccess(c, actor)
    const review = await new ReadEmployeeRecovery(context).execute({
      employeeId,
      today: state.asOf,
      retired: state.status === "retired",
      before: c.req.valid("query").history_before,
    })
    await actor.disclose("employee_offboarding", [
      { id: employeeId, revision: state.employeeRevision },
    ])
    return c.json({
      employee_id: employeeId,
      as_of: state.asOf,
      employment: state.status,
      employee_revision: state.employeeRevision,
      recovery_target: review.target,
      recovery_revision: review.revision,
      manual_review: review.current,
      recovery_history: review.history,
      next_history_before: review.next,
      offboarding_complete: review.allChecked && pending === 0 && !incomplete,
      recovery: pending > 0 ? "pending" : incomplete ? "unchecked" : "clear",
      accounts: { linked: accountIds.length, ...accounts },
      roles,
      delegations,
      equipment: lent,
      license_assignments: assigned,
    })
  },
)

// @authorization permission - 在籍中の人事・権限・申請の管理者に発令の確定権限も求め、退職の対象と担当者の在籍を確認する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", employeeRecoveryInput),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new CompanyHeadersInvalidError(key.error)
    }
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })
    const actor = await c.var.requireEmployedActor(
      "employee:read",
      "iam:read",
      "application:read:all",
      "employee:lifecycle:apply",
      ...(disabled.includes("equipment") ? [] : ["equipment:read"]),
      ...(disabled.includes("license") ? [] : ["license:read"]),
    )
    const context = withRevisionAccess(c, actor)
    const state = await new ReadEmployeeLifecycleState(context).execute({
      employeeId: command.employee_id,
    })
    if (state instanceof CompanyOperationError) {
      throw toCompanyHttpException(state)
    }
    const saveEmployeeRecovery = new SaveEmployeeRecovery(context)
    const result = await saveEmployeeRecovery.execute({
      ...command,
      retired: state.status === "retired",
      key: key.data,
      today: state.asOf,
      ownerActive: await c.var.employees.allActiveOn(
        [command.owner_employee_id],
        CalendarDateValue.restore(state.asOf),
      ),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
