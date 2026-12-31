import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { ReadSystemRoles } from "@open-base/core/system/authorization/interface/queries/read-system-roles"
import { ReadSystemIdentityByEmail } from "@open-base/core/system/identity/interface/queries/read-system-identity-by-email"
import { inArray } from "drizzle-orm"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { ExternalIdentityImportEntity } from "@open-base/core/company/profile/domain/entities/external-identity-import.entity"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { companyExternalIdentitySources as sources } from "@open-base/core/database/schema/company/profile/profiles"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CheckActorAccountCoverage } from "@open-base/core/system/authorization/interface/queries/check-actor-account-coverage"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ReadSystemPrincipal } from "@open-base/core/system/identity/interface/queries/read-system-principal"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import { SystemProvisionedIdentities } from "@open-base/core/system/identity/interface/queries/system-provisioned-identities"

type Props = Readonly<{
  command: ExternalIdentityImportEntity
  actorAccountId: AccountIdValue["value"]
  effectiveOn: CalendarDate
  now: Date
}>

type Profile = Readonly<{
  person: ResourceRevisionValue | undefined
  latestRevision: number | undefined
}>

/** 同じ取り込みの更新候補をまとめて読む。却下と再送の判定は入力順に行う。 */
export class ExternalIdentityTargetsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const identities = await new SystemProvisionedIdentities(this.c).findMany(
      "oidc",
      props.command.identities.map((input) => input.subject),
    )

    if (identities instanceof Error) {
      return identities
    }

    const ids = Array.from(identities.values(), (identity) => identity.identityId)

    const rows =
      ids.length === 0
        ? []
        : await this.c.var.database.select().from(sources).where(inArray(sources.identityId, ids))

    const previous = new Map(rows.map((row) => [row.identityId, row]))
    const conflicts = new Map<string, "identity_inactive" | "identity_owner">()
    const updating = new Set<AccountIdValue["value"]>()
    const emails: string[] = []
    const roleIds = new Set<string>()
    const attaching = new Set<AccountIdValue["value"]>()

    for (const input of props.command.identities) {
      const current = identities.get(input.subject)

      if (current) {
        const source = previous.get(current.identityId)

        // 本人と会社が一致しないもの、失効済みのもの、同じ版の再送では人事情報を読まない。
        if (
          current.accountStatus !== "active" ||
          current.activatedAt === null ||
          current.activatedAt > props.now.getTime() ||
          current.revokedAt !== null ||
          (current.principalKind !== null && current.principalKind !== "human")
        ) {
          conflicts.set(input.subject, "identity_inactive")
        } else if (input.accountId !== null && input.accountId !== current.accountId) {
          conflicts.set(input.subject, "identity_owner")
        } else if (
          !source ||
          (source.organizationId === CompanyOrganizationIdValue.DEFAULT &&
            input.sourceRevision > source.sourceRevision)
        ) {
          updating.add(current.accountId)
        }
      } else if (input.accountId !== null) {
        attaching.add(input.accountId)
      } else if (input.newEmployee !== null) {
        emails.push(input.email)

        if (input.initialRoleId !== null) {
          roleIds.add(input.initialRoleId)
        }
      }
    }

    const existingEmails = await new ReadSystemIdentityByEmail(this.c).findMany(emails)
    const initialRoles = await this.initialRoles(roleIds, props)
    const accountIds = [...new Set([...updating, ...attaching])]
    const existing = await new SystemAccountDirectory(this.c).findMany(accountIds)

    if (existing instanceof Error) {
      return existing
    }

    const nonHuman = await new ReadSystemPrincipal(this.c).nonHumanAccountIds(accountIds)

    if (nonHuman instanceof Error) {
      return nonHuman
    }

    // 明示された既存アカウントへ新しいログイン方法を足すときだけ、本人の情報を読む前に権限を照合する。
    const coverage = new Map<string, boolean | Error>()
    const eligible: string[] = []

    for (const account of existing) {
      if (account.status !== "active" || nonHuman.has(account.id)) {
        continue
      }

      if (attaching.has(account.id)) {
        const covered = await new CheckActorAccountCoverage(this.c).check(
          props.actorAccountId,
          account.id,
        )

        coverage.set(account.id, covered)

        if (covered !== true && !updating.has(account.id)) {
          continue
        }
      }

      eligible.push(account.id)
    }

    const profiles = await this.profiles(eligible, props)
    const accounts = new Map(existing.map((account) => [account.id, account]))

    return {
      identities,
      previous,
      conflicts,
      accounts,
      nonHuman,
      coverage,
      profiles,
      existingEmails,
      initialRoles,
    }
  }

  /** 同じ命令内の初期ロールは種類ごとに照合する。割当ごとの保存時の再検査は別に残す。 */
  private async initialRoles(ids: ReadonlySet<string>, props: Props) {
    const decisions = new Map<string, boolean | Error>()

    if (ids.size === 0) {
      return decisions
    }

    const roles = await new ReadSystemRoles(this.c).execute()

    if (roles instanceof Error) {
      return roles
    }

    for (const role of roles) {
      if (role.resourceType === null && ids.has(role.id)) {
        decisions.set(
          role.id,
          await new SystemAccountProvisioning(this.c).canGrantInitialRole(
            props.actorAccountId,
            role,
            props.now,
          ),
        )
      }
    }

    return decisions
  }

  private async profiles(
    accountIds: readonly string[],
    props: Props,
  ): Promise<ReadonlyMap<string, Profile> | Error> {
    const links = await new ReadCompanyAccountEmployeeLinks(this.c).findMany({
      accountIds,
      asOf: props.effectiveOn,
    })

    if (links instanceof Error) {
      return links
    }

    // findMany の空の ids は全件指定になる。対象がない時は社員や人物を読まない。
    const profiles = new Map<string, Profile>()

    if (links.length === 0) {
      return profiles
    }

    const resources = new ReadCompanyResources(this.c)

    const snapshot = {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      effectiveOn: props.effectiveOn,
      organizationRevision: props.command.expectedRevision,
    }

    const employees = await resources.findMany({
      ...snapshot,
      types: ["employee"],
      ids: links.map((link) => link.employeeId),
    })

    if (!employees.ok) {
      return new Error("employee lookup failed", { cause: employees.cause })
    }

    const peopleByEmployee = new Map(
      employees.resources.map((employee) => [employee.id, employee.readText("personId")]),
    )

    const ids = [...new Set([...peopleByEmployee.values()].filter((id) => id !== null))]

    if (ids.length === 0) {
      return profiles
    }

    const people = await resources.findMany({ ...snapshot, types: ["person"], ids })

    if (!people.ok) {
      return new Error("person lookup failed", { cause: people.cause })
    }

    const byId = new Map(people.resources.map((person) => [person.id, person]))

    const latest = await resources.latestRevisions({
      organizationId: snapshot.organizationId,
      type: "person",
      ids,
    })

    for (const link of links) {
      const personId = peopleByEmployee.get(link.employeeId)

      if (personId) {
        profiles.set(link.accountId, {
          person: byId.get(personId),
          latestRevision: latest.get(personId),
        })
      }
    }

    return profiles
  }
}
