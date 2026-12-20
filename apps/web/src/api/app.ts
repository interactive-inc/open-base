// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route1 from "@/routes/accounting.budgets"
import * as route0 from "@/routes/accounting.budgets.$budget.variance"
import * as route2 from "@/routes/accounting.expenses"
import * as route6 from "@/routes/accounting.fixed-assets"
import * as route3 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route4 from "@/routes/accounting.fixed-assets.property-tax"
import * as route5 from "@/routes/accounting.fixed-assets.runs"
import * as route9 from "@/routes/accounting.invoices"
import * as route7 from "@/routes/accounting.invoices.payments"
import * as route8 from "@/routes/accounting.invoices.receivables"
import * as route10 from "@/routes/accounting.journals.accounts"
import * as route11 from "@/routes/accounting.journals.entries"
import * as route12 from "@/routes/accounting.journals.ledgers"
import * as route13 from "@/routes/accounting.journals.periods"
import * as route14 from "@/routes/accounting.journals.trial-balances"
import * as route15 from "@/routes/accounting.taxes.calculations"
import * as route16 from "@/routes/accounting.taxes.deductions"
import * as route17 from "@/routes/accounting.taxes.profiles"
import * as route18 from "@/routes/accounting.taxes.rules"
import * as route23 from "@/routes/app.collections"
import * as route19 from "@/routes/app.collections.exceptions"
import * as route20 from "@/routes/app.collections.grants"
import * as route21 from "@/routes/app.collections.inspect"
import * as route22 from "@/routes/app.collections.search"
import * as route24 from "@/routes/asset.bookings"
import * as route25 from "@/routes/asset.equipment"
import * as route27 from "@/routes/asset.licenses"
import * as route26 from "@/routes/asset.licenses.assignments"
import * as route28 from "@/routes/attendance.leave"
import * as route29 from "@/routes/attendance.schedules"
import * as route30 from "@/routes/attendance.shifts"
import * as route31 from "@/routes/catalog.offerings"
import * as route32 from "@/routes/commerce.activities"
import * as route33 from "@/routes/commerce.contracts"
import * as route34 from "@/routes/commerce.opportunities"
import * as route35 from "@/routes/commerce.orders"
import * as route36 from "@/routes/commerce.purchases"
import * as route37 from "@/routes/commerce.quotations"
import * as route41 from "@/routes/commerce.targets"
import * as route38 from "@/routes/commerce.targets.$target.outlook"
import * as route39 from "@/routes/commerce.targets.probabilities"
import * as route40 from "@/routes/commerce.targets.snapshots"
import * as route42 from "@/routes/company.account-directory"
import * as route43 from "@/routes/company.account-employee-links"
import * as route52 from "@/routes/company.application-requests"
import * as route48 from "@/routes/company.application-requests.$applicationRequest"
import * as route44 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route45 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route46 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route47 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route49 from "@/routes/company.application-requests.admin"
import * as route50 from "@/routes/company.application-requests.inbox"
import * as route51 from "@/routes/company.application-requests.me"
import * as route53 from "@/routes/company.application-requests.workflow-repairs"
import * as route56 from "@/routes/company.application-templates"
import * as route54 from "@/routes/company.application-templates.$code"
import * as route55 from "@/routes/company.application-templates.$code.workflow"
import * as route58 from "@/routes/company.approval-delegations"
import * as route57 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route59 from "@/routes/company.assignment-resource-adoptions"
import * as route60 from "@/routes/company.audit-event-exports"
import * as route62 from "@/routes/company.audit-events"
import * as route61 from "@/routes/company.audit-events.$eventId"
import * as route63 from "@/routes/company.authority-resolutions"
import * as route64 from "@/routes/company.bootstrap"
import * as route65 from "@/routes/company.capabilities"
import * as route66 from "@/routes/company.changes"
import * as route67 from "@/routes/company.current-profile"
import * as route69 from "@/routes/company.dashboard"
import * as route68 from "@/routes/company.dashboard.management"
import * as route70 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route71 from "@/routes/company.definitions"
import * as route73 from "@/routes/company.employee-directory"
import * as route72 from "@/routes/company.employee-directory.$code"
import * as route74 from "@/routes/company.employee-lifecycle.$code.events"
import * as route75 from "@/routes/company.employee-lifecycle.$code.state"
import * as route76 from "@/routes/company.employee-registrations"
import * as route77 from "@/routes/company.employee-resource-adoption-batches"
import * as route78 from "@/routes/company.employee-resource-adoptions"
import * as route79 from "@/routes/company.employees"
import * as route80 from "@/routes/company.employment-start-corrections"
import * as route81 from "@/routes/company.employments"
import * as route82 from "@/routes/company.external-identity-imports"
import * as route83 from "@/routes/company.features"
import * as route84 from "@/routes/company.grade-assignment-history"
import * as route85 from "@/routes/company.grade-award-archives.$commandId"
import * as route86 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route87 from "@/routes/company.inbox.counts"
import * as route88 from "@/routes/company.legacy-personnel-action-records"
import * as route89 from "@/routes/company.my-direct-reports"
import * as route90 from "@/routes/company.my-organization-units"
import * as route91 from "@/routes/company.my-profile"
import * as route92 from "@/routes/company.notifications"
import * as route93 from "@/routes/company.organization-changes"
import * as route94 from "@/routes/company.organization-profile"
import * as route95 from "@/routes/company.organization-resource-adoptions"
import * as route96 from "@/routes/company.organization-snapshots"
import * as route97 from "@/routes/company.organization-tree"
import * as route100 from "@/routes/company.organization-units"
import * as route99 from "@/routes/company.organization-units.$code"
import * as route98 from "@/routes/company.organization-units.$code.members"
import * as route101 from "@/routes/company.people"
import * as route103 from "@/routes/company.personal-data-erasure-requests"
import * as route102 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route104 from "@/routes/company.personnel-action-events"
import * as route105 from "@/routes/company.personnel-action-executions"
import * as route106 from "@/routes/company.personnel-action-requests"
import * as route107 from "@/routes/company.personnel-actions"
import * as route108 from "@/routes/company.personnel-annotations"
import * as route109 from "@/routes/company.profile"
import * as route110 from "@/routes/company.reporting-lines.$employeeCode"
import * as route111 from "@/routes/company.resource-history.$type.$resource"
import * as route112 from "@/routes/company.responsibility-resource-adoptions"
import * as route114 from "@/routes/company.workforce-connection-completions"
import * as route115 from "@/routes/compliance.incident-deadlines"
import * as route121 from "@/routes/compliance.incidents"
import * as route120 from "@/routes/compliance.incidents.$incident"
import * as route116 from "@/routes/compliance.incidents.$incident.entries"
import * as route117 from "@/routes/compliance.incidents.$incident.judgments"
import * as route118 from "@/routes/compliance.incidents.$incident.reminders"
import * as route119 from "@/routes/compliance.incidents.$incident.reports"
import * as route122 from "@/routes/compliance.privacy-notices"
import * as route123 from "@/routes/compliance.privacy-provisions"
import * as route128 from "@/routes/compliance.privacy-requests"
import * as route124 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route125 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route126 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route127 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route129 from "@/routes/compliance.whistleblowing-access-events"
import * as route130 from "@/routes/compliance.whistleblowing-designations"
import * as route131 from "@/routes/compliance.whistleblowing-entries"
import * as route132 from "@/routes/compliance.whistleblowing-exclusions"
import * as route133 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route134 from "@/routes/compliance.whistleblowing-handlers"
import * as route135 from "@/routes/compliance.whistleblowing-notices"
import * as route136 from "@/routes/compliance.whistleblowing-report-contents"
import * as route137 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route138 from "@/routes/compliance.whistleblowing-reports"
import * as route139 from "@/routes/compliance.whistleblowing-submissions"
import * as route140 from "@/routes/compliance.whistleblowing-summaries"
import * as route143 from "@/routes/external.affiliations"
import * as route141 from "@/routes/external.affiliations.$affiliation.notes"
import * as route142 from "@/routes/external.affiliations.$affiliation.roles"
import * as route144 from "@/routes/external.contacts"
import * as route145 from "@/routes/external.counterparties"
import * as route149 from "@/routes/external.organizations"
import * as route146 from "@/routes/external.organizations.$organization.chart"
import * as route147 from "@/routes/external.organizations.$organization.departments"
import * as route148 from "@/routes/external.organizations.$organization.notes"
import * as route151 from "@/routes/external.people"
import * as route150 from "@/routes/external.people.$person.notes"
import * as route154 from "@/routes/goal.objectives"
import * as route152 from "@/routes/goal.objectives.indicators"
import * as route153 from "@/routes/goal.objectives.measurements"
import * as route159 from "@/routes/governance.meetings"
import * as route158 from "@/routes/governance.meetings.$meeting"
import * as route155 from "@/routes/governance.meetings.$meeting.minutes"
import * as route156 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route157 from "@/routes/governance.meetings.$meeting.signatures"
import * as route163 from "@/routes/governance.regulations"
import * as route160 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route161 from "@/routes/governance.regulations.$regulation.events"
import * as route162 from "@/routes/governance.regulations.effective"
import * as route164 from "@/routes/governance.resolution-articles"
import * as route165 from "@/routes/governance.resolution-inspections"
import * as route166 from "@/routes/governance.shareholder-classes"
import * as route167 from "@/routes/governance.shareholder-inspections"
import * as route168 from "@/routes/governance.shareholder-movements"
import * as route169 from "@/routes/governance.shareholder-register"
import * as route172 from "@/routes/governance.shareholders"
import * as route171 from "@/routes/governance.shareholders.$shareholder"
import * as route170 from "@/routes/governance.shareholders.$shareholder.links"
import * as route175 from "@/routes/governance.written-resolutions"
import * as route174 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route173 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route178 from "@/routes/knowledge.announcements"
import * as route176 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route177 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route179 from "@/routes/knowledge.documents"
import * as route185 from "@/routes/support.inquiries"
import * as route180 from "@/routes/support.inquiries.$inquiry.entries"
import * as route181 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route182 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route183 from "@/routes/support.inquiries.$inquiry.links"
import * as route184 from "@/routes/support.inquiries.disclosure"
import * as route193 from "@/routes/system.accounts"
import * as route192 from "@/routes/system.accounts.$accountId"
import * as route187 from "@/routes/system.accounts.$accountId.identities"
import * as route186 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route188 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route189 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route191 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route190 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route198 from "@/routes/system.attachments"
import * as route196 from "@/routes/system.attachments.$attachmentId"
import * as route195 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route194 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route197 from "@/routes/system.attachments.purge-unlinked"
import * as route199 from "@/routes/system.audit-disclosure-policies"
import * as route201 from "@/routes/system.audit-events"
import * as route200 from "@/routes/system.audit-events.$eventId"
import * as route202 from "@/routes/system.auth.password.reset"
import * as route203 from "@/routes/system.batch-jobs"
import * as route204 from "@/routes/system.bootstrap"
import * as route211 from "@/routes/system.connectors"
import * as route210 from "@/routes/system.connectors.$connectorId"
import * as route213 from "@/routes/system.dead-letters"
import * as route212 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route215 from "@/routes/system.deliveries"
import * as route214 from "@/routes/system.deliveries.$deliveryId"
import * as route216 from "@/routes/system.health"
import * as route218 from "@/routes/system.inbox-messages.$messageId"
import * as route221 from "@/routes/system.integration-exchanges"
import * as route220 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route219 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route222 from "@/routes/system.machine-sessions"
import * as route224 from "@/routes/system.notifications"
import * as route223 from "@/routes/system.notifications.$notification"
import * as route225 from "@/routes/system.notifications.unread-count"
import * as route227 from "@/routes/system.passkey-recoveries"
import * as route228 from "@/routes/system.permission-definitions"
import * as route231 from "@/routes/system.preserved-records"
import * as route229 from "@/routes/system.preserved-records.$recordId.content"
import * as route230 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route235 from "@/routes/system.principals"
import * as route234 from "@/routes/system.principals.$principalId"
import * as route233 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route232 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route236 from "@/routes/system.proposals.$number.versions.$version"
import * as route238 from "@/routes/system.roles"
import * as route237 from "@/routes/system.roles.$roleId"
import * as route240 from "@/routes/system.step-up-grants"
import * as route242 from "@/routes/talent.development"
import * as route243 from "@/routes/talent.meetings"
import * as route244 from "@/routes/talent.recognition"
import * as route245 from "@/routes/talent.recruitments.applications"
import * as route246 from "@/routes/talent.recruitments.erasures"
import * as route247 from "@/routes/talent.recruitments.postings"
import * as route248 from "@/routes/talent.responses"
import * as route250 from "@/routes/talent.reviews.cycles"
import * as route249 from "@/routes/talent.reviews.cycles.$cycle"
import * as route254 from "@/routes/talent.reviews.sheets"
import * as route253 from "@/routes/talent.reviews.sheets.$sheet"
import * as route251 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route252 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route255 from "@/routes/talent.surveys"
import * as route257 from "@/routes/work.plans.phases"
import * as route256 from "@/routes/work.plans.phases.$phase.impact"
import * as route258 from "@/routes/work.plans.reports"
import * as route259 from "@/routes/work.projects"
import * as route261 from "@/routes/work.routines.definitions"
import * as route260 from "@/routes/work.routines.definitions.$slug"
import * as route262 from "@/routes/work.routines.runs"
import * as route274 from "@/routes/work.tasks"
import * as route273 from "@/routes/work.tasks.$task"
import * as route263 from "@/routes/work.tasks.$task.accept"
import * as route264 from "@/routes/work.tasks.$task.approve"
import * as route265 from "@/routes/work.tasks.$task.cancel"
import * as route266 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route269 from "@/routes/work.tasks.$task.handovers"
import * as route267 from "@/routes/work.tasks.$task.handovers.accept"
import * as route268 from "@/routes/work.tasks.$task.handovers.decline"
import * as route270 from "@/routes/work.tasks.$task.history"
import * as route271 from "@/routes/work.tasks.$task.results"
import * as route272 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/budgets", ...route1.GET)
  .post("/accounting/budgets", ...route1.POST)
  .get("/accounting/budgets/:budget/variance", ...route0.GET)
  .get("/accounting/expenses", ...route2.GET)
  .post("/accounting/expenses", ...route2.POST)
  .get("/accounting/fixed-assets", ...route6.GET)
  .post("/accounting/fixed-assets", ...route6.POST)
  .get("/accounting/fixed-assets/property-tax", ...route4.GET)
  .get("/accounting/fixed-assets/runs", ...route5.GET)
  .post("/accounting/fixed-assets/runs", ...route5.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route3.GET)
  .get("/accounting/invoices", ...route9.GET)
  .post("/accounting/invoices", ...route9.POST)
  .get("/accounting/invoices/payments", ...route7.GET)
  .post("/accounting/invoices/payments", ...route7.POST)
  .get("/accounting/invoices/receivables", ...route8.GET)
  .get("/accounting/journals/accounts", ...route10.GET)
  .post("/accounting/journals/accounts", ...route10.POST)
  .get("/accounting/journals/entries", ...route11.GET)
  .post("/accounting/journals/entries", ...route11.POST)
  .get("/accounting/journals/ledgers", ...route12.GET)
  .get("/accounting/journals/periods", ...route13.GET)
  .post("/accounting/journals/periods", ...route13.POST)
  .get("/accounting/journals/trial-balances", ...route14.GET)
  .post("/accounting/taxes/calculations", ...route15.POST)
  .post("/accounting/taxes/deductions", ...route16.POST)
  .get("/accounting/taxes/profiles", ...route17.GET)
  .post("/accounting/taxes/profiles", ...route17.POST)
  .get("/accounting/taxes/rules", ...route18.GET)
  .post("/app/collections", ...route23.POST)
  .post("/app/collections/exceptions", ...route19.POST)
  .post("/app/collections/grants", ...route20.POST)
  .post("/app/collections/inspect", ...route21.POST)
  .post("/app/collections/search", ...route22.POST)
  .get("/asset/bookings", ...route24.GET)
  .post("/asset/bookings", ...route24.POST)
  .get("/asset/equipment", ...route25.GET)
  .post("/asset/equipment", ...route25.POST)
  .get("/asset/licenses", ...route27.GET)
  .post("/asset/licenses", ...route27.POST)
  .get("/asset/licenses/assignments", ...route26.GET)
  .post("/asset/licenses/assignments", ...route26.POST)
  .get("/attendance/leave", ...route28.GET)
  .post("/attendance/leave", ...route28.POST)
  .get("/attendance/schedules", ...route29.GET)
  .post("/attendance/schedules", ...route29.POST)
  .get("/attendance/shifts", ...route30.GET)
  .post("/attendance/shifts", ...route30.POST)

