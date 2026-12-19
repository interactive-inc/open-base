CREATE TABLE app_events (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  command_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  actor_account_id TEXT NOT NULL,
  actor_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  action TEXT NOT NULL,
  recorded_at INTEGER NOT NULL,
  effective_at INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  PRIMARY KEY (organization_id,app_id,sequence),
  FOREIGN KEY (organization_id) REFERENCES company_organizations(id),
  FOREIGN KEY (actor_account_id) REFERENCES system_accounts(id),
  CHECK (sequence>0),
  CHECK (json_valid(actor_json)),
  CHECK (json_valid(snapshot_json)),
  CHECK (length(trim(reason))>0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX app_events_unique_command ON app_events (organization_id,app_id,command_id);
--> statement-breakpoint
CREATE TABLE app_versions (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  definition_json TEXT NOT NULL,
  PRIMARY KEY (organization_id,app_id,version),
  FOREIGN KEY (organization_id,app_id,sequence) REFERENCES app_events(organization_id,app_id,sequence),
  CHECK (version>0),
  CHECK (json_valid(definition_json))
);
--> statement-breakpoint
CREATE TABLE app_publications (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  PRIMARY KEY (organization_id,app_id,version),
  FOREIGN KEY (organization_id,app_id,sequence) REFERENCES app_events(organization_id,app_id,sequence),
  FOREIGN KEY (organization_id,app_id,version) REFERENCES app_versions(organization_id,app_id,version)
);
--> statement-breakpoint
CREATE TABLE app_fields (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  field_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK(capacity IN (1,32)),
  target_id TEXT,
  PRIMARY KEY (organization_id,app_id,collection_id,version,field_id),
  FOREIGN KEY (organization_id,app_id,version) REFERENCES app_versions(organization_id,app_id,version)
);
--> statement-breakpoint
CREATE TABLE app_records (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  owner_id TEXT,
  state TEXT NOT NULL,
  values_json TEXT NOT NULL,
  created_at INTEGER NOT NULL CHECK(created_at>=0),
  ended_at INTEGER,
  CHECK ((state='active' AND ended_at IS NULL) OR (state IN ('closed','void') AND ended_at IS NOT NULL AND ended_at>=created_at)),
  PRIMARY KEY (organization_id,app_id,collection_id,record_id),
  FOREIGN KEY (organization_id,app_id,sequence) REFERENCES app_events(organization_id,app_id,sequence),
  FOREIGN KEY (organization_id,app_id,version) REFERENCES app_publications(organization_id,app_id,version),
  FOREIGN KEY (owner_id) REFERENCES company_employees(id),
  CHECK (state IN ('active','closed','void')),
  CHECK (revision>0),
  CHECK (json_valid(values_json))
);
--> statement-breakpoint
CREATE INDEX app_records_owner ON app_records (organization_id,app_id,collection_id,owner_id,state,record_id);
--> statement-breakpoint
CREATE UNIQUE INDEX app_records_unique_version ON app_records (organization_id,app_id,collection_id,record_id,version);
--> statement-breakpoint
CREATE TABLE app_values (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  field_id TEXT NOT NULL,
  scalar TEXT NOT NULL,
  numeric_value REAL,
  claim TEXT,
  PRIMARY KEY (organization_id,app_id,collection_id,record_id,version,field_id),
  FOREIGN KEY (organization_id,app_id,collection_id,record_id,version) REFERENCES app_records(organization_id,app_id,collection_id,record_id,version),
  FOREIGN KEY (organization_id,app_id,collection_id,version,field_id) REFERENCES app_fields(organization_id,app_id,collection_id,version,field_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX app_values_unique_claim ON app_values (organization_id,app_id,collection_id,field_id,claim);
--> statement-breakpoint
CREATE INDEX app_values_text ON app_values (organization_id,app_id,collection_id,field_id,scalar,record_id);
--> statement-breakpoint
CREATE INDEX app_values_number ON app_values (organization_id,app_id,collection_id,field_id,numeric_value,record_id);
--> statement-breakpoint
CREATE TABLE app_record_links (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  field_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  target_id TEXT NOT NULL,
  target_record_id TEXT NOT NULL,
  PRIMARY KEY (organization_id,app_id,collection_id,record_id,version,field_id,ordinal),
  FOREIGN KEY (organization_id,app_id,collection_id,record_id,version) REFERENCES app_records(organization_id,app_id,collection_id,record_id,version),
  FOREIGN KEY (organization_id,app_id,collection_id,version,field_id) REFERENCES app_fields(organization_id,app_id,collection_id,version,field_id),
  FOREIGN KEY (organization_id,app_id,target_id,target_record_id) REFERENCES app_records(organization_id,app_id,collection_id,record_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX app_record_links_unique_target ON app_record_links (organization_id,app_id,collection_id,record_id,version,field_id,target_record_id);
--> statement-breakpoint
CREATE INDEX app_record_links_reverse ON app_record_links (organization_id,app_id,target_id,target_record_id,collection_id,field_id);
--> statement-breakpoint
CREATE TABLE app_employee_links (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  field_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  employee_id TEXT NOT NULL,
  PRIMARY KEY (organization_id,app_id,collection_id,record_id,version,field_id,ordinal),
  FOREIGN KEY (organization_id,app_id,collection_id,record_id,version) REFERENCES app_records(organization_id,app_id,collection_id,record_id,version),
  FOREIGN KEY (organization_id,app_id,collection_id,version,field_id) REFERENCES app_fields(organization_id,app_id,collection_id,version,field_id),
  FOREIGN KEY (employee_id) REFERENCES company_employees(id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX app_employee_links_unique_target ON app_employee_links (organization_id,app_id,collection_id,record_id,version,field_id,employee_id);
--> statement-breakpoint
CREATE INDEX app_employee_links_reverse ON app_employee_links (organization_id,app_id,employee_id,collection_id,field_id);
--> statement-breakpoint
CREATE TRIGGER app_events_reject_update BEFORE UPDATE ON app_events
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_events_reject_delete BEFORE DELETE ON app_events
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_versions_reject_update BEFORE UPDATE ON app_versions
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_versions_reject_delete BEFORE DELETE ON app_versions
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_fields_reject_update BEFORE UPDATE ON app_fields
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_fields_reject_delete BEFORE DELETE ON app_fields
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_publications_reject_update BEFORE UPDATE ON app_publications
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_publications_reject_delete BEFORE DELETE ON app_publications
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_employee_links_validate_insert BEFORE INSERT ON app_employee_links
WHEN NOT EXISTS (
  SELECT 1 FROM app_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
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
CREATE TRIGGER app_employee_links_validate_update BEFORE UPDATE ON app_employee_links
WHEN NOT EXISTS (
  SELECT 1 FROM app_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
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
CREATE TRIGGER app_record_links_validate_insert BEFORE INSERT ON app_record_links
WHEN NOT EXISTS (
  SELECT 1 FROM app_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='record' AND f.target_id = NEW.target_id AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) 
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
CREATE TRIGGER app_record_links_validate_update BEFORE UPDATE ON app_record_links
WHEN NOT EXISTS (
  SELECT 1 FROM app_fields f WHERE f.organization_id=NEW.organization_id AND f.app_id=NEW.app_id
    AND f.collection_id=NEW.collection_id AND f.version=NEW.version AND f.field_id=NEW.field_id
    AND f.kind='record' AND f.target_id = NEW.target_id AND NEW.ordinal BETWEEN 0 AND f.capacity-1
) 
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles CROSS JOIN (
 SELECT 'apps:read' AS permission_key
 UNION ALL SELECT 'apps:write'
 UNION ALL SELECT 'apps:design'
 UNION ALL SELECT 'apps:publish'
 UNION ALL SELECT 'apps:manage'
) WHERE key='company:root';
--> statement-breakpoint
CREATE TRIGGER app_record_target_active BEFORE INSERT ON app_record_links
WHEN EXISTS (
  SELECT 1 FROM app_records source
  WHERE source.organization_id=NEW.organization_id AND source.app_id=NEW.app_id
    AND source.collection_id=NEW.collection_id AND source.record_id=NEW.record_id AND source.state='active'
) AND NOT EXISTS (
  SELECT 1 FROM app_records target
  WHERE target.organization_id=NEW.organization_id AND target.app_id=NEW.app_id
    AND target.collection_id=NEW.target_id AND target.record_id=NEW.target_record_id AND target.state='active'
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
CREATE TRIGGER app_record_target_retire BEFORE UPDATE OF state ON app_records
WHEN NEW.state <> 'active' AND EXISTS (
  SELECT 1 FROM app_record_links link
  JOIN app_records source ON source.organization_id=link.organization_id AND source.app_id=link.app_id
    AND source.collection_id=link.collection_id AND source.record_id=link.record_id
  WHERE link.organization_id=OLD.organization_id AND link.app_id=OLD.app_id
    AND link.target_id=OLD.collection_id AND link.target_record_id=OLD.record_id AND source.state='active'
)
BEGIN
  SELECT RAISE(ABORT,'app_reference_invalid');
END;
--> statement-breakpoint
CREATE TABLE app_migration_rows (
  organization_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  collection_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
  PRIMARY KEY(organization_id,app_id,collection_id,record_id,sequence),
  FOREIGN KEY(organization_id,app_id,sequence) REFERENCES app_events(organization_id,app_id,sequence)
);
--> statement-breakpoint
CREATE TRIGGER app_migration_rows_immutable BEFORE UPDATE ON app_migration_rows
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_migration_rows_keep BEFORE DELETE ON app_migration_rows
BEGIN
  SELECT RAISE(ABORT,'app_history_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_event_sequence BEFORE INSERT ON app_events
WHEN NEW.sequence <> (SELECT coalesce(max(sequence),0)+1 FROM app_events
  WHERE organization_id=NEW.organization_id AND app_id=NEW.app_id)
BEGIN
  SELECT RAISE(ABORT,'app_sequence_conflict');
END;
--> statement-breakpoint
CREATE TRIGGER app_record_revision BEFORE UPDATE ON app_records
WHEN NEW.revision <> OLD.revision+1 OR NEW.sequence <= OLD.sequence
  OR NEW.organization_id <> OLD.organization_id OR NEW.app_id <> OLD.app_id
  OR NEW.collection_id <> OLD.collection_id OR NEW.record_id <> OLD.record_id
  OR OLD.created_at <> NEW.created_at
  OR (OLD.state <> 'active' AND (NEW.state <> OLD.state OR NEW.ended_at IS NOT OLD.ended_at))
BEGIN
  SELECT RAISE(ABORT,'app_record_conflict');
END;
--> statement-breakpoint
CREATE UNIQUE INDEX app_values_lookup ON app_values (organization_id,app_id,collection_id,record_id,field_id);
--> statement-breakpoint
CREATE TABLE app_agent_grants (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL,
 app_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 collection_id TEXT,
 principal_id TEXT NOT NULL REFERENCES system_principals(id),
 credential_id TEXT NOT NULL UNIQUE REFERENCES system_machine_credentials(id),
 sponsor_id TEXT NOT NULL REFERENCES system_accounts(id),
 employee_id TEXT NOT NULL REFERENCES company_employees(id),
 token_version INTEGER NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('delegated','autonomous')),
 operations TEXT NOT NULL CHECK(json_valid(operations)),
 channel TEXT NOT NULL CHECK(channel IN ('api','mcp')),
 reason TEXT NOT NULL,
 issued_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>issued_at AND expires_at-issued_at<=86400000),
 FOREIGN KEY(organization_id,app_id,version) REFERENCES app_publications(organization_id,app_id,version)
);
--> statement-breakpoint
CREATE TABLE app_agent_revocations (
 grant_id TEXT PRIMARY KEY NOT NULL REFERENCES app_agent_grants(id),
 actor_id TEXT NOT NULL REFERENCES system_accounts(id),
 reason TEXT NOT NULL,
 revoked_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER app_agent_grants_reject_UPDATE BEFORE UPDATE ON app_agent_grants
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_agent_grants_reject_DELETE BEFORE DELETE ON app_agent_grants
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_agent_revocations_reject_UPDATE BEFORE UPDATE ON app_agent_revocations
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_agent_revocations_reject_DELETE BEFORE DELETE ON app_agent_revocations
BEGIN
 SELECT RAISE(ABORT,'app_authority_immutable');
END;
--> statement-breakpoint
CREATE TABLE app_audit_queue (
 sequence INTEGER PRIMARY KEY AUTOINCREMENT,
 event_id TEXT NOT NULL UNIQUE REFERENCES system_audit_events(event_id),
 envelope TEXT NOT NULL CHECK(json_valid(envelope)),
 queued_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE app_audit_receipts (
 sequence INTEGER PRIMARY KEY REFERENCES app_audit_queue(sequence),
 digest TEXT NOT NULL CHECK(length(digest)=64),
 signature TEXT NOT NULL,
 received_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER app_audit_receipt_order BEFORE INSERT ON app_audit_receipts
WHEN NEW.sequence<>(SELECT coalesce(max(sequence),0)+1 FROM app_audit_receipts)
BEGIN
 SELECT RAISE(ABORT,'audit_receipt_out_of_order');
END;
--> statement-breakpoint
CREATE TRIGGER app_audit_queue_block_UPDATE BEFORE UPDATE ON app_audit_queue
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_audit_queue_block_DELETE BEFORE DELETE ON app_audit_queue
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_audit_receipts_block_UPDATE BEFORE UPDATE ON app_audit_receipts
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_audit_receipts_block_DELETE BEFORE DELETE ON app_audit_receipts
BEGIN
 SELECT RAISE(ABORT,'app_audit_immutable');
END;
--> statement-breakpoint
CREATE TABLE app_history_exceptions (
 id TEXT PRIMARY KEY NOT NULL,
 organization_id TEXT NOT NULL,
 app_id TEXT NOT NULL,
 collection_id TEXT NOT NULL,
 record_id TEXT NOT NULL,
 record_sequence INTEGER NOT NULL,
 issuer TEXT NOT NULL REFERENCES system_accounts(id),
 recipient TEXT NOT NULL REFERENCES system_accounts(id),
 incident TEXT NOT NULL,
 reason TEXT NOT NULL,
 issued_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 CHECK(issuer<>recipient AND expires_at>issued_at AND expires_at-issued_at<=900000),
 FOREIGN KEY(organization_id,app_id,collection_id,record_id) REFERENCES app_records(organization_id,app_id,collection_id,record_id),
 FOREIGN KEY(organization_id,app_id,record_sequence) REFERENCES app_events(organization_id,app_id,sequence)
);
--> statement-breakpoint
CREATE INDEX app_history_exceptions_expiry ON app_history_exceptions(expires_at,id);
--> statement-breakpoint
CREATE TABLE app_exception_actions (
 exception_id TEXT NOT NULL REFERENCES app_history_exceptions(id),
 action TEXT NOT NULL CHECK(action IN ('read','revoke','review')),
 actor TEXT NOT NULL REFERENCES system_accounts(id),
 reason TEXT NOT NULL,
 occurred_at INTEGER NOT NULL,
 PRIMARY KEY(exception_id,action)
);
--> statement-breakpoint
CREATE TRIGGER app_history_exceptions_block_UPDATE BEFORE UPDATE ON app_history_exceptions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_history_exceptions_block_DELETE BEFORE DELETE ON app_history_exceptions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_exception_actions_block_UPDATE BEFORE UPDATE ON app_exception_actions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER app_exception_actions_block_DELETE BEFORE DELETE ON app_exception_actions
BEGIN
 SELECT RAISE(ABORT,'app_exception_immutable');
END;
--> statement-breakpoint
CREATE TABLE app_audit_verification (
 id INTEGER PRIMARY KEY CHECK(id=1),
 cursor INTEGER NOT NULL CHECK(cursor>=0),
 high_water INTEGER NOT NULL CHECK(high_water>=cursor),
 failed INTEGER NOT NULL CHECK(failed IN (0,1)),
 checked_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO app_audit_verification VALUES(1,0,0,0,0);
