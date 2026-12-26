import type { z } from "zod"
import type { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import { AreKnownActivities } from "@open-base/core/commerce/activity/interface/queries/are-known-activities"
import { AreKnownContracts } from "@open-base/core/commerce/contract/interface/queries/are-known-contracts"
import { AreKnownOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/are-known-opportunities"
import { AreKnownPurchases } from "@open-base/core/commerce/purchase/interface/queries/are-known-purchases"
import { AreKnownQuotations } from "@open-base/core/commerce/quotation/interface/queries/are-known-quotations"
import { AreKnownEquipment } from "@open-base/core/asset/equipment/interface/queries/are-known-equipment"
import { AreKnownOrganizations } from "@open-base/core/external/organization/interface/queries/are-known-organizations"
import { AreKnownPeople } from "@open-base/core/external/person/interface/queries/are-known-people"
import { AreKnownScreenings } from "@open-base/core/external/screening/interface/queries/are-known-screenings"
import { AreKnownCampaigns } from "@open-base/core/marketing/campaign/interface/queries/are-known-campaigns"
import { AreKnownLeads } from "@open-base/core/marketing/lead/interface/queries/are-known-leads"
import { AreKnownProjects } from "@open-base/core/work/project/interface/queries/are-known-projects"

/**
 * ファイルを付けられる記録の種類ごとの、有無を答える照会と、その記録を読む権限と直す権限。種類の名前は、機能の名前と同じ。
 * 権限は、その記録を読む入口と直す入口が求めるものにそろえる。
 */
export const fileLinkOwners = {
  activity: { known: AreKnownActivities, read: ["activity:read"], write: "activity:write" },
  organization: {
    known: AreKnownOrganizations,
    read: ["organization:read"],
    write: "organization:write",
  },
  person: { known: AreKnownPeople, read: ["person:read"], write: "person:write" },
  lead: { known: AreKnownLeads, read: ["lead:read"], write: "lead:write" },
  opportunity: {
    known: AreKnownOpportunities,
    read: ["opportunity:read"],
    write: "opportunity:write",
  },
  quotation: {
    known: AreKnownQuotations,
    read: ["quotation:read", "opportunity:read"],
    write: "quotation:write",
  },
  contract: { known: AreKnownContracts, read: ["contract:read"], write: "contract:write" },
  purchase: { known: AreKnownPurchases, read: ["purchase:read"], write: "purchase:write" },
  project: { known: AreKnownProjects, read: ["project:read"], write: "project:write" },
  campaign: { known: AreKnownCampaigns, read: ["campaign:read"], write: "campaign:write" },
  equipment: { known: AreKnownEquipment, read: ["equipment:read"], write: "equipment:write" },
  screening: { known: AreKnownScreenings, read: ["screening:read"], write: "screening:write" },
} satisfies Record<z.infer<typeof fileLinkSchema>["type"], unknown>
