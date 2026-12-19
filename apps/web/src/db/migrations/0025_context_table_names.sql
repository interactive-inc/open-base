-- 表と付属する索引・trigger・viewの名前を、所有するcontextの名前へそろえる。
-- 業務の表は context の名前を接頭辞にする（decision 004）。
-- この trigger は open-base に無い表を参照するため、表の改名で行う schema の検証に通らない。改名の間だけ外し、同じ定義で戻す。
DROP TRIGGER governance_responsibility_cutover_coverage_guard;
--> statement-breakpoint
ALTER TABLE system_work_evidence RENAME TO task_evidence;
--> statement-breakpoint
ALTER TABLE system_work_item_revisions RENAME TO task_revisions;
--> statement-breakpoint
ALTER TABLE system_work_items RENAME TO tasks;
--> statement-breakpoint
ALTER TABLE performance_review_cycles RENAME TO review_cycles;
--> statement-breakpoint
ALTER TABLE performance_review_sheets RENAME TO review_sheets;
--> statement-breakpoint
ALTER TABLE performance_review_sheet_revisions RENAME TO review_sheet_revisions;
--> statement-breakpoint
ALTER TABLE client_project_records RENAME TO project_records;
--> statement-breakpoint
ALTER TABLE client_project_revisions RENAME TO project_revisions;
--> statement-breakpoint
ALTER TABLE customer_catalog_revisions RENAME TO counterparty_catalog_revisions;
--> statement-breakpoint
ALTER TABLE work_execution_definitions RENAME TO routine_definitions;
--> statement-breakpoint
ALTER TABLE work_execution_runs RENAME TO routine_runs;
--> statement-breakpoint
ALTER TABLE app_events RENAME TO collection_events;
--> statement-breakpoint
ALTER TABLE app_versions RENAME TO collection_versions;
--> statement-breakpoint
ALTER TABLE app_publications RENAME TO collection_publications;
--> statement-breakpoint
ALTER TABLE app_fields RENAME TO collection_fields;
--> statement-breakpoint
ALTER TABLE app_records RENAME TO collection_records;
--> statement-breakpoint
ALTER TABLE app_values RENAME TO collection_values;
--> statement-breakpoint
ALTER TABLE app_record_links RENAME TO collection_record_links;
--> statement-breakpoint
ALTER TABLE app_employee_links RENAME TO collection_employee_links;
--> statement-breakpoint
ALTER TABLE app_migration_rows RENAME TO collection_migration_rows;
--> statement-breakpoint
ALTER TABLE app_agent_grants RENAME TO collection_agent_grants;
--> statement-breakpoint
ALTER TABLE app_agent_revocations RENAME TO collection_agent_revocations;
--> statement-breakpoint
ALTER TABLE app_audit_queue RENAME TO collection_audit_queue;
--> statement-breakpoint
ALTER TABLE app_audit_receipts RENAME TO collection_audit_receipts;
--> statement-breakpoint
ALTER TABLE app_history_exceptions RENAME TO collection_history_exceptions;
--> statement-breakpoint
ALTER TABLE app_exception_actions RENAME TO collection_exception_actions;
--> statement-breakpoint
ALTER TABLE app_audit_verification RENAME TO collection_audit_verification;
--> statement-breakpoint
ALTER TABLE asset_catalog_revisions RENAME TO equipment_catalog_revisions;
--> statement-breakpoint
ALTER TABLE article_catalog_revisions RENAME TO document_catalog_revisions;
--> statement-breakpoint
ALTER TABLE response_catalog_revisions RENAME TO survey_response_catalog_revisions;
--> statement-breakpoint
DROP VIEW client_project_current;
--> statement-breakpoint
CREATE VIEW project_current AS
SELECT record.id, record.kind, record.employee_id, history.*
FROM project_records record JOIN project_revisions history
  ON history.record_id = record.id
WHERE history.revision = (SELECT max(latest.revision) FROM project_revisions latest WHERE latest.record_id = record.id);
--> statement-breakpoint
DROP INDEX system_work_evidence_work_idx;
--> statement-breakpoint
CREATE INDEX task_evidence_work_idx ON task_evidence(work_item_id, attachment_id);
--> statement-breakpoint
DROP INDEX system_work_items_accountable_idx;
--> statement-breakpoint
CREATE INDEX tasks_accountable_idx ON task_revisions(accountable_account_id, work_item_id, revision);
--> statement-breakpoint
DROP INDEX system_work_items_assignee_idx;
--> statement-breakpoint
CREATE INDEX tasks_assignee_idx ON task_revisions(assignee_account_id, work_item_id, revision);
--> statement-breakpoint
DROP INDEX performance_review_sheets_owner;
--> statement-breakpoint
CREATE INDEX review_sheets_owner ON review_sheets(owner_account_id, updated_at DESC);
--> statement-breakpoint
DROP INDEX client_project_records_by_kind;
--> statement-breakpoint
CREATE INDEX project_records_by_kind ON project_records(kind, id);
--> statement-breakpoint
DROP INDEX client_project_revisions_by_project;
--> statement-breakpoint
CREATE INDEX project_revisions_by_project ON project_revisions(project_id, record_id, revision);
--> statement-breakpoint
DROP INDEX work_execution_definitions_agent;
--> statement-breakpoint
CREATE INDEX routine_definitions_agent ON routine_definitions(agent_id, slug);
--> statement-breakpoint
DROP INDEX work_execution_runs_received;
--> statement-breakpoint
CREATE INDEX routine_runs_received ON routine_runs(received_at DESC, reporter_account_id, id);
--> statement-breakpoint
DROP INDEX app_events_unique_command;
--> statement-breakpoint
CREATE UNIQUE INDEX collection_events_unique_command ON collection_events (organization_id,app_id,command_id);
--> statement-breakpoint
DROP INDEX app_records_owner;
--> statement-breakpoint
CREATE INDEX collection_records_owner ON collection_records (organization_id,app_id,collection_id,owner_id,state,record_id);
--> statement-breakpoint
DROP INDEX app_records_unique_version;
--> statement-breakpoint
CREATE UNIQUE INDEX collection_records_unique_version ON collection_records (organization_id,app_id,collection_id,record_id,version);
--> statement-breakpoint
DROP INDEX app_values_unique_claim;
--> statement-breakpoint
CREATE UNIQUE INDEX collection_values_unique_claim ON collection_values (organization_id,app_id,collection_id,field_id,claim);
--> statement-breakpoint
DROP INDEX app_values_text;
--> statement-breakpoint
CREATE INDEX collection_values_text ON collection_values (organization_id,app_id,collection_id,field_id,scalar,record_id);
--> statement-breakpoint
DROP INDEX app_values_number;
--> statement-breakpoint
CREATE INDEX collection_values_number ON collection_values (organization_id,app_id,collection_id,field_id,numeric_value,record_id);
--> statement-breakpoint
DROP INDEX app_record_links_unique_target;
--> statement-breakpoint
CREATE UNIQUE INDEX collection_record_links_unique_target ON collection_record_links (organization_id,app_id,collection_id,record_id,version,field_id,target_record_id);
--> statement-breakpoint
DROP INDEX app_record_links_reverse;
--> statement-breakpoint
CREATE INDEX collection_record_links_reverse ON collection_record_links (organization_id,app_id,target_id,target_record_id,collection_id,field_id);
--> statement-breakpoint
DROP INDEX app_employee_links_unique_target;
--> statement-breakpoint
CREATE UNIQUE INDEX collection_employee_links_unique_target ON collection_employee_links (organization_id,app_id,collection_id,record_id,version,field_id,employee_id);
--> statement-breakpoint
DROP INDEX app_employee_links_reverse;
--> statement-breakpoint
CREATE INDEX collection_employee_links_reverse ON collection_employee_links (organization_id,app_id,employee_id,collection_id,field_id);
--> statement-breakpoint
DROP INDEX app_values_lookup;
--> statement-breakpoint
CREATE UNIQUE INDEX collection_values_lookup ON collection_values (organization_id,app_id,collection_id,record_id,field_id);
--> statement-breakpoint
DROP INDEX app_history_exceptions_expiry;
--> statement-breakpoint
CREATE INDEX collection_history_exceptions_expiry ON collection_history_exceptions(expires_at,id);
--> statement-breakpoint
DROP INDEX asset_tag_once;
--> statement-breakpoint
CREATE UNIQUE INDEX equipment_tag_once ON equipment_catalog_revisions(json_extract(snapshot_json,'$.tag')) WHERE revision=1;
--> statement-breakpoint
DROP INDEX article_owner;
--> statement-breakpoint
CREATE INDEX document_owner ON document_catalog_revisions(json_extract(snapshot_json,'$.owner_id'),record_id,revision);
--> statement-breakpoint
DROP INDEX response_per_survey;
--> statement-breakpoint
CREATE UNIQUE INDEX survey_response_per_survey ON survey_response_catalog_revisions(json_extract(snapshot_json,'$.survey_id'),json_extract(snapshot_json,'$.employee_id')) WHERE revision=1;
--> statement-breakpoint
DROP INDEX response_employee;
--> statement-breakpoint
CREATE INDEX survey_response_employee ON survey_response_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),record_id,revision);
--> statement-breakpoint
DROP TRIGGER system_work_evidence_delete;
--> statement-breakpoint
CREATE TRIGGER task_evidence_delete BEFORE DELETE ON task_evidence
BEGIN
  SELECT RAISE(ABORT, 'work item records are immutable');
