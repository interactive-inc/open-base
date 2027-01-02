import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadPersonStatuses } from "@open-base/core/external/person/interface/queries/read-person-statuses"
import { ReadPersonAffiliations } from "@open-base/core/external/affiliation/interface/queries/read-person-affiliations"
import { ReadContactEmail } from "@open-base/core/external/contact/interface/queries/read-contact-email"
import { ReadLeadEmail } from "@open-base/core/marketing/lead/interface/queries/read-lead-email"
import { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"

type Member = Readonly<{
  campaign_id: string
  type: "lead" | "person"
  id: string
  revision: number
}>

/** 宛先はAPIへ渡さず、直前に読んだ版が両方の台帳の条件を満たすかだけを同じ時点で確かめる。 */
export async function checkCampaignEmail(
  context: Context,
  member: Member,
  id: string,
  revision: number,
  today: string,
) {
  if (member.type === "lead" && member.id !== id) {
    return { email_basis: null, email_block: "record_unavailable" }
  }
  const leads = new ReadLeadEmail(context)
  const contacts = new ReadContactEmail(context)
  const candidate =
    member.type === "lead"
      ? leads.candidate(id, revision)
      : contacts.candidate(
          id,
          revision,
          member.id,
          ReadPersonAffiliations.activeOf(member.id, today),
          today,
        )
  const [campaign, lead, contact, person] = await context.env.DB.batch<Record<string, unknown>>([
    new CampaignMemberRepository(context).prepareEmailCheck(member, member.revision, today),
    leads.check(candidate),
    contacts.check(candidate),
    ...(member.type === "person" ? [new ReadPersonStatuses(context).prepareActive(member.id)] : []),
    ...context.var.revisions.access.guards,
  ])
  const consent = lead?.results[0]?.consent
  const campaignRevision = campaign?.results[0]?.revision
  if (typeof campaignRevision !== "number") {
    return { email_basis: null, email_block: "campaign_or_member_unavailable" }
  }
  if (
    !lead?.results[0] ||
    !contact?.results[0] ||
    (member.type === "person" && !person?.results[0])
  ) {
    return { email_basis: null, email_block: "record_unavailable" }
  }
  if (typeof consent !== "string" || consent > today || contact.results[0].consent !== consent) {
    return { email_basis: null, email_block: "consent_not_effective" }
  }
  if (lead.results[0].blocked !== 0 || contact.results[0].blocked !== 0) {
    return { email_basis: null, email_block: "refused_or_undeliverable" }
  }
  return {
    email_basis: { id, revision, consent_on: consent, campaign_revision: campaignRevision },
    email_block: null,
  }
}
