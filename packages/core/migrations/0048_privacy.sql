-- 個人情報の請求の版、本人確認と対応の記録、個人データの第三者提供と受領の記録の版、保有個人データの公表事項の版を加える。
-- どれも追記だけで、更新と削除を拒む。消去は所有する業務の手続きに渡し、この表からは消さない。
CREATE TABLE privacy_request_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('disclosure', 'correction', 'suspension', 'erasure', 'third_party_stop', 'provision_record_disclosure')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('received', 'verifying', 'in_progress', 'responded', 'partially_responded', 'refused', 'withdrawn')),
  CHECK (json_extract(snapshot_json, '$.requester.type') IN ('person', 'employee', 'unknown')),
  CHECK (typeof(json_extract(snapshot_json, '$.received_at')) = 'text'),
  CHECK (json_type(snapshot_json, '$.due_on') IS 'null' OR json_extract(snapshot_json, '$.due_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (json_type(snapshot_json, '$.proposal') IS 'null' OR (
    json_extract(snapshot_json, '$.proposal.status') IN ('refused', 'partially_responded')
    AND json_extract(snapshot_json, '$.status') NOT IN ('responded', 'partially_responded', 'refused', 'withdrawn')
  )),
  CHECK (
    CASE
      WHEN json_extract(snapshot_json, '$.status') IN ('refused', 'partially_responded') THEN
        json_type(snapshot_json, '$.response.summary') = 'text'
        AND json_type(snapshot_json, '$.response.non_compliance_reason') = 'text'
        AND json_type(snapshot_json, '$.response.application_number') = 'integer'
      WHEN json_extract(snapshot_json, '$.status') = 'responded' THEN
        json_type(snapshot_json, '$.response.summary') = 'text'
        AND json_type(snapshot_json, '$.response.non_compliance_reason') = 'null'
        AND json_type(snapshot_json, '$.response.application_number') = 'null'
      ELSE json_type(snapshot_json, '$.response') = 'null'
    END
  )
);
--> statement-breakpoint
CREATE INDEX privacy_request_person ON privacy_request_revisions(json_extract(snapshot_json, '$.requester.person_id'));
--> statement-breakpoint
CREATE INDEX privacy_request_employee ON privacy_request_revisions(json_extract(snapshot_json, '$.requester.employee_id'));
--> statement-breakpoint
CREATE TRIGGER privacy_request_revision_append BEFORE INSERT ON privacy_request_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM privacy_request_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_request_revision_no_update BEFORE UPDATE ON privacy_request_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_request_revision_no_delete BEFORE DELETE ON privacy_request_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_request_first_received BEFORE INSERT ON privacy_request_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.status') IS NOT 'received'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_status_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_request_content_fixed BEFORE INSERT ON privacy_request_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM privacy_request_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
    AND json_extract(first.snapshot_json, '$.received_at') IS json_extract(NEW.snapshot_json, '$.received_at')
    AND json_extract(first.snapshot_json, '$.requester') IS json_extract(NEW.snapshot_json, '$.requester')
    AND json_extract(first.snapshot_json, '$.agent') IS json_extract(NEW.snapshot_json, '$.agent')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_content_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_request_transition BEFORE INSERT ON privacy_request_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM privacy_request_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND (
      (json_extract(previous.snapshot_json, '$.status') = json_extract(NEW.snapshot_json, '$.status')
        AND json_extract(previous.snapshot_json, '$.status') IN ('received', 'verifying', 'in_progress'))
      OR json_extract(previous.snapshot_json, '$.status') || '>' || json_extract(NEW.snapshot_json, '$.status') IN (
        'received>verifying', 'received>in_progress', 'received>refused', 'received>withdrawn',
        'verifying>in_progress', 'verifying>refused', 'verifying>withdrawn',
        'in_progress>responded', 'in_progress>partially_responded', 'in_progress>refused', 'in_progress>withdrawn'
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_transition_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_request_verified_before_response BEFORE INSERT ON privacy_request_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IN ('responded', 'partially_responded') AND NOT (
  (SELECT json_extract(v.snapshot_json, '$.result') FROM privacy_request_verifications v
    WHERE json_extract(v.snapshot_json, '$.request_id') = NEW.record_id
      AND json_extract(v.snapshot_json, '$.subject') = 'requester'
    ORDER BY v.rowid DESC LIMIT 1) IS 'verified'
  AND (json_type(NEW.snapshot_json, '$.agent') = 'null' OR
    (SELECT json_extract(v.snapshot_json, '$.result') FROM privacy_request_verifications v
      WHERE json_extract(v.snapshot_json, '$.request_id') = NEW.record_id
        AND json_extract(v.snapshot_json, '$.subject') = 'agent'
      ORDER BY v.rowid DESC LIMIT 1) IS 'verified')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_identity_unverified'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_request_non_compliance_proposed BEFORE INSERT ON privacy_request_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IN ('refused', 'partially_responded') AND NOT EXISTS (
  SELECT 1 FROM privacy_request_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.proposal.status') IS json_extract(NEW.snapshot_json, '$.status')
    AND json_extract(previous.snapshot_json, '$.proposal.non_compliance_reason') IS json_extract(NEW.snapshot_json, '$.response.non_compliance_reason')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_proposal_mismatch'); END;
--> statement-breakpoint
CREATE TABLE privacy_request_verifications (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision = 1),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS 0),
  CHECK (typeof(json_extract(snapshot_json, '$.request_id')) = 'text' AND length(json_extract(snapshot_json, '$.request_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.subject') IN ('requester', 'agent')),
  CHECK (json_extract(snapshot_json, '$.method') IN ('in_person_document', 'mailed_document', 'registered_account', 'registered_phone_callback', 'other')),
  CHECK (json_extract(snapshot_json, '$.result') IN ('verified', 'failed')),
  CHECK (typeof(json_extract(snapshot_json, '$.verified_at')) = 'text')
);
--> statement-breakpoint
CREATE INDEX privacy_verification_request ON privacy_request_verifications(json_extract(snapshot_json, '$.request_id'));
--> statement-breakpoint
CREATE TRIGGER privacy_verification_no_update BEFORE UPDATE ON privacy_request_verifications
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_verification_no_delete BEFORE DELETE ON privacy_request_verifications
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_verification_open BEFORE INSERT ON privacy_request_verifications
WHEN coalesce((
  SELECT json_extract(snapshot_json, '$.status') FROM privacy_request_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.request_id')
  ORDER BY revision DESC LIMIT 1
), 'withdrawn') IN ('responded', 'partially_responded', 'refused', 'withdrawn')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_request_closed'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_verification_agent BEFORE INSERT ON privacy_request_verifications
WHEN json_extract(NEW.snapshot_json, '$.subject') = 'agent' AND NOT EXISTS (
  SELECT 1 FROM privacy_request_revisions first
  WHERE first.record_id = json_extract(NEW.snapshot_json, '$.request_id') AND first.revision = 1
    AND json_type(first.snapshot_json, '$.agent') = 'object'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_agent_absent'); END;
--> statement-breakpoint
CREATE TABLE privacy_request_actions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision = 1),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS 0),
  CHECK (typeof(json_extract(snapshot_json, '$.request_id')) = 'text' AND length(json_extract(snapshot_json, '$.request_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.action.kind') IN ('correction', 'suspension', 'disclosure', 'erasure')),
  CHECK (json_extract(snapshot_json, '$.action.kind') <> 'erasure' OR json_extract(snapshot_json, '$.action.outcome.type') IN ('handed_off', 'erased', 'nothing_to_erase', 'blocked'))
);
--> statement-breakpoint
CREATE INDEX privacy_action_request ON privacy_request_actions(json_extract(snapshot_json, '$.request_id'));
--> statement-breakpoint
CREATE TRIGGER privacy_action_no_update BEFORE UPDATE ON privacy_request_actions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_action_no_delete BEFORE DELETE ON privacy_request_actions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_action_open BEFORE INSERT ON privacy_request_actions
WHEN coalesce((
  SELECT json_extract(snapshot_json, '$.status') FROM privacy_request_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.request_id')
  ORDER BY revision DESC LIMIT 1
), 'withdrawn') IN ('responded', 'partially_responded', 'refused', 'withdrawn')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_request_closed'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_action_verified BEFORE INSERT ON privacy_request_actions
WHEN NOT (
  (SELECT json_extract(v.snapshot_json, '$.result') FROM privacy_request_verifications v
    WHERE json_extract(v.snapshot_json, '$.request_id') = json_extract(NEW.snapshot_json, '$.request_id')
      AND json_extract(v.snapshot_json, '$.subject') = 'requester'
    ORDER BY v.rowid DESC LIMIT 1) IS 'verified'
  AND (
    coalesce((SELECT json_type(first.snapshot_json, '$.agent') FROM privacy_request_revisions first
      WHERE first.record_id = json_extract(NEW.snapshot_json, '$.request_id') AND first.revision = 1), 'null') = 'null'
    OR (SELECT json_extract(v.snapshot_json, '$.result') FROM privacy_request_verifications v
      WHERE json_extract(v.snapshot_json, '$.request_id') = json_extract(NEW.snapshot_json, '$.request_id')
        AND json_extract(v.snapshot_json, '$.subject') = 'agent'
      ORDER BY v.rowid DESC LIMIT 1) IS 'verified'
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_identity_unverified'); END;
--> statement-breakpoint
CREATE TABLE privacy_provision_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (json_extract(snapshot_json, '$.direction') IN ('provided', 'received')),
  CHECK (json_extract(snapshot_json, '$.counterparty.type') IN ('organization', 'person', 'text')),
  CHECK (json_extract(snapshot_json, '$.country') GLOB '[A-Z][A-Z]' AND length(json_extract(snapshot_json, '$.country')) = 2),
  CHECK (json_type(snapshot_json, '$.subjects') = 'array' AND json_array_length(snapshot_json, '$.subjects') BETWEEN 1 AND 100),
  CHECK (json_type(snapshot_json, '$.data_items') = 'array' AND json_array_length(snapshot_json, '$.data_items') BETWEEN 1 AND 50),
  CHECK (json_extract(snapshot_json, '$.legal_basis') IN ('consent', 'opt_out', 'statutory_exception', 'other')),
  CHECK (json_extract(snapshot_json, '$.recording_method') IN ('each', 'bulk', 'contract')),
  CHECK ((json_extract(snapshot_json, '$.recording_method') = 'contract') = (json_type(snapshot_json, '$.contract_reference') = 'text')),
  CHECK (json_extract(snapshot_json, '$.first_provided_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.last_provided_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.first_provided_on') <= json_extract(snapshot_json, '$.last_provided_on')),
  CHECK ((json_extract(snapshot_json, '$.direction') = 'received') = (json_type(snapshot_json, '$.acquisition') = 'object')),
  -- 施行規則21条と25条。契約書で代えた記録は最後の日から1年、それ以外は3年。
  CHECK (json_extract(snapshot_json, '$.retain_until') IS date(
    json_extract(snapshot_json, '$.last_provided_on'),
    CASE json_extract(snapshot_json, '$.recording_method') WHEN 'contract' THEN '+1 years' ELSE '+3 years' END
  ))
);
--> statement-breakpoint
CREATE TRIGGER privacy_provision_revision_append BEFORE INSERT ON privacy_provision_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM privacy_provision_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_provision_revision_no_update BEFORE UPDATE ON privacy_provision_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_provision_revision_no_delete BEFORE DELETE ON privacy_provision_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_provision_direction_fixed BEFORE INSERT ON privacy_provision_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM privacy_provision_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.direction') IS json_extract(NEW.snapshot_json, '$.direction')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:privacy_provision_direction_fixed'); END;
--> statement-breakpoint
CREATE TABLE privacy_notice_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 20000),
  CHECK (json_type(snapshot_json, '$.published_on') IS 'null' OR json_extract(snapshot_json, '$.published_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]')
);
--> statement-breakpoint
CREATE TRIGGER privacy_notice_revision_append BEFORE INSERT ON privacy_notice_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM privacy_notice_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_notice_revision_no_update BEFORE UPDATE ON privacy_notice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER privacy_notice_revision_no_delete BEFORE DELETE ON privacy_notice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["privacy:read","privacy:write","privacy:disclose","privacy:erase","privacy:provision:read","privacy:provision:write","privacy:notice:write"]') permission
WHERE role.key = 'company:root';
