import { zApplicationWorkflow } from "@/api/http/application-templates/application-workflow.schema"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { ReadSystemProcedure } from "@open-base/core/approval/workflow/interface/queries/read-system-procedure"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import { publishSystemProcedure } from "@/api/http/application-templates/publish-system-procedure"
import {
  ForbiddenError,
  InternalError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableEntityError,
} from "@/lib/errors"
import { validateCodeParam } from "@/lib/validate-code-param"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { toHttpException } from "@/lib/to-http-exception"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import {
  ConflictError as ApplicationConflictError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { validateApplicationWorkflowReferences } from "@/api/http/application-templates/validate-application-workflow-references"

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
  const readSystemProcedure = new ReadSystemProcedure(c)
  const definition = await readSystemProcedure.execute({ key: code })
  if (definition instanceof Error) {
    throw new InternalError("failed to load template", { cause: definition })
  }
  if (definition === null) {
    throw new NotFoundError("template not found")
  }
  const policy = parseSystemProcedurePolicy(definition.decisionPolicyJson)
  if (policy instanceof Error) {
    throw new InternalError("invalid template policy", { cause: policy })
  }

  return c.json(
    {
      workflow: policy.workflow,
      revision: policy.workflow === null ? null : policy.workflowRevision,
      procedure_revision: definition.revision,
      completion_operation_key: definition.completionOperationKey,
      updated_at: policy.workflow === null ? null : definition.createdAt.toISOString(),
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
    const readSystemProcedure = new ReadSystemProcedure(c)
    const definition = await readSystemProcedure.execute({ key: code })
    if (definition instanceof Error) {
      throw new InternalError("failed to load template", { cause: definition })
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
    const currentPolicy = parseSystemProcedurePolicy(definition.decisionPolicyJson)
    const schema = parseJsonValue(definition.inputSchemaJson)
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
      throw new InternalError("failed to create procedure policy", { cause: policy })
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
    if (saved instanceof UnprocessableError) {
      throw toHttpException(saved)
    }
    if (saved instanceof Error) {
      throw new InternalError("failed to save workflow", { cause: saved })
    }

    return c.json(
      {
        workflow: policy.workflow,
        revision: policy.workflowRevision,
        procedure_revision: saved.revision,
        completion_operation_key: saved.completionOperationKey,
        updated_at: saved.createdAt.toISOString(),
      },
      200,
    )
  },
)
