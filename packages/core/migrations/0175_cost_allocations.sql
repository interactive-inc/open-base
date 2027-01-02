-- 仕訳の明細に、費用や売上を負担する案件と部門の列を足す。部門は、行に無ければ仕訳の部門にする。
ALTER TABLE journal_lines ADD COLUMN project_id TEXT;
--> statement-breakpoint
ALTER TABLE journal_lines ADD COLUMN organization_id TEXT;
--> statement-breakpoint
-- 計上済みの明細に、仕訳の部門を写す。写す間だけ、更新を断るtriggerを外す。
DROP TRIGGER journal_line_no_update;
--> statement-breakpoint
UPDATE journal_lines SET organization_id = (
  SELECT json_extract(r.snapshot_json, '$.organization_id') FROM journal_postings p
  JOIN journal_entry_revisions r ON r.record_id = p.entry_id AND r.revision = p.revision
  WHERE p.entry_id = journal_lines.entry_id
);
--> statement-breakpoint
CREATE TRIGGER journal_line_no_update BEFORE UPDATE ON journal_lines
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER journal_entry_posted;
--> statement-breakpoint
CREATE TRIGGER journal_entry_posted AFTER INSERT ON journal_entry_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'posted'
BEGIN
  INSERT INTO journal_postings (entry_id, revision, number, entry_date, total_minor, counterparty_id, reverses_entry_id, replaces_entry_id, posted_at)
  VALUES (
    NEW.record_id,
    NEW.revision,
    (SELECT coalesce(max(number), 0) + 1 FROM journal_postings),
    json_extract(NEW.snapshot_json, '$.entry_date'),
    json_extract(NEW.snapshot_json, '$.total_minor'),
    json_extract(NEW.snapshot_json, '$.counterparty.id'),
    CASE json_extract(NEW.snapshot_json, '$.corrects.kind') WHEN 'reversal' THEN json_extract(NEW.snapshot_json, '$.corrects.entry_id') END,
    CASE json_extract(NEW.snapshot_json, '$.corrects.kind') WHEN 'replacement' THEN json_extract(NEW.snapshot_json, '$.corrects.entry_id') END,
    NEW.recorded_at
  );
  INSERT INTO journal_lines (entry_id, line_no, entry_date, side, journal_account_code, sub_account_code, amount_minor, counterparty_id, project_id, organization_id)
  SELECT
    NEW.record_id,
    line.key + 1,
    json_extract(NEW.snapshot_json, '$.entry_date'),
    json_extract(line.value, '$.side'),
    json_extract(line.value, '$.account_code'),
    json_extract(line.value, '$.sub_account_code'),
    json_extract(line.value, '$.amount_minor'),
    json_extract(NEW.snapshot_json, '$.counterparty.id'),
    json_extract(line.value, '$.project_id'),
    coalesce(json_extract(line.value, '$.organization_id'), json_extract(NEW.snapshot_json, '$.organization_id'))
  FROM json_each(NEW.snapshot_json, '$.lines') AS line;
