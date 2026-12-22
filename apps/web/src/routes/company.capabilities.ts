/** /company/capabilities */
import {
  COMPANY_API_VERSION,
  COMPANY_CORE_CAPABILITIES,
} from "@/lib/company/capabilities/company-capabilities"
import { publicFactory } from "@/api/http/factory"

// @authorization authenticated - capability catalog contains no company data
export const GET = publicFactory.createHandlers((context) =>
  context.json(
    {
      apiVersion: COMPANY_API_VERSION,
      capabilities: COMPANY_CORE_CAPABILITIES,
    },
    200,
  ),
)
