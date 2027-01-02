import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { CompanyTodayAdapter } from "@open-base/core/company/revision/infrastructure/adapters/company-today.adapter"
import { CompanyChangeConsistencyAdapter } from "@open-base/core/company/revision/infrastructure/adapters/company-change-consistency.adapter"
import { CompareCompanyResourcePersistenceService } from "@open-base/core/company/revision/domain/services/compare-company-resource-persistence.service"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import type {
  CompanyConflictError,
  CompanyResourceValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { and, eq, sql } from "drizzle-orm"
import {
  companyOrganizations,
  companyCommandReceipts,
  companyResourceRevisions,
  companyResourceHeads,
} from "@open-base/core/database/schema/company/revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"

type CompanyResourceStatements = Readonly<{
  fingerprint: string
  statements: ReadonlyArray<D1PreparedStatement>
  commit: D1PreparedStatement
}>

/** 台帳更新と人事発令で共有する、版・履歴・再送記録のtransaction部品。 */
export class CompanyResourceJournal {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 同じ変更かを見分ける値。確かめた会社版と操作者は入れない。版を読み直して送り直した同じ変更にも、最初の結果を
   * 返せる。
   */
  async fingerprint(change: CompanyChangeValue): Promise<string | Error> {
    const canonical = CanonicalSystemJsonValue.create({
      reason: change.reason,
      evidence: change.evidenceReferences,
      corrections: change.corrections,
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
    })

    return canonical instanceof Error
      ? canonical
      : (await ProposalDigestValue.create(canonical)).value
  }

  /**
   * 触れた記録の整合を確かめ、台帳に書く文と、今日の表を台帳に合わせる文を作る。どの入口も台帳へはこの文でしか
   * 書けないので、確かめも今日の表の更新も飛ばせない。
   * 一つのバッチで複数の変更を続けて書くときは、先に書く変更を `earlier` に渡す。
   */
  async prepare(
    change: CompanyChangeValue,
    earlier: ReadonlyArray<CompanyChangeValue> = [],
  ): Promise<
    CompanyResourceStatements | CompanyResourceValidationError | CompanyConflictError | Error
  > {
    if (!CompanyChangeValue.isValid(change)) {
      return new Error("Invalid company change")
    }

    const d1 = this.c.env.DB

    if (d1 === undefined) {
      return new Error("D1 statement preparation is unavailable")
    }

    const businessDate = new ResolveCompanyBusinessDateService().resolve({
      now: this.c.var.now().toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (businessDate instanceof Error) {
      return businessDate
    }

    const refused = await new CompanyChangeConsistencyAdapter(this.c).execute({ change, earlier })

    if (refused !== null) {
      return refused
    }

    const journal = await this.build(change)

    if (journal instanceof Error) {
      return journal
    }

    const prepare = (statement: BatchStatement) => toD1Statement(d1, statement)

    return {
      fingerprint: journal.fingerprint,
      statements: [
        ...journal.statements.map(prepare),
        // 今日の表は一つの会社だけを写し、会社を分ける列を持たない。
        ...(change.organizationId === CompanyOrganizationIdValue.DEFAULT
          ? new CompanyTodayAdapter(this.c).prepare({
              date: businessDate,
              touched: change.resources,
            })
          : []),
      ],
      commit: prepare(journal.commit),
    }
  }

  /** 会社の変更を監査に残す文。変えた記録、内容、理由は台帳が持つので、`commandId` で指し、種類と件数だけを添える。 */
  audit(change: CompanyChangeValue): ReadonlyArray<D1PreparedStatement> {
    return this.c.var.revisions.access.audit({
      targetType: "company",
      targetId: change.resources[0]?.organizationId ?? null,
      revision: change.expectedRevision + 1,
      action: "company.record.saved",
      metadata: {
        commandId: change.commandId,
        resourceTypes: [...new Set(change.resources.map((resource) => resource.type))],
        resourceCount: change.resources.length,
      },
    })
  }

  private async build(change: CompanyChangeValue) {
    const database = this.c.var.database
    const organizationId = change.resources[0]?.organizationId

    if (organizationId === undefined) {
      return new Error("empty Company command")
    }

    const commandFingerprint = await this.fingerprint(change)

    if (commandFingerprint instanceof Error) {
      return commandFingerprint
    }

    const organizationRevision = change.expectedRevision + 1
    const statements: BatchStatement[] = []

    if (change.expectedRevision === 0) {
      statements.push(
        database.insert(companyOrganizations).select(sql`
          SELECT ${organizationId}, NULL, 0, '', '', NULL, ${change.recordedAt}, ${change.recordedAt}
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
