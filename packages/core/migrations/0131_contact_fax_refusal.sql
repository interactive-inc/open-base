-- 連絡先に、FAXを断られた記録を置く。電話を断られた記録と同じく、後の版で消さず、日を前に戻さず、持つ連絡先を消さない。記録は版の
-- JSONに入るので、版の行と表の形は変えない。変えるtriggerは contact_revision_no_delete、足すtriggerは contact_fax_refusal_retained
-- だけ。
DROP TRIGGER contact_revision_no_delete;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_delete BEFORE DELETE ON contact_revisions
WHEN json_type(OLD.snapshot_json, '$.marketing_email.consent') = 'object'
  OR json_type(OLD.snapshot_json, '$.marketing_email.refusal') = 'object'
  OR json_type(OLD.snapshot_json, '$.call_refusal') = 'object'
  OR json_type(OLD.snapshot_json, '$.fax_refusal') = 'object'
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:contact_consent_retained'); END;
--> statement-breakpoint
CREATE TRIGGER contact_fax_refusal_retained BEFORE INSERT ON contact_revisions
WHEN NEW.revision > 1 AND EXISTS (
  SELECT 1 FROM contact_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_type(previous.snapshot_json, '$.fax_refusal') = 'object' AND (
      json_type(NEW.snapshot_json, '$.fax_refusal') IS NOT 'object'
      OR json_extract(NEW.snapshot_json, '$.fax_refusal.on') < json_extract(previous.snapshot_json, '$.fax_refusal.on')
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contact_fax_refusal_removed'); END;
