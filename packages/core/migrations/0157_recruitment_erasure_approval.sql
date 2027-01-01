-- 応募書類を含む候補者を消去したときだけ、鍵の破棄を承認した申請番号を残す。
ALTER TABLE recruitment_erasures ADD COLUMN approval_number INTEGER
  CHECK (approval_number IS NULL OR (typeof(approval_number) = 'integer' AND approval_number > 0));
