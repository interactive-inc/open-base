import { toEnabledPermissionEntries } from "@/api/http/permissions/to-enabled-permission-entries"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ForbiddenError, UnauthorizedError } from "@/lib/errors"
import { SystemIAMUnavailableError } from "@/api/http/system/errors"
import { ListUsableApplicationPermissions } from "@open-base/core/system/authorization/interface/queries/list-usable-application-permissions"
import { z } from "zod"

/** 権限カタログ 1 件のレスポンス。 */
const zAppPermission = z.object({
  key: z.string(),
  description: z.string(),
  category: z.string(),
  /** 権限を登録したアプリ。この製品の権限はnull。 */
  application: z.object({ key: z.string(), name: z.string() }).nullable(),
})

/** 権限カタログ一覧のレスポンス。 */
const zAppPermissionList = z.object({
  data: z.array(zAppPermission),
  total: z.number(),
})

// @authorization permission - 権限キーで判定する
/**
 * GET /permission-definitions — 有効な機能の権限カタログ（iam:write が必要）。
 * ロール編集 UI の checkbox とカテゴリ表示に使う。この製品の権限の正はコードの PERMISSION_CATALOG で、
 * 別に配備したアプリの権限は、登録したものから廃止を除いて足す。
 * 無効化された App の権限は選択肢に出さないため、機能ゲートと同じ判定で除く。
 */
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session

  if (session === null) {
    throw new UnauthorizedError()
  }

  if (
    session.hasPermission("system:admin") === false &&
    session.hasPermission("iam:write") === false
  ) {
    throw new ForbiddenError("cannot manage roles")
  }

  const enabledEntries = toEnabledPermissionEntries({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  const listApplicationPermissions = new ListUsableApplicationPermissions(c)
  const applicationPermissions = await listApplicationPermissions.execute()

  if (applicationPermissions instanceof Error) {
    throw new SystemIAMUnavailableError()
  }

  const data = [
    ...enabledEntries.map((entry) => ({
      key: entry.key,
      description: entry.description,
      category: entry.category,
      application: null,
    })),
    ...applicationPermissions.map((permission) => ({
      key: permission.key,
      description: permission.description,
      category: `app:${permission.application.key}`,
      application: permission.application,
    })),
  ]
  const responseBody = zAppPermissionList.parse({ data, total: data.length })

  return c.json(responseBody, 200)
})
