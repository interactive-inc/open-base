// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route4 from "@/routes/apps.collections"
import * as route0 from "@/routes/apps.collections.exceptions"
import * as route1 from "@/routes/apps.collections.grants"
import * as route2 from "@/routes/apps.collections.inspect"
import * as route3 from "@/routes/apps.collections.search"
import * as route5 from "@/routes/assets.bookings"
import * as route6 from "@/routes/assets.inventory"
import * as route7 from "@/routes/attendance.leave"
import * as route8 from "@/routes/attendance.schedules"
import * as route9 from "@/routes/attendance.shifts"
import * as route10 from "@/routes/catalog.offerings"
import * as route11 from "@/routes/company.account-directory"
import * as route12 from "@/routes/company.account-employee-links"
import * as route21 from "@/routes/company.application-requests"
import * as route17 from "@/routes/company.application-requests.$applicationRequest"
import * as route13 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route14 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route15 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route16 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route18 from "@/routes/company.application-requests.admin"
import * as route19 from "@/routes/company.application-requests.inbox"
import * as route20 from "@/routes/company.application-requests.me"
import * as route22 from "@/routes/company.application-requests.workflow-repairs"
import * as route25 from "@/routes/company.application-templates"
import * as route23 from "@/routes/company.application-templates.$code"
import * as route24 from "@/routes/company.application-templates.$code.workflow"
import * as route27 from "@/routes/company.approval-delegations"
import * as route26 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route28 from "@/routes/company.assignment-resource-adoptions"
import * as route29 from "@/routes/company.audit-event-exports"
import * as route31 from "@/routes/company.audit-events"
import * as route30 from "@/routes/company.audit-events.$eventId"
import * as route32 from "@/routes/company.authority-resolutions"
import * as route33 from "@/routes/company.bootstrap"
import * as route34 from "@/routes/company.capabilities"
import * as route35 from "@/routes/company.changes"
import * as route36 from "@/routes/company.current-profile"
import * as route38 from "@/routes/company.dashboard"
import * as route37 from "@/routes/company.dashboard.management"
import * as route39 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route40 from "@/routes/company.definitions"
import * as route42 from "@/routes/company.employee-directory"
import * as route41 from "@/routes/company.employee-directory.$code"
import * as route43 from "@/routes/company.employee-lifecycle.$code.events"
import * as route44 from "@/routes/company.employee-lifecycle.$code.state"
import * as route45 from "@/routes/company.employee-registrations"
import * as route46 from "@/routes/company.employee-resource-adoption-batches"
import * as route47 from "@/routes/company.employee-resource-adoptions"
import * as route48 from "@/routes/company.employees"
import * as route49 from "@/routes/company.employment-start-corrections"
import * as route50 from "@/routes/company.employments"
import * as route51 from "@/routes/company.external-identity-imports"
import * as route52 from "@/routes/company.features"
import * as route53 from "@/routes/company.grade-assignment-history"
import * as route54 from "@/routes/company.grade-award-archives.$commandId"
import * as route55 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route56 from "@/routes/company.inbox.counts"
import * as route57 from "@/routes/company.legacy-personnel-action-records"
import * as route58 from "@/routes/company.my-direct-reports"
import * as route59 from "@/routes/company.my-organization-units"
import * as route60 from "@/routes/company.my-profile"
import * as route61 from "@/routes/company.notifications"
import * as route62 from "@/routes/company.organization-changes"
import * as route63 from "@/routes/company.organization-profile"
import * as route64 from "@/routes/company.organization-resource-adoptions"
import * as route65 from "@/routes/company.organization-snapshots"
import * as route66 from "@/routes/company.organization-tree"
import * as route69 from "@/routes/company.organization-units"
import * as route68 from "@/routes/company.organization-units.$code"
import * as route67 from "@/routes/company.organization-units.$code.members"
import * as route70 from "@/routes/company.people"
import * as route72 from "@/routes/company.personal-data-erasure-requests"
import * as route71 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route73 from "@/routes/company.personnel-action-events"
import * as route74 from "@/routes/company.personnel-action-executions"
import * as route75 from "@/routes/company.personnel-action-requests"
import * as route76 from "@/routes/company.personnel-actions"
import * as route77 from "@/routes/company.personnel-annotations"
import * as route78 from "@/routes/company.profile"
import * as route79 from "@/routes/company.reporting-lines.$employeeCode"
import * as route80 from "@/routes/company.resource-history.$type.$resource"
import * as route81 from "@/routes/company.responsibility-resource-adoptions"
import * as route83 from "@/routes/company.workforce-connection-completions"
import * as route84 from "@/routes/directory.contacts"
import * as route85 from "@/routes/directory.customers"
import * as route86 from "@/routes/knowledge.library"
import * as route87 from "@/routes/operations.projects"
import * as route99 from "@/routes/operations.tasks"
import * as route98 from "@/routes/operations.tasks.$task"
import * as route88 from "@/routes/operations.tasks.$task.accept"
import * as route89 from "@/routes/operations.tasks.$task.approve"
import * as route90 from "@/routes/operations.tasks.$task.cancel"
import * as route91 from "@/routes/operations.tasks.$task.evidence.$attachmentId"
import * as route94 from "@/routes/operations.tasks.$task.handovers"
import * as route92 from "@/routes/operations.tasks.$task.handovers.accept"
import * as route93 from "@/routes/operations.tasks.$task.handovers.decline"
import * as route95 from "@/routes/operations.tasks.$task.history"
import * as route96 from "@/routes/operations.tasks.$task.results"
import * as route97 from "@/routes/operations.tasks.$task.return"
import * as route101 from "@/routes/operations.work.definitions"
import * as route100 from "@/routes/operations.work.definitions.$slug"
import * as route102 from "@/routes/operations.work.runs"
import * as route103 from "@/routes/people.development"
import * as route104 from "@/routes/people.meetings"
import * as route105 from "@/routes/people.recognition"
import * as route106 from "@/routes/people.responses"
import * as route108 from "@/routes/people.reviews.cycles"
import * as route107 from "@/routes/people.reviews.cycles.$cycle"
import * as route112 from "@/routes/people.reviews.sheets"
import * as route111 from "@/routes/people.reviews.sheets.$sheet"
import * as route109 from "@/routes/people.reviews.sheets.$sheet.commands"
import * as route110 from "@/routes/people.reviews.sheets.$sheet.history"
import * as route113 from "@/routes/people.surveys"
import * as route114 from "@/routes/sales.activities"
import * as route115 from "@/routes/sales.opportunities"
import * as route116 from "@/routes/sales.orders"
import * as route117 from "@/routes/sales.quotations"
import * as route125 from "@/routes/system.accounts"
import * as route124 from "@/routes/system.accounts.$accountId"
import * as route119 from "@/routes/system.accounts.$accountId.identities"
import * as route118 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route120 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route121 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route123 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route122 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route130 from "@/routes/system.attachments"
import * as route128 from "@/routes/system.attachments.$attachmentId"
import * as route127 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route126 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route129 from "@/routes/system.attachments.purge-unlinked"
import * as route131 from "@/routes/system.audit-disclosure-policies"
import * as route133 from "@/routes/system.audit-events"
import * as route132 from "@/routes/system.audit-events.$eventId"
import * as route134 from "@/routes/system.auth.password.reset"
import * as route135 from "@/routes/system.batch-jobs"
import * as route136 from "@/routes/system.bootstrap"
import * as route143 from "@/routes/system.connectors"
import * as route142 from "@/routes/system.connectors.$connectorId"
import * as route145 from "@/routes/system.dead-letters"
import * as route144 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route147 from "@/routes/system.deliveries"
import * as route146 from "@/routes/system.deliveries.$deliveryId"
import * as route148 from "@/routes/system.health"
import * as route150 from "@/routes/system.inbox-messages.$messageId"
import * as route153 from "@/routes/system.integration-exchanges"
import * as route152 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route151 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route154 from "@/routes/system.machine-sessions"
import * as route156 from "@/routes/system.notifications"
import * as route155 from "@/routes/system.notifications.$notification"
import * as route157 from "@/routes/system.notifications.unread-count"
import * as route159 from "@/routes/system.passkey-recoveries"
import * as route160 from "@/routes/system.permission-definitions"
import * as route163 from "@/routes/system.preserved-records"
import * as route161 from "@/routes/system.preserved-records.$recordId.content"
import * as route162 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route167 from "@/routes/system.principals"
import * as route166 from "@/routes/system.principals.$principalId"
import * as route165 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route164 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route168 from "@/routes/system.proposals.$number.versions.$version"
import * as route170 from "@/routes/system.roles"
import * as route169 from "@/routes/system.roles.$roleId"
import * as route172 from "@/routes/system.step-up-grants"

