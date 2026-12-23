import type { SQL } from "drizzle-orm"
import { AgentGrantRepository } from "@open-base/core/app/collection/infrastructure/repositories/agent-grant.repository"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { AuditArchiveAdapter } from "@open-base/core/app/collection/infrastructure/adapters/audit-archive.adapter"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { AppActor } from "@open-base/core/app/collection/domain/values/app-actor.value"
import type { AppChangeEntity } from "@open-base/core/app/collection/domain/entities/app-change.entity"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"
import type { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  permission: string
  target: { action: string; appId?: string; collectionId?: string; recordId?: string }
  authentication: SystemReadAuthentication
  archived: boolean
  channel: string
  requestId: string
  companyBusinessDate: ResolveCompanyBusinessDateService
  flushArchive: () => Promise<void>
  extensionAccess: (
    keys: ReadonlySet<string>,
    machine: boolean,
    permission: string,
    target: Props["target"],
  ) => { source: SQL; guard: WriteEffect | null } | void
}>

export class AuthorizeCollectionAccess {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const directory = new CompanyEmployeeDirectory(this.c)
    const archive = new AuditArchiveAdapter(this.c)
    const now = this.c.var.now()
    const authorization = new AuthorizeSystemRead(this.c)

    const proof = await authorization.execute({
      authentication: props.authentication,
      at: now,
    })

    if (proof instanceof Error) {
      throw new UnavailableError("", "collection_unavailable")
    }

    if (!proof?.permissionKeys.has(props.permission)) {
      throw new ForbiddenError("", "collection_forbidden")
    }

    const keys = proof.permissionKeys
    const machine = props.authentication.machineCredentialId !== null

    const extension = props.extensionAccess(keys, machine, props.permission, props.target)
    const grantsRepository = new AgentGrantRepository(this.c)

    const grant =
      props.authentication.machineCredentialId && proof.principalId
        ? await grantsRepository.resolve({
            ...props.target,
            organizationId: CompanyOrganizationIdValue.DEFAULT,
            credentialId: props.authentication.machineCredentialId,
            principalId: proof.principalId,
            channel: props.channel,
            now: now.getTime(),
          })
        : null

    if (machine && !grant) {
      throw new ForbiddenError("", "collection_forbidden")
    }

    const humanId = grant?.sponsorId ?? props.authentication.accountId
    const snapshot = new CompanyAuthoritySnapshotGuard(this.c)

    const companyGuard = await snapshot.execute({
      accountIds: [humanId],
      employeeCodes: [],
    })

    if (companyGuard instanceof Error) {
      throw new UnavailableError("", "collection_unavailable")
    }

    const members = await directory.findForAccountIds([humanId])

    if (members instanceof Error) {
      throw new UnavailableError("", "collection_unavailable")
    }

    const employee = members.length === 1 ? members[0]?.employee : null

    if (employee?.employment?.status !== "ACTIVE" || (grant && employee.id !== grant.employeeId)) {
      throw new ForbiddenError("", "collection_forbidden")
    }

    const extra: WriteEffect[] = []

    if (grant) {
      if (!grant.requiredPermissions.every((key) => keys.has(key))) {
        throw new ForbiddenError("", "collection_forbidden")
      }

      const sponsorAuthorization = new AuthorizeHumanOperation(this.c)

      const sponsor = await sponsorAuthorization.execute({
        accountId: humanId,
        tokenVersion: grant.tokenVersion,
        sessionFamilyId: null,
        permissions: grant.mode === "delegated" ? grant.requiredPermissions : ["collection:manage"],
        now,
        requireExplicitPermissions: true,
      })

      if (sponsor instanceof Error) {
        throw new UnavailableError("", "collection_unavailable")
      }

      if (sponsor === "forbidden") {
        throw new ForbiddenError("", "collection_forbidden")
      }

      extra.push(grant.guard, ...sponsor.assertions)
    }

    const actor: AppActor = Object.freeze({
      accountId: props.authentication.accountId,
      channel: props.channel,
      ...(grant
        ? {
            grant: {
              id: grant.id,
              mode: grant.mode,
              sponsorId: grant.sponsorId,
              expiresAt: grant.expiresAt,
              version: grant.version,
            },
          }
        : {}),
      employeeId: grant?.mode === "autonomous" ? null : employee.id,
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      principalId: proof.principalId,
      credentialId: props.authentication.machineCredentialId,
      canDesign: keys.has("collection:design"),
      canPublish: !machine && keys.has("collection:publish"),
      canWrite: keys.has("collection:write"),
      canManage: grant?.mode !== "delegated" && keys.has("collection:manage"),
    })

