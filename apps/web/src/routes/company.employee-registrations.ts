import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { wirePersonnelActionInputSchema } from "@/api/http/company/personnel-action-input"
import { openEmployeeHire } from "@/api/http/company/open-employee-hire"
import { readSignInMethod } from "@/api/http/auth/read-sign-in-method"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { EmployeeTextValue } from "@open-base/core/company/kernel/domain/values/employee-text.value"
import { resolvePersonnelActionInput } from "@/api/http/company/resolve-personnel-action-input"
import { toHttpException as toCompanyHttpException } from "@/api/http/company/to-http-exception"
import { toHttpException } from "@/lib/to-http-exception"
import { BadRequestError } from "@/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const bodySchema = z.strictObject({
  expected_company_revision: z.number().int().nonnegative(),
  code: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine((value) => new EmployeeTextValue({ field: "employeeCode", value }).isCanonical),
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((value) => new EmployeeTextValue({ field: "officialName", value }).isCanonical),
  email: z.string().email().max(254),
  password: z.string().min(1).max(200).optional(),
  oidc_subject: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[\x20-\x7e]+$/)
    .optional(),
  /** 省くか null なら、ロールを付けずに登録する。 */
  role: z.enum(["member", "manager", "hr", "root"]).nullable().optional(),
  hire_on: z.string().refine((value): boolean => CalendarDateValue.isValid(value)),
  employment_type: z.enum(EmploymentTypeValue.types),
  department_code: z.string().trim().min(1).max(64).nullable().optional(),
  position_code: z.string().trim().min(1).max(64).nullable().optional(),
  manager_employee_code: z.string().trim().min(1).max(64).nullable().optional(),
})

// @authorization permission - employee:create、lifecycle、IAM権限をApplicationで再検証して配備の認証方式に合わせた資格情報を作る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", bodySchema),
  async (context) => {
    const idempotencyKey = context.req.header("Idempotency-Key")
    if (idempotencyKey === undefined || !z.uuid().lowercase().safeParse(idempotencyKey).success) {
      throw new BadRequestError("A UUID Idempotency-Key is required")
    }
    const body = context.req.valid("json")
    const wire = wirePersonnelActionInputSchema.parse({
      kind: "hire",
      employmentType: body.employment_type,
      employeeCode: body.code,
      employeeName: body.name,
      eventOn: body.hire_on,
      departmentCode: body.department_code ?? null,
      positionCode: body.position_code ?? null,
      managerEmployeeCode: body.manager_employee_code ?? null,
    })
    const action = await resolvePersonnelActionInput(context, wire, body.expected_company_revision)
    if (action instanceof CompanyOperationError) {
      throw toCompanyHttpException(action)
    }
    if (action.kind !== "hire") {
      throw new BadRequestError("hire action is required")
    }
    const session = context.var.session
    if (session === null) {
      throw toHttpException(new ForbiddenError("認証が必要です", "forbidden"))
    }
    const now = context.var.now()
    const hireEmployee = openEmployeeHire(
      withRevisionAccess(
        context,
        await context.var.requireCompanyAccess({ permission: "employee:lifecycle:apply" }),
      ),
      now,
    )
    const result = await hireEmployee.execute({
      session,
      signInMethod: readSignInMethod(context.env),
      passwordPepper: context.env.PEPPER_SECRET,
      action,
      expectedCompanyRevision: body.expected_company_revision,
      email: body.email,
      password: body.password,
      oidcSubject: body.oidc_subject,
      roleKey: body.role ?? null,
      idempotencyKey,
      now,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return context.json(
      {
        code: result.code,
        name: result.name,
        dept_name: result.departmentName,
        position: result.positionTitle,
        email: result.email,
        status:
          body.hire_on > context.var.businessDateOf(now.toISOString()) ? "scheduled" : "active",
        role: result.role,
        replayed: result.replayed,
        // 従業員はこの招待でパスキーを登録する。再送の応答には含めない。
        passkey_enrollment:
          result.passkeyEnrollment === null
            ? null
            : {
                token: result.passkeyEnrollment.token,
                expires_at: result.passkeyEnrollment.expiresAt.toISOString(),
              },
      },
      result.replayed ? 200 : 201,
    )
  },
)
