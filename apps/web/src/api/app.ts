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
import * as route24 from "@/routes/accounting.payroll.results"
import * as route23 from "@/routes/accounting.payroll.results.totals"
import * as route25 from "@/routes/accounting.profitability.labor-rates"
import * as route26 from "@/routes/accounting.profitability.offerings"
import * as route27 from "@/routes/accounting.profitability.projects"
import * as route29 from "@/routes/accounting.revenue-schedules"
import * as route28 from "@/routes/accounting.revenue-schedules.totals"
import * as route30 from "@/routes/accounting.taxes.calculations"
import * as route31 from "@/routes/accounting.taxes.deductions"
import * as route32 from "@/routes/accounting.taxes.profiles"
import * as route33 from "@/routes/accounting.taxes.rules"
import * as route38 from "@/routes/app.collections"
import * as route34 from "@/routes/app.collections.exceptions"
import * as route35 from "@/routes/app.collections.grants"
import * as route36 from "@/routes/app.collections.inspect"
import * as route37 from "@/routes/app.collections.search"
import * as route40 from "@/routes/asset.bookings"
import * as route39 from "@/routes/asset.bookings.$booking"
import * as route42 from "@/routes/asset.equipment"
import * as route41 from "@/routes/asset.equipment.$equipment"
import * as route46 from "@/routes/asset.licenses"
import * as route43 from "@/routes/asset.licenses.$license"
import * as route45 from "@/routes/asset.licenses.assignments"
import * as route44 from "@/routes/asset.licenses.assignments.$assignment"
import * as route48 from "@/routes/asset.vehicles"
import * as route47 from "@/routes/asset.vehicles.$vehicle"
import * as route50 from "@/routes/attendance.leave"
import * as route49 from "@/routes/attendance.leave.grants"
import * as route51 from "@/routes/attendance.schedules"
import * as route52 from "@/routes/attendance.shifts"
import * as route53 from "@/routes/attendance.totals"
import * as route55 from "@/routes/catalog.offerings"
import * as route54 from "@/routes/catalog.offerings.$offering"
import * as route57 from "@/routes/catalog.price-lists"
import * as route56 from "@/routes/catalog.price-lists.$priceList"
import * as route61 from "@/routes/commerce.activities"
import * as route58 from "@/routes/commerce.activities.$activity"
import * as route59 from "@/routes/commerce.activities.counts"
import * as route60 from "@/routes/commerce.activities.summaries"
import * as route63 from "@/routes/commerce.contracts"
import * as route62 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route64 from "@/routes/commerce.inventory.availability"
import * as route65 from "@/routes/commerce.inventory.dispatches"
import * as route67 from "@/routes/commerce.inventory.items"
import * as route66 from "@/routes/commerce.inventory.items.$item"
import * as route69 from "@/routes/commerce.inventory.locations"
import * as route68 from "@/routes/commerce.inventory.locations.$location"
import * as route70 from "@/routes/commerce.inventory.movements"
import * as route71 from "@/routes/commerce.inventory.on-hand"
import * as route72 from "@/routes/commerce.inventory.stocktakes"
import * as route73 from "@/routes/commerce.inventory.valuation"
import * as route80 from "@/routes/commerce.opportunities"
import * as route74 from "@/routes/commerce.opportunities.$opportunity"
import * as route75 from "@/routes/commerce.opportunities.aggregate"
import * as route76 from "@/routes/commerce.opportunities.dashboard"
import * as route77 from "@/routes/commerce.opportunities.reports"
import * as route79 from "@/routes/commerce.opportunities.stages"
import * as route78 from "@/routes/commerce.opportunities.stages.$stage"
import * as route81 from "@/routes/commerce.orders"
import * as route82 from "@/routes/commerce.purchases"
import * as route83 from "@/routes/commerce.quotations"
import * as route85 from "@/routes/commerce.signatures"
import * as route84 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route90 from "@/routes/commerce.targets"
import * as route87 from "@/routes/commerce.targets.$target"
import * as route86 from "@/routes/commerce.targets.$target.outlook"
import * as route89 from "@/routes/commerce.targets.snapshots"
import * as route88 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route91 from "@/routes/company.account-directory"
import * as route92 from "@/routes/company.account-employee-links"
import * as route101 from "@/routes/company.application-requests"
import * as route97 from "@/routes/company.application-requests.$applicationRequest"
import * as route93 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route94 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route95 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route96 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route98 from "@/routes/company.application-requests.admin"
import * as route99 from "@/routes/company.application-requests.inbox"
import * as route100 from "@/routes/company.application-requests.me"
import * as route102 from "@/routes/company.application-requests.workflow-repairs"
import * as route105 from "@/routes/company.application-templates"
import * as route103 from "@/routes/company.application-templates.$code"
import * as route104 from "@/routes/company.application-templates.$code.workflow"
import * as route107 from "@/routes/company.approval-delegations"
import * as route106 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route108 from "@/routes/company.audit-event-exports"
import * as route110 from "@/routes/company.audit-events"
import * as route109 from "@/routes/company.audit-events.$eventId"
import * as route111 from "@/routes/company.authority-resolutions"
import * as route112 from "@/routes/company.bootstrap"
import * as route115 from "@/routes/company.calendars"
import * as route113 from "@/routes/company.calendars.$calendar"
import * as route114 from "@/routes/company.calendars.business-days"
import * as route116 from "@/routes/company.capabilities"
import * as route117 from "@/routes/company.changes"
import * as route118 from "@/routes/company.current-profile"
import * as route120 from "@/routes/company.dashboard"
import * as route119 from "@/routes/company.dashboard.management"
import * as route121 from "@/routes/company.definitions"
import * as route123 from "@/routes/company.employee-directory"
import * as route122 from "@/routes/company.employee-directory.$code"
import * as route124 from "@/routes/company.employee-lifecycle.$code.events"
import * as route125 from "@/routes/company.employee-lifecycle.$code.state"
import * as route126 from "@/routes/company.employee-lifecycle.offboarding"
import * as route127 from "@/routes/company.employee-registrations"
import * as route128 from "@/routes/company.employees"
import * as route129 from "@/routes/company.employment-start-corrections"
import * as route130 from "@/routes/company.employments"
import * as route131 from "@/routes/company.external-identity-imports"
import * as route132 from "@/routes/company.features"
import * as route133 from "@/routes/company.grade-assignment-history"
import * as route134 from "@/routes/company.inbox.counts"
import * as route135 from "@/routes/company.my-direct-reports"
import * as route136 from "@/routes/company.my-organization-units"
import * as route137 from "@/routes/company.my-profile"
import * as route138 from "@/routes/company.my-unit-access"
import * as route139 from "@/routes/company.notifications"
import * as route140 from "@/routes/company.officers"
import * as route141 from "@/routes/company.organization-changes"
import * as route142 from "@/routes/company.organization-profile"
import * as route143 from "@/routes/company.organization-snapshots"
import * as route144 from "@/routes/company.organization-tree"
import * as route147 from "@/routes/company.organization-units"
import * as route146 from "@/routes/company.organization-units.$code"
import * as route145 from "@/routes/company.organization-units.$code.members"
import * as route148 from "@/routes/company.people"
import * as route149 from "@/routes/company.person-external-accounts"
import * as route151 from "@/routes/company.personal-data-erasure-requests"
import * as route150 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route152 from "@/routes/company.personnel-action-events"
import * as route153 from "@/routes/company.personnel-action-executions"
import * as route154 from "@/routes/company.personnel-action-requests"
import * as route155 from "@/routes/company.personnel-actions"
import * as route156 from "@/routes/company.personnel-annotations"
import * as route157 from "@/routes/company.profile"
import * as route158 from "@/routes/company.reporting-lines.$employeeCode"
import * as route159 from "@/routes/company.resource-history.$type.$resource"
import * as route160 from "@/routes/company.unit-roles"
import * as route165 from "@/routes/company.units"
import * as route164 from "@/routes/company.units.$unit"
import * as route161 from "@/routes/company.units.$unit.members.$account"
import * as route162 from "@/routes/company.units.$unit.privacy"
import * as route163 from "@/routes/company.units.$unit.roles.$role"
import * as route166 from "@/routes/compliance.incident-deadlines"
import * as route172 from "@/routes/compliance.incidents"
import * as route171 from "@/routes/compliance.incidents.$incident"
import * as route167 from "@/routes/compliance.incidents.$incident.entries"
import * as route168 from "@/routes/compliance.incidents.$incident.judgments"
import * as route169 from "@/routes/compliance.incidents.$incident.reminders"
import * as route170 from "@/routes/compliance.incidents.$incident.reports"
import * as route173 from "@/routes/compliance.privacy-notices"
import * as route174 from "@/routes/compliance.privacy-provisions"
import * as route179 from "@/routes/compliance.privacy-requests"
import * as route175 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route176 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route177 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route178 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route180 from "@/routes/compliance.whistleblowing-access-events"
import * as route181 from "@/routes/compliance.whistleblowing-designations"
import * as route182 from "@/routes/compliance.whistleblowing-entries"
import * as route183 from "@/routes/compliance.whistleblowing-exclusions"
import * as route184 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route185 from "@/routes/compliance.whistleblowing-handlers"
import * as route186 from "@/routes/compliance.whistleblowing-notices"
import * as route187 from "@/routes/compliance.whistleblowing-report-contents"
import * as route188 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route189 from "@/routes/compliance.whistleblowing-reports"
import * as route190 from "@/routes/compliance.whistleblowing-submissions"
import * as route191 from "@/routes/compliance.whistleblowing-summaries"
import * as route197 from "@/routes/external.affiliations"
import * as route196 from "@/routes/external.affiliations.$affiliation"
import * as route193 from "@/routes/external.affiliations.$affiliation.notes"
import * as route192 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route195 from "@/routes/external.affiliations.$affiliation.roles"
import * as route194 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route199 from "@/routes/external.bank-accounts"
import * as route198 from "@/routes/external.bank-accounts.$bankAccount"
import * as route201 from "@/routes/external.contacts"
import * as route200 from "@/routes/external.contacts.$contact"
import * as route203 from "@/routes/external.counterparties"
import * as route202 from "@/routes/external.counterparties.$counterparty"
import * as route205 from "@/routes/external.credit-limits"
import * as route204 from "@/routes/external.credit-limits.effective"
import * as route215 from "@/routes/external.organizations"
import * as route211 from "@/routes/external.organizations.$organization"
import * as route206 from "@/routes/external.organizations.$organization.chart"
import * as route208 from "@/routes/external.organizations.$organization.departments"
import * as route207 from "@/routes/external.organizations.$organization.departments.$department"
import * as route210 from "@/routes/external.organizations.$organization.notes"
import * as route209 from "@/routes/external.organizations.$organization.notes.$note"
import * as route212 from "@/routes/external.organizations.registrations"
import * as route214 from "@/routes/external.organizations.relations"
import * as route213 from "@/routes/external.organizations.relations.$relation"
import * as route220 from "@/routes/external.people"
import * as route218 from "@/routes/external.people.$person"
import * as route217 from "@/routes/external.people.$person.notes"
import * as route216 from "@/routes/external.people.$person.notes.$note"
import * as route219 from "@/routes/external.people.registrations"
import * as route222 from "@/routes/external.screenings"
import * as route221 from "@/routes/external.screenings.$screening"
import * as route228 from "@/routes/goal.objectives"
import * as route223 from "@/routes/goal.objectives.$objective"
import * as route225 from "@/routes/goal.objectives.indicators"
import * as route224 from "@/routes/goal.objectives.indicators.$indicator"
import * as route227 from "@/routes/goal.objectives.measurements"
import * as route226 from "@/routes/goal.objectives.measurements.$measurement"
import * as route233 from "@/routes/governance.meetings"
import * as route232 from "@/routes/governance.meetings.$meeting"
import * as route229 from "@/routes/governance.meetings.$meeting.minutes"
import * as route230 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route231 from "@/routes/governance.meetings.$meeting.signatures"
import * as route238 from "@/routes/governance.regulations"
import * as route234 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route235 from "@/routes/governance.regulations.$regulation.events"
import * as route236 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route237 from "@/routes/governance.regulations.effective"
import * as route239 from "@/routes/governance.resolution-articles"
import * as route240 from "@/routes/governance.resolution-inspections"
import * as route241 from "@/routes/governance.shareholder-classes"
import * as route242 from "@/routes/governance.shareholder-inspections"
import * as route243 from "@/routes/governance.shareholder-movements"
import * as route244 from "@/routes/governance.shareholder-register"
import * as route247 from "@/routes/governance.shareholders"
import * as route246 from "@/routes/governance.shareholders.$shareholder"
import * as route245 from "@/routes/governance.shareholders.$shareholder.links"
import * as route250 from "@/routes/governance.written-resolutions"
import * as route249 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route248 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route254 from "@/routes/knowledge.announcements"
import * as route253 from "@/routes/knowledge.announcements.$announcement"
import * as route251 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route252 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route256 from "@/routes/knowledge.documents"
import * as route255 from "@/routes/knowledge.documents.$document"
import * as route260 from "@/routes/knowledge.files"
import * as route259 from "@/routes/knowledge.files.$file"
import * as route257 from "@/routes/knowledge.files.$file.links.$type.$record"
import * as route258 from "@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId"
import * as route266 from "@/routes/marketing.campaigns"
import * as route262 from "@/routes/marketing.campaigns.$campaign"
import * as route261 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route264 from "@/routes/marketing.campaigns.members"
import * as route263 from "@/routes/marketing.campaigns.members.additions"
import * as route265 from "@/routes/marketing.campaigns.summaries"
import * as route269 from "@/routes/marketing.leads"
import * as route268 from "@/routes/marketing.leads.$lead"
import * as route267 from "@/routes/marketing.leads.$lead.conversion"
import * as route271 from "@/routes/safety.accidents"
import * as route270 from "@/routes/safety.accidents.reports"
import * as route273 from "@/routes/safety.committees"
import * as route272 from "@/routes/safety.committees.meetings"
import * as route274 from "@/routes/safety.driving.activities"
import * as route275 from "@/routes/safety.driving.alcohol-checks"
import * as route276 from "@/routes/safety.driving.detectors"
import * as route277 from "@/routes/safety.driving.logs"
import * as route278 from "@/routes/safety.driving.maintenances"
import * as route279 from "@/routes/safety.driving.managers"
import * as route280 from "@/routes/safety.health.access-events"
import * as route281 from "@/routes/safety.health.designations"
import * as route283 from "@/routes/safety.health.records"
import * as route282 from "@/routes/safety.health.records.$record"
import * as route289 from "@/routes/support.feedback"
import * as route286 from "@/routes/support.feedback.$feedback"
import * as route284 from "@/routes/support.feedback.$feedback.changes"
import * as route285 from "@/routes/support.feedback.$feedback.replies"
import * as route288 from "@/routes/support.feedback.labels"
import * as route287 from "@/routes/support.feedback.labels.$label"
import * as route296 from "@/routes/support.inquiries"
import * as route290 from "@/routes/support.inquiries.$inquiry.entries"
import * as route291 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route292 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route293 from "@/routes/support.inquiries.$inquiry.links"
import * as route294 from "@/routes/support.inquiries.assignees"
import * as route295 from "@/routes/support.inquiries.disclosure"
import * as route304 from "@/routes/system.accounts"
import * as route303 from "@/routes/system.accounts.$accountId"
import * as route298 from "@/routes/system.accounts.$accountId.identities"
import * as route297 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route299 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route300 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route302 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route301 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route307 from "@/routes/system.applications"
import * as route306 from "@/routes/system.applications.$application"
import * as route305 from "@/routes/system.applications.$application.access"
import * as route312 from "@/routes/system.attachments"
import * as route310 from "@/routes/system.attachments.$attachmentId"
import * as route309 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route308 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route311 from "@/routes/system.attachments.purge-unlinked"
import * as route313 from "@/routes/system.audit-disclosure-policies"
import * as route315 from "@/routes/system.audit-events"
import * as route314 from "@/routes/system.audit-events.$eventId"
import * as route316 from "@/routes/system.auth.password.reset"
import * as route317 from "@/routes/system.batch-jobs"
import * as route318 from "@/routes/system.bootstrap"
import * as route320 from "@/routes/system.connectors"
import * as route319 from "@/routes/system.connectors.$connectorId"
import * as route321 from "@/routes/system.health"
import * as route322 from "@/routes/system.machine-sessions"
import * as route325 from "@/routes/system.notifications"
import * as route323 from "@/routes/system.notifications.$notification"
import * as route324 from "@/routes/system.notifications.messages"
import * as route326 from "@/routes/system.notifications.unread-count"
import * as route327 from "@/routes/system.operation-controls"
import * as route328 from "@/routes/system.passkey-recoveries"
import * as route329 from "@/routes/system.permission-definitions"
import * as route333 from "@/routes/system.principals"
import * as route332 from "@/routes/system.principals.$principalId"
import * as route331 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route330 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route335 from "@/routes/system.roles"
import * as route334 from "@/routes/system.roles.$roleId"
import * as route336 from "@/routes/system.step-up-grants"
import * as route338 from "@/routes/talent.development"
import * as route337 from "@/routes/talent.development.$development"
import * as route340 from "@/routes/talent.meetings"
import * as route339 from "@/routes/talent.meetings.$meeting"
import * as route342 from "@/routes/talent.recognition"
import * as route341 from "@/routes/talent.recognition.$recognition"
import * as route344 from "@/routes/talent.recruitments.applications"
import * as route343 from "@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId"
import * as route345 from "@/routes/talent.recruitments.erasures"
import * as route346 from "@/routes/talent.recruitments.postings"
import * as route348 from "@/routes/talent.responses"
import * as route347 from "@/routes/talent.responses.$response"
import * as route350 from "@/routes/talent.reviews.cycles"
import * as route349 from "@/routes/talent.reviews.cycles.$cycle"
import * as route354 from "@/routes/talent.reviews.sheets"
import * as route353 from "@/routes/talent.reviews.sheets.$sheet"
import * as route351 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route352 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route356 from "@/routes/talent.surveys"
import * as route355 from "@/routes/talent.surveys.$survey"
import * as route359 from "@/routes/work.plans.phases"
import * as route358 from "@/routes/work.plans.phases.$phase"
import * as route357 from "@/routes/work.plans.phases.$phase.impact"
import * as route361 from "@/routes/work.plans.reports"
import * as route360 from "@/routes/work.plans.reports.$report"
import * as route364 from "@/routes/work.projects"
import * as route362 from "@/routes/work.projects.$record"
import * as route363 from "@/routes/work.projects.handovers"
import * as route367 from "@/routes/work.routines.definitions"
import * as route366 from "@/routes/work.routines.definitions.$slug"
import * as route365 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route369 from "@/routes/work.routines.runs"
import * as route368 from "@/routes/work.routines.runs.$run"
import * as route381 from "@/routes/work.tasks"
import * as route380 from "@/routes/work.tasks.$task"
import * as route370 from "@/routes/work.tasks.$task.accept"
import * as route371 from "@/routes/work.tasks.$task.approve"
import * as route372 from "@/routes/work.tasks.$task.cancel"
import * as route373 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route376 from "@/routes/work.tasks.$task.handovers"
import * as route374 from "@/routes/work.tasks.$task.handovers.accept"
import * as route375 from "@/routes/work.tasks.$task.handovers.decline"
import * as route377 from "@/routes/work.tasks.$task.history"
import * as route378 from "@/routes/work.tasks.$task.results"
import * as route379 from "@/routes/work.tasks.$task.return"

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
  .get("/accounting/payroll/results", ...route24.GET)
  .post("/accounting/payroll/results", ...route24.POST)
  .get("/accounting/payroll/results/totals", ...route23.GET)
  .get("/accounting/profitability/labor-rates", ...route25.GET)
  .post("/accounting/profitability/labor-rates", ...route25.POST)
  .get("/accounting/profitability/offerings", ...route26.GET)
  .get("/accounting/profitability/projects", ...route27.GET)
  .get("/accounting/revenue-schedules", ...route29.GET)
  .post("/accounting/revenue-schedules", ...route29.POST)
  .get("/accounting/revenue-schedules/totals", ...route28.GET)
  .post("/accounting/taxes/calculations", ...route30.POST)
  .post("/accounting/taxes/deductions", ...route31.POST)
  .get("/accounting/taxes/profiles", ...route32.GET)
  .post("/accounting/taxes/profiles", ...route32.POST)

