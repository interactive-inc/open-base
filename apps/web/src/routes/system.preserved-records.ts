import { PreservedRecordAuthorizationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/preserved-record-authorization.adapter"
import { DisclosePreservedRecordIndexPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-index-persistence.adapter"
import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { DisclosePreservedRecordIndex } from "@open-base/core/system/record/interface/queries/disclose-preserved-record-index"
import { preservedRecordSearchSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import { SystemForbiddenError, SystemPreservedRecordUnavailableError } from "@/lib/system/errors"

// @authorization service - 現在の参照・出力権限と個別開示条件を満たす保全記録だけを探す
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z.strictObject({
      action: preservedRecordSearchSchema.shape.action,
      purpose: preservedRecordSearchSchema.shape.purpose,
      source_namespace: preservedRecordSearchSchema.shape.sourceNamespace.default(null),
      owner_context: preservedRecordSearchSchema.shape.ownerContext.default(null),
      record_kind: preservedRecordSearchSchema.shape.recordKind.default(null),
      source_record_id: preservedRecordSearchSchema.shape.sourceRecordId.default(null),
      cursor: preservedRecordSearchSchema.shape.after.default(null),
      limit: z.coerce.number().int().min(1).max(50).default(25),
    }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const authentication = context.var.bearerReadAuthentication
    if (authentication === undefined) {
      throw new SystemForbiddenError()
    }
    const query = context.req.valid("query")
    const recordAuthorization = new PreservedRecordAuthorizationAdapter(context)
    const authorization = await recordAuthorization.authorize({
      authentication,
      action: query.action,
      at: context.var.now(),
    })
    if (authorization instanceof Error) {
      throw new SystemPreservedRecordUnavailableError()
    }
    if (authorization === null) {
      throw new SystemForbiddenError()
    }
    const disclosePreservedRecordIndexPersistenceAdapter =
      new DisclosePreservedRecordIndexPersistenceAdapter(context)
    const persistence = disclosePreservedRecordIndexPersistenceAdapter.withAuthorization({
      authorizationAssertions: (at) => authorization.assertions(at),
    })
    const disclosePreservedRecordIndex = new DisclosePreservedRecordIndex(context, persistence)
    const page = await disclosePreservedRecordIndex.execute({
      accountId: authentication.accountId,
      action: query.action,
      purpose: query.purpose,
      sourceNamespace: query.source_namespace,
      ownerContext: query.owner_context,
      recordKind: query.record_kind,
      sourceRecordId: query.source_record_id,
      after: query.cursor,
      limit: query.limit,
    })
    if (page instanceof Error) {
      throw new SystemPreservedRecordUnavailableError()
    }
    return context.json(page, 200)
  },
)
