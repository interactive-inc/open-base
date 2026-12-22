import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { OrganizationProfileVersion } from "@open-base/core/company/organization/lib/organization-profile-version"
import { D1OrganizationProfileAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/d1-organization-profile.adapter"
import { lifecycleSha256 } from "@open-base/core/company/workforce/lib/lifecycle-digest"
import { z } from "zod"

const profileAttributes = z
  .object({
    displayName: z.string(),
    representativeName: z.string().optional(),
    locale: z.string(),
    timeZone: z.string(),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
  })
  .strict()

type CompanyOrganizationProfile = Readonly<{
  name: string
  representativeName: string | null
  locale: string | null
  timeZone: string | null
  fiscalYearStartMonth: number | null
  version: OrganizationProfileVersion
}>

/** 確定した法人プロフィールを有効日で読み、内部の旧投影・原文を公開しない。 */
export async function readCompanyOrganizationProfile(
  input: Readonly<{
    database: D1Database
    organizationId: string
    effectiveOn: CalendarDate
    organizationRevision?: number
  }>,
): Promise<CompanyOrganizationProfile | null | Error> {
  if (input.organizationRevision !== undefined) {
    const snapshot = await new ReadCompanyResources(createContext(input.database)).findMany({
      organizationId: input.organizationId,
      types: ["company-profile"],
      effectiveOn: input.effectiveOn,
      organizationRevision: input.organizationRevision,
    })
    if (!snapshot.ok) {
      return new Error("company profile snapshot is unavailable", { cause: snapshot.cause })
    }
    if (snapshot.resources.length === 0) {
      return null
    }
    if (snapshot.resources.length !== 1) {
      return new Error("company profile identity is ambiguous")
    }
    const resource = snapshot.resources[0]
    if (resource === undefined) {
      return null
    }
    const parsed = profileAttributes.safeParse(resource.attributes)
    if (!parsed.success) {
      return new Error("company profile is invalid", { cause: parsed.error })
    }
    const source = JSON.stringify({
      organizationRevision: snapshot.organizationRevision,
      resource: resource.toProps(),
    })
    return {
      name: parsed.data.displayName,
      representativeName: parsed.data.representativeName ?? null,
      locale: parsed.data.locale,
      timeZone: parsed.data.timeZone,
      fiscalYearStartMonth: parsed.data.fiscalYearStartMonth,
      version: {
        organizationId: input.organizationId,
        organizationRevision: snapshot.organizationRevision,
        resourceId: resource.id,
        resourceRevision: resource.revision,
        effectiveOn: input.effectiveOn,
        effectiveTo: resource.effectiveTo,
        sourceFingerprint: await lifecycleSha256(source),
      },
    }
  }
  const profile = await new D1OrganizationProfileAdapter(createContext(input.database)).find(
    input.organizationId,
    input.effectiveOn,
  )
  if (profile === null || profile instanceof Error) {
    return profile
  }
  return {
    name: profile.name,
    representativeName: profile.representativeName,
    locale: profile.locale,
    timeZone: profile.timeZone,
    fiscalYearStartMonth: profile.fiscalYearStartMonth,
    version: profile.version,
  }
}