const routePart1 = createRouteApp()
  .get("/accounting/taxes/rules", ...route33.GET)
  .post("/app/collections", ...route38.POST)
  .post("/app/collections/exceptions", ...route34.POST)
  .post("/app/collections/grants", ...route35.POST)
  .post("/app/collections/inspect", ...route36.POST)
  .post("/app/collections/search", ...route37.POST)
  .get("/asset/bookings", ...route40.GET)
  .post("/asset/bookings", ...route40.POST)
  .delete("/asset/bookings/:booking", ...route39.DELETE)
  .get("/asset/equipment", ...route42.GET)
  .post("/asset/equipment", ...route42.POST)
  .delete("/asset/equipment/:equipment", ...route41.DELETE)
  .get("/asset/licenses", ...route46.GET)
  .post("/asset/licenses", ...route46.POST)
  .get("/asset/licenses/assignments", ...route45.GET)
  .post("/asset/licenses/assignments", ...route45.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route44.DELETE)
  .delete("/asset/licenses/:license", ...route43.DELETE)
  .get("/asset/vehicles", ...route48.GET)
  .post("/asset/vehicles", ...route48.POST)
  .delete("/asset/vehicles/:vehicle", ...route47.DELETE)
  .get("/attendance/leave", ...route50.GET)
  .post("/attendance/leave", ...route50.POST)
  .get("/attendance/leave/grants", ...route49.GET)
  .post("/attendance/leave/grants", ...route49.POST)
  .get("/attendance/schedules", ...route51.GET)
  .post("/attendance/schedules", ...route51.POST)
  .get("/attendance/shifts", ...route52.GET)
  .post("/attendance/shifts", ...route52.POST)
  .get("/attendance/totals", ...route53.GET)
  .get("/catalog/offerings", ...route55.GET)
  .post("/catalog/offerings", ...route55.POST)
  .delete("/catalog/offerings/:offering", ...route54.DELETE)
  .get("/catalog/price-lists", ...route57.GET)
  .post("/catalog/price-lists", ...route57.POST)
  .delete("/catalog/price-lists/:priceList", ...route56.DELETE)
  .get("/commerce/activities", ...route61.GET)
  .post("/commerce/activities", ...route61.POST)
  .get("/commerce/activities/counts", ...route59.GET)
  .get("/commerce/activities/summaries", ...route60.GET)
  .delete("/commerce/activities/:activity", ...route58.DELETE)
  .get("/commerce/contracts", ...route63.GET)
  .post("/commerce/contracts", ...route63.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route62.GET)
  .get("/commerce/inventory/availability", ...route64.GET)
  .get("/commerce/inventory/dispatches", ...route65.GET)
  .post("/commerce/inventory/dispatches", ...route65.POST)
  .get("/commerce/inventory/items", ...route67.GET)

