import { GetCurrentCompanyProfile } from "@/api/http/employees/get-current-company-profile"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"

// @authorization owner - System sessionとCompany従業員を合成し、本人の表示用profileだけを返す
export const GET = factory.createHandlers(verifyBearer, async (context) => {
  const getCurrentCompanyProfile = new GetCurrentCompanyProfile(context)
  const result = await getCurrentCompanyProfile.execute()
  return context.json(result, 200)
})
