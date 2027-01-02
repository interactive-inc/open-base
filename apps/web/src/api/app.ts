// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { createAppBase } from "@/api/app-base"
import { createRouteApp } from "@/api/http/create-route-app"
import * as route0 from "@/routes/accounting.billing-plans"
import * as route3 from "@/routes/accounting.budgets"
import * as route1 from "@/routes/accounting.budgets.$budget"
import * as route2 from "@/routes/accounting.budgets.$budget.variance"
import * as route4 from "@/routes/accounting.cash.accounts"
import * as route5 from "@/routes/accounting.cash.balances"
import * as route6 from "@/routes/accounting.cash.forecast"
import * as route7 from "@/routes/accounting.cash.movements"
import * as route8 from "@/routes/accounting.cash.reconciliations"
import * as route10 from "@/routes/accounting.expenses"
import * as route9 from "@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId"
import * as route14 from "@/routes/accounting.fixed-assets"
import * as route11 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route12 from "@/routes/accounting.fixed-assets.property-tax"
import * as route13 from "@/routes/accounting.fixed-assets.runs"
import * as route18 from "@/routes/accounting.invoices"
import * as route15 from "@/routes/accounting.invoices.$invoice.revisions.$revision.approval-lines"
import * as route16 from "@/routes/accounting.invoices.payments"
import * as route17 from "@/routes/accounting.invoices.receivables"
import * as route19 from "@/routes/accounting.journals.accounts"
import * as route22 from "@/routes/accounting.journals.entries"
import * as route20 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.approval-lines"
import * as route21 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId"
import * as route23 from "@/routes/accounting.journals.ledgers"
import * as route24 from "@/routes/accounting.journals.periods"
import * as route25 from "@/routes/accounting.journals.trial-balances"
import * as route27 from "@/routes/accounting.payment-requests"
import * as route26 from "@/routes/accounting.payment-requests.$paymentRequest.revisions.$revision.evidence.$attachmentId"
import * as route29 from "@/routes/accounting.payroll.results"
import * as route28 from "@/routes/accounting.payroll.results.totals"
import * as route30 from "@/routes/accounting.profitability.labor-rates"
import * as route31 from "@/routes/accounting.profitability.offerings"
import * as route32 from "@/routes/accounting.profitability.projects"
import * as route34 from "@/routes/accounting.revenue-schedules"
import * as route33 from "@/routes/accounting.revenue-schedules.totals"
import * as route35 from "@/routes/accounting.taxes.calculations"
import * as route36 from "@/routes/accounting.taxes.deductions"
import * as route37 from "@/routes/accounting.taxes.profiles"
import * as route38 from "@/routes/accounting.taxes.rules"
import * as route43 from "@/routes/app.collections"
import * as route39 from "@/routes/app.collections.exceptions"
import * as route40 from "@/routes/app.collections.grants"
import * as route41 from "@/routes/app.collections.inspect"
import * as route42 from "@/routes/app.collections.search"
import * as route45 from "@/routes/asset.bookings"
import * as route44 from "@/routes/asset.bookings.$booking"
import * as route47 from "@/routes/asset.equipment"
import * as route46 from "@/routes/asset.equipment.$equipment"
import * as route51 from "@/routes/asset.licenses"
import * as route48 from "@/routes/asset.licenses.$license"
import * as route50 from "@/routes/asset.licenses.assignments"
import * as route49 from "@/routes/asset.licenses.assignments.$assignment"
import * as route53 from "@/routes/asset.vehicles"
import * as route52 from "@/routes/asset.vehicles.$vehicle"
import * as route55 from "@/routes/attendance.leave"
import * as route54 from "@/routes/attendance.leave.grants"
import * as route56 from "@/routes/attendance.schedules"
import * as route58 from "@/routes/attendance.shifts"
import * as route57 from "@/routes/attendance.shifts.notices"
import * as route59 from "@/routes/attendance.totals"
import * as route61 from "@/routes/catalog.offerings"
import * as route60 from "@/routes/catalog.offerings.$offering"
import * as route63 from "@/routes/catalog.price-lists"
import * as route62 from "@/routes/catalog.price-lists.$priceList"
import * as route67 from "@/routes/commerce.activities"
import * as route64 from "@/routes/commerce.activities.$activity"
import * as route65 from "@/routes/commerce.activities.counts"
import * as route66 from "@/routes/commerce.activities.summaries"
import * as route69 from "@/routes/commerce.contracts"
import * as route68 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route70 from "@/routes/commerce.inventory.availability"
import * as route71 from "@/routes/commerce.inventory.dispatches"
import * as route73 from "@/routes/commerce.inventory.items"
import * as route72 from "@/routes/commerce.inventory.items.$item"
import * as route75 from "@/routes/commerce.inventory.locations"
import * as route74 from "@/routes/commerce.inventory.locations.$location"
import * as route76 from "@/routes/commerce.inventory.movements"
import * as route77 from "@/routes/commerce.inventory.on-hand"
import * as route78 from "@/routes/commerce.inventory.stocktakes"
import * as route79 from "@/routes/commerce.inventory.valuation"
import * as route86 from "@/routes/commerce.opportunities"
import * as route80 from "@/routes/commerce.opportunities.$opportunity"
import * as route81 from "@/routes/commerce.opportunities.aggregate"
import * as route82 from "@/routes/commerce.opportunities.dashboard"
import * as route83 from "@/routes/commerce.opportunities.reports"
import * as route85 from "@/routes/commerce.opportunities.stages"
import * as route84 from "@/routes/commerce.opportunities.stages.$stage"
import * as route87 from "@/routes/commerce.orders"
import * as route88 from "@/routes/commerce.purchases"
import * as route89 from "@/routes/commerce.quotations"
import * as route91 from "@/routes/commerce.signatures"
import * as route90 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route96 from "@/routes/commerce.targets"
import * as route93 from "@/routes/commerce.targets.$target"
import * as route92 from "@/routes/commerce.targets.$target.outlook"
import * as route95 from "@/routes/commerce.targets.snapshots"
import * as route94 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route97 from "@/routes/company.account-directory"
import * as route98 from "@/routes/company.account-employee-links"
import * as route107 from "@/routes/company.application-requests"
import * as route103 from "@/routes/company.application-requests.$applicationRequest"
import * as route99 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route100 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route101 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route102 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route104 from "@/routes/company.application-requests.admin"
import * as route105 from "@/routes/company.application-requests.inbox"
import * as route106 from "@/routes/company.application-requests.me"
import * as route108 from "@/routes/company.application-requests.workflow-repairs"
import * as route111 from "@/routes/company.application-templates"
import * as route109 from "@/routes/company.application-templates.$code"
import * as route110 from "@/routes/company.application-templates.$code.workflow"
import * as route113 from "@/routes/company.approval-delegations"
import * as route112 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route114 from "@/routes/company.audit-event-exports"
import * as route116 from "@/routes/company.audit-events"
import * as route115 from "@/routes/company.audit-events.$eventId"
import * as route117 from "@/routes/company.authority-resolutions"
import * as route118 from "@/routes/company.bootstrap"
import * as route121 from "@/routes/company.calendars"
import * as route119 from "@/routes/company.calendars.$calendar"
import * as route120 from "@/routes/company.calendars.business-days"
import * as route122 from "@/routes/company.capabilities"
import * as route123 from "@/routes/company.changes"
import * as route124 from "@/routes/company.current-profile"
import * as route126 from "@/routes/company.dashboard"
import * as route125 from "@/routes/company.dashboard.management"
import * as route127 from "@/routes/company.definitions"
import * as route129 from "@/routes/company.employee-directory"
import * as route128 from "@/routes/company.employee-directory.$code"
import * as route130 from "@/routes/company.employee-lifecycle.$code.events"
import * as route131 from "@/routes/company.employee-lifecycle.$code.state"
import * as route132 from "@/routes/company.employee-lifecycle.offboarding"
import * as route133 from "@/routes/company.employee-registrations"
import * as route134 from "@/routes/company.employees"
import * as route135 from "@/routes/company.employment-start-corrections"
import * as route136 from "@/routes/company.employments"
import * as route137 from "@/routes/company.external-identity-imports"
import * as route138 from "@/routes/company.features"
import * as route139 from "@/routes/company.grade-assignment-history"
import * as route140 from "@/routes/company.inbox.counts"
import * as route141 from "@/routes/company.my-direct-reports"
import * as route142 from "@/routes/company.my-organization-units"
import * as route143 from "@/routes/company.my-profile"
import * as route144 from "@/routes/company.my-unit-access"
import * as route145 from "@/routes/company.notifications"
import * as route146 from "@/routes/company.officers"
import * as route147 from "@/routes/company.organization-changes"
import * as route148 from "@/routes/company.organization-profile"
import * as route149 from "@/routes/company.organization-snapshots"
import * as route150 from "@/routes/company.organization-tree"
import * as route153 from "@/routes/company.organization-units"
import * as route152 from "@/routes/company.organization-units.$code"
import * as route151 from "@/routes/company.organization-units.$code.members"
import * as route154 from "@/routes/company.people"
import * as route155 from "@/routes/company.person-external-accounts"
import * as route157 from "@/routes/company.personal-data-erasure-requests"
import * as route156 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route158 from "@/routes/company.personnel-action-events"
import * as route159 from "@/routes/company.personnel-action-executions"
import * as route160 from "@/routes/company.personnel-action-requests"
import * as route161 from "@/routes/company.personnel-actions"
import * as route162 from "@/routes/company.personnel-annotations"
import * as route163 from "@/routes/company.profile"
import * as route164 from "@/routes/company.reporting-lines.$employeeCode"
import * as route165 from "@/routes/company.resource-history.$type.$resource"
import * as route166 from "@/routes/company.unit-roles"
import * as route171 from "@/routes/company.units"
import * as route170 from "@/routes/company.units.$unit"
import * as route167 from "@/routes/company.units.$unit.members.$account"
import * as route168 from "@/routes/company.units.$unit.privacy"
import * as route169 from "@/routes/company.units.$unit.roles.$role"
import * as route172 from "@/routes/compliance.incident-deadlines"
import * as route178 from "@/routes/compliance.incidents"
import * as route177 from "@/routes/compliance.incidents.$incident"
import * as route173 from "@/routes/compliance.incidents.$incident.entries"
import * as route174 from "@/routes/compliance.incidents.$incident.judgments"
import * as route175 from "@/routes/compliance.incidents.$incident.reminders"
import * as route176 from "@/routes/compliance.incidents.$incident.reports"
import * as route179 from "@/routes/compliance.privacy-notices"
import * as route180 from "@/routes/compliance.privacy-provisions"
import * as route186 from "@/routes/compliance.privacy-requests"
import * as route181 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route182 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route183 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route184 from "@/routes/compliance.privacy-requests.$privacyRequest.health-erasures"
import * as route185 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route187 from "@/routes/compliance.whistleblowing-access-events"
import * as route188 from "@/routes/compliance.whistleblowing-designations"
import * as route189 from "@/routes/compliance.whistleblowing-entries"
import * as route190 from "@/routes/compliance.whistleblowing-exclusions"
import * as route191 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route192 from "@/routes/compliance.whistleblowing-handlers"
import * as route193 from "@/routes/compliance.whistleblowing-notices"
import * as route194 from "@/routes/compliance.whistleblowing-report-contents"
import * as route195 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route196 from "@/routes/compliance.whistleblowing-reports"
import * as route197 from "@/routes/compliance.whistleblowing-submissions"
import * as route198 from "@/routes/compliance.whistleblowing-summaries"
import * as route204 from "@/routes/external.affiliations"
import * as route203 from "@/routes/external.affiliations.$affiliation"
import * as route200 from "@/routes/external.affiliations.$affiliation.notes"
import * as route199 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route202 from "@/routes/external.affiliations.$affiliation.roles"
import * as route201 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route206 from "@/routes/external.bank-accounts"
import * as route205 from "@/routes/external.bank-accounts.$bankAccount"
import * as route208 from "@/routes/external.contacts"
import * as route207 from "@/routes/external.contacts.$contact"
import * as route210 from "@/routes/external.counterparties"
import * as route209 from "@/routes/external.counterparties.$counterparty"
import * as route212 from "@/routes/external.credit-limits"
import * as route211 from "@/routes/external.credit-limits.effective"
import * as route222 from "@/routes/external.organizations"
import * as route218 from "@/routes/external.organizations.$organization"
import * as route213 from "@/routes/external.organizations.$organization.chart"
import * as route215 from "@/routes/external.organizations.$organization.departments"
import * as route214 from "@/routes/external.organizations.$organization.departments.$department"
import * as route217 from "@/routes/external.organizations.$organization.notes"
import * as route216 from "@/routes/external.organizations.$organization.notes.$note"
import * as route219 from "@/routes/external.organizations.registrations"
import * as route221 from "@/routes/external.organizations.relations"
import * as route220 from "@/routes/external.organizations.relations.$relation"
import * as route227 from "@/routes/external.people"
import * as route225 from "@/routes/external.people.$person"
import * as route224 from "@/routes/external.people.$person.notes"
import * as route223 from "@/routes/external.people.$person.notes.$note"
import * as route226 from "@/routes/external.people.registrations"
import * as route229 from "@/routes/external.screenings"
import * as route228 from "@/routes/external.screenings.$screening"
import * as route235 from "@/routes/goal.objectives"
import * as route230 from "@/routes/goal.objectives.$objective"
import * as route232 from "@/routes/goal.objectives.indicators"
import * as route231 from "@/routes/goal.objectives.indicators.$indicator"
import * as route234 from "@/routes/goal.objectives.measurements"
import * as route233 from "@/routes/goal.objectives.measurements.$measurement"
import * as route241 from "@/routes/governance.meetings"
import * as route240 from "@/routes/governance.meetings.$meeting"
import * as route236 from "@/routes/governance.meetings.$meeting.minutes"
import * as route237 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route238 from "@/routes/governance.meetings.$meeting.revisions.$revision.documents.$attachmentId"
import * as route239 from "@/routes/governance.meetings.$meeting.signatures"
import * as route246 from "@/routes/governance.regulations"
import * as route242 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route243 from "@/routes/governance.regulations.$regulation.events"
import * as route244 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route245 from "@/routes/governance.regulations.effective"
import * as route247 from "@/routes/governance.resolution-articles"
import * as route248 from "@/routes/governance.resolution-inspections"
import * as route249 from "@/routes/governance.shareholder-classes"
import * as route250 from "@/routes/governance.shareholder-inspections"
import * as route251 from "@/routes/governance.shareholder-movements"
import * as route252 from "@/routes/governance.shareholder-register"
import * as route255 from "@/routes/governance.shareholders"
import * as route254 from "@/routes/governance.shareholders.$shareholder"
import * as route253 from "@/routes/governance.shareholders.$shareholder.links"
import * as route258 from "@/routes/governance.written-resolutions"
import * as route257 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route256 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route262 from "@/routes/knowledge.announcements"
import * as route261 from "@/routes/knowledge.announcements.$announcement"
import * as route259 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route260 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route264 from "@/routes/knowledge.documents"
import * as route263 from "@/routes/knowledge.documents.$document"
import * as route268 from "@/routes/knowledge.files"
import * as route267 from "@/routes/knowledge.files.$file"
import * as route265 from "@/routes/knowledge.files.$file.links.$type.$record"
import * as route266 from "@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId"
import * as route274 from "@/routes/marketing.campaigns"
import * as route270 from "@/routes/marketing.campaigns.$campaign"
import * as route269 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route272 from "@/routes/marketing.campaigns.members"
import * as route271 from "@/routes/marketing.campaigns.members.additions"
import * as route273 from "@/routes/marketing.campaigns.summaries"
import * as route277 from "@/routes/marketing.leads"
import * as route276 from "@/routes/marketing.leads.$lead"
import * as route275 from "@/routes/marketing.leads.$lead.conversion"
import * as route279 from "@/routes/safety.accidents"
import * as route278 from "@/routes/safety.accidents.reports"
import * as route281 from "@/routes/safety.committees"
import * as route280 from "@/routes/safety.committees.meetings"
import * as route282 from "@/routes/safety.driving.activities"
import * as route283 from "@/routes/safety.driving.alcohol-checks"
import * as route284 from "@/routes/safety.driving.detectors"
import * as route285 from "@/routes/safety.driving.logs"
import * as route286 from "@/routes/safety.driving.maintenances"
import * as route287 from "@/routes/safety.driving.managers"
import * as route288 from "@/routes/safety.health.access-events"
import * as route289 from "@/routes/safety.health.designations"
import * as route291 from "@/routes/safety.health.records"
import * as route290 from "@/routes/safety.health.records.$record"
import * as route297 from "@/routes/support.feedback"
import * as route294 from "@/routes/support.feedback.$feedback"
import * as route292 from "@/routes/support.feedback.$feedback.changes"
import * as route293 from "@/routes/support.feedback.$feedback.replies"
import * as route296 from "@/routes/support.feedback.labels"
import * as route295 from "@/routes/support.feedback.labels.$label"
import * as route304 from "@/routes/support.inquiries"
import * as route298 from "@/routes/support.inquiries.$inquiry.entries"
import * as route299 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route300 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route301 from "@/routes/support.inquiries.$inquiry.links"
import * as route302 from "@/routes/support.inquiries.assignees"
import * as route303 from "@/routes/support.inquiries.disclosure"
import * as route312 from "@/routes/system.accounts"
import * as route311 from "@/routes/system.accounts.$accountId"
import * as route306 from "@/routes/system.accounts.$accountId.identities"
import * as route305 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route307 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route308 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route310 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route309 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route315 from "@/routes/system.applications"
import * as route314 from "@/routes/system.applications.$application"
import * as route313 from "@/routes/system.applications.$application.access"
import * as route320 from "@/routes/system.attachments"
import * as route318 from "@/routes/system.attachments.$attachmentId"
import * as route317 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route316 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route319 from "@/routes/system.attachments.purge-unlinked"
import * as route321 from "@/routes/system.audit-disclosure-policies"
import * as route323 from "@/routes/system.audit-events"
import * as route322 from "@/routes/system.audit-events.$eventId"
import * as route324 from "@/routes/system.auth.password.reset"
import * as route325 from "@/routes/system.batch-jobs"
import * as route326 from "@/routes/system.bootstrap"
import * as route328 from "@/routes/system.connectors"
import * as route327 from "@/routes/system.connectors.$connectorId"
import * as route329 from "@/routes/system.health"
import * as route330 from "@/routes/system.machine-sessions"
import * as route333 from "@/routes/system.notifications"
import * as route331 from "@/routes/system.notifications.$notification"
import * as route332 from "@/routes/system.notifications.messages"
import * as route334 from "@/routes/system.notifications.unread-count"
import * as route335 from "@/routes/system.operation-controls"
import * as route336 from "@/routes/system.passkey-recoveries"
import * as route337 from "@/routes/system.permission-definitions"
import * as route341 from "@/routes/system.principals"
import * as route340 from "@/routes/system.principals.$principalId"
import * as route339 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route338 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route343 from "@/routes/system.roles"
import * as route342 from "@/routes/system.roles.$roleId"
import * as route344 from "@/routes/system.step-up-grants"
import * as route346 from "@/routes/talent.development"
import * as route345 from "@/routes/talent.development.$development"
import * as route348 from "@/routes/talent.meetings"
import * as route347 from "@/routes/talent.meetings.$meeting"
import * as route350 from "@/routes/talent.recognition"
import * as route349 from "@/routes/talent.recognition.$recognition"
import * as route352 from "@/routes/talent.recruitments.applications"
import * as route351 from "@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId"
import * as route353 from "@/routes/talent.recruitments.erasures"
import * as route354 from "@/routes/talent.recruitments.postings"
import * as route356 from "@/routes/talent.responses"
import * as route355 from "@/routes/talent.responses.$response"
import * as route358 from "@/routes/talent.reviews.cycles"
import * as route357 from "@/routes/talent.reviews.cycles.$cycle"
import * as route362 from "@/routes/talent.reviews.sheets"
import * as route361 from "@/routes/talent.reviews.sheets.$sheet"
import * as route359 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route360 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route364 from "@/routes/talent.surveys"
import * as route363 from "@/routes/talent.surveys.$survey"
import * as route367 from "@/routes/work.plans.phases"
import * as route366 from "@/routes/work.plans.phases.$phase"
import * as route365 from "@/routes/work.plans.phases.$phase.impact"
import * as route369 from "@/routes/work.plans.reports"
import * as route368 from "@/routes/work.plans.reports.$report"
import * as route372 from "@/routes/work.projects"
import * as route370 from "@/routes/work.projects.$record"
import * as route371 from "@/routes/work.projects.handovers"
import * as route375 from "@/routes/work.routines.definitions"
import * as route374 from "@/routes/work.routines.definitions.$slug"
import * as route373 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route376 from "@/routes/work.routines.heartbeats"
import * as route378 from "@/routes/work.routines.runs"
import * as route377 from "@/routes/work.routines.runs.$run"
import * as route379 from "@/routes/work.routines.statistics"
import * as route391 from "@/routes/work.tasks"
import * as route390 from "@/routes/work.tasks.$task"
import * as route380 from "@/routes/work.tasks.$task.accept"
import * as route381 from "@/routes/work.tasks.$task.approve"
import * as route382 from "@/routes/work.tasks.$task.cancel"
import * as route383 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route386 from "@/routes/work.tasks.$task.handovers"
import * as route384 from "@/routes/work.tasks.$task.handovers.accept"
import * as route385 from "@/routes/work.tasks.$task.handovers.decline"
import * as route387 from "@/routes/work.tasks.$task.history"
import * as route388 from "@/routes/work.tasks.$task.results"
import * as route389 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/billing-plans", ...route0.GET)
  .post("/accounting/billing-plans", ...route0.POST)
  .get("/accounting/budgets", ...route3.GET)
  .post("/accounting/budgets", ...route3.POST)
  .delete("/accounting/budgets/:budget", ...route1.DELETE)
  .get("/accounting/budgets/:budget/variance", ...route2.GET)
  .get("/accounting/cash/accounts", ...route4.GET)
  .post("/accounting/cash/accounts", ...route4.POST)
  .get("/accounting/cash/balances", ...route5.GET)
  .post("/accounting/cash/balances", ...route5.POST)
  .get("/accounting/cash/forecast", ...route6.GET)
  .get("/accounting/cash/movements", ...route7.GET)
  .post("/accounting/cash/movements", ...route7.POST)
  .get("/accounting/cash/reconciliations", ...route8.GET)
  .get("/accounting/expenses", ...route10.GET)
  .post("/accounting/expenses", ...route10.POST)
  .get("/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", ...route9.GET)
  .get("/accounting/fixed-assets", ...route14.GET)
  .post("/accounting/fixed-assets", ...route14.POST)
  .get("/accounting/fixed-assets/property-tax", ...route12.GET)
  .get("/accounting/fixed-assets/runs", ...route13.GET)
  .post("/accounting/fixed-assets/runs", ...route13.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route11.GET)
  .get("/accounting/invoices", ...route18.GET)
  .post("/accounting/invoices", ...route18.POST)
  .get("/accounting/invoices/payments", ...route16.GET)
  .post("/accounting/invoices/payments", ...route16.POST)
  .get("/accounting/invoices/receivables", ...route17.GET)
  .get("/accounting/invoices/:invoice/revisions/:revision/approval-lines", ...route15.GET)
  .get("/accounting/journals/accounts", ...route19.GET)
  .post("/accounting/journals/accounts", ...route19.POST)
  .get("/accounting/journals/entries", ...route22.GET)
  .post("/accounting/journals/entries", ...route22.POST)
  .get("/accounting/journals/entries/:entry/revisions/:revision/approval-lines", ...route20.GET)
  .get(
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    ...route21.GET,
  )
  .get("/accounting/journals/ledgers", ...route23.GET)
  .get("/accounting/journals/periods", ...route24.GET)
  .post("/accounting/journals/periods", ...route24.POST)
  .get("/accounting/journals/trial-balances", ...route25.GET)
  .get("/accounting/payment-requests", ...route27.GET)
  .post("/accounting/payment-requests", ...route27.POST)
  .get(
    "/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId",
    ...route26.GET,
  )
  .get("/accounting/payroll/results", ...route29.GET)
  .post("/accounting/payroll/results", ...route29.POST)
  .get("/accounting/payroll/results/totals", ...route28.GET)
  .get("/accounting/profitability/labor-rates", ...route30.GET)
  .post("/accounting/profitability/labor-rates", ...route30.POST)
  .get("/accounting/profitability/offerings", ...route31.GET)