const routePart2 = createRouteApp()
  .post("/commerce/inventory/items", ...route67.POST)
  .delete("/commerce/inventory/items/:item", ...route66.DELETE)
  .get("/commerce/inventory/locations", ...route69.GET)
  .post("/commerce/inventory/locations", ...route69.POST)
  .delete("/commerce/inventory/locations/:location", ...route68.DELETE)
  .get("/commerce/inventory/movements", ...route70.GET)
  .post("/commerce/inventory/movements", ...route70.POST)
  .get("/commerce/inventory/on-hand", ...route71.GET)
  .get("/commerce/inventory/stocktakes", ...route72.GET)
  .post("/commerce/inventory/stocktakes", ...route72.POST)
  .get("/commerce/inventory/valuation", ...route73.GET)
  .get("/commerce/opportunities", ...route80.GET)
  .post("/commerce/opportunities", ...route80.POST)
  .get("/commerce/opportunities/aggregate", ...route75.GET)
  .get("/commerce/opportunities/dashboard", ...route76.GET)
  .get("/commerce/opportunities/reports", ...route77.GET)
  .post("/commerce/opportunities/reports", ...route77.POST)
  .get("/commerce/opportunities/stages", ...route79.GET)
  .post("/commerce/opportunities/stages", ...route79.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route78.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route74.DELETE)
  .get("/commerce/orders", ...route81.GET)
  .post("/commerce/orders", ...route81.POST)
  .get("/commerce/purchases", ...route82.GET)
  .post("/commerce/purchases", ...route82.POST)
  .get("/commerce/quotations", ...route83.GET)
  .post("/commerce/quotations", ...route83.POST)
  .get("/commerce/signatures", ...route85.GET)
  .post("/commerce/signatures", ...route85.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route84.GET,
  )
  .get("/commerce/targets", ...route90.GET)
  .post("/commerce/targets", ...route90.POST)
  .get("/commerce/targets/snapshots", ...route89.GET)
  .post("/commerce/targets/snapshots", ...route89.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route88.DELETE)
  .delete("/commerce/targets/:target", ...route87.DELETE)
  .get("/commerce/targets/:target/outlook", ...route86.GET)
  .get("/company/account-directory", ...route91.GET)
  .get("/company/account-employee-links", ...route92.GET)
  .post("/company/account-employee-links", ...route92.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route101.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route101.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route98.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route99.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route100.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route102.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route97.GET,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route97.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route93.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route94.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route95.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route96.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route105.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route105.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route103.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route103.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route103.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route104.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route104.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route107.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route107.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route106.DELETE,
)

