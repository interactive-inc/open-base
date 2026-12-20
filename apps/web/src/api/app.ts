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
import * as route93 from "@/routes/company.officers"
import * as route94 from "@/routes/company.organization-changes"
import * as route95 from "@/routes/company.organization-profile"
import * as route96 from "@/routes/company.organization-resource-adoptions"
import * as route97 from "@/routes/company.organization-snapshots"
import * as route98 from "@/routes/company.organization-tree"
import * as route101 from "@/routes/company.organization-units"
import * as route100 from "@/routes/company.organization-units.$code"
import * as route99 from "@/routes/company.organization-units.$code.members"
import * as route102 from "@/routes/company.people"
import * as route104 from "@/routes/company.personal-data-erasure-requests"
import * as route103 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route105 from "@/routes/company.personnel-action-events"
import * as route106 from "@/routes/company.personnel-action-executions"
import * as route107 from "@/routes/company.personnel-action-requests"
import * as route108 from "@/routes/company.personnel-actions"
import * as route109 from "@/routes/company.personnel-annotations"
import * as route110 from "@/routes/company.profile"
import * as route111 from "@/routes/company.reporting-lines.$employeeCode"
import * as route112 from "@/routes/company.resource-history.$type.$resource"
import * as route113 from "@/routes/company.responsibility-resource-adoptions"
import * as route115 from "@/routes/company.workforce-connection-completions"
import * as route116 from "@/routes/compliance.incident-deadlines"
import * as route122 from "@/routes/compliance.incidents"
import * as route121 from "@/routes/compliance.incidents.$incident"
import * as route117 from "@/routes/compliance.incidents.$incident.entries"
import * as route118 from "@/routes/compliance.incidents.$incident.judgments"
import * as route119 from "@/routes/compliance.incidents.$incident.reminders"
import * as route120 from "@/routes/compliance.incidents.$incident.reports"
import * as route123 from "@/routes/compliance.privacy-notices"
import * as route124 from "@/routes/compliance.privacy-provisions"
import * as route129 from "@/routes/compliance.privacy-requests"
import * as route125 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route126 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route127 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route128 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route130 from "@/routes/compliance.whistleblowing-access-events"
import * as route131 from "@/routes/compliance.whistleblowing-designations"
import * as route132 from "@/routes/compliance.whistleblowing-entries"
import * as route133 from "@/routes/compliance.whistleblowing-exclusions"
import * as route134 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route135 from "@/routes/compliance.whistleblowing-handlers"
import * as route136 from "@/routes/compliance.whistleblowing-notices"
import * as route137 from "@/routes/compliance.whistleblowing-report-contents"
import * as route138 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route139 from "@/routes/compliance.whistleblowing-reports"
import * as route140 from "@/routes/compliance.whistleblowing-submissions"
import * as route141 from "@/routes/compliance.whistleblowing-summaries"
import * as route144 from "@/routes/external.affiliations"
import * as route142 from "@/routes/external.affiliations.$affiliation.notes"
import * as route143 from "@/routes/external.affiliations.$affiliation.roles"
import * as route145 from "@/routes/external.contacts"
import * as route146 from "@/routes/external.counterparties"
import * as route150 from "@/routes/external.organizations"
import * as route147 from "@/routes/external.organizations.$organization.chart"
import * as route148 from "@/routes/external.organizations.$organization.departments"
import * as route149 from "@/routes/external.organizations.$organization.notes"
import * as route152 from "@/routes/external.people"
import * as route151 from "@/routes/external.people.$person.notes"
import * as route155 from "@/routes/goal.objectives"
import * as route153 from "@/routes/goal.objectives.indicators"
import * as route154 from "@/routes/goal.objectives.measurements"
import * as route160 from "@/routes/governance.meetings"
import * as route159 from "@/routes/governance.meetings.$meeting"
import * as route156 from "@/routes/governance.meetings.$meeting.minutes"
import * as route157 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route158 from "@/routes/governance.meetings.$meeting.signatures"
import * as route164 from "@/routes/governance.regulations"
import * as route161 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route162 from "@/routes/governance.regulations.$regulation.events"
import * as route163 from "@/routes/governance.regulations.effective"
import * as route165 from "@/routes/governance.resolution-articles"
import * as route166 from "@/routes/governance.resolution-inspections"
import * as route167 from "@/routes/governance.shareholder-classes"
import * as route168 from "@/routes/governance.shareholder-inspections"
import * as route169 from "@/routes/governance.shareholder-movements"
import * as route170 from "@/routes/governance.shareholder-register"
import * as route173 from "@/routes/governance.shareholders"
import * as route172 from "@/routes/governance.shareholders.$shareholder"
import * as route171 from "@/routes/governance.shareholders.$shareholder.links"
import * as route176 from "@/routes/governance.written-resolutions"
import * as route175 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route174 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route179 from "@/routes/knowledge.announcements"
import * as route177 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route178 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route180 from "@/routes/knowledge.documents"
import * as route186 from "@/routes/support.inquiries"
import * as route181 from "@/routes/support.inquiries.$inquiry.entries"
import * as route182 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route183 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route184 from "@/routes/support.inquiries.$inquiry.links"
import * as route185 from "@/routes/support.inquiries.disclosure"
import * as route194 from "@/routes/system.accounts"
import * as route193 from "@/routes/system.accounts.$accountId"
import * as route188 from "@/routes/system.accounts.$accountId.identities"
import * as route187 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route189 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route190 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route192 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route191 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route199 from "@/routes/system.attachments"
import * as route197 from "@/routes/system.attachments.$attachmentId"
import * as route196 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route195 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route198 from "@/routes/system.attachments.purge-unlinked"
import * as route200 from "@/routes/system.audit-disclosure-policies"
import * as route202 from "@/routes/system.audit-events"
import * as route201 from "@/routes/system.audit-events.$eventId"
import * as route203 from "@/routes/system.auth.password.reset"
import * as route204 from "@/routes/system.batch-jobs"
import * as route205 from "@/routes/system.bootstrap"
import * as route212 from "@/routes/system.connectors"
import * as route211 from "@/routes/system.connectors.$connectorId"
import * as route214 from "@/routes/system.dead-letters"
import * as route213 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route216 from "@/routes/system.deliveries"
import * as route215 from "@/routes/system.deliveries.$deliveryId"
import * as route217 from "@/routes/system.health"
import * as route219 from "@/routes/system.inbox-messages.$messageId"
import * as route222 from "@/routes/system.integration-exchanges"
import * as route221 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route220 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route223 from "@/routes/system.machine-sessions"
import * as route225 from "@/routes/system.notifications"
import * as route224 from "@/routes/system.notifications.$notification"
import * as route226 from "@/routes/system.notifications.unread-count"
import * as route228 from "@/routes/system.passkey-recoveries"
import * as route229 from "@/routes/system.permission-definitions"
import * as route232 from "@/routes/system.preserved-records"
import * as route230 from "@/routes/system.preserved-records.$recordId.content"
import * as route231 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route236 from "@/routes/system.principals"
import * as route235 from "@/routes/system.principals.$principalId"
import * as route234 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route233 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route237 from "@/routes/system.proposals.$number.versions.$version"
import * as route239 from "@/routes/system.roles"
import * as route238 from "@/routes/system.roles.$roleId"
import * as route241 from "@/routes/system.step-up-grants"
import * as route243 from "@/routes/talent.development"
import * as route244 from "@/routes/talent.meetings"
import * as route245 from "@/routes/talent.recognition"
import * as route246 from "@/routes/talent.recruitments.applications"
import * as route247 from "@/routes/talent.recruitments.erasures"
import * as route248 from "@/routes/talent.recruitments.postings"
import * as route249 from "@/routes/talent.responses"
import * as route251 from "@/routes/talent.reviews.cycles"
import * as route250 from "@/routes/talent.reviews.cycles.$cycle"
import * as route255 from "@/routes/talent.reviews.sheets"
import * as route254 from "@/routes/talent.reviews.sheets.$sheet"
import * as route252 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route253 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route256 from "@/routes/talent.surveys"
import * as route258 from "@/routes/work.plans.phases"
import * as route257 from "@/routes/work.plans.phases.$phase.impact"
import * as route259 from "@/routes/work.plans.reports"
import * as route260 from "@/routes/work.projects"
import * as route262 from "@/routes/work.routines.definitions"
import * as route261 from "@/routes/work.routines.definitions.$slug"
import * as route263 from "@/routes/work.routines.runs"
import * as route275 from "@/routes/work.tasks"
import * as route274 from "@/routes/work.tasks.$task"
import * as route264 from "@/routes/work.tasks.$task.accept"
import * as route265 from "@/routes/work.tasks.$task.approve"
import * as route266 from "@/routes/work.tasks.$task.cancel"
import * as route267 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route270 from "@/routes/work.tasks.$task.handovers"
import * as route268 from "@/routes/work.tasks.$task.handovers.accept"
import * as route269 from "@/routes/work.tasks.$task.handovers.decline"
import * as route271 from "@/routes/work.tasks.$task.history"
import * as route272 from "@/routes/work.tasks.$task.results"
import * as route273 from "@/routes/work.tasks.$task.return"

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
  .get("/company/officers", ...route93.GET)
  .post("/company/officers", ...route93.POST)
  .post("/company/organization-changes", ...route94.POST)
  .get("/company/organization-profile", ...route95.GET)
  .put("/company/organization-profile", ...route95.PUT)
  .get("/company/organization-resource-adoptions", ...route96.GET)

