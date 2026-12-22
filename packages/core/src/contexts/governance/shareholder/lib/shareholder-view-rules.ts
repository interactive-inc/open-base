import { type ShareholderKind } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"

/**
 * 返す名簿の記載を、読む人の権限で絞る。個人の株主の氏名、住所、理由は個人の株主の情報を読む権限が無い人には返さず、
 * 記載の識別子、版、区分だけを返す。法人の株主はそのまま返す。
 */
function viewShareholder<
  T extends Readonly<{
    id: string
    revision: number
    kind: ShareholderKind
    recorded_at: string
  }>,
>(entry: T, personal: boolean) {
  if (entry.kind === "corporation" || personal) {
    return { ...entry, withheld: false as const }
  }
  return {
    id: entry.id,
    revision: entry.revision,
    kind: entry.kind,
    recorded_at: entry.recorded_at,
    withheld: true as const,
  }
}

/** 個人の株主の記載を返すか。返すなら監査の対象を分ける。 */
const revealsPersonalData = (
  entries: ReadonlyArray<Readonly<{ kind: ShareholderKind }>>,
  personal: boolean,
) => personal && entries.some((entry) => entry.kind === "individual")
export const shareholderViewRules = Object.freeze({ viewShareholder, revealsPersonalData })
