import type { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"

type Fields = ConstructorParameters<typeof ScreeningChangeValue>[0]

/** 社外の組織の確認の依頼。 */
export function screeningOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    subject: { type: "organization", id: crypto.randomUUID() },
    status: "requested",
    result: null,
    checked_on: null,
    valid_until: null,
    method: null,
    note: null,
    reason: "New deal",
    ...extra,
  }
}

/** 一年有効な、懸念の見つからなかった結果。 */
export const cleared = {
  status: "completed",
  result: "clear",
  checked_on: "2027-04-01",
  valid_until: "2028-03-31",
  method: "Public records",
  reason: "Checked",
} as const
