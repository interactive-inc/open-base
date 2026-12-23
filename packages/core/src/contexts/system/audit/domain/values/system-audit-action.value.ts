/** Systemが自ら記録する監査actionの唯一の語彙。新しいactionはここへ追加してから使う。 */
const actions = Object.freeze({
  authPasskeyEnrollmentCompleted: "auth.passkey_enrollment.completed",
  authPasskeyEnrollmentIssued: "auth.passkey_enrollment.issued",
  attachmentRead: "attachment.read",
  authMachineCredentialCreated: "auth.machine_credential.created",
  authMachineCredentialRevoked: "auth.machine_credential.revoked",
  authMachineTokenIssued: "auth.machine_token.issued",
  authPasswordResetCompleted: "auth.password_reset.completed",
  authPasswordResetRequested: "auth.password_reset.requested",
  authSessionCliLoginDenied: "auth.session.cli_login_denied",
  authSessionIdentityLoginDenied: "auth.session.identity_login_denied",
  authStepUpIssued: "auth.step_up.issued",
  systemAccountCreated: "system.account.created",
  systemAccountProvisioned: "system.account.provisioned",
  systemAccountStatusUpdated: "system.account.status_updated",
  systemAttachmentErasureDecided: "system.attachment.erasure.decided",
  systemAttachmentErasureRequested: "system.attachment.erasure.requested",
  systemAttachmentKeyDestroyed: "system.attachment.key.destroyed",
  systemAttachmentPreservationCreated: "system.attachment.preservation.created",
  systemAttachmentPreservationReleased: "system.attachment.preservation.released",
  systemAuditDetail: "system.audit.detail",
  systemAuditDisclosurePublished: "system.audit.disclosure.published",
  systemAuditList: "system.audit.list",
  systemBootstrapCompleted: "system.bootstrap.completed",
  systemConnectorCreated: "system.connector.created",
  systemConnectorUpdated: "system.connector.updated",
  systemIamRoleCreated: "system.iam.role.created",
  systemIamRoleDeleted: "system.iam.role.deleted",
  systemIamRoleUpdated: "system.iam.role.updated",
  systemIamRoleBindingCreated: "system.iam.role_binding.created",
  systemIamRoleBindingRevoked: "system.iam.role_binding.revoked",
  systemIdentityAttached: "system.identity.attached",
  systemIdentityCreated: "system.identity.created",
  systemIdentityRevoked: "system.identity.revoked",
  systemPasswordCredentialReset: "system.password_credential.reset",
  systemPrincipalCreated: "system.principal.created",
  systemPrincipalRenamed: "system.principal.renamed",
  systemProposalHistoryRead: "system.proposal.history.read",
  systemRecordDisclosed: "system.record.disclosed",
  systemRecordDisclosurePolicyPublished: "system.record.disclosure_policy.published",
  systemRecordDossierExported: "system.record.dossier.exported",
  systemRecordPreserved: "system.record.preserved",
  systemRecordRetirementPageVerified: "system.record.retirement.page.verified",
  systemRecordRetirementPlanCreated: "system.record.retirement.plan.created",
  systemRecordSearched: "system.record.searched",
  systemRecordSourceFreezeCreated: "system.record.source.freeze.created",
  systemRecordSourceFreezeReleased: "system.record.source.freeze.released",
  systemRecordSourceRetired: "system.record.source.retired",
  systemWorkAccept: "system.work.accept",
  systemWorkAcceptHandover: "system.work.accept_handover",
  systemWorkApprove: "system.work.approve",
  systemWorkCancel: "system.work.cancel",
  systemWorkCreate: "system.work.create",
  systemWorkDeclineHandover: "system.work.decline_handover",
  systemWorkEvidenceRead: "system.work.evidence.read",
  systemWorkRequestHandover: "system.work.request_handover",
  systemWorkReturn: "system.work.return",
  systemWorkSubmit: "system.work.submit",
} as const)

type Props = Readonly<{ name: keyof typeof actions }>

/** Systemの監査に残す操作。語彙に無い名前は型で弾き、保存する文字列はここからだけ得る。 */
export class SystemAuditActionValue {
  readonly value: (typeof actions)[keyof typeof actions]

  constructor(props: Props) {
    this.value = actions[props.name]
    Object.freeze(this)
  }
}
