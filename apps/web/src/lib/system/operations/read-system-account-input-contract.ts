import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { accountStatusSchema } from "@open-base/core/system/identity/lib/authentication/account-status"

const contract = Object.freeze({
  id: zAccountId,
  status: accountStatusSchema,
})

/** Accountへの入力を境界で検証するための公開contract。 */
export function readSystemAccountInputContract() {
  return contract
}
