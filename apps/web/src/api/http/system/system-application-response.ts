import type { ApplicationEntity } from "@open-base/core/system/authorization/domain/entities/application.entity"

/** アプリの登録の応答。監査にも同じ形で残す。 */
export function systemApplicationResponse(application: ApplicationEntity) {
  return {
    id: application.id,
    key: application.key,
    name: application.name,
    permissions: application.permissions.map((permission) => ({
      key: permission.key,
      description: permission.description,
      retired: permission.retired,
    })),
    revision: application.revision,
    created_at: application.createdAt.toISOString(),
    updated_at: application.updatedAt.toISOString(),
  }
}
