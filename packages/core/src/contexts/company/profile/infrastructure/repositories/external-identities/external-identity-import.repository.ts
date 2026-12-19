import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyAccountProfiles,
  companyExternalIdentityImports,
  companyExternalIdentitySources,
} from "@open-base/core/database/schema/company/profile/profiles"
import { sql } from "drizzle-orm"
import { journalChanges } from "@open-base/core/database/statements/company/revision/journal-changes"
import { openPrincipalDirectory } from "@open-base/core/system/identity/interface/operations/open-principal-directory"
import { openAccountDirectory } from "@open-base/core/system/identity/interface/operations/open-account-directory"
import { openSystemProvisionedIdentity } from "@open-base/core/system/identity/interface/operations/open-system-provisioned-identity"
import { openSystemIdentityByEmail } from "@open-base/core/system/identity/interface/operations/open-system-identity-by-email"
import { openRoleDirectory } from "@open-base/core/system/authorization/interface/operations/open-role-directory"
import { openSystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/open-system-account-provisioning"
import { openMachineAuthorization } from "@open-base/core/system/authorization/interface/operations/open-machine-authorization"
import { openSystemActorAccountCoverage } from "@open-base/core/system/authorization/interface/operations/open-system-actor-account-coverage"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { openSystemIdentityAttachment } from "@open-base/core/system/attachment/interface/operations/open-system-identity-attachment"
import { openCompanyResources } from "@open-base/core/company/revision/interface/operations/open-company-resources"
import { openCompanyWorkforceResourceProjection } from "@open-base/core/company/workforce/interface/operations/open-company-workforce-resource-projection"
import { openCompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/open-company-resource-journal"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { deterministicCompanyId } from "@open-base/core/company/kernel/domain/definitions/deterministic-company-id.definition"
import { CompanyAccountEmployeeLinksReadAdapter } from "@open-base/core/company/profile/infrastructure/adapters/workforce/company-account-employee-links-read.adapter"
import type {
  ExternalIdentityImportEntity,
  ExternalIdentityImportItem,
} from "@open-base/core/company/profile/domain/entities/external-identity-import.entity"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { restoreCalendarDate } from "@open-base/core/company/kernel/domain/definitions/restore-calendar-date.definition"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { type SystemMachineOperationActor } from "@open-base/core/system/authorization/interface/ports/machine-actor"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import type { IdentityId } from "@open-base/core/system/identity/domain/schemas/identity/identity-id.schema"
import { drizzle } from "drizzle-orm/d1"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

const organizationId = COMPANY_DEFAULT_ORGANIZATION_ID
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
export type ExternalIdentityImportResult =
  | Failure
  | Readonly<{
      kind: "applied"
      summary: Summary
      organizationRevision: number
      replayed: boolean
    }>
type Context = Readonly<{ env: Readonly<{ DB: D1Database; COMPANY_TIME_ZONE?: string }> }>
type PreparedItem = Readonly<{
  kind: "prepared"
  outcome: "created" | "updated" | "skipped"
  newAccountEmail?: string
  resources: ReadonlyArray<ResourceRevisionInput>
  before: ReadonlyArray<D1PreparedStatement>
  after: ReadonlyArray<D1PreparedStatement>
}>
type ItemContext = Readonly<{
  input: ExternalIdentityImportItem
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
      const effectiveOn = resolveCompanyBusinessDate({
        now: now.toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })
      if (effectiveOn instanceof Error) return { kind: "unavailable", cause: effectiveOn }
      const authorization = await openMachineAuthorization(this.c).prepare({
        actor,
        resource: { type: "system:identity_provider", id: "oidc" },
        permissions: ["account:manage", "employee:write", "iam:write"],
        now,
      })
      if (authorization instanceof Error) return { kind: "unavailable", cause: authorization }
      if (authorization === "forbidden") return { kind: "forbidden" }
      const fingerprint = await command.fingerprint(actor.accountId)
      if (fingerprint instanceof Error) return { kind: "unavailable", cause: fingerprint }
      const replay = await this.replay(command.props.commandId, fingerprint)
      if (replay !== null) return replay
      // 同じ命令の同時送信は、最初の照会の後に他方が確定して版や対象が変わることがある。
      // 競合として返す前に受領を照会し直し、確定済みなら保存済みの結果を返す。
      if ((await this.revision()) !== command.props.expectedRevision)
        return (
          (await this.replay(command.props.commandId, fingerprint)) ?? {
            kind: "conflict",
            reason: "organization_revision",
          }
        )
      const prepared: PreparedItem[] = []
      for (const input of command.props.identities) {
        const item = await this.prepareItem({ input, command, actor, now, effectiveOn })
        if (item.kind !== "prepared")
          return item.kind === "conflict"
            ? ((await this.replay(command.props.commandId, fingerprint)) ?? item)
            : item
        prepared.push(item)
      }
      const newAccountEmails = prepared.flatMap((item) =>
        item.newAccountEmail === undefined ? [] : [item.newAccountEmail],
      )
      if (command.validateNewAccountEmails(newAccountEmails) instanceof Error)
        return (
          (await this.replay(command.props.commandId, fingerprint)) ?? {
            kind: "conflict",
            reason: "explicit_account_link_required",
          }
        )
      const resources = prepared.flatMap((item) => item.resources)
      const summary = { created: 0, updated: 0, skipped: 0 }
      for (const item of prepared) summary[item.outcome] += 1
      const statements: D1PreparedStatement[] = [
        ...authorization,
        ...prepared.flatMap((item) => item.before),
      ]
      const database = this.c.env.DB
      if (resources.length > 0) {
        const change = CompanyChangeValue.create({
          commandId: `external-identity:${command.props.commandId}`,
          expectedRevision: command.props.expectedRevision,
          actorAccountId: actor.accountId,
          reason: command.props.reason,
          recordedAt: now.getTime(),
          resources,
        })
        if (change instanceof Error) return { kind: "invalid", reason: "resources" }
        const journal = await openCompanyResourceJournal({
          database: drizzle(database),
          d1: database,
        }).prepare(change)
        if (journal instanceof Error) return { kind: "unavailable", cause: journal }
        const projection = await openCompanyWorkforceResourceProjection(database).prepare(
          change,
          journal.fingerprint,
        )
        if (projection instanceof Error) return { kind: "unavailable", cause: projection }
        statements.push(
          ...journal.statements,
          ...projection,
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
              expectedRevision: command.props.expectedRevision,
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
        VALUES (${organizationId}, ${command.props.commandId}, ${fingerprint}, ${command.props.expectedRevision + 1}, ${JSON.stringify(summary)}, ${now.getTime()}, ${actor.accountId}, ${actor.credentialId}, ${command.props.reason}, ${command.props.expectedRevision})`,
        ),
      )
      try {
        const written = await database.batch(statements)
        if (written.length !== statements.length || written.some((part) => !part.success))
          return { kind: "unavailable", cause: new Error("external import batch failed") }
      } catch (cause) {
        const concurrentReplay = await this.replay(command.props.commandId, fingerprint)
        if (concurrentReplay !== null) return concurrentReplay
        if ((await this.revision()) !== command.props.expectedRevision)
          return { kind: "conflict", reason: "organization_revision" }
        return { kind: "unavailable", cause }
      }
      return {
        kind: "applied",
        summary,
        organizationRevision: command.props.expectedRevision + 1,
        replayed: false,
      }
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }

  private async prepareItem(context: ItemContext): Promise<PreparedItem | Failure> {
    const input = context.input
    const identityAdapter = openSystemProvisionedIdentity(this.c)
    const current = await identityAdapter.find("oidc", input.subject)
    if (current instanceof Error) return { kind: "unavailable", cause: current }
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
    if (current !== null && input.accountId !== null && input.accountId !== current.accountId)
      return { kind: "conflict", reason: "identity_owner" }
    const canonical = CanonicalSystemJsonValue.create({
      subject: input.subject,
      email: input.email,
      name: input.name,
      accountId: input.accountId,
      initialRoleId: input.initialRoleId,
      newEmployee: input.newEmployee,
    })
    if (canonical instanceof Error) return { kind: "invalid", reason: "identity" }
    const digest = await ProposalDigestValue.create(canonical)
    if (digest instanceof Error) return { kind: "unavailable", cause: digest }
    const source =
      current === null
        ? null
        : await toD1Statement(
            this.c.env.DB,
            sql`SELECT source_revision, source_digest, organization_id FROM ${companyExternalIdentitySources} WHERE identity_id = ${current.identityId}`,
          ).first<Source>()
    if (source !== null && source.organization_id !== organizationId) return { kind: "forbidden" }
    if (source !== null && input.sourceRevision <= source.source_revision) {
      if (
        input.sourceRevision === source.source_revision &&
        digest.toString() === source.source_digest
      ) {
        return { kind: "prepared", outcome: "skipped", resources: [], before: [], after: [] }
      }
      return { kind: "conflict", reason: "source_revision" }
    }
    if (current === null && input.accountId === null)
      return this.prepareNew(context, digest.toString())

    const accountId = current?.accountId ?? input.accountId
    if (accountId === null) return { kind: "invalid", reason: "account" }
    const account = await openAccountDirectory({ database: this.c.env.DB }).find(accountId)
    if (account instanceof Error) return { kind: "unavailable", cause: account }
    if (account === null || account.status !== "active")
      return { kind: "conflict", reason: "account_inactive" }
    const principal = await openPrincipalDirectory(this.c).find({ accountId })
    if (principal instanceof Error) return { kind: "unavailable", cause: principal }
    if (principal !== null && principal.kind !== "human") return { kind: "forbidden" }
    // 足したログイン方法で対象の権限を得られるので、実行者が覆えない権限を持つAccountには足させない。
    // 新しいAccountへ付けるroleを実行者の権限内に限る規則と対称にし、保存のbatchでも確かめ直す。
    const coverage = openSystemActorAccountCoverage({ database: this.c.env.DB })
    if (current === null) {
      const covered = await coverage.check(context.actor.accountId, accountId)
      if (covered instanceof Error) return { kind: "unavailable", cause: covered }
      if (!covered) return { kind: "forbidden" }
    }
    const links = await new CompanyAccountEmployeeLinksReadAdapter({
      env: { ...this.c.env, NOW: context.now.toISOString() },
    }).findMany({ accountIds: [accountId] })
    if (links instanceof Error) return { kind: "unavailable", cause: links }
    const currentLink = links[0]
    if (currentLink === undefined) return { kind: "conflict", reason: "unbound_workforce" }
    const link = await toD1Statement(
      this.c.env.DB,
      sql`SELECT resource_id AS employee_id
      FROM company_workforce_resource_bindings
      WHERE resource_type = 'employee' AND employee_id = ${currentLink.employeeId} AND organization_id = ${organizationId}`,
    ).first<{ employee_id: string }>()
    if (link === null) return { kind: "conflict", reason: "unbound_workforce" }
    const repository = openCompanyResources({ database: this.c.env.DB })
    const employees = await repository.findMany({
      organizationId,
      types: ["employee"],
      ids: [link.employee_id],
      effectiveOn: context.effectiveOn,
      organizationRevision: context.command.props.expectedRevision,
    })
    if (!employees.ok) return { kind: "unavailable", cause: employees.cause }
    const personId = employees.resources[0]?.readText("personId")
    if (personId === undefined || personId === null)
      return { kind: "conflict", reason: "unbound_workforce" }
    const people = await repository.findMany({
      organizationId,
      types: ["person"],
      ids: [personId],
      effectiveOn: context.effectiveOn,
      organizationRevision: context.command.props.expectedRevision,
    })
    if (!people.ok) return { kind: "unavailable", cause: people.cause }
    const person = people.resources[0]
    if (person === undefined) return { kind: "conflict", reason: "person_period" }
    const latestRevision = await toD1Statement(
      this.c.env.DB,
      sql`SELECT revision FROM company_resource_heads
      WHERE organization_id = ${organizationId} AND resource_type = 'person' AND resource_id = ${person.id}`,
    ).first<number>("revision")
    if (latestRevision === null) return { kind: "conflict", reason: "person_period" }
    const attachmentAdapter = openSystemIdentityAttachment(this.c)
    if (current === null) {
      const canAttach = await attachmentAdapter.canAttach({
        actorAccountId: context.actor.accountId,
        accountId,
        now: context.now,
      })
      if (canAttach instanceof Error) return { kind: "unavailable", cause: canAttach }
      if (!canAttach) return { kind: "forbidden" }
    }
    const before: D1PreparedStatement[] = [
      identityAdapter.prepareTargetGuard(accountId, account.tokenVersion),
      ...(current === null ? [coverage.prepare(context.actor.accountId, accountId)] : []),
    ]
    const attachment =
      current === null
        ? attachmentAdapter.prepare({
            actorAccountId: context.actor.accountId,
            accountId,
            provider: "oidc",
            subject: input.subject,
            email: input.email,
            now: context.now,
          })
        : null
    if (attachment instanceof Error) return { kind: "unavailable", cause: attachment }
    const identityId = current?.identityId ?? attachment?.identityId
    if (identityId === undefined) return { kind: "invalid", reason: "identity" }
    if (attachment !== null) before.push(...attachment.statements)
    if (current !== null)
      before.push(
        ...identityAdapter.prepareUpdate({ current, email: input.email, now: context.now }),
      )
    const resources: ResourceRevisionInput[] = []
    if (
      person.readText("officialName") !== input.name ||
      person.readNullableText("email") !== input.email
    ) {
      resources.push({
        organizationId,
        type: "person",
        id: person.id,
        revision: latestRevision + 1,
        state: "active",
        effectiveFrom: context.effectiveOn,
        effectiveTo: person.effectiveTo,
        attributes: { ...person.attributes, officialName: input.name, email: input.email },
      })
    }
    const audit = this.audit(context, identityId, current?.email ?? null)
    if (audit instanceof Error) return { kind: "unavailable", cause: audit }
    return {
      kind: "prepared",
      outcome: current === null ? "created" : "updated",
      resources,
      before,
      after: [
        ...this.sourceStatements(
          identityId,
          input.sourceRevision,
          digest.toString(),
          source?.source_revision ?? null,
          context.now,
        ),
        ...audit,
      ],
    }
  }

  private async prepareNew(
    context: ItemContext,
    sourceDigest: string,
  ): Promise<PreparedItem | Failure> {
    const input = context.input
    if (input.newEmployee === null || input.initialRoleId === null)
      return { kind: "invalid", reason: "employment_and_role_required" }
    const existingEmail = await openSystemIdentityByEmail(this.c).execute(input.email)
    if (existingEmail instanceof Error) return { kind: "unavailable", cause: existingEmail }
    if (existingEmail !== null)
      return { kind: "conflict", reason: "explicit_account_link_required" }
    const roles = await openRoleDirectory(this.c).findMany()
    if (roles instanceof Error) return { kind: "unavailable", cause: roles }
    const role = roles.find(
      (candidate) => candidate.id === input.initialRoleId && candidate.resourceType === null,
    )
    if (role === undefined) return { kind: "invalid", reason: "initial_role" }
    const canGrant = await openSystemAccountProvisioning(this.c).canGrantInitialRole(
      context.actor.accountId,
      role,
      context.now,
    )
    if (canGrant instanceof Error) return { kind: "unavailable", cause: canGrant }
    if (!canGrant) return { kind: "forbidden" }
    const account = openSystemAccountProvisioning(this.c).prepare({
      actorAccountId: context.actor.accountId,
      provider: "oidc",
      subject: input.subject,
      email: input.email,
      passwordHash: null,
      roleId: role.id,
      now: context.now,
    })
    if (account instanceof Error) return { kind: "unavailable", cause: account }
    const employeeId = crypto.randomUUID()
    const employmentId = crypto.randomUUID()
    const personId = deterministicCompanyId("person", employeeId)
    const effectiveFrom = restoreCalendarDate(input.newEmployee.hireDate)
    const resources: ResourceRevisionInput[] = [
      {
        organizationId,
        type: "person",
        id: personId,
        revision: 1,
        state: "active",
        effectiveFrom,
        effectiveTo: null,
        attributes: { officialName: input.name, email: input.email, phone: null },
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
          employmentType: input.newEmployee.employmentType,
          status: "ACTIVE",
        },
      },
      {
        organizationId,
        type: "account-employee-link",
        id: deterministicCompanyId("account-link", employeeId),
        revision: 1,
        state: "active",
        effectiveFrom: context.effectiveOn < effectiveFrom ? effectiveFrom : context.effectiveOn,
        effectiveTo: null,
        attributes: { accountId: account.accountId, employeeId },
      },
    ]
    const audit = this.audit(context, account.identityId, null)
    if (audit instanceof Error) return { kind: "unavailable", cause: audit }
    return {
      kind: "prepared",
      outcome: "created",
      resources,
      newAccountEmail: input.email,
      before: [account.accountStatement, ...account.identityStatements],
      after: [
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${companyAccountProfiles}
          (organization_id, account_id, display_name, created_at, updated_at) VALUES (${organizationId}, ${account.accountId}, ${input.name}, ${context.now.getTime()}, ${context.now.getTime()})`,
        ),
        ...this.sourceStatements(
          account.identityId,
          input.sourceRevision,
          sourceDigest,
          null,
          context.now,
        ),
        ...audit,
      ],
    }
  }

  private sourceStatements(
    identityId: IdentityId,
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
    context: ItemContext,
    identityId: IdentityId,
    previousEmail: string | null,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    const event = createAuditEvent({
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
        command_id: context.command.props.commandId,
        source_revision: context.input.sourceRevision,
        machine_credential_id: context.actor.credentialId,
        reason: context.command.props.reason,
      }),
      occurredAt: context.now,
    })
    return event instanceof Error ? event : openAuditWriter(this.c).prepareAppend(event)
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
    if (receipt === null) return null
    if (receipt.fingerprint !== fingerprint) return { kind: "conflict", reason: "command_id" }
    return {
      kind: "applied",
      summary: summarySchema.parse(JSON.parse(receipt.result_json)),
      organizationRevision: receipt.organization_revision,
      replayed: true,
    }
  }
}