END;
--> statement-breakpoint
DROP TRIGGER journal_line_derived;
--> statement-breakpoint
CREATE TRIGGER journal_line_derived BEFORE INSERT ON journal_lines
WHEN NOT EXISTS (
  SELECT 1 FROM journal_postings p
  JOIN journal_entry_revisions r ON r.record_id = p.entry_id AND r.revision = p.revision
  WHERE p.entry_id = NEW.entry_id AND p.entry_date = NEW.entry_date
    AND p.counterparty_id IS NEW.counterparty_id
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].side') IS NEW.side
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].account_code') IS NEW.journal_account_code
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].sub_account_code') IS NEW.sub_account_code
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].amount_minor') IS NEW.amount_minor
    AND json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].project_id') IS NEW.project_id
    AND coalesce(json_extract(r.snapshot_json, '$.lines[' || (NEW.line_no - 1) || '].organization_id'), json_extract(r.snapshot_json, '$.organization_id')) IS NEW.organization_id
)
BEGIN SELECT raise(ABORT, 'journal_line_derived'); END;
--> statement-breakpoint
CREATE INDEX journal_line_project ON journal_lines(project_id) WHERE project_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX journal_line_organization ON journal_lines(organization_id, entry_date) WHERE organization_id IS NOT NULL;
--> statement-breakpoint
-- 購買、受注、経費の最新の版の明細。集計が版のJSONを開かずに済むよう、版を足すたびにtriggerが入れ替える。
CREATE TABLE purchase_lines (
  purchase_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  revision INTEGER NOT NULL,
  counterparty_id TEXT NOT NULL,
  status TEXT NOT NULL,
  currency TEXT NOT NULL,
  ordered_on TEXT,
  project_id TEXT,
  organization_id TEXT,
  item_id TEXT,
  quantity INTEGER NOT NULL,
  unit_minor INTEGER NOT NULL,
  amount_minor INTEGER NOT NULL,
  received_quantity INTEGER NOT NULL,
  accepted_quantity INTEGER NOT NULL,
  PRIMARY KEY (purchase_id, line_no)
);
--> statement-breakpoint
CREATE INDEX purchase_line_project ON purchase_lines(project_id) WHERE project_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX purchase_line_item ON purchase_lines(item_id) WHERE item_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO purchase_lines (purchase_id, line_no, revision, counterparty_id, status, currency, ordered_on, project_id, organization_id, item_id, quantity, unit_minor, amount_minor, received_quantity, accepted_quantity)
  SELECT
    head.record_id,
    line.key + 1,
    head.revision,
    json_extract(head.snapshot_json, '$.counterparty_id'),
    json_extract(head.snapshot_json, '$.status'),
    json_extract(head.snapshot_json, '$.currency'),
    json_extract(head.snapshot_json, '$.notice.ordered_on'),
    json_extract(line.value, '$.project_id'),
    json_extract(line.value, '$.organization_id'),
    json_extract(line.value, '$.item_id'),
    json_extract(line.value, '$.quantity'),
    json_extract(line.value, '$.unit_minor'),
    json_extract(line.value, '$.amount_minor'),
    (SELECT coalesce(sum(coalesce(json_extract(receipt.value, '$.quantities[' || line.key || ']'), json_extract(line.value, '$.quantity'))), 0)
      FROM json_each(head.snapshot_json, '$.receipts') receipt
      WHERE json_extract(head.snapshot_json, '$.inspections[' || receipt.key || '].result') IS NOT 'rejected'),
    (SELECT coalesce(sum(coalesce(json_extract(receipt.value, '$.quantities[' || line.key || ']'), json_extract(line.value, '$.quantity'))), 0)
      FROM json_each(head.snapshot_json, '$.receipts') receipt
      WHERE json_extract(head.snapshot_json, '$.inspections[' || receipt.key || '].result') = 'accepted')
  FROM purchase_catalog_revisions head, json_each(head.snapshot_json, '$.lines') line
  WHERE head.revision = (SELECT max(revision) FROM purchase_catalog_revisions WHERE record_id = head.record_id);
--> statement-breakpoint
CREATE TRIGGER purchase_line_follow AFTER INSERT ON purchase_catalog_revisions
BEGIN
  DELETE FROM purchase_lines WHERE purchase_id = NEW.record_id;
  INSERT INTO purchase_lines (purchase_id, line_no, revision, counterparty_id, status, currency, ordered_on, project_id, organization_id, item_id, quantity, unit_minor, amount_minor, received_quantity, accepted_quantity)
  SELECT
    NEW.record_id,
    line.key + 1,
    NEW.revision,
    json_extract(NEW.snapshot_json, '$.counterparty_id'),
    json_extract(NEW.snapshot_json, '$.status'),
    json_extract(NEW.snapshot_json, '$.currency'),
    json_extract(NEW.snapshot_json, '$.notice.ordered_on'),
    json_extract(line.value, '$.project_id'),
    json_extract(line.value, '$.organization_id'),
    json_extract(line.value, '$.item_id'),
    json_extract(line.value, '$.quantity'),
    json_extract(line.value, '$.unit_minor'),
    json_extract(line.value, '$.amount_minor'),
    (SELECT coalesce(sum(coalesce(json_extract(receipt.value, '$.quantities[' || line.key || ']'), json_extract(line.value, '$.quantity'))), 0)
      FROM json_each(NEW.snapshot_json, '$.receipts') receipt
      WHERE json_extract(NEW.snapshot_json, '$.inspections[' || receipt.key || '].result') IS NOT 'rejected'),
    (SELECT coalesce(sum(coalesce(json_extract(receipt.value, '$.quantities[' || line.key || ']'), json_extract(line.value, '$.quantity'))), 0)
      FROM json_each(NEW.snapshot_json, '$.receipts') receipt
      WHERE json_extract(NEW.snapshot_json, '$.inspections[' || receipt.key || '].result') = 'accepted')
  FROM json_each(NEW.snapshot_json, '$.lines') line;
