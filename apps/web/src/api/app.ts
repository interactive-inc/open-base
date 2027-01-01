// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { createAppBase } from "@/api/app-base"
import { createRouteApp } from "@/api/http/create-route-app"
import * as route0 from "@/routes/accounting.billing-plans"
import * as route3 from "@/routes/accounting.budgets"
import * as route1 from "@/routes/accounting.budgets.$budget"
import * as route2 from "@/routes/accounting.budgets.$budget.variance"
import * as route5 from "@/routes/accounting.expenses"
import * as route4 from "@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId"
import * as route9 from "@/routes/accounting.fixed-assets"
import * as route6 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route7 from "@/routes/accounting.fixed-assets.property-tax"
import * as route8 from "@/routes/accounting.fixed-assets.runs"
import * as route13 from "@/routes/accounting.invoices"
import * as route10 from "@/routes/accounting.invoices.$invoice.revisions.$revision.approval-lines"
import * as route11 from "@/routes/accounting.invoices.payments"
import * as route12 from "@/routes/accounting.invoices.receivables"
import * as route14 from "@/routes/accounting.journals.accounts"
import * as route17 from "@/routes/accounting.journals.entries"
import * as route15 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.approval-lines"
import * as route16 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId"
import * as route18 from "@/routes/accounting.journals.ledgers"
import * as route19 from "@/routes/accounting.journals.periods"
import * as route20 from "@/routes/accounting.journals.trial-balances"
import * as route22 from "@/routes/accounting.payment-requests"
import * as route21 from "@/routes/accounting.payment-requests.$paymentRequest.revisions.$revision.evidence.$attachmentId"
import * as route24 from "@/routes/accounting.revenue-schedules"
import * as route23 from "@/routes/accounting.revenue-schedules.totals"
import * as route25 from "@/routes/accounting.taxes.calculations"
import * as route26 from "@/routes/accounting.taxes.deductions"
import * as route27 from "@/routes/accounting.taxes.profiles"
import * as route28 from "@/routes/accounting.taxes.rules"
import * as route33 from "@/routes/app.collections"
import * as route29 from "@/routes/app.collections.exceptions"
import * as route30 from "@/routes/app.collections.grants"
import * as route31 from "@/routes/app.collections.inspect"
import * as route32 from "@/routes/app.collections.search"
import * as route35 from "@/routes/asset.bookings"
import * as route34 from "@/routes/asset.bookings.$booking"
import * as route37 from "@/routes/asset.equipment"
import * as route36 from "@/routes/asset.equipment.$equipment"
import * as route41 from "@/routes/asset.licenses"
import * as route38 from "@/routes/asset.licenses.$license"
import * as route40 from "@/routes/asset.licenses.assignments"
import * as route39 from "@/routes/asset.licenses.assignments.$assignment"
import * as route43 from "@/routes/asset.vehicles"
import * as route42 from "@/routes/asset.vehicles.$vehicle"
import * as route45 from "@/routes/attendance.leave"
import * as route44 from "@/routes/attendance.leave.grants"
import * as route46 from "@/routes/attendance.schedules"
import * as route47 from "@/routes/attendance.shifts"
import * as route48 from "@/routes/attendance.totals"
import * as route50 from "@/routes/catalog.offerings"
import * as route49 from "@/routes/catalog.offerings.$offering"
import * as route52 from "@/routes/catalog.price-lists"
import * as route51 from "@/routes/catalog.price-lists.$priceList"
import * as route56 from "@/routes/commerce.activities"
import * as route53 from "@/routes/commerce.activities.$activity"
import * as route54 from "@/routes/commerce.activities.counts"
import * as route55 from "@/routes/commerce.activities.summaries"
import * as route58 from "@/routes/commerce.contracts"
import * as route57 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route59 from "@/routes/commerce.inventory.availability"
import * as route60 from "@/routes/commerce.inventory.dispatches"
import * as route62 from "@/routes/commerce.inventory.items"
import * as route61 from "@/routes/commerce.inventory.items.$item"
import * as route64 from "@/routes/commerce.inventory.locations"
import * as route63 from "@/routes/commerce.inventory.locations.$location"
import * as route65 from "@/routes/commerce.inventory.movements"
import * as route66 from "@/routes/commerce.inventory.on-hand"
import * as route67 from "@/routes/commerce.inventory.stocktakes"
import * as route68 from "@/routes/commerce.inventory.valuation"
import * as route75 from "@/routes/commerce.opportunities"
import * as route69 from "@/routes/commerce.opportunities.$opportunity"
import * as route70 from "@/routes/commerce.opportunities.aggregate"
import * as route71 from "@/routes/commerce.opportunities.dashboard"
import * as route72 from "@/routes/commerce.opportunities.reports"
import * as route74 from "@/routes/commerce.opportunities.stages"
import * as route73 from "@/routes/commerce.opportunities.stages.$stage"
import * as route76 from "@/routes/commerce.orders"
import * as route77 from "@/routes/commerce.purchases"
import * as route78 from "@/routes/commerce.quotations"
import * as route80 from "@/routes/commerce.signatures"
import * as route79 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route85 from "@/routes/commerce.targets"
import * as route82 from "@/routes/commerce.targets.$target"
import * as route81 from "@/routes/commerce.targets.$target.outlook"
import * as route84 from "@/routes/commerce.targets.snapshots"
import * as route83 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route86 from "@/routes/company.account-directory"
import * as route87 from "@/routes/company.account-employee-links"
import * as route96 from "@/routes/company.application-requests"
import * as route92 from "@/routes/company.application-requests.$applicationRequest"
import * as route88 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route89 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route90 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route91 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route93 from "@/routes/company.application-requests.admin"
import * as route94 from "@/routes/company.application-requests.inbox"
import * as route95 from "@/routes/company.application-requests.me"
import * as route97 from "@/routes/company.application-requests.workflow-repairs"
import * as route100 from "@/routes/company.application-templates"
import * as route98 from "@/routes/company.application-templates.$code"
import * as route99 from "@/routes/company.application-templates.$code.workflow"
import * as route102 from "@/routes/company.approval-delegations"
import * as route101 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route103 from "@/routes/company.audit-event-exports"
import * as route105 from "@/routes/company.audit-events"
import * as route104 from "@/routes/company.audit-events.$eventId"
import * as route106 from "@/routes/company.authority-resolutions"
import * as route107 from "@/routes/company.bootstrap"
import * as route110 from "@/routes/company.calendars"
import * as route108 from "@/routes/company.calendars.$calendar"
import * as route109 from "@/routes/company.calendars.business-days"
import * as route111 from "@/routes/company.capabilities"
import * as route112 from "@/routes/company.changes"
import * as route113 from "@/routes/company.current-profile"
import * as route115 from "@/routes/company.dashboard"
import * as route114 from "@/routes/company.dashboard.management"
import * as route116 from "@/routes/company.definitions"
import * as route118 from "@/routes/company.employee-directory"
import * as route117 from "@/routes/company.employee-directory.$code"
import * as route119 from "@/routes/company.employee-lifecycle.$code.events"
import * as route120 from "@/routes/company.employee-lifecycle.$code.state"
import * as route121 from "@/routes/company.employee-lifecycle.offboarding"
import * as route122 from "@/routes/company.employee-registrations"
import * as route123 from "@/routes/company.employees"
import * as route124 from "@/routes/company.employment-start-corrections"
import * as route125 from "@/routes/company.employments"
import * as route126 from "@/routes/company.external-identity-imports"
import * as route127 from "@/routes/company.features"
import * as route128 from "@/routes/company.grade-assignment-history"
import * as route129 from "@/routes/company.inbox.counts"
import * as route130 from "@/routes/company.my-direct-reports"
import * as route131 from "@/routes/company.my-organization-units"
import * as route132 from "@/routes/company.my-profile"
import * as route133 from "@/routes/company.my-unit-access"
import * as route134 from "@/routes/company.notifications"
import * as route135 from "@/routes/company.officers"
import * as route136 from "@/routes/company.organization-changes"
import * as route137 from "@/routes/company.organization-profile"
import * as route138 from "@/routes/company.organization-snapshots"
import * as route139 from "@/routes/company.organization-tree"
import * as route142 from "@/routes/company.organization-units"
import * as route141 from "@/routes/company.organization-units.$code"
import * as route140 from "@/routes/company.organization-units.$code.members"
import * as route143 from "@/routes/company.people"
import * as route144 from "@/routes/company.person-external-accounts"
import * as route146 from "@/routes/company.personal-data-erasure-requests"
import * as route145 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route147 from "@/routes/company.personnel-action-events"
import * as route148 from "@/routes/company.personnel-action-executions"
import * as route149 from "@/routes/company.personnel-action-requests"
import * as route150 from "@/routes/company.personnel-actions"
import * as route151 from "@/routes/company.personnel-annotations"
import * as route152 from "@/routes/company.profile"
import * as route153 from "@/routes/company.reporting-lines.$employeeCode"
import * as route154 from "@/routes/company.resource-history.$type.$resource"
import * as route155 from "@/routes/company.unit-roles"
import * as route160 from "@/routes/company.units"
import * as route159 from "@/routes/company.units.$unit"
import * as route156 from "@/routes/company.units.$unit.members.$account"
import * as route157 from "@/routes/company.units.$unit.privacy"
import * as route158 from "@/routes/company.units.$unit.roles.$role"
import * as route161 from "@/routes/compliance.incident-deadlines"
import * as route167 from "@/routes/compliance.incidents"
import * as route166 from "@/routes/compliance.incidents.$incident"
import * as route162 from "@/routes/compliance.incidents.$incident.entries"
import * as route163 from "@/routes/compliance.incidents.$incident.judgments"
import * as route164 from "@/routes/compliance.incidents.$incident.reminders"
import * as route165 from "@/routes/compliance.incidents.$incident.reports"
import * as route168 from "@/routes/compliance.privacy-notices"
import * as route169 from "@/routes/compliance.privacy-provisions"
import * as route174 from "@/routes/compliance.privacy-requests"
import * as route170 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route171 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route172 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route173 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route175 from "@/routes/compliance.whistleblowing-access-events"
import * as route176 from "@/routes/compliance.whistleblowing-designations"
import * as route177 from "@/routes/compliance.whistleblowing-entries"
import * as route178 from "@/routes/compliance.whistleblowing-exclusions"
import * as route179 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route180 from "@/routes/compliance.whistleblowing-handlers"
import * as route181 from "@/routes/compliance.whistleblowing-notices"
import * as route182 from "@/routes/compliance.whistleblowing-report-contents"
import * as route183 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route184 from "@/routes/compliance.whistleblowing-reports"
import * as route185 from "@/routes/compliance.whistleblowing-submissions"
import * as route186 from "@/routes/compliance.whistleblowing-summaries"
import * as route192 from "@/routes/external.affiliations"
import * as route191 from "@/routes/external.affiliations.$affiliation"
import * as route188 from "@/routes/external.affiliations.$affiliation.notes"
import * as route187 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route190 from "@/routes/external.affiliations.$affiliation.roles"
import * as route189 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route194 from "@/routes/external.bank-accounts"
import * as route193 from "@/routes/external.bank-accounts.$bankAccount"
import * as route196 from "@/routes/external.contacts"
import * as route195 from "@/routes/external.contacts.$contact"
import * as route198 from "@/routes/external.counterparties"
import * as route197 from "@/routes/external.counterparties.$counterparty"
import * as route200 from "@/routes/external.credit-limits"
import * as route199 from "@/routes/external.credit-limits.effective"
import * as route210 from "@/routes/external.organizations"
import * as route206 from "@/routes/external.organizations.$organization"
import * as route201 from "@/routes/external.organizations.$organization.chart"
import * as route203 from "@/routes/external.organizations.$organization.departments"
import * as route202 from "@/routes/external.organizations.$organization.departments.$department"
import * as route205 from "@/routes/external.organizations.$organization.notes"
import * as route204 from "@/routes/external.organizations.$organization.notes.$note"
import * as route207 from "@/routes/external.organizations.registrations"
import * as route209 from "@/routes/external.organizations.relations"
import * as route208 from "@/routes/external.organizations.relations.$relation"
import * as route215 from "@/routes/external.people"
import * as route213 from "@/routes/external.people.$person"
import * as route212 from "@/routes/external.people.$person.notes"
import * as route211 from "@/routes/external.people.$person.notes.$note"
import * as route214 from "@/routes/external.people.registrations"
import * as route217 from "@/routes/external.screenings"
import * as route216 from "@/routes/external.screenings.$screening"
import * as route223 from "@/routes/goal.objectives"
import * as route218 from "@/routes/goal.objectives.$objective"
import * as route220 from "@/routes/goal.objectives.indicators"
import * as route219 from "@/routes/goal.objectives.indicators.$indicator"
import * as route222 from "@/routes/goal.objectives.measurements"
import * as route221 from "@/routes/goal.objectives.measurements.$measurement"
import * as route228 from "@/routes/governance.meetings"
import * as route227 from "@/routes/governance.meetings.$meeting"
import * as route224 from "@/routes/governance.meetings.$meeting.minutes"
import * as route225 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route226 from "@/routes/governance.meetings.$meeting.signatures"
import * as route233 from "@/routes/governance.regulations"
import * as route229 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route230 from "@/routes/governance.regulations.$regulation.events"
import * as route231 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route232 from "@/routes/governance.regulations.effective"
import * as route234 from "@/routes/governance.resolution-articles"
import * as route235 from "@/routes/governance.resolution-inspections"
import * as route236 from "@/routes/governance.shareholder-classes"
import * as route237 from "@/routes/governance.shareholder-inspections"
import * as route238 from "@/routes/governance.shareholder-movements"
import * as route239 from "@/routes/governance.shareholder-register"
import * as route242 from "@/routes/governance.shareholders"
import * as route241 from "@/routes/governance.shareholders.$shareholder"
import * as route240 from "@/routes/governance.shareholders.$shareholder.links"
import * as route245 from "@/routes/governance.written-resolutions"
import * as route244 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route243 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route249 from "@/routes/knowledge.announcements"
import * as route248 from "@/routes/knowledge.announcements.$announcement"
import * as route246 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route247 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route251 from "@/routes/knowledge.documents"
import * as route250 from "@/routes/knowledge.documents.$document"
import * as route255 from "@/routes/knowledge.files"
import * as route254 from "@/routes/knowledge.files.$file"
import * as route252 from "@/routes/knowledge.files.$file.links.$type.$record"
import * as route253 from "@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId"
import * as route261 from "@/routes/marketing.campaigns"
import * as route257 from "@/routes/marketing.campaigns.$campaign"
import * as route256 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route259 from "@/routes/marketing.campaigns.members"
import * as route258 from "@/routes/marketing.campaigns.members.additions"
import * as route260 from "@/routes/marketing.campaigns.summaries"
import * as route264 from "@/routes/marketing.leads"
import * as route263 from "@/routes/marketing.leads.$lead"
import * as route262 from "@/routes/marketing.leads.$lead.conversion"
import * as route266 from "@/routes/safety.accidents"
import * as route265 from "@/routes/safety.accidents.reports"
import * as route268 from "@/routes/safety.committees"
import * as route267 from "@/routes/safety.committees.meetings"
import * as route269 from "@/routes/safety.driving.activities"
import * as route270 from "@/routes/safety.driving.alcohol-checks"
import * as route271 from "@/routes/safety.driving.detectors"
import * as route272 from "@/routes/safety.driving.logs"
import * as route273 from "@/routes/safety.driving.maintenances"
import * as route274 from "@/routes/safety.driving.managers"
import * as route275 from "@/routes/safety.health.access-events"
import * as route276 from "@/routes/safety.health.designations"
import * as route278 from "@/routes/safety.health.records"
import * as route277 from "@/routes/safety.health.records.$record"
import * as route284 from "@/routes/support.feedback"
import * as route281 from "@/routes/support.feedback.$feedback"
import * as route279 from "@/routes/support.feedback.$feedback.changes"
import * as route280 from "@/routes/support.feedback.$feedback.replies"
import * as route283 from "@/routes/support.feedback.labels"
import * as route282 from "@/routes/support.feedback.labels.$label"
import * as route291 from "@/routes/support.inquiries"
import * as route285 from "@/routes/support.inquiries.$inquiry.entries"
import * as route286 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route287 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route288 from "@/routes/support.inquiries.$inquiry.links"
import * as route289 from "@/routes/support.inquiries.assignees"
import * as route290 from "@/routes/support.inquiries.disclosure"
import * as route299 from "@/routes/system.accounts"
import * as route298 from "@/routes/system.accounts.$accountId"
import * as route293 from "@/routes/system.accounts.$accountId.identities"
import * as route292 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route294 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route295 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route297 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route296 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route302 from "@/routes/system.applications"
import * as route301 from "@/routes/system.applications.$application"
import * as route300 from "@/routes/system.applications.$application.access"
import * as route307 from "@/routes/system.attachments"
import * as route305 from "@/routes/system.attachments.$attachmentId"
import * as route304 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route303 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route306 from "@/routes/system.attachments.purge-unlinked"
import * as route308 from "@/routes/system.audit-disclosure-policies"
import * as route310 from "@/routes/system.audit-events"
import * as route309 from "@/routes/system.audit-events.$eventId"
import * as route311 from "@/routes/system.auth.password.reset"
import * as route312 from "@/routes/system.batch-jobs"
import * as route313 from "@/routes/system.bootstrap"
import * as route315 from "@/routes/system.connectors"
import * as route314 from "@/routes/system.connectors.$connectorId"
import * as route316 from "@/routes/system.health"
import * as route317 from "@/routes/system.machine-sessions"
import * as route320 from "@/routes/system.notifications"
import * as route318 from "@/routes/system.notifications.$notification"
import * as route319 from "@/routes/system.notifications.messages"
import * as route321 from "@/routes/system.notifications.unread-count"
import * as route322 from "@/routes/system.operation-controls"
import * as route323 from "@/routes/system.passkey-recoveries"
import * as route324 from "@/routes/system.permission-definitions"
import * as route328 from "@/routes/system.principals"
import * as route327 from "@/routes/system.principals.$principalId"
import * as route326 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route325 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route330 from "@/routes/system.roles"
import * as route329 from "@/routes/system.roles.$roleId"
import * as route331 from "@/routes/system.step-up-grants"
import * as route333 from "@/routes/talent.development"
import * as route332 from "@/routes/talent.development.$development"
import * as route335 from "@/routes/talent.meetings"
import * as route334 from "@/routes/talent.meetings.$meeting"
import * as route337 from "@/routes/talent.recognition"
import * as route336 from "@/routes/talent.recognition.$recognition"
import * as route339 from "@/routes/talent.recruitments.applications"
import * as route338 from "@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId"
import * as route340 from "@/routes/talent.recruitments.erasures"
import * as route341 from "@/routes/talent.recruitments.postings"
import * as route343 from "@/routes/talent.responses"
import * as route342 from "@/routes/talent.responses.$response"
import * as route345 from "@/routes/talent.reviews.cycles"
import * as route344 from "@/routes/talent.reviews.cycles.$cycle"
import * as route349 from "@/routes/talent.reviews.sheets"
import * as route348 from "@/routes/talent.reviews.sheets.$sheet"
import * as route346 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route347 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route351 from "@/routes/talent.surveys"
import * as route350 from "@/routes/talent.surveys.$survey"
import * as route354 from "@/routes/work.plans.phases"
import * as route353 from "@/routes/work.plans.phases.$phase"
import * as route352 from "@/routes/work.plans.phases.$phase.impact"
import * as route356 from "@/routes/work.plans.reports"
import * as route355 from "@/routes/work.plans.reports.$report"
import * as route359 from "@/routes/work.projects"
import * as route357 from "@/routes/work.projects.$record"
import * as route358 from "@/routes/work.projects.handovers"
import * as route362 from "@/routes/work.routines.definitions"
import * as route361 from "@/routes/work.routines.definitions.$slug"
import * as route360 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route364 from "@/routes/work.routines.runs"
import * as route363 from "@/routes/work.routines.runs.$run"
import * as route376 from "@/routes/work.tasks"
import * as route375 from "@/routes/work.tasks.$task"
import * as route365 from "@/routes/work.tasks.$task.accept"
import * as route366 from "@/routes/work.tasks.$task.approve"
import * as route367 from "@/routes/work.tasks.$task.cancel"
import * as route368 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route371 from "@/routes/work.tasks.$task.handovers"
import * as route369 from "@/routes/work.tasks.$task.handovers.accept"
import * as route370 from "@/routes/work.tasks.$task.handovers.decline"
import * as route372 from "@/routes/work.tasks.$task.history"
import * as route373 from "@/routes/work.tasks.$task.results"
import * as route374 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/billing-plans", ...route0.GET)
  .post("/accounting/billing-plans", ...route0.POST)
  .get("/accounting/budgets", ...route3.GET)
  .post("/accounting/budgets", ...route3.POST)
  .delete("/accounting/budgets/:budget", ...route1.DELETE)
  .get("/accounting/budgets/:budget/variance", ...route2.GET)
  .get("/accounting/expenses", ...route5.GET)
  .post("/accounting/expenses", ...route5.POST)
  .get("/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", ...route4.GET)
  .get("/accounting/fixed-assets", ...route9.GET)
  .post("/accounting/fixed-assets", ...route9.POST)
  .get("/accounting/fixed-assets/property-tax", ...route7.GET)
  .get("/accounting/fixed-assets/runs", ...route8.GET)
  .post("/accounting/fixed-assets/runs", ...route8.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route6.GET)
  .get("/accounting/invoices", ...route13.GET)
  .post("/accounting/invoices", ...route13.POST)
  .get("/accounting/invoices/payments", ...route11.GET)
  .post("/accounting/invoices/payments", ...route11.POST)
  .get("/accounting/invoices/receivables", ...route12.GET)
  .get("/accounting/invoices/:invoice/revisions/:revision/approval-lines", ...route10.GET)
  .get("/accounting/journals/accounts", ...route14.GET)
  .post("/accounting/journals/accounts", ...route14.POST)
  .get("/accounting/journals/entries", ...route17.GET)
  .post("/accounting/journals/entries", ...route17.POST)
  .get("/accounting/journals/entries/:entry/revisions/:revision/approval-lines", ...route15.GET)
  .get(
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    ...route16.GET,
  )
  .get("/accounting/journals/ledgers", ...route18.GET)
  .get("/accounting/journals/periods", ...route19.GET)
  .post("/accounting/journals/periods", ...route19.POST)
  .get("/accounting/journals/trial-balances", ...route20.GET)
  .get("/accounting/payment-requests", ...route22.GET)
  .post("/accounting/payment-requests", ...route22.POST)
  .get(
    "/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId",
    ...route21.GET,
  )
  .get("/accounting/revenue-schedules", ...route24.GET)
  .post("/accounting/revenue-schedules", ...route24.POST)
  .get("/accounting/revenue-schedules/totals", ...route23.GET)
  .post("/accounting/taxes/calculations", ...route25.POST)
  .post("/accounting/taxes/deductions", ...route26.POST)
  .get("/accounting/taxes/profiles", ...route27.GET)
  .post("/accounting/taxes/profiles", ...route27.POST)
  .get("/accounting/taxes/rules", ...route28.GET)
  .post("/app/collections", ...route33.POST)
  .post("/app/collections/exceptions", ...route29.POST)
  .post("/app/collections/grants", ...route30.POST)
  .post("/app/collections/inspect", ...route31.POST)
  .post("/app/collections/search", ...route32.POST)
  .get("/asset/bookings", ...route35.GET)