const routePart26 = createRouteApp()
  .post("/company/organization-resource-adoptions", ...route96.POST)
  .get("/company/organization-snapshots", ...route97.GET)
  .get("/company/organization-tree", ...route98.GET)
  .get("/company/organization-units", ...route101.GET)
  .post("/company/organization-units", ...route101.POST)
  .get("/company/organization-units/:code", ...route100.GET)
  .put("/company/organization-units/:code", ...route100.PUT)
  .delete("/company/organization-units/:code", ...route100.DELETE)
  .get("/company/organization-units/:code/members", ...route99.GET)
  .get("/company/people", ...route102.GET)
  .post("/company/people", ...route102.POST)
  .post("/company/personal-data-erasure-requests", ...route104.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route103.POST,
  )
  .get("/company/personnel-action-events", ...route105.GET)
  .post("/company/personnel-action-executions", ...route106.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route107.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route107.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route108.GET)
  .get("/company/personnel-annotations", ...route109.GET)
  .get("/company/profile", ...route110.GET)
  .post("/company/profile", ...route110.POST)
  .get("/company/reporting-lines/:employeeCode", ...route111.GET)
  .get("/company/resource-history/:type/:resource", ...route112.GET)
  .get("/company/responsibility-resource-adoptions", ...route113.GET)
  .post("/company/responsibility-resource-adoptions", ...route113.POST)
  .get("/company/workforce-connection-completions", ...route115.GET)
  .post("/company/workforce-connection-completions", ...route115.POST)
  .get("/compliance/incident-deadlines", ...route116.GET)
  .get("/compliance/incidents", ...route122.GET)
  .post("/compliance/incidents", ...route122.POST)
  .get("/compliance/incidents/:incident", ...route121.GET)
  .get("/compliance/incidents/:incident/entries", ...route117.GET)
  .post("/compliance/incidents/:incident/entries", ...route117.POST)
  .post("/compliance/incidents/:incident/judgments", ...route118.POST)
  .post("/compliance/incidents/:incident/reminders", ...route119.POST)
  .post("/compliance/incidents/:incident/reports", ...route120.POST)
  .get("/compliance/privacy-notices", ...route123.GET)
  .post("/compliance/privacy-notices", ...route123.POST)
  .get("/compliance/privacy-provisions", ...route124.GET)
  .post("/compliance/privacy-provisions", ...route124.POST)
  .get("/compliance/privacy-requests", ...route129.GET)
  .post("/compliance/privacy-requests", ...route129.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route125.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route125.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route126.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route127.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route128.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route128.POST)
  .get("/compliance/whistleblowing-access-events", ...route130.GET)
  .get("/compliance/whistleblowing-designations", ...route131.GET)
  .post("/compliance/whistleblowing-designations", ...route131.POST)
  .post("/compliance/whistleblowing-entries", ...route132.POST)
  .get("/compliance/whistleblowing-exclusions", ...route133.GET)
  .post("/compliance/whistleblowing-exclusions", ...route133.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route134.POST)
  .get("/compliance/whistleblowing-handlers", ...route135.GET)
  .get("/compliance/whistleblowing-notices", ...route136.GET)
  .post("/compliance/whistleblowing-notices", ...route136.POST)
  .get("/compliance/whistleblowing-report-contents", ...route137.GET)
  .post("/compliance/whistleblowing-report-revisions", ...route138.POST)
  .get("/compliance/whistleblowing-reports", ...route139.GET)
  .post("/compliance/whistleblowing-submissions", ...route140.POST)
  .get("/compliance/whistleblowing-summaries", ...route141.GET)
  .get("/external/affiliations", ...route144.GET)
  .post("/external/affiliations", ...route144.POST)

