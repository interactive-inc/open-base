import type { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyAccountProfiles,
  companyExternalIdentityImports,
  companyExternalIdentitySources,
} from "@open-base/core/database/schema/company/profile/profiles"
import {
  CompanyConflictError,
  CompanyResourceValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { sql } from "drizzle-orm"
import { journalChanges } from "@open-base/core/database/statements/company/revision"
import { ReadSystemPrincipal } from "@open-base/core/system/identity/interface/queries/read-system-principal"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import { SystemProvisionedIdentities } from "@open-base/core/system/identity/interface/queries/system-provisioned-identities"
import { ReadSystemIdentityByEmail } from "@open-base/core/system/identity/interface/queries/read-system-identity-by-email"
import { ReadSystemRoles } from "@open-base/core/system/authorization/interface/queries/read-system-roles"
import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { AuthorizeMachineOperation } from "@open-base/core/system/authorization/interface/queries/authorize-machine-operation"
import { CheckActorAccountCoverage } from "@open-base/core/system/authorization/interface/queries/check-actor-account-coverage"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { BuildIdentityAttachment } from "@open-base/core/system/attachment/interface/operations/build-identity-attachment"
import { AuthorizeIdentityAttachment } from "@open-base/core/system/attachment/interface/queries/authorize-identity-attachment"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CompanyWorkforceResourceProjection } from "@open-base/core/company/workforce/interface/operations/company-workforce-resource-projection"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import type { ExternalIdentityImportEntity } from "@open-base/core/company/profile/domain/entities/external-identity-import.entity"
import { CompanyAccountResourceProjection } from "@open-base/core/company/profile/interface/operations/company-account-resource-projection"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { type SystemMachineOperationActor } from "@open-base/core/system/authorization/domain/values/system-machine-operation-actor.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { z } from "zod"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const organizationId = CompanyOrganizationIdValue.DEFAULT
const summarySchema = z
  .object({
    created: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
  })
  .strict()
type Summary = z.output<typeof summarySchema>
type Failure =
  | Readonly<{ kind: "conflict"; reason: string }>
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; reason: string }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>
type ExternalIdentityImportResult =
  | Failure
  | Readonly<{
      kind: "applied"
      summary: Summary
      organizationRevision: number
      replayed: boolean
    }>
type PreparedItem = Readonly<{
  kind: "prepared"
  outcome: "created" | "updated" | "skipped"
  newAccountEmail?: string
  resources: ReadonlyArray<CompanyResourceDraft>
  before: ReadonlyArray<D1PreparedStatement>
  after: ReadonlyArray<D1PreparedStatement>
}>
type ItemInput = Readonly<{
  input: ExternalIdentityImportEntity["identities"][number]
  command: ExternalIdentityImportEntity
  actor: SystemMachineOperationActor
  now: Date
  effectiveOn: CalendarDate
}>
type Source = Readonly<{ source_revision: number; source_digest: string; organization_id: string }>

