import { ApplicationError } from "@open-base/core/lib/errors"
import { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { calculateJournalTax } from "@/api/http/accounting/journal-tax-calculation"
import type { FixedAssetJournalWriter } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"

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

/**
 * 償却と除却の記録から、仕訳の下書きを同じバッチに並べる文を作る準備。`journal` の機能が有効で、
 * `FIXED_ASSET_JOURNAL_ACCOUNTS` を設定したときだけ作る。下書きは計上しない。
 */
export function createFixedAssetJournalWriter(
  c: Context,
  actor: RevisionAccess & Readonly<{ permissionKeys: ReadonlySet<string> }>,
  disabled: readonly string[],
  setting: string | undefined,
): FixedAssetJournalWriter<D1PreparedStatement> | null {
  const journal = new FixedAssetJournal()
  if (disabled.includes("journal")) {
    return null
  }
  const accounts = parseFixedAssetJournalAccounts(setting)
  if (!accounts) {
    return null
  }
  return {
    entryId: c.var.uuid(),
    open: async (draft, key) => {
      const drafts = new JournalDrafts(withRevisionAccess(c, actor), {
        accountId: actor.accountId,
        tax: calculateJournalTax(c, actor, disabled),
        references: async () => [],
      })
      const prepared = await drafts.prepare(journal.entry(draft, accounts), key)
      return prepared instanceof ApplicationError ? prepared : prepared.statements
    },
  }
}