const routePart1 = createRouteApp()
  .get("/accounting/profitability/projects", ...route32.GET)
  .get("/accounting/revenue-schedules", ...route34.GET)
  .post("/accounting/revenue-schedules", ...route34.POST)
  .get("/accounting/revenue-schedules/totals", ...route33.GET)
  .post("/accounting/taxes/calculations", ...route35.POST)
  .post("/accounting/taxes/deductions", ...route36.POST)
  .get("/accounting/taxes/profiles", ...route37.GET)
  .post("/accounting/taxes/profiles", ...route37.POST)
  .get("/accounting/taxes/rules", ...route38.GET)
  .post("/app/collections", ...route43.POST)
  .post("/app/collections/exceptions", ...route39.POST)
  .post("/app/collections/grants", ...route40.POST)
  .post("/app/collections/inspect", ...route41.POST)
  .post("/app/collections/search", ...route42.POST)
  .get("/asset/bookings", ...route45.GET)
  .post("/asset/bookings", ...route45.POST)
  .delete("/asset/bookings/:booking", ...route44.DELETE)
  .get("/asset/equipment", ...route47.GET)
  .post("/asset/equipment", ...route47.POST)
  .delete("/asset/equipment/:equipment", ...route46.DELETE)
  .get("/asset/licenses", ...route51.GET)
  .post("/asset/licenses", ...route51.POST)
  .get("/asset/licenses/assignments", ...route50.GET)
  .post("/asset/licenses/assignments", ...route50.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route49.DELETE)
  .delete("/asset/licenses/:license", ...route48.DELETE)
  .get("/asset/vehicles", ...route53.GET)
  .post("/asset/vehicles", ...route53.POST)
  .delete("/asset/vehicles/:vehicle", ...route52.DELETE)
  .get("/attendance/leave", ...route55.GET)
  .post("/attendance/leave", ...route55.POST)
  .get("/attendance/leave/grants", ...route54.GET)
  .post("/attendance/leave/grants", ...route54.POST)
  .get("/attendance/schedules", ...route56.GET)
  .post("/attendance/schedules", ...route56.POST)
  .get("/attendance/shifts", ...route58.GET)
  .post("/attendance/shifts", ...route58.POST)
  .get("/attendance/shifts/notices", ...route57.GET)
  .post("/attendance/shifts/notices", ...route57.POST)
  .get("/attendance/totals", ...route59.GET)
  .get("/catalog/offerings", ...route61.GET)
  .post("/catalog/offerings", ...route61.POST)
  .delete("/catalog/offerings/:offering", ...route60.DELETE)
  .get("/catalog/price-lists", ...route63.GET)
  .post("/catalog/price-lists", ...route63.POST)
  .delete("/catalog/price-lists/:priceList", ...route62.DELETE)
  .get("/commerce/activities", ...route67.GET)
  .post("/commerce/activities", ...route67.POST)