    const businessDate = props.companyBusinessDate.resolve({
      now: now.toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (businessDate instanceof Error) {
      throw new UnavailableError("", "collection_unavailable")
    }

    const assertions = proof.assertions(this.c.var.now())

    if (assertions instanceof Error) {
      throw new ForbiddenError("", "collection_forbidden")
    }

    const guards = [
      ...assertions,
      companyGuard,
      ...extra,
      ...(extension?.guard ? [extension.guard] : []),
      ...(props.archived ? [archive.guard(900000)] : []),
    ]

    let intentId: string | undefined

    return {
      extensionSource: extension?.source,
      actor,
      employeeDate: !machine && keys.has("employee:read") ? businessDate : null,
      now: now.getTime(),
      guards,
      requireIntent: async (details: Record<string, unknown>) => {
        if (!props.archived || machine || !props.target.appId) {
          throw new UnavailableError("", "collection_unavailable")
        }

        const event = SystemAuditEventValue.create(this.c.var.uuid(), {
          actorAccountId: props.authentication.accountId,
          action: "apps.intent",
          targetType: "app",
          targetId: props.target.appId,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission: props.permission, actor }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({
            request_id: props.requestId,
            operation: props.target.action,
            ...details,
            command_digest: await this.digestOf(props.target),
          }),
          occurredAt: now,
        })

        if (event instanceof Error) {
          throw new UnavailableError("", "collection_unavailable")
        }

        try {
          const receiptGuard = await archive.confirmIntent(event, guards, props.flushArchive)

          guards.push(receiptGuard)
          intentId = event.eventId
        } catch {
          throw new UnavailableError("", "collection_unavailable")
        }
      },
      permissions: keys,
      tokenVersion: props.authentication.tokenVersion,
      async canReferenceEmployees(ids: readonly string[]) {
        const others = ids.filter((id) => id !== actor.employeeId)

        if (!others.length) {
          return true
        }

        if (machine || !keys.has("employee:read") || !actor.canManage) {
          return false
        }

        const entries = await directory.findForEmployeeIds(
          others.map((id) => WorkforceIdValue.restoreOpaque("employee", id)),
        )

        if (entries instanceof Error) {
          throw new UnavailableError("", "collection_unavailable")
        }

        return (
          entries.length === others.length &&
          entries.every((entry) => entry.employment?.status === "ACTIVE")
        )
      },
      auditRead: (targetId: string, view: string, metadata: Record<string, unknown>) => {
        const event = SystemAuditEventValue.create(this.c.var.uuid(), {
          actorAccountId: props.authentication.accountId,
          action: "apps." + view,
          targetType: "app",
          targetId,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission: props.permission, actor }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({
            ...metadata,
            intent_id: intentId,
            request_id: props.requestId,
          }),
          occurredAt: now,
        })

        if (event instanceof Error) {
          throw new UnavailableError("", "collection_unavailable")
        }

        return archive.prepare(event)
      },
      audit: (change: AppChangeEntity) => {
        const event = SystemAuditEventValue.create(this.c.var.uuid(), {
          actorAccountId: props.authentication.accountId,
          action: "apps." + change.action,
          targetType: "app",
          targetId: change.definition.id,
          outcome: "succeeded",
          reasonCode: null,
          authorizationJson: JSON.stringify({ permission: props.permission, actor }),
          beforeJson: null,
          afterJson: null,
          metadataJson: JSON.stringify({
            sequence: change.sequence,
            intent_id: intentId,
            command_id: change.commandId,
            request_id: props.requestId,
          }),
          occurredAt: now,
        })

        if (event instanceof Error) {
          throw new UnavailableError("", "collection_unavailable")
        }

        return archive.prepare(event)
      },
    }
  }

  /** 意図の記録と後の操作を結び付ける、対象の要約値。 */
  private async digestOf(target: Props["target"]): Promise<string> {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(target)),
    )

    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
  }
}
