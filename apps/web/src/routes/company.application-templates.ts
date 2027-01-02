import { applicationTemplateSummary } from "@/api/http/application-templates/application-template-summary"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { publishSystemProcedure } from "@/api/http/application-templates/publish-system-procedure"
import { ReadSystemProcedureNumber } from "@open-base/core/approval/workflow/interface/queries/read-system-procedure-number"
import { ReadSystemProcedures } from "@open-base/core/approval/workflow/interface/queries/read-system-procedures"
import { findUnknownCompanyApproverRoles } from "@/api/http/application-templates/find-unknown-company-approver-roles"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { ForbiddenError, InternalError, UnauthorizedError } from "@/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { jsonPayloadSchema } from "@/lib/json-payload-schema"
import { toListPage } from "@/lib/to-list-page"
import { zAppApplicationTemplateDetail } from "@/api/http/application-templates/application-template-response.schema"
import {
  ConflictError as ApplicationConflictError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** 申請テンプレート一覧（GET /templates）の 1 件。schema_json と approver_roles は含まない。 */
const zAppApplicationTemplateListItem = zAppApplicationTemplateDetail.omit({
  id: true,
  schema_json: true,
  approver_roles: true,
})

/** 申請テンプレート一覧（GET /templates）のレスポンス。 */
const zAppApplicationTemplateList = z.object({
  data: z.array(zAppApplicationTemplateListItem),
  total: z.number(),
})

// @authorization permission - application_template:manage を要求する
/** POST /application-templates — 申請テンプレートを作成（管理権限のみ） */
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator(
    "json",
    z.object({
      code: z.string().refine((value): boolean => ProcedureKeyValue.isValid(value)),
      name: z.string().min(1).max(500),
      category: z.string().min(1).max(200),
      description: z.string().max(3_000).nullable().optional(),
      schema_json: jsonPayloadSchema,
      approver_roles: z.array(z.string().max(100)).max(20).optional(),
      completion_operation_key: z
        .enum(["system.attachment.erase", "company.personnel-action.apply"])
        .optional(),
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

    const body = c.req.valid("json")
    if (
      (body.code === "personnel_action_request") !==
      (body.completion_operation_key === "company.personnel-action.apply")
    ) {
      throw toHttpException(
        new UnprocessableError(
          "personnel action procedure and operation must be paired",
          "personnel_operation_mismatch",
        ),
      )
    }
    // 消去申請テンプレートは承認後に鍵を破棄するため、消去権限を持つ人だけが作れる。
    if (
      body.completion_operation_key === "system.attachment.erase" &&
      !c.var.permissions.has("personal_data:erase") &&
      !c.var.permissions.has("system:admin")
    ) {
      throw new ForbiddenError("個人情報の消去権限が必要です")
    }
    if (["ringi_request", "expense_request"].includes(body.code)) {
      throw new ForbiddenError("稟議専用の規程設定を使用してください")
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
    const policy = CompanyProcedureDecisionValue.create({ approverRoles, workflow: null })
    if (policy instanceof Error) {
      throw new InternalError("failed to create procedure policy", { cause: policy })
    }
    const created = await publishSystemProcedure(c, {
      code: body.code,
      expectedRevision: 0,
      name: body.name,
      category: body.category,
      description: body.description ?? null,
      schemaJson: body.schema_json ?? {},
      policy,
      completionOperationKey: body.completion_operation_key ?? null,
    })
    if (created instanceof ApplicationConflictError) {
      throw toHttpException(
        new ApplicationConflictError("template code already exists", "template_code_conflict", {
          cause: created,
        }),
      )
    }
    if (created instanceof Error) {
      throw new InternalError("failed to create template", { cause: created })
    }
    const readSystemProcedureNumber = new ReadSystemProcedureNumber(c)
    const number = await readSystemProcedureNumber.execute({ key: created.key })
    if (number instanceof Error || number === null) {
      throw new InternalError("failed to load template number")
    }

    const schema = parseJsonValue(created.inputSchemaJson)
    if (schema instanceof Error) {
      throw new InternalError("invalid template data", { cause: schema })
    }

    const responseBody = zAppApplicationTemplateDetail.parse({
      id: number,
      ...applicationTemplateSummary(created),
      schema_json: schema.value,
      approver_roles: policy.approverRoles,
    })

    return c.json(responseBody, 201)
  },
)

// @authorization authenticated - ログインしていれば誰でも読める共有データ
/** GET /application-templates — 申請テンプレート一覧（カテゴリで絞り込み可） */
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    z.object({
      category: z.string().optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  ),
  async (c) => {
    const session = c.var.session

    if (session === null) {
      throw new UnauthorizedError()
    }

    const query = c.req.valid("query")

    const { limit, offset } = toListPage({ limit: query.limit, offset: query.offset })

    const readSystemProcedures = new ReadSystemProcedures(c)
    const result = await readSystemProcedures.execute({
      category: query.category ?? null,
      limit,
      offset,
    })
    if (result instanceof Error) {
      throw new InternalError("failed to list templates", { cause: result })
    }

    const responseBody = zAppApplicationTemplateList.parse({
      data: result.definitions.map(applicationTemplateSummary),
      total: result.total,
    })

    return c.json(responseBody, 200)
  },
)