END;
--> statement-breakpoint
CREATE TABLE order_lines (
  order_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  revision INTEGER NOT NULL,
  customer_id TEXT NOT NULL,
  status TEXT NOT NULL,
  currency TEXT NOT NULL,
  ordered_at TEXT NOT NULL,
  offering_id TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  amount_minor INTEGER NOT NULL,
  PRIMARY KEY (order_id, line_no)
);
--> statement-breakpoint
CREATE INDEX order_line_offering ON order_lines(offering_id, ordered_at);
--> statement-breakpoint
INSERT INTO order_lines (order_id, line_no, revision, customer_id, status, currency, ordered_at, offering_id, quantity, amount_minor)
  SELECT
    head.record_id,
    line.key + 1,
    head.revision,
    json_extract(head.snapshot_json, '$.agreement.customer_id'),
    json_extract(head.snapshot_json, '$.status'),
    json_extract(head.snapshot_json, '$.agreement.currency'),
    (SELECT recorded_at FROM order_catalog_revisions WHERE record_id = head.record_id AND revision = 1),
    json_extract(line.value, '$.offering_id'),
    json_extract(line.value, '$.quantity'),
    json_extract(line.value, '$.quantity') * json_extract(line.value, '$.unit_minor') - json_extract(line.value, '$.discount_minor')
  FROM order_catalog_revisions head, json_each(head.snapshot_json, '$.agreement.lines') line
  WHERE head.revision = (SELECT max(revision) FROM order_catalog_revisions WHERE record_id = head.record_id);
--> statement-breakpoint
CREATE TRIGGER order_line_follow AFTER INSERT ON order_catalog_revisions
BEGIN
  DELETE FROM order_lines WHERE order_id = NEW.record_id;
  INSERT INTO order_lines (order_id, line_no, revision, customer_id, status, currency, ordered_at, offering_id, quantity, amount_minor)
  SELECT
    NEW.record_id,
    line.key + 1,
    NEW.revision,
    json_extract(NEW.snapshot_json, '$.agreement.customer_id'),
    json_extract(NEW.snapshot_json, '$.status'),
    json_extract(NEW.snapshot_json, '$.agreement.currency'),
    (SELECT recorded_at FROM order_catalog_revisions WHERE record_id = NEW.record_id AND revision = 1),
    json_extract(line.value, '$.offering_id'),
    json_extract(line.value, '$.quantity'),
    json_extract(line.value, '$.quantity') * json_extract(line.value, '$.unit_minor') - json_extract(line.value, '$.discount_minor')
  FROM json_each(NEW.snapshot_json, '$.agreement.lines') line;
END;
--> statement-breakpoint
CREATE TABLE expense_lines (
  expense_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  revision INTEGER NOT NULL,
  status TEXT NOT NULL,
  spent_on TEXT NOT NULL,
  project_id TEXT,
  organization_id TEXT,
  amount_minor INTEGER NOT NULL,
  PRIMARY KEY (expense_id, line_no)
);
--> statement-breakpoint
CREATE INDEX expense_line_project ON expense_lines(project_id) WHERE project_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO expense_lines (expense_id, line_no, revision, status, spent_on, project_id, organization_id, amount_minor)
  SELECT
    head.record_id,
    line.key + 1,
    head.revision,
    json_extract(head.snapshot_json, '$.status'),
    json_extract(head.snapshot_json, '$.spent_on'),
    json_extract(line.value, '$.project_id'),
    json_extract(line.value, '$.organization_id'),
    json_extract(line.value, '$.amount_minor')
  FROM expense_revisions head, json_each(head.snapshot_json, '$.lines') line
  WHERE head.revision = (SELECT max(revision) FROM expense_revisions WHERE record_id = head.record_id);
--> statement-breakpoint
CREATE TRIGGER expense_line_follow AFTER INSERT ON expense_revisions
BEGIN
  DELETE FROM expense_lines WHERE expense_id = NEW.record_id;
  INSERT INTO expense_lines (expense_id, line_no, revision, status, spent_on, project_id, organization_id, amount_minor)
  SELECT
    NEW.record_id,
    line.key + 1,
    NEW.revision,
    json_extract(NEW.snapshot_json, '$.status'),
    json_extract(NEW.snapshot_json, '$.spent_on'),
    json_extract(line.value, '$.project_id'),
    json_extract(line.value, '$.organization_id'),
    json_extract(line.value, '$.amount_minor')
  FROM json_each(NEW.snapshot_json, '$.lines') line;
END;