const routePart1 = createRouteApp()
  .post("/asset/bookings", ...route35.POST)
  .delete("/asset/bookings/:booking", ...route34.DELETE)
  .get("/asset/equipment", ...route37.GET)
  .post("/asset/equipment", ...route37.POST)
  .delete("/asset/equipment/:equipment", ...route36.DELETE)
  .get("/asset/licenses", ...route41.GET)
  .post("/asset/licenses", ...route41.POST)
  .get("/asset/licenses/assignments", ...route40.GET)
  .post("/asset/licenses/assignments", ...route40.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route39.DELETE)
  .delete("/asset/licenses/:license", ...route38.DELETE)
  .get("/asset/vehicles", ...route43.GET)
  .post("/asset/vehicles", ...route43.POST)
  .delete("/asset/vehicles/:vehicle", ...route42.DELETE)
  .get("/attendance/leave", ...route45.GET)
  .post("/attendance/leave", ...route45.POST)
  .get("/attendance/leave/grants", ...route44.GET)
  .post("/attendance/leave/grants", ...route44.POST)
  .get("/attendance/schedules", ...route46.GET)
  .post("/attendance/schedules", ...route46.POST)
  .get("/attendance/shifts", ...route47.GET)
  .post("/attendance/shifts", ...route47.POST)
  .get("/attendance/totals", ...route48.GET)
  .get("/catalog/offerings", ...route50.GET)
  .post("/catalog/offerings", ...route50.POST)
  .delete("/catalog/offerings/:offering", ...route49.DELETE)
  .get("/catalog/price-lists", ...route52.GET)
  .post("/catalog/price-lists", ...route52.POST)
  .delete("/catalog/price-lists/:priceList", ...route51.DELETE)
  .get("/commerce/activities", ...route56.GET)
  .post("/commerce/activities", ...route56.POST)
  .get("/commerce/activities/counts", ...route54.GET)
  .get("/commerce/activities/summaries", ...route55.GET)
  .delete("/commerce/activities/:activity", ...route53.DELETE)
  .get("/commerce/contracts", ...route58.GET)
  .post("/commerce/contracts", ...route58.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route57.GET)
  .get("/commerce/inventory/availability", ...route59.GET)
  .get("/commerce/inventory/dispatches", ...route60.GET)
  .post("/commerce/inventory/dispatches", ...route60.POST)
  .get("/commerce/inventory/items", ...route62.GET)
  .post("/commerce/inventory/items", ...route62.POST)
  .delete("/commerce/inventory/items/:item", ...route61.DELETE)
  .get("/commerce/inventory/locations", ...route64.GET)
  .post("/commerce/inventory/locations", ...route64.POST)
  .delete("/commerce/inventory/locations/:location", ...route63.DELETE)
  .get("/commerce/inventory/movements", ...route65.GET)
  .post("/commerce/inventory/movements", ...route65.POST)

