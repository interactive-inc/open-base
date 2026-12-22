import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const accountsSchema = z.strictObject({
  depreciation: code,
  accumulated: code,
  asset: code,
  proceeds: code,
  gain: code,
  loss: code,
})

/**
 * `FIXED_ASSET_JOURNAL_ACCOUNTS` の勘定科目。`depreciation=650,accumulated=169,asset=160,proceeds=100,gain=710,loss=750`
 * の形で、減価償却費、減価償却累計額、資産の科目、売却額を受ける科目、売却の益と損の科目を指定する。未設定ならnull、
 * 形が違えば例外。
 */
function parseFixedAssetJournalAccounts(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return null
  }
  const pairs = value.split(",").map((pair) => pair.trim().split("="))
  const parsed = accountsSchema.safeParse(
    Object.fromEntries(pairs.map(([key, account]) => [key?.trim(), account?.trim()])),
  )
  if (!parsed.success || pairs.some((pair) => pair.length !== 2)) {
    throw new HTTPException(503, { message: "fixed_asset_journal_unavailable" })
  }
  return parsed.data
}

/** 仕訳の下書きの識別子と勘定科目。仕訳の機能が無効か、勘定科目を設定していなければ下書きを作らないので null。 */
export function readFixedAssetJournal(c: Context<HonoEnv>) {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const accounts = disabled.includes("journal")
    ? null
    : parseFixedAssetJournalAccounts(c.env.FIXED_ASSET_JOURNAL_ACCOUNTS)

  return accounts && { entryId: c.var.uuid(), accounts }
}
