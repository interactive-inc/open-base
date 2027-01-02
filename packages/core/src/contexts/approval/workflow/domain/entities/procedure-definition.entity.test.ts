import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { describe, expect, test } from "vitest"
import { InvalidSystemProposalError } from "@open-base/core/approval/workflow/domain/errors"
import { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"

const accountId = new AccountIdValue({ value: "d5858208-e680-4db8-a05d-8bf4f900c24e" }).value

describe("ProcedureDefinitionEntity", () => {
  test("入力契約と判断方針をcanonical JSONへ固定する", () => {
    const definition = ProcedureDefinitionEntity.create({
      key: "change",
      revision: 1,
      title: "Change",
      category: "operation",
      description: null,
      inputSchema: { required: ["reason"], type: "object" },
      decisionPolicy: { steps: [{ key: "review", owner: "authority" }] },
      completionOperationKey: "apply-change",
      createdByAccountId: accountId,
      createdAt: new Date(100),
    })

    expect(definition).toBeInstanceOf(ProcedureDefinitionEntity)
    if (!(definition instanceof ProcedureDefinitionEntity)) {
      return
    }
    expect(definition.inputSchemaJson).toBe('{"required":["reason"],"type":"object"}')
    expect(definition.decisionPolicyJson).toBe('{"steps":[{"key":"review","owner":"authority"}]}')
  })

  test("不正なkeyと時刻を拒否する", () => {
    const definition = ProcedureDefinitionEntity.create({
      key: "Invalid Key",
      revision: 1,
      title: "Change",
      category: "operation",
      description: null,
      inputSchema: {},
      decisionPolicy: {},
      completionOperationKey: null,
      createdByAccountId: accountId,
      createdAt: new Date(Number.NaN),
    })

    expect(definition).toBeInstanceOf(InvalidSystemProposalError)
  })
})
