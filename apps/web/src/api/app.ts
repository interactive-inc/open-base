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
import * as route53 from "@/routes/attendance.shifts"
import * as route52 from "@/routes/attendance.shifts.notices"
import * as route54 from "@/routes/attendance.totals"
import * as route56 from "@/routes/catalog.offerings"
import * as route55 from "@/routes/catalog.offerings.$offering"
import * as route58 from "@/routes/catalog.price-lists"
import * as route57 from "@/routes/catalog.price-lists.$priceList"
import * as route62 from "@/routes/commerce.activities"
import * as route59 from "@/routes/commerce.activities.$activity"
import * as route60 from "@/routes/commerce.activities.counts"
import * as route61 from "@/routes/commerce.activities.summaries"
import * as route64 from "@/routes/commerce.contracts"
import * as route63 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route65 from "@/routes/commerce.inventory.availability"
import * as route66 from "@/routes/commerce.inventory.dispatches"
import * as route68 from "@/routes/commerce.inventory.items"
import * as route67 from "@/routes/commerce.inventory.items.$item"
import * as route70 from "@/routes/commerce.inventory.locations"
import * as route69 from "@/routes/commerce.inventory.locations.$location"
import * as route71 from "@/routes/commerce.inventory.movements"
import * as route72 from "@/routes/commerce.inventory.on-hand"
import * as route73 from "@/routes/commerce.inventory.stocktakes"
import * as route74 from "@/routes/commerce.inventory.valuation"
import * as route81 from "@/routes/commerce.opportunities"
import * as route75 from "@/routes/commerce.opportunities.$opportunity"
import * as route76 from "@/routes/commerce.opportunities.aggregate"
import * as route77 from "@/routes/commerce.opportunities.dashboard"
import * as route78 from "@/routes/commerce.opportunities.reports"
import * as route80 from "@/routes/commerce.opportunities.stages"
import * as route79 from "@/routes/commerce.opportunities.stages.$stage"
import * as route82 from "@/routes/commerce.orders"
import * as route83 from "@/routes/commerce.purchases"
import * as route84 from "@/routes/commerce.quotations"
import * as route86 from "@/routes/commerce.signatures"
import * as route85 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route91 from "@/routes/commerce.targets"
import * as route88 from "@/routes/commerce.targets.$target"
import * as route87 from "@/routes/commerce.targets.$target.outlook"
import * as route90 from "@/routes/commerce.targets.snapshots"
import * as route89 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route92 from "@/routes/company.account-directory"
import * as route93 from "@/routes/company.account-employee-links"
import * as route102 from "@/routes/company.application-requests"
import * as route98 from "@/routes/company.application-requests.$applicationRequest"
import * as route94 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route95 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route96 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route97 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route99 from "@/routes/company.application-requests.admin"
import * as route100 from "@/routes/company.application-requests.inbox"
import * as route101 from "@/routes/company.application-requests.me"
import * as route103 from "@/routes/company.application-requests.workflow-repairs"
import * as route106 from "@/routes/company.application-templates"
import * as route104 from "@/routes/company.application-templates.$code"
import * as route105 from "@/routes/company.application-templates.$code.workflow"
import * as route108 from "@/routes/company.approval-delegations"
import * as route107 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route109 from "@/routes/company.audit-event-exports"
import * as route111 from "@/routes/company.audit-events"
import * as route110 from "@/routes/company.audit-events.$eventId"
import * as route112 from "@/routes/company.authority-resolutions"
import * as route113 from "@/routes/company.bootstrap"
import * as route116 from "@/routes/company.calendars"
import * as route114 from "@/routes/company.calendars.$calendar"
import * as route115 from "@/routes/company.calendars.business-days"
import * as route117 from "@/routes/company.capabilities"
import * as route118 from "@/routes/company.changes"
import * as route119 from "@/routes/company.current-profile"
import * as route121 from "@/routes/company.dashboard"
import * as route120 from "@/routes/company.dashboard.management"
import * as route122 from "@/routes/company.definitions"
import * as route124 from "@/routes/company.employee-directory"
import * as route123 from "@/routes/company.employee-directory.$code"
import * as route125 from "@/routes/company.employee-lifecycle.$code.events"
import * as route126 from "@/routes/company.employee-lifecycle.$code.state"
import * as route127 from "@/routes/company.employee-lifecycle.offboarding"
import * as route128 from "@/routes/company.employee-registrations"
import * as route129 from "@/routes/company.employees"
import * as route130 from "@/routes/company.employment-start-corrections"
import * as route131 from "@/routes/company.employments"
import * as route132 from "@/routes/company.external-identity-imports"
import * as route133 from "@/routes/company.features"
import * as route134 from "@/routes/company.grade-assignment-history"
import * as route135 from "@/routes/company.inbox.counts"
import * as route136 from "@/routes/company.my-direct-reports"
import * as route137 from "@/routes/company.my-organization-units"
import * as route138 from "@/routes/company.my-profile"
import * as route139 from "@/routes/company.my-unit-access"
import * as route140 from "@/routes/company.notifications"
import * as route141 from "@/routes/company.officers"
import * as route142 from "@/routes/company.organization-changes"
import * as route143 from "@/routes/company.organization-profile"
import * as route144 from "@/routes/company.organization-snapshots"
import * as route145 from "@/routes/company.organization-tree"
import * as route148 from "@/routes/company.organization-units"
import * as route147 from "@/routes/company.organization-units.$code"
import * as route146 from "@/routes/company.organization-units.$code.members"
import * as route149 from "@/routes/company.people"
import * as route150 from "@/routes/company.person-external-accounts"
import * as route152 from "@/routes/company.personal-data-erasure-requests"
import * as route151 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route153 from "@/routes/company.personnel-action-events"
import * as route154 from "@/routes/company.personnel-action-executions"
import * as route155 from "@/routes/company.personnel-action-requests"
import * as route156 from "@/routes/company.personnel-actions"
import * as route157 from "@/routes/company.personnel-annotations"
import * as route158 from "@/routes/company.profile"
import * as route159 from "@/routes/company.reporting-lines.$employeeCode"
import * as route160 from "@/routes/company.resource-history.$type.$resource"
import * as route161 from "@/routes/company.unit-roles"
import * as route166 from "@/routes/company.units"
import * as route165 from "@/routes/company.units.$unit"
import * as route162 from "@/routes/company.units.$unit.members.$account"
import * as route163 from "@/routes/company.units.$unit.privacy"
import * as route164 from "@/routes/company.units.$unit.roles.$role"
import * as route167 from "@/routes/compliance.incident-deadlines"
import * as route173 from "@/routes/compliance.incidents"
import * as route172 from "@/routes/compliance.incidents.$incident"
import * as route168 from "@/routes/compliance.incidents.$incident.entries"
import * as route169 from "@/routes/compliance.incidents.$incident.judgments"
import * as route170 from "@/routes/compliance.incidents.$incident.reminders"
import * as route171 from "@/routes/compliance.incidents.$incident.reports"
import * as route174 from "@/routes/compliance.privacy-notices"
import * as route175 from "@/routes/compliance.privacy-provisions"
import * as route181 from "@/routes/compliance.privacy-requests"
import * as route176 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route177 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route178 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route179 from "@/routes/compliance.privacy-requests.$privacyRequest.health-erasures"
import * as route180 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route182 from "@/routes/compliance.whistleblowing-access-events"
import * as route183 from "@/routes/compliance.whistleblowing-designations"
import * as route184 from "@/routes/compliance.whistleblowing-entries"
import * as route185 from "@/routes/compliance.whistleblowing-exclusions"
import * as route186 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route187 from "@/routes/compliance.whistleblowing-handlers"
import * as route188 from "@/routes/compliance.whistleblowing-notices"
import * as route189 from "@/routes/compliance.whistleblowing-report-contents"
import * as route190 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route191 from "@/routes/compliance.whistleblowing-reports"
import * as route192 from "@/routes/compliance.whistleblowing-submissions"
import * as route193 from "@/routes/compliance.whistleblowing-summaries"
import * as route199 from "@/routes/external.affiliations"
import * as route198 from "@/routes/external.affiliations.$affiliation"
import * as route195 from "@/routes/external.affiliations.$affiliation.notes"
import * as route194 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route197 from "@/routes/external.affiliations.$affiliation.roles"
import * as route196 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route201 from "@/routes/external.bank-accounts"
import * as route200 from "@/routes/external.bank-accounts.$bankAccount"
import * as route203 from "@/routes/external.contacts"
import * as route202 from "@/routes/external.contacts.$contact"
import * as route205 from "@/routes/external.counterparties"
import * as route204 from "@/routes/external.counterparties.$counterparty"
import * as route207 from "@/routes/external.credit-limits"
import * as route206 from "@/routes/external.credit-limits.effective"
import * as route217 from "@/routes/external.organizations"
import * as route213 from "@/routes/external.organizations.$organization"
import * as route208 from "@/routes/external.organizations.$organization.chart"
import * as route210 from "@/routes/external.organizations.$organization.departments"
import * as route209 from "@/routes/external.organizations.$organization.departments.$department"
import * as route212 from "@/routes/external.organizations.$organization.notes"
import * as route211 from "@/routes/external.organizations.$organization.notes.$note"
import * as route214 from "@/routes/external.organizations.registrations"
import * as route216 from "@/routes/external.organizations.relations"
import * as route215 from "@/routes/external.organizations.relations.$relation"
import * as route222 from "@/routes/external.people"
import * as route220 from "@/routes/external.people.$person"
import * as route219 from "@/routes/external.people.$person.notes"
import * as route218 from "@/routes/external.people.$person.notes.$note"
import * as route221 from "@/routes/external.people.registrations"
import * as route224 from "@/routes/external.screenings"
import * as route223 from "@/routes/external.screenings.$screening"
import * as route230 from "@/routes/goal.objectives"
import * as route225 from "@/routes/goal.objectives.$objective"
import * as route227 from "@/routes/goal.objectives.indicators"
import * as route226 from "@/routes/goal.objectives.indicators.$indicator"
import * as route229 from "@/routes/goal.objectives.measurements"
import * as route228 from "@/routes/goal.objectives.measurements.$measurement"
import * as route236 from "@/routes/governance.meetings"
import * as route235 from "@/routes/governance.meetings.$meeting"
import * as route231 from "@/routes/governance.meetings.$meeting.minutes"
import * as route232 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route233 from "@/routes/governance.meetings.$meeting.revisions.$revision.documents.$attachmentId"
import * as route234 from "@/routes/governance.meetings.$meeting.signatures"
import * as route241 from "@/routes/governance.regulations"
import * as route237 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route238 from "@/routes/governance.regulations.$regulation.events"
import * as route239 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route240 from "@/routes/governance.regulations.effective"
import * as route242 from "@/routes/governance.resolution-articles"
import * as route243 from "@/routes/governance.resolution-inspections"
import * as route244 from "@/routes/governance.shareholder-classes"
import * as route245 from "@/routes/governance.shareholder-inspections"
import * as route246 from "@/routes/governance.shareholder-movements"
import * as route247 from "@/routes/governance.shareholder-register"
import * as route250 from "@/routes/governance.shareholders"
import * as route249 from "@/routes/governance.shareholders.$shareholder"
import * as route248 from "@/routes/governance.shareholders.$shareholder.links"
import * as route253 from "@/routes/governance.written-resolutions"
import * as route252 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route251 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route257 from "@/routes/knowledge.announcements"
import * as route256 from "@/routes/knowledge.announcements.$announcement"
import * as route254 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route255 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route259 from "@/routes/knowledge.documents"
import * as route258 from "@/routes/knowledge.documents.$document"
import * as route263 from "@/routes/knowledge.files"
import * as route262 from "@/routes/knowledge.files.$file"
import * as route260 from "@/routes/knowledge.files.$file.links.$type.$record"
import * as route261 from "@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId"
import * as route269 from "@/routes/marketing.campaigns"
import * as route265 from "@/routes/marketing.campaigns.$campaign"
import * as route264 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route267 from "@/routes/marketing.campaigns.members"
import * as route266 from "@/routes/marketing.campaigns.members.additions"
import * as route268 from "@/routes/marketing.campaigns.summaries"
import * as route272 from "@/routes/marketing.leads"
import * as route271 from "@/routes/marketing.leads.$lead"
import * as route270 from "@/routes/marketing.leads.$lead.conversion"
import * as route274 from "@/routes/safety.accidents"
import * as route273 from "@/routes/safety.accidents.reports"
import * as route276 from "@/routes/safety.committees"
import * as route275 from "@/routes/safety.committees.meetings"
import * as route277 from "@/routes/safety.driving.activities"
import * as route278 from "@/routes/safety.driving.alcohol-checks"
import * as route279 from "@/routes/safety.driving.detectors"
import * as route280 from "@/routes/safety.driving.logs"
import * as route281 from "@/routes/safety.driving.maintenances"
import * as route282 from "@/routes/safety.driving.managers"
import * as route283 from "@/routes/safety.health.access-events"
import * as route284 from "@/routes/safety.health.designations"
import * as route286 from "@/routes/safety.health.records"
import * as route285 from "@/routes/safety.health.records.$record"
import * as route292 from "@/routes/support.feedback"
import * as route289 from "@/routes/support.feedback.$feedback"
import * as route287 from "@/routes/support.feedback.$feedback.changes"
import * as route288 from "@/routes/support.feedback.$feedback.replies"
import * as route291 from "@/routes/support.feedback.labels"
import * as route290 from "@/routes/support.feedback.labels.$label"
import * as route299 from "@/routes/support.inquiries"
import * as route293 from "@/routes/support.inquiries.$inquiry.entries"
import * as route294 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route295 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route296 from "@/routes/support.inquiries.$inquiry.links"
import * as route297 from "@/routes/support.inquiries.assignees"
import * as route298 from "@/routes/support.inquiries.disclosure"
import * as route307 from "@/routes/system.accounts"
import * as route306 from "@/routes/system.accounts.$accountId"
import * as route301 from "@/routes/system.accounts.$accountId.identities"
import * as route300 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route302 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route303 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route305 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route304 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route310 from "@/routes/system.applications"
import * as route309 from "@/routes/system.applications.$application"
import * as route308 from "@/routes/system.applications.$application.access"
import * as route315 from "@/routes/system.attachments"
import * as route313 from "@/routes/system.attachments.$attachmentId"
import * as route312 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route311 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route314 from "@/routes/system.attachments.purge-unlinked"
import * as route316 from "@/routes/system.audit-disclosure-policies"
import * as route318 from "@/routes/system.audit-events"
import * as route317 from "@/routes/system.audit-events.$eventId"
import * as route319 from "@/routes/system.auth.password.reset"
import * as route320 from "@/routes/system.batch-jobs"
import * as route321 from "@/routes/system.bootstrap"
import * as route323 from "@/routes/system.connectors"
import * as route322 from "@/routes/system.connectors.$connectorId"
import * as route324 from "@/routes/system.health"
import * as route325 from "@/routes/system.machine-sessions"
import * as route328 from "@/routes/system.notifications"
import * as route326 from "@/routes/system.notifications.$notification"
import * as route327 from "@/routes/system.notifications.messages"
import * as route329 from "@/routes/system.notifications.unread-count"
import * as route330 from "@/routes/system.operation-controls"
import * as route331 from "@/routes/system.passkey-recoveries"
import * as route332 from "@/routes/system.permission-definitions"
import * as route336 from "@/routes/system.principals"
import * as route335 from "@/routes/system.principals.$principalId"
import * as route334 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route333 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route338 from "@/routes/system.roles"
import * as route337 from "@/routes/system.roles.$roleId"
import * as route339 from "@/routes/system.step-up-grants"
import * as route341 from "@/routes/talent.development"
import * as route340 from "@/routes/talent.development.$development"
import * as route343 from "@/routes/talent.meetings"
import * as route342 from "@/routes/talent.meetings.$meeting"
import * as route345 from "@/routes/talent.recognition"
import * as route344 from "@/routes/talent.recognition.$recognition"
import * as route347 from "@/routes/talent.recruitments.applications"
import * as route346 from "@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId"
import * as route348 from "@/routes/talent.recruitments.erasures"
import * as route349 from "@/routes/talent.recruitments.postings"
import * as route351 from "@/routes/talent.responses"
import * as route350 from "@/routes/talent.responses.$response"
import * as route353 from "@/routes/talent.reviews.cycles"
import * as route352 from "@/routes/talent.reviews.cycles.$cycle"
import * as route357 from "@/routes/talent.reviews.sheets"
import * as route356 from "@/routes/talent.reviews.sheets.$sheet"
import * as route354 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route355 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route359 from "@/routes/talent.surveys"
import * as route358 from "@/routes/talent.surveys.$survey"
import * as route362 from "@/routes/work.plans.phases"
import * as route361 from "@/routes/work.plans.phases.$phase"
import * as route360 from "@/routes/work.plans.phases.$phase.impact"
import * as route364 from "@/routes/work.plans.reports"
import * as route363 from "@/routes/work.plans.reports.$report"
import * as route367 from "@/routes/work.projects"
import * as route365 from "@/routes/work.projects.$record"
import * as route366 from "@/routes/work.projects.handovers"
import * as route370 from "@/routes/work.routines.definitions"
import * as route369 from "@/routes/work.routines.definitions.$slug"
import * as route368 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route372 from "@/routes/work.routines.runs"
import * as route371 from "@/routes/work.routines.runs.$run"
import * as route384 from "@/routes/work.tasks"
import * as route383 from "@/routes/work.tasks.$task"
import * as route373 from "@/routes/work.tasks.$task.accept"
import * as route374 from "@/routes/work.tasks.$task.approve"
import * as route375 from "@/routes/work.tasks.$task.cancel"
import * as route376 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route379 from "@/routes/work.tasks.$task.handovers"
import * as route377 from "@/routes/work.tasks.$task.handovers.accept"
import * as route378 from "@/routes/work.tasks.$task.handovers.decline"
import * as route380 from "@/routes/work.tasks.$task.history"
import * as route381 from "@/routes/work.tasks.$task.results"
import * as route382 from "@/routes/work.tasks.$task.return"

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
  .get("/attendance/shifts", ...route53.GET)
  .post("/attendance/shifts", ...route53.POST)
  .get("/attendance/shifts/notices", ...route52.GET)
  .post("/attendance/shifts/notices", ...route52.POST)
  .get("/attendance/totals", ...route54.GET)
  .get("/catalog/offerings", ...route56.GET)
  .post("/catalog/offerings", ...route56.POST)
  .delete("/catalog/offerings/:offering", ...route55.DELETE)
  .get("/catalog/price-lists", ...route58.GET)
  .post("/catalog/price-lists", ...route58.POST)
  .delete("/catalog/price-lists/:priceList", ...route57.DELETE)
  .get("/commerce/activities", ...route62.GET)
  .post("/commerce/activities", ...route62.POST)
  .get("/commerce/activities/counts", ...route60.GET)
  .get("/commerce/activities/summaries", ...route61.GET)
  .delete("/commerce/activities/:activity", ...route59.DELETE)
  .get("/commerce/contracts", ...route64.GET)
  .post("/commerce/contracts", ...route64.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route63.GET)
  .get("/commerce/inventory/availability", ...route65.GET)
  .get("/commerce/inventory/dispatches", ...route66.GET)