END;
--> statement-breakpoint
DROP TRIGGER system_work_evidence_insert;
--> statement-breakpoint
CREATE TRIGGER task_evidence_insert BEFORE INSERT ON task_evidence
BEGIN
  SELECT RAISE(ABORT, 'work_item_evidence_unavailable') WHERE NOT EXISTS (
    SELECT 1 FROM task_revisions revision, json_each(revision.snapshot_json,'$.result.evidence') evidence
    JOIN system_attachments attachment ON attachment.id=json_extract(evidence.value,'$.attachmentId')
    WHERE revision.command_id=NEW.command_id AND revision.work_item_id=NEW.work_item_id AND revision.action='submit'
      AND revision.actor_account_id=NEW.submitted_by_account_id AND revision.recorded_at=NEW.created_at
      AND attachment.id=NEW.attachment_id AND attachment.owner_account_id=NEW.submitted_by_account_id
      AND attachment.status='pending' AND attachment.linked_at IS NULL AND attachment.erased_at IS NULL
      AND attachment.wrapped_dek IS NOT NULL AND attachment.plaintext_sha256=NEW.plaintext_sha256
      AND json_extract(evidence.value,'$.sha256')=NEW.plaintext_sha256 AND attachment.created_at<=NEW.created_at
  );
END;
--> statement-breakpoint
DROP TRIGGER system_work_evidence_update;
--> statement-breakpoint
CREATE TRIGGER task_evidence_update BEFORE UPDATE ON task_evidence
BEGIN
  SELECT RAISE(ABORT, 'work item records are immutable');
END;
--> statement-breakpoint
DROP TRIGGER system_work_item_revisions_delete;
--> statement-breakpoint
CREATE TRIGGER task_revisions_delete BEFORE DELETE ON task_revisions
BEGIN
  SELECT RAISE(ABORT, 'work item records are immutable');
END;
--> statement-breakpoint
DROP TRIGGER system_work_item_revisions_identity_update;
--> statement-breakpoint
CREATE TRIGGER task_revisions_identity_update
BEFORE UPDATE OF id ON task_revisions
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'record_identity_immutable'); END;
--> statement-breakpoint
DROP TRIGGER system_work_item_revisions_update;
--> statement-breakpoint
CREATE TRIGGER task_revisions_update BEFORE UPDATE ON task_revisions
BEGIN
  SELECT RAISE(ABORT, 'work item records are immutable');
END;
--> statement-breakpoint
DROP TRIGGER system_work_items_delete;
--> statement-breakpoint
CREATE TRIGGER tasks_delete BEFORE DELETE ON tasks
BEGIN
  SELECT RAISE(ABORT, 'work item records are immutable');
END;
--> statement-breakpoint
DROP TRIGGER system_work_items_update;
--> statement-breakpoint
CREATE TRIGGER tasks_update BEFORE UPDATE ON tasks
BEGIN
  SELECT RAISE(ABORT, 'work item records are immutable');
