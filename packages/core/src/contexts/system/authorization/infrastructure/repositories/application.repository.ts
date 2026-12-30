import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ApplicationEntity } from "@open-base/core/system/authorization/domain/entities/application.entity"
import { SystemActorRoleGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-actor-role-guard.adapter"

type ApplicationRow = Readonly<{
  id: string
  key: string
  name: string
  access_json: string | null
  permissions_json: string
  revision: number
  created_at: number
  updated_at: number
}>

/** 別に配備したアプリと、その権限の名前の保存。変更は、保存の時点でもSystem全体の管理者に限る。 */
export class ApplicationRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(): Promise<ReadonlyArray<ApplicationEntity> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, key, name, permissions_json, access_json, revision, created_at, updated_at
         FROM system_applications ORDER BY key`,
      ).all<ApplicationRow>()

      const applications: ApplicationEntity[] = []

      for (const row of rows.results) {
        const application = this.toApplication(row)

        if (application instanceof Error) {
          return application
        }

        applications.push(application)
      }

      return Object.freeze(applications)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list applications")
    }
  }

  async find(id: string): Promise<ApplicationEntity | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, key, name, permissions_json, access_json, revision, created_at, updated_at
         FROM system_applications WHERE id = ${id} LIMIT 1`,
      ).first<ApplicationRow>()

      return row === null ? null : this.toApplication(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read application")
    }
  }

  async create(
    actorAccountId: AccountIdValue["value"],
    application: ApplicationEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"saved" | "conflict" | "forbidden" | Error> {
    return this.save(
      actorAccountId,
      [
        ...this.prepareIdentities(application),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_applications
             (id, key, name, permissions_json, access_json, revision, created_at, updated_at)
           VALUES (${application.id}, ${application.key}, ${application.name}, ${JSON.stringify(application.permissions)}, ${application.access === null ? null : JSON.stringify(application.access)}, ${application.revision}, ${application.createdAt.getTime()}, ${application.updatedAt.getTime()})`,
        ),
      ],
      auditStatements,
    )
  }

  async update(
    actorAccountId: AccountIdValue["value"],
    application: ApplicationEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
    validateIdentities: boolean,
  ): Promise<"saved" | "conflict" | "forbidden" | Error> {
    return this.save(
      actorAccountId,
      [
        ...(validateIdentities ? this.prepareIdentities(application) : []),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_applications
           SET name = ${application.name}, permissions_json = ${JSON.stringify(application.permissions)},
             access_json = ${application.access === null ? null : JSON.stringify(application.access)},
             revision = ${application.revision}, updated_at = ${application.updatedAt.getTime()}
           WHERE id = ${application.id} AND revision = ${application.revision - 1}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json('') END AS ok`,
        ),
      ],
      auditStatements,
    )
  }

  private prepareIdentities(application: ApplicationEntity): D1PreparedStatement[] {
    if (!application.access) {
      return []
    }

    const ids = application.access.identity_binding_ids
    const at = application.updatedAt.getTime()

    return [
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN count(*) = ${ids.length} THEN 1 ELSE json('') END AS ok
      FROM system_identity_bindings identity
      JOIN system_accounts account ON account.id = identity.account_id
      WHERE identity.id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
        AND identity.provider = 'oidc' AND identity.created_at <= ${at}
        AND identity.activated_at IS NOT NULL AND identity.activated_at <= ${at} AND identity.revoked_at IS NULL
        AND account.status = 'active' AND account.created_at <= ${at} AND account.closed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM system_principals p WHERE p.account_id = account.id
          AND (p.kind <> 'human' OR p.created_at > ${at}))`,
      ),
    ]
  }

  private async save(
    actorAccountId: AccountIdValue["value"],
    writes: ReadonlyArray<D1PreparedStatement>,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"saved" | "conflict" | "forbidden" | Error> {
    try {
      await this.c.env.DB.batch([
        new SystemActorRoleGuardAdapter(this.c).prepare({
          actorAccountId,
          permissionKeys: ["system:admin"],
        }),
        ...writes,
        ...auditStatements,
      ])

      return "saved"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (caught instanceof Error && /malformed JSON|UNIQUE constraint/u.test(caught.message)) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to save application")
    }
  }

  private toApplication(row: ApplicationRow): ApplicationEntity | Error {
    return ApplicationEntity.create({
      id: row.id,
      key: row.key,
      name: row.name,
      permissions: JSON.parse(row.permissions_json),
      access: row.access_json === null ? null : JSON.parse(row.access_json),
      revision: row.revision,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    })
  }
}