const routePart0 = createRouteApp()
  .post("/apps/collections", ...route4.POST)
  .post("/apps/collections/exceptions", ...route0.POST)
  .post("/apps/collections/grants", ...route1.POST)
  .post("/apps/collections/inspect", ...route2.POST)
  .post("/apps/collections/search", ...route3.POST)
  .get("/assets/bookings", ...route5.GET)
  .post("/assets/bookings", ...route5.POST)
  .get("/assets/inventory", ...route6.GET)
  .post("/assets/inventory", ...route6.POST)
  .get("/attendance/leave", ...route7.GET)
  .post("/attendance/leave", ...route7.POST)
  .get("/attendance/schedules", ...route8.GET)
  .post("/attendance/schedules", ...route8.POST)
  .get("/attendance/shifts", ...route9.GET)
  .post("/attendance/shifts", ...route9.POST)
  .get("/catalog/offerings", ...route10.GET)
  .post("/catalog/offerings", ...route10.POST)
  .get("/company/account-directory", ...route11.GET)
  .get("/company/account-employee-links", ...route12.GET)
  .post("/company/account-employee-links", ...route12.POST)

const routePart1 = createRouteApp().get("/company/application-requests", ...route21.GET)

const routePart2 = createRouteApp().post("/company/application-requests", ...route21.POST)