const routePart25 = createRouteApp()
  .post("/company/audit-event-exports", ...route108.POST)
  .get("/company/audit-events", ...route110.GET)
  .get("/company/audit-events/:eventId", ...route109.GET)
  .post("/company/authority-resolutions", ...route111.POST)
  .post("/company/bootstrap", ...route112.POST)
  .get("/company/calendars", ...route115.GET)
  .post("/company/calendars", ...route115.POST)
  .get("/company/calendars/business-days", ...route114.GET)
  .delete("/company/calendars/:calendar", ...route113.DELETE)
  .get("/company/capabilities", ...route116.GET)
  .get("/company/changes", ...route117.GET)
  .get("/company/current-profile", ...route118.GET)
  .get("/company/dashboard", ...route120.GET)
  .get("/company/dashboard/management", ...route119.GET)
  .get("/company/definitions", ...route121.GET)
  .post("/company/definitions", ...route121.POST)
  .get("/company/employee-directory", ...route123.GET)
  .get("/company/employee-directory/:code", ...route122.GET)
  .put("/company/employee-directory/:code", ...route122.PUT)
  .get("/company/employee-lifecycle/offboarding", ...route126.GET)
  .get("/company/employee-lifecycle/:code/events", ...route124.GET)
  .get("/company/employee-lifecycle/:code/state", ...route125.GET)
  .post("/company/employee-registrations", ...route127.POST)
  .get("/company/employees", ...route128.GET)
  .post("/company/employees", ...route128.POST)
  .get("/company/employment-start-corrections", ...route129.GET)
  .post("/company/employment-start-corrections", ...route129.POST)
  .get("/company/employments", ...route130.GET)
  .post("/company/employments", ...route130.POST)
  .post("/company/external-identity-imports", ...route131.POST)
  .get("/company/features", ...route132.GET)
  .get("/company/grade-assignment-history", ...route133.GET)
  .get("/company/inbox/counts", ...route134.GET)
  .get("/company/my-direct-reports", ...route135.GET)
  .get("/company/my-organization-units", ...route136.GET)
  .get("/company/my-profile", ...route137.GET)
  .put("/company/my-profile", ...route137.PUT)
  .get("/company/my-unit-access", ...route138.GET)
  .post("/company/notifications", ...route139.POST)
  .get("/company/officers", ...route140.GET)
  .post("/company/officers", ...route140.POST)
  .post("/company/organization-changes", ...route141.POST)
  .get("/company/organization-profile", ...route142.GET)
  .put("/company/organization-profile", ...route142.PUT)
  .get("/company/organization-snapshots", ...route143.GET)
  .get("/company/organization-tree", ...route144.GET)
  .get("/company/organization-units", ...route147.GET)
  .post("/company/organization-units", ...route147.POST)