/** 外部の版、Companyの版、System identity、公開人事正本、監査を一つの同期として確定する。 */
export class ExternalIdentityImportRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async apply(
    command: ExternalIdentityImportEntity,
    actor: SystemMachineOperationActor,
    now: Date,
  ): Promise<ExternalIdentityImportResult> {
    try {
      const effectiveOn = new ResolveCompanyBusinessDateService().resolve({
        now: now.toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

      if (effectiveOn instanceof Error) {
        return { kind: "unavailable", cause: effectiveOn }
      }

      const authorization = await new AuthorizeMachineOperation(this.c).prepare({
        actor,
        resource: { type: "system:identity_provider", id: "oidc" },
        permissions: ["account:manage", "employee:write", "iam:write"],
        now,
      })

      if (authorization instanceof Error) {
        return { kind: "unavailable", cause: authorization }
      }

      if (authorization === "forbidden") {
        return { kind: "forbidden" }
      }

      const fingerprint = await command.fingerprint(actor.accountId)

      if (fingerprint instanceof Error) {
        return { kind: "unavailable", cause: fingerprint }
      }

      const replay = await this.replay(command.commandId, fingerprint)

      if (replay !== null) {
        return replay
      }

      // 同じ命令の同時送信は、最初の照会の後に他方が確定して版や対象が変わることがある。
      // 競合として返す前に受領を照会し直し、確定済みなら保存済みの結果を返す。
      if ((await this.revision()) !== command.expectedRevision) {
        return (
          (await this.replay(command.commandId, fingerprint)) ?? {
            kind: "conflict",
            reason: "organization_revision",
          }
        )
      }

      const prepared: PreparedItem[] = []

      for (const input of command.identities) {
        const item = await this.prepareItem({ input, command, actor, now, effectiveOn })

        if (item.kind !== "prepared") {
          return item.kind === "conflict"
            ? ((await this.replay(command.commandId, fingerprint)) ?? item)
            : item
        }

        prepared.push(item)
      }

      const newAccountEmails = prepared.flatMap((item) =>
        item.newAccountEmail === undefined ? [] : [item.newAccountEmail],
      )

      if (command.validateNewAccountEmails(newAccountEmails) instanceof Error) {
        return (
          (await this.replay(command.commandId, fingerprint)) ?? {
            kind: "conflict",
            reason: "explicit_account_link_required",
          }
        )
      }

      const resources = prepared.flatMap((item) => item.resources)
      const summary = { created: 0, updated: 0, skipped: 0 }

      for (const item of prepared) {
        summary[item.outcome] += 1
      }

      const statements: D1PreparedStatement[] = [
        ...authorization,
        ...prepared.flatMap((item) => item.before),
      ]

      const database = this.c.env.DB

      if (resources.length > 0) {
        const change = CompanyChangeValue.create({
          commandId: `external-identity:${command.commandId}`,
          expectedRevision: command.expectedRevision,
          actorAccountId: actor.accountId,
          reason: command.reason,
          recordedAt: now.getTime(),
          resources,
        })

        if (change instanceof Error) {
          return { kind: "invalid", reason: "resources" }
        }

        const journal = await new CompanyResourceJournal(this.c).prepare(change)

        if (journal instanceof CompanyConflictError) {
          return (
            (await this.replay(command.commandId, fingerprint)) ?? {
              kind: "conflict",
              reason: "organization_revision",
            }
          )
        }

        if (journal instanceof Error) {
          return journal instanceof CompanyResourceValidationError
            ? { kind: "invalid", reason: "resources" }
            : { kind: "unavailable", cause: journal }
        }

        const projection = await new CompanyWorkforceResourceProjection(this.c).prepare(
          change,
          journal.fingerprint,
        )

        if (projection instanceof Error) {
          return { kind: "unavailable", cause: projection }
        }

        const accounts = new CompanyAccountResourceProjection(this.c).prepare(change)

        if (accounts instanceof Error) {
          return { kind: "unavailable", cause: accounts }
        }

        statements.push(
          ...journal.statements,
          ...projection,
          ...accounts,
          ...prepared.flatMap((item) => item.after),
          ...authorization,
          journal.commit,
        )
      } else {
        statements.push(
          ...prepared.flatMap((item) => item.after),
          ...authorization,
          toD1Statement(
            database,
            journalChanges.advanceImportRevision({
              organizationId,
              updatedAt: now.getTime(),
              expectedRevision: command.expectedRevision,
            }),
          ),
        )
      }

      statements.push(
        toD1Statement(
          database,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
      )

      statements.push(
        toD1Statement(
          database,
          sql`INSERT INTO ${companyExternalIdentityImports}
        (organization_id, command_id, fingerprint, organization_revision, result_json, recorded_at,
          actor_account_id, machine_credential_id, reason, expected_revision)
        VALUES (${organizationId}, ${command.commandId}, ${fingerprint}, ${command.expectedRevision + 1}, ${JSON.stringify(summary)}, ${now.getTime()}, ${actor.accountId}, ${actor.credentialId}, ${command.reason}, ${command.expectedRevision})`,
        ),
      )

      try {
        const written = await database.batch(statements)

        if (written.length !== statements.length || written.some((part) => !part.success)) {
          return { kind: "unavailable", cause: new Error("external import batch failed") }
        }
      } catch (cause) {
        const concurrentReplay = await this.replay(command.commandId, fingerprint)

        if (concurrentReplay !== null) {
          return concurrentReplay
        }

        if ((await this.revision()) !== command.expectedRevision) {
          return { kind: "conflict", reason: "organization_revision" }
        }

        return { kind: "unavailable", cause }
      }

      return {
        kind: "applied",
        summary,
        organizationRevision: command.expectedRevision + 1,
        replayed: false,
      }
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }

  private async prepareItem(context: ItemInput): Promise<PreparedItem | Failure> {
    const identityAdapter = new SystemProvisionedIdentities(this.c)
    const current = await identityAdapter.find("oidc", context.input.subject)

    if (current instanceof Error) {
      return { kind: "unavailable", cause: current }
    }

    if (
      current !== null &&
      (current.accountStatus !== "active" ||
        current.activatedAt === null ||
        current.activatedAt > context.now.getTime() ||
        current.revokedAt !== null ||
        (current.principalKind !== null && current.principalKind !== "human"))
    ) {
      return { kind: "conflict", reason: "identity_inactive" }
    }

    if (
      current !== null &&
      context.input.accountId !== null &&
      context.input.accountId !== current.accountId
    ) {
      return { kind: "conflict", reason: "identity_owner" }
    }

    const canonical = CanonicalSystemJsonValue.create({
      subject: context.input.subject,
      email: context.input.email,
      name: context.input.name,
      accountId: context.input.accountId,
      initialRoleId: context.input.initialRoleId,
      newEmployee: context.input.newEmployee,
    })

    if (canonical instanceof Error) {
      return { kind: "invalid", reason: "identity" }
    }

    const digest = await ProposalDigestValue.create(canonical)

    const source =
      current === null
        ? null
        : await toD1Statement(
            this.c.env.DB,
            sql`SELECT source_revision, source_digest, organization_id FROM ${companyExternalIdentitySources} WHERE identity_id = ${current.identityId}`,
          ).first<Source>()

    if (source !== null && source.organization_id !== organizationId) {
      return { kind: "forbidden" }
    }

    if (source !== null && context.input.sourceRevision <= source.source_revision) {
      if (
        context.input.sourceRevision === source.source_revision &&
        digest.value === source.source_digest
      ) {
        return { kind: "prepared", outcome: "skipped", resources: [], before: [], after: [] }
      }

      return { kind: "conflict", reason: "source_revision" }
    }

    if (current === null && context.input.accountId === null) {
      return this.prepareNew(context, digest.value)
    }

    const accountId = current?.accountId ?? context.input.accountId

    if (accountId === null) {
      return { kind: "invalid", reason: "account" }
    }

    const account = await new SystemAccountDirectory(this.c).find(accountId)

    if (account instanceof Error) {
      return { kind: "unavailable", cause: account }
    }

    if (account === null || account.status !== "active") {
      return { kind: "conflict", reason: "account_inactive" }
    }

    const principal = await new ReadSystemPrincipal(this.c).execute({ accountId })

    if (principal instanceof Error) {
      return { kind: "unavailable", cause: principal }
    }

    if (principal !== null && principal.kind !== "human") {
      return { kind: "forbidden" }
    }

    // 足したログイン方法で対象の権限を得られるので、実行者が覆えない権限を持つAccountには足させない。
    // 新しいAccountへ付けるroleを実行者の権限内に限る規則と対称にし、保存のbatchでも確かめ直す。
    const coverage = new CheckActorAccountCoverage(this.c)

    if (current === null) {
      const covered = await coverage.check(context.actor.accountId, accountId)

      if (covered instanceof Error) {
        return { kind: "unavailable", cause: covered }
      }

      if (!covered) {
        return { kind: "forbidden" }
      }
    }

    const links = await new ReadCompanyAccountEmployeeLinks({
      ...this.c,
      var: { ...this.c.var, now: () => context.now },
    }).findMany({ accountIds: [accountId] })

    if (links instanceof Error) {
      return { kind: "unavailable", cause: links }
    }

    const currentLink = links[0]

    if (currentLink === undefined) {
      return { kind: "conflict", reason: "unbound_workforce" }
    }

    const link = await toD1Statement(
      this.c.env.DB,
      sql`SELECT resource_id AS employee_id
      FROM company_workforce_resource_bindings
      WHERE resource_type = 'employee' AND employee_id = ${currentLink.employeeId} AND organization_id = ${organizationId}`,
    ).first<{ employee_id: string }>()

    if (link === null) {
      return { kind: "conflict", reason: "unbound_workforce" }
    }

    const repository = new ReadCompanyResources(this.c)

    const employees = await repository.findMany({
      organizationId,
      types: ["employee"],
      ids: [link.employee_id],
      effectiveOn: context.effectiveOn,
      organizationRevision: context.command.expectedRevision,
    })

    if (!employees.ok) {
      return { kind: "unavailable", cause: employees.cause }
    }

    const personId = employees.resources[0]?.readText("personId")

    if (personId === undefined || personId === null) {
      return { kind: "conflict", reason: "unbound_workforce" }
    }

    const people = await repository.findMany({
      organizationId,
      types: ["person"],
      ids: [personId],
      effectiveOn: context.effectiveOn,
      organizationRevision: context.command.expectedRevision,
    })

    if (!people.ok) {
      return { kind: "unavailable", cause: people.cause }
    }

    const person = people.resources[0]

    if (person === undefined) {
      return { kind: "conflict", reason: "person_period" }
    }

    const latestRevision = await toD1Statement(
      this.c.env.DB,
      sql`SELECT revision FROM company_resource_heads
      WHERE organization_id = ${organizationId} AND resource_type = 'person' AND resource_id = ${person.id}`,
    ).first<number>("revision")

    if (latestRevision === null) {
      return { kind: "conflict", reason: "person_period" }
    }

    if (current === null) {
      const authority = new AuthorizeIdentityAttachment(this.c)

      const canAttach = await authority.canAttach({
        actorAccountId: context.actor.accountId,
        accountId,
        now: context.now,
      })

      if (canAttach instanceof Error) {
        return { kind: "unavailable", cause: canAttach }
      }

      if (!canAttach) {
        return { kind: "forbidden" }
      }
    }

    const before: D1PreparedStatement[] = [
      identityAdapter.prepareTargetGuard(accountId, account.tokenVersion),
      ...(current === null ? [coverage.prepare(context.actor.accountId, accountId)] : []),
    ]

    const attachment =
      current === null
        ? new BuildIdentityAttachment(this.c).statements({
            actorAccountId: context.actor.accountId,
            accountId,
            provider: "oidc",
            subject: context.input.subject,
            email: context.input.email,
            now: context.now,
          })
        : null

    if (attachment instanceof Error) {
      return { kind: "unavailable", cause: attachment }
    }

    const identityId = current?.identityId ?? attachment?.identityId

    if (identityId === undefined) {
      return { kind: "invalid", reason: "identity" }
    }

    if (attachment !== null) {
      before.push(...attachment.statements)
    }

    if (current !== null) {
      before.push(
        ...identityAdapter.prepareUpdate({ current, email: context.input.email, now: context.now }),
      )
    }

    const resources: CompanyResourceDraft[] = []

    if (
      person.readText("officialName") !== context.input.name ||
      person.readNullableText("email") !== context.input.email
    ) {
      resources.push({
        organizationId,
        type: "person",
        id: person.id,
        revision: latestRevision + 1,
        state: "active",
        effectiveFrom: context.effectiveOn,
        effectiveTo: person.effectiveTo,
        attributes: {
          ...person.attributes,
          officialName: context.input.name,
          email: context.input.email,
        },
      })
    }

    const audit = this.audit(context, identityId, current?.email ?? null)

    if (audit instanceof Error) {
      return { kind: "unavailable", cause: audit }
    }

    return {
      kind: "prepared",
      outcome: current === null ? "created" : "updated",
      resources,
      before,
      after: [
        ...this.sourceStatements(
          identityId,
          context.input.sourceRevision,
          digest.value,
          source?.source_revision ?? null,
          context.now,
        ),
        ...audit,
      ],
    }
  }

  private async prepareNew(
    context: ItemInput,
    sourceDigest: string,
  ): Promise<PreparedItem | Failure> {
    if (context.input.newEmployee === null || context.input.initialRoleId === null) {
      return { kind: "invalid", reason: "employment_and_role_required" }
    }

    const existingEmail = await new ReadSystemIdentityByEmail(this.c).execute({
      email: context.input.email,
    })

    if (existingEmail instanceof Error) {
      return { kind: "unavailable", cause: existingEmail }
    }

    if (existingEmail !== null) {
      return { kind: "conflict", reason: "explicit_account_link_required" }
    }

    const roles = await new ReadSystemRoles(this.c).execute()

    if (roles instanceof Error) {
      return { kind: "unavailable", cause: roles }
    }

    const role = roles.find(
      (candidate) =>
        candidate.id === context.input.initialRoleId && candidate.resourceType === null,
    )

    if (role === undefined) {
      return { kind: "invalid", reason: "initial_role" }
    }

    const canGrant = await new SystemAccountProvisioning(this.c).canGrantInitialRole(
      context.actor.accountId,
      role,
      context.now,
    )

    if (canGrant instanceof Error) {
      return { kind: "unavailable", cause: canGrant }
    }

    if (!canGrant) {
      return { kind: "forbidden" }
    }

    const account = new SystemAccountProvisioning(this.c).prepare({
      actorAccountId: context.actor.accountId,
      provider: "oidc",
      subject: context.input.subject,
      email: context.input.email,
      passwordHash: null,
      roleId: role.id,
      now: context.now,
    })

    if (account instanceof Error) {
      return { kind: "unavailable", cause: account }
    }

    const employeeId = this.c.var.uuid()
    const employmentId = this.c.var.uuid()
    const personId = CompanyIdValue.derive("person", employeeId)
    const effectiveFrom = CalendarDateValue.restore(context.input.newEmployee.hireDate)

    const resources: CompanyResourceDraft[] = [
      {
        organizationId,
        type: "person",
        id: personId,
        revision: 1,
        state: "active",
        effectiveFrom,
        effectiveTo: null,
        attributes: { officialName: context.input.name, email: context.input.email, phone: null },
      },
      {
        organizationId,
        type: "employee",
        id: employeeId,
        revision: 1,
        state: "active",
        effectiveFrom,
        effectiveTo: null,
        attributes: { personId, employeeCode: null },
      },
      {
        organizationId,
        type: "employment",
        id: employmentId,
        revision: 1,
        state: "active",
        effectiveFrom,
        effectiveTo: null,
        attributes: {
          employeeId,
          employmentType: context.input.newEmployee.employmentType,
          status: "ACTIVE",
        },
      },
      {
        organizationId,
        type: "account-employee-link",
        id: CompanyIdValue.derive("account-link", employeeId),
        revision: 1,
        state: "active",
        effectiveFrom: context.effectiveOn < effectiveFrom ? effectiveFrom : context.effectiveOn,
        effectiveTo: null,
        attributes: { accountId: account.accountId, employeeId },
      },
    ]

    const audit = this.audit(context, account.identityId, null)

    if (audit instanceof Error) {
      return { kind: "unavailable", cause: audit }
    }

    return {
      kind: "prepared",
      outcome: "created",
      resources,
      newAccountEmail: context.input.email,
      before: [account.accountStatement, ...account.identityStatements],
      after: [
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${companyAccountProfiles}
          (organization_id, account_id, display_name, created_at, updated_at) VALUES (${organizationId}, ${account.accountId}, ${context.input.name}, ${context.now.getTime()}, ${context.now.getTime()})`,
        ),
        ...this.sourceStatements(
          account.identityId,
          context.input.sourceRevision,
          sourceDigest,
          null,
          context.now,
        ),
        ...audit,
      ],
    }
  }

  private sourceStatements(
    identityId: IdentityIdValue["value"],
    revision: number,
    digest: string,
    previous: number | null,
    now: Date,
  ): ReadonlyArray<D1PreparedStatement> {
    return [
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${companyExternalIdentitySources}
      (identity_id, organization_id, source_revision, source_digest, updated_at) VALUES (${identityId}, ${organizationId}, ${revision}, ${digest}, ${now.getTime()})
      ON CONFLICT(identity_id) DO UPDATE SET source_revision = excluded.source_revision,
        source_digest = excluded.source_digest, updated_at = excluded.updated_at
      WHERE company_external_identity_sources.source_revision = ${previous} AND company_external_identity_sources.organization_id = ${organizationId}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
    ]
  }

  private audit(
    context: ItemInput,
    identityId: IdentityIdValue["value"],
    previousEmail: string | null,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    const event = SystemAuditEventValue.create(this.c.var.uuid(), {
      actorAccountId: context.actor.accountId,
      action: "company.external_identity.imported",
      targetType: "system:identity",
      targetId: identityId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: JSON.stringify({ email: previousEmail }),
      afterJson: JSON.stringify({ email: context.input.email, name: context.input.name }),
      metadataJson: JSON.stringify({
        command_id: context.command.commandId,
        source_revision: context.input.sourceRevision,
        machine_credential_id: context.actor.credentialId,
        reason: context.command.reason,
      }),
      occurredAt: context.now,
    })

    return event instanceof Error ? event : new SystemAuditWriter(this.c).prepareAppend(event)
  }

  private async revision(): Promise<number | null> {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT revision FROM company_organizations WHERE id = ${organizationId}`,
    ).first<number>("revision")
  }

  private async replay(
    commandId: string,
    fingerprint: string,
  ): Promise<ExternalIdentityImportResult | null> {
    const receipt = await toD1Statement(
      this.c.env.DB,
      sql`SELECT fingerprint, organization_revision, result_json FROM ${companyExternalIdentityImports} WHERE organization_id = ${organizationId} AND command_id = ${commandId}`,
    ).first<{ fingerprint: string; organization_revision: number; result_json: string }>()

    if (receipt === null) {
      return null
    }

    if (receipt.fingerprint !== fingerprint) {
      return { kind: "conflict", reason: "command_id" }
    }

    return {
      kind: "applied",
      summary: summarySchema.parse(JSON.parse(receipt.result_json)),
      organizationRevision: receipt.organization_revision,
      replayed: true,
    }
  }
}