const routePart1 = createRouteApp()
  .get("/catalog/offerings", ...route31.GET)
  .post("/catalog/offerings", ...route31.POST)
  .get("/commerce/activities", ...route32.GET)
  .post("/commerce/activities", ...route32.POST)
  .get("/commerce/contracts", ...route33.GET)
  .post("/commerce/contracts", ...route33.POST)
  .get("/commerce/opportunities", ...route34.GET)
  .post("/commerce/opportunities", ...route34.POST)
  .get("/commerce/orders", ...route35.GET)
  .post("/commerce/orders", ...route35.POST)
  .get("/commerce/purchases", ...route36.GET)
  .post("/commerce/purchases", ...route36.POST)
  .get("/commerce/quotations", ...route37.GET)
  .post("/commerce/quotations", ...route37.POST)
  .get("/commerce/targets", ...route41.GET)
  .post("/commerce/targets", ...route41.POST)
  .get("/commerce/targets/probabilities", ...route39.GET)
  .post("/commerce/targets/probabilities", ...route39.POST)
  .get("/commerce/targets/snapshots", ...route40.GET)
  .post("/commerce/targets/snapshots", ...route40.POST)
  .get("/commerce/targets/:target/outlook", ...route38.GET)
  .get("/company/account-directory", ...route42.GET)
  .get("/company/account-employee-links", ...route43.GET)
  .post("/company/account-employee-links", ...route43.POST)

