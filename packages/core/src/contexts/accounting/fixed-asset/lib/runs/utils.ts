import type { FixedAssetRunSnapshot } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"

type SummarySource = Pick<
  FixedAssetRunSnapshot,
  "id" | "total_yen" | "journal_entry" | "remaining"
> &
  Readonly<{ lines: readonly unknown[] }>

/** 記録の要約。再送でも同じ形を返す。 */
export const summaryOf = (snapshot: SummarySource, revision: number) => ({
  id: snapshot.id,
  revision,
  lines: snapshot.lines.length,
  total_yen: snapshot.total_yen,
  journal_entry: snapshot.journal_entry,
  remaining: snapshot.remaining,
})
