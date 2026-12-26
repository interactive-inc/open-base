import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyLocaleValue } from "@open-base/core/company/kernel/domain/values/company-locale.value"
import { z } from "zod"
import { OrganizationProfileValue } from "@open-base/core/company/organization/domain/values/organization-profile.value"
import { OrganizationProfileVersionValue } from "@open-base/core/company/organization/domain/values/organization-profile-version.value"
import { type SQL, sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

const sourceSchema = z.object({
  organizationId: z.string(),
  organizationRevision: z.number().int().nonnegative(),
  legacyName: z.string(),
  legacyRepresentativeName: z.string(),
  legacyUpdatedAt: z.number(),
  profileCount: z.number().int().nonnegative(),
  resourceId: z.string().nullable(),
  resourceRevision: z.number().int().positive().nullable(),
  state: z.enum(["active", "void"]).nullable(),
  effectiveTo: z.string().date().nullable(),
  attributesJson: z.string().nullable(),
})
const attributesSchema = z
  .object({
    displayName: z.string().trim().min(1).max(2000),
    representativeName: z.string().trim().min(1).max(2000).optional(),
    locale: z.string(),
    timeZone: z.string(),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    address: z
      .strictObject({
        country: z.string().nullable(),
        postalCode: z.string().nullable(),
        region: z.string().nullable(),
        city: z.string().nullable(),
        lines: z.array(z.string()),
      })
      .optional(),
    phone: z.string().optional(),
  })
  .strict()
  .refine(
    (profile) =>
      new CompanyLocaleValue({ locale: profile.locale, timeZone: profile.timeZone }).isSupported,
  )

/** 接続後は公開履歴だけから会社情報を読み、接続前の情報を過去へ補わない。 */
export class D1OrganizationProfileAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async find(
    organizationId: string,
    effectiveOn: string,
  ): Promise<OrganizationProfileValue | null | Error> {
    if (!z.string().date().safeParse(effectiveOn).success) {
      return new Error("invalid company business date")
    }

    try {
      const sourceJson = await toD1Statement(
        this.c.env.DB,
        this.snapshotSql(organizationId, effectiveOn),
      ).first<string>("source_json")

      if (sourceJson === null) {
        return null
      }

      const source = sourceSchema.parse(JSON.parse(sourceJson))

      if (source.profileCount > 1) {
        return new Error("company profile identity is ambiguous")
      }

      const version = OrganizationProfileVersionValue.create({
        organizationId,
        organizationRevision: source.organizationRevision,
        resourceId: source.resourceId,
        resourceRevision: source.resourceRevision ?? 0,
        effectiveOn,
        effectiveTo: source.effectiveTo,
        sourceFingerprint: await toSha256Hex(sourceJson),
      })

      if (version instanceof Error) {
        return version
      }

      if (source.profileCount === 0) {
        if (source.legacyName === "") {
          return null
        }

        return OrganizationProfileValue.create({
          name: source.legacyName,
          representativeName: source.legacyRepresentativeName || null,
          locale: null,
          timeZone: null,
          fiscalYearStartMonth: null,
          address: null,
          phone: null,
          version,
          sourceJson,
        })
      }

      if (
        source.state !== "active" ||
        source.attributesJson === null ||
        (source.effectiveTo !== null && source.effectiveTo <= effectiveOn)
      ) {
        return null
      }

      const attributes = attributesSchema.parse(JSON.parse(source.attributesJson))

      return OrganizationProfileValue.create({
        name: attributes.displayName,
        representativeName: attributes.representativeName ?? null,
        locale: attributes.locale,
        timeZone: attributes.timeZone,
        fiscalYearStartMonth: attributes.fiscalYearStartMonth,
        address: attributes.address ?? null,
        phone: attributes.phone ?? null,
        version,
        sourceJson,
      })
    } catch (cause) {
      return new Error("company profile snapshot is unavailable", { cause })
    }
  }
  prepareGuard(profile: OrganizationProfileValue): D1PreparedStatement {
    const snapshot = this.snapshotSql(profile.version.organizationId, profile.version.effectiveOn)

    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN (${snapshot}) = ${profile.sourceJson} THEN 1 ELSE json_extract('', '$') END`,
    )
  }

  /**
   * 会社版、公開profileの有効な訂正、移行前の会社情報を一つのsnapshotに固定する。`+` は、会社の版の番号の索引で台帳の
   * 全ての版を読むのを避け、この会社情報の版だけを読ませる。
   */
  private snapshotSql(organizationId: string, effectiveOn: string): SQL {
    return sql`SELECT json_object(
    'organizationId', organization.id, 'organizationRevision', organization.revision,
    'legacyName', organization.name, 'legacyRepresentativeName', organization.representative_name,
    'legacyUpdatedAt', organization.updated_at,
    'profileCount', (SELECT count(*) FROM company_resource_heads WHERE organization_id = organization.id AND resource_type = 'company-profile'),
    'resourceId', head.resource_id, 'resourceRevision', head.revision,
    'state', effective.state, 'effectiveTo', effective.effective_to, 'attributesJson', effective.attributes_json
  ) AS source_json
  FROM company_organizations organization
  LEFT JOIN company_resource_heads head ON head.organization_id = organization.id AND head.resource_type = 'company-profile'
  LEFT JOIN company_resource_revisions effective ON effective.organization_id = organization.id
    AND effective.resource_type = 'company-profile' AND effective.resource_id = head.resource_id
    AND effective.revision = (SELECT resource.revision FROM company_resource_revisions resource
      WHERE resource.organization_id = organization.id AND resource.resource_type = 'company-profile'
        AND resource.resource_id = head.resource_id AND +resource.organization_revision <= organization.revision
        AND resource.effective_from <= ${effectiveOn}
        AND NOT EXISTS (SELECT 1 FROM company_resource_revisions newer
          WHERE newer.organization_id = resource.organization_id
            AND newer.resource_type = resource.resource_type AND newer.resource_id = resource.resource_id
            AND newer.effective_from = resource.effective_from AND newer.revision > resource.revision
            AND newer.organization_revision <= organization.revision)
        AND NOT (resource.state = 'void' AND resource.corrects_revision IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM company_resource_revisions correction
          WHERE correction.organization_id = resource.organization_id
            AND correction.resource_type = resource.resource_type AND correction.resource_id = resource.resource_id
            AND correction.corrects_revision = resource.revision
            AND correction.organization_revision <= organization.revision)
      ORDER BY resource.effective_from DESC, resource.revision DESC LIMIT 1)
  WHERE organization.id = ${organizationId}`
  }
}