const routePart30 = createRouteApp()
  .get("/external/affiliations/:affiliation/notes", ...route142.GET)
  .post("/external/affiliations/:affiliation/notes", ...route142.POST)
  .get("/external/affiliations/:affiliation/roles", ...route143.GET)
  .post("/external/affiliations/:affiliation/roles", ...route143.POST)
  .get("/external/contacts", ...route145.GET)
  .post("/external/contacts", ...route145.POST)
  .get("/external/counterparties", ...route146.GET)
  .post("/external/counterparties", ...route146.POST)
  .get("/external/organizations", ...route150.GET)
  .post("/external/organizations", ...route150.POST)
  .get("/external/organizations/:organization/chart", ...route147.GET)
  .get("/external/organizations/:organization/departments", ...route148.GET)
  .post("/external/organizations/:organization/departments", ...route148.POST)
  .get("/external/organizations/:organization/notes", ...route149.GET)
  .post("/external/organizations/:organization/notes", ...route149.POST)
  .get("/external/people", ...route152.GET)
  .post("/external/people", ...route152.POST)
  .get("/external/people/:person/notes", ...route151.GET)
  .post("/external/people/:person/notes", ...route151.POST)
  .get("/goal/objectives", ...route155.GET)
  .post("/goal/objectives", ...route155.POST)
  .get("/goal/objectives/indicators", ...route153.GET)
  .post("/goal/objectives/indicators", ...route153.POST)
  .get("/goal/objectives/measurements", ...route154.GET)
  .post("/goal/objectives/measurements", ...route154.POST)
  .get("/governance/meetings", ...route160.GET)
  .post("/governance/meetings", ...route160.POST)
  .get("/governance/meetings/:meeting", ...route159.GET)
  .post("/governance/meetings/:meeting/minutes", ...route156.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route157.POST)
  .post("/governance/meetings/:meeting/signatures", ...route158.POST)
  .get("/governance/regulations", ...route164.GET)
  .post("/governance/regulations", ...route164.POST)
  .get("/governance/regulations/effective", ...route163.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route161.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route161.POST)
  .get("/governance/regulations/:regulation/events", ...route162.GET)
  .post("/governance/regulations/:regulation/events", ...route162.POST)
  .get("/governance/resolution-articles", ...route165.GET)
  .post("/governance/resolution-articles", ...route165.POST)
  .get("/governance/resolution-inspections", ...route166.GET)
  .post("/governance/resolution-inspections", ...route166.POST)
  .get("/governance/shareholder-classes", ...route167.GET)
  .post("/governance/shareholder-classes", ...route167.POST)
  .get("/governance/shareholder-inspections", ...route168.GET)
  .post("/governance/shareholder-inspections", ...route168.POST)
  .get("/governance/shareholder-movements", ...route169.GET)
  .post("/governance/shareholder-movements", ...route169.POST)