const routePart2 = createRouteApp()
  .get("/commerce/activities/counts", ...route65.GET)
  .get("/commerce/activities/summaries", ...route66.GET)
  .delete("/commerce/activities/:activity", ...route64.DELETE)
  .get("/commerce/contracts", ...route69.GET)
  .post("/commerce/contracts", ...route69.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route68.GET)
  .get("/commerce/inventory/availability", ...route70.GET)
  .get("/commerce/inventory/dispatches", ...route71.GET)
  .post("/commerce/inventory/dispatches", ...route71.POST)
  .get("/commerce/inventory/items", ...route73.GET)
  .post("/commerce/inventory/items", ...route73.POST)
  .delete("/commerce/inventory/items/:item", ...route72.DELETE)
  .get("/commerce/inventory/locations", ...route75.GET)
  .post("/commerce/inventory/locations", ...route75.POST)
  .delete("/commerce/inventory/locations/:location", ...route74.DELETE)
  .get("/commerce/inventory/movements", ...route76.GET)
  .post("/commerce/inventory/movements", ...route76.POST)
  .get("/commerce/inventory/on-hand", ...route77.GET)
  .get("/commerce/inventory/stocktakes", ...route78.GET)
  .post("/commerce/inventory/stocktakes", ...route78.POST)
  .get("/commerce/inventory/valuation", ...route79.GET)
  .get("/commerce/opportunities", ...route86.GET)
  .post("/commerce/opportunities", ...route86.POST)
  .get("/commerce/opportunities/aggregate", ...route81.GET)
  .get("/commerce/opportunities/dashboard", ...route82.GET)
  .get("/commerce/opportunities/reports", ...route83.GET)
  .post("/commerce/opportunities/reports", ...route83.POST)
  .get("/commerce/opportunities/stages", ...route85.GET)
  .post("/commerce/opportunities/stages", ...route85.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route84.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route80.DELETE)
  .get("/commerce/orders", ...route87.GET)
  .post("/commerce/orders", ...route87.POST)
  .get("/commerce/purchases", ...route88.GET)
  .post("/commerce/purchases", ...route88.POST)
  .get("/commerce/quotations", ...route89.GET)
  .post("/commerce/quotations", ...route89.POST)
  .get("/commerce/signatures", ...route91.GET)
  .post("/commerce/signatures", ...route91.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route90.GET,
  )
  .get("/commerce/targets", ...route96.GET)
  .post("/commerce/targets", ...route96.POST)
  .get("/commerce/targets/snapshots", ...route95.GET)
  .post("/commerce/targets/snapshots", ...route95.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route94.DELETE)
  .delete("/commerce/targets/:target", ...route93.DELETE)
  .get("/commerce/targets/:target/outlook", ...route92.GET)
  .get("/company/account-directory", ...route97.GET)