const routePart2 = createRouteApp()
  .get("/commerce/inventory/on-hand", ...route66.GET)
  .get("/commerce/inventory/stocktakes", ...route67.GET)
  .post("/commerce/inventory/stocktakes", ...route67.POST)
  .get("/commerce/inventory/valuation", ...route68.GET)
  .get("/commerce/opportunities", ...route75.GET)
  .post("/commerce/opportunities", ...route75.POST)
  .get("/commerce/opportunities/aggregate", ...route70.GET)
  .get("/commerce/opportunities/dashboard", ...route71.GET)
  .get("/commerce/opportunities/reports", ...route72.GET)
  .post("/commerce/opportunities/reports", ...route72.POST)
  .get("/commerce/opportunities/stages", ...route74.GET)
  .post("/commerce/opportunities/stages", ...route74.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route73.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route69.DELETE)
  .get("/commerce/orders", ...route76.GET)
  .post("/commerce/orders", ...route76.POST)
  .get("/commerce/purchases", ...route77.GET)
  .post("/commerce/purchases", ...route77.POST)
  .get("/commerce/quotations", ...route78.GET)
  .post("/commerce/quotations", ...route78.POST)
  .get("/commerce/signatures", ...route80.GET)
  .post("/commerce/signatures", ...route80.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route79.GET,
  )
  .get("/commerce/targets", ...route85.GET)
  .post("/commerce/targets", ...route85.POST)
  .get("/commerce/targets/snapshots", ...route84.GET)
  .post("/commerce/targets/snapshots", ...route84.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route83.DELETE)
  .delete("/commerce/targets/:target", ...route82.DELETE)
  .get("/commerce/targets/:target/outlook", ...route81.GET)
  .get("/company/account-directory", ...route86.GET)
  .get("/company/account-employee-links", ...route87.GET)
  .post("/company/account-employee-links", ...route87.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route96.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route96.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route93.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route94.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route95.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route97.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route92.GET,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route92.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route88.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route89.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route90.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route91.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route100.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route100.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route98.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route98.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route98.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route99.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route99.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route102.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route102.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route101.DELETE,
)

