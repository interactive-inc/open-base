/** 拡張の結合に公開する最新版の列。理由や取引条件は含めない。 */
export const currentCustomerExtensions = `SELECT c.record_id,c.revision,
json_extract(c.snapshot_json,'$.name') AS name,json_extract(c.snapshot_json,'$.status') AS status
FROM counterparty_catalog_revisions c WHERE c.revision=(SELECT max(v.revision) FROM counterparty_catalog_revisions v WHERE v.record_id=c.record_id)`