const routePart2 = createRouteApp()
  .post("/commerce/inventory/dispatches", ...route66.POST)
  .get("/commerce/inventory/items", ...route68.GET)
  .post("/commerce/inventory/items", ...route68.POST)
  .delete("/commerce/inventory/items/:item", ...route67.DELETE)
  .get("/commerce/inventory/locations", ...route70.GET)
  .post("/commerce/inventory/locations", ...route70.POST)
  .delete("/commerce/inventory/locations/:location", ...route69.DELETE)
  .get("/commerce/inventory/movements", ...route71.GET)
  .post("/commerce/inventory/movements", ...route71.POST)
  .get("/commerce/inventory/on-hand", ...route72.GET)
  .get("/commerce/inventory/stocktakes", ...route73.GET)
  .post("/commerce/inventory/stocktakes", ...route73.POST)
  .get("/commerce/inventory/valuation", ...route74.GET)
  .get("/commerce/opportunities", ...route81.GET)
  .post("/commerce/opportunities", ...route81.POST)
  .get("/commerce/opportunities/aggregate", ...route76.GET)
  .get("/commerce/opportunities/dashboard", ...route77.GET)
  .get("/commerce/opportunities/reports", ...route78.GET)
  .post("/commerce/opportunities/reports", ...route78.POST)
  .get("/commerce/opportunities/stages", ...route80.GET)
  .post("/commerce/opportunities/stages", ...route80.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route79.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route75.DELETE)
  .get("/commerce/orders", ...route82.GET)
  .post("/commerce/orders", ...route82.POST)
  .get("/commerce/purchases", ...route83.GET)
  .post("/commerce/purchases", ...route83.POST)
  .get("/commerce/quotations", ...route84.GET)
  .post("/commerce/quotations", ...route84.POST)
  .get("/commerce/signatures", ...route86.GET)
  .post("/commerce/signatures", ...route86.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route85.GET,
  )
  .get("/commerce/targets", ...route91.GET)
  .post("/commerce/targets", ...route91.POST)
  .get("/commerce/targets/snapshots", ...route90.GET)
  .post("/commerce/targets/snapshots", ...route90.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route89.DELETE)
  .delete("/commerce/targets/:target", ...route88.DELETE)
  .get("/commerce/targets/:target/outlook", ...route87.GET)
  .get("/company/account-directory", ...route92.GET)
  .get("/company/account-employee-links", ...route93.GET)
  .post("/company/account-employee-links", ...route93.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route102.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route102.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route99.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route100.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route101.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route103.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route98.GET,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route98.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route94.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route95.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route96.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route97.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route106.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route106.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route104.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route104.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route104.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route105.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route105.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route108.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route108.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route107.DELETE,
)

