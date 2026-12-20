DROP TRIGGER invoice_content_fixed;
--> statement-breakpoint
CREATE TRIGGER invoice_content_fixed BEFORE INSERT ON invoice_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IN ('issued', 'voided', 'discarded') AND NOT EXISTS (
  SELECT 1 FROM invoice_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = CASE json_extract(NEW.snapshot_json, '$.status') WHEN 'voided' THEN 'issued' ELSE 'draft' END
    AND json_extract(previous.snapshot_json, '$.counterparty') IS json_extract(NEW.snapshot_json, '$.counterparty')
    AND json_extract(previous.snapshot_json, '$.contact') IS json_extract(NEW.snapshot_json, '$.contact')
    AND json_extract(previous.snapshot_json, '$.basis') IS json_extract(NEW.snapshot_json, '$.basis')
    AND json_extract(previous.snapshot_json, '$.issued_on') IS json_extract(NEW.snapshot_json, '$.issued_on')
    AND json_extract(previous.snapshot_json, '$.due_on') IS json_extract(NEW.snapshot_json, '$.due_on')
    AND json_extract(previous.snapshot_json, '$.price_basis') IS json_extract(NEW.snapshot_json, '$.price_basis')
    AND json_extract(previous.snapshot_json, '$.lines') IS json_extract(NEW.snapshot_json, '$.lines')
    AND json_extract(previous.snapshot_json, '$.note') IS json_extract(NEW.snapshot_json, '$.note')
    AND json_extract(previous.snapshot_json, '$.issuer') IS json_extract(NEW.snapshot_json, '$.issuer')
    AND json_extract(previous.snapshot_json, '$.tax_result') IS json_extract(NEW.snapshot_json, '$.tax_result')
    AND json_extract(previous.snapshot_json, '$.total_minor') IS json_extract(NEW.snapshot_json, '$.total_minor')
)
BEGIN SELECT raise(ABORT, 'invoice_content_changed'); END;
--> statement-breakpoint
CREATE TRIGGER invoice_contact_shape BEFORE INSERT ON invoice_revisions
WHEN json_type(NEW.snapshot_json, '$.contact') NOT IN ('null', 'object')
  OR (json_type(NEW.snapshot_json, '$.contact') = 'object' AND NOT (
    typeof(json_extract(NEW.snapshot_json, '$.contact.id')) = 'text'
    AND length(json_extract(NEW.snapshot_json, '$.contact.id')) = 36
    AND typeof(json_extract(NEW.snapshot_json, '$.contact.revision')) = 'integer'
    AND json_extract(NEW.snapshot_json, '$.contact.revision') > 0
  ))
BEGIN SELECT raise(ABORT, 'invoice_contact_invalid'); END;
