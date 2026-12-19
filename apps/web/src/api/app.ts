// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route4 from "@/routes/app.collections"
import * as route0 from "@/routes/app.collections.exceptions"
import * as route1 from "@/routes/app.collections.grants"
import * as route2 from "@/routes/app.collections.inspect"
import * as route3 from "@/routes/app.collections.search"
import * as route5 from "@/routes/asset.bookings"
import * as route6 from "@/routes/asset.equipment"
import * as route7 from "@/routes/attendance.leave"
import * as route8 from "@/routes/attendance.schedules"
import * as route9 from "@/routes/attendance.shifts"
import * as route10 from "@/routes/catalog.offerings"
import * as route11 from "@/routes/commerce.activities"
import * as route12 from "@/routes/commerce.contracts"
import * as route13 from "@/routes/commerce.opportunities"
import * as route14 from "@/routes/commerce.orders"
import * as route15 from "@/routes/commerce.quotations"
import * as route16 from "@/routes/company.account-directory"
import * as route17 from "@/routes/company.account-employee-links"
import * as route26 from "@/routes/company.application-requests"
import * as route22 from "@/routes/company.application-requests.$applicationRequest"
import * as route18 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route19 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route20 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route21 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route23 from "@/routes/company.application-requests.admin"
import * as route24 from "@/routes/company.application-requests.inbox"
import * as route25 from "@/routes/company.application-requests.me"
import * as route27 from "@/routes/company.application-requests.workflow-repairs"
import * as route30 from "@/routes/company.application-templates"
import * as route28 from "@/routes/company.application-templates.$code"
import * as route29 from "@/routes/company.application-templates.$code.workflow"
import * as route32 from "@/routes/company.approval-delegations"
import * as route31 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route33 from "@/routes/company.assignment-resource-adoptions"
import * as route34 from "@/routes/company.audit-event-exports"
import * as route36 from "@/routes/company.audit-events"
import * as route35 from "@/routes/company.audit-events.$eventId"
import * as route37 from "@/routes/company.authority-resolutions"
import * as route38 from "@/routes/company.bootstrap"
import * as route39 from "@/routes/company.capabilities"
import * as route40 from "@/routes/company.changes"
import * as route41 from "@/routes/company.current-profile"
import * as route43 from "@/routes/company.dashboard"
import * as route42 from "@/routes/company.dashboard.management"
import * as route44 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route45 from "@/routes/company.definitions"
import * as route47 from "@/routes/company.employee-directory"
import * as route46 from "@/routes/company.employee-directory.$code"
import * as route48 from "@/routes/company.employee-lifecycle.$code.events"
import * as route49 from "@/routes/company.employee-lifecycle.$code.state"
import * as route50 from "@/routes/company.employee-registrations"
import * as route51 from "@/routes/company.employee-resource-adoption-batches"
import * as route52 from "@/routes/company.employee-resource-adoptions"
import * as route53 from "@/routes/company.employees"
import * as route54 from "@/routes/company.employment-start-corrections"
import * as route55 from "@/routes/company.employments"
import * as route56 from "@/routes/company.external-identity-imports"
import * as route57 from "@/routes/company.features"
import * as route58 from "@/routes/company.grade-assignment-history"
import * as route59 from "@/routes/company.grade-award-archives.$commandId"
import * as route60 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route61 from "@/routes/company.inbox.counts"
import * as route62 from "@/routes/company.legacy-personnel-action-records"
import * as route63 from "@/routes/company.my-direct-reports"
import * as route64 from "@/routes/company.my-organization-units"
import * as route65 from "@/routes/company.my-profile"
import * as route66 from "@/routes/company.notifications"
import * as route67 from "@/routes/company.organization-changes"
import * as route68 from "@/routes/company.organization-profile"
import * as route69 from "@/routes/company.organization-resource-adoptions"
import * as route70 from "@/routes/company.organization-snapshots"
import * as route71 from "@/routes/company.organization-tree"
import * as route74 from "@/routes/company.organization-units"
import * as route73 from "@/routes/company.organization-units.$code"
import * as route72 from "@/routes/company.organization-units.$code.members"
import * as route75 from "@/routes/company.people"
import * as route77 from "@/routes/company.personal-data-erasure-requests"
import * as route76 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route78 from "@/routes/company.personnel-action-events"
import * as route79 from "@/routes/company.personnel-action-executions"
import * as route80 from "@/routes/company.personnel-action-requests"
import * as route81 from "@/routes/company.personnel-actions"
import * as route82 from "@/routes/company.personnel-annotations"
import * as route83 from "@/routes/company.profile"
import * as route84 from "@/routes/company.reporting-lines.$employeeCode"
import * as route85 from "@/routes/company.resource-history.$type.$resource"
import * as route86 from "@/routes/company.responsibility-resource-adoptions"
import * as route88 from "@/routes/company.workforce-connection-completions"
import * as route89 from "@/routes/knowledge.documents"
import * as route90 from "@/routes/party.contacts"
import * as route91 from "@/routes/party.counterparties"
import * as route99 from "@/routes/system.accounts"
import * as route98 from "@/routes/system.accounts.$accountId"
import * as route93 from "@/routes/system.accounts.$accountId.identities"
import * as route92 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route94 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route95 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route97 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route96 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route104 from "@/routes/system.attachments"
import * as route102 from "@/routes/system.attachments.$attachmentId"
import * as route101 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route100 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route103 from "@/routes/system.attachments.purge-unlinked"
import * as route105 from "@/routes/system.audit-disclosure-policies"
import * as route107 from "@/routes/system.audit-events"
import * as route106 from "@/routes/system.audit-events.$eventId"
import * as route108 from "@/routes/system.auth.password.reset"
import * as route109 from "@/routes/system.batch-jobs"
import * as route110 from "@/routes/system.bootstrap"
import * as route117 from "@/routes/system.connectors"
import * as route116 from "@/routes/system.connectors.$connectorId"
import * as route119 from "@/routes/system.dead-letters"
import * as route118 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route121 from "@/routes/system.deliveries"
import * as route120 from "@/routes/system.deliveries.$deliveryId"
import * as route122 from "@/routes/system.health"
import * as route124 from "@/routes/system.inbox-messages.$messageId"
import * as route127 from "@/routes/system.integration-exchanges"
import * as route126 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route125 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route128 from "@/routes/system.machine-sessions"
import * as route130 from "@/routes/system.notifications"
import * as route129 from "@/routes/system.notifications.$notification"
import * as route131 from "@/routes/system.notifications.unread-count"
import * as route133 from "@/routes/system.passkey-recoveries"
import * as route134 from "@/routes/system.permission-definitions"
import * as route137 from "@/routes/system.preserved-records"
import * as route135 from "@/routes/system.preserved-records.$recordId.content"
import * as route136 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route141 from "@/routes/system.principals"
import * as route140 from "@/routes/system.principals.$principalId"
import * as route139 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route138 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route142 from "@/routes/system.proposals.$number.versions.$version"
import * as route144 from "@/routes/system.roles"
import * as route143 from "@/routes/system.roles.$roleId"
import * as route146 from "@/routes/system.step-up-grants"
import * as route148 from "@/routes/talent.development"
import * as route149 from "@/routes/talent.meetings"
import * as route150 from "@/routes/talent.recognition"
import * as route151 from "@/routes/talent.responses"
import * as route153 from "@/routes/talent.reviews.cycles"
import * as route152 from "@/routes/talent.reviews.cycles.$cycle"
import * as route157 from "@/routes/talent.reviews.sheets"
import * as route156 from "@/routes/talent.reviews.sheets.$sheet"
import * as route154 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route155 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route158 from "@/routes/talent.surveys"
import * as route159 from "@/routes/work.projects"
import * as route161 from "@/routes/work.routines.definitions"
import * as route160 from "@/routes/work.routines.definitions.$slug"
import * as route162 from "@/routes/work.routines.runs"
import * as route174 from "@/routes/work.tasks"
import * as route173 from "@/routes/work.tasks.$task"
import * as route163 from "@/routes/work.tasks.$task.accept"
import * as route164 from "@/routes/work.tasks.$task.approve"
import * as route165 from "@/routes/work.tasks.$task.cancel"
import * as route166 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route169 from "@/routes/work.tasks.$task.handovers"
import * as route167 from "@/routes/work.tasks.$task.handovers.accept"
import * as route168 from "@/routes/work.tasks.$task.handovers.decline"
import * as route170 from "@/routes/work.tasks.$task.history"
import * as route171 from "@/routes/work.tasks.$task.results"
import * as route172 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .post("/app/collections", ...route4.POST)
  .post("/app/collections/exceptions", ...route0.POST)
  .post("/app/collections/grants", ...route1.POST)
  .post("/app/collections/inspect", ...route2.POST)
  .post("/app/collections/search", ...route3.POST)
  .get("/asset/bookings", ...route5.GET)
  .post("/asset/bookings", ...route5.POST)
  .get("/asset/equipment", ...route6.GET)
  .post("/asset/equipment", ...route6.POST)
  .get("/attendance/leave", ...route7.GET)
  .post("/attendance/leave", ...route7.POST)
  .get("/attendance/schedules", ...route8.GET)
  .post("/attendance/schedules", ...route8.POST)
  .get("/attendance/shifts", ...route9.GET)
  .post("/attendance/shifts", ...route9.POST)
  .get("/catalog/offerings", ...route10.GET)
  .post("/catalog/offerings", ...route10.POST)
  .get("/commerce/activities", ...route11.GET)
  .post("/commerce/activities", ...route11.POST)
  .get("/commerce/contracts", ...route12.GET)
  .post("/commerce/contracts", ...route12.POST)
  .get("/commerce/opportunities", ...route13.GET)
  .post("/commerce/opportunities", ...route13.POST)
  .get("/commerce/orders", ...route14.GET)
  .post("/commerce/orders", ...route14.POST)
  .get("/commerce/quotations", ...route15.GET)
  .post("/commerce/quotations", ...route15.POST)
  .get("/company/account-directory", ...route16.GET)
  .get("/company/account-employee-links", ...route17.GET)
  .post("/company/account-employee-links", ...route17.POST)