const routePart26 = createRouteApp()
  .get("/company/organization-units/:code", ...route146.GET)
  .put("/company/organization-units/:code", ...route146.PUT)
  .delete("/company/organization-units/:code", ...route146.DELETE)
  .get("/company/organization-units/:code/members", ...route145.GET)
  .get("/company/people", ...route148.GET)
  .post("/company/people", ...route148.POST)
  .get("/company/person-external-accounts", ...route149.GET)
  .post("/company/person-external-accounts", ...route149.POST)
  .post("/company/personal-data-erasure-requests", ...route151.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route150.POST,
  )
  .get("/company/personnel-action-events", ...route152.GET)
  .post("/company/personnel-action-executions", ...route153.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route154.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route154.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route155.GET)
  .get("/company/personnel-annotations", ...route156.GET)
  .get("/company/profile", ...route157.GET)
  .post("/company/profile", ...route157.POST)
  .get("/company/reporting-lines/:employeeCode", ...route158.GET)
  .get("/company/resource-history/:type/:resource", ...route159.GET)
  .get("/company/unit-roles", ...route160.GET)
  .get("/company/units", ...route165.GET)
  .post("/company/units", ...route165.POST)
  .get("/company/units/:unit", ...route164.GET)
  .put("/company/units/:unit", ...route164.PUT)
  .put("/company/units/:unit/members/:account", ...route161.PUT)
  .delete("/company/units/:unit/members/:account", ...route161.DELETE)
  .put("/company/units/:unit/privacy", ...route162.PUT)
  .put("/company/units/:unit/roles/:role", ...route163.PUT)
  .delete("/company/units/:unit/roles/:role", ...route163.DELETE)
  .get("/compliance/incident-deadlines", ...route166.GET)
  .get("/compliance/incidents", ...route172.GET)
  .post("/compliance/incidents", ...route172.POST)
  .get("/compliance/incidents/:incident", ...route171.GET)
  .get("/compliance/incidents/:incident/entries", ...route167.GET)
  .post("/compliance/incidents/:incident/entries", ...route167.POST)
  .post("/compliance/incidents/:incident/judgments", ...route168.POST)
  .post("/compliance/incidents/:incident/reminders", ...route169.POST)
  .post("/compliance/incidents/:incident/reports", ...route170.POST)
  .get("/compliance/privacy-notices", ...route173.GET)
  .post("/compliance/privacy-notices", ...route173.POST)
  .get("/compliance/privacy-provisions", ...route174.GET)
  .post("/compliance/privacy-provisions", ...route174.POST)
  .get("/compliance/privacy-requests", ...route179.GET)
  .post("/compliance/privacy-requests", ...route179.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route175.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route175.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route176.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route177.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route178.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route178.POST)
  .get("/compliance/whistleblowing-access-events", ...route180.GET)
  .get("/compliance/whistleblowing-designations", ...route181.GET)
  .post("/compliance/whistleblowing-designations", ...route181.POST)
  .post("/compliance/whistleblowing-entries", ...route182.POST)
  .get("/compliance/whistleblowing-exclusions", ...route183.GET)
  .post("/compliance/whistleblowing-exclusions", ...route183.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route184.POST)
  .get("/compliance/whistleblowing-handlers", ...route185.GET)
  .get("/compliance/whistleblowing-notices", ...route186.GET)
  .post("/compliance/whistleblowing-notices", ...route186.POST)
  .get("/compliance/whistleblowing-report-contents", ...route187.GET)

