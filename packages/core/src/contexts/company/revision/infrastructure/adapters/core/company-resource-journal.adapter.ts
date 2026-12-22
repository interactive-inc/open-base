import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompareCompanyResourcePersistenceService } from "@open-base/core/company/revision/domain/services/compare-company-resource-persistence.service"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { and, eq, sql } from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"
import {
  companyOrganizations,
  companyCommandReceipts,
  companyResourceRevisions,
  companyResourceHeads,
} from "@open-base/core/database/schema/company/revision/journal"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export type PreparedCompanyResourceJournal = Readonly<{
  fingerprint: string
  statements: ReadonlyArray<D1PreparedStatement>
  commit: D1PreparedStatement
}>

type CompanyResourceJournalStatement = BatchItem<"sqlite"> & {
  toSQL(): { sql: string; params: unknown[] }
}

/** 台帳更新と人事発令で共有する、版・履歴・再送記録のtransaction部品。 */
export class CompanyResourceJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    change: CompanyChangeValue,
    atomicPayload?: unknown,
  ): Promise<PreparedCompanyResourceJournal | Error> {
    if (!CompanyChangeValue.isValid(change)) {
      return new Error("Invalid company change")
    }

    const d1 = this.c.env.DB

    if (d1 === undefined) {
      return new Error("D1 statement preparation is unavailable")
    }

    const journal = await this.build(change, atomicPayload)

    if (journal instanceof Error) {
      return journal
    }

    const prepare = (statement: CompanyResourceJournalStatement) => toD1Statement(d1, statement)

    return {
      fingerprint: journal.fingerprint,
      statements: journal.statements.map(prepare),
      commit: prepare(journal.commit),
    }
  }

  private async build(change: CompanyChangeValue, atomicPayload?: unknown) {
    const database = this.c.var.database
    const organizationId = change.resources[0]?.organizationId

    if (organizationId === undefined) {
      return new Error("empty Company command")
    }

    const commandPayload = {
      expectedRevision: change.expectedRevision,
      actorAccountId: change.actorAccountId,
      reason: change.reason,
      ...(change.evidenceReferences.length > 0
        ? { evidenceReferences: change.evidenceReferences }
        : {}),
      ...(change.corrections.length > 0 ? { corrections: change.corrections } : {}),
      resources: change.resources.map((resource) => ({
        organizationId: resource.organizationId,
        type: resource.type,
        id: resource.id,
        revision: resource.revision,
        state: resource.state,
        effectiveFrom: resource.effectiveFrom,
        effectiveTo: resource.effectiveTo,
        attributes: resource.attributes,
      })),
    }

    const canonical = CanonicalSystemJsonValue.create(
      atomicPayload === undefined ? commandPayload : { ...commandPayload, atomicPayload },
    )

    if (canonical instanceof Error) {
      return canonical
    }

    const digest = await ProposalDigestValue.create(canonical)

    if (digest instanceof Error) {
      return digest
    }

    const commandFingerprint = digest.toString()
    const organizationRevision = change.expectedRevision + 1
    const statements: CompanyResourceJournalStatement[] = []

    if (change.expectedRevision === 0) {
      statements.push(
        database.insert(companyOrganizations).select(sql`
          SELECT ${organizationId}, NULL, 0, '', '', ${change.recordedAt}, ${change.recordedAt}
          WHERE NOT EXISTS (SELECT 1 FROM company_organizations WHERE id = ${organizationId})
        `),
      )
    }

    statements.push(
      database.insert(companyCommandReceipts).values({
        organizationId,
        commandId: change.commandId,
        fingerprint: commandFingerprint,
        expectedRevision: change.expectedRevision,
        organizationRevision,
        recordedAt: change.recordedAt,
      }),
    )

    const groups = new Map<string, ResourceRevisionValue[]>()

    for (const resource of change.resources) {
      const key = `${resource.type}:${resource.id}`
      const versions = groups.get(key) ?? []

      versions.push(resource)
      groups.set(key, versions)
    }

    const ordering = new CompareCompanyResourcePersistenceService()

    const ordered = [...groups.values()]
      .toSorted((left, right) => {
        const firstLeft = left[0]
        const firstRight = right[0]

        if (firstLeft === undefined || firstRight === undefined) {
          return 0
        }

        return ordering.compare(firstLeft, firstRight)
      })
      .flatMap((versions) => versions.toSorted((left, right) => left.revision - right.revision))

    const corrections = new Map(
      change.corrections.map((correction) => [
        `${correction.type}\u0000${correction.id}\u0000${correction.revision}`,
        correction.correctsRevision,
      ]),
    )

    for (const resource of ordered) {
      const attributesJson = CanonicalSystemJsonValue.create(resource.attributes)

      if (attributesJson instanceof Error) {
        return attributesJson
      }

      const evidenceReferencesJson = CanonicalSystemJsonValue.create(change.evidenceReferences)

      if (evidenceReferencesJson instanceof Error) {
        return evidenceReferencesJson
      }

      const values = {
        organizationId: resource.organizationId,
        resourceType: resource.type,
        resourceId: resource.id,
        revision: resource.revision,
        organizationRevision,
        state: resource.state,
        effectiveFrom: resource.effectiveFrom,
        effectiveTo: resource.effectiveTo,
        attributesJson: attributesJson.toString(),
      }

      statements.push(
        database.insert(companyResourceRevisions).values({
          ...values,
          commandId: change.commandId,
          actorAccountId: change.actorAccountId,
          reason: change.reason,
          evidenceReferencesJson: evidenceReferencesJson.toString(),
          correctsRevision:
            corrections.get(`${resource.type}\u0000${resource.id}\u0000${resource.revision}`) ??
            null,
          recordedAt: change.recordedAt,
        }),
        database
          .insert(companyResourceHeads)
          .values({ ...values, updatedAt: change.recordedAt })
          .onConflictDoUpdate({
            target: [
              companyResourceHeads.organizationId,
              companyResourceHeads.resourceType,
              companyResourceHeads.resourceId,
            ],
            set: {
              revision: sql`excluded.revision`,
              organizationRevision: sql`excluded.organization_revision`,
              state: sql`excluded.state`,
              effectiveFrom: sql`excluded.effective_from`,
              effectiveTo: sql`excluded.effective_to`,
              attributesJson: sql`excluded.attributes_json`,
              updatedAt: sql`excluded.updated_at`,
            },
          }),
      )
    }

    return {
      fingerprint: commandFingerprint,
      statements,
      commit: database
        .update(companyOrganizations)
        .set({
          revision: organizationRevision,
          updatedAt: change.recordedAt,
        })
        .where(
          and(
            eq(companyOrganizations.id, organizationId),
            eq(companyOrganizations.revision, change.expectedRevision),
          ),
        ),
    }
  }
}
