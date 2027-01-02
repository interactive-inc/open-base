import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const accountsSchema = z.strictObject({
  expense: code,
  inventory: code,
  payable: code,
  cash: code,
  tax: code.optional(),
})

/**
 * `PURCHASE_JOURNAL_ACCOUNTS` の勘定科目。`expense=600,inventory=150,payable=200,cash=100` の形で、費用、在庫の品目を
 * 指す明細の棚卸資産、買掛金か未払金、支払に使う科目を指定する。`tax=180` を足すと、控除できる消費税を仮払消費税の科目へ分ける。未設定ならnull、形が違えば例外。
 */
function parsePurchaseJournalAccounts(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return null
  }
  const pairs = value.split(",").map((pair) => pair.trim().split("="))
  const parsed = accountsSchema.safeParse(
    Object.fromEntries(pairs.map(([key, account]) => [key?.trim(), account?.trim()])),
  )
  if (!parsed.success || pairs.some((pair) => pair.length !== 2)) {
    throw new HTTPException(503, { message: "purchase_journal_unavailable" })
  }
  return parsed.data
}

/** 仕訳の下書きの識別子と勘定科目。仕訳の機能が無効か、勘定科目を設定していなければ下書きを作らないので null。 */
export function readPurchaseJournal(c: Context<HonoEnv>) {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
  })
  const accounts = disabled.includes("journal")
    ? null
    : parsePurchaseJournalAccounts(c.env.PURCHASE_JOURNAL_ACCOUNTS)

  return accounts && { entryId: c.var.uuid(), accounts }
}