const routePart2 = createRouteApp().get("/company/application-requests", ...route52.GET)

const routePart3 = createRouteApp().post("/company/application-requests", ...route52.POST)

const routePart4 = createRouteApp().get("/company/application-requests/admin", ...route49.GET)

const routePart5 = createRouteApp().get("/company/application-requests/inbox", ...route50.GET)

const routePart6 = createRouteApp().get("/company/application-requests/me", ...route51.GET)

const routePart7 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route53.GET,
)

const routePart8 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route48.GET,
)

const routePart9 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route48.PUT,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route48.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route44.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route45.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route46.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route47.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route56.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route56.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route54.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route54.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route54.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route55.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route55.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route58.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route58.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route57.DELETE,
)

const routePart25 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route59.GET)
  .post("/company/assignment-resource-adoptions", ...route59.POST)
  .post("/company/audit-event-exports", ...route60.POST)
  .get("/company/audit-events", ...route62.GET)
  .get("/company/audit-events/:eventId", ...route61.GET)
  .post("/company/authority-resolutions", ...route63.POST)
  .post("/company/bootstrap", ...route64.POST)
  .get("/company/capabilities", ...route65.GET)
  .get("/company/changes", ...route66.GET)
  .get("/company/current-profile", ...route67.GET)
  .get("/company/dashboard", ...route69.GET)
  .get("/company/dashboard/management", ...route68.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route70.GET)
  .get("/company/definitions", ...route71.GET)
  .post("/company/definitions", ...route71.POST)
  .get("/company/employee-directory", ...route73.GET)
  .get("/company/employee-directory/:code", ...route72.GET)
  .put("/company/employee-directory/:code", ...route72.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route74.GET)
  .get("/company/employee-lifecycle/:code/state", ...route75.GET)
  .post("/company/employee-registrations", ...route76.POST)
  .post("/company/employee-resource-adoption-batches", ...route77.POST)
  .get("/company/employee-resource-adoptions", ...route78.GET)
  .post("/company/employee-resource-adoptions", ...route78.POST)
  .get("/company/employees", ...route79.GET)
  .post("/company/employees", ...route79.POST)
  .get("/company/employment-start-corrections", ...route80.GET)
  .post("/company/employment-start-corrections", ...route80.POST)
  .get("/company/employments", ...route81.GET)
  .post("/company/employments", ...route81.POST)
  .post("/company/external-identity-imports", ...route82.POST)
  .get("/company/features", ...route83.GET)
  .get("/company/grade-assignment-history", ...route84.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route86.GET)
  .get("/company/grade-award-archives/:commandId", ...route85.GET)
  .get("/company/inbox/counts", ...route87.GET)
  .get("/company/legacy-personnel-action-records", ...route88.GET)
  .get("/company/my-direct-reports", ...route89.GET)
  .get("/company/my-organization-units", ...route90.GET)
  .get("/company/my-profile", ...route91.GET)
  .put("/company/my-profile", ...route91.PUT)
  .post("/company/notifications", ...route92.POST)
  .post("/company/organization-changes", ...route93.POST)
  .get("/company/organization-profile", ...route94.GET)
  .put("/company/organization-profile", ...route94.PUT)
  .get("/company/organization-resource-adoptions", ...route95.GET)
  .post("/company/organization-resource-adoptions", ...route95.POST)
  .get("/company/organization-snapshots", ...route96.GET)

