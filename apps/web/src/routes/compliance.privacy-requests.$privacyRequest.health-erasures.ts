import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PrivacyRecordOwnersGateway } from "@/api/http/compliance/privacy-record-owners"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { requireHealthHandler } from "@/api/http/safety/require-health-handler"
import { PrivacyShareholderLinkAdapter } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-shareholder-link.adapter"
import { HandOffPrivacyErasure } from "@open-base/core/compliance/privacy/application/hand-off-privacy-erasure"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

const id = z.uuid().lowercase()
const params = z.strictObject({ privacyRequest: id })
const commandSchema = z
  .strictObject({
    id,
    employee_id: z.string().regex(/^\S{1,128}$/),
    preservation: z.enum(["clear", "held"]),
    preservation_reference: id,
    prepare_approval: z.literal(true).optional(),
    application_number: z.number().int().positive().max(2147483647).optional(),
  })
  .refine(
    (command) =>
      !(command.prepare_approval && command.application_number) &&
      (command.preservation === "clear" ||
        (!command.prepare_approval && !command.application_number)),
  )

// @authorization owner - 再認証した本人、請求の参照・消去と個人データ消去の権限、全区分の健康情報担当の受諾を求める。本人確認と保存期間、保全の確認、添付の消去の承認を確かめてから、件数だけを請求の対応に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", commandSchema),
  async (c) => {
    const key = id.safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "privacy:erase",
      "privacy:read",
      "personal_data:erase",
    )
    if (
      resolveDisabledFeatureKeys({
        enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
        disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
      }).includes("health")
    ) {
      throw new HTTPException(403, { message: "health_handler_required" })
    }
    const handler = await requireHealthHandler(c, "erased")
    if (
      !handler.scopes.has("checkup") ||
      !handler.scopes.has("interview") ||
      !handler.scopes.has("stress_check")
    ) {
      throw new HTTPException(403, { message: "health_handler_required" })
    }
    const command = c.req.valid("json")
    const checked = { ...actor, guards: [...actor.guards, ...handler.guards] }
    const context = withRevisionAccess(c, checked)
    const requestsRepository = new PrivacyRequestRepository(context)
    const actionsRepository = new PrivacyActionRepository(context)
    const handOff = new HandOffPrivacyErasure(context, {
      requestsRepository,
      actionsRepository,
      shareholderLinkAdapter: new PrivacyShareholderLinkAdapter(context),
      recordOwners: new PrivacyRecordOwnersGateway(c, checked, handler.today, handler.contents),
    })
    const result = await handOff.execute({
      id: command.id,
      request_id: c.req.valid("param").privacyRequest,
      key: key.data,
      target: {
        type: "health",
        employee_id: command.employee_id,
        preservation: command.preservation,
        preservation_reference: command.preservation_reference,
        application_number: command.application_number ?? null,
      },
      blocked:
        command.preservation === "held"
          ? { reason_kind: "legal_hold", detail: "health_records_preserved" }
          : null,
      prepare_approval: command.prepare_approval,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
