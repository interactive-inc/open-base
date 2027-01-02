import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationRepository } from "@open-base/core/access/authorization/infrastructure/repositories/application.repository"

type UsableApplicationPermission = Readonly<{
  key: string
  description: string
  application: Readonly<{ key: string; name: string }>
}>

/** 別に配備したアプリが登録した権限のうち、廃止していないもの。 */
export class ListUsableApplicationPermissions {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(): Promise<ReadonlyArray<UsableApplicationPermission> | Error> {
    const applications = await new ApplicationRepository(this.c).findMany()

    if (applications instanceof Error) {
      return applications
    }

    return applications.flatMap((application) =>
      application.permissions
        .filter((permission) => !permission.retired)
        .map((permission) => ({
          key: permission.key,
          description: permission.description,
          application: { key: application.key, name: application.name },
        })),
    )
  }
}
