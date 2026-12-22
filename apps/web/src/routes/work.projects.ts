import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordClientProject } from "@open-base/core/work/project/application/record-client-project"
import { readOrderAllocation } from "@/api/http/commerce/read-order-allocation"
import { projectReferences } from "@/api/http/work/project-references"
import { objectiveReference } from "@/api/http/goal/objective-reference"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"
import { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"

const querySchema = z
  .strictObject({
    kind: z.enum(ClientProjectChangeValue.recordKinds),
    id: z.uuid().lowercase().optional(),
    project_id: z.uuid().optional(),
    customer_id: z.uuid().optional(),
    search: z.string().trim().min(1).max(200).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)
  .refine((query) => query.project_id === undefined || query.kind === "effort")
  .refine((query) => query.customer_id === undefined || query.kind === "project")
  .refine((query) => query.search === undefined || query.kind !== "effort")

// @authorization permission - 現在在籍しクライアント案件の全件参照権限を持つ本人に限る
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("project:read")
    const context = withRevisionAccess(c, actor)
    const repository = new ClientProjectRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 現在の在籍と操作権限を検査し、工数の変更は記録本人に限る。上位の目標の参照は目標の参照権限と閲覧の範囲を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", ClientProjectChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const permission = command.kind === "effort" ? "project:record" : "project:write"
    const actor = await c.var.requireEmployedActor(permission)
    const context = withRevisionAccess(c, actor)
    const repository = new ClientProjectRepository(context)
    const checks = {
      usesExternalReferences:
        c.env.PROJECT_CUSTOMER_CONNECTOR !== undefined ||
        c.env.PROJECT_OFFERING_CONNECTOR !== undefined,
      readAllocation: readOrderAllocation(context, actor.permissionKeys, c.env.ENABLED_OPT_IN_APPS),
      requireReference: projectReferences(
        context,
        actor.permissionKeys,
        c.env.ENABLED_OPT_IN_APPS,
        actor.now,
        {
          env: c.env,
          accountId: actor.accountId,
          requestId: actor.requestId,
          guards: actor.guards,
        },
      ),
      requireObjective: objectiveReference(c, actor),
    }
    const recordClientProject = new RecordClientProject(context, {
      clientProjectRepository: repository,
      checks,
    })
    const result = await recordClientProject.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