const routePart30 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route188.POST)
  .get("/compliance/whistleblowing-reports", ...route189.GET)
  .post("/compliance/whistleblowing-submissions", ...route190.POST)
  .get("/compliance/whistleblowing-summaries", ...route191.GET)
  .get("/external/affiliations", ...route197.GET)
  .post("/external/affiliations", ...route197.POST)
  .delete("/external/affiliations/:affiliation", ...route196.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route193.GET)
  .post("/external/affiliations/:affiliation/notes", ...route193.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route192.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route195.GET)
  .post("/external/affiliations/:affiliation/roles", ...route195.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route194.DELETE)
  .get("/external/bank-accounts", ...route199.GET)
  .post("/external/bank-accounts", ...route199.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route198.DELETE)
  .get("/external/contacts", ...route201.GET)
  .post("/external/contacts", ...route201.POST)
  .delete("/external/contacts/:contact", ...route200.DELETE)
  .get("/external/counterparties", ...route203.GET)
  .post("/external/counterparties", ...route203.POST)
  .delete("/external/counterparties/:counterparty", ...route202.DELETE)
  .get("/external/credit-limits", ...route205.GET)
  .post("/external/credit-limits", ...route205.POST)
  .get("/external/credit-limits/effective", ...route204.GET)
  .get("/external/organizations", ...route215.GET)
  .post("/external/organizations", ...route215.POST)
  .post("/external/organizations/registrations", ...route212.POST)
  .get("/external/organizations/relations", ...route214.GET)
  .post("/external/organizations/relations", ...route214.POST)
  .delete("/external/organizations/relations/:relation", ...route213.DELETE)
  .delete("/external/organizations/:organization", ...route211.DELETE)
  .get("/external/organizations/:organization/chart", ...route206.GET)
  .get("/external/organizations/:organization/departments", ...route208.GET)
  .post("/external/organizations/:organization/departments", ...route208.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route207.DELETE)
  .get("/external/organizations/:organization/notes", ...route210.GET)
  .post("/external/organizations/:organization/notes", ...route210.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route209.DELETE)
  .get("/external/people", ...route220.GET)
  .post("/external/people", ...route220.POST)
  .post("/external/people/registrations", ...route219.POST)
  .delete("/external/people/:person", ...route218.DELETE)
  .get("/external/people/:person/notes", ...route217.GET)
  .post("/external/people/:person/notes", ...route217.POST)
  .delete("/external/people/:person/notes/:note", ...route216.DELETE)
  .get("/external/screenings", ...route222.GET)
  .post("/external/screenings", ...route222.POST)