const routePart1 = createRouteApp().get("/company/application-requests", ...route26.GET)

const routePart2 = createRouteApp().post("/company/application-requests", ...route26.POST)

const routePart3 = createRouteApp().get("/company/application-requests/admin", ...route23.GET)

const routePart4 = createRouteApp().get("/company/application-requests/inbox", ...route24.GET)

const routePart5 = createRouteApp().get("/company/application-requests/me", ...route25.GET)

const routePart6 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route27.GET,
)

const routePart7 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route22.GET,
)

const routePart8 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route22.PUT,
)

const routePart9 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route22.DELETE,
)

const routePart10 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route18.POST,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route19.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route20.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route21.POST,
)

const routePart14 = createRouteApp().get("/company/application-templates", ...route30.GET)

const routePart15 = createRouteApp().post("/company/application-templates", ...route30.POST)

const routePart16 = createRouteApp().get("/company/application-templates/:code", ...route28.GET)

const routePart17 = createRouteApp().put("/company/application-templates/:code", ...route28.PUT)

const routePart18 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route28.DELETE,
)

const routePart19 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route29.GET,
)

const routePart20 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route29.PUT,
)

const routePart21 = createRouteApp().get("/company/approval-delegations", ...route32.GET)

const routePart22 = createRouteApp().post("/company/approval-delegations", ...route32.POST)