const routePart3 = createRouteApp().get("/company/application-requests/admin", ...route18.GET)

const routePart4 = createRouteApp().get("/company/application-requests/inbox", ...route19.GET)

const routePart5 = createRouteApp().get("/company/application-requests/me", ...route20.GET)

const routePart6 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route22.GET,
)

const routePart7 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route17.GET,
)

const routePart8 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route17.PUT,
)

const routePart9 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route17.DELETE,
)

const routePart10 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route13.POST,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route14.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route15.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route16.POST,
)

const routePart14 = createRouteApp().get("/company/application-templates", ...route25.GET)

const routePart15 = createRouteApp().post("/company/application-templates", ...route25.POST)

const routePart16 = createRouteApp().get("/company/application-templates/:code", ...route23.GET)

const routePart17 = createRouteApp().put("/company/application-templates/:code", ...route23.PUT)

const routePart18 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route23.DELETE,
)

const routePart19 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route24.GET,
)

const routePart20 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route24.PUT,
)

const routePart21 = createRouteApp().get("/company/approval-delegations", ...route27.GET)

const routePart22 = createRouteApp().post("/company/approval-delegations", ...route27.POST)

const routePart23 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route26.DELETE,
)

const routePart24 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route28.GET)
  .post("/company/assignment-resource-adoptions", ...route28.POST)
  .post("/company/audit-event-exports", ...route29.POST)
  .get("/company/audit-events", ...route31.GET)
  .get("/company/audit-events/:eventId", ...route30.GET)
  .post("/company/authority-resolutions", ...route32.POST)
  .post("/company/bootstrap", ...route33.POST)
  .get("/company/capabilities", ...route34.GET)
  .get("/company/changes", ...route35.GET)
  .get("/company/current-profile", ...route36.GET)
  .get("/company/dashboard", ...route38.GET)
  .get("/company/dashboard/management", ...route37.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route39.GET)
  .get("/company/definitions", ...route40.GET)
  .post("/company/definitions", ...route40.POST)
  .get("/company/employee-directory", ...route42.GET)
  .get("/company/employee-directory/:code", ...route41.GET)
  .put("/company/employee-directory/:code", ...route41.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route43.GET)
  .get("/company/employee-lifecycle/:code/state", ...route44.GET)
  .post("/company/employee-registrations", ...route45.POST)
  .post("/company/employee-resource-adoption-batches", ...route46.POST)
  .get("/company/employee-resource-adoptions", ...route47.GET)
  .post("/company/employee-resource-adoptions", ...route47.POST)
  .get("/company/employees", ...route48.GET)
  .post("/company/employees", ...route48.POST)
  .get("/company/employment-start-corrections", ...route49.GET)
  .post("/company/employment-start-corrections", ...route49.POST)
  .get("/company/employments", ...route50.GET)
  .post("/company/employments", ...route50.POST)
  .post("/company/external-identity-imports", ...route51.POST)
  .get("/company/features", ...route52.GET)
  .get("/company/grade-assignment-history", ...route53.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route55.GET)
  .get("/company/grade-award-archives/:commandId", ...route54.GET)
  .get("/company/inbox/counts", ...route56.GET)
  .get("/company/legacy-personnel-action-records", ...route57.GET)
  .get("/company/my-direct-reports", ...route58.GET)
  .get("/company/my-organization-units", ...route59.GET)
  .get("/company/my-profile", ...route60.GET)
  .put("/company/my-profile", ...route60.PUT)
  .post("/company/notifications", ...route61.POST)
  .post("/company/organization-changes", ...route62.POST)
  .get("/company/organization-profile", ...route63.GET)
  .put("/company/organization-profile", ...route63.PUT)
  .get("/company/organization-resource-adoptions", ...route64.GET)
  .post("/company/organization-resource-adoptions", ...route64.POST)
  .get("/company/organization-snapshots", ...route65.GET)

