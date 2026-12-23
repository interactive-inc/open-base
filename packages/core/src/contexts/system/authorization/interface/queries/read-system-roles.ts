import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-catalog.repository"

/** 登録されているSystem Roleを全て読む。 */
export class ReadSystemRoles {
  constructor(private readonly c: Context) {}

  execute() {
    return new SystemRoleCatalogRepository(this.c).findMany()
  }
}