const routePart31 = createRouteApp()
  .get("/governance/shareholder-register", ...route170.GET)
  .get("/governance/shareholders", ...route173.GET)
  .post("/governance/shareholders", ...route173.POST)
  .get("/governance/shareholders/:shareholder", ...route172.GET)
  .post("/governance/shareholders/:shareholder/links", ...route171.POST)
  .get("/governance/written-resolutions", ...route176.GET)
  .post("/governance/written-resolutions", ...route176.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route175.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route174.POST)
  .get("/knowledge/announcements", ...route179.GET)
  .post("/knowledge/announcements", ...route179.POST)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route177.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route177.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route178.POST)
  .get("/knowledge/documents", ...route180.GET)
  .post("/knowledge/documents", ...route180.POST)
  .get("/support/inquiries", ...route186.GET)
  .post("/support/inquiries", ...route186.POST)
  .get("/support/inquiries/disclosure", ...route185.GET)
  .get("/support/inquiries/:inquiry/entries", ...route181.GET)
  .post("/support/inquiries/:inquiry/entries", ...route181.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route182.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route183.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route183.POST)
  .get("/support/inquiries/:inquiry/links", ...route184.GET)
  .post("/support/inquiries/:inquiry/links", ...route184.POST)
  .get("/system/accounts", ...route194.GET)
  .post("/system/accounts", ...route194.POST)
  .get("/system/accounts/:accountId", ...route193.GET)
  .patch("/system/accounts/:accountId", ...route193.PATCH)
  .get("/system/accounts/:accountId/identities", ...route188.GET)
  .post("/system/accounts/:accountId/identities", ...route188.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route187.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route187.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route189.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route190.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route192.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route192.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route191.DELETE)
  .post("/system/attachments", ...route199.POST)
  .post("/system/attachments/purge-unlinked", ...route198.POST)
  .get("/system/attachments/:attachmentId", ...route197.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route196.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route196.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route195.POST)
  .get("/system/audit-disclosure-policies", ...route200.GET)
  .post("/system/audit-disclosure-policies", ...route200.POST)
  .get("/system/audit-events", ...route202.GET)

