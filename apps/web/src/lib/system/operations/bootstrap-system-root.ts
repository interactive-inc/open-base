import type { SystemPasswordHasher } from "@open-base/core/system/identity/interface/operations/system-password-hasher"
import { createContext } from "@open-base/core/lib/database/create-context"
import {
  BootstrapSystemRoot,
  type BootstrapSystemRootCommand,
} from "@open-base/core/system/authorization/application/iam/bootstrap-system-root"
import { D1SystemRootBootstrapAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/d1-system-root-bootstrap.adapter"

/** Systemの初期管理者を作成し、再実行時は現在の初期状態を返す。 */
export function bootstrapSystemRoot(
  database: D1Database,
  passwordHasher: SystemPasswordHasher,
  command: BootstrapSystemRootCommand,
) {
  const execution = createContext(database)
  return new BootstrapSystemRoot(execution, {
    passwordHasher,
    rootBootstrapAdapter: new D1SystemRootBootstrapAdapter(execution),
  }).execute(command)
}