const routePart3 = createRouteApp()
  .get("/company/account-employee-links", ...route98.GET)
  .post("/company/account-employee-links", ...route98.POST)

const routePart4 = createRouteApp().get("/company/application-requests", ...route107.GET)

const routePart5 = createRouteApp().post("/company/application-requests", ...route107.POST)

const routePart6 = createRouteApp().get("/company/application-requests/admin", ...route104.GET)

const routePart7 = createRouteApp().get("/company/application-requests/inbox", ...route105.GET)

const routePart8 = createRouteApp().get("/company/application-requests/me", ...route106.GET)

const routePart9 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route108.GET,
)

const routePart10 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route103.GET,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route103.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route99.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route100.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route101.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route102.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route111.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route111.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route109.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route109.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route109.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route110.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route110.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route113.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route113.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route112.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route114.POST)
  .get("/company/audit-events", ...route116.GET)
  .get("/company/audit-events/:eventId", ...route115.GET)
  .post("/company/authority-resolutions", ...route117.POST)
  .post("/company/bootstrap", ...route118.POST)
  .get("/company/calendars", ...route121.GET)
  .post("/company/calendars", ...route121.POST)
  .get("/company/calendars/business-days", ...route120.GET)
  .delete("/company/calendars/:calendar", ...route119.DELETE)
  .get("/company/capabilities", ...route122.GET)
  .get("/company/changes", ...route123.GET)
  .get("/company/current-profile", ...route124.GET)
  .get("/company/dashboard", ...route126.GET)
  .get("/company/dashboard/management", ...route125.GET)
  .get("/company/definitions", ...route127.GET)
  .post("/company/definitions", ...route127.POST)
  .get("/company/employee-directory", ...route129.GET)
  .get("/company/employee-directory/:code", ...route128.GET)
  .put("/company/employee-directory/:code", ...route128.PUT)
  .get("/company/employee-lifecycle/offboarding", ...route132.GET)
  .post("/company/employee-lifecycle/offboarding", ...route132.POST)
  .get("/company/employee-lifecycle/:code/events", ...route130.GET)
  .get("/company/employee-lifecycle/:code/state", ...route131.GET)
  .post("/company/employee-registrations", ...route133.POST)
  .get("/company/employees", ...route134.GET)
  .post("/company/employees", ...route134.POST)
  .get("/company/employment-start-corrections", ...route135.GET)
  .post("/company/employment-start-corrections", ...route135.POST)
  .get("/company/employments", ...route136.GET)
  .post("/company/employments", ...route136.POST)
  .post("/company/external-identity-imports", ...route137.POST)
  .get("/company/features", ...route138.GET)
  .get("/company/grade-assignment-history", ...route139.GET)
  .get("/company/inbox/counts", ...route140.GET)
  .get("/company/my-direct-reports", ...route141.GET)
  .get("/company/my-organization-units", ...route142.GET)
  .get("/company/my-profile", ...route143.GET)
  .put("/company/my-profile", ...route143.PUT)
  .get("/company/my-unit-access", ...route144.GET)
  .post("/company/notifications", ...route145.POST)
  .get("/company/officers", ...route146.GET)
  .post("/company/officers", ...route146.POST)
  .post("/company/organization-changes", ...route147.POST)
  .get("/company/organization-profile", ...route148.GET)
  .put("/company/organization-profile", ...route148.PUT)
  .get("/company/organization-snapshots", ...route149.GET)
  .get("/company/organization-tree", ...route150.GET)
  .get("/company/organization-units", ...route153.GET)