const routePart23 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route31.DELETE,
)

const routePart24 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route33.GET)
  .post("/company/assignment-resource-adoptions", ...route33.POST)
  .post("/company/audit-event-exports", ...route34.POST)
  .get("/company/audit-events", ...route36.GET)
  .get("/company/audit-events/:eventId", ...route35.GET)
  .post("/company/authority-resolutions", ...route37.POST)
  .post("/company/bootstrap", ...route38.POST)
  .get("/company/capabilities", ...route39.GET)
  .get("/company/changes", ...route40.GET)
  .get("/company/current-profile", ...route41.GET)
  .get("/company/dashboard", ...route43.GET)
  .get("/company/dashboard/management", ...route42.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route44.GET)
  .get("/company/definitions", ...route45.GET)
  .post("/company/definitions", ...route45.POST)
  .get("/company/employee-directory", ...route47.GET)
  .get("/company/employee-directory/:code", ...route46.GET)
  .put("/company/employee-directory/:code", ...route46.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route48.GET)
  .get("/company/employee-lifecycle/:code/state", ...route49.GET)
  .post("/company/employee-registrations", ...route50.POST)
  .post("/company/employee-resource-adoption-batches", ...route51.POST)
  .get("/company/employee-resource-adoptions", ...route52.GET)
  .post("/company/employee-resource-adoptions", ...route52.POST)
  .get("/company/employees", ...route53.GET)
  .post("/company/employees", ...route53.POST)
  .get("/company/employment-start-corrections", ...route54.GET)
  .post("/company/employment-start-corrections", ...route54.POST)
  .get("/company/employments", ...route55.GET)
  .post("/company/employments", ...route55.POST)
  .post("/company/external-identity-imports", ...route56.POST)
  .get("/company/features", ...route57.GET)
  .get("/company/grade-assignment-history", ...route58.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route60.GET)
  .get("/company/grade-award-archives/:commandId", ...route59.GET)
  .get("/company/inbox/counts", ...route61.GET)
  .get("/company/legacy-personnel-action-records", ...route62.GET)
  .get("/company/my-direct-reports", ...route63.GET)
  .get("/company/my-organization-units", ...route64.GET)
  .get("/company/my-profile", ...route65.GET)
  .put("/company/my-profile", ...route65.PUT)
  .post("/company/notifications", ...route66.POST)
  .post("/company/organization-changes", ...route67.POST)
  .get("/company/organization-profile", ...route68.GET)
  .put("/company/organization-profile", ...route68.PUT)
  .get("/company/organization-resource-adoptions", ...route69.GET)
  .post("/company/organization-resource-adoptions", ...route69.POST)
  .get("/company/organization-snapshots", ...route70.GET)

