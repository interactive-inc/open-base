import { zApplicationWorkflow } from "@open-base/core/company/organization/lib/company-procedure-workflow"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { loadSystemProcedure } from "@/api/http/application-templates/lib/load-system-procedure"
import { parseSystemProcedureInputSchema } from "@/api/http/application-templates/lib/parse-system-procedure-input-schema"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/lib/parse-system-procedure-policy"
import { publishSystemProcedure } from "@/api/http/application-templates/lib/publish-system-procedure"
import {
  ForbiddenError,
  InternalError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableEntityError,
} from "@/lib/http/errors"
import { validateCodeParam } from "@/lib/http/validate-code-param"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { toHttpException } from "@/lib/http/to-http-exception"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { ConflictError as ApplicationConflictError } from "@open-base/core/lib/errors"
import { validateApplicationWorkflowReferences } from "@/api/http/procedure-workflows/validate-application-workflow-references"

// @authorization permission - 権限キーで判定する
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  if (!session.hasPermission("application_template:manage")) {
    throw new ForbiddenError()
  }
  const code = validateCodeParam(c.req.param("code"), "template")
  const definition = await loadSystemProcedure(c, code)
  if (definition instanceof Error) {
    throw new InternalError("failed to load template")
  }
  if (definition === null) {
    throw new NotFoundError("template not found")
  }
  const policy = parseSystemProcedurePolicy(definition)
  if (policy instanceof Error) {
    throw new InternalError("invalid template policy")
  }

  return c.json(
    policy.workflow === null
      ? { workflow: null, revision: null, updated_at: null }
      : {
          workflow: policy.workflow,
          revision: policy.workflowRevision,
          updated_at: definition.createdAt.toISOString(),
        },
    200,
  )
})

const workflowUpdateRequest = zApplicationWorkflow.and(
  z.object({ expected_revision: z.number().int().nonnegative() }),
)

// @authorization permission - 権限キーで判定する
export const PUT = factory.createHandlers(
  verifyBearer,
  zValidator("json", workflowUpdateRequest),
  async (c) => {
    const session = c.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }
    if (!session.hasPermission("application_template:manage")) {
      throw new ForbiddenError()
    }
    const code = validateCodeParam(c.req.param("code"), "template")
    const definition = await loadSystemProcedure(c, code)
    if (definition instanceof Error) {
      throw new InternalError("failed to load template")
    }
    if (definition === null) {
      throw new NotFoundError("template not found")
    }
    if (
      ["ringi.request.authorize", "expense.request.authorize", "leave.request.authorize"].includes(
        definition.completionOperationKey ?? "",
      )
    ) {
      throw new ForbiddenError("対象業務の規程設定を使用してください")
    }
    const currentPolicy = parseSystemProcedurePolicy(definition)
    const schema = parseSystemProcedureInputSchema(definition)
    if (currentPolicy instanceof Error || schema instanceof Error) {
      throw new InternalError("invalid template data")
    }
    const body = c.req.valid("json")
    const workflow = zApplicationWorkflow.parse(body)
    if (body.expected_revision !== currentPolicy.workflowRevision) {
      throw toHttpException(
        new ApplicationConflictError(
          "workflow definition was updated by another administrator",
          "workflow_revision_conflict",
        ),
      )
    }
    if (
      definition.completionOperationKey === "company.personnel-action.apply" &&
      workflow.steps.some((step) => step.rejection_behavior === "return")
    ) {
      throw new UnprocessableEntityError(
        "personnel action workflows must reject immutable requests instead of returning them",
      )
    }
    await validateApplicationWorkflowReferences(c, workflow)
    const policy = CompanyProcedureDecisionValue.create({
      approverRoles: currentPolicy.approverRoles,
      workflow,
      workflowRevision: body.expected_revision + 1,
    })
    if (policy instanceof Error) {
      throw new InternalError("failed to create procedure policy")
    }
    const saved = await publishSystemProcedure(c, {
      code,
      expectedRevision: definition.revision,
      name: definition.title,
      category: definition.category,
      description: definition.description,
      schemaJson: schema.value,
      policy,
      completionOperationKey: definition.completionOperationKey,
    })
    if (saved instanceof ApplicationConflictError) {
      throw toHttpException(
        new ApplicationConflictError(
          "workflow definition was updated by another administrator",
          "workflow_revision_conflict",
          { cause: saved },
        ),
      )
    }
    if (saved instanceof Error) {
      throw new InternalError("failed to save workflow")
    }

    return c.json(
      {
        workflow: policy.workflow,
        revision: policy.workflowRevision,
        updated_at: saved.createdAt.toISOString(),
      },
      200,
    )
  },
)
