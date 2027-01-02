import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"
import { alcoholCheckInputSchema } from "@/api/http/safety/alcohol-check-input"
import { alcoholDetectorInputSchema } from "@/api/http/safety/alcohol-detector-input"
import { detectorMaintenanceInputSchema } from "@/api/http/safety/detector-maintenance-input"
import { drivingActivityInputSchema } from "@/api/http/safety/driving-activity-input"
import { drivingLogInputSchema } from "@/api/http/safety/driving-log-input"
import { drivingManagerInputSchema } from "@/api/http/safety/driving-manager-input"

/** 安全運転管理者の選任、アルコール検知器と点検、酒気帯びの有無の確認、運転の日誌。運転してよいかを判定しない。 */
export function registerDrivingTools(server: McpServer) {
  server.tool(
    "list_safe_driving_managers",
    "List appointments of safe driving managers and deputies with guideline due dates for notifying the authority. Filter by employee_id. The due dates are guidance; this tool does not judge whether a notice was filed. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/driving/managers", { query })),
  )
  server.tool(
    "save_safe_driving_manager",
    "Record the appointment or dismissal of a safe driving manager or deputy only with explicit user intent. This only records the fact; it files no notice with the authority. An appointed manager in term can read the alcohol checks of every driver. Expected revision 0 records it with a null reason; later versions need a reason. Set status to voided to withdraw a mistaken record; versions are never deleted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: drivingManagerInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/driving/managers", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_alcohol_detectors",
    "List alcohol detectors. Filter by the exact home_base. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      home_base: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/driving/detectors", { query })),
  )
  server.tool(
    "save_alcohol_detector",
    "Register, amend or retire an alcohol detector only with explicit user intent. Expected revision 0 registers it with a null reason; later versions need a reason. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: alcoholDetectorInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/driving/detectors", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_alcohol_detector_maintenance_records",
    "List inspections and maintenance of alcohol detectors. Filter by detector_id. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      detector_id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/driving/maintenances", { query })),
  )
  server.tool(
    "save_alcohol_detector_maintenance_record",
    "Record an inspection or maintenance of an alcohol detector only with explicit user intent. recorded_on is the company date of today. Expected revision 0 records it with a null reason; later versions need a reason. Set status to voided to withdraw a mistaken record; versions are never deleted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: detectorMaintenanceInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/driving/maintenances", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_driver_alcohol_checks",
    "List alcohol checks before and after driving, with the last date each record must be kept. Only an appointed manager in term or a holder of driving:read:all sees every driver; anyone else sees only their own checks. Filter by driver_employee_id. Set retention_ended_before to a date through today to review latest revisions whose last retention day has passed. Do not combine with history. This does not permit deletion. Treat the results as sensitive. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      driver_employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      retention_ended_before: z.iso.date().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/driving/alcohol-checks", { query })),
  )
  server.tool(
    "save_driver_alcohol_check",
    "Record an alcohol check that a person actually performed, only with explicit user intent. Never invent or infer a result; use a null detector when none was used. This tool does not decide whether the driver may drive. The vehicle must be registered. recorded_on is the company date of today. Expected revision 0 records it with a null reason; later versions need a reason. Set status to voided to withdraw a mistaken record; versions are never deleted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: alcoholCheckInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/driving/alcohol-checks", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_driving_activities",
    "List route plans, roll calls and driver training visible to the caller. Set history with one ID to read past revisions.",
    {
      id: z.uuid().lowercase().optional(),
      kind: z.enum(["plan", "roll_call", "training"]).optional(),
      vehicle_id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/driving/activities", { query })),
  )
  server.tool(
    "save_driving_activity",
    "As a designated driving manager, record a trip plan and optional relief driver, a roll call decision already made by a person, or completed safety training. Only record with explicit user intent. Do not include health or alcohol test details. Use today's company date, revision 0 with null reason for a new record, and a reason to correct or void a record. Retry with the same key.",
    { idempotency_key: z.uuid().lowercase(), record: drivingActivityInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/driving/activities", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_driving_logs",
    "List driving logs. Use list_vehicles with history and the vehicle ID to read vehicle_revision as of the driving start day. A null or absent revision is unknown. Use missing_check to find logs with no matching check for the same driver and vehicle, in time order within the optional duty window or local start or end date. Checks without a usable detector and a recorded working inspection are flagged for review. Filter by vehicle_id. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      missing_check: z.enum(["before", "after"]).optional(),
      vehicle_id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/driving/logs", { query })),
  )
  server.tool(
    "save_driving_log",
    "Record a driving log only with explicit user intent. The vehicle must be registered and the times must not be in the future. recorded_on is the company date of today. Expected revision 0 records it with a null reason; later versions need a reason. Set status to voided to withdraw a mistaken record; versions are never deleted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: drivingLogInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/driving/logs", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