const routePart25 = createRouteApp()
  .post("/company/audit-event-exports", ...route103.POST)
  .get("/company/audit-events", ...route105.GET)
  .get("/company/audit-events/:eventId", ...route104.GET)
  .post("/company/authority-resolutions", ...route106.POST)
  .post("/company/bootstrap", ...route107.POST)
  .get("/company/calendars", ...route110.GET)
  .post("/company/calendars", ...route110.POST)
  .get("/company/calendars/business-days", ...route109.GET)
  .delete("/company/calendars/:calendar", ...route108.DELETE)
  .get("/company/capabilities", ...route111.GET)
  .get("/company/changes", ...route112.GET)
  .get("/company/current-profile", ...route113.GET)
  .get("/company/dashboard", ...route115.GET)
  .get("/company/dashboard/management", ...route114.GET)
  .get("/company/definitions", ...route116.GET)
  .post("/company/definitions", ...route116.POST)
  .get("/company/employee-directory", ...route118.GET)
  .get("/company/employee-directory/:code", ...route117.GET)
  .put("/company/employee-directory/:code", ...route117.PUT)
  .get("/company/employee-lifecycle/offboarding", ...route121.GET)
  .get("/company/employee-lifecycle/:code/events", ...route119.GET)
  .get("/company/employee-lifecycle/:code/state", ...route120.GET)
  .post("/company/employee-registrations", ...route122.POST)
  .get("/company/employees", ...route123.GET)
  .post("/company/employees", ...route123.POST)
  .get("/company/employment-start-corrections", ...route124.GET)
  .post("/company/employment-start-corrections", ...route124.POST)
  .get("/company/employments", ...route125.GET)
  .post("/company/employments", ...route125.POST)
  .post("/company/external-identity-imports", ...route126.POST)
  .get("/company/features", ...route127.GET)
  .get("/company/grade-assignment-history", ...route128.GET)
  .get("/company/inbox/counts", ...route129.GET)
  .get("/company/my-direct-reports", ...route130.GET)
  .get("/company/my-organization-units", ...route131.GET)
  .get("/company/my-profile", ...route132.GET)
  .put("/company/my-profile", ...route132.PUT)
  .get("/company/my-unit-access", ...route133.GET)
  .post("/company/notifications", ...route134.POST)
  .get("/company/officers", ...route135.GET)
  .post("/company/officers", ...route135.POST)
  .post("/company/organization-changes", ...route136.POST)
  .get("/company/organization-profile", ...route137.GET)
  .put("/company/organization-profile", ...route137.PUT)
  .get("/company/organization-snapshots", ...route138.GET)
  .get("/company/organization-tree", ...route139.GET)
  .get("/company/organization-units", ...route142.GET)
  .post("/company/organization-units", ...route142.POST)

