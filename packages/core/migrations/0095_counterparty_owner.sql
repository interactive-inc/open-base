-- 担当の従業員で取引先を絞る一覧が、全ての版を読まずに済むようにする。担当の無い前の版はそのまま読める。
CREATE INDEX counterparty_owner ON counterparty_catalog_revisions(json_extract(snapshot_json, '$.owner_employee_id'));