const routePart25 = createRouteApp()
  .post("/company/audit-event-exports", ...route109.POST)
  .get("/company/audit-events", ...route111.GET)
  .get("/company/audit-events/:eventId", ...route110.GET)
  .post("/company/authority-resolutions", ...route112.POST)
  .post("/company/bootstrap", ...route113.POST)
  .get("/company/calendars", ...route116.GET)
  .post("/company/calendars", ...route116.POST)
  .get("/company/calendars/business-days", ...route115.GET)
  .delete("/company/calendars/:calendar", ...route114.DELETE)
  .get("/company/capabilities", ...route117.GET)
  .get("/company/changes", ...route118.GET)
  .get("/company/current-profile", ...route119.GET)
  .get("/company/dashboard", ...route121.GET)
  .get("/company/dashboard/management", ...route120.GET)
  .get("/company/definitions", ...route122.GET)
  .post("/company/definitions", ...route122.POST)
  .get("/company/employee-directory", ...route124.GET)
  .get("/company/employee-directory/:code", ...route123.GET)
  .put("/company/employee-directory/:code", ...route123.PUT)
  .get("/company/employee-lifecycle/offboarding", ...route127.GET)
  .post("/company/employee-lifecycle/offboarding", ...route127.POST)
  .get("/company/employee-lifecycle/:code/events", ...route125.GET)
  .get("/company/employee-lifecycle/:code/state", ...route126.GET)
  .post("/company/employee-registrations", ...route128.POST)
  .get("/company/employees", ...route129.GET)
  .post("/company/employees", ...route129.POST)
  .get("/company/employment-start-corrections", ...route130.GET)
  .post("/company/employment-start-corrections", ...route130.POST)
  .get("/company/employments", ...route131.GET)
  .post("/company/employments", ...route131.POST)
  .post("/company/external-identity-imports", ...route132.POST)
  .get("/company/features", ...route133.GET)
  .get("/company/grade-assignment-history", ...route134.GET)
  .get("/company/inbox/counts", ...route135.GET)
  .get("/company/my-direct-reports", ...route136.GET)
  .get("/company/my-organization-units", ...route137.GET)
  .get("/company/my-profile", ...route138.GET)
  .put("/company/my-profile", ...route138.PUT)
  .get("/company/my-unit-access", ...route139.GET)
  .post("/company/notifications", ...route140.POST)
  .get("/company/officers", ...route141.GET)
  .post("/company/officers", ...route141.POST)
  .post("/company/organization-changes", ...route142.POST)
  .get("/company/organization-profile", ...route143.GET)
  .put("/company/organization-profile", ...route143.PUT)
  .get("/company/organization-snapshots", ...route144.GET)
  .get("/company/organization-tree", ...route145.GET)
  .get("/company/organization-units", ...route148.GET)