const routePart25 = createRouteApp()
  .get("/company/organization-tree", ...route66.GET)
  .get("/company/organization-units", ...route69.GET)
  .post("/company/organization-units", ...route69.POST)
  .get("/company/organization-units/:code", ...route68.GET)
  .put("/company/organization-units/:code", ...route68.PUT)
  .delete("/company/organization-units/:code", ...route68.DELETE)
  .get("/company/organization-units/:code/members", ...route67.GET)
  .get("/company/people", ...route70.GET)
  .post("/company/people", ...route70.POST)
  .post("/company/personal-data-erasure-requests", ...route72.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route71.POST,
  )
  .get("/company/personnel-action-events", ...route73.GET)
  .post("/company/personnel-action-executions", ...route74.POST)

const routePart26 = createRouteApp().get("/company/personnel-action-requests", ...route75.GET)

const routePart27 = createRouteApp().post("/company/personnel-action-requests", ...route75.POST)

const routePart28 = createRouteApp()
  .get("/company/personnel-actions", ...route76.GET)
  .get("/company/personnel-annotations", ...route77.GET)
  .get("/company/profile", ...route78.GET)
  .post("/company/profile", ...route78.POST)
  .get("/company/reporting-lines/:employeeCode", ...route79.GET)
  .get("/company/resource-history/:type/:resource", ...route80.GET)
  .get("/company/responsibility-resource-adoptions", ...route81.GET)
  .post("/company/responsibility-resource-adoptions", ...route81.POST)
  .get("/company/workforce-connection-completions", ...route83.GET)
  .post("/company/workforce-connection-completions", ...route83.POST)
  .get("/directory/contacts", ...route84.GET)
  .post("/directory/contacts", ...route84.POST)
  .get("/directory/customers", ...route85.GET)
  .post("/directory/customers", ...route85.POST)
  .get("/knowledge/library", ...route86.GET)
  .post("/knowledge/library", ...route86.POST)
  .get("/operations/projects", ...route87.GET)
  .post("/operations/projects", ...route87.POST)
  .get("/operations/tasks", ...route99.GET)
  .post("/operations/tasks", ...route99.POST)
  .get("/operations/tasks/:task", ...route98.GET)
  .post("/operations/tasks/:task/accept", ...route88.POST)
  .post("/operations/tasks/:task/approve", ...route89.POST)
  .post("/operations/tasks/:task/cancel", ...route90.POST)
  .get("/operations/tasks/:task/evidence/:attachmentId", ...route91.GET)
  .post("/operations/tasks/:task/handovers", ...route94.POST)
  .post("/operations/tasks/:task/handovers/accept", ...route92.POST)
  .post("/operations/tasks/:task/handovers/decline", ...route93.POST)
  .get("/operations/tasks/:task/history", ...route95.GET)
  .post("/operations/tasks/:task/results", ...route96.POST)
  .post("/operations/tasks/:task/return", ...route97.POST)
  .get("/operations/work/definitions", ...route101.GET)
  .post("/operations/work/definitions", ...route101.POST)
  .delete("/operations/work/definitions/:slug", ...route100.DELETE)
  .get("/operations/work/runs", ...route102.GET)
  .post("/operations/work/runs", ...route102.POST)
  .get("/people/development", ...route103.GET)
  .post("/people/development", ...route103.POST)
  .get("/people/meetings", ...route104.GET)
  .post("/people/meetings", ...route104.POST)
  .get("/people/recognition", ...route105.GET)
  .post("/people/recognition", ...route105.POST)
  .get("/people/responses", ...route106.GET)
  .post("/people/responses", ...route106.POST)
  .get("/people/reviews/cycles", ...route108.GET)
  .post("/people/reviews/cycles", ...route108.POST)
  .get("/people/reviews/cycles/:cycle", ...route107.GET)
  .get("/people/reviews/sheets", ...route112.GET)

