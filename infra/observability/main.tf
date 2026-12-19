terraform {
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

variable "account_id" {
  type = string
}
variable "worker_name" {
  type = string
  validation {
    condition     = length(trimspace(var.worker_name)) > 0
    error_message = "Worker name is required."
  }
}
variable "access_app_id" {
  type    = string
  default = null
  validation {
    condition     = var.access_app_id == null || can(regex("^[0-9a-fA-F-]{36}$", var.access_app_id))
    error_message = "Supply an Access application UUID or omit this job."
  }
}
variable "worker_destination" {
  type      = string
  sensitive = true
}
variable "access_destination" {
  type      = string
  sensitive = true
  default   = null
}
variable "enabled" {
  type    = bool
  default = false
}

resource "cloudflare_logpush_job" "worker" {
  account_id       = var.account_id
  name             = "${var.worker_name}-runtime"
  enabled          = var.enabled
  dataset          = "workers_trace_events"
  destination_conf = var.worker_destination
  filter           = jsonencode({ where = { key = "ScriptName", operator = "eq", value = var.worker_name } })
  output_options = {
    field_names = ["EventTimestampMs", "ScriptName", "Outcome", "CPUTimeMs", "WallTimeMs", "Logs"]
  }
}

resource "cloudflare_logpush_job" "access" {
  count            = var.access_app_id == null ? 0 : 1
  account_id       = var.account_id
  name             = "${var.worker_name}-authentication"
  enabled          = var.enabled
  dataset          = "access_requests"
  destination_conf = var.access_destination
  filter           = jsonencode({ where = { key = "AppUUID", operator = "eq", value = var.access_app_id } })
  output_options = {
    field_names = ["CreatedAt", "AppUUID", "Action", "Allowed", "RayID"]
  }
  lifecycle {
    precondition {
      condition     = var.access_destination != null && var.access_destination != var.worker_destination
      error_message = "Configure a separate destination for authentication events."
    }
  }
}