END;
--> statement-breakpoint
DROP TRIGGER system_work_revision_insert;
--> statement-breakpoint
CREATE TRIGGER task_revision_insert BEFORE INSERT ON task_revisions
BEGIN
  SELECT RAISE(ABORT, 'work_item_shape_invalid')
  WHERE NOT COALESCE((
    (SELECT count(*) FROM json_each(NEW.snapshot_json)) = 23
    AND NOT EXISTS (SELECT 1 FROM json_each(NEW.snapshot_json) WHERE key NOT IN ('id','revision','commandId','requestDigest','action','title','instructions','acceptanceCriteria','dueAt','previousRevisionId','createdBy','createdAt','assignee','accountable','state','result','handover','actor','authentication','recovery','reason','recordedAt','auditEventId'))
    AND json_extract(NEW.snapshot_json, '$.id') IS NEW.work_item_id
    AND json_extract(NEW.snapshot_json, '$.revision') IS NEW.revision
    AND json_extract(NEW.snapshot_json, '$.commandId') IS NEW.command_id
    AND json_extract(NEW.snapshot_json, '$.action') IS NEW.action
    AND json_extract(NEW.snapshot_json, '$.state') IS NEW.state
    AND json_extract(NEW.snapshot_json, '$.actor.accountId') IS NEW.actor_account_id
    AND json_extract(NEW.snapshot_json, '$.actor.principalId') IS NEW.actor_principal_id
    AND json_extract(NEW.snapshot_json, '$.accountable.accountId') IS NEW.accountable_account_id
    AND json_extract(NEW.snapshot_json, '$.accountable.principalId') IS NEW.accountable_principal_id
    AND json_extract(NEW.snapshot_json, '$.assignee.accountId') IS NEW.assignee_account_id
    AND json_extract(NEW.snapshot_json, '$.assignee.principalId') IS NEW.assignee_principal_id
    AND json_extract(NEW.snapshot_json, '$.auditEventId') IS NEW.audit_event_id
    AND json_extract(NEW.snapshot_json, '$.recordedAt') IS strftime('%Y-%m-%dT%H:%M:%fZ', NEW.recorded_at / 1000.0, 'unixepoch')
    AND json_type(NEW.snapshot_json, '$.requestDigest') IS 'text' AND length(json_extract(NEW.snapshot_json, '$.requestDigest')) = 64 AND json_extract(NEW.snapshot_json, '$.requestDigest') NOT GLOB '*[^0-9a-f]*'
    AND json_type(NEW.snapshot_json, '$.recovery') IN ('true','false')
    AND json_type(NEW.snapshot_json, '$.reason') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.reason'))) BETWEEN 1 AND 1000
    AND json_type(NEW.snapshot_json, '$.authentication') IS 'object' AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.authentication')) = 3
    AND json_type(NEW.snapshot_json, '$.authentication.tokenVersion') IS 'integer' AND json_extract(NEW.snapshot_json, '$.authentication.tokenVersion') BETWEEN 0 AND 9007199254740991
    AND (json_type(NEW.snapshot_json, '$.authentication.credentialId') IS 'null' OR (json_type(NEW.snapshot_json, '$.authentication.credentialId') IS 'text' AND length(json_extract(NEW.snapshot_json, '$.authentication.credentialId')) BETWEEN 1 AND 255))
    AND (json_type(NEW.snapshot_json, '$.authentication.stepUpGrantId') IS 'null' OR (json_type(NEW.snapshot_json, '$.authentication.stepUpGrantId') IS 'text' AND length(json_extract(NEW.snapshot_json, '$.authentication.stepUpGrantId')) BETWEEN 1 AND 255))
    AND json_type(NEW.snapshot_json, '$.createdBy') IS 'object' AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.createdBy')) = 3
    AND json_type(NEW.snapshot_json, '$.createdBy.kind') IS 'text' AND json_extract(NEW.snapshot_json, '$.createdBy.kind') IN ('human')
    AND json_type(NEW.snapshot_json, '$.createdBy.accountId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.createdBy.accountId'))) BETWEEN 1 AND 255
    AND json_type(NEW.snapshot_json, '$.createdBy.principalId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.createdBy.principalId'))) BETWEEN 1 AND 255
    AND json_type(NEW.snapshot_json, '$.actor') IS 'object' AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.actor')) = 3
    AND json_type(NEW.snapshot_json, '$.actor.kind') IS 'text' AND json_extract(NEW.snapshot_json, '$.actor.kind') IN ('human','agent')
    AND json_type(NEW.snapshot_json, '$.actor.accountId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.actor.accountId'))) BETWEEN 1 AND 255
    AND json_type(NEW.snapshot_json, '$.actor.principalId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.actor.principalId'))) BETWEEN 1 AND 255
    AND json_type(NEW.snapshot_json, '$.assignee') IS 'object' AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.assignee')) = 3
    AND json_type(NEW.snapshot_json, '$.assignee.kind') IS 'text' AND json_extract(NEW.snapshot_json, '$.assignee.kind') IN ('human','agent')
    AND json_type(NEW.snapshot_json, '$.assignee.accountId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.assignee.accountId'))) BETWEEN 1 AND 255
    AND json_type(NEW.snapshot_json, '$.assignee.principalId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.assignee.principalId'))) BETWEEN 1 AND 255
    AND json_type(NEW.snapshot_json, '$.accountable') IS 'object' AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.accountable')) = 3
    AND json_type(NEW.snapshot_json, '$.accountable.kind') IS 'text' AND json_extract(NEW.snapshot_json, '$.accountable.kind') IN ('human')
    AND json_type(NEW.snapshot_json, '$.accountable.accountId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.accountable.accountId'))) BETWEEN 1 AND 255
    AND json_type(NEW.snapshot_json, '$.accountable.principalId') IS 'text' AND length(trim(json_extract(NEW.snapshot_json, '$.accountable.principalId'))) BETWEEN 1 AND 255
    AND (json_type(NEW.snapshot_json, '$.result') IS 'null' OR (
    json_type(NEW.snapshot_json, '$.result') IS 'object'
    AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.result')) = 6
    AND json_type(NEW.snapshot_json, '$.result.id') IS 'text'
    AND json_type(NEW.snapshot_json, '$.result.summary') IS 'text'
    AND length(trim(json_extract(NEW.snapshot_json, '$.result.summary'))) BETWEEN 1 AND 10000
    AND json_type(NEW.snapshot_json, '$.result.digest') IS 'text'
    AND length(json_extract(NEW.snapshot_json, '$.result.digest')) = 64
    AND json_extract(NEW.snapshot_json, '$.result.digest') NOT GLOB '*[^0-9a-f]*'
    AND json_type(NEW.snapshot_json, '$.result.evidence') IS 'array'
    AND json_array_length(NEW.snapshot_json, '$.result.evidence') <= 20
    AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.result.evidence')) = (SELECT count(DISTINCT json_extract(value, '$.attachmentId')) FROM json_each(NEW.snapshot_json, '$.result.evidence'))
    AND NOT EXISTS (SELECT 1 FROM json_each(NEW.snapshot_json, '$.result.evidence') evidence
      WHERE evidence.type <> 'object' OR (SELECT count(*) FROM json_each(evidence.value)) <> 2
        OR json_type(evidence.value, '$.attachmentId') IS NOT 'text'
        OR length(trim(json_extract(evidence.value, '$.attachmentId'))) NOT BETWEEN 1 AND 64
        OR json_type(evidence.value, '$.sha256') IS NOT 'text'
        OR length(json_extract(evidence.value, '$.sha256')) <> 64
        OR json_extract(evidence.value, '$.sha256') GLOB '*[^0-9a-f]*')
    AND json_extract(NEW.snapshot_json, '$.result.submittedBy') IS json_extract(NEW.snapshot_json, '$.assignee')
    AND json_type(NEW.snapshot_json, '$.result.submittedAt') IS 'text'
    AND json_extract(NEW.snapshot_json, '$.result.submittedAt') >= json_extract(NEW.snapshot_json, '$.createdAt')
    AND json_extract(NEW.snapshot_json, '$.result.submittedAt') <= json_extract(NEW.snapshot_json, '$.recordedAt')
  ))
    AND (json_type(NEW.snapshot_json, '$.handover') IS 'null' OR (
    json_type(NEW.snapshot_json, '$.handover') IS 'object'
    AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.handover')) = 5
    AND json_type(NEW.snapshot_json, '$.handover.id') IS 'text'
    AND json_type(NEW.snapshot_json, '$.handover.reason') IS 'text'
    AND length(trim(json_extract(NEW.snapshot_json, '$.handover.reason'))) BETWEEN 1 AND 1000
    AND json_type(NEW.snapshot_json, '$.handover.requestedAt') IS 'text'
    AND json_extract(NEW.snapshot_json, '$.handover.requestedAt') >= json_extract(NEW.snapshot_json, '$.createdAt')
    AND json_extract(NEW.snapshot_json, '$.handover.requestedAt') <= json_extract(NEW.snapshot_json, '$.recordedAt')
    AND json_type(NEW.snapshot_json, '$.handover.to') IS 'object'
    AND (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.handover.to'))=3
    AND json_extract(NEW.snapshot_json, '$.handover.to.kind') IS 'human'
    AND json_extract(NEW.snapshot_json, '$.handover.requestedBy.kind') IS 'human'
    AND json_extract(NEW.snapshot_json, '$.handover.to') IS NOT json_extract(NEW.snapshot_json, '$.accountable')
  ))
  ), 0);
  SELECT RAISE(ABORT, 'work_item_revision_conflict')
  WHERE NOT COALESCE((
    NEW.revision = 1 + COALESCE((SELECT max(revision) FROM task_revisions WHERE work_item_id=NEW.work_item_id),0)
    AND NEW.recorded_at >= COALESCE((SELECT max(recorded_at) FROM task_revisions WHERE work_item_id=NEW.work_item_id),0)
  ), 0);
  SELECT RAISE(ABORT, 'work_item_definition_changed')
  WHERE NOT COALESCE((
    EXISTS (SELECT 1 FROM tasks item WHERE item.id=NEW.work_item_id AND json_extract(NEW.snapshot_json, '$.title') IS item.title AND json_extract(NEW.snapshot_json, '$.instructions') IS item.instructions AND json_extract(NEW.snapshot_json, '$.acceptanceCriteria') IS item.acceptance_criteria AND json_extract(NEW.snapshot_json, '$.createdBy.accountId') IS item.created_by_account_id AND json_extract(NEW.snapshot_json, '$.createdBy.principalId') IS item.created_by_principal_id AND json_extract(NEW.snapshot_json, '$.previousRevisionId') IS item.previous_revision_id AND json_extract(NEW.snapshot_json, '$.createdAt') IS strftime('%Y-%m-%dT%H:%M:%fZ', item.created_at / 1000.0, 'unixepoch') AND json_extract(NEW.snapshot_json, '$.dueAt') IS strftime('%Y-%m-%dT%H:%M:%fZ', item.due_at / 1000.0, 'unixepoch') AND item.created_at <= NEW.recorded_at)
  ), 0);
  SELECT RAISE(ABORT, 'work_item_actor_unavailable') WHERE NOT EXISTS (
    SELECT 1 FROM system_accounts account JOIN system_principals principal ON principal.account_id=account.id
    WHERE account.id=NEW.actor_account_id AND principal.id=NEW.actor_principal_id
      AND principal.kind=json_extract(NEW.snapshot_json,'$.actor.kind') AND principal.kind IN ('human','agent')
      AND account.status='active' AND account.closed_at IS NULL AND account.created_at<=NEW.recorded_at
      AND principal.created_at<=NEW.recorded_at AND account.token_version=json_extract(NEW.snapshot_json,'$.authentication.tokenVersion')
      AND ((principal.kind='human' AND json_type(NEW.snapshot_json,'$.authentication.credentialId') IS 'null')
        OR (principal.kind='agent' AND json_type(NEW.snapshot_json,'$.authentication.stepUpGrantId') IS 'null' AND EXISTS (
          SELECT 1 FROM system_machine_credentials credential
          WHERE credential.id=json_extract(NEW.snapshot_json,'$.authentication.credentialId') AND credential.principal_id=principal.id
            AND credential.status='active' AND credential.revoked_at IS NULL AND credential.created_at<=NEW.recorded_at
            AND (credential.expires_at IS NULL OR NEW.recorded_at<credential.expires_at))))
      AND (NEW.action IN ('create','accept','submit') OR (principal.kind='human' AND EXISTS (
        SELECT 1 FROM system_step_up_grants grant WHERE grant.id=json_extract(NEW.snapshot_json,'$.authentication.stepUpGrantId')
          AND grant.account_id=account.id AND grant.issued_at<=NEW.recorded_at AND NEW.recorded_at<grant.expires_at
          AND grant.revoked_at IS NULL AND grant.last_used_at<=NEW.recorded_at)))
  );
  SELECT RAISE(ABORT, 'work_item_permission_denied')
  WHERE NOT COALESCE((
    (EXISTS (SELECT 1 FROM (SELECT permission.permission_key FROM system_role_bindings binding
    JOIN system_iam_roles role ON role.id=binding.role_id
    JOIN system_iam_role_permissions permission ON permission.role_id=role.id
    WHERE binding.account_id=NEW.actor_account_id AND binding.resource_type IS NULL AND binding.resource_id IS NULL
      AND role.resource_type IS NULL AND role.created_at<=NEW.recorded_at AND binding.created_at<=NEW.recorded_at
      AND (binding.revoked_at IS NULL OR NEW.recorded_at<binding.revoked_at)) grants WHERE permission_key='system:admin') OR (EXISTS (SELECT 1 FROM (SELECT permission.permission_key FROM system_role_bindings binding
    JOIN system_iam_roles role ON role.id=binding.role_id
    JOIN system_iam_role_permissions permission ON permission.role_id=role.id
    WHERE binding.account_id=NEW.actor_account_id AND binding.resource_type IS NULL AND binding.resource_id IS NULL
      AND role.resource_type IS NULL AND role.created_at<=NEW.recorded_at AND binding.created_at<=NEW.recorded_at
      AND (binding.revoked_at IS NULL OR NEW.recorded_at<binding.revoked_at)) grants WHERE permission_key='system:work:read') AND EXISTS (SELECT 1 FROM (SELECT permission.permission_key FROM system_role_bindings binding
    JOIN system_iam_roles role ON role.id=binding.role_id
    JOIN system_iam_role_permissions permission ON permission.role_id=role.id
    WHERE binding.account_id=NEW.actor_account_id AND binding.resource_type IS NULL AND binding.resource_id IS NULL
      AND role.resource_type IS NULL AND role.created_at<=NEW.recorded_at AND binding.created_at<=NEW.recorded_at
      AND (binding.revoked_at IS NULL OR NEW.recorded_at<binding.revoked_at)) grants WHERE
      (NEW.action='create' AND permission_key='system:work:create')
      OR (NEW.action IN ('accept','submit') AND permission_key='system:work:perform')
      OR (NEW.action IN ('approve','return') AND permission_key='system:work:review')
      OR (NEW.action IN ('request_handover','accept_handover','decline_handover','cancel') AND permission_key='system:work:manage'))))
    AND (json_extract(NEW.snapshot_json, '$.recovery')=0 OR (NEW.action='request_handover' AND EXISTS (SELECT 1 FROM (SELECT permission.permission_key FROM system_role_bindings binding
    JOIN system_iam_roles role ON role.id=binding.role_id
    JOIN system_iam_role_permissions permission ON permission.role_id=role.id
    WHERE binding.account_id=NEW.actor_account_id AND binding.resource_type IS NULL AND binding.resource_id IS NULL
      AND role.resource_type IS NULL AND role.created_at<=NEW.recorded_at AND binding.created_at<=NEW.recorded_at
      AND (binding.revoked_at IS NULL OR NEW.recorded_at<binding.revoked_at)) grants WHERE permission_key='system:admin')))
  ), 0);
  SELECT RAISE(ABORT, 'work_item_transition_invalid')
  WHERE NOT COALESCE((
    (NEW.revision=1 AND NEW.action='create' AND NEW.state='offered' AND json_type(NEW.snapshot_json, '$.result') IS 'null' AND json_type(NEW.snapshot_json, '$.handover') IS 'null' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(NEW.snapshot_json, '$.createdBy') AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(NEW.snapshot_json, '$.accountable') AND json_extract(NEW.snapshot_json, '$.createdAt') IS json_extract(NEW.snapshot_json, '$.recordedAt')) OR (NEW.revision>1 AND EXISTS (SELECT 1 FROM task_revisions previous WHERE previous.work_item_id=NEW.work_item_id AND previous.revision=NEW.revision-1 AND previous.state NOT IN ('completed','cancelled') AND json_extract(NEW.snapshot_json, '$.assignee') IS json_extract(previous.snapshot_json, '$.assignee') AND (json_type(previous.snapshot_json, '$.handover') IS 'null' OR NEW.action IN ('accept_handover','decline_handover','cancel') OR (NEW.action='request_handover' AND json_extract(NEW.snapshot_json, '$.recovery')=1)) AND (NEW.action='submit' OR json_extract(NEW.snapshot_json, '$.result') IS json_extract(previous.snapshot_json, '$.result')) AND (NEW.action='accept_handover' OR json_extract(NEW.snapshot_json, '$.accountable') IS json_extract(previous.snapshot_json, '$.accountable')) AND (NEW.action='request_handover' OR json_type(NEW.snapshot_json, '$.handover') IS 'null') AND (
      (NEW.action='accept' AND previous.state='offered' AND NEW.state='active' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.assignee'))
      OR (NEW.action='submit' AND previous.state='active' AND NEW.state='review_pending' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.assignee') AND json_type(NEW.snapshot_json, '$.result') IS 'object' AND json_extract(NEW.snapshot_json, '$.result.id') IS NEW.command_id AND json_extract(NEW.snapshot_json, '$.result.submittedAt') IS json_extract(NEW.snapshot_json, '$.recordedAt'))
      OR (NEW.action='approve' AND previous.state='review_pending' AND NEW.state='completed' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.accountable') AND json_type(NEW.snapshot_json, '$.result') IS 'object' AND NEW.actor_account_id<>NEW.assignee_account_id AND NEW.actor_principal_id<>NEW.assignee_principal_id)
      OR (NEW.action='return' AND previous.state='review_pending' AND NEW.state='active' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.accountable') AND json_type(NEW.snapshot_json, '$.result') IS 'object')
      OR (NEW.action='request_handover' AND NEW.state=previous.state AND (json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.accountable') OR json_extract(NEW.snapshot_json, '$.recovery')=1) AND json_extract(NEW.snapshot_json, '$.recovery') IS (json_type(previous.snapshot_json, '$.handover') IS 'object' OR json_extract(NEW.snapshot_json, '$.actor') IS NOT json_extract(previous.snapshot_json, '$.accountable')) AND json_type(NEW.snapshot_json, '$.handover') IS 'object' AND json_extract(NEW.snapshot_json, '$.handover.id') IS NEW.command_id AND json_extract(NEW.snapshot_json, '$.handover.requestedAt') IS json_extract(NEW.snapshot_json, '$.recordedAt') AND json_extract(NEW.snapshot_json, '$.handover.requestedBy') IS json_extract(NEW.snapshot_json, '$.actor') AND json_extract(NEW.snapshot_json, '$.handover.reason') IS json_extract(NEW.snapshot_json, '$.reason'))
      OR (NEW.action='accept_handover' AND NEW.state=previous.state AND json_type(previous.snapshot_json, '$.handover') IS 'object' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.handover.to') AND json_extract(NEW.snapshot_json, '$.accountable') IS json_extract(previous.snapshot_json, '$.handover.to'))
      OR (NEW.action='decline_handover' AND NEW.state=previous.state AND json_type(previous.snapshot_json, '$.handover') IS 'object' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.handover.to'))
      OR (NEW.action='cancel' AND NEW.state='cancelled' AND json_extract(NEW.snapshot_json, '$.actor') IS json_extract(previous.snapshot_json, '$.accountable')))))
  ), 0);
  SELECT RAISE(ABORT, 'work_item_recipient_unavailable')
  WHERE NOT COALESCE((
    NOT (NEW.action='create') OR EXISTS (SELECT 1 FROM system_accounts account JOIN system_principals principal ON principal.account_id=account.id WHERE account.id=json_extract(NEW.snapshot_json, '$.assignee.accountId') AND principal.id=json_extract(NEW.snapshot_json, '$.assignee.principalId') AND principal.kind=json_extract(NEW.snapshot_json, '$.assignee.kind') AND principal.kind IN ('human','agent') AND account.status='active' AND account.closed_at IS NULL AND account.created_at<=NEW.recorded_at AND principal.created_at<=NEW.recorded_at)
  ), 0);
  SELECT RAISE(ABORT, 'work_item_recipient_unavailable')
  WHERE NOT COALESCE((
    NOT (NEW.action='request_handover') OR EXISTS (SELECT 1 FROM system_accounts account JOIN system_principals principal ON principal.account_id=account.id WHERE account.id=json_extract(NEW.snapshot_json, '$.handover.to.accountId') AND principal.id=json_extract(NEW.snapshot_json, '$.handover.to.principalId') AND principal.kind=json_extract(NEW.snapshot_json, '$.handover.to.kind') AND principal.kind = 'human' AND account.status='active' AND account.closed_at IS NULL AND account.created_at<=NEW.recorded_at AND principal.created_at<=NEW.recorded_at)
  ), 0);
  SELECT RAISE(ABORT, 'work_item_previous_unavailable')
  WHERE NOT COALESCE((
    NEW.action<>'create' OR json_type(NEW.snapshot_json, '$.previousRevisionId') IS 'null' OR EXISTS (SELECT 1 FROM task_revisions prior WHERE prior.command_id=json_extract(NEW.snapshot_json, '$.previousRevisionId') AND prior.state IN ('completed','cancelled') AND prior.work_item_id<>NEW.work_item_id AND prior.recorded_at<=NEW.recorded_at AND (prior.accountable_account_id=NEW.actor_account_id AND prior.accountable_principal_id=NEW.actor_principal_id OR prior.assignee_account_id=NEW.actor_account_id AND prior.assignee_principal_id=NEW.actor_principal_id OR EXISTS (SELECT 1 FROM (SELECT permission.permission_key FROM system_role_bindings binding
    JOIN system_iam_roles role ON role.id=binding.role_id
    JOIN system_iam_role_permissions permission ON permission.role_id=role.id
    WHERE binding.account_id=NEW.actor_account_id AND binding.resource_type IS NULL AND binding.resource_id IS NULL
      AND role.resource_type IS NULL AND role.created_at<=NEW.recorded_at AND binding.created_at<=NEW.recorded_at
      AND (binding.revoked_at IS NULL OR NEW.recorded_at<binding.revoked_at)) grants WHERE permission_key='system:admin')))
  ), 0);
  SELECT RAISE(ABORT, 'work_item_audit_invalid')
  WHERE NOT COALESCE((
    EXISTS (SELECT 1 FROM system_audit_events audit WHERE audit.event_id=NEW.audit_event_id
    AND audit.actor_account_id=NEW.actor_account_id AND audit.action='system.work.'||NEW.action
    AND audit.target_type='system:work-item' AND audit.target_id=NEW.work_item_id
    AND audit.outcome='succeeded' AND audit.reason_code IS NULL AND audit.metadata_json IS NULL
    AND audit.occurred_at=NEW.recorded_at AND audit.after_json IS NEW.snapshot_json
    AND audit.before_json IS (SELECT snapshot_json FROM task_revisions WHERE work_item_id=NEW.work_item_id AND revision=NEW.revision-1)
    AND json_extract(audit.authorization_json,'$.principal_id') IS NEW.actor_principal_id
    AND json_extract(audit.authorization_json,'$.principal_kind') IS json_extract(NEW.snapshot_json, '$.actor.kind')
    AND json_extract(audit.authorization_json,'$.token_version') IS json_extract(NEW.snapshot_json, '$.authentication.tokenVersion')
    AND json_extract(audit.authorization_json,'$.credential_id') IS json_extract(NEW.snapshot_json, '$.authentication.credentialId')
    AND json_extract(audit.authorization_json,'$.step_up_grant_id') IS json_extract(NEW.snapshot_json, '$.authentication.stepUpGrantId')
    AND json_extract(audit.authorization_json,'$.recovery') IS json_extract(NEW.snapshot_json, '$.recovery'))
  ), 0);
  SELECT RAISE(ABORT, 'work_item_evidence_unavailable')
  WHERE NOT COALESCE((
    NEW.action NOT IN ('submit','approve') OR NOT EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.result.evidence') evidence WHERE NOT EXISTS (
      SELECT 1 FROM system_attachments attachment WHERE attachment.id=json_extract(evidence.value,'$.attachmentId')
        AND attachment.plaintext_sha256=json_extract(evidence.value,'$.sha256') AND attachment.erased_at IS NULL
        AND attachment.wrapped_dek IS NOT NULL AND attachment.created_at<=NEW.recorded_at
        AND ((NEW.action='submit' AND attachment.owner_account_id=NEW.actor_account_id
          AND attachment.status='pending' AND attachment.linked_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM task_evidence claim WHERE claim.attachment_id=attachment.id))
        OR (attachment.status='linked' AND attachment.linked_at IS NOT NULL AND EXISTS (
          SELECT 1 FROM task_evidence claim WHERE claim.attachment_id=attachment.id
            AND claim.work_item_id=NEW.work_item_id AND claim.plaintext_sha256=attachment.plaintext_sha256)))))
  ), 0);
END;
--> statement-breakpoint
DROP TRIGGER system_work_submit_evidence;
--> statement-breakpoint
CREATE TRIGGER task_submit_evidence AFTER INSERT ON task_revisions
WHEN NEW.action='submit'
BEGIN
  INSERT INTO task_evidence (attachment_id,work_item_id,plaintext_sha256,submitted_by_account_id,command_id,created_at)
  SELECT json_extract(evidence.value,'$.attachmentId'),NEW.work_item_id,json_extract(evidence.value,'$.sha256'),
    NEW.actor_account_id,NEW.command_id,NEW.recorded_at
  FROM json_each(NEW.snapshot_json,'$.result.evidence') evidence
  WHERE NOT EXISTS (SELECT 1 FROM task_evidence claim WHERE claim.attachment_id=json_extract(evidence.value,'$.attachmentId'));
  UPDATE system_attachments SET status='linked',linked_at=NEW.recorded_at
  WHERE id IN (SELECT attachment_id FROM task_evidence WHERE command_id=NEW.command_id)
    AND status='pending' AND linked_at IS NULL AND erased_at IS NULL;
  SELECT RAISE(ABORT, 'work_item_evidence_unavailable') WHERE EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json,'$.result.evidence') evidence WHERE NOT EXISTS (
      SELECT 1 FROM task_evidence claim JOIN system_attachments attachment ON attachment.id=claim.attachment_id
      WHERE claim.attachment_id=json_extract(evidence.value,'$.attachmentId') AND claim.work_item_id=NEW.work_item_id
        AND claim.plaintext_sha256=json_extract(evidence.value,'$.sha256')
        AND attachment.plaintext_sha256=claim.plaintext_sha256 AND attachment.status='linked'
        AND attachment.linked_at IS NOT NULL AND attachment.erased_at IS NULL AND attachment.wrapped_dek IS NOT NULL));
END;
--> statement-breakpoint
DROP TRIGGER performance_review_cycles_no_update;
--> statement-breakpoint
CREATE TRIGGER review_cycles_no_update BEFORE UPDATE ON review_cycles BEGIN SELECT RAISE(ABORT, 'review_cycle_is_immutable'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_cycles_no_delete;
--> statement-breakpoint
CREATE TRIGGER review_cycles_no_delete BEFORE DELETE ON review_cycles BEGIN SELECT RAISE(ABORT, 'review_cycle_is_retained'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheets_no_delete;
--> statement-breakpoint
CREATE TRIGGER review_sheets_no_delete BEFORE DELETE ON review_sheets BEGIN SELECT RAISE(ABORT, 'review_sheet_is_retained'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_revision_guard;
--> statement-breakpoint
CREATE TRIGGER review_sheet_revision_guard BEFORE UPDATE ON review_sheets
WHEN NEW.id IS NOT OLD.id OR NEW.cycle_id IS NOT OLD.cycle_id OR NEW.owner_account_id IS NOT OLD.owner_account_id OR NEW.employee_id IS NOT OLD.employee_id OR NEW.created_at IS NOT OLD.created_at OR json_extract(NEW.snapshot_json, '$.evaluation_policy') IS NOT json_extract(OLD.snapshot_json, '$.evaluation_policy') OR NEW.revision != OLD.revision + 1 OR OLD.status IN ('finalized','cancelled')
BEGIN SELECT RAISE(ABORT, 'review_sheet_revision_conflict'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_goal_lock;
--> statement-breakpoint
CREATE TRIGGER review_sheet_goal_lock BEFORE UPDATE ON review_sheets
WHEN OLD.status NOT IN ('draft','goals_returned','goals_rejected') AND json_extract(OLD.snapshot_json, '$.goals') IS NOT json_extract(NEW.snapshot_json, '$.goals')
BEGIN SELECT RAISE(ABORT, 'approved_goals_are_locked'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_history_guard;
--> statement-breakpoint
CREATE TRIGGER review_sheet_history_guard BEFORE INSERT ON review_sheet_revisions
WHEN NOT EXISTS (SELECT 1 FROM review_sheets WHERE id = NEW.sheet_id AND revision = NEW.revision AND snapshot_json = NEW.snapshot_json)
BEGIN SELECT RAISE(ABORT, 'review_history_snapshot_mismatch'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_history_no_update;
--> statement-breakpoint
CREATE TRIGGER review_sheet_history_no_update BEFORE UPDATE ON review_sheet_revisions BEGIN SELECT RAISE(ABORT, 'review_history_is_immutable'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_history_no_delete;
--> statement-breakpoint
CREATE TRIGGER review_sheet_history_no_delete BEFORE DELETE ON review_sheet_revisions BEGIN SELECT RAISE(ABORT, 'review_history_is_retained'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_transition_guard;
--> statement-breakpoint
CREATE TRIGGER review_sheet_transition_guard BEFORE UPDATE ON review_sheets
WHEN NOT (
 (OLD.status IN ('draft','goals_returned','goals_rejected') AND NEW.status IN ('draft','goals_pending','cancelled')) OR
 (OLD.status = 'goals_pending' AND NEW.status IN ('goals_pending','goals_approved','goals_returned','goals_rejected','cancelled')) OR
 (OLD.status IN ('goals_approved','evaluation_returned','evaluation_rejected') AND NEW.status IN ('goals_approved','evaluation_pending','cancelled')) OR
 (OLD.status = 'goals_approved' AND NEW.status = 'draft') OR
 (OLD.status = 'evaluation_pending' AND NEW.status IN ('evaluation_pending','finalized','evaluation_returned','evaluation_rejected','cancelled'))
) BEGIN SELECT RAISE(ABORT, 'review_transition_invalid'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_submission_guard;
--> statement-breakpoint
CREATE TRIGGER review_sheet_submission_guard BEFORE UPDATE ON review_sheets
WHEN NEW.status = 'goals_pending' AND (
  json_array_length(json_extract(NEW.snapshot_json, '$.goals')) NOT BETWEEN 1 AND 20 OR
  EXISTS (SELECT 1 FROM json_each(NEW.snapshot_json, '$.evaluation_policy.sections') section WHERE
    (SELECT coalesce(sum(json_extract(goal.value, '$.weight')), 0) FROM json_each(NEW.snapshot_json, '$.goals') goal WHERE json_extract(goal.value, '$.section_key') = json_extract(section.value, '$.key')) != 100) OR
  EXISTS (SELECT 1 FROM json_each(NEW.snapshot_json, '$.goals') goal WHERE NOT EXISTS
    (SELECT 1 FROM json_each(NEW.snapshot_json, '$.evaluation_policy.sections') section WHERE json_extract(goal.value, '$.section_key') = json_extract(section.value, '$.key'))) OR
  (SELECT count(DISTINCT json_extract(value, '$.id')) FROM json_each(NEW.snapshot_json, '$.goals')) != json_array_length(json_extract(NEW.snapshot_json, '$.goals'))
) BEGIN SELECT RAISE(ABORT, 'review_goals_invalid'); END;
--> statement-breakpoint
DROP TRIGGER performance_review_sheet_insert_guard;
--> statement-breakpoint
CREATE TRIGGER review_sheet_insert_guard BEFORE INSERT ON review_sheets
WHEN NEW.revision != 1 OR NEW.status != 'draft' OR json_extract(NEW.snapshot_json, '$.evaluation_policy') IS NOT (SELECT json_extract(snapshot_json, '$.evaluation_policy') FROM review_cycles WHERE id = NEW.cycle_id)
BEGIN SELECT RAISE(ABORT, 'review_initial_state_invalid'); END;
--> statement-breakpoint
DROP TRIGGER client_project_append_revision;
--> statement-breakpoint
CREATE TRIGGER project_append_revision BEFORE INSERT ON project_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM project_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR json_extract(NEW.snapshot_json, '$.kind') IS NOT (SELECT kind FROM project_records WHERE id = NEW.record_id)
  OR (json_extract(NEW.snapshot_json, '$.kind') = 'effort' AND NEW.revision > 1 AND NEW.project_id IS NOT
    (SELECT project_id FROM project_revisions WHERE record_id = NEW.record_id AND revision = 1))
BEGIN SELECT raise(ABORT, 'client_project_revision_conflict'); END;
--> statement-breakpoint
DROP TRIGGER client_project_no_revision_update;
--> statement-breakpoint
CREATE TRIGGER project_no_revision_update BEFORE UPDATE ON project_revisions
BEGIN SELECT raise(ABORT, 'client_project_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER client_project_no_revision_delete;
--> statement-breakpoint
CREATE TRIGGER project_no_revision_delete BEFORE DELETE ON project_revisions
BEGIN SELECT raise(ABORT, 'client_project_revision_retained'); END;
--> statement-breakpoint
DROP TRIGGER customer_catalog_append;
--> statement-breakpoint
CREATE TRIGGER counterparty_catalog_append BEFORE INSERT ON counterparty_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM counterparty_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
DROP TRIGGER customer_catalog_no_update;
--> statement-breakpoint
CREATE TRIGGER counterparty_catalog_no_update BEFORE UPDATE ON counterparty_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER customer_catalog_no_delete;
--> statement-breakpoint
CREATE TRIGGER counterparty_catalog_no_delete BEFORE DELETE ON counterparty_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
DROP TRIGGER work_execution_definition_append;
--> statement-breakpoint
CREATE TRIGGER routine_definition_append BEFORE INSERT ON routine_definitions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM routine_definitions WHERE slug = NEW.slug), 0) + 1
 OR EXISTS (SELECT 1 FROM routine_definitions WHERE slug = NEW.slug AND (id != NEW.id OR status = 'retired'))
 OR EXISTS (SELECT 1 FROM routine_definitions WHERE agent_id = NEW.agent_id AND slug != NEW.slug)
 OR (NEW.agent_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM system_principals WHERE id = NEW.agent_id AND kind = 'agent'))
BEGIN SELECT raise(ABORT, 'work_execution_definition_conflict'); END;
--> statement-breakpoint
DROP TRIGGER work_execution_definition_no_update;
--> statement-breakpoint
CREATE TRIGGER routine_definition_no_update BEFORE UPDATE ON routine_definitions
BEGIN SELECT raise(ABORT, 'work_execution_definition_immutable'); END;
--> statement-breakpoint
DROP TRIGGER work_execution_run_no_update;
--> statement-breakpoint
CREATE TRIGGER routine_run_no_update BEFORE UPDATE ON routine_runs
BEGIN SELECT raise(ABORT, 'work_execution_run_immutable'); END;
--> statement-breakpoint
DROP TRIGGER work_execution_run_no_delete;
--> statement-breakpoint
CREATE TRIGGER routine_run_no_delete BEFORE DELETE ON routine_runs
BEGIN SELECT raise(ABORT, 'work_execution_run_retained'); END;
--> statement-breakpoint
DROP TRIGGER work_execution_definition_no_delete;
--> statement-breakpoint
CREATE TRIGGER routine_definition_no_delete BEFORE DELETE ON routine_definitions
WHEN EXISTS (SELECT 1 FROM routine_runs WHERE definition_id = OLD.id)
BEGIN SELECT raise(ABORT, 'work_execution_definition_retained'); END;
--> statement-breakpoint
DROP TRIGGER app_events_reject_update;
--> statement-breakpoint
CREATE TRIGGER collection_events_reject_update BEFORE UPDATE ON collection_events
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_events_reject_delete;
--> statement-breakpoint
CREATE TRIGGER collection_events_reject_delete BEFORE DELETE ON collection_events
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_versions_reject_update;
--> statement-breakpoint
CREATE TRIGGER collection_versions_reject_update BEFORE UPDATE ON collection_versions
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_versions_reject_delete;
--> statement-breakpoint
CREATE TRIGGER collection_versions_reject_delete BEFORE DELETE ON collection_versions
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_fields_reject_update;
--> statement-breakpoint
CREATE TRIGGER collection_fields_reject_update BEFORE UPDATE ON collection_fields
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_fields_reject_delete;
--> statement-breakpoint
CREATE TRIGGER collection_fields_reject_delete BEFORE DELETE ON collection_fields
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_publications_reject_update;
--> statement-breakpoint
CREATE TRIGGER collection_publications_reject_update BEFORE UPDATE ON collection_publications
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_publications_reject_delete;
--> statement-breakpoint
CREATE TRIGGER collection_publications_reject_delete BEFORE DELETE ON collection_publications
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_employee_links_validate_insert;
--> statement-breakpoint
CREATE TRIGGER collection_employee_links_validate_insert BEFORE INSERT ON collection_employee_links
WHEN NOT EXISTS (
  SELECT 1 FROM collection_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='employee'  AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) OR NOT EXISTS (
  SELECT 1 FROM company_workforce_resource_bindings
  WHERE organization_id=NEW.organization_id AND resource_type='employee' AND employee_id=NEW.employee_id
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
DROP TRIGGER app_employee_links_validate_update;
--> statement-breakpoint
CREATE TRIGGER collection_employee_links_validate_update BEFORE UPDATE ON collection_employee_links
WHEN NOT EXISTS (
  SELECT 1 FROM collection_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='employee'  AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) OR NOT EXISTS (
  SELECT 1 FROM company_workforce_resource_bindings
  WHERE organization_id=NEW.organization_id AND resource_type='employee' AND employee_id=NEW.employee_id
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
DROP TRIGGER app_record_links_validate_insert;
--> statement-breakpoint
CREATE TRIGGER collection_record_links_validate_insert BEFORE INSERT ON collection_record_links
WHEN NOT EXISTS (
  SELECT 1 FROM collection_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='record' AND f.target_id = NEW.target_id AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) 
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
DROP TRIGGER app_record_links_validate_update;
--> statement-breakpoint
CREATE TRIGGER collection_record_links_validate_update BEFORE UPDATE ON collection_record_links
WHEN NOT EXISTS (
  SELECT 1 FROM collection_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='record' AND f.target_id = NEW.target_id AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) 
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
DROP TRIGGER app_record_target_active;
--> statement-breakpoint
CREATE TRIGGER collection_record_target_active BEFORE INSERT ON collection_record_links
WHEN EXISTS (
  SELECT 1 FROM collection_records source
  WHERE source.organization_id=NEW.organization_id AND source.app_id=NEW.app_id
    AND source.collection_id=NEW.collection_id AND source.record_id=NEW.record_id AND source.state='active'
) AND NOT EXISTS (
  SELECT 1 FROM collection_records target
  WHERE target.organization_id=NEW.organization_id AND target.app_id=NEW.app_id
    AND target.collection_id=NEW.target_id AND target.record_id=NEW.target_record_id AND target.state='active'
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
DROP TRIGGER app_record_target_retire;
--> statement-breakpoint
CREATE TRIGGER collection_record_target_retire BEFORE UPDATE OF state ON collection_records
WHEN NEW.state <> 'active' AND EXISTS (
  SELECT 1 FROM collection_record_links link
  JOIN collection_records source ON source.organization_id=link.organization_id AND source.app_id=link.app_id
    AND source.collection_id=link.collection_id AND source.record_id=link.record_id
  WHERE link.organization_id=OLD.organization_id AND link.app_id=OLD.app_id
    AND link.target_id=OLD.collection_id AND link.target_record_id=OLD.record_id AND source.state='active'
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
DROP TRIGGER app_migration_rows_immutable;
--> statement-breakpoint
CREATE TRIGGER collection_migration_rows_immutable BEFORE UPDATE ON collection_migration_rows
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_migration_rows_keep;
--> statement-breakpoint
CREATE TRIGGER collection_migration_rows_keep BEFORE DELETE ON collection_migration_rows
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_event_sequence;
--> statement-breakpoint
CREATE TRIGGER collection_event_sequence BEFORE INSERT ON collection_events
WHEN NEW.sequence <> (SELECT coalesce(max(sequence),0)+1 FROM collection_events
  WHERE organization_id=NEW.organization_id AND app_id=NEW.app_id)
BEGIN
  SELECT RAISE(ABORT,'app_sequence_conflict');
END;
--> statement-breakpoint
DROP TRIGGER app_record_revision;
--> statement-breakpoint
CREATE TRIGGER collection_record_revision BEFORE UPDATE ON collection_records
WHEN NEW.revision <> OLD.revision+1 OR NEW.sequence <= OLD.sequence
  OR NEW.organization_id <> OLD.organization_id OR NEW.app_id <> OLD.app_id
  OR NEW.collection_id <> OLD.collection_id OR NEW.record_id <> OLD.record_id
  OR OLD.created_at <> NEW.created_at
  OR (OLD.state <> 'active' AND (NEW.state <> OLD.state OR NEW.ended_at IS NOT OLD.ended_at))
BEGIN
  SELECT RAISE(ABORT,'app_record_conflict');
END;
--> statement-breakpoint
DROP TRIGGER app_agent_grants_reject_UPDATE;
--> statement-breakpoint
CREATE TRIGGER collection_agent_grants_reject_UPDATE BEFORE UPDATE ON collection_agent_grants
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_agent_grants_reject_DELETE;
--> statement-breakpoint
CREATE TRIGGER collection_agent_grants_reject_DELETE BEFORE DELETE ON collection_agent_grants
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_agent_revocations_reject_UPDATE;
--> statement-breakpoint
CREATE TRIGGER collection_agent_revocations_reject_UPDATE BEFORE UPDATE ON collection_agent_revocations
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_agent_revocations_reject_DELETE;
--> statement-breakpoint
CREATE TRIGGER collection_agent_revocations_reject_DELETE BEFORE DELETE ON collection_agent_revocations
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_audit_receipt_order;
--> statement-breakpoint
CREATE TRIGGER collection_audit_receipt_order BEFORE INSERT ON collection_audit_receipts
WHEN NEW.sequence<>(SELECT coalesce(max(sequence),0)+1 FROM collection_audit_receipts)
BEGIN
 SELECT RAISE(ABORT,'audit_receipt_out_of_order');
END;
--> statement-breakpoint
DROP TRIGGER app_audit_queue_block_UPDATE;
--> statement-breakpoint
CREATE TRIGGER collection_audit_queue_block_UPDATE BEFORE UPDATE ON collection_audit_queue
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_audit_queue_block_DELETE;
--> statement-breakpoint
CREATE TRIGGER collection_audit_queue_block_DELETE BEFORE DELETE ON collection_audit_queue
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_audit_receipts_block_UPDATE;
--> statement-breakpoint
CREATE TRIGGER collection_audit_receipts_block_UPDATE BEFORE UPDATE ON collection_audit_receipts
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_audit_receipts_block_DELETE;
--> statement-breakpoint
CREATE TRIGGER collection_audit_receipts_block_DELETE BEFORE DELETE ON collection_audit_receipts
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_history_exceptions_block_UPDATE;
--> statement-breakpoint
CREATE TRIGGER collection_history_exceptions_block_UPDATE BEFORE UPDATE ON collection_history_exceptions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_history_exceptions_block_DELETE;
--> statement-breakpoint
CREATE TRIGGER collection_history_exceptions_block_DELETE BEFORE DELETE ON collection_history_exceptions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_exception_actions_block_UPDATE;
--> statement-breakpoint
CREATE TRIGGER collection_exception_actions_block_UPDATE BEFORE UPDATE ON collection_exception_actions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
DROP TRIGGER app_exception_actions_block_DELETE;
--> statement-breakpoint
CREATE TRIGGER collection_exception_actions_block_DELETE BEFORE DELETE ON collection_exception_actions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
DROP TRIGGER asset_catalog_append;
--> statement-breakpoint
CREATE TRIGGER equipment_catalog_append BEFORE INSERT ON equipment_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM equipment_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
DROP TRIGGER asset_catalog_no_update;
--> statement-breakpoint
CREATE TRIGGER equipment_catalog_no_update BEFORE UPDATE ON equipment_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER asset_catalog_no_delete;
--> statement-breakpoint
CREATE TRIGGER equipment_catalog_no_delete BEFORE DELETE ON equipment_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
DROP TRIGGER article_catalog_append;
--> statement-breakpoint
CREATE TRIGGER document_catalog_append BEFORE INSERT ON document_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM document_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
DROP TRIGGER article_catalog_no_update;
--> statement-breakpoint
CREATE TRIGGER document_catalog_no_update BEFORE UPDATE ON document_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER article_catalog_no_delete;
--> statement-breakpoint
CREATE TRIGGER document_catalog_no_delete BEFORE DELETE ON document_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
DROP TRIGGER response_catalog_append;
--> statement-breakpoint
CREATE TRIGGER survey_response_catalog_append BEFORE INSERT ON survey_response_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM survey_response_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
DROP TRIGGER response_catalog_no_update;
--> statement-breakpoint
CREATE TRIGGER survey_response_catalog_no_update BEFORE UPDATE ON survey_response_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER response_catalog_no_delete;
--> statement-breakpoint
CREATE TRIGGER survey_response_catalog_no_delete BEFORE DELETE ON survey_response_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 外していた trigger を同じ定義で戻す。
CREATE TRIGGER governance_responsibility_cutover_coverage_guard
BEFORE INSERT ON company_responsibility_source_cutovers
BEGIN
  SELECT RAISE(ABORT, 'company_responsibility_source_cutover_coverage_invalid')
  WHERE NEW.source_context <> 'governance'
    OR NEW.source_kind <> 'org-role-assignment'
    OR NEW.source_count <> (SELECT count(*) FROM governance_org_role_assignments)
    OR NEW.adopted_count <> (
      SELECT count(*) FROM company_responsibility_source_adoptions
      WHERE organization_id = NEW.organization_id
        AND source_context = NEW.source_context
        AND source_kind = NEW.source_kind
        AND source_namespace = NEW.source_namespace
        AND freeze_id = NEW.freeze_id
    )
    OR EXISTS (
      SELECT 1
      FROM governance_org_role_assignments source
      LEFT JOIN company_responsibility_source_adoptions adoption
        ON adoption.organization_id = NEW.organization_id
        AND adoption.source_context = NEW.source_context
        AND adoption.source_kind = NEW.source_kind
        AND adoption.source_namespace = NEW.source_namespace
        AND adoption.freeze_id = NEW.freeze_id
        AND adoption.source_id = CAST(source.id AS TEXT)
      LEFT JOIN company_resource_revisions resource
        ON resource.organization_id = adoption.organization_id
        AND resource.resource_type = adoption.resource_type
        AND resource.resource_id = adoption.resource_id
        AND resource.revision = adoption.resource_revision
      WHERE adoption.source_id IS NULL
        OR adoption.source_version <> adoption.snapshot_digest
        OR json_extract(adoption.source_json, '$.id') IS NOT source.id
        OR json_extract(adoption.source_json, '$.org_role_code') IS NOT source.org_role_code
        OR json_extract(adoption.source_json, '$.employee_id') IS NOT CAST(source.employee_id AS TEXT)
        OR json_extract(adoption.source_json, '$.department_code') IS NOT source.department_code
        OR json_extract(adoption.source_json, '$.starts_on') IS NOT source.starts_on
        OR json_extract(adoption.source_json, '$.ends_on') IS NOT source.ends_on
        OR json_extract(adoption.source_json, '$.source_document_code') IS NOT source.source_document_code
        OR json_extract(adoption.source_json, '$.created_by_account_id') IS NOT source.created_by_account_id
        OR json_extract(adoption.source_json, '$.created_at') IS NOT source.created_at
        OR json_extract(adoption.source_json, '$.revoked_by_account_id') IS NOT source.revoked_by_account_id
        OR json_extract(adoption.source_json, '$.revoked_at') IS NOT source.revoked_at
        OR resource.resource_id IS NULL
    );
END;
