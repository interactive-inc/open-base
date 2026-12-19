import type { SystemDatabase } from "@open-base/core/lib/database/execution-context"
import {
  InvalidateSystemPasswordResetChallengesAdapter,
  type InvalidateSystemPasswordResetChallengesInput,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/invalidate-system-password-reset-challenges.adapter"

/** パスワード変更と同じ保存単位に含める、既発行リンクの失効文を返す。 */
export function prepareSystemPasswordResetChallengeInvalidation(
  database: SystemDatabase,
  input: InvalidateSystemPasswordResetChallengesInput,
) {
  return new InvalidateSystemPasswordResetChallengesAdapter(database).prepare(input)
}
