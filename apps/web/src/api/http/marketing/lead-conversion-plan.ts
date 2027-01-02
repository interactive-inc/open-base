import type { Context as HonoContext } from "hono"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import type { leadConversionSchema } from "@/api/http/marketing/lead-conversion-input"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { toDerivedUuid } from "@open-base/core/lib/crypto/to-derived-uuid"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RecordOpportunity } from "@open-base/core/commerce/opportunity/application/record-opportunity"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import type { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { RecordAffiliation } from "@open-base/core/external/affiliation/application/record-affiliation"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { IsKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/read-known-affiliation"
import { RegisterContact } from "@open-base/core/external/contact/application/register-contact"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { RecordCustomer } from "@open-base/core/external/counterparty/application/record-customer"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { IsKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/read-known-counterparty"
import { RecordOrganization } from "@open-base/core/external/organization/application/record-organization"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { ReadSimilarOrganizations } from "@open-base/core/external/organization/interface/queries/read-similar-organizations"
import { RecordPerson } from "@open-base/core/external/person/application/record-person"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { AreKnownCampaigns } from "@open-base/core/marketing/campaign/interface/queries/are-known-campaigns"
import { ConvertLead } from "@open-base/core/marketing/lead/application/convert-lead"
import type { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { AreKnownLeads } from "@open-base/core/marketing/lead/interface/queries/are-known-leads"

/** 相手の組織か人物。記録があればその名前を、無ければリードの名前を持つ。 */
type Party = Readonly<{
  type: "organization" | "person"
  id: string
  name: string
  isRecorded: boolean
}>

type Props = Readonly<{
  /** 今の状態を読む文脈。 */
  context: Context
  /** 要求の冪等キー。リードを閉じる保存だけに使い、再送を見分ける。 */
  key: string
  lead: LeadChangeValue
  conversion: z.infer<typeof leadConversionSchema>
  organization: Party | null
  person: Party | null
  /** 取引先の主体にする、組織か人物。 */
  subject: Party
  counterparty: Readonly<{ id: string; isRecorded: boolean }>
  /** 頼まれた商談と、もう記録されていれば、その最初の版。 */
  opportunity: Readonly<{
    requested: OpportunityChangeValue
    recorded: OpportunityEntity | null
    /** もう記録された商談を、その後に取り消しているか。 */
    isCancelled: boolean
  }> | null
  /** 会社の今日。 */
  today: CalendarDate
}>

/** これから作る記録。 */
type PlannedRecord = Readonly<{
  /** 写す先の決まりに合わない項目。 */
  unfit: ReadonlyArray<string>
  /** 一件ずつ保存する入口と同じ権限。先頭の一つが監査に残る。 */
  permissions: readonly [string, ...string[]]
  record: (context: Context) => Promise<object>
  /** 同時に始めた別の要求が、同じ識別子で先に作ったか。 */
  isRecorded: () => Promise<boolean>
}>

/**
 * 取引開始で作る記録を、今の状態から決める。まだ無い記録だけを作る順に並べ、最後にリードを閉じる。何も書かない。書き始めた
 * 後で断られないように、似た組織、商談の段階と担当、写す値の長さと形を先に確かめる。
 */
export class LeadConversionPlan {
  constructor(
    private readonly c: HonoContext<HonoEnv>,
    private readonly props: Props,
  ) {
    Object.freeze(this)
  }

  async records(): Promise<ReadonlyArray<PlannedRecord>> {
    const records = [
      await this.organization(),
      this.person(),
      await this.affiliation(),
      await this.contacts(),
      await this.counterparty(),
      await this.opportunity(),
      this.lead(),
    ]

    return records.filter((record) => record !== null)
  }

  private async organization(): Promise<PlannedRecord | null> {
    // 新しく作る組織が無ければ、渡された法人番号を黙って捨てない。
    if (
      this.props.conversion.corporate_number !== null &&
      (this.props.lead.organization_id !== null || this.props.organization === null)
    ) {
      throw toHttpException(new ConflictError("lead_corporate_number_unexpected"))
    }

    if (this.props.organization === null || this.props.organization.isRecorded) {
      return null
    }

    const command = {
      id: this.props.organization.id,
      expected_revision: 0,
      name: this.props.organization.name,
      name_kana: this.props.lead.company_name_kana,
      aliases: [],
      corporate_number: this.props.conversion.corporate_number,
      status: "active" as const,
      website: this.props.lead.website,
      region: this.props.lead.address?.region ?? null,
      industry: this.props.lead.industry,
      employee_count: this.props.lead.employee_count,
    }

    if (!this.props.conversion.allow_similar_organization) {
      const similar = await new ReadSimilarOrganizations(this.props.context).execute({
        name: command.name,
        corporateNumber: command.corporate_number,
      })

      // 同時に始めた別の要求が先に作った、この組織そのものは除く。
      const candidates = similar.filter((id) => id !== command.id)

      if (candidates.length > 0) {
        const code = "organization_ambiguous"

        throw new HTTPException(409, {
          res: Response.json({ error: code, code, organization_ids: candidates }, { status: 409 }),
        })
      }
    }

    return {
      unfit: this.unfit("organization", () => new OrganizationChangeValue(command)),
      permissions: ["organization:write", "organization:read"],
      record: (context) =>
        new RecordOrganization(context, {
          organizationsRepository: new OrganizationRepository(context),
          registrationsRepository: new OrganizationRegistrationRepository(context),
        }).execute({ ...command, key: this.c.var.uuid(), today: this.props.today }),
      isRecorded: () => new IsKnownOrganization(this.props.context).execute({ id: command.id }),
    }
  }

  private person(): PlannedRecord | null {
    if (this.props.person === null || this.props.person.isRecorded) {
      return null
    }

    const command = {
      id: this.props.person.id,
      expected_revision: 0,
      name: this.props.person.name,
      kana: null,
      status: "active" as const,
    }

    return {
      unfit: this.unfit("person", () => new PersonChangeValue(command)),
      permissions: ["person:write", "person:read"],
      record: (context) =>
        new RecordPerson(context, {
          peopleRepository: new PersonRepository(context),
          registrationsRepository: new PersonRegistrationRepository(context),
        }).execute({
          ...command,
          key: this.c.var.uuid(),
          today: this.props.today,
          internalEmails: [],
        }),
      isRecorded: () => new IsKnownPerson(this.props.context).execute({ id: command.id }),
    }
  }

  /** 組織と人物の両方が分かるときの所属。取り消していない所属が同じ組織にあれば、終わったものでも足さない。 */
  private async affiliation(): Promise<PlannedRecord | null> {
    const { organization, person } = this.props

    if (organization === null || person === null) {
      return null
    }

    const affiliations = await new AffiliationRepository(this.props.context).readOfPerson(person.id)

    if (affiliations instanceof ApplicationError) {
      throw toHttpException(affiliations)
    }

    if (
      affiliations.some(
        ({ version }) => version.organization_id === organization.id && version.status === "active",
      )
    ) {
      return null
    }

    const command = {
      id: await toDerivedUuid(
        ["affiliation", person.id, organization.id],
        affiliations.map((affiliation) => affiliation.id),
      ),
      expected_revision: 0,
      person_id: person.id,
      organization_id: organization.id,
      department_id: null,
      department_name: this.props.lead.department,
      title: this.props.lead.title,
      starts_on: null,
      ends_on: null,
      ending: null,
      status: "active" as const,
    }

    return {
      unfit: this.unfit("affiliation", () => new AffiliationChangeValue(command)),
      permissions: ["affiliation:write", "affiliation:read", "person:read", "organization:read"],
      record: async (context) =>
        new RecordAffiliation(context, {
          affiliationsRepository: new AffiliationRepository(context),
        }).execute({
          ...command,
          key: this.c.var.uuid(),
          isPersonKnown: await this.isKnown(person),
          isOrganizationKnown: await this.isKnown(organization),
          departmentPeriods: null,
        }),
      isRecorded: () => new IsKnownAffiliation(this.props.context).execute({ id: command.id }),
    }
  }

  /** 連絡の手段。持ち主は人物、無ければ組織。もうある連絡先にも新しい拒否と同意を足すので、いつも登録する。 */
  private async contacts(): Promise<PlannedRecord | null> {
    const registrations = await Promise.all(
      this.props.lead.contacts.map(async (contact) => ({
        ...contact,
        ...(await this.refusalOf(contact.channel)),
        owner:
          this.props.person === null
            ? { type: "organization" as const, organization_id: this.props.subject.id }
            : { type: "person" as const, person_id: this.props.person.id },
        purpose: this.props.person === null ? ("general" as const) : ("work" as const),
      })),
    )

    if (registrations.length === 0) {
      return null
    }

    return {
      unfit: registrations.flatMap((registration) =>
        this.unfit(registration.name, () =>
          ContactEntity.register(this.props.lead.id, registration),
        ),
      ),
      permissions: [
        "contact:write",
        "contact:read",
        "person:read",
        "organization:read",
        "affiliation:read",
      ],
      record: async (context) => {
        const registerContact = new RegisterContact(context, {
          contactsRepository: new ContactRepository(context),
        })

        const isOwnerKnown = await this.isKnown(this.props.person ?? this.props.subject)

        for (const registration of registrations) {
          const result = await registerContact.execute({
            ...registration,
            key: this.c.var.uuid(),
            isOwnerKnown,
          })

          if (result instanceof ApplicationError) {
            return result
          }
        }

        return registrations
      },
      isRecorded: async () => false,
    }
  }

  private async counterparty(): Promise<PlannedRecord | null> {
    if (this.props.counterparty.isRecorded) {
      return null
    }

    const isOwnerActive =
      this.props.lead.owner_employee_id !== null &&
      (await this.c.var.employees.allActiveOn(
        [this.props.lead.owner_employee_id],
        this.props.today,
      ))

    const command = {
      id: this.props.counterparty.id,
      expected_revision: 0,
      name: this.props.subject.name,
      aliases: [],
      subject: { type: this.props.subject.type, id: this.props.subject.id },
      status: "active" as const,
      owner_employee_id: isOwnerActive ? this.props.lead.owner_employee_id : null,
    }

    return {
      unfit: this.unfit("counterparty", () => new CustomerChangeValue(command)),
      permissions: ["counterparty:write", `${this.props.subject.type}:read`],
      record: async (context) =>
        new RecordCustomer(context, {
          customersRepository: new CustomerRepository(context),
        }).execute({
          ...command,
          key: this.c.var.uuid(),
          isSubjectKnown: await this.isKnown(this.props.subject),
          isOwnerActive,
        }),
      isRecorded: () => new IsKnownCounterparty(this.props.context).execute({ id: command.id }),
    }
  }

  private async opportunity(): Promise<PlannedRecord | null> {
    if (this.props.opportunity === null) {
      return null
    }

    const { requested, recorded, isCancelled } = this.props.opportunity

    if (recorded !== null) {
      // 途中で止まった依頼が作った商談と違う内容を、黙って捨てない。
      if (!recorded.isRecordOf(requested, null)) {
        throw toHttpException(new ConflictError("lead_opportunity_recorded"))
      }

      // 取り消した商談を、新しく始めた商談として返さない。戻すか消してから、もう一度始める。
      if (isCancelled) {
        throw toHttpException(new ConflictError("lead_opportunity_cancelled"))
      }

      return null
    }

    const usable = await this.usable(requested)

    const stage = await new OpportunityStageRepository(this.props.context).latest(
      requested.stage_id,
    )

    const refusal =
      (stage === null && new ConflictError("opportunity_stage_unavailable")) ||
      (this.props.counterparty.isRecorded &&
        !usable.isCustomerActive &&
        new ConflictError("opportunity_customer_unavailable")) ||
      (!usable.isOwnerActive && new ConflictError("opportunity_owner_unavailable")) ||
      (!usable.isOrganizationUnitActive &&
        new ConflictError("opportunity_organization_unavailable")) ||
      (!usable.isCampaignKnown && new ConflictError("opportunity_campaign_unavailable")) ||
      (stage && OpportunityEntity.open(requested, stage))

    if (refusal instanceof ApplicationError) {
      throw toHttpException(refusal)
    }

    return {
      unfit: [],
      permissions: ["opportunity:write", "opportunity:read", "counterparty:read"],
      record: async (context) =>
        new RecordOpportunity(context, {
          opportunityRepository: new OpportunityRepository(context),
          opportunityStageRepository: new OpportunityStageRepository(context),
        }).execute({
          ...requested,
          ...(await this.usable(requested)),
          key: this.c.var.uuid(),
          today: this.props.today,
          areStakeholdersKnown:
            this.props.person === null || (await this.isKnown(this.props.person)),
          isLeadKnown: await new AreKnownLeads(this.props.context).execute({
            ids: [this.props.lead.id],
          }),
        }),
      isRecorded: async () => {
        const first = await new OpportunityRepository(this.props.context).first(requested.id)

        return first?.isRecordOf(requested, null) ?? false
      },
    }
  }

  private lead(): PlannedRecord {
    const command = {
      id: this.props.lead.id,
      expected_revision: this.props.conversion.expected_revision,
      organization_id: this.props.organization?.id ?? null,
      person_id: this.props.person?.id ?? null,
      converted_on: this.props.today,
    }

    return {
      unfit: this.unfit("lead", () => this.props.lead.converted(command)),
      permissions: ["lead:write", "lead:read"],
      record: (context) =>
        new ConvertLead(context, { leadRepository: new LeadRepository(context) }).execute({
          ...command,
          key: this.props.key,
        }),
      isRecorded: async () => false,
    }
  }

  /**
   * 連絡先へ写す、断られた記録とメールが届かなかった日。リードは番号とアドレスごとに断られたとみなすので、名簿を入れ直した
   * 別のリードだけが断っていても写す。ほかのリードの同意は写さない。
   */
  private async refusalOf(channel: LeadChangeValue["contacts"][number]["channel"]) {
    const leadRepository = new LeadRepository(this.props.context)

    if (channel.type === "phone") {
      const refusal = await leadRepository.latestCallRefusal(channel.number)

      return refusal && { call_refusal: refusal }
    }

    if (channel.type === "fax") {
      return { fax_refusal: await leadRepository.latestFaxRefusal(channel.number) }
    }

    if (channel.type === "email") {
      const consent = this.props.lead.marketing_email?.consent ?? null
      const refusal = await leadRepository.latestEmailRefusal(channel.address, this.props.today)

      return {
        ...(refusal && { marketing_email: { consent, refusal } }),
        undeliverable_on: await leadRepository.latestUndeliverableOn(channel.address),
      }
    }

    return null
  }

  /** 商談の取引先、担当、部署、キャンペーンが、今使えるか。書き始める前と、商談を作る直前に確かめる。 */
  private async usable(requested: OpportunityChangeValue) {
    return {
      isCustomerActive: await new IsPartyActive(this.props.context).execute({
        id: this.props.counterparty.id,
        role: "customer",
        date: this.props.today,
      }),
      isOwnerActive:
        requested.owner_employee_id === null ||
        (await this.c.var.employees.allActiveOn([requested.owner_employee_id], this.props.today)),
      isOrganizationUnitActive:
        requested.organization_unit_id === null ||
        (await new ReadOrganizationUnits(this.c).isActiveOn(
          requested.organization_unit_id,
          this.props.today,
        )),
      isCampaignKnown:
        typeof requested.campaign_id !== "string" ||
        (await new AreKnownCampaigns(this.props.context).execute({ ids: [requested.campaign_id] })),
    }
  }

  /** 組織か人物が、今も記録されているか。始めてから消えることがあるので、指す記録を作る直前に確かめる。 */
  private isKnown(party: Party) {
    return party.type === "organization"
      ? new IsKnownOrganization(this.props.context).execute({ id: party.id })
      : new IsKnownPerson(this.props.context).execute({ id: party.id })
  }

  /** 値のクラスが断る項目を、`<記録>.<項目>` の形で並べる。 */
  private unfit(name: string, build: () => unknown): string[] {
    try {
      build()

      return []
    } catch (error) {
      if (error instanceof z.ZodError) {
        return error.issues.map((issue) => [name, ...issue.path].join("."))
      }

      throw error
    }
  }
}