const routePart29 = createRouteApp()
  .post("/people/reviews/sheets", ...route112.POST)
  .get("/people/reviews/sheets/:sheet", ...route111.GET)
  .post("/people/reviews/sheets/:sheet/commands", ...route109.POST)
  .get("/people/reviews/sheets/:sheet/history", ...route110.GET)
  .get("/people/surveys", ...route113.GET)
  .post("/people/surveys", ...route113.POST)
  .get("/sales/activities", ...route114.GET)
  .post("/sales/activities", ...route114.POST)
  .get("/sales/opportunities", ...route115.GET)
  .post("/sales/opportunities", ...route115.POST)
  .get("/sales/orders", ...route116.GET)
  .post("/sales/orders", ...route116.POST)
  .get("/sales/quotations", ...route117.GET)
  .post("/sales/quotations", ...route117.POST)
  .get("/system/accounts", ...route125.GET)
  .post("/system/accounts", ...route125.POST)
  .get("/system/accounts/:accountId", ...route124.GET)
  .patch("/system/accounts/:accountId", ...route124.PATCH)
  .get("/system/accounts/:accountId/identities", ...route119.GET)
  .post("/system/accounts/:accountId/identities", ...route119.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route118.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route118.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route120.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route121.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route123.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route123.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route122.DELETE)
  .post("/system/attachments", ...route130.POST)
  .post("/system/attachments/purge-unlinked", ...route129.POST)
  .get("/system/attachments/:attachmentId", ...route128.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route127.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route127.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route126.POST)
  .get("/system/audit-disclosure-policies", ...route131.GET)
  .post("/system/audit-disclosure-policies", ...route131.POST)
  .get("/system/audit-events", ...route133.GET)
  .get("/system/audit-events/:eventId", ...route132.GET)
  .post("/system/auth/password/reset", ...route134.POST)
  .patch("/system/auth/password/reset", ...route134.PATCH)
  .get("/system/batch-jobs", ...route135.GET)
  .post("/system/bootstrap", ...route136.POST)
  .get("/system/connectors", ...route143.GET)
  .post("/system/connectors", ...route143.POST)
  .patch("/system/connectors/:connectorId", ...route142.PATCH)
  .get("/system/dead-letters", ...route145.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route144.POST)
  .get("/system/deliveries", ...route147.GET)
  .post("/system/deliveries", ...route147.POST)

const routePart30 = createRouteApp()
  .patch("/system/deliveries/:deliveryId", ...route146.PATCH)
  .get("/system/health", ...route148.GET)
  .patch("/system/inbox-messages/:messageId", ...route150.PATCH)
  .get("/system/integration-exchanges", ...route153.GET)
  .post("/system/integration-exchanges", ...route153.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route152.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route152.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route151.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route151.POST)
  .post("/system/machine-sessions", ...route154.POST)
  .get("/system/notifications", ...route156.GET)
  .post("/system/notifications", ...route156.POST)
  .patch("/system/notifications", ...route156.PATCH)
  .get("/system/notifications/unread-count", ...route157.GET)
  .get("/system/notifications/:notification", ...route155.GET)
  .patch("/system/notifications/:notification", ...route155.PATCH)
  .delete("/system/notifications/:notification", ...route155.DELETE)
  .post("/system/passkey-recoveries", ...route159.POST)
  .get("/system/permission-definitions", ...route160.GET)
  .get("/system/preserved-records", ...route163.GET)
  .get("/system/preserved-records/:recordId/content", ...route161.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route162.GET)
  .get("/system/principals", ...route167.GET)
  .post("/system/principals", ...route167.POST)
  .get("/system/principals/:principalId", ...route166.GET)
  .patch("/system/principals/:principalId", ...route166.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route165.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route165.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route164.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route168.GET)
  .get("/system/roles", ...route170.GET)
  .post("/system/roles", ...route170.POST)
  .get("/system/roles/:roleId", ...route169.GET)
  .patch("/system/roles/:roleId", ...route169.PATCH)
  .delete("/system/roles/:roleId", ...route169.DELETE)
  .post("/system/step-up-grants", ...route172.POST)

