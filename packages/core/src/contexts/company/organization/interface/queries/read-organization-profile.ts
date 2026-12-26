import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { OrganizationProfileVersionValue } from "@open-base/core/company/organization/domain/values/organization-profile-version.value"
import { D1OrganizationProfileAdapter } from "@open-base/core/company/organization/infrastructure/adapters/d1-organization-profile.adapter"

type Props = Readonly<{
  organizationId: string
  effectiveOn: CalendarDate
}>

type OrganizationProfile = Readonly<{
  name: string
  representativeName: string | null
  locale: string | null
  timeZone: string | null
  fiscalYearStartMonth: number | null
  address: Readonly<{
    country: string | null
    postalCode: string | null
    region: string | null
    city: string | null
    lines: ReadonlyArray<string>
  }> | null
  phone: string | null
  version: OrganizationProfileVersionValue
}>

/** 確定した法人プロフィールを有効日で読む。照合用の原文は返さない。 */
export class ReadOrganizationProfile {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<OrganizationProfile | null | Error> {
    const profile = await new D1OrganizationProfileAdapter(this.c).find(
      props.organizationId,
      props.effectiveOn,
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
      address: profile.address,
      phone: profile.phone,
      version: profile.version,
    }
  }
}