const routePart26 = createRouteApp()
  .post("/company/organization-units", ...route148.POST)
  .get("/company/organization-units/:code", ...route147.GET)
  .put("/company/organization-units/:code", ...route147.PUT)
  .delete("/company/organization-units/:code", ...route147.DELETE)
  .get("/company/organization-units/:code/members", ...route146.GET)
  .get("/company/people", ...route149.GET)
  .post("/company/people", ...route149.POST)
  .get("/company/person-external-accounts", ...route150.GET)
  .post("/company/person-external-accounts", ...route150.POST)
  .post("/company/personal-data-erasure-requests", ...route152.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route151.POST,
  )
  .get("/company/personnel-action-events", ...route153.GET)
  .post("/company/personnel-action-executions", ...route154.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route155.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route155.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route156.GET)
  .get("/company/personnel-annotations", ...route157.GET)
  .get("/company/profile", ...route158.GET)
  .post("/company/profile", ...route158.POST)
  .get("/company/reporting-lines/:employeeCode", ...route159.GET)
  .get("/company/resource-history/:type/:resource", ...route160.GET)
  .get("/company/unit-roles", ...route161.GET)
  .get("/company/units", ...route166.GET)
  .post("/company/units", ...route166.POST)
  .get("/company/units/:unit", ...route165.GET)
  .put("/company/units/:unit", ...route165.PUT)
  .put("/company/units/:unit/members/:account", ...route162.PUT)
  .delete("/company/units/:unit/members/:account", ...route162.DELETE)
  .put("/company/units/:unit/privacy", ...route163.PUT)
  .put("/company/units/:unit/roles/:role", ...route164.PUT)
  .delete("/company/units/:unit/roles/:role", ...route164.DELETE)
  .get("/compliance/incident-deadlines", ...route167.GET)
  .get("/compliance/incidents", ...route173.GET)
  .post("/compliance/incidents", ...route173.POST)
  .get("/compliance/incidents/:incident", ...route172.GET)
  .get("/compliance/incidents/:incident/entries", ...route168.GET)
  .post("/compliance/incidents/:incident/entries", ...route168.POST)
  .post("/compliance/incidents/:incident/judgments", ...route169.POST)
  .post("/compliance/incidents/:incident/reminders", ...route170.POST)
  .post("/compliance/incidents/:incident/reports", ...route171.POST)
  .get("/compliance/privacy-notices", ...route174.GET)
  .post("/compliance/privacy-notices", ...route174.POST)
  .get("/compliance/privacy-provisions", ...route175.GET)
  .post("/compliance/privacy-provisions", ...route175.POST)
  .get("/compliance/privacy-requests", ...route181.GET)
  .post("/compliance/privacy-requests", ...route181.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route176.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route176.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route177.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route178.POST)
  .post("/compliance/privacy-requests/:privacyRequest/health-erasures", ...route179.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route180.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route180.POST)
  .get("/compliance/whistleblowing-access-events", ...route182.GET)
  .get("/compliance/whistleblowing-designations", ...route183.GET)
  .post("/compliance/whistleblowing-designations", ...route183.POST)
  .post("/compliance/whistleblowing-entries", ...route184.POST)
  .get("/compliance/whistleblowing-exclusions", ...route185.GET)
  .post("/compliance/whistleblowing-exclusions", ...route185.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route186.POST)
  .get("/compliance/whistleblowing-handlers", ...route187.GET)
  .get("/compliance/whistleblowing-notices", ...route188.GET)
  .post("/compliance/whistleblowing-notices", ...route188.POST)