const routePart26 = createRouteApp()
  .get("/company/organization-tree", ...route97.GET)
  .get("/company/organization-units", ...route100.GET)
  .post("/company/organization-units", ...route100.POST)
  .get("/company/organization-units/:code", ...route99.GET)
  .put("/company/organization-units/:code", ...route99.PUT)
  .delete("/company/organization-units/:code", ...route99.DELETE)
  .get("/company/organization-units/:code/members", ...route98.GET)
  .get("/company/people", ...route101.GET)
  .post("/company/people", ...route101.POST)
  .post("/company/personal-data-erasure-requests", ...route103.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route102.POST,
  )
  .get("/company/personnel-action-events", ...route104.GET)
  .post("/company/personnel-action-executions", ...route105.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route106.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route106.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route107.GET)
  .get("/company/personnel-annotations", ...route108.GET)
  .get("/company/profile", ...route109.GET)
  .post("/company/profile", ...route109.POST)
  .get("/company/reporting-lines/:employeeCode", ...route110.GET)
  .get("/company/resource-history/:type/:resource", ...route111.GET)
  .get("/company/responsibility-resource-adoptions", ...route112.GET)
  .post("/company/responsibility-resource-adoptions", ...route112.POST)
  .get("/company/workforce-connection-completions", ...route114.GET)
  .post("/company/workforce-connection-completions", ...route114.POST)
  .get("/compliance/incident-deadlines", ...route115.GET)
  .get("/compliance/incidents", ...route121.GET)
  .post("/compliance/incidents", ...route121.POST)
  .get("/compliance/incidents/:incident", ...route120.GET)
  .get("/compliance/incidents/:incident/entries", ...route116.GET)
  .post("/compliance/incidents/:incident/entries", ...route116.POST)
  .post("/compliance/incidents/:incident/judgments", ...route117.POST)
  .post("/compliance/incidents/:incident/reminders", ...route118.POST)
  .post("/compliance/incidents/:incident/reports", ...route119.POST)
  .get("/compliance/privacy-notices", ...route122.GET)
  .post("/compliance/privacy-notices", ...route122.POST)
  .get("/compliance/privacy-provisions", ...route123.GET)
  .post("/compliance/privacy-provisions", ...route123.POST)
  .get("/compliance/privacy-requests", ...route128.GET)
  .post("/compliance/privacy-requests", ...route128.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route124.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route124.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route125.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route126.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route127.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route127.POST)
  .get("/compliance/whistleblowing-access-events", ...route129.GET)
  .get("/compliance/whistleblowing-designations", ...route130.GET)
  .post("/compliance/whistleblowing-designations", ...route130.POST)
  .post("/compliance/whistleblowing-entries", ...route131.POST)
  .get("/compliance/whistleblowing-exclusions", ...route132.GET)
  .post("/compliance/whistleblowing-exclusions", ...route132.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route133.POST)
  .get("/compliance/whistleblowing-handlers", ...route134.GET)
  .get("/compliance/whistleblowing-notices", ...route135.GET)
  .post("/compliance/whistleblowing-notices", ...route135.POST)
  .get("/compliance/whistleblowing-report-contents", ...route136.GET)
  .post("/compliance/whistleblowing-report-revisions", ...route137.POST)
  .get("/compliance/whistleblowing-reports", ...route138.GET)
  .post("/compliance/whistleblowing-submissions", ...route139.POST)
  .get("/compliance/whistleblowing-summaries", ...route140.GET)
  .get("/external/affiliations", ...route143.GET)
  .post("/external/affiliations", ...route143.POST)

