import { AccountSessionService } from "@open-base/core/system/identity/domain/services/account-session.service"

const accountSessionService = new AccountSessionService()

/** Systemが所有する検証・生成処理を公開操作として実行する。 */
export function readSystemAccountSessionRejection(
  ...input: Parameters<AccountSessionService["rejection"]>
) {
  return accountSessionService.rejection(...input)
}