const routePart27 = createRouteApp()
  .post("/company/organization-units", ...route153.POST)
  .get("/company/organization-units/:code", ...route152.GET)
  .put("/company/organization-units/:code", ...route152.PUT)
  .delete("/company/organization-units/:code", ...route152.DELETE)
  .get("/company/organization-units/:code/members", ...route151.GET)
  .get("/company/people", ...route154.GET)
  .post("/company/people", ...route154.POST)
  .get("/company/person-external-accounts", ...route155.GET)
  .post("/company/person-external-accounts", ...route155.POST)
  .post("/company/personal-data-erasure-requests", ...route157.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route156.POST,
  )
  .get("/company/personnel-action-events", ...route158.GET)
  .post("/company/personnel-action-executions", ...route159.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route160.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route160.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route161.GET)
  .get("/company/personnel-annotations", ...route162.GET)
  .get("/company/profile", ...route163.GET)
  .post("/company/profile", ...route163.POST)
  .get("/company/reporting-lines/:employeeCode", ...route164.GET)
  .get("/company/resource-history/:type/:resource", ...route165.GET)
  .get("/company/unit-roles", ...route166.GET)
  .get("/company/units", ...route171.GET)
  .post("/company/units", ...route171.POST)
  .get("/company/units/:unit", ...route170.GET)
  .put("/company/units/:unit", ...route170.PUT)
  .put("/company/units/:unit/members/:account", ...route167.PUT)
  .delete("/company/units/:unit/members/:account", ...route167.DELETE)
  .put("/company/units/:unit/privacy", ...route168.PUT)
  .put("/company/units/:unit/roles/:role", ...route169.PUT)
  .delete("/company/units/:unit/roles/:role", ...route169.DELETE)
  .get("/compliance/incident-deadlines", ...route172.GET)
  .get("/compliance/incidents", ...route178.GET)
  .post("/compliance/incidents", ...route178.POST)
  .get("/compliance/incidents/:incident", ...route177.GET)
  .get("/compliance/incidents/:incident/entries", ...route173.GET)
  .post("/compliance/incidents/:incident/entries", ...route173.POST)
  .post("/compliance/incidents/:incident/judgments", ...route174.POST)
  .post("/compliance/incidents/:incident/reminders", ...route175.POST)
  .post("/compliance/incidents/:incident/reports", ...route176.POST)
  .get("/compliance/privacy-notices", ...route179.GET)
  .post("/compliance/privacy-notices", ...route179.POST)
  .get("/compliance/privacy-provisions", ...route180.GET)
  .post("/compliance/privacy-provisions", ...route180.POST)
  .get("/compliance/privacy-requests", ...route186.GET)
  .post("/compliance/privacy-requests", ...route186.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route181.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route181.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route182.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route183.POST)
  .post("/compliance/privacy-requests/:privacyRequest/health-erasures", ...route184.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route185.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route185.POST)
  .get("/compliance/whistleblowing-access-events", ...route187.GET)
  .get("/compliance/whistleblowing-designations", ...route188.GET)
  .post("/compliance/whistleblowing-designations", ...route188.POST)
  .post("/compliance/whistleblowing-entries", ...route189.POST)
  .get("/compliance/whistleblowing-exclusions", ...route190.GET)
  .post("/compliance/whistleblowing-exclusions", ...route190.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route191.POST)
  .get("/compliance/whistleblowing-handlers", ...route192.GET)
  .get("/compliance/whistleblowing-notices", ...route193.GET)
  .post("/compliance/whistleblowing-notices", ...route193.POST)