const routePart26 = createRouteApp()
  .get("/company/organization-units/:code", ...route141.GET)
  .put("/company/organization-units/:code", ...route141.PUT)
  .delete("/company/organization-units/:code", ...route141.DELETE)
  .get("/company/organization-units/:code/members", ...route140.GET)
  .get("/company/people", ...route143.GET)
  .post("/company/people", ...route143.POST)
  .get("/company/person-external-accounts", ...route144.GET)
  .post("/company/person-external-accounts", ...route144.POST)
  .post("/company/personal-data-erasure-requests", ...route146.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route145.POST,
  )
  .get("/company/personnel-action-events", ...route147.GET)
  .post("/company/personnel-action-executions", ...route148.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route149.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route149.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route150.GET)
  .get("/company/personnel-annotations", ...route151.GET)
  .get("/company/profile", ...route152.GET)
  .post("/company/profile", ...route152.POST)
  .get("/company/reporting-lines/:employeeCode", ...route153.GET)
  .get("/company/resource-history/:type/:resource", ...route154.GET)
  .get("/company/unit-roles", ...route155.GET)
  .get("/company/units", ...route160.GET)
  .post("/company/units", ...route160.POST)
  .get("/company/units/:unit", ...route159.GET)
  .put("/company/units/:unit", ...route159.PUT)
  .put("/company/units/:unit/members/:account", ...route156.PUT)
  .delete("/company/units/:unit/members/:account", ...route156.DELETE)
  .put("/company/units/:unit/privacy", ...route157.PUT)
  .put("/company/units/:unit/roles/:role", ...route158.PUT)
  .delete("/company/units/:unit/roles/:role", ...route158.DELETE)
  .get("/compliance/incident-deadlines", ...route161.GET)
  .get("/compliance/incidents", ...route167.GET)
  .post("/compliance/incidents", ...route167.POST)
  .get("/compliance/incidents/:incident", ...route166.GET)
  .get("/compliance/incidents/:incident/entries", ...route162.GET)
  .post("/compliance/incidents/:incident/entries", ...route162.POST)
  .post("/compliance/incidents/:incident/judgments", ...route163.POST)
  .post("/compliance/incidents/:incident/reminders", ...route164.POST)
  .post("/compliance/incidents/:incident/reports", ...route165.POST)
  .get("/compliance/privacy-notices", ...route168.GET)
  .post("/compliance/privacy-notices", ...route168.POST)
  .get("/compliance/privacy-provisions", ...route169.GET)
  .post("/compliance/privacy-provisions", ...route169.POST)
  .get("/compliance/privacy-requests", ...route174.GET)
  .post("/compliance/privacy-requests", ...route174.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route170.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route170.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route171.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route172.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route173.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route173.POST)
  .get("/compliance/whistleblowing-access-events", ...route175.GET)
  .get("/compliance/whistleblowing-designations", ...route176.GET)
  .post("/compliance/whistleblowing-designations", ...route176.POST)
  .post("/compliance/whistleblowing-entries", ...route177.POST)
  .get("/compliance/whistleblowing-exclusions", ...route178.GET)
  .post("/compliance/whistleblowing-exclusions", ...route178.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route179.POST)
  .get("/compliance/whistleblowing-handlers", ...route180.GET)
  .get("/compliance/whistleblowing-notices", ...route181.GET)
  .post("/compliance/whistleblowing-notices", ...route181.POST)
  .get("/compliance/whistleblowing-report-contents", ...route182.GET)

