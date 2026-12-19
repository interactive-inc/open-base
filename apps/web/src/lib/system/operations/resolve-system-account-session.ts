import type { SystemDatabase } from "@/lib/database/execution-context"
import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"
import { SystemAccountRepository } from "@/contexts/system/identity/infrastructure/repositories/auth/system-account.repository"

/** Accountとtoken版の現在状態から、正規のsessionを解決する。 */
export function resolveSystemAccountSession(
  props: Readonly<{
    database: SystemDatabase | D1Database
    accountId: AccountId
    sessionTokenVersion: number
  }>,
) {
  return SystemAccountRepository.resolveSession({
    accountRepository: new SystemAccountRepository({ database: props.database }),
    accountId: props.accountId,
    sessionTokenVersion: props.sessionTokenVersion,
  })
}