const routePart31 = createRouteApp()
  .get("/compliance/whistleblowing-report-contents", ...route194.GET)
  .post("/compliance/whistleblowing-report-revisions", ...route195.POST)
  .get("/compliance/whistleblowing-reports", ...route196.GET)
  .post("/compliance/whistleblowing-submissions", ...route197.POST)
  .get("/compliance/whistleblowing-summaries", ...route198.GET)
  .get("/external/affiliations", ...route204.GET)
  .post("/external/affiliations", ...route204.POST)
  .delete("/external/affiliations/:affiliation", ...route203.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route200.GET)
  .post("/external/affiliations/:affiliation/notes", ...route200.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route199.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route202.GET)
  .post("/external/affiliations/:affiliation/roles", ...route202.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route201.DELETE)
  .get("/external/bank-accounts", ...route206.GET)
  .post("/external/bank-accounts", ...route206.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route205.DELETE)
  .get("/external/contacts", ...route208.GET)
  .post("/external/contacts", ...route208.POST)
  .delete("/external/contacts/:contact", ...route207.DELETE)
  .get("/external/counterparties", ...route210.GET)
  .post("/external/counterparties", ...route210.POST)
  .delete("/external/counterparties/:counterparty", ...route209.DELETE)
  .get("/external/credit-limits", ...route212.GET)
  .post("/external/credit-limits", ...route212.POST)
  .get("/external/credit-limits/effective", ...route211.GET)
  .get("/external/organizations", ...route222.GET)
  .post("/external/organizations", ...route222.POST)
  .post("/external/organizations/registrations", ...route219.POST)
  .get("/external/organizations/relations", ...route221.GET)
  .post("/external/organizations/relations", ...route221.POST)
  .delete("/external/organizations/relations/:relation", ...route220.DELETE)
  .delete("/external/organizations/:organization", ...route218.DELETE)
  .get("/external/organizations/:organization/chart", ...route213.GET)
  .get("/external/organizations/:organization/departments", ...route215.GET)
  .post("/external/organizations/:organization/departments", ...route215.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route214.DELETE)
  .get("/external/organizations/:organization/notes", ...route217.GET)
  .post("/external/organizations/:organization/notes", ...route217.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route216.DELETE)
  .get("/external/people", ...route227.GET)
  .post("/external/people", ...route227.POST)
  .post("/external/people/registrations", ...route226.POST)
  .delete("/external/people/:person", ...route225.DELETE)
  .get("/external/people/:person/notes", ...route224.GET)
  .post("/external/people/:person/notes", ...route224.POST)
  .delete("/external/people/:person/notes/:note", ...route223.DELETE)
  .get("/external/screenings", ...route229.GET)