const routePart30 = createRouteApp()
  .get("/external/affiliations/:affiliation/notes", ...route141.GET)
  .post("/external/affiliations/:affiliation/notes", ...route141.POST)
  .get("/external/affiliations/:affiliation/roles", ...route142.GET)
  .post("/external/affiliations/:affiliation/roles", ...route142.POST)
  .get("/external/contacts", ...route144.GET)
  .post("/external/contacts", ...route144.POST)
  .get("/external/counterparties", ...route145.GET)
  .post("/external/counterparties", ...route145.POST)
  .get("/external/organizations", ...route149.GET)
  .post("/external/organizations", ...route149.POST)
  .get("/external/organizations/:organization/chart", ...route146.GET)
  .get("/external/organizations/:organization/departments", ...route147.GET)
  .post("/external/organizations/:organization/departments", ...route147.POST)
  .get("/external/organizations/:organization/notes", ...route148.GET)
  .post("/external/organizations/:organization/notes", ...route148.POST)
  .get("/external/people", ...route151.GET)
  .post("/external/people", ...route151.POST)
  .get("/external/people/:person/notes", ...route150.GET)
  .post("/external/people/:person/notes", ...route150.POST)
  .get("/goal/objectives", ...route154.GET)
  .post("/goal/objectives", ...route154.POST)
  .get("/goal/objectives/indicators", ...route152.GET)
  .post("/goal/objectives/indicators", ...route152.POST)
  .get("/goal/objectives/measurements", ...route153.GET)
  .post("/goal/objectives/measurements", ...route153.POST)
  .get("/governance/meetings", ...route159.GET)
  .post("/governance/meetings", ...route159.POST)
  .get("/governance/meetings/:meeting", ...route158.GET)
  .post("/governance/meetings/:meeting/minutes", ...route155.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route156.POST)
  .post("/governance/meetings/:meeting/signatures", ...route157.POST)
  .get("/governance/regulations", ...route163.GET)
  .post("/governance/regulations", ...route163.POST)
  .get("/governance/regulations/effective", ...route162.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route160.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route160.POST)
  .get("/governance/regulations/:regulation/events", ...route161.GET)
  .post("/governance/regulations/:regulation/events", ...route161.POST)
  .get("/governance/resolution-articles", ...route164.GET)
  .post("/governance/resolution-articles", ...route164.POST)
  .get("/governance/resolution-inspections", ...route165.GET)
  .post("/governance/resolution-inspections", ...route165.POST)
  .get("/governance/shareholder-classes", ...route166.GET)
  .post("/governance/shareholder-classes", ...route166.POST)
  .get("/governance/shareholder-inspections", ...route167.GET)
  .post("/governance/shareholder-inspections", ...route167.POST)
  .get("/governance/shareholder-movements", ...route168.GET)
  .post("/governance/shareholder-movements", ...route168.POST)

