import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/api/http/system/system-factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import {
  SystemForbiddenError,
  SystemNotFoundError,
  SystemProposalHistoryUnavailableError,
} from "@/api/http/system/errors"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { CanReadSystemProposalHistoryService } from "@open-base/core/system/workflow/domain/services/can-read-system-proposal-history.service"
import { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/permissions"

const canReadSystemProposalHistoryService = new CanReadSystemProposalHistoryService()

// @authorization service - System自身の案件だけを権限・参加関係・監査で開示し、他contextの案件は所有者の認可に委ねる
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "param",
    z.object({
      number: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      version: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const authentication = context.var.bearerReadAuthentication
    if (authentication === undefined) {
      throw new SystemForbiddenError()
    }
    const at = context.var.now()
    const authorizeSystemRead = new AuthorizeSystemRead(context)
    const authorization = await authorizeSystemRead.execute({ authentication, at })
    if (authorization instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    if (
      authorization === null ||
      !authorization.permissionKeys.has(SystemFeaturePermission.PROCEDURE_READ.key)
    ) {
      throw new SystemForbiddenError()
    }
    const parameters = context.req.valid("param")
    const systemD1ProposalAdapter = new SystemProposals(context)
    const reader = systemD1ProposalAdapter.withVisibility({
      visibleSubjectContexts: ["system"],
    })
    const located = await reader.findByNumber(parameters.number, parameters.version)
    if (located instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    if (located === null) {
      throw new SystemNotFoundError()
    }
    const requireSystemCaseAccess = new RequireSystemCaseAccess(context)
    const guard = await requireSystemCaseAccess.prepare({
      caseId: located.caseId,
      accountId: authentication.accountId,
      at,
    })
    if (guard instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    // 最初の照会は案件の識別だけに使い、状態の固定後に開示内容を読み直す。
    const proposal = await reader.findByNumber(parameters.number, parameters.version)
    if (proposal instanceof Error || proposal === null || proposal.caseId !== located.caseId) {
      throw new SystemProposalHistoryUnavailableError()
    }
    const attestations = await reader.listAttestations(proposal.caseId)
    const tasks = await reader.listTasks(proposal.caseId)
    if (attestations instanceof Error || tasks instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    const allowed = canReadSystemProposalHistoryService.allows({
      permissionKeys: authorization.permissionKeys,
      accountId: authentication.accountId,
      createdByAccountId: proposal.createdByAccountId,
      attestations,
    })
    const now = context.var.now()
    const assertions = authorization.assertions(now)
    if (assertions instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    const record = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: authentication.accountId,
      action: new SystemAuditActionValue({ name: "systemProposalHistoryRead" }).value,
      targetType: "system:proposal",
      targetId: proposal.proposalId,
      outcome: allowed ? "succeeded" : "denied",
      reasonCode: allowed ? null : "not_participant",
      authorizationJson: JSON.stringify({
        required_permission_keys: [
          SystemFeaturePermission.PROCEDURE_READ.key,
          ...(authorization.permissionKeys.has(SystemFeaturePermission.PROCEDURE_READ_ALL.key)
            ? [SystemFeaturePermission.PROCEDURE_READ_ALL.key]
            : []),
        ],
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({
        number: proposal.number,
        version: proposal.version,
        digest: proposal.digest,
      }),
      occurredAt: now,
    })
    if (record instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    const verified = await ProposalEntity.restore({
      id: proposal.proposalId,
      seriesId: proposal.seriesId,
      version: proposal.version,
      procedureKey: proposal.procedureKey,
      procedureRevision: proposal.procedureRevision,
      bodyJson: proposal.bodyJson,
      digest: proposal.digest,
      createdByAccountId: proposal.createdByAccountId,
      supersedesProposalId: proposal.supersedesProposalId,
      createdAt: proposal.createdAt,
    })
    if (verified instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    const systemAuditEventRepository = new SystemAuditWriter(context)
    const audit = await systemAuditEventRepository.append(
      record,
      [...assertions, guard(now)],
      [...assertions, guard(now)],
    )
    if (audit instanceof Error) {
      throw new SystemProposalHistoryUnavailableError()
    }
    if (!allowed) {
      throw new SystemForbiddenError()
    }
    return context.json(
      {
        number: proposal.number,
        proposal_id: verified.id,
        series_id: verified.seriesId,
        version: verified.version,
        supersedes_proposal_id: verified.supersedesProposalId,
        procedure_key: verified.procedureKey,
        procedure_revision: verified.procedureRevision,
        procedure_definition: {
          key: verified.procedureKey,
          revision: verified.procedureRevision,
          title: proposal.title,
          category: proposal.category,
          description: proposal.description,
          input_schema_json: proposal.inputSchemaJson,
          decision_policy_json: proposal.decisionPolicyJson,
          completion_operation_key: proposal.completionOperationKey,
        },
        body_json: verified.bodyJson,
        digest: verified.digest,
        created_by_account_id: verified.createdByAccountId,
        created_at: verified.createdAt.toISOString(),
        case: {
          id: proposal.caseId,
          status: proposal.status,
          updated_at: proposal.updatedAt.toISOString(),
        },
        tasks,
        attestations,
      },
      200,
    )
  },
)
