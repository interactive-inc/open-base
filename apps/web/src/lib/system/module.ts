import { inspectSystemAccountDeletion } from "@/lib/system/capabilities/accounts/inspect-account-deletion"
import { prepareSystemAccountDeletionStatements } from "@/lib/system/capabilities/accounts/prepare-account-deletion"

/** API rootへ公開するSystem contextの境界。実装の合成はAPI rootだけが行う。 */
export const systemContextModule = {
  context: "system",
  tier: "system",
  capabilities: {
    accountDeletion: {
      inspect: inspectSystemAccountDeletion,
      prepareStatements: prepareSystemAccountDeletionStatements,
    },
  },
} as const
