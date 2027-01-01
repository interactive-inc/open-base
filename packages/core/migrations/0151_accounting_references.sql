CREATE INDEX invoice_contract ON invoice_revisions(json_extract(snapshot_json, '$.basis.contract_id'), record_id);
--> statement-breakpoint
CREATE INDEX fixed_asset_equipment ON fixed_asset_revisions(json_extract(snapshot_json, '$.equipment.id'), record_id);
--> statement-breakpoint
CREATE INDEX fixed_asset_correction_equipment ON fixed_asset_revisions(json_extract(snapshot_json, '$.correction.equipment.id'));