const routePart30 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route183.POST)
  .get("/compliance/whistleblowing-reports", ...route184.GET)
  .post("/compliance/whistleblowing-submissions", ...route185.POST)
  .get("/compliance/whistleblowing-summaries", ...route186.GET)
  .get("/external/affiliations", ...route192.GET)
  .post("/external/affiliations", ...route192.POST)
  .delete("/external/affiliations/:affiliation", ...route191.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route188.GET)
  .post("/external/affiliations/:affiliation/notes", ...route188.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route187.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route190.GET)
  .post("/external/affiliations/:affiliation/roles", ...route190.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route189.DELETE)
  .get("/external/bank-accounts", ...route194.GET)
  .post("/external/bank-accounts", ...route194.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route193.DELETE)
  .get("/external/contacts", ...route196.GET)
  .post("/external/contacts", ...route196.POST)
  .delete("/external/contacts/:contact", ...route195.DELETE)
  .get("/external/counterparties", ...route198.GET)
  .post("/external/counterparties", ...route198.POST)
  .delete("/external/counterparties/:counterparty", ...route197.DELETE)
  .get("/external/credit-limits", ...route200.GET)
  .post("/external/credit-limits", ...route200.POST)
  .get("/external/credit-limits/effective", ...route199.GET)
  .get("/external/organizations", ...route210.GET)
  .post("/external/organizations", ...route210.POST)
  .post("/external/organizations/registrations", ...route207.POST)
  .get("/external/organizations/relations", ...route209.GET)
  .post("/external/organizations/relations", ...route209.POST)
  .delete("/external/organizations/relations/:relation", ...route208.DELETE)
  .delete("/external/organizations/:organization", ...route206.DELETE)
  .get("/external/organizations/:organization/chart", ...route201.GET)
  .get("/external/organizations/:organization/departments", ...route203.GET)
  .post("/external/organizations/:organization/departments", ...route203.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route202.DELETE)
  .get("/external/organizations/:organization/notes", ...route205.GET)
  .post("/external/organizations/:organization/notes", ...route205.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route204.DELETE)
  .get("/external/people", ...route215.GET)
  .post("/external/people", ...route215.POST)
  .post("/external/people/registrations", ...route214.POST)
  .delete("/external/people/:person", ...route213.DELETE)
  .get("/external/people/:person/notes", ...route212.GET)
  .post("/external/people/:person/notes", ...route212.POST)
  .delete("/external/people/:person/notes/:note", ...route211.DELETE)
  .get("/external/screenings", ...route217.GET)
  .post("/external/screenings", ...route217.POST)

