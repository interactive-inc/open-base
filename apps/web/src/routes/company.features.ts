import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { UnauthorizedError } from "@/lib/errors"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { z } from "zod"

/** 機能ゲートの現在の状態。無効化されている機能キーの一覧を返す。 */
const zAppFeatureAvailability = z.object({
  disabled_features: z.array(z.string()),
})

// @authorization authenticated - ログインしていれば誰でも読める共有データ
/**
 * GET /features — 機能ゲートの現在の状態（無効な機能キーの一覧）。
 * 利用側が画面の出し分けに使う。リモートMCPも同じ設定を読み、止めた機能の道具を一覧から消す。
 * 強制自体は各ルート前段の feature gate が担う。
 */
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session

  if (session === null) {
    throw new UnauthorizedError()
  }

  const responseBody = zAppFeatureAvailability.parse({
    disabled_features: resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    }),
  })

  return c.json(responseBody, 200)
})
