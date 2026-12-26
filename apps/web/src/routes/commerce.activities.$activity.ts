import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteActivity } from "@open-base/core/commerce/activity/application/delete-activity"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"

const params = z.strictObject({ activity: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と活動の参照と変更の権限を検査し、読んだ番号が今も同じ活動だけを消す。ファイルが付いた活動は断り、番号を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("activity:write", "activity:read")
    const context = withRevisionAccess(c, actor)
    const activityRepository = new ActivityRepository(context)
    const deleteActivity = new DeleteActivity(context, {
      activityRepository,
    })
    const id = c.req.valid("param").activity
    const result = await deleteActivity.execute({
      id,
      ...c.req.valid("query"),
      isReferenced: await new IsReferencedByFiles(context).execute({ type: "activity", id }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