export const app = createAppBase()
  .route("/", routePart0)
  .route("/", routePart1)
  .route("/", routePart2)
  .route("/", routePart3)
  .route("/", routePart4)
  .route("/", routePart5)
  .route("/", routePart6)
  .route("/", routePart7)
  .route("/", routePart8)
  .route("/", routePart9)
  .route("/", routePart10)
  .route("/", routePart11)
  .route("/", routePart12)
  .route("/", routePart13)
  .route("/", routePart14)
  .route("/", routePart15)
  .route("/", routePart16)
  .route("/", routePart17)
  .route("/", routePart18)
  .route("/", routePart19)
  .route("/", routePart20)
  .route("/", routePart21)
  .route("/", routePart22)
  .route("/", routePart23)
  .route("/", routePart24)
  .route("/", routePart25)
  .route("/", routePart26)
  .route("/", routePart27)
  .route("/", routePart28)
  .route("/", routePart29)
  .route("/", routePart30)

export type AppType = typeof app

/**
 * routeを小さなHono appへ分割し、hc の型計算を再帰上限内で済ませた Client 型。
 * web/cli はこの型と AppType を type-only で import し、自前の hc<AppType>() に渡す。
 * 実行時に app 本体（全ルート）を消費側のバンドルへ引き込まないよう、ファクトリは置かない。
 */
type ApiClientPart0 = ReturnType<typeof hc<typeof routePart0>>
type ApiClientPart1 = ReturnType<typeof hc<typeof routePart1>>
type ApiClientPart2 = ReturnType<typeof hc<typeof routePart2>>
type ApiClientPart3 = ReturnType<typeof hc<typeof routePart3>>
type ApiClientPart4 = ReturnType<typeof hc<typeof routePart4>>
type ApiClientPart5 = ReturnType<typeof hc<typeof routePart5>>
type ApiClientPart6 = ReturnType<typeof hc<typeof routePart6>>
type ApiClientPart7 = ReturnType<typeof hc<typeof routePart7>>
type ApiClientPart8 = ReturnType<typeof hc<typeof routePart8>>
type ApiClientPart9 = ReturnType<typeof hc<typeof routePart9>>
type ApiClientPart10 = ReturnType<typeof hc<typeof routePart10>>
type ApiClientPart11 = ReturnType<typeof hc<typeof routePart11>>
type ApiClientPart12 = ReturnType<typeof hc<typeof routePart12>>
type ApiClientPart13 = ReturnType<typeof hc<typeof routePart13>>
type ApiClientPart14 = ReturnType<typeof hc<typeof routePart14>>
type ApiClientPart15 = ReturnType<typeof hc<typeof routePart15>>
type ApiClientPart16 = ReturnType<typeof hc<typeof routePart16>>
type ApiClientPart17 = ReturnType<typeof hc<typeof routePart17>>
type ApiClientPart18 = ReturnType<typeof hc<typeof routePart18>>
type ApiClientPart19 = ReturnType<typeof hc<typeof routePart19>>
type ApiClientPart20 = ReturnType<typeof hc<typeof routePart20>>
type ApiClientPart21 = ReturnType<typeof hc<typeof routePart21>>
type ApiClientPart22 = ReturnType<typeof hc<typeof routePart22>>
type ApiClientPart23 = ReturnType<typeof hc<typeof routePart23>>
type ApiClientPart24 = ReturnType<typeof hc<typeof routePart24>>
type ApiClientPart25 = ReturnType<typeof hc<typeof routePart25>>
type ApiClientPart26 = ReturnType<typeof hc<typeof routePart26>>
type ApiClientPart27 = ReturnType<typeof hc<typeof routePart27>>
type ApiClientPart28 = ReturnType<typeof hc<typeof routePart28>>
type ApiClientPart29 = ReturnType<typeof hc<typeof routePart29>>
type ApiClientPart30 = ReturnType<typeof hc<typeof routePart30>>
export type ApiClient = ApiClientPart0 &
  ApiClientPart1 &
  ApiClientPart2 &
  ApiClientPart3 &
  ApiClientPart4 &
  ApiClientPart5 &
  ApiClientPart6 &
  ApiClientPart7 &
  ApiClientPart8 &
  ApiClientPart9 &
  ApiClientPart10 &
  ApiClientPart11 &
  ApiClientPart12 &
  ApiClientPart13 &
  ApiClientPart14 &
  ApiClientPart15 &
  ApiClientPart16 &
  ApiClientPart17 &
  ApiClientPart18 &
  ApiClientPart19 &
  ApiClientPart20 &
  ApiClientPart21 &
  ApiClientPart22 &
  ApiClientPart23 &
  ApiClientPart24 &
  ApiClientPart25 &
  ApiClientPart26 &
  ApiClientPart27 &
  ApiClientPart28 &
  ApiClientPart29 &
  ApiClientPart30
