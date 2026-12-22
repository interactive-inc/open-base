import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { SystemManagedJobRunnerAdapter } from "@open-base/core/system/delivery/infrastructure/adapters/events/system-managed-job-runner.adapter"

/** 登録した処理をServiceのleaseで動かし、業務変更と完了記録を一括で確定する。 */
export function runSystemManagedJob(
  options: Parameters<SystemManagedJobRunnerAdapter["run"]>[0] & SystemD1Context,
  limit: Parameters<SystemManagedJobRunnerAdapter["run"]>[1],
): ReturnType<SystemManagedJobRunnerAdapter["run"]> {
  return new SystemManagedJobRunnerAdapter(createContext(options)).run(options, limit)
}