const routePart32 = createRouteApp()
  .post("/external/screenings", ...route229.POST)
  .delete("/external/screenings/:screening", ...route228.DELETE)
  .get("/goal/objectives", ...route235.GET)
  .post("/goal/objectives", ...route235.POST)
  .get("/goal/objectives/indicators", ...route232.GET)
  .post("/goal/objectives/indicators", ...route232.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route231.DELETE)
  .get("/goal/objectives/measurements", ...route234.GET)
  .post("/goal/objectives/measurements", ...route234.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route233.DELETE)
  .delete("/goal/objectives/:objective", ...route230.DELETE)
  .get("/governance/meetings", ...route241.GET)
  .post("/governance/meetings", ...route241.POST)
  .get("/governance/meetings/:meeting", ...route240.GET)
  .post("/governance/meetings/:meeting/minutes", ...route236.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route237.POST)
  .get("/governance/meetings/:meeting/revisions/:revision/documents/:attachmentId", ...route238.GET)
  .post("/governance/meetings/:meeting/signatures", ...route239.POST)
  .get("/governance/regulations", ...route246.GET)
  .post("/governance/regulations", ...route246.POST)
  .get("/governance/regulations/effective", ...route245.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route242.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route242.POST)
  .get("/governance/regulations/:regulation/events", ...route243.GET)
  .post("/governance/regulations/:regulation/events", ...route243.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route244.GET,
  )
  .get("/governance/resolution-articles", ...route247.GET)
  .post("/governance/resolution-articles", ...route247.POST)
  .get("/governance/resolution-inspections", ...route248.GET)
  .post("/governance/resolution-inspections", ...route248.POST)
  .get("/governance/shareholder-classes", ...route249.GET)
  .post("/governance/shareholder-classes", ...route249.POST)
  .get("/governance/shareholder-inspections", ...route250.GET)
  .post("/governance/shareholder-inspections", ...route250.POST)
  .get("/governance/shareholder-movements", ...route251.GET)
  .post("/governance/shareholder-movements", ...route251.POST)
  .get("/governance/shareholder-register", ...route252.GET)
  .get("/governance/shareholders", ...route255.GET)
  .post("/governance/shareholders", ...route255.POST)
  .get("/governance/shareholders/:shareholder", ...route254.GET)
  .post("/governance/shareholders/:shareholder/links", ...route253.POST)
  .get("/governance/written-resolutions", ...route258.GET)
  .post("/governance/written-resolutions", ...route258.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route257.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route256.POST)
  .get("/knowledge/announcements", ...route262.GET)
  .post("/knowledge/announcements", ...route262.POST)
  .delete("/knowledge/announcements/:announcement", ...route261.DELETE)

const routePart33 = createRouteApp()
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route259.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route259.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route260.POST)
  .get("/knowledge/documents", ...route264.GET)
  .post("/knowledge/documents", ...route264.POST)
  .delete("/knowledge/documents/:document", ...route263.DELETE)
  .get("/knowledge/files", ...route268.GET)
  .post("/knowledge/files", ...route268.POST)
  .delete("/knowledge/files/:file", ...route267.DELETE)
  .put("/knowledge/files/:file/links/:type/:record", ...route265.PUT)
  .delete("/knowledge/files/:file/links/:type/:record", ...route265.DELETE)
  .get("/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", ...route266.GET)
  .get("/marketing/campaigns", ...route274.GET)
  .post("/marketing/campaigns", ...route274.POST)
  .get("/marketing/campaigns/members", ...route272.GET)
  .post("/marketing/campaigns/members", ...route272.POST)
  .post("/marketing/campaigns/members/additions", ...route271.POST)
  .get("/marketing/campaigns/summaries", ...route273.GET)
  .delete("/marketing/campaigns/:campaign", ...route270.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route269.DELETE)
  .get("/marketing/leads", ...route277.GET)
  .post("/marketing/leads", ...route277.POST)
  .delete("/marketing/leads/:lead", ...route276.DELETE)
  .post("/marketing/leads/:lead/conversion", ...route275.POST)
  .get("/safety/accidents", ...route279.GET)
  .post("/safety/accidents", ...route279.POST)
  .get("/safety/accidents/reports", ...route278.GET)
  .post("/safety/accidents/reports", ...route278.POST)
  .get("/safety/committees", ...route281.GET)
  .post("/safety/committees", ...route281.POST)
  .get("/safety/committees/meetings", ...route280.GET)
  .post("/safety/committees/meetings", ...route280.POST)
  .get("/safety/driving/activities", ...route282.GET)
  .post("/safety/driving/activities", ...route282.POST)
  .get("/safety/driving/alcohol-checks", ...route283.GET)
  .post("/safety/driving/alcohol-checks", ...route283.POST)
  .get("/safety/driving/detectors", ...route284.GET)
  .post("/safety/driving/detectors", ...route284.POST)
  .get("/safety/driving/logs", ...route285.GET)
  .post("/safety/driving/logs", ...route285.POST)
  .get("/safety/driving/maintenances", ...route286.GET)
  .post("/safety/driving/maintenances", ...route286.POST)
  .get("/safety/driving/managers", ...route287.GET)
  .post("/safety/driving/managers", ...route287.POST)
  .get("/safety/health/access-events", ...route288.GET)
  .get("/safety/health/designations", ...route289.GET)
  .post("/safety/health/designations", ...route289.POST)
  .get("/safety/health/records", ...route291.GET)

const routePart34 = createRouteApp()
  .post("/safety/health/records", ...route291.POST)
  .get("/safety/health/records/:record", ...route290.GET)
  .get("/support/feedback", ...route297.GET)
  .post("/support/feedback", ...route297.POST)
  .get("/support/feedback/labels", ...route296.GET)
  .post("/support/feedback/labels", ...route296.POST)
  .delete("/support/feedback/labels/:label", ...route295.DELETE)
  .delete("/support/feedback/:feedback", ...route294.DELETE)
  .post("/support/feedback/:feedback/changes", ...route292.POST)
  .get("/support/feedback/:feedback/replies", ...route293.GET)
  .post("/support/feedback/:feedback/replies", ...route293.POST)
  .get("/support/inquiries", ...route304.GET)
  .post("/support/inquiries", ...route304.POST)
  .get("/support/inquiries/assignees", ...route302.GET)
  .get("/support/inquiries/disclosure", ...route303.GET)
  .get("/support/inquiries/:inquiry/entries", ...route298.GET)
  .post("/support/inquiries/:inquiry/entries", ...route298.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route299.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route300.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route300.POST)
  .get("/support/inquiries/:inquiry/links", ...route301.GET)
  .post("/support/inquiries/:inquiry/links", ...route301.POST)
  .get("/system/accounts", ...route312.GET)
  .post("/system/accounts", ...route312.POST)
  .get("/system/accounts/:accountId", ...route311.GET)
  .patch("/system/accounts/:accountId", ...route311.PATCH)
  .get("/system/accounts/:accountId/identities", ...route306.GET)
  .post("/system/accounts/:accountId/identities", ...route306.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route305.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route305.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route307.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route308.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route310.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route310.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route309.DELETE)
  .get("/system/applications", ...route315.GET)
  .post("/system/applications", ...route315.POST)
  .patch("/system/applications/:application", ...route314.PATCH)
  .get("/system/applications/:application/access", ...route313.GET)
  .post("/system/attachments", ...route320.POST)
  .post("/system/attachments/purge-unlinked", ...route319.POST)
  .get("/system/attachments/:attachmentId", ...route318.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route317.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route317.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route316.POST)
  .get("/system/audit-disclosure-policies", ...route321.GET)
  .post("/system/audit-disclosure-policies", ...route321.POST)
  .get("/system/audit-events", ...route323.GET)

