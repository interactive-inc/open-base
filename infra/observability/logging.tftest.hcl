mock_provider "cloudflare" {}

variables {
  account_id         = "00000000000000000000000000000000"
  worker_name        = "example"
  worker_destination = "r2://example-runtime"
}

run "default_scope" {
  command = plan
  assert {
    condition = (
      !cloudflare_logpush_job.worker.enabled &&
      length(cloudflare_logpush_job.access) == 0 &&
      jsondecode(cloudflare_logpush_job.worker.filter).where.value == var.worker_name &&
      length(setintersection(toset(cloudflare_logpush_job.worker.output_options.field_names), toset(["Event", "Exceptions"]))) == 0
    )
    error_message = "Unexpected export scope."
  }
}

run "reject_shared_destination" {
  command = plan
  variables {
    access_app_id      = "00000000-0000-0000-0000-000000000001"
    access_destination = "r2://example-runtime"
  }
  expect_failures = [cloudflare_logpush_job.access]
}

run "access_scope" {
  command = plan
  variables {
    access_app_id      = "00000000-0000-0000-0000-000000000001"
    access_destination = "r2://example-auth"
    enabled            = true
  }
  assert {
    condition = (
      cloudflare_logpush_job.access[0].enabled &&
      jsondecode(cloudflare_logpush_job.access[0].filter).where.value == var.access_app_id &&
      toset(cloudflare_logpush_job.access[0].output_options.field_names) == toset(["CreatedAt", "AppUUID", "Action", "Allowed", "RayID"])
    )
    error_message = "Unexpected authentication fields or scope."
  }
}