const routePart31 = createRouteApp()
  .get("/governance/shareholder-register", ...route169.GET)
  .get("/governance/shareholders", ...route172.GET)
  .post("/governance/shareholders", ...route172.POST)
  .get("/governance/shareholders/:shareholder", ...route171.GET)
  .post("/governance/shareholders/:shareholder/links", ...route170.POST)
  .get("/governance/written-resolutions", ...route175.GET)
  .post("/governance/written-resolutions", ...route175.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route174.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route173.POST)
  .get("/knowledge/announcements", ...route178.GET)
  .post("/knowledge/announcements", ...route178.POST)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route176.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route176.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route177.POST)
  .get("/knowledge/documents", ...route179.GET)
  .post("/knowledge/documents", ...route179.POST)
  .get("/support/inquiries", ...route185.GET)
  .post("/support/inquiries", ...route185.POST)
  .get("/support/inquiries/disclosure", ...route184.GET)
  .get("/support/inquiries/:inquiry/entries", ...route180.GET)
  .post("/support/inquiries/:inquiry/entries", ...route180.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route181.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route182.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route182.POST)
  .get("/support/inquiries/:inquiry/links", ...route183.GET)
  .post("/support/inquiries/:inquiry/links", ...route183.POST)
  .get("/system/accounts", ...route193.GET)
  .post("/system/accounts", ...route193.POST)
  .get("/system/accounts/:accountId", ...route192.GET)
  .patch("/system/accounts/:accountId", ...route192.PATCH)
  .get("/system/accounts/:accountId/identities", ...route187.GET)
  .post("/system/accounts/:accountId/identities", ...route187.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route186.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route186.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route188.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route189.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route191.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route191.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route190.DELETE)
  .post("/system/attachments", ...route198.POST)
  .post("/system/attachments/purge-unlinked", ...route197.POST)
  .get("/system/attachments/:attachmentId", ...route196.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route195.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route195.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route194.POST)
  .get("/system/audit-disclosure-policies", ...route199.GET)
  .post("/system/audit-disclosure-policies", ...route199.POST)
  .get("/system/audit-events", ...route201.GET)

