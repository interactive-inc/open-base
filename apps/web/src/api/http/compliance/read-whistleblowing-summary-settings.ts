import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { SuppressWhistleblowingSummaryService } from "@open-base/core/whistleblowing/whistleblowing/domain/services/suppress-whistleblowing-summary.service"
import { ReadOrganizationProfile } from "@open-base/core/company/organization/interface/queries/read-organization-profile"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

const suppressWhistleblowingSummaryService = new SuppressWhistleblowingSummaryService()

/**
 * 運用の実績の概要の設定。件数を伏せる下限は `WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT`、年度の始まりの月は
 * Companyの法人プロフィールの今日の版から読み、定めが無ければ1月とする。下限の設定が壊れていれば集計を断る。
 */
export async function readWhistleblowingSummarySettings(c: Context<HonoEnv>, today: string) {
  const minimum = suppressWhistleblowingSummaryService.parseWhistleblowingSummaryMinimum(
    c.env.WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT,
  )
  if (minimum instanceof Error) {
    throw new HTTPException(503, { message: "whistleblowing_summary_configuration_invalid" })
  }
  const profile = await new ReadOrganizationProfile(c).execute({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    effectiveOn: CalendarDateValue.restore(today),
  })
  if (profile instanceof Error) {
    throw new HTTPException(503, { message: "company_profile_unavailable" })
  }
  return { minimum, startMonth: profile?.fiscalYearStartMonth ?? 1 }
}