const routePart31 = createRouteApp()
  .delete("/external/screenings/:screening", ...route216.DELETE)
  .get("/goal/objectives", ...route223.GET)
  .post("/goal/objectives", ...route223.POST)
  .get("/goal/objectives/indicators", ...route220.GET)
  .post("/goal/objectives/indicators", ...route220.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route219.DELETE)
  .get("/goal/objectives/measurements", ...route222.GET)
  .post("/goal/objectives/measurements", ...route222.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route221.DELETE)
  .delete("/goal/objectives/:objective", ...route218.DELETE)
  .get("/governance/meetings", ...route228.GET)
  .post("/governance/meetings", ...route228.POST)
  .get("/governance/meetings/:meeting", ...route227.GET)
  .post("/governance/meetings/:meeting/minutes", ...route224.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route225.POST)
  .post("/governance/meetings/:meeting/signatures", ...route226.POST)
  .get("/governance/regulations", ...route233.GET)
  .post("/governance/regulations", ...route233.POST)
  .get("/governance/regulations/effective", ...route232.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route229.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route229.POST)
  .get("/governance/regulations/:regulation/events", ...route230.GET)
  .post("/governance/regulations/:regulation/events", ...route230.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route231.GET,
  )
  .get("/governance/resolution-articles", ...route234.GET)
  .post("/governance/resolution-articles", ...route234.POST)
  .get("/governance/resolution-inspections", ...route235.GET)
  .post("/governance/resolution-inspections", ...route235.POST)
  .get("/governance/shareholder-classes", ...route236.GET)
  .post("/governance/shareholder-classes", ...route236.POST)
  .get("/governance/shareholder-inspections", ...route237.GET)
  .post("/governance/shareholder-inspections", ...route237.POST)
  .get("/governance/shareholder-movements", ...route238.GET)
  .post("/governance/shareholder-movements", ...route238.POST)
  .get("/governance/shareholder-register", ...route239.GET)
  .get("/governance/shareholders", ...route242.GET)
  .post("/governance/shareholders", ...route242.POST)
  .get("/governance/shareholders/:shareholder", ...route241.GET)
  .post("/governance/shareholders/:shareholder/links", ...route240.POST)
  .get("/governance/written-resolutions", ...route245.GET)
  .post("/governance/written-resolutions", ...route245.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route244.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route243.POST)
  .get("/knowledge/announcements", ...route249.GET)
  .post("/knowledge/announcements", ...route249.POST)
  .delete("/knowledge/announcements/:announcement", ...route248.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route246.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route246.POST)

const routePart32 = createRouteApp()
  .post("/knowledge/announcements/:announcement/reminders", ...route247.POST)
  .get("/knowledge/documents", ...route251.GET)
  .post("/knowledge/documents", ...route251.POST)
  .delete("/knowledge/documents/:document", ...route250.DELETE)
  .get("/knowledge/files", ...route255.GET)
  .post("/knowledge/files", ...route255.POST)
  .delete("/knowledge/files/:file", ...route254.DELETE)
  .put("/knowledge/files/:file/links/:type/:record", ...route252.PUT)
  .delete("/knowledge/files/:file/links/:type/:record", ...route252.DELETE)
  .get("/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", ...route253.GET)
  .get("/marketing/campaigns", ...route261.GET)
  .post("/marketing/campaigns", ...route261.POST)
  .get("/marketing/campaigns/members", ...route259.GET)
  .post("/marketing/campaigns/members", ...route259.POST)
  .post("/marketing/campaigns/members/additions", ...route258.POST)
  .get("/marketing/campaigns/summaries", ...route260.GET)
  .delete("/marketing/campaigns/:campaign", ...route257.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route256.DELETE)
  .get("/marketing/leads", ...route264.GET)
  .post("/marketing/leads", ...route264.POST)
  .delete("/marketing/leads/:lead", ...route263.DELETE)
  .post("/marketing/leads/:lead/conversion", ...route262.POST)
  .get("/safety/accidents", ...route266.GET)
  .post("/safety/accidents", ...route266.POST)
  .get("/safety/accidents/reports", ...route265.GET)
  .post("/safety/accidents/reports", ...route265.POST)
  .get("/safety/committees", ...route268.GET)
  .post("/safety/committees", ...route268.POST)
  .get("/safety/committees/meetings", ...route267.GET)
  .post("/safety/committees/meetings", ...route267.POST)
  .get("/safety/driving/activities", ...route269.GET)
  .post("/safety/driving/activities", ...route269.POST)
  .get("/safety/driving/alcohol-checks", ...route270.GET)
  .post("/safety/driving/alcohol-checks", ...route270.POST)
  .get("/safety/driving/detectors", ...route271.GET)
  .post("/safety/driving/detectors", ...route271.POST)
  .get("/safety/driving/logs", ...route272.GET)
  .post("/safety/driving/logs", ...route272.POST)
  .get("/safety/driving/maintenances", ...route273.GET)
  .post("/safety/driving/maintenances", ...route273.POST)
  .get("/safety/driving/managers", ...route274.GET)
  .post("/safety/driving/managers", ...route274.POST)
  .get("/safety/health/access-events", ...route275.GET)
  .get("/safety/health/designations", ...route276.GET)
  .post("/safety/health/designations", ...route276.POST)
  .get("/safety/health/records", ...route278.GET)
  .post("/safety/health/records", ...route278.POST)
  .get("/safety/health/records/:record", ...route277.GET)

const routePart33 = createRouteApp()
  .get("/support/feedback", ...route284.GET)
  .post("/support/feedback", ...route284.POST)
  .get("/support/feedback/labels", ...route283.GET)
  .post("/support/feedback/labels", ...route283.POST)
  .delete("/support/feedback/labels/:label", ...route282.DELETE)
  .delete("/support/feedback/:feedback", ...route281.DELETE)
  .post("/support/feedback/:feedback/changes", ...route279.POST)
  .get("/support/feedback/:feedback/replies", ...route280.GET)
  .post("/support/feedback/:feedback/replies", ...route280.POST)
  .get("/support/inquiries", ...route291.GET)
  .post("/support/inquiries", ...route291.POST)
  .get("/support/inquiries/assignees", ...route289.GET)
  .get("/support/inquiries/disclosure", ...route290.GET)
  .get("/support/inquiries/:inquiry/entries", ...route285.GET)
  .post("/support/inquiries/:inquiry/entries", ...route285.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route286.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route287.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route287.POST)
  .get("/support/inquiries/:inquiry/links", ...route288.GET)
  .post("/support/inquiries/:inquiry/links", ...route288.POST)
  .get("/system/accounts", ...route299.GET)
  .post("/system/accounts", ...route299.POST)
  .get("/system/accounts/:accountId", ...route298.GET)
  .patch("/system/accounts/:accountId", ...route298.PATCH)
  .get("/system/accounts/:accountId/identities", ...route293.GET)
  .post("/system/accounts/:accountId/identities", ...route293.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route292.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route292.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route294.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route295.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route297.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route297.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route296.DELETE)
  .get("/system/applications", ...route302.GET)
  .post("/system/applications", ...route302.POST)
  .patch("/system/applications/:application", ...route301.PATCH)
  .get("/system/applications/:application/access", ...route300.GET)
  .post("/system/attachments", ...route307.POST)
  .post("/system/attachments/purge-unlinked", ...route306.POST)
  .get("/system/attachments/:attachmentId", ...route305.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route304.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route304.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route303.POST)
  .get("/system/audit-disclosure-policies", ...route308.GET)
  .post("/system/audit-disclosure-policies", ...route308.POST)
  .get("/system/audit-events", ...route310.GET)
  .get("/system/audit-events/:eventId", ...route309.GET)
  .post("/system/auth/password/reset", ...route311.POST)