const routePart32 = createRouteApp()
  .get("/system/audit-events/:eventId", ...route200.GET)
  .post("/system/auth/password/reset", ...route202.POST)
  .patch("/system/auth/password/reset", ...route202.PATCH)
  .get("/system/batch-jobs", ...route203.GET)
  .post("/system/bootstrap", ...route204.POST)
  .get("/system/connectors", ...route211.GET)
  .post("/system/connectors", ...route211.POST)
  .patch("/system/connectors/:connectorId", ...route210.PATCH)
  .get("/system/dead-letters", ...route213.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route212.POST)
  .get("/system/deliveries", ...route215.GET)
  .post("/system/deliveries", ...route215.POST)
  .patch("/system/deliveries/:deliveryId", ...route214.PATCH)
  .get("/system/health", ...route216.GET)
  .patch("/system/inbox-messages/:messageId", ...route218.PATCH)
  .get("/system/integration-exchanges", ...route221.GET)
  .post("/system/integration-exchanges", ...route221.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route220.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route220.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route219.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route219.POST)
  .post("/system/machine-sessions", ...route222.POST)
  .get("/system/notifications", ...route224.GET)
  .post("/system/notifications", ...route224.POST)
  .patch("/system/notifications", ...route224.PATCH)
  .get("/system/notifications/unread-count", ...route225.GET)
  .get("/system/notifications/:notification", ...route223.GET)
  .patch("/system/notifications/:notification", ...route223.PATCH)
  .delete("/system/notifications/:notification", ...route223.DELETE)
  .post("/system/passkey-recoveries", ...route227.POST)
  .get("/system/permission-definitions", ...route228.GET)
  .get("/system/preserved-records", ...route231.GET)
  .get("/system/preserved-records/:recordId/content", ...route229.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route230.GET)
  .get("/system/principals", ...route235.GET)
  .post("/system/principals", ...route235.POST)
  .get("/system/principals/:principalId", ...route234.GET)
  .patch("/system/principals/:principalId", ...route234.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route233.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route233.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route232.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route236.GET)
  .get("/system/roles", ...route238.GET)
  .post("/system/roles", ...route238.POST)
  .get("/system/roles/:roleId", ...route237.GET)
  .patch("/system/roles/:roleId", ...route237.PATCH)
  .delete("/system/roles/:roleId", ...route237.DELETE)
  .post("/system/step-up-grants", ...route240.POST)

