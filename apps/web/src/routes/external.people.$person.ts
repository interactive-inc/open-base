import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsPartyReferencedByAffiliations } from "@open-base/core/external/affiliation/interface/queries/is-party-referenced-by-affiliations"
import { IsOwnerReferencedByContacts } from "@open-base/core/external/contact/interface/queries/is-owner-referenced-by-contacts"
import { IsSubjectReferencedByCounterparties } from "@open-base/core/external/counterparty/interface/queries/is-subject-referenced-by-counterparties"
import { IsExternalReferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/is-external-referenced-by-inquiries"
import { IsPartyReferencedByPrivacyRecords } from "@open-base/core/compliance/privacy/interface/queries/is-party-referenced-by-privacy-records"
import { IsPartyReferencedByShareholders } from "@open-base/core/governance/shareholder/interface/queries/is-party-referenced-by-shareholders"
import { IsReferencedByActivities } from "@open-base/core/commerce/activity/interface/queries/is-referenced-by-activities"
import { IsPersonReferencedByContracts } from "@open-base/core/commerce/contract/interface/queries/is-person-referenced-by-contracts"
import { IsPersonReferencedByOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/is-person-referenced-by-opportunities"
import { IsPersonReferencedByPurchases } from "@open-base/core/commerce/purchase/interface/queries/is-person-referenced-by-purchases"
import { IsPersonReferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/is-person-referenced-by-quotations"
import { IsCampaignMember } from "@open-base/core/marketing/campaign/interface/queries/is-campaign-member"
import { IsPartyReferencedByLeads } from "@open-base/core/marketing/lead/interface/queries/is-party-referenced-by-leads"
import { IsPartyReferencedByScreenings } from "@open-base/core/external/screening/interface/queries/is-party-referenced-by-screenings"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeletePerson } from "@open-base/core/external/person/application/delete-person"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

const params = z.strictObject({ person: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の人物の参照と変更の権限を検査し、読んだ最新の版で人物を全ての版ごと消す。メモ、所属、連絡先、取引先、リード、問い合わせ、個人情報の請求、株主名簿、活動、商談、見積、契約、購買、キャンペーンの名簿、取引前の確認からの参照か、付いたファイルが残れば断り、版を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("person:write", "person:read")
    const context = withRevisionAccess(c, actor)
    const peopleRepository = new PersonRepository(context)
    const deletePerson = new DeletePerson(context, { peopleRepository })
    const { person } = c.req.valid("param")
    const isReferenced =
      (await new IsPartyReferencedByAffiliations(context).execute({
        type: "person",
        id: person,
      })) ||
      (await new IsOwnerReferencedByContacts(context).execute({ type: "person", id: person })) ||
      (await new IsSubjectReferencedByCounterparties(context).execute({
        type: "person",
        id: person,
      })) ||
      (await new IsExternalReferencedByInquiries(context).execute({
        type: "person",
        id: person,
      })) ||
      (await new IsPartyReferencedByPrivacyRecords(context).execute({
        type: "person",
        id: person,
      })) ||
      (await new IsPartyReferencedByShareholders(context).execute({
        type: "person",
        id: person,
      })) ||
      (await new IsReferencedByActivities(context).execute({ type: "person", id: person })) ||
      (await new IsPersonReferencedByOpportunities(context).execute({ personId: person })) ||
      (await new IsPersonReferencedByQuotations(context).execute({ personId: person })) ||
      (await new IsPersonReferencedByContracts(context).execute({ personId: person })) ||
      (await new IsPersonReferencedByPurchases(context).execute({ personId: person })) ||
      (await new IsPartyReferencedByLeads(context).execute({ type: "person", id: person })) ||
      (await new IsCampaignMember(context).execute({ type: "person", id: person })) ||
      (await new IsPartyReferencedByScreenings(context).execute({ type: "person", id: person })) ||
      (await new IsReferencedByFiles(context).execute({ type: "person", id: person }))
    const result = await deletePerson.execute({
      id: person,
      ...c.req.valid("query"),
      isReferenced,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
