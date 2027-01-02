import { applicationTemplateSummary } from "@/api/http/application-templates/application-template-summary"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { findUnknownCompanyApproverRoles } from "@/api/http/application-templates/find-unknown-company-approver-roles"
import { ReadSystemProcedure } from "@open-base/core/approval/workflow/interface/queries/read-system-procedure"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import { publishSystemProcedure } from "@/api/http/application-templates/publish-system-procedure"
import { ReadSystemProcedureNumber } from "@open-base/core/approval/workflow/interface/queries/read-system-procedure-number"
import { HasSystemProcedureProposals } from "@open-base/core/approval/workflow/interface/queries/has-system-procedure-proposals"
import { RetireSystemProcedure } from "@open-base/core/approval/workflow/interface/operations/retire-system-procedure"
import { factory } from "@/api/http/factory"
import { jsonPayloadSchema } from "@/lib/json-payload-schema"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ForbiddenError, InternalError, NotFoundError, UnauthorizedError } from "@/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import {
  ConflictError as ApplicationConflictError,
  NotFoundError as ApplicationNotFoundError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { zAppApplicationTemplateDetail } from "@/api/http/application-templates/application-template-response.schema"
import { validateCodeParam } from "@/lib/validate-code-param"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** 申請テンプレート詳細（GET /templates/:code）のレスポンス。 */
const zAppApplicationTemplate = zAppApplicationTemplateDetail.omit({ id: true })

// @authorization authenticated - ログインしていれば誰でも読める共有データ
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  if (c.var.session === null) {
    throw new UnauthorizedError()
  }
  const code = validateCodeParam(c.req.param("code"), "application template")
  const readSystemProcedure = new ReadSystemProcedure(c)
  const definition = await readSystemProcedure.execute({ key: code })
  if (definition instanceof Error) {
    throw new InternalError("failed to load template", { cause: definition })
  }
  if (definition === null) {
    throw new NotFoundError("template not found")
  }
  const schema = parseJsonValue(definition.inputSchemaJson)
  const policy = parseSystemProcedurePolicy(definition.decisionPolicyJson)
  if (schema instanceof Error || policy instanceof Error) {
    throw new InternalError("invalid template data")
  }

  return c.json(
    zAppApplicationTemplate.parse({
      ...applicationTemplateSummary(definition),
      schema_json: schema.value,
      approver_roles: policy.approverRoles,
    }),
    200,
  )
})