const routePart31 = createRouteApp()
  .delete("/external/screenings/:screening", ...route221.DELETE)
  .get("/goal/objectives", ...route228.GET)
  .post("/goal/objectives", ...route228.POST)
  .get("/goal/objectives/indicators", ...route225.GET)
  .post("/goal/objectives/indicators", ...route225.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route224.DELETE)
  .get("/goal/objectives/measurements", ...route227.GET)
  .post("/goal/objectives/measurements", ...route227.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route226.DELETE)
  .delete("/goal/objectives/:objective", ...route223.DELETE)
  .get("/governance/meetings", ...route233.GET)
  .post("/governance/meetings", ...route233.POST)
  .get("/governance/meetings/:meeting", ...route232.GET)
  .post("/governance/meetings/:meeting/minutes", ...route229.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route230.POST)
  .post("/governance/meetings/:meeting/signatures", ...route231.POST)
  .get("/governance/regulations", ...route238.GET)
  .post("/governance/regulations", ...route238.POST)
  .get("/governance/regulations/effective", ...route237.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route234.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route234.POST)
  .get("/governance/regulations/:regulation/events", ...route235.GET)
  .post("/governance/regulations/:regulation/events", ...route235.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route236.GET,
  )
  .get("/governance/resolution-articles", ...route239.GET)
  .post("/governance/resolution-articles", ...route239.POST)
  .get("/governance/resolution-inspections", ...route240.GET)
  .post("/governance/resolution-inspections", ...route240.POST)
  .get("/governance/shareholder-classes", ...route241.GET)
  .post("/governance/shareholder-classes", ...route241.POST)
  .get("/governance/shareholder-inspections", ...route242.GET)
  .post("/governance/shareholder-inspections", ...route242.POST)
  .get("/governance/shareholder-movements", ...route243.GET)
  .post("/governance/shareholder-movements", ...route243.POST)
  .get("/governance/shareholder-register", ...route244.GET)
  .get("/governance/shareholders", ...route247.GET)
  .post("/governance/shareholders", ...route247.POST)
  .get("/governance/shareholders/:shareholder", ...route246.GET)
  .post("/governance/shareholders/:shareholder/links", ...route245.POST)
  .get("/governance/written-resolutions", ...route250.GET)
  .post("/governance/written-resolutions", ...route250.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route249.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route248.POST)
  .get("/knowledge/announcements", ...route254.GET)
  .post("/knowledge/announcements", ...route254.POST)
  .delete("/knowledge/announcements/:announcement", ...route253.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route251.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route251.POST)

const routePart32 = createRouteApp()
  .post("/knowledge/announcements/:announcement/reminders", ...route252.POST)
  .get("/knowledge/documents", ...route256.GET)
  .post("/knowledge/documents", ...route256.POST)
  .delete("/knowledge/documents/:document", ...route255.DELETE)
  .get("/knowledge/files", ...route260.GET)
  .post("/knowledge/files", ...route260.POST)
  .delete("/knowledge/files/:file", ...route259.DELETE)
  .put("/knowledge/files/:file/links/:type/:record", ...route257.PUT)
  .delete("/knowledge/files/:file/links/:type/:record", ...route257.DELETE)
  .get("/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", ...route258.GET)
  .get("/marketing/campaigns", ...route266.GET)
  .post("/marketing/campaigns", ...route266.POST)
  .get("/marketing/campaigns/members", ...route264.GET)
  .post("/marketing/campaigns/members", ...route264.POST)
  .post("/marketing/campaigns/members/additions", ...route263.POST)
  .get("/marketing/campaigns/summaries", ...route265.GET)
  .delete("/marketing/campaigns/:campaign", ...route262.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route261.DELETE)
  .get("/marketing/leads", ...route269.GET)
  .post("/marketing/leads", ...route269.POST)
  .delete("/marketing/leads/:lead", ...route268.DELETE)
  .post("/marketing/leads/:lead/conversion", ...route267.POST)
  .get("/safety/accidents", ...route271.GET)
  .post("/safety/accidents", ...route271.POST)
  .get("/safety/accidents/reports", ...route270.GET)
  .post("/safety/accidents/reports", ...route270.POST)
  .get("/safety/committees", ...route273.GET)
  .post("/safety/committees", ...route273.POST)
  .get("/safety/committees/meetings", ...route272.GET)
  .post("/safety/committees/meetings", ...route272.POST)
  .get("/safety/driving/activities", ...route274.GET)
  .post("/safety/driving/activities", ...route274.POST)
  .get("/safety/driving/alcohol-checks", ...route275.GET)
  .post("/safety/driving/alcohol-checks", ...route275.POST)
  .get("/safety/driving/detectors", ...route276.GET)
  .post("/safety/driving/detectors", ...route276.POST)
  .get("/safety/driving/logs", ...route277.GET)
  .post("/safety/driving/logs", ...route277.POST)
  .get("/safety/driving/maintenances", ...route278.GET)
  .post("/safety/driving/maintenances", ...route278.POST)
  .get("/safety/driving/managers", ...route279.GET)
  .post("/safety/driving/managers", ...route279.POST)
  .get("/safety/health/access-events", ...route280.GET)
  .get("/safety/health/designations", ...route281.GET)
  .post("/safety/health/designations", ...route281.POST)
  .get("/safety/health/records", ...route283.GET)
  .post("/safety/health/records", ...route283.POST)
  .get("/safety/health/records/:record", ...route282.GET)

const routePart33 = createRouteApp()
  .get("/support/feedback", ...route289.GET)
  .post("/support/feedback", ...route289.POST)
  .get("/support/feedback/labels", ...route288.GET)
  .post("/support/feedback/labels", ...route288.POST)
  .delete("/support/feedback/labels/:label", ...route287.DELETE)
  .delete("/support/feedback/:feedback", ...route286.DELETE)
  .post("/support/feedback/:feedback/changes", ...route284.POST)
  .get("/support/feedback/:feedback/replies", ...route285.GET)
  .post("/support/feedback/:feedback/replies", ...route285.POST)
  .get("/support/inquiries", ...route296.GET)
  .post("/support/inquiries", ...route296.POST)
  .get("/support/inquiries/assignees", ...route294.GET)
  .get("/support/inquiries/disclosure", ...route295.GET)
  .get("/support/inquiries/:inquiry/entries", ...route290.GET)
  .post("/support/inquiries/:inquiry/entries", ...route290.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route291.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route292.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route292.POST)
  .get("/support/inquiries/:inquiry/links", ...route293.GET)
  .post("/support/inquiries/:inquiry/links", ...route293.POST)
  .get("/system/accounts", ...route304.GET)
  .post("/system/accounts", ...route304.POST)
  .get("/system/accounts/:accountId", ...route303.GET)
  .patch("/system/accounts/:accountId", ...route303.PATCH)
  .get("/system/accounts/:accountId/identities", ...route298.GET)
  .post("/system/accounts/:accountId/identities", ...route298.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route297.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route297.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route299.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route300.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route302.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route302.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route301.DELETE)
  .get("/system/applications", ...route307.GET)
  .post("/system/applications", ...route307.POST)
  .patch("/system/applications/:application", ...route306.PATCH)
  .get("/system/applications/:application/access", ...route305.GET)
  .post("/system/attachments", ...route312.POST)
  .post("/system/attachments/purge-unlinked", ...route311.POST)
  .get("/system/attachments/:attachmentId", ...route310.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route309.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route309.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route308.POST)
  .get("/system/audit-disclosure-policies", ...route313.GET)
  .post("/system/audit-disclosure-policies", ...route313.POST)
  .get("/system/audit-events", ...route315.GET)
  .get("/system/audit-events/:eventId", ...route314.GET)
  .post("/system/auth/password/reset", ...route316.POST)

