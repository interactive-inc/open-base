import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyAccountDisplayNamesAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/read-company-account-display-names.adapter"

/** Account ID に対応する会社の表示名を、参照可能な組織の同一時点で読む公開境界。 */
export function readCompanyAccountDisplayNames(
  c: Context,
  query: Parameters<ReadCompanyAccountDisplayNamesAdapter["readCompanyAccountDisplayNames"]>[0],
): Promise<ReadonlyMap<string, string>> {
  return new ReadCompanyAccountDisplayNamesAdapter(c).readCompanyAccountDisplayNames(query)
}