// @authorization permission - 権限キーで判定する
export const PUT = factory.createHandlers(
  verifyBearer,
  zValidator(
    "json",
    z.object({
      name: z.string().min(1).max(500),
      category: z.string().min(1).max(200),
      description: z.string().max(3_000).nullable().optional(),
      schema_json: jsonPayloadSchema,
      completion_operation_key: z.literal("company.personnel-action.apply").optional(),
      approver_roles: z.array(z.string().max(100)).max(20).optional(),
    }),
  ),
  async (c) => {
    const session = c.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }
    if (!session.hasPermission("application_template:manage")) {
      throw new ForbiddenError()
    }
    const code = validateCodeParam(c.req.param("code"), "application template")
    const readSystemProcedure = new ReadSystemProcedure(c)
    const current = await readSystemProcedure.execute({ key: code })
    if (current instanceof Error) {
      throw new InternalError("failed to load template", { cause: current })
    }
    if (current === null) {
      throw new NotFoundError("template not found")
    }
    const currentSchema = parseJsonValue(current.inputSchemaJson)
    if (
      ["ringi.request.authorize", "expense.request.authorize", "leave.request.authorize"].includes(
        current.completionOperationKey ?? "",
      )
    ) {
      throw new ForbiddenError("対象業務の規程設定を使用してください")
    }
    const currentPolicy = parseSystemProcedurePolicy(current.decisionPolicyJson)
    if (currentSchema instanceof Error || currentPolicy instanceof Error) {
      throw new InternalError("invalid template data")
    }
    const body = c.req.valid("json")
    if (
      body.completion_operation_key !== undefined &&
      (code !== "personnel_action_request" ||
        (current.completionOperationKey !== null &&
          current.completionOperationKey !== body.completion_operation_key) ||
        currentPolicy.workflow?.steps.some((step) => step.rejection_behavior === "return"))
    ) {
      throw toHttpException(
        new UnprocessableError("invalid personnel procedure", "invalid_personnel_procedure"),
      )
    }
    const approverRoles = body.approver_roles ?? []
    const unknownRoles = await findUnknownCompanyApproverRoles(c.env.DB, approverRoles)
    if (unknownRoles instanceof Error) {
      throw new InternalError("failed to validate approver roles", { cause: unknownRoles })
    }
    if (unknownRoles.length > 0) {
      throw toHttpException(
        new UnprocessableError("unknown approver role", "unknown_approver_role"),
      )
    }
    const policy = CompanyProcedureDecisionValue.create({
      approverRoles,
      workflow: currentPolicy.workflow,
      workflowRevision: currentPolicy.workflowRevision,
    })
    if (policy instanceof Error) {
      throw new InternalError("failed to create procedure policy", { cause: policy })
    }
    const schemaJson = body.schema_json ?? {}
    const currentSchemaJson = CanonicalSystemJsonValue.create(currentSchema.value)
    const nextSchemaJson = CanonicalSystemJsonValue.create(schemaJson)
    const currentApproverRolesJson = CanonicalSystemJsonValue.create(currentPolicy.approverRoles)
    const nextApproverRolesJson = CanonicalSystemJsonValue.create(approverRoles)
    if (
      currentSchemaJson instanceof Error ||
      nextSchemaJson instanceof Error ||
      currentApproverRolesJson instanceof Error ||
      nextApproverRolesJson instanceof Error
    ) {
      throw new InternalError("failed to canonicalize template data")
    }
    if (
      current.completionOperationKey !== null &&
      (current.category !== body.category ||
        !currentSchemaJson.equals(nextSchemaJson) ||
        !currentApproverRolesJson.equals(nextApproverRolesJson))
    ) {
      throw toHttpException(
        new UnprocessableError(
          "system template structure cannot be changed",
          "system_template_structure_locked",
        ),
      )
    }
    const updated = await publishSystemProcedure(c, {
      code,
      expectedRevision: current.revision,
      name: body.name,
      category: body.category,
      description: body.description ?? null,
      schemaJson,
      policy,
      completionOperationKey: body.completion_operation_key ?? current.completionOperationKey,
    })
    if (updated instanceof ApplicationConflictError) {
      throw toHttpException(
        new ApplicationConflictError(
          "template was updated by another administrator",
          "template_revision_conflict",
          { cause: updated },
        ),
      )
    }
    if (updated instanceof UnprocessableError) {
      throw toHttpException(updated)
    }
    if (updated instanceof Error) {
      throw new InternalError("failed to update template", { cause: updated })
    }
    const readSystemProcedureNumber = new ReadSystemProcedureNumber(c)
    const number = await readSystemProcedureNumber.execute({ key: updated.key })
    if (number instanceof Error || number === null) {
      throw new InternalError("failed to load template number")
    }

    const schema = parseJsonValue(updated.inputSchemaJson)
    if (schema instanceof Error) {
      throw new InternalError("invalid template data", { cause: schema })
    }

    return c.json(
      zAppApplicationTemplateDetail.parse({
        id: number,
        ...applicationTemplateSummary(updated),
        schema_json: schema.value,
        approver_roles: policy.approverRoles,
      }),
      200,
    )
  },
)

// @authorization permission - 権限キーで判定する
export const DELETE = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  if (!session.hasPermission("application_template:manage")) {
    throw new ForbiddenError()
  }
  const code = validateCodeParam(c.req.param("code"), "application template")
  const readSystemProcedure = new ReadSystemProcedure(c)
  const current = await readSystemProcedure.execute({ key: code })
  if (current instanceof Error) {
    throw new InternalError("failed to load template", { cause: current })
  }
  if (current === null) {
    throw new NotFoundError("template not found")
  }
  if (current.completionOperationKey !== null) {
    throw toHttpException(
      new ApplicationConflictError("system template cannot be deleted", "system_template_locked"),
    )
  }
  const hasSystemProcedureProposals = new HasSystemProcedureProposals(c)
  const inUse = await hasSystemProcedureProposals.execute({ key: current.key })
  if (inUse instanceof Error) {
    throw new InternalError("failed to inspect template use", { cause: inUse })
  }
  if (inUse) {
    throw toHttpException(
      new ApplicationConflictError("template is in use by applications", "template_in_use"),
    )
  }
  const retireSystemProcedure = new RetireSystemProcedure(c)
  const retired = await retireSystemProcedure.execute({
    key: current.key,
    expectedRevision: current.revision,
    retiredAt: new Date(c.env.NOW ?? Date.now()),
  })
  if (retired instanceof ApplicationNotFoundError) {
    throw new NotFoundError("template not found")
  }
  if (retired instanceof ApplicationConflictError) {
    throw toHttpException(
      new ApplicationConflictError(
        "template was updated by another administrator",
        "template_revision_conflict",
        { cause: retired },
      ),
    )
  }
  if (retired instanceof Error) {
    throw new InternalError("failed to retire template", { cause: retired })
  }

  return c.body(null, 204)
})
