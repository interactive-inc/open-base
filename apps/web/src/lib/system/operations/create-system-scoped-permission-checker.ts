import { EvaluateSystemAccessService } from "@open-base/core/system/authorization/domain/services/evaluate-system-access.service"

const evaluateSystemAccessService = new EvaluateSystemAccessService()

/** Systemが所有する検証・生成処理を公開操作として実行する。 */
export function createSystemScopedPermissionChecker(
  ...input: Parameters<EvaluateSystemAccessService["scoped"]>
) {
  return evaluateSystemAccessService.scoped(...input)
}