const routePart34 = createRouteApp()
  .patch("/system/auth/password/reset", ...route311.PATCH)
  .get("/system/batch-jobs", ...route312.GET)
  .post("/system/bootstrap", ...route313.POST)
  .get("/system/connectors", ...route315.GET)
  .post("/system/connectors", ...route315.POST)
  .patch("/system/connectors/:connectorId", ...route314.PATCH)
  .get("/system/health", ...route316.GET)
  .post("/system/machine-sessions", ...route317.POST)
  .get("/system/notifications", ...route320.GET)
  .post("/system/notifications", ...route320.POST)
  .patch("/system/notifications", ...route320.PATCH)
  .get("/system/notifications/messages", ...route319.GET)
  .post("/system/notifications/messages", ...route319.POST)
  .get("/system/notifications/unread-count", ...route321.GET)
  .get("/system/notifications/:notification", ...route318.GET)
  .patch("/system/notifications/:notification", ...route318.PATCH)
  .delete("/system/notifications/:notification", ...route318.DELETE)
  .get("/system/operation-controls", ...route322.GET)
  .post("/system/passkey-recoveries", ...route323.POST)
  .get("/system/permission-definitions", ...route324.GET)
  .get("/system/principals", ...route328.GET)
  .post("/system/principals", ...route328.POST)
  .get("/system/principals/:principalId", ...route327.GET)
  .patch("/system/principals/:principalId", ...route327.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route326.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route326.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route325.DELETE)
  .get("/system/roles", ...route330.GET)
  .post("/system/roles", ...route330.POST)
  .get("/system/roles/:roleId", ...route329.GET)
  .patch("/system/roles/:roleId", ...route329.PATCH)
  .delete("/system/roles/:roleId", ...route329.DELETE)
  .post("/system/step-up-grants", ...route331.POST)
  .get("/talent/development", ...route333.GET)
  .post("/talent/development", ...route333.POST)
  .delete("/talent/development/:development", ...route332.DELETE)
  .get("/talent/meetings", ...route335.GET)
  .post("/talent/meetings", ...route335.POST)
  .delete("/talent/meetings/:meeting", ...route334.DELETE)
  .get("/talent/recognition", ...route337.GET)
  .post("/talent/recognition", ...route337.POST)
  .delete("/talent/recognition/:recognition", ...route336.DELETE)
  .get("/talent/recruitments/applications", ...route339.GET)
  .post("/talent/recruitments/applications", ...route339.POST)
  .get(
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    ...route338.GET,
  )
  .get("/talent/recruitments/erasures", ...route340.GET)
  .post("/talent/recruitments/erasures", ...route340.POST)
  .get("/talent/recruitments/postings", ...route341.GET)

const routePart35 = createRouteApp()
  .post("/talent/recruitments/postings", ...route341.POST)
  .get("/talent/responses", ...route343.GET)
  .post("/talent/responses", ...route343.POST)
  .delete("/talent/responses/:response", ...route342.DELETE)
  .get("/talent/reviews/cycles", ...route345.GET)
  .post("/talent/reviews/cycles", ...route345.POST)
  .get("/talent/reviews/cycles/:cycle", ...route344.GET)
  .get("/talent/reviews/sheets", ...route349.GET)
  .post("/talent/reviews/sheets", ...route349.POST)
  .get("/talent/reviews/sheets/:sheet", ...route348.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route346.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route347.GET)
  .get("/talent/surveys", ...route351.GET)
  .post("/talent/surveys", ...route351.POST)
  .delete("/talent/surveys/:survey", ...route350.DELETE)
  .get("/work/plans/phases", ...route354.GET)
  .post("/work/plans/phases", ...route354.POST)
  .delete("/work/plans/phases/:phase", ...route353.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route352.GET)
  .get("/work/plans/reports", ...route356.GET)
  .post("/work/plans/reports", ...route356.POST)
  .delete("/work/plans/reports/:report", ...route355.DELETE)
  .get("/work/projects", ...route359.GET)
  .post("/work/projects", ...route359.POST)
  .post("/work/projects/handovers", ...route358.POST)
  .delete("/work/projects/:record", ...route357.DELETE)
  .get("/work/routines/definitions", ...route362.GET)
  .post("/work/routines/definitions", ...route362.POST)
  .delete("/work/routines/definitions/:slug", ...route361.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route360.POST)
  .get("/work/routines/runs", ...route364.GET)
  .post("/work/routines/runs", ...route364.POST)
  .delete("/work/routines/runs/:run", ...route363.DELETE)
  .get("/work/tasks", ...route376.GET)
  .post("/work/tasks", ...route376.POST)
  .get("/work/tasks/:task", ...route375.GET)
  .delete("/work/tasks/:task", ...route375.DELETE)
  .post("/work/tasks/:task/accept", ...route365.POST)
  .post("/work/tasks/:task/approve", ...route366.POST)
  .post("/work/tasks/:task/cancel", ...route367.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route368.GET)
  .post("/work/tasks/:task/handovers", ...route371.POST)
  .post("/work/tasks/:task/handovers/accept", ...route369.POST)
  .post("/work/tasks/:task/handovers/decline", ...route370.POST)
  .get("/work/tasks/:task/history", ...route372.GET)
  .post("/work/tasks/:task/results", ...route373.POST)
  .post("/work/tasks/:task/return", ...route374.POST)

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
  .route("/", routePart35)