const routePart35 = createRouteApp()
  .get("/system/audit-events/:eventId", ...route322.GET)
  .post("/system/auth/password/reset", ...route324.POST)
  .patch("/system/auth/password/reset", ...route324.PATCH)
  .get("/system/batch-jobs", ...route325.GET)
  .post("/system/bootstrap", ...route326.POST)
  .get("/system/connectors", ...route328.GET)
  .post("/system/connectors", ...route328.POST)
  .patch("/system/connectors/:connectorId", ...route327.PATCH)
  .get("/system/health", ...route329.GET)
  .post("/system/machine-sessions", ...route330.POST)
  .get("/system/notifications", ...route333.GET)
  .post("/system/notifications", ...route333.POST)
  .patch("/system/notifications", ...route333.PATCH)
  .get("/system/notifications/messages", ...route332.GET)
  .post("/system/notifications/messages", ...route332.POST)
  .get("/system/notifications/unread-count", ...route334.GET)
  .get("/system/notifications/:notification", ...route331.GET)
  .patch("/system/notifications/:notification", ...route331.PATCH)
  .delete("/system/notifications/:notification", ...route331.DELETE)
  .get("/system/operation-controls", ...route335.GET)
  .post("/system/passkey-recoveries", ...route336.POST)
  .get("/system/permission-definitions", ...route337.GET)
  .get("/system/principals", ...route341.GET)
  .post("/system/principals", ...route341.POST)
  .get("/system/principals/:principalId", ...route340.GET)
  .patch("/system/principals/:principalId", ...route340.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route339.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route339.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route338.DELETE)
  .get("/system/roles", ...route343.GET)
  .post("/system/roles", ...route343.POST)
  .get("/system/roles/:roleId", ...route342.GET)
  .patch("/system/roles/:roleId", ...route342.PATCH)
  .delete("/system/roles/:roleId", ...route342.DELETE)
  .post("/system/step-up-grants", ...route344.POST)
  .get("/talent/development", ...route346.GET)
  .post("/talent/development", ...route346.POST)
  .delete("/talent/development/:development", ...route345.DELETE)
  .get("/talent/meetings", ...route348.GET)
  .post("/talent/meetings", ...route348.POST)
  .delete("/talent/meetings/:meeting", ...route347.DELETE)
  .get("/talent/recognition", ...route350.GET)
  .post("/talent/recognition", ...route350.POST)
  .delete("/talent/recognition/:recognition", ...route349.DELETE)
  .get("/talent/recruitments/applications", ...route352.GET)
  .post("/talent/recruitments/applications", ...route352.POST)
  .get(
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    ...route351.GET,
  )
  .get("/talent/recruitments/erasures", ...route353.GET)

const routePart36 = createRouteApp()
  .post("/talent/recruitments/erasures", ...route353.POST)
  .get("/talent/recruitments/postings", ...route354.GET)
  .post("/talent/recruitments/postings", ...route354.POST)
  .get("/talent/responses", ...route356.GET)
  .post("/talent/responses", ...route356.POST)
  .delete("/talent/responses/:response", ...route355.DELETE)
  .get("/talent/reviews/cycles", ...route358.GET)
  .post("/talent/reviews/cycles", ...route358.POST)
  .get("/talent/reviews/cycles/:cycle", ...route357.GET)
  .get("/talent/reviews/sheets", ...route362.GET)
  .post("/talent/reviews/sheets", ...route362.POST)
  .get("/talent/reviews/sheets/:sheet", ...route361.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route359.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route360.GET)
  .get("/talent/surveys", ...route364.GET)
  .post("/talent/surveys", ...route364.POST)
  .delete("/talent/surveys/:survey", ...route363.DELETE)
  .get("/work/plans/phases", ...route367.GET)
  .post("/work/plans/phases", ...route367.POST)
  .delete("/work/plans/phases/:phase", ...route366.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route365.GET)
  .get("/work/plans/reports", ...route369.GET)
  .post("/work/plans/reports", ...route369.POST)
  .delete("/work/plans/reports/:report", ...route368.DELETE)
  .get("/work/projects", ...route372.GET)
  .post("/work/projects", ...route372.POST)
  .post("/work/projects/handovers", ...route371.POST)
  .delete("/work/projects/:record", ...route370.DELETE)
  .get("/work/routines/definitions", ...route375.GET)
  .post("/work/routines/definitions", ...route375.POST)
  .delete("/work/routines/definitions/:slug", ...route374.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route373.POST)
  .get("/work/routines/heartbeats", ...route376.GET)
  .post("/work/routines/heartbeats", ...route376.POST)
  .get("/work/routines/runs", ...route378.GET)
  .post("/work/routines/runs", ...route378.POST)
  .delete("/work/routines/runs/:run", ...route377.DELETE)
  .get("/work/routines/statistics", ...route379.GET)
  .get("/work/tasks", ...route391.GET)
  .post("/work/tasks", ...route391.POST)
  .get("/work/tasks/:task", ...route390.GET)
  .delete("/work/tasks/:task", ...route390.DELETE)
  .post("/work/tasks/:task/accept", ...route380.POST)
  .post("/work/tasks/:task/approve", ...route381.POST)
  .post("/work/tasks/:task/cancel", ...route382.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route383.GET)
  .post("/work/tasks/:task/handovers", ...route386.POST)
  .post("/work/tasks/:task/handovers/accept", ...route384.POST)

const routePart37 = createRouteApp()
  .post("/work/tasks/:task/handovers/decline", ...route385.POST)
  .get("/work/tasks/:task/history", ...route387.GET)
  .post("/work/tasks/:task/results", ...route388.POST)
  .post("/work/tasks/:task/return", ...route389.POST)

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
  .route("/", routePart36)
  .route("/", routePart37)