const routePart30 = createRouteApp()
  .get("/compliance/whistleblowing-report-contents", ...route189.GET)
  .post("/compliance/whistleblowing-report-revisions", ...route190.POST)
  .get("/compliance/whistleblowing-reports", ...route191.GET)
  .post("/compliance/whistleblowing-submissions", ...route192.POST)
  .get("/compliance/whistleblowing-summaries", ...route193.GET)
  .get("/external/affiliations", ...route199.GET)
  .post("/external/affiliations", ...route199.POST)
  .delete("/external/affiliations/:affiliation", ...route198.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route195.GET)
  .post("/external/affiliations/:affiliation/notes", ...route195.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route194.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route197.GET)
  .post("/external/affiliations/:affiliation/roles", ...route197.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route196.DELETE)
  .get("/external/bank-accounts", ...route201.GET)
  .post("/external/bank-accounts", ...route201.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route200.DELETE)
  .get("/external/contacts", ...route203.GET)
  .post("/external/contacts", ...route203.POST)
  .delete("/external/contacts/:contact", ...route202.DELETE)
  .get("/external/counterparties", ...route205.GET)
  .post("/external/counterparties", ...route205.POST)
  .delete("/external/counterparties/:counterparty", ...route204.DELETE)
  .get("/external/credit-limits", ...route207.GET)
  .post("/external/credit-limits", ...route207.POST)
  .get("/external/credit-limits/effective", ...route206.GET)
  .get("/external/organizations", ...route217.GET)
  .post("/external/organizations", ...route217.POST)
  .post("/external/organizations/registrations", ...route214.POST)
  .get("/external/organizations/relations", ...route216.GET)
  .post("/external/organizations/relations", ...route216.POST)
  .delete("/external/organizations/relations/:relation", ...route215.DELETE)
  .delete("/external/organizations/:organization", ...route213.DELETE)
  .get("/external/organizations/:organization/chart", ...route208.GET)
  .get("/external/organizations/:organization/departments", ...route210.GET)
  .post("/external/organizations/:organization/departments", ...route210.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route209.DELETE)
  .get("/external/organizations/:organization/notes", ...route212.GET)
  .post("/external/organizations/:organization/notes", ...route212.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route211.DELETE)
  .get("/external/people", ...route222.GET)
  .post("/external/people", ...route222.POST)
  .post("/external/people/registrations", ...route221.POST)
  .delete("/external/people/:person", ...route220.DELETE)
  .get("/external/people/:person/notes", ...route219.GET)
  .post("/external/people/:person/notes", ...route219.POST)
  .delete("/external/people/:person/notes/:note", ...route218.DELETE)
  .get("/external/screenings", ...route224.GET)

