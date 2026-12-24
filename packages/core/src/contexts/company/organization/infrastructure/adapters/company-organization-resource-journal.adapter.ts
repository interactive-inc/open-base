import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import type { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyUnavailableError,
  CompanyValidationError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationService } from "@open-base/core/company/organization/domain/services/company-organization.service"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { sql } from "drizzle-orm"
import { companyOrganizationResourceBindings } from "@open-base/core/database/schema/company/organization/resources"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 接続済みの組織への既存writeを公開履歴へ反映し、新設組織は接続済みの親から引き継ぐ。 */
export class CompanyOrganizationResourceJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async prepare(
    change: OrganizationWorkforceChangeEntity,
  ): Promise<ReadonlyArray<D1PreparedStatement> | CompanyOperationError> {
    // この経路は組織単位の期間だけを公開履歴へ写す。所属と責務を旧台帳だけへ保存させない。
    if (change.assignments.length > 0 || change.responsibilities.length > 0) {
      return new CompanyValidationError(
        "所属と責務の変更は組織変更または人事発令で記録してください",
        "invalid_change",
      )
    }

    if (change.unitPeriods.length === 0) {
      return []
    }

    try {
      const bindings = await toD1Statement(
        this.c.env.DB,
        sql`SELECT organization_unit_id FROM ${companyOrganizationResourceBindings} WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT}`,
      ).all<{ organization_unit_id: string }>()

      if (!bindings.success) {
        return new CompanyUnavailableError(
          "公開組織の接続台帳を参照できません",
          "organization_change_unavailable",
        )
      }

      const connected = new Set(bindings.results.map((binding) => binding.organization_unit_id))

      if (connected.size === 0) {
        return []
      }

      const newIds = new Set(change.organizationUnits.map((unit) => unit.id))

      for (const parentId of connected) {
        for (const period of change.unitPeriods) {
          if (
            newIds.has(period.organizationUnitId) &&
            period.parentOrganizationUnitId === parentId
          ) {
            connected.add(period.organizationUnitId)
          }
        }
      }

      const periods = change.unitPeriods.filter((period) =>
        connected.has(period.organizationUnitId),
      )

      if (periods.length === 0) {
        return []
      }

      const repository = new ReadCompanyResources(this.c)

      const current = await repository.findMany({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        types: ["organization-unit"],
      })

      if (!current.ok) {
        return new CompanyUnavailableError(
          "公開組織を参照できません",
          "organization_change_unavailable",
          { cause: current.cause },
        )
      }

      const command = CompanyChangeValue.create({
        commandId: `legacy-org:${change.operationId}`,
        expectedRevision: current.organizationRevision,
        actorAccountId: change.actorAccountId,
        reason: change.reason,
        recordedAt: change.recordedAt,
        resources: periods.map((period) => ({
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          type: "organization-unit",
          id: period.periodId,
          revision: period.revision,
          state: period.isVoid ? "void" : "active",
          effectiveFrom: period.startsOn,
          effectiveTo: period.endsOn,
          attributes: {
            organizationUnitId: period.organizationUnitId,
            code: period.code,
            officialName: period.officialName,
            kind: period.kind,
            parentOrganizationUnitId: period.parentOrganizationUnitId,
          },
        })),
      })

      if (command instanceof Error) {
        return new CompanyValidationError("公開組織の変更内容が不正です", "invalid_change", {
          cause: command,
        })
      }

      const reportingHistory = await repository.findReportingRelationHistory(
        CompanyOrganizationIdValue.DEFAULT,
        current.organizationRevision,
      )

      if (reportingHistory instanceof Error) {
        return new CompanyUnavailableError(
          "指揮命令の履歴を参照できません",
          "organization_change_unavailable",
          { cause: reportingHistory },
        )
      }

      const corrections = await repository.findCorrections(
        CompanyOrganizationIdValue.DEFAULT,
        current.organizationRevision,
      )

      if (corrections instanceof Error) {
        return new CompanyUnavailableError(
          "公開組織の訂正を参照できません",
          "organization_change_unavailable",
          { cause: corrections },
        )
      }

      // 組織単位だけを読み、組織単位だけを変えるので、任期と参照先は無い。
      const invalid = new CompanyOrganizationService().validate({
        currentResources: current.resources,
        change: command,
        reportingHistory,
        tenureHistory: [],
        references: [],
        corrections,
      })

      if (invalid !== null) {
        return new CompanyValidationError(
          "親組織の接続と公開組織の期間を確認してください",
          "invalid_change",
          { cause: invalid },
        )
      }

      const journal = await new CompanyResourceJournal(this.c).prepare(command)

      if (journal instanceof Error) {
        return new CompanyUnavailableError(
          "公開組織の変更を準備できません",
          "organization_change_unavailable",
          { cause: journal },
        )
      }

      return [
        ...journal.statements,
        ...[...newIds]
          .filter((id) => connected.has(id))
          .map((id) =>
            toD1Statement(
              this.c.env.DB,
              sql`INSERT INTO ${companyOrganizationResourceBindings}
        (organization_unit_id, organization_id, recorded_at) VALUES (${id}, ${CompanyOrganizationIdValue.DEFAULT}, ${change.recordedAt})`,
            ),
          ),
        journal.commit,
      ]
    } catch (cause) {
      return new CompanyUnavailableError(
        "公開組織の変更を準備できません",
        "organization_change_unavailable",
        { cause },
      )
    }
  }
}
