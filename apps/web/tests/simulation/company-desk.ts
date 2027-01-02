import { approvalFields } from "@tests/approval-fields"
import type { Json, Member, SimulatedCompany } from "@tests/simulation/simulated-company"

type Review = keyof typeof approvalFields

const settingOf = {
  quotation_review: "SALES_QUOTATION_PROCEDURE",
  contract_review: "CONTRACT_APPROVAL_PROCEDURE",
  purchase_review: "PURCHASE_REQUEST_PROCEDURE",
  credit_limit_review: "CREDIT_LIMIT_APPROVAL_PROCEDURE",
  journal_review: "JOURNAL_APPROVAL_PROCEDURE",
  invoice_review: "INVOICE_APPROVAL_PROCEDURE",
  expense_review: "EXPENSE_APPROVAL_PROCEDURE",
  payment_request_review: "PAYMENT_REQUEST_APPROVAL_PROCEDURE",
  budget_review: "BUDGET_APPROVAL_PROCEDURE",
  fixed_asset_review: "FIXED_ASSET_APPROVAL_PROCEDURE",
} as const

type Procedure = keyof typeof settingOf

export type Decision = Readonly<{
  id: number
  key: Procedure
  payload: Json
  applicant: string
  approver: string
  comment: string
  on: string
}>

const uuid = () => crypto.randomUUID()

/** 一つの会社の中で、人が毎日する仕事。どれも実在する入口だけを使い、二つ以上の業務をまたぐ順番を一か所に書く。 */
export function openDesk(company: SimulatedCompany) {
  const { ask, founder, settings } = company
  /** 人が下した判断の控え。一年の後に、製品の記録から同じ答えが出るかを確かめる。 */
  const decisions: Decision[] = []

  /** 権限の並びからロールを作り、番号を返す。 */
  const role = async (key: string, name: string, permissions: readonly string[]) =>
    (
      await ask(
        founder,
        "system/roles",
        { key, name, description: null, permission_keys: permissions },
        { stepUp: true },
      )
    ).id as string

  const assign = (member: Member, roleId: string) =>
    ask(
      founder,
      `system/accounts/${member.accountId}/role-bindings`,
      { role_id: roleId, resource: null },
      { stepUp: true },
    )

  /** 入社の登録。アカウントと従業員を同時に作る。 */
  const hire = async (
    code: string,
    name: string,
    options: { on?: string; type?: string; department?: string; manager?: string } = {},
  ): Promise<Member> => {
    await ask(
      founder,
      "company/employee-registrations",
      {
        expected_company_revision: await company.revision(founder),
        code,
        name,
        email: code.toLowerCase() + "@example.com",
        oidc_subject: code.toLowerCase(),
        hire_on: options.on ?? company.today(),
        employment_type: options.type ?? "FULL_TIME",
        department_code: options.department ?? null,
        manager_employee_code: options.manager ?? null,
      },
      { stepUp: true },
    )
    const listed = await ask(founder, "company/employee-directory?q=" + code)
    const row = (listed.data as Json[]).find((entry) => entry.code === code)
    if (row === undefined) {
      throw new Error("名簿に入社した人がいません " + code)
    }

    return { code, name, accountId: row.account_id, employeeId: row.id }
  }

  /** 人事の発令。今の版を読んでから確定する。 */
  const personnel = async (member: Member, action: Json) => {
    const state = await ask(founder, `company/employee-lifecycle/${member.code}/state`)

    return ask(founder, "company/personnel-action-executions", {
      action: { employeeCode: member.code, ...action },
      expected_company_revision: await company.revision(founder),
      expected_employee_revision: state.employee_revision,
      expected_organization_revision: state.organization_revision,
    })
  }

  /** 承認の手続きを公開し、配備の設定へ書く。 */
  const procedure = async (key: Procedure, approvers: readonly Member[]) => {
    await ask(founder, "company/application-templates", {
      code: key,
      name: key,
      category: "review",
      schema_json: {
        fields: approvalFields[key as Review].map((id) => ({
          id,
          label: id,
          type: id.endsWith("_revision") || id.endsWith("_minor") ? "number" : "text",
          required: true,
          description: null,
          options: null,
        })),
      },
    })
    const saved = await ask(
      founder,
      `company/application-templates/${key}/workflow`,
      {
        version: 1,
        steps: [
          {
            key: "review",
            name: "確認",
            approvers: approvers.map((member) => ({
              type: "employee",
              employee_code: member.code,
            })),
            rejection_behavior: "return",
          },
        ],
        expected_revision: 0,
      },
      { method: "PUT" },
    )
    // 見積の手続きだけは、承認できる通貨も設定に書く。
    const currency = key === "quotation_review" ? ":JPY" : ""
    settings[settingOf[key]] = `${key}@${saved.procedure_revision}${currency}`
  }

  const submit = async (member: Member, key: Procedure, payload: Json): Promise<Json> => ({
    ...(await ask(member, "company/application-requests", { template_code: key, payload })),
    asked: { key, payload, applicant: member.name },
  })

  const decide = async (
    approver: Member,
    application: Json,
    comment = "内容を確かめて承認した",
  ) => {
    await ask(approver, `company/application-requests/${application.id}/approve`, {
      decision_target: application.decision_target,
      comment,
    })
    decisions.push({
      id: application.id,
      key: application.asked.key,
      payload: application.asked.payload,
      applicant: application.asked.applicant,
      approver: approver.name,
      comment,
      on: company.today(),
    })
  }

  /** 今の版の本文を申請し、別の人が承認する。申請の番号を返す。 */
  const approval = async (
    applicant: Member,
    approver: Member,
    key: Procedure,
    path: string,
  ): Promise<number> => {
    const listed = await ask(applicant, path)
    const application = await submit(applicant, key, listed.data[0].approval_payload)
    await decide(approver, application)

    return application.id
  }

  /** ファイルを預け、記録に付けるときの形で返す。 */
  const upload = async (member: Member, name: string, text: string) => {
    const raw = new TextEncoder().encode("%PDF-1.7 " + text)
    const stored = await ask(
      member,
      "system/attachments?file_name=" + encodeURIComponent(name),
      undefined,
      {
        raw,
        headers: { "content-type": "application/pdf", "content-length": String(raw.byteLength) },
      },
    )

    return {
      attachment_id: stored.id as string,
      sha256: stored.sha256 as string,
      file_name: name,
      content_type: "application/pdf",
      byte_size: raw.byteLength,
    }
  }

  return {
    uuid,
    decisions,
    role,
    assign,
    hire,
    personnel,
    procedure,
    submit,
    decide,
    approval,
    upload,
  }
}

export type Desk = ReturnType<typeof openDesk>
