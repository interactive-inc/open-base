import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsOwnerReferencedByContacts } from "@open-base/core/external/contact/interface/queries/is-owner-referenced-by-contacts"
import { DeleteAffiliation } from "@open-base/core/external/affiliation/application/delete-affiliation"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"

const params = z.strictObject({ affiliation: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と所属の変更、人物、組織の参照権限を検査し、読んだ最新の版で所属を全ての版ごと消す。役割、メモ、別の所属の異動先、連絡先からの参照が残れば断り、版を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "affiliation:write",
      "affiliation:read",
      "person:read",
      "organization:read",
    )
    const context = withRevisionAccess(c, actor)
    const affiliationsRepository = new AffiliationRepository(context)
    const deleteAffiliation = new DeleteAffiliation(context, { affiliationsRepository })
    const { affiliation } = c.req.valid("param")
    const isReferenced = await new IsOwnerReferencedByContacts(context).execute({
      type: "affiliation",
      id: affiliation,
    })
    const result = await deleteAffiliation.execute({
      id: affiliation,
      ...c.req.valid("query"),
      isReferenced,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
