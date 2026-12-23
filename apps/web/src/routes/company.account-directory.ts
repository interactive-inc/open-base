import { AccountDirectoryReadAdapter } from "@/api/http/accounts/account-directory-read.adapter"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ForbiddenError, InternalError, UnauthorizedError } from "@/lib/errors"
import { toListPage } from "@/lib/to-list-page"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

/** System Account と Company Employee を合成した管理用ディレクトリの行。 */
const zAppAccountDirectoryItem = z.object({
  account_id: z.string().min(1).max(255),
  name: z.string().min(1),
  email: z.string().email().nullable(),
  status: z.enum(["active", "suspended", "locked"]),
})

/** 管理用アカウントディレクトリ一覧。 */
const zAppAccountDirectoryList = z.object({
  data: z.array(zAppAccountDirectoryItem),
  total: z.number().int().nonnegative(),
})

const querySchema = z.object({
  status: z.enum(["active", "suspended", "locked"]).optional(),
  limit: z.string().optional(),
  offset: z.string().optional(),
})

// @authorization permission - iam:read を持つ管理者だけが Account と連絡先の対応を読める
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (context) => {
    const session = context.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }
    if (!session.hasPermission("iam:read")) {
      throw new ForbiddenError()
    }

    const query = context.req.valid("query")
    const status = query.status ?? null
    const { limit, offset } = toListPage({ limit: query.limit, offset: query.offset })
    const repository = new AccountDirectoryReadAdapter(context)
    const page = await repository.list({ status, limit, offset })
    if (page instanceof Error) {
      throw new InternalError("failed to list account directory", { cause: page })
    }

    return context.json(
      zAppAccountDirectoryList.parse({ data: page.accounts, total: page.total }),
      200,
    )
  },
)