const routePart32 = createRouteApp()
  .get("/system/audit-events/:eventId", ...route201.GET)
  .post("/system/auth/password/reset", ...route203.POST)
  .patch("/system/auth/password/reset", ...route203.PATCH)
  .get("/system/batch-jobs", ...route204.GET)
  .post("/system/bootstrap", ...route205.POST)
  .get("/system/connectors", ...route212.GET)
  .post("/system/connectors", ...route212.POST)
  .patch("/system/connectors/:connectorId", ...route211.PATCH)
  .get("/system/dead-letters", ...route214.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route213.POST)
  .get("/system/deliveries", ...route216.GET)
  .post("/system/deliveries", ...route216.POST)
  .patch("/system/deliveries/:deliveryId", ...route215.PATCH)
  .get("/system/health", ...route217.GET)
  .patch("/system/inbox-messages/:messageId", ...route219.PATCH)
  .get("/system/integration-exchanges", ...route222.GET)
  .post("/system/integration-exchanges", ...route222.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route221.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route221.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route220.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route220.POST)
  .post("/system/machine-sessions", ...route223.POST)
  .get("/system/notifications", ...route225.GET)
  .post("/system/notifications", ...route225.POST)
  .patch("/system/notifications", ...route225.PATCH)
  .get("/system/notifications/unread-count", ...route226.GET)
  .get("/system/notifications/:notification", ...route224.GET)
  .patch("/system/notifications/:notification", ...route224.PATCH)
  .delete("/system/notifications/:notification", ...route224.DELETE)
  .post("/system/passkey-recoveries", ...route228.POST)
  .get("/system/permission-definitions", ...route229.GET)
  .get("/system/preserved-records", ...route232.GET)
  .get("/system/preserved-records/:recordId/content", ...route230.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route231.GET)
  .get("/system/principals", ...route236.GET)
  .post("/system/principals", ...route236.POST)
  .get("/system/principals/:principalId", ...route235.GET)
  .patch("/system/principals/:principalId", ...route235.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route234.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route234.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route233.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route237.GET)
  .get("/system/roles", ...route239.GET)
  .post("/system/roles", ...route239.POST)
  .get("/system/roles/:roleId", ...route238.GET)
  .patch("/system/roles/:roleId", ...route238.PATCH)
  .delete("/system/roles/:roleId", ...route238.DELETE)
  .post("/system/step-up-grants", ...route241.POST)

