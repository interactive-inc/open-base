import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import {
  SystemForbiddenError,
  SystemNotFoundError,
  SystemProposalHistoryUnavailableError,
} from "@/lib/system/errors"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { SystemD1ProposalAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-proposal.adapter"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { CanReadSystemProposalHistoryService } from "@open-base/core/system/workflow/domain/services/can-read-system-proposal-history.service"
import { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/access/system-feature-permission"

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
    const systemD1ProposalAdapter = new SystemD1ProposalAdapter(context)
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
    const record = createAuditEvent(context.var.uuid(), {
      actorAccountId: authentication.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemProposalHistoryRead,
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
    const systemAuditEventRepository = new SystemAuditEventRepository(context)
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