const routePart31 = createRouteApp()
  .post("/external/screenings", ...route224.POST)
  .delete("/external/screenings/:screening", ...route223.DELETE)
  .get("/goal/objectives", ...route230.GET)
  .post("/goal/objectives", ...route230.POST)
  .get("/goal/objectives/indicators", ...route227.GET)
  .post("/goal/objectives/indicators", ...route227.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route226.DELETE)
  .get("/goal/objectives/measurements", ...route229.GET)
  .post("/goal/objectives/measurements", ...route229.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route228.DELETE)
  .delete("/goal/objectives/:objective", ...route225.DELETE)
  .get("/governance/meetings", ...route236.GET)
  .post("/governance/meetings", ...route236.POST)
  .get("/governance/meetings/:meeting", ...route235.GET)
  .post("/governance/meetings/:meeting/minutes", ...route231.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route232.POST)
  .get("/governance/meetings/:meeting/revisions/:revision/documents/:attachmentId", ...route233.GET)
  .post("/governance/meetings/:meeting/signatures", ...route234.POST)
  .get("/governance/regulations", ...route241.GET)
  .post("/governance/regulations", ...route241.POST)
  .get("/governance/regulations/effective", ...route240.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route237.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route237.POST)
  .get("/governance/regulations/:regulation/events", ...route238.GET)
  .post("/governance/regulations/:regulation/events", ...route238.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route239.GET,
  )
  .get("/governance/resolution-articles", ...route242.GET)
  .post("/governance/resolution-articles", ...route242.POST)
  .get("/governance/resolution-inspections", ...route243.GET)
  .post("/governance/resolution-inspections", ...route243.POST)
  .get("/governance/shareholder-classes", ...route244.GET)
  .post("/governance/shareholder-classes", ...route244.POST)
  .get("/governance/shareholder-inspections", ...route245.GET)
  .post("/governance/shareholder-inspections", ...route245.POST)
  .get("/governance/shareholder-movements", ...route246.GET)
  .post("/governance/shareholder-movements", ...route246.POST)
  .get("/governance/shareholder-register", ...route247.GET)
  .get("/governance/shareholders", ...route250.GET)
  .post("/governance/shareholders", ...route250.POST)
  .get("/governance/shareholders/:shareholder", ...route249.GET)
  .post("/governance/shareholders/:shareholder/links", ...route248.POST)
  .get("/governance/written-resolutions", ...route253.GET)
  .post("/governance/written-resolutions", ...route253.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route252.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route251.POST)
  .get("/knowledge/announcements", ...route257.GET)
  .post("/knowledge/announcements", ...route257.POST)
  .delete("/knowledge/announcements/:announcement", ...route256.DELETE)