const routePart25 = createRouteApp()
  .get("/company/organization-tree", ...route71.GET)
  .get("/company/organization-units", ...route74.GET)
  .post("/company/organization-units", ...route74.POST)
  .get("/company/organization-units/:code", ...route73.GET)
  .put("/company/organization-units/:code", ...route73.PUT)
  .delete("/company/organization-units/:code", ...route73.DELETE)
  .get("/company/organization-units/:code/members", ...route72.GET)
  .get("/company/people", ...route75.GET)
  .post("/company/people", ...route75.POST)
  .post("/company/personal-data-erasure-requests", ...route77.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route76.POST,
  )
  .get("/company/personnel-action-events", ...route78.GET)
  .post("/company/personnel-action-executions", ...route79.POST)

const routePart26 = createRouteApp().get("/company/personnel-action-requests", ...route80.GET)

const routePart27 = createRouteApp().post("/company/personnel-action-requests", ...route80.POST)

const routePart28 = createRouteApp()
  .get("/company/personnel-actions", ...route81.GET)
  .get("/company/personnel-annotations", ...route82.GET)
  .get("/company/profile", ...route83.GET)
  .post("/company/profile", ...route83.POST)
  .get("/company/reporting-lines/:employeeCode", ...route84.GET)
  .get("/company/resource-history/:type/:resource", ...route85.GET)
  .get("/company/responsibility-resource-adoptions", ...route86.GET)
  .post("/company/responsibility-resource-adoptions", ...route86.POST)
  .get("/company/workforce-connection-completions", ...route88.GET)
  .post("/company/workforce-connection-completions", ...route88.POST)
  .get("/knowledge/documents", ...route89.GET)
  .post("/knowledge/documents", ...route89.POST)
  .get("/party/contacts", ...route90.GET)
  .post("/party/contacts", ...route90.POST)
  .get("/party/counterparties", ...route91.GET)
  .post("/party/counterparties", ...route91.POST)
  .get("/system/accounts", ...route99.GET)
  .post("/system/accounts", ...route99.POST)
  .get("/system/accounts/:accountId", ...route98.GET)
  .patch("/system/accounts/:accountId", ...route98.PATCH)
  .get("/system/accounts/:accountId/identities", ...route93.GET)
  .post("/system/accounts/:accountId/identities", ...route93.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route92.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route92.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route94.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route95.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route97.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route97.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route96.DELETE)
  .post("/system/attachments", ...route104.POST)
  .post("/system/attachments/purge-unlinked", ...route103.POST)
  .get("/system/attachments/:attachmentId", ...route102.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route101.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route101.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route100.POST)
  .get("/system/audit-disclosure-policies", ...route105.GET)
  .post("/system/audit-disclosure-policies", ...route105.POST)
  .get("/system/audit-events", ...route107.GET)
  .get("/system/audit-events/:eventId", ...route106.GET)
  .post("/system/auth/password/reset", ...route108.POST)
  .patch("/system/auth/password/reset", ...route108.PATCH)
  .get("/system/batch-jobs", ...route109.GET)
  .post("/system/bootstrap", ...route110.POST)
  .get("/system/connectors", ...route117.GET)
  .post("/system/connectors", ...route117.POST)
  .patch("/system/connectors/:connectorId", ...route116.PATCH)
  .get("/system/dead-letters", ...route119.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route118.POST)