const routePart34 = createRouteApp()
  .patch("/system/auth/password/reset", ...route316.PATCH)
  .get("/system/batch-jobs", ...route317.GET)
  .post("/system/bootstrap", ...route318.POST)
  .get("/system/connectors", ...route320.GET)
  .post("/system/connectors", ...route320.POST)
  .patch("/system/connectors/:connectorId", ...route319.PATCH)
  .get("/system/health", ...route321.GET)
  .post("/system/machine-sessions", ...route322.POST)
  .get("/system/notifications", ...route325.GET)
  .post("/system/notifications", ...route325.POST)
  .patch("/system/notifications", ...route325.PATCH)
  .get("/system/notifications/messages", ...route324.GET)
  .post("/system/notifications/messages", ...route324.POST)
  .get("/system/notifications/unread-count", ...route326.GET)
  .get("/system/notifications/:notification", ...route323.GET)
  .patch("/system/notifications/:notification", ...route323.PATCH)
  .delete("/system/notifications/:notification", ...route323.DELETE)
  .get("/system/operation-controls", ...route327.GET)
  .post("/system/passkey-recoveries", ...route328.POST)
  .get("/system/permission-definitions", ...route329.GET)
  .get("/system/principals", ...route333.GET)
  .post("/system/principals", ...route333.POST)
  .get("/system/principals/:principalId", ...route332.GET)
  .patch("/system/principals/:principalId", ...route332.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route331.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route331.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route330.DELETE)
  .get("/system/roles", ...route335.GET)
  .post("/system/roles", ...route335.POST)
  .get("/system/roles/:roleId", ...route334.GET)
  .patch("/system/roles/:roleId", ...route334.PATCH)
  .delete("/system/roles/:roleId", ...route334.DELETE)
  .post("/system/step-up-grants", ...route336.POST)
  .get("/talent/development", ...route338.GET)
  .post("/talent/development", ...route338.POST)
  .delete("/talent/development/:development", ...route337.DELETE)
  .get("/talent/meetings", ...route340.GET)
  .post("/talent/meetings", ...route340.POST)
  .delete("/talent/meetings/:meeting", ...route339.DELETE)
  .get("/talent/recognition", ...route342.GET)
  .post("/talent/recognition", ...route342.POST)
  .delete("/talent/recognition/:recognition", ...route341.DELETE)
  .get("/talent/recruitments/applications", ...route344.GET)
  .post("/talent/recruitments/applications", ...route344.POST)
  .get(
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    ...route343.GET,
  )
  .get("/talent/recruitments/erasures", ...route345.GET)
  .post("/talent/recruitments/erasures", ...route345.POST)
  .get("/talent/recruitments/postings", ...route346.GET)

const routePart35 = createRouteApp()
  .post("/talent/recruitments/postings", ...route346.POST)
  .get("/talent/responses", ...route348.GET)
  .post("/talent/responses", ...route348.POST)
  .delete("/talent/responses/:response", ...route347.DELETE)
  .get("/talent/reviews/cycles", ...route350.GET)
  .post("/talent/reviews/cycles", ...route350.POST)
  .get("/talent/reviews/cycles/:cycle", ...route349.GET)
  .get("/talent/reviews/sheets", ...route354.GET)
  .post("/talent/reviews/sheets", ...route354.POST)
  .get("/talent/reviews/sheets/:sheet", ...route353.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route351.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route352.GET)
  .get("/talent/surveys", ...route356.GET)
  .post("/talent/surveys", ...route356.POST)
  .delete("/talent/surveys/:survey", ...route355.DELETE)
  .get("/work/plans/phases", ...route359.GET)
  .post("/work/plans/phases", ...route359.POST)
  .delete("/work/plans/phases/:phase", ...route358.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route357.GET)
  .get("/work/plans/reports", ...route361.GET)
  .post("/work/plans/reports", ...route361.POST)
  .delete("/work/plans/reports/:report", ...route360.DELETE)
  .get("/work/projects", ...route364.GET)
  .post("/work/projects", ...route364.POST)
  .post("/work/projects/handovers", ...route363.POST)
  .delete("/work/projects/:record", ...route362.DELETE)
  .get("/work/routines/definitions", ...route367.GET)
  .post("/work/routines/definitions", ...route367.POST)
  .delete("/work/routines/definitions/:slug", ...route366.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route365.POST)
  .get("/work/routines/runs", ...route369.GET)
  .post("/work/routines/runs", ...route369.POST)
  .delete("/work/routines/runs/:run", ...route368.DELETE)
  .get("/work/tasks", ...route381.GET)
  .post("/work/tasks", ...route381.POST)
  .get("/work/tasks/:task", ...route380.GET)
  .delete("/work/tasks/:task", ...route380.DELETE)
  .post("/work/tasks/:task/accept", ...route370.POST)
  .post("/work/tasks/:task/approve", ...route371.POST)
  .post("/work/tasks/:task/cancel", ...route372.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route373.GET)
  .post("/work/tasks/:task/handovers", ...route376.POST)
  .post("/work/tasks/:task/handovers/accept", ...route374.POST)
  .post("/work/tasks/:task/handovers/decline", ...route375.POST)
  .get("/work/tasks/:task/history", ...route377.GET)
  .post("/work/tasks/:task/results", ...route378.POST)
  .post("/work/tasks/:task/return", ...route379.POST)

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