const routePart32 = createRouteApp()
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route254.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route254.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route255.POST)
  .get("/knowledge/documents", ...route259.GET)
  .post("/knowledge/documents", ...route259.POST)
  .delete("/knowledge/documents/:document", ...route258.DELETE)
  .get("/knowledge/files", ...route263.GET)
  .post("/knowledge/files", ...route263.POST)
  .delete("/knowledge/files/:file", ...route262.DELETE)
  .put("/knowledge/files/:file/links/:type/:record", ...route260.PUT)
  .delete("/knowledge/files/:file/links/:type/:record", ...route260.DELETE)
  .get("/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", ...route261.GET)
  .get("/marketing/campaigns", ...route269.GET)
  .post("/marketing/campaigns", ...route269.POST)
  .get("/marketing/campaigns/members", ...route267.GET)
  .post("/marketing/campaigns/members", ...route267.POST)
  .post("/marketing/campaigns/members/additions", ...route266.POST)
  .get("/marketing/campaigns/summaries", ...route268.GET)
  .delete("/marketing/campaigns/:campaign", ...route265.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route264.DELETE)
  .get("/marketing/leads", ...route272.GET)
  .post("/marketing/leads", ...route272.POST)
  .delete("/marketing/leads/:lead", ...route271.DELETE)
  .post("/marketing/leads/:lead/conversion", ...route270.POST)
  .get("/safety/accidents", ...route274.GET)
  .post("/safety/accidents", ...route274.POST)
  .get("/safety/accidents/reports", ...route273.GET)
  .post("/safety/accidents/reports", ...route273.POST)
  .get("/safety/committees", ...route276.GET)
  .post("/safety/committees", ...route276.POST)
  .get("/safety/committees/meetings", ...route275.GET)
  .post("/safety/committees/meetings", ...route275.POST)
  .get("/safety/driving/activities", ...route277.GET)
  .post("/safety/driving/activities", ...route277.POST)
  .get("/safety/driving/alcohol-checks", ...route278.GET)
  .post("/safety/driving/alcohol-checks", ...route278.POST)
  .get("/safety/driving/detectors", ...route279.GET)
  .post("/safety/driving/detectors", ...route279.POST)
  .get("/safety/driving/logs", ...route280.GET)
  .post("/safety/driving/logs", ...route280.POST)
  .get("/safety/driving/maintenances", ...route281.GET)
  .post("/safety/driving/maintenances", ...route281.POST)
  .get("/safety/driving/managers", ...route282.GET)
  .post("/safety/driving/managers", ...route282.POST)
  .get("/safety/health/access-events", ...route283.GET)
  .get("/safety/health/designations", ...route284.GET)
  .post("/safety/health/designations", ...route284.POST)
  .get("/safety/health/records", ...route286.GET)

const routePart33 = createRouteApp()
  .post("/safety/health/records", ...route286.POST)
  .get("/safety/health/records/:record", ...route285.GET)
  .get("/support/feedback", ...route292.GET)
  .post("/support/feedback", ...route292.POST)
  .get("/support/feedback/labels", ...route291.GET)
  .post("/support/feedback/labels", ...route291.POST)
  .delete("/support/feedback/labels/:label", ...route290.DELETE)
  .delete("/support/feedback/:feedback", ...route289.DELETE)
  .post("/support/feedback/:feedback/changes", ...route287.POST)
  .get("/support/feedback/:feedback/replies", ...route288.GET)
  .post("/support/feedback/:feedback/replies", ...route288.POST)
  .get("/support/inquiries", ...route299.GET)
  .post("/support/inquiries", ...route299.POST)
  .get("/support/inquiries/assignees", ...route297.GET)
  .get("/support/inquiries/disclosure", ...route298.GET)
  .get("/support/inquiries/:inquiry/entries", ...route293.GET)
  .post("/support/inquiries/:inquiry/entries", ...route293.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route294.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route295.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route295.POST)
  .get("/support/inquiries/:inquiry/links", ...route296.GET)
  .post("/support/inquiries/:inquiry/links", ...route296.POST)
  .get("/system/accounts", ...route307.GET)
  .post("/system/accounts", ...route307.POST)
  .get("/system/accounts/:accountId", ...route306.GET)
  .patch("/system/accounts/:accountId", ...route306.PATCH)
  .get("/system/accounts/:accountId/identities", ...route301.GET)
  .post("/system/accounts/:accountId/identities", ...route301.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route300.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route300.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route302.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route303.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route305.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route305.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route304.DELETE)
  .get("/system/applications", ...route310.GET)
  .post("/system/applications", ...route310.POST)
  .patch("/system/applications/:application", ...route309.PATCH)
  .get("/system/applications/:application/access", ...route308.GET)
  .post("/system/attachments", ...route315.POST)
  .post("/system/attachments/purge-unlinked", ...route314.POST)
  .get("/system/attachments/:attachmentId", ...route313.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route312.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route312.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route311.POST)
  .get("/system/audit-disclosure-policies", ...route316.GET)
  .post("/system/audit-disclosure-policies", ...route316.POST)
  .get("/system/audit-events", ...route318.GET)

