import { counterpartyInputSchema } from "@/api/http/external/counterparty-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordCustomer } from "@open-base/core/external/counterparty/application/record-customer"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { recordIdsSchema } from "@/api/http/record-ids.schema"

// @authorization permission - 在籍と顧客台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema.safeExtend({
      ids: recordIdsSchema.optional(),
      owner_employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      /** 会社が付けた番号。保存するときと同じく、書き方をそろえる。 */
      code: z.string().overwrite(CustomerChangeValue.plainCode).min(1).optional(),
    }),
  ),
  async (c) => {
    const repository = new CustomerRepository(
      withRevisionAccess(c, await c.var.requireEmployedActor("counterparty:read")),
    )
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と顧客台帳の変更権限を検査し、最初の版では主体の組織か人物の機能と参照権限を検査して、主体が記録され別の取引先が指していないことを確かめる。担当の従業員は、決めるか替えるときに在籍を確かめ、会社の番号は別の取引先と重ならないことを確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", counterpartyInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("counterparty:write")
    // 主体は最初の版から変えないので、主体を読む権限は最初の版だけに求める。
    if (command.expected_revision === 0) {
      requireReadableFeature(c, actor, {
        key: command.subject.type,
        message: "counterparty_subject_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const isKnownSubject =
      command.subject.type === "organization"
        ? new IsKnownOrganization(context)
        : new IsKnownPerson(context)
    const isSubjectKnown =
      command.expected_revision === 0 && (await isKnownSubject.execute({ id: command.subject.id }))
    const isOwnerActive =
      typeof command.owner_employee_id === "string" &&
      (await c.var.employees.allActiveOn(
        [command.owner_employee_id],
        c.var.businessDateOf(actor.now.toISOString()),
      ))
    const customersRepository = new CustomerRepository(context)
    const recordCustomer = new RecordCustomer(context, {
      customersRepository,
    })
    const result = await recordCustomer.execute({
      ...command,
      key: key.data,
      isSubjectKnown,
      isOwnerActive,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
