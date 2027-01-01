CREATE INDEX purchase_contract_orders ON purchase_catalog_revisions(
  json_extract(snapshot_json, '$.contract.id'),
  json_extract(snapshot_json, '$.notice.ordered_on'),
  record_id
);
