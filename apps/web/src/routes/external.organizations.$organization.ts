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
import { IsPartyReferencedByLeads } from "@open-base/core/marketing/lead/interface/queries/is-party-referenced-by-leads"
import { IsPartyReferencedByPrivacyRecords } from "@open-base/core/compliance/privacy/interface/queries/is-party-referenced-by-privacy-records"
import { IsPartyReferencedByShareholders } from "@open-base/core/governance/shareholder/interface/queries/is-party-referenced-by-shareholders"
import { IsReferencedByActivities } from "@open-base/core/commerce/activity/interface/queries/is-referenced-by-activities"
import { IsPartyReferencedByScreenings } from "@open-base/core/external/screening/interface/queries/is-party-referenced-by-screenings"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteOrganization } from "@open-base/core/external/organization/application/delete-organization"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

const params = z.strictObject({ organization: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、読んだ最新の版で組織を全ての版ごと消す。部署、メモ、組織どうしの関係、所属、連絡先、取引先、リード、問い合わせ、個人情報の第三者提供、株主名簿、活動、取引前の確認からの参照か、付いたファイルが残れば断り、版を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:write", "organization:read")
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const deleteOrganization = new DeleteOrganization(context, { organizationsRepository })
    const { organization } = c.req.valid("param")
    const isReferenced =
      (await new IsPartyReferencedByAffiliations(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsOwnerReferencedByContacts(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsSubjectReferencedByCounterparties(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsPartyReferencedByLeads(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsExternalReferencedByInquiries(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsPartyReferencedByPrivacyRecords(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsPartyReferencedByShareholders(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsReferencedByActivities(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsPartyReferencedByScreenings(context).execute({
        type: "organization",
        id: organization,
      })) ||
      (await new IsReferencedByFiles(context).execute({ type: "organization", id: organization }))
    const result = await deleteOrganization.execute({
      id: organization,
      ...c.req.valid("query"),
      isReferenced,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