const routePart34 = createRouteApp()
  .get("/system/audit-events/:eventId", ...route317.GET)
  .post("/system/auth/password/reset", ...route319.POST)
  .patch("/system/auth/password/reset", ...route319.PATCH)
  .get("/system/batch-jobs", ...route320.GET)
  .post("/system/bootstrap", ...route321.POST)
  .get("/system/connectors", ...route323.GET)
  .post("/system/connectors", ...route323.POST)
  .patch("/system/connectors/:connectorId", ...route322.PATCH)
  .get("/system/health", ...route324.GET)
  .post("/system/machine-sessions", ...route325.POST)
  .get("/system/notifications", ...route328.GET)
  .post("/system/notifications", ...route328.POST)
  .patch("/system/notifications", ...route328.PATCH)
  .get("/system/notifications/messages", ...route327.GET)
  .post("/system/notifications/messages", ...route327.POST)
  .get("/system/notifications/unread-count", ...route329.GET)
  .get("/system/notifications/:notification", ...route326.GET)
  .patch("/system/notifications/:notification", ...route326.PATCH)
  .delete("/system/notifications/:notification", ...route326.DELETE)
  .get("/system/operation-controls", ...route330.GET)
  .post("/system/passkey-recoveries", ...route331.POST)
  .get("/system/permission-definitions", ...route332.GET)
  .get("/system/principals", ...route336.GET)
  .post("/system/principals", ...route336.POST)
  .get("/system/principals/:principalId", ...route335.GET)
  .patch("/system/principals/:principalId", ...route335.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route334.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route334.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route333.DELETE)
  .get("/system/roles", ...route338.GET)
  .post("/system/roles", ...route338.POST)
  .get("/system/roles/:roleId", ...route337.GET)
  .patch("/system/roles/:roleId", ...route337.PATCH)
  .delete("/system/roles/:roleId", ...route337.DELETE)
  .post("/system/step-up-grants", ...route339.POST)
  .get("/talent/development", ...route341.GET)
  .post("/talent/development", ...route341.POST)
  .delete("/talent/development/:development", ...route340.DELETE)
  .get("/talent/meetings", ...route343.GET)
  .post("/talent/meetings", ...route343.POST)
  .delete("/talent/meetings/:meeting", ...route342.DELETE)
  .get("/talent/recognition", ...route345.GET)
  .post("/talent/recognition", ...route345.POST)
  .delete("/talent/recognition/:recognition", ...route344.DELETE)
  .get("/talent/recruitments/applications", ...route347.GET)
  .post("/talent/recruitments/applications", ...route347.POST)
  .get(
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    ...route346.GET,
  )
  .get("/talent/recruitments/erasures", ...route348.GET)

const routePart35 = createRouteApp()
  .post("/talent/recruitments/erasures", ...route348.POST)
  .get("/talent/recruitments/postings", ...route349.GET)
  .post("/talent/recruitments/postings", ...route349.POST)
  .get("/talent/responses", ...route351.GET)
  .post("/talent/responses", ...route351.POST)
  .delete("/talent/responses/:response", ...route350.DELETE)
  .get("/talent/reviews/cycles", ...route353.GET)
  .post("/talent/reviews/cycles", ...route353.POST)
  .get("/talent/reviews/cycles/:cycle", ...route352.GET)
  .get("/talent/reviews/sheets", ...route357.GET)
  .post("/talent/reviews/sheets", ...route357.POST)
  .get("/talent/reviews/sheets/:sheet", ...route356.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route354.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route355.GET)
  .get("/talent/surveys", ...route359.GET)
  .post("/talent/surveys", ...route359.POST)
  .delete("/talent/surveys/:survey", ...route358.DELETE)
  .get("/work/plans/phases", ...route362.GET)
  .post("/work/plans/phases", ...route362.POST)
  .delete("/work/plans/phases/:phase", ...route361.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route360.GET)
  .get("/work/plans/reports", ...route364.GET)
  .post("/work/plans/reports", ...route364.POST)
  .delete("/work/plans/reports/:report", ...route363.DELETE)
  .get("/work/projects", ...route367.GET)
  .post("/work/projects", ...route367.POST)
  .post("/work/projects/handovers", ...route366.POST)
  .delete("/work/projects/:record", ...route365.DELETE)
  .get("/work/routines/definitions", ...route370.GET)
  .post("/work/routines/definitions", ...route370.POST)
  .delete("/work/routines/definitions/:slug", ...route369.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route368.POST)
  .get("/work/routines/runs", ...route372.GET)
  .post("/work/routines/runs", ...route372.POST)
  .delete("/work/routines/runs/:run", ...route371.DELETE)
  .get("/work/tasks", ...route384.GET)
  .post("/work/tasks", ...route384.POST)
  .get("/work/tasks/:task", ...route383.GET)
  .delete("/work/tasks/:task", ...route383.DELETE)
  .post("/work/tasks/:task/accept", ...route373.POST)
  .post("/work/tasks/:task/approve", ...route374.POST)
  .post("/work/tasks/:task/cancel", ...route375.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route376.GET)
  .post("/work/tasks/:task/handovers", ...route379.POST)
  .post("/work/tasks/:task/handovers/accept", ...route377.POST)
  .post("/work/tasks/:task/handovers/decline", ...route378.POST)
  .get("/work/tasks/:task/history", ...route380.GET)
  .post("/work/tasks/:task/results", ...route381.POST)

const routePart36 = createRouteApp().post("/work/tasks/:task/return", ...route382.POST)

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