const routePart33 = createRouteApp()
  .get("/talent/development", ...route242.GET)
  .post("/talent/development", ...route242.POST)
  .get("/talent/meetings", ...route243.GET)
  .post("/talent/meetings", ...route243.POST)
  .get("/talent/recognition", ...route244.GET)
  .post("/talent/recognition", ...route244.POST)
  .get("/talent/recruitments/applications", ...route245.GET)
  .post("/talent/recruitments/applications", ...route245.POST)
  .get("/talent/recruitments/erasures", ...route246.GET)
  .post("/talent/recruitments/erasures", ...route246.POST)
  .get("/talent/recruitments/postings", ...route247.GET)
  .post("/talent/recruitments/postings", ...route247.POST)
  .get("/talent/responses", ...route248.GET)
  .post("/talent/responses", ...route248.POST)
  .get("/talent/reviews/cycles", ...route250.GET)
  .post("/talent/reviews/cycles", ...route250.POST)
  .get("/talent/reviews/cycles/:cycle", ...route249.GET)
  .get("/talent/reviews/sheets", ...route254.GET)
  .post("/talent/reviews/sheets", ...route254.POST)
  .get("/talent/reviews/sheets/:sheet", ...route253.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route251.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route252.GET)
  .get("/talent/surveys", ...route255.GET)
  .post("/talent/surveys", ...route255.POST)
  .get("/work/plans/phases", ...route257.GET)
  .post("/work/plans/phases", ...route257.POST)
  .get("/work/plans/phases/:phase/impact", ...route256.GET)
  .get("/work/plans/reports", ...route258.GET)
  .post("/work/plans/reports", ...route258.POST)
  .get("/work/projects", ...route259.GET)
  .post("/work/projects", ...route259.POST)
  .get("/work/routines/definitions", ...route261.GET)
  .post("/work/routines/definitions", ...route261.POST)
  .delete("/work/routines/definitions/:slug", ...route260.DELETE)
  .get("/work/routines/runs", ...route262.GET)
  .post("/work/routines/runs", ...route262.POST)
  .get("/work/tasks", ...route274.GET)
  .post("/work/tasks", ...route274.POST)
  .get("/work/tasks/:task", ...route273.GET)
  .post("/work/tasks/:task/accept", ...route263.POST)
  .post("/work/tasks/:task/approve", ...route264.POST)
  .post("/work/tasks/:task/cancel", ...route265.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route266.GET)
  .post("/work/tasks/:task/handovers", ...route269.POST)
  .post("/work/tasks/:task/handovers/accept", ...route267.POST)
  .post("/work/tasks/:task/handovers/decline", ...route268.POST)
  .get("/work/tasks/:task/history", ...route270.GET)
  .post("/work/tasks/:task/results", ...route271.POST)

const routePart34 = createRouteApp().post("/work/tasks/:task/return", ...route272.POST)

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
  .route("/", routePart31)
  .route("/", routePart32)
  .route("/", routePart33)
  .route("/", routePart34)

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
type ApiClientPart31 = ReturnType<typeof hc<typeof routePart31>>
type ApiClientPart32 = ReturnType<typeof hc<typeof routePart32>>
type ApiClientPart33 = ReturnType<typeof hc<typeof routePart33>>
type ApiClientPart34 = ReturnType<typeof hc<typeof routePart34>>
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
  ApiClientPart30 &
  ApiClientPart31 &
  ApiClientPart32 &
  ApiClientPart33 &
  ApiClientPart34