const routePart29 = createRouteApp()
  .get("/system/deliveries", ...route121.GET)
  .post("/system/deliveries", ...route121.POST)
  .patch("/system/deliveries/:deliveryId", ...route120.PATCH)
  .get("/system/health", ...route122.GET)
  .patch("/system/inbox-messages/:messageId", ...route124.PATCH)
  .get("/system/integration-exchanges", ...route127.GET)
  .post("/system/integration-exchanges", ...route127.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route126.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route126.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route125.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route125.POST)
  .post("/system/machine-sessions", ...route128.POST)
  .get("/system/notifications", ...route130.GET)
  .post("/system/notifications", ...route130.POST)
  .patch("/system/notifications", ...route130.PATCH)
  .get("/system/notifications/unread-count", ...route131.GET)
  .get("/system/notifications/:notification", ...route129.GET)
  .patch("/system/notifications/:notification", ...route129.PATCH)
  .delete("/system/notifications/:notification", ...route129.DELETE)
  .post("/system/passkey-recoveries", ...route133.POST)
  .get("/system/permission-definitions", ...route134.GET)
  .get("/system/preserved-records", ...route137.GET)
  .get("/system/preserved-records/:recordId/content", ...route135.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route136.GET)
  .get("/system/principals", ...route141.GET)
  .post("/system/principals", ...route141.POST)
  .get("/system/principals/:principalId", ...route140.GET)
  .patch("/system/principals/:principalId", ...route140.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route139.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route139.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route138.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route142.GET)
  .get("/system/roles", ...route144.GET)
  .post("/system/roles", ...route144.POST)
  .get("/system/roles/:roleId", ...route143.GET)
  .patch("/system/roles/:roleId", ...route143.PATCH)
  .delete("/system/roles/:roleId", ...route143.DELETE)
  .post("/system/step-up-grants", ...route146.POST)
  .get("/talent/development", ...route148.GET)
  .post("/talent/development", ...route148.POST)
  .get("/talent/meetings", ...route149.GET)
  .post("/talent/meetings", ...route149.POST)
  .get("/talent/recognition", ...route150.GET)
  .post("/talent/recognition", ...route150.POST)
  .get("/talent/responses", ...route151.GET)
  .post("/talent/responses", ...route151.POST)
  .get("/talent/reviews/cycles", ...route153.GET)
  .post("/talent/reviews/cycles", ...route153.POST)

const routePart30 = createRouteApp()
  .get("/talent/reviews/cycles/:cycle", ...route152.GET)
  .get("/talent/reviews/sheets", ...route157.GET)
  .post("/talent/reviews/sheets", ...route157.POST)
  .get("/talent/reviews/sheets/:sheet", ...route156.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route154.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route155.GET)
  .get("/talent/surveys", ...route158.GET)
  .post("/talent/surveys", ...route158.POST)
  .get("/work/projects", ...route159.GET)
  .post("/work/projects", ...route159.POST)
  .get("/work/routines/definitions", ...route161.GET)
  .post("/work/routines/definitions", ...route161.POST)
  .delete("/work/routines/definitions/:slug", ...route160.DELETE)
  .get("/work/routines/runs", ...route162.GET)
  .post("/work/routines/runs", ...route162.POST)
  .get("/work/tasks", ...route174.GET)
  .post("/work/tasks", ...route174.POST)
  .get("/work/tasks/:task", ...route173.GET)
  .post("/work/tasks/:task/accept", ...route163.POST)
  .post("/work/tasks/:task/approve", ...route164.POST)
  .post("/work/tasks/:task/cancel", ...route165.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route166.GET)
  .post("/work/tasks/:task/handovers", ...route169.POST)
  .post("/work/tasks/:task/handovers/accept", ...route167.POST)
  .post("/work/tasks/:task/handovers/decline", ...route168.POST)
  .get("/work/tasks/:task/history", ...route170.GET)
  .post("/work/tasks/:task/results", ...route171.POST)
  .post("/work/tasks/:task/return", ...route172.POST)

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
