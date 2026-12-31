-- 振替案を確かめてから計上するまでに、対象の期末までの計上が増えたら振替をやり直す。
CREATE TRIGGER journal_transfer_stale BEFORE INSERT ON journal_entry_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'posted'
  AND json_type(NEW.snapshot_json, '$.fiscal_transfer') = 'object'
  AND json_extract(NEW.snapshot_json, '$.corrects') IS NULL
  AND json_extract(NEW.snapshot_json, '$.fiscal_transfer.last_posting_number') IS NOT (
    SELECT coalesce(max(number), 0) FROM journal_postings
    WHERE entry_date <= json_extract(NEW.snapshot_json, '$.entry_date')
  )
BEGIN SELECT raise(ABORT, 'journal_transfer_stale'); END;
