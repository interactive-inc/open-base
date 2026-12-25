import { ReadEmployeeProfileSnapshot } from "@open-base/core/company/workforce/interface/queries/read-employee-profile-snapshot"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { InternalError, NotFoundError, UnauthorizedError } from "@/lib/errors"
import { zEmployeeId } from "@/api/http/company/employee-id.schema"
import { z } from "zod"

/** 認証済み本人の社員情報（GET /me）。 */
const zAppAuthMe = z.object({
  account_id: z.uuid().lowercase(),
  id: zEmployeeId,
  // 外部プロビジョニングで作られた本人は社員コードを持たない（code=null）。GET /me は本人の code を
  // そのまま返すため nullable。
  code: z.string().nullable(),
  name: z.string(),
  email: z.string(),
  role: z.string(),
  dept_name: z.string().nullable(),
  position: z.string().nullable(),
  permissions: z.array(z.string()),
  role_keys: z.array(z.string()),
  profile: z
    .object({
      employeeId: z.string(),
      organizationRevision: z.number().int().nonnegative(),
      personRevision: z.number().int().positive(),
      effectiveOn: z.string().date(),
    })
    .nullable(),
  phone: z.string().nullable(),
})

/** System SessionとCompany従業員を現在利用者の表示profileへ合成する。 */
export class GetCurrentCompanyProfile {
  constructor(
    private readonly c: Context & {
      readonly var: Pick<Variables, "session" | "companyBusinessDate">
    },
  ) {
    Object.freeze(this)
  }

  async execute() {
    const session = this.c.var.session

    if (session === null) {
      throw new UnauthorizedError()
    }

    if (session.employeeId === null) {
      throw new NotFoundError("employee not found")
    }

    const employee = await new CompanyEmployeeDirectory(this.c).findById(
      WorkforceIdValue.restore("employee", String(session.employeeId)),
    )

    if (employee instanceof Error) {
      throw new InternalError("failed to load employee profile", { cause: employee })
    }

    if (employee === null) {
      throw new NotFoundError("employee not found")
    }

    const effectiveOn = this.c.var.companyBusinessDate.resolve({
      now: this.c.env.NOW ?? new Date().toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (effectiveOn instanceof Error) {
      throw new InternalError("failed to resolve company date", { cause: effectiveOn })
    }

    const profile = await new ReadEmployeeProfileSnapshot(this.c).execute({
      employeeId: employee.id,
      effectiveOn,
    })

    if (profile instanceof Error) {
      throw new InternalError("failed to load employee profile revision", { cause: profile })
    }

    if (profile === null) {
      throw new NotFoundError("employee not found")
    }

    return zAppAuthMe.parse({
      account_id: session.accountId,
      id: employee.id,
      code: employee.employeeCode,
      name: profile.person.readText("officialName"),
      email: employee.email ?? "",
      role: session.roleKeys[0] ?? "authenticated",
      dept_name: employee.primaryAssignment?.organizationUnitName ?? null,
      position: employee.primaryAssignment?.positionTitle ?? null,
      permissions: [...session.permissions],
      role_keys: [...session.roleKeys],
      phone: profile.person.readNullableText("phone") ?? null,
      profile: profile.version,
    })
  }
}