const routePart33 = createRouteApp()
  .get("/talent/development", ...route243.GET)
  .post("/talent/development", ...route243.POST)
  .get("/talent/meetings", ...route244.GET)
  .post("/talent/meetings", ...route244.POST)
  .get("/talent/recognition", ...route245.GET)
  .post("/talent/recognition", ...route245.POST)
  .get("/talent/recruitments/applications", ...route246.GET)
  .post("/talent/recruitments/applications", ...route246.POST)
  .get("/talent/recruitments/erasures", ...route247.GET)
  .post("/talent/recruitments/erasures", ...route247.POST)
  .get("/talent/recruitments/postings", ...route248.GET)
  .post("/talent/recruitments/postings", ...route248.POST)
  .get("/talent/responses", ...route249.GET)
  .post("/talent/responses", ...route249.POST)
  .get("/talent/reviews/cycles", ...route251.GET)
  .post("/talent/reviews/cycles", ...route251.POST)
  .get("/talent/reviews/cycles/:cycle", ...route250.GET)
  .get("/talent/reviews/sheets", ...route255.GET)
  .post("/talent/reviews/sheets", ...route255.POST)
  .get("/talent/reviews/sheets/:sheet", ...route254.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route252.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route253.GET)
  .get("/talent/surveys", ...route256.GET)
  .post("/talent/surveys", ...route256.POST)
  .get("/work/plans/phases", ...route258.GET)
  .post("/work/plans/phases", ...route258.POST)
  .get("/work/plans/phases/:phase/impact", ...route257.GET)
  .get("/work/plans/reports", ...route259.GET)
  .post("/work/plans/reports", ...route259.POST)
  .get("/work/projects", ...route260.GET)
  .post("/work/projects", ...route260.POST)
  .get("/work/routines/definitions", ...route262.GET)
  .post("/work/routines/definitions", ...route262.POST)
  .delete("/work/routines/definitions/:slug", ...route261.DELETE)
  .get("/work/routines/runs", ...route263.GET)
  .post("/work/routines/runs", ...route263.POST)
  .get("/work/tasks", ...route275.GET)
  .post("/work/tasks", ...route275.POST)
  .get("/work/tasks/:task", ...route274.GET)
  .post("/work/tasks/:task/accept", ...route264.POST)
  .post("/work/tasks/:task/approve", ...route265.POST)
  .post("/work/tasks/:task/cancel", ...route266.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route267.GET)
  .post("/work/tasks/:task/handovers", ...route270.POST)
  .post("/work/tasks/:task/handovers/accept", ...route268.POST)
  .post("/work/tasks/:task/handovers/decline", ...route269.POST)
  .get("/work/tasks/:task/history", ...route271.GET)
  .post("/work/tasks/:task/results", ...route272.POST)

const routePart34 = createRouteApp().post("/work/tasks/:task/return", ...route273.POST)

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
