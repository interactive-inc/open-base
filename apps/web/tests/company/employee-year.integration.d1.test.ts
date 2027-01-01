import { expect, test, vi } from "vitest"
import { runScheduledCompanyTodayRefresh } from "@/api/scheduled/run-company-today-refresh"
import { ResolveLiveEmployeeAccess } from "@open-base/core/company/workforce/interface/queries/resolve-live-employee-access"
import { captureMethod } from "@tests/capture-method"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { prepareReview } from "@tests/prepare-review"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { setupRecruitment } from "@tests/talent/recruitment.test-support"

test.each([false, true])(
  "採用から異動、退職、再雇用まで同じ人の承認履歴を守り、前の部署の権限と代理を引き継がない（対応の一時解除 %s）",
  async (disconnect) => {
    const { db, fixture, call, posting, application, step, list, person } = await setupRecruitment(
      undefined,
      "recruitment,inventory,offering",
    )
    const review = await prepareReview(fixture, call, "offer_review")
    const when = (days: number) => new Date(fixture.at.getTime() + days * 86400000).toISOString()
    const day = (days: number) =>
      new Date(Date.parse(when(days)) + 9 * 3600000).toISOString().slice(0, 10)
    const expectStatus = async (res: Response, status: number) =>
      expect(res.status, await res.clone().text()).toBe(status)

    // 採用担当兼人事管理者と、別々の台帳を読む二つの部署を用意する。
    const organizationId = CompanyOrganizationIdValue.DEFAULT
    const root = await publishCompanyRoot(db, {
      actorAccountId: person.accountId,
      recordedAt: fixture.at.getTime(),
    })
    const departments = ["TEAM-A", "TEAM-B"]
    await fixture.write(
      departments.map((code) => ({
        organizationId,
        revision: 1,
        state: "active" as const,
        effectiveFrom: CalendarDateValue.restore("2020-01-01"),
        effectiveTo: null,
        type: "organization-unit" as const,
        id: crypto.randomUUID(),
        attributes: {
          organizationUnitId: crypto.randomUUID(),
          code,
          officialName: code,
          kind: "TEAM",
          parentOrganizationUnitId: root.organizationUnitId,
        },
      })),
    )
    await db.batch([
      db
        .prepare(
          "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) SELECT ?,?,id,0 FROM system_iam_roles WHERE key = 'company:root'",
        )
        .bind(crypto.randomUUID(), person.accountId),
      ...departments.flatMap((code, index) => {
        const role = crypto.randomUUID()
        return [
          db
            .prepare(
              "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,?,'custom','Reader',0,0)",
            )
            .bind(role, "custom:" + role),
          ...(index === 0
            ? ["inventory:read", "employee:read", "application:read:all"]
            : ["offering:read"]
          ).map((key) =>
            db
              .prepare(
                "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)",
              )
              .bind(role, key),
          ),
          db
            .prepare(
              "INSERT INTO system_group_role_bindings(id,group_id,role_id,created_at) SELECT ?,id,?,0 FROM company_units WHERE code=?",
            )
            .bind(crypto.randomUUID(), role, code),
        ]
      }),
    ])

    // 内定の承認を取り、本人の承諾を受けて社員登録する。
    const applications = "talent/recruitments/applications"
    const as = (who: typeof person, days: number, path: string, body?: unknown) =>
      call(path, body, undefined, undefined, undefined, who, when(days))
    await expectStatus(await call("talent/recruitments/postings", posting), 200)
    const propose = async (days: number) => {
      const first = application({
        applied_on: day(days),
        candidate: {
          name: "Candidate " + days,
          email: "candidate" + days + "@example.com",
          phone: null,
          note: null,
        },
      })
      const interview = step(first, { type: "advanced" }, { stage: "Interview" })
      const offer = {
        conditions: posting.conditions,
        starts_on: day(days === 0 ? 0 : days + 30),
        response_due_on: day(days === 0 ? 0 : days + 14),
      }
      const proposed = step(
        interview,
        { type: "offer_proposed" },
        { status: "offer_proposed", offer },
      )
      for (const version of [first, interview, proposed]) {
        await expectStatus(await as(person, days, applications, version), 200)
      }
      const listed = await as(person, days, applications + "?id=" + first.id)
      await expectStatus(listed, 200)
      const body: { data: { approval_payload: Record<string, unknown> }[] } = await listed.json()
      const response = await as(person, days, review.applications, {
        template_code: "offer_review",
        payload: body.data[0]!.approval_payload,
      })
      await expectStatus(response, 201)
      const item: { id: number; decision_target: unknown } = await response.json()
      const offered = step(
        proposed,
        { type: "offered", application_number: item.id },
        { status: "offered" },
      )
      const issue = async (offset: number) =>
        expectStatus(
          await call(
            applications,
            offered,
            undefined,
            undefined,
            "offer_review@1",
            person,
            when(offset),
          ),
          200,
        )
      return { first, item, offered, issue }
    }
    const { first, item, offered, issue } = await propose(0)
    await review.approve(item, 1)
    await review.approve(item, 2)
    await issue(0)
    const accepted = step(
      offered,
      { type: "responded" },
      { status: "accepted", response: { answer: "accepted", responded_on: day(0) } },
    )
    await expectStatus(await call(applications, accepted), 200)
    const employeeCode = "E900"
    const revision = () =>
      db
        .prepare("SELECT revision FROM company_organizations WHERE id = ?")
        .bind(organizationId)
        .first<number>("revision")
    await expectStatus(
      await call("company/employee-registrations", {
        expected_company_revision: await revision(),
        code: employeeCode,
        name: first.candidate.name,
        email: first.candidate.email,
        oidc_subject: "example-employee",
        hire_on: day(0),
        employment_type: "FULL_TIME",
        department_code: departments[0],
      }),
      201,
    )
    const [row] = await list("company/employee-directory", "?q=" + employeeCode)
    expect(row).toMatchObject({ code: employeeCode })
    const employee = {
      employeeId: WorkforceIdValue.restore("employee", String(row!.id)),
      accountId: new AccountIdValue({ value: String(row!.account_id) }).value,
    }
    const handover = { employee_id: employee.employeeId, handed_over_on: day(0) }
    await expectStatus(
      await call(
        applications,
        step(accepted, { type: "handed_over" }, { status: "handed_over", handover }),
      ),
      200,
    )
    expect(await list(applications, "?id=" + first.id)).toMatchObject([
      { handover, approval: { application_number: item.id } },
    ])

    const access = async (days: number) =>
      Promise.all(
        ["commerce/inventory/items", "catalog/offerings"].map(
          async (path) => (await as(employee, days, path)).status,
        ),
      )
    const state = async (days: number) => {
      const response = await as(
        person,
        days,
        "company/employee-lifecycle/" + employeeCode + "/state",
      )
      await expectStatus(response, 200)
      const body: {
        employee_revision: number
        organization_revision: number
        employment_period_id: string | null
        status: string
        primary_assignment: unknown
      } = await response.json()
      return body
    }
    const execute = async (days: number, action: Record<string, unknown>) => {
      const before = await state(days)
      await expectStatus(
        await as(person, days, "company/personnel-action-executions", {
          action: { employeeCode, ...action },
          expected_company_revision: await revision(),
          expected_employee_revision: before.employee_revision,
          expected_organization_revision: before.organization_revision,
        }),
        201,
      )
    }
    const hire = await state(0)
    expect(hire.employment_period_id).toEqual(expect.any(String))
    expect(await access(0)).toEqual([200, 403])
    await execute(89, {
      kind: "transferred",
      eventOn: day(90),
      departmentCode: departments[1],
      positionCode: null,
      managerEmployeeCode: null,
    })
    expect(await access(89)).toEqual([200, 403])
    if (disconnect) {
      // 本人確認後、在籍の照会直前に、別の処理が新しい日の所属を反映する。
      const directory = "company/employee-directory"
      const approvals = "company/application-requests/admin"
      await expectStatus(await as(employee, 89, directory), 200)
      await expectStatus(await as(employee, 89, approvals), 200)
      const prototype = ResolveLiveEmployeeAccess.prototype
      const original = captureMethod(prototype, "resolveLiveEmployeeAccess")
      const read = vi
        .spyOn(prototype, "resolveLiveEmployeeAccess")
        .mockImplementationOnce(async function (this: ResolveLiveEmployeeAccess, id) {
          expect(
            await runScheduledCompanyTodayRefresh({
              env: fixture.context.env,
              clock: () => new Date(when(90)),
            }),
          ).toBe(true)
          return original(this, id)
        })
      try {
        await expectStatus(await as(employee, 90, directory), 403)
        expect(read).toHaveBeenCalled()
      } finally {
        read.mockRestore()
      }
      await expectStatus(await as(employee, 90, approvals), 403)
    }
    expect(await access(90)).toEqual([403, 200])
    // 本人がほかの内定の承認を代行した後、代理の期限が来る前に退職し再び雇用される。
    const delegationPath = "company/approval-delegations"
    const delegation = {
      delegate_employee_code: employeeCode,
      template_code: "offer_review",
      starts_at: when(251),
      ends_at: when(281),
    }
    await expectStatus(await as(fixture.people[1]!, 250, delegationPath, delegation), 201)
    await expectStatus(
      await as(employee, 250, delegationPath, {
        ...delegation,
        delegate_employee_code: "R4",
        starts_at: when(271),
      }),
      201,
    )
    const submit = async (days: number) => {
      const { item: result, issue } = await propose(days)
      const path = review.applications + "/" + result.id
      return {
        issue,
        approve: (who: typeof person, offset: number) =>
          as(who, offset, path + "/approve", {
            decision_target: result.decision_target,
            comment: "Reviewed",
          }),
        detail: (who: typeof person, offset: number) => as(who, offset, path),
        read: async (offset: number) => (await as(person, offset, path)).json(),
      }
    }
    const other = await submit(252)
    await expectStatus(await other.approve(employee, 252), 200)
    await expectStatus(await other.approve(fixture.people[2]!, 253), 200)
    await other.issue(253)
    const approved = await other.read(253)
    expect(approved).toMatchObject({
      status: "approved",
      workflow: {
        approvals: [
          { approver_name: first.candidate.name, represented_approver_name: "Member 1" },
          { approver_name: "Member 2" },
        ],
      },
    })
    await execute(258, { kind: "retired", retirementOn: day(260) })
    await execute(259, { kind: "rehire", eventOn: day(270), employmentType: "FULL_TIME" })
    const pending = await submit(260)
    await expectStatus(await pending.detail(employee, 260), 200)
    expect(await access(261)).toEqual([401, 401])
    expect(await other.read(261)).toEqual(approved)
    if (disconnect) {
      const path = "company/account-employee-links"
      const headers = { "x-company-organization-id": organizationId }
      const response = await call(
        path,
        undefined,
        undefined,
        undefined,
        undefined,
        person,
        when(261),
        headers,
      )
      await expectStatus(response, 200)
      const links: {
        resources: { id: string; attributes: { accountId: string; employeeId: string } }[]
      } = await response.json()
      const link = links.resources.find(
        (entry) => entry.attributes.accountId === employee.accountId,
      )!
      const writeLink = async (days: number, state: "void" | "active", version: number) =>
        expectStatus(
          await call(
            path,
            {
              reason: "Update correspondence",
              resources: [
                {
                  organizationId,
                  type: "account-employee-link",
                  id: link.id,
                  revision: version,
                  state,
                  effectiveFrom: day(days),
                  effectiveTo: null,
                  attributes: link.attributes,
                },
              ],
            },
            undefined,
            undefined,
            undefined,
            person,
            when(days),
            { ...headers, "if-match": String(await revision()) },
          ),
          201,
        )
      await writeLink(261, "void", 2)
      expect(await access(270)).toEqual([401, 401])
      await writeLink(270, "active", 3)
    }
    expect(await access(270)).toEqual([403, 403])
    const rehire = await state(270)
    expect(rehire).toMatchObject({
      employment_period_id: expect.any(String),
      primary_assignment: null,
    })
    expect(rehire.employment_period_id).not.toBe(hire.employment_period_id)
    expect(await other.read(270)).toEqual(approved)
    await expectStatus(await pending.detail(employee, 270), 403)
    await expectStatus(await pending.approve(employee, 270), 403)
    const previous = await as(employee, 270, delegationPath)
    expect(await previous.json()).toMatchObject({
      data: [
        { cancelled_at: when(disconnect ? 261 : 270) },
        { cancelled_at: when(disconnect ? 261 : 270) },
      ],
    })
    await expectStatus(
      await as(fixture.people[1]!, 270, delegationPath, { ...delegation, starts_at: when(271) }),
      201,
    )
    await expectStatus(await pending.approve(employee, 271), 200)
    await expectStatus(await pending.approve(fixture.people[2]!, 272), 200)
    await pending.issue(272)
    expect(await pending.read(365)).toMatchObject({ status: "approved" })
    expect(await other.read(365)).toEqual(approved)
  },
)
