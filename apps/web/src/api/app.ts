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
import * as route44 from "@/routes/attendance.leave"
import * as route45 from "@/routes/attendance.schedules"
import * as route46 from "@/routes/attendance.shifts"
import * as route47 from "@/routes/attendance.totals"
import * as route49 from "@/routes/catalog.offerings"
import * as route48 from "@/routes/catalog.offerings.$offering"
import * as route51 from "@/routes/catalog.price-lists"
import * as route50 from "@/routes/catalog.price-lists.$priceList"
import * as route55 from "@/routes/commerce.activities"
import * as route52 from "@/routes/commerce.activities.$activity"
import * as route53 from "@/routes/commerce.activities.counts"
import * as route54 from "@/routes/commerce.activities.summaries"
import * as route57 from "@/routes/commerce.contracts"
import * as route56 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route59 from "@/routes/commerce.inventory.items"
import * as route58 from "@/routes/commerce.inventory.items.$item"
import * as route61 from "@/routes/commerce.inventory.locations"
import * as route60 from "@/routes/commerce.inventory.locations.$location"
import * as route62 from "@/routes/commerce.inventory.movements"
import * as route63 from "@/routes/commerce.inventory.on-hand"
import * as route64 from "@/routes/commerce.inventory.stocktakes"
import * as route65 from "@/routes/commerce.inventory.valuation"
import * as route69 from "@/routes/commerce.opportunities"
import * as route66 from "@/routes/commerce.opportunities.$opportunity"
import * as route68 from "@/routes/commerce.opportunities.stages"
import * as route67 from "@/routes/commerce.opportunities.stages.$stage"
import * as route70 from "@/routes/commerce.orders"
import * as route71 from "@/routes/commerce.purchases"
import * as route72 from "@/routes/commerce.quotations"
import * as route74 from "@/routes/commerce.signatures"
import * as route73 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route79 from "@/routes/commerce.targets"
import * as route76 from "@/routes/commerce.targets.$target"
import * as route75 from "@/routes/commerce.targets.$target.outlook"
import * as route78 from "@/routes/commerce.targets.snapshots"
import * as route77 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route80 from "@/routes/company.account-directory"
import * as route81 from "@/routes/company.account-employee-links"
import * as route90 from "@/routes/company.application-requests"
import * as route86 from "@/routes/company.application-requests.$applicationRequest"
import * as route82 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route83 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route84 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route85 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route87 from "@/routes/company.application-requests.admin"
import * as route88 from "@/routes/company.application-requests.inbox"
import * as route89 from "@/routes/company.application-requests.me"
import * as route91 from "@/routes/company.application-requests.workflow-repairs"
import * as route94 from "@/routes/company.application-templates"
import * as route92 from "@/routes/company.application-templates.$code"
import * as route93 from "@/routes/company.application-templates.$code.workflow"
import * as route96 from "@/routes/company.approval-delegations"
import * as route95 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route97 from "@/routes/company.audit-event-exports"
import * as route99 from "@/routes/company.audit-events"
import * as route98 from "@/routes/company.audit-events.$eventId"
import * as route100 from "@/routes/company.authority-resolutions"
import * as route101 from "@/routes/company.bootstrap"
import * as route104 from "@/routes/company.calendars"
import * as route102 from "@/routes/company.calendars.$calendar"
import * as route103 from "@/routes/company.calendars.business-days"
import * as route105 from "@/routes/company.capabilities"
import * as route106 from "@/routes/company.changes"
import * as route107 from "@/routes/company.current-profile"
import * as route109 from "@/routes/company.dashboard"
import * as route108 from "@/routes/company.dashboard.management"
import * as route110 from "@/routes/company.definitions"
import * as route112 from "@/routes/company.employee-directory"
import * as route111 from "@/routes/company.employee-directory.$code"
import * as route113 from "@/routes/company.employee-lifecycle.$code.events"
import * as route114 from "@/routes/company.employee-lifecycle.$code.state"
import * as route115 from "@/routes/company.employee-registrations"
import * as route116 from "@/routes/company.employees"
import * as route117 from "@/routes/company.employment-start-corrections"
import * as route118 from "@/routes/company.employments"
import * as route119 from "@/routes/company.external-identity-imports"
import * as route120 from "@/routes/company.features"
import * as route121 from "@/routes/company.grade-assignment-history"
import * as route122 from "@/routes/company.inbox.counts"
import * as route123 from "@/routes/company.my-direct-reports"
import * as route124 from "@/routes/company.my-organization-units"
import * as route125 from "@/routes/company.my-profile"
import * as route126 from "@/routes/company.my-unit-access"
import * as route127 from "@/routes/company.notifications"
import * as route128 from "@/routes/company.officers"
import * as route129 from "@/routes/company.organization-changes"
import * as route130 from "@/routes/company.organization-profile"
import * as route131 from "@/routes/company.organization-snapshots"
import * as route132 from "@/routes/company.organization-tree"
import * as route135 from "@/routes/company.organization-units"
import * as route134 from "@/routes/company.organization-units.$code"
import * as route133 from "@/routes/company.organization-units.$code.members"
import * as route136 from "@/routes/company.people"
import * as route137 from "@/routes/company.person-external-accounts"
import * as route139 from "@/routes/company.personal-data-erasure-requests"
import * as route138 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route140 from "@/routes/company.personnel-action-events"
import * as route141 from "@/routes/company.personnel-action-executions"
import * as route142 from "@/routes/company.personnel-action-requests"
import * as route143 from "@/routes/company.personnel-actions"
import * as route144 from "@/routes/company.personnel-annotations"
import * as route145 from "@/routes/company.profile"
import * as route146 from "@/routes/company.reporting-lines.$employeeCode"
import * as route147 from "@/routes/company.resource-history.$type.$resource"
import * as route148 from "@/routes/company.unit-roles"
import * as route153 from "@/routes/company.units"
import * as route152 from "@/routes/company.units.$unit"
import * as route149 from "@/routes/company.units.$unit.members.$account"
import * as route150 from "@/routes/company.units.$unit.privacy"
import * as route151 from "@/routes/company.units.$unit.roles.$role"
import * as route154 from "@/routes/compliance.incident-deadlines"
import * as route160 from "@/routes/compliance.incidents"
import * as route159 from "@/routes/compliance.incidents.$incident"
import * as route155 from "@/routes/compliance.incidents.$incident.entries"
import * as route156 from "@/routes/compliance.incidents.$incident.judgments"
import * as route157 from "@/routes/compliance.incidents.$incident.reminders"
import * as route158 from "@/routes/compliance.incidents.$incident.reports"
import * as route161 from "@/routes/compliance.privacy-notices"
import * as route162 from "@/routes/compliance.privacy-provisions"
import * as route167 from "@/routes/compliance.privacy-requests"
import * as route163 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route164 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route165 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route166 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route168 from "@/routes/compliance.whistleblowing-access-events"
import * as route169 from "@/routes/compliance.whistleblowing-designations"
import * as route170 from "@/routes/compliance.whistleblowing-entries"
import * as route171 from "@/routes/compliance.whistleblowing-exclusions"
import * as route172 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route173 from "@/routes/compliance.whistleblowing-handlers"
import * as route174 from "@/routes/compliance.whistleblowing-notices"
import * as route175 from "@/routes/compliance.whistleblowing-report-contents"
import * as route176 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route177 from "@/routes/compliance.whistleblowing-reports"
import * as route178 from "@/routes/compliance.whistleblowing-submissions"
import * as route179 from "@/routes/compliance.whistleblowing-summaries"
import * as route185 from "@/routes/external.affiliations"
import * as route184 from "@/routes/external.affiliations.$affiliation"
import * as route181 from "@/routes/external.affiliations.$affiliation.notes"
import * as route180 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route183 from "@/routes/external.affiliations.$affiliation.roles"
import * as route182 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route187 from "@/routes/external.bank-accounts"
import * as route186 from "@/routes/external.bank-accounts.$bankAccount"
import * as route189 from "@/routes/external.contacts"
import * as route188 from "@/routes/external.contacts.$contact"
import * as route191 from "@/routes/external.counterparties"
import * as route190 from "@/routes/external.counterparties.$counterparty"
import * as route193 from "@/routes/external.credit-limits"
import * as route192 from "@/routes/external.credit-limits.effective"
import * as route203 from "@/routes/external.organizations"
import * as route199 from "@/routes/external.organizations.$organization"
import * as route194 from "@/routes/external.organizations.$organization.chart"
import * as route196 from "@/routes/external.organizations.$organization.departments"
import * as route195 from "@/routes/external.organizations.$organization.departments.$department"
import * as route198 from "@/routes/external.organizations.$organization.notes"
import * as route197 from "@/routes/external.organizations.$organization.notes.$note"
import * as route200 from "@/routes/external.organizations.registrations"
import * as route202 from "@/routes/external.organizations.relations"
import * as route201 from "@/routes/external.organizations.relations.$relation"
import * as route208 from "@/routes/external.people"
import * as route206 from "@/routes/external.people.$person"
import * as route205 from "@/routes/external.people.$person.notes"
import * as route204 from "@/routes/external.people.$person.notes.$note"
import * as route207 from "@/routes/external.people.registrations"
import * as route210 from "@/routes/external.screenings"
import * as route209 from "@/routes/external.screenings.$screening"
import * as route216 from "@/routes/goal.objectives"
import * as route211 from "@/routes/goal.objectives.$objective"
import * as route213 from "@/routes/goal.objectives.indicators"
import * as route212 from "@/routes/goal.objectives.indicators.$indicator"
import * as route215 from "@/routes/goal.objectives.measurements"
import * as route214 from "@/routes/goal.objectives.measurements.$measurement"
import * as route221 from "@/routes/governance.meetings"
import * as route220 from "@/routes/governance.meetings.$meeting"
import * as route217 from "@/routes/governance.meetings.$meeting.minutes"
import * as route218 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route219 from "@/routes/governance.meetings.$meeting.signatures"
import * as route226 from "@/routes/governance.regulations"
import * as route222 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route223 from "@/routes/governance.regulations.$regulation.events"
import * as route224 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route225 from "@/routes/governance.regulations.effective"
import * as route227 from "@/routes/governance.resolution-articles"
import * as route228 from "@/routes/governance.resolution-inspections"
import * as route229 from "@/routes/governance.shareholder-classes"
import * as route230 from "@/routes/governance.shareholder-inspections"
import * as route231 from "@/routes/governance.shareholder-movements"
import * as route232 from "@/routes/governance.shareholder-register"
import * as route235 from "@/routes/governance.shareholders"
import * as route234 from "@/routes/governance.shareholders.$shareholder"
import * as route233 from "@/routes/governance.shareholders.$shareholder.links"
import * as route238 from "@/routes/governance.written-resolutions"
import * as route237 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route236 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route242 from "@/routes/knowledge.announcements"
import * as route241 from "@/routes/knowledge.announcements.$announcement"
import * as route239 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route240 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route244 from "@/routes/knowledge.documents"
import * as route243 from "@/routes/knowledge.documents.$document"
import * as route248 from "@/routes/knowledge.files"
import * as route247 from "@/routes/knowledge.files.$file"
import * as route245 from "@/routes/knowledge.files.$file.links.$type.$record"
import * as route246 from "@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId"
import * as route254 from "@/routes/marketing.campaigns"
import * as route250 from "@/routes/marketing.campaigns.$campaign"
import * as route249 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route252 from "@/routes/marketing.campaigns.members"
import * as route251 from "@/routes/marketing.campaigns.members.additions"
import * as route253 from "@/routes/marketing.campaigns.summaries"
import * as route257 from "@/routes/marketing.leads"
import * as route256 from "@/routes/marketing.leads.$lead"
import * as route255 from "@/routes/marketing.leads.$lead.conversion"
import * as route259 from "@/routes/safety.accidents"
import * as route258 from "@/routes/safety.accidents.reports"
import * as route261 from "@/routes/safety.committees"
import * as route260 from "@/routes/safety.committees.meetings"
import * as route262 from "@/routes/safety.driving.alcohol-checks"
import * as route263 from "@/routes/safety.driving.detectors"
import * as route264 from "@/routes/safety.driving.logs"
import * as route265 from "@/routes/safety.driving.maintenances"
import * as route266 from "@/routes/safety.driving.managers"
import * as route267 from "@/routes/safety.health.access-events"
import * as route268 from "@/routes/safety.health.designations"
import * as route270 from "@/routes/safety.health.records"
import * as route269 from "@/routes/safety.health.records.$record"
import * as route276 from "@/routes/support.feedback"
import * as route273 from "@/routes/support.feedback.$feedback"
import * as route271 from "@/routes/support.feedback.$feedback.changes"
import * as route272 from "@/routes/support.feedback.$feedback.replies"
import * as route275 from "@/routes/support.feedback.labels"
import * as route274 from "@/routes/support.feedback.labels.$label"
import * as route282 from "@/routes/support.inquiries"
import * as route277 from "@/routes/support.inquiries.$inquiry.entries"
import * as route278 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route279 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route280 from "@/routes/support.inquiries.$inquiry.links"
import * as route281 from "@/routes/support.inquiries.disclosure"
import * as route290 from "@/routes/system.accounts"
import * as route289 from "@/routes/system.accounts.$accountId"
import * as route284 from "@/routes/system.accounts.$accountId.identities"
import * as route283 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route285 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route286 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route288 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route287 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route293 from "@/routes/system.applications"
import * as route292 from "@/routes/system.applications.$application"
import * as route291 from "@/routes/system.applications.$application.access"
import * as route298 from "@/routes/system.attachments"
import * as route296 from "@/routes/system.attachments.$attachmentId"
import * as route295 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route294 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route297 from "@/routes/system.attachments.purge-unlinked"
import * as route299 from "@/routes/system.audit-disclosure-policies"
import * as route301 from "@/routes/system.audit-events"
import * as route300 from "@/routes/system.audit-events.$eventId"
import * as route302 from "@/routes/system.auth.password.reset"
import * as route303 from "@/routes/system.batch-jobs"
import * as route304 from "@/routes/system.bootstrap"
import * as route306 from "@/routes/system.connectors"
import * as route305 from "@/routes/system.connectors.$connectorId"
import * as route307 from "@/routes/system.health"
import * as route308 from "@/routes/system.machine-sessions"
import * as route311 from "@/routes/system.notifications"
import * as route309 from "@/routes/system.notifications.$notification"
import * as route310 from "@/routes/system.notifications.messages"
import * as route312 from "@/routes/system.notifications.unread-count"
import * as route313 from "@/routes/system.passkey-recoveries"
import * as route314 from "@/routes/system.permission-definitions"
import * as route318 from "@/routes/system.principals"
import * as route317 from "@/routes/system.principals.$principalId"
import * as route316 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route315 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route320 from "@/routes/system.roles"
import * as route319 from "@/routes/system.roles.$roleId"
import * as route321 from "@/routes/system.step-up-grants"
import * as route323 from "@/routes/talent.development"
import * as route322 from "@/routes/talent.development.$development"
import * as route325 from "@/routes/talent.meetings"
import * as route324 from "@/routes/talent.meetings.$meeting"
import * as route327 from "@/routes/talent.recognition"
import * as route326 from "@/routes/talent.recognition.$recognition"
import * as route328 from "@/routes/talent.recruitments.applications"
import * as route329 from "@/routes/talent.recruitments.erasures"
import * as route330 from "@/routes/talent.recruitments.postings"
import * as route332 from "@/routes/talent.responses"
import * as route331 from "@/routes/talent.responses.$response"
import * as route334 from "@/routes/talent.reviews.cycles"
import * as route333 from "@/routes/talent.reviews.cycles.$cycle"
import * as route338 from "@/routes/talent.reviews.sheets"
import * as route337 from "@/routes/talent.reviews.sheets.$sheet"
import * as route335 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route336 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route340 from "@/routes/talent.surveys"
import * as route339 from "@/routes/talent.surveys.$survey"
import * as route343 from "@/routes/work.plans.phases"
import * as route342 from "@/routes/work.plans.phases.$phase"
import * as route341 from "@/routes/work.plans.phases.$phase.impact"
import * as route345 from "@/routes/work.plans.reports"
import * as route344 from "@/routes/work.plans.reports.$report"
import * as route347 from "@/routes/work.projects"
import * as route346 from "@/routes/work.projects.$record"
import * as route350 from "@/routes/work.routines.definitions"
import * as route349 from "@/routes/work.routines.definitions.$slug"
import * as route348 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route352 from "@/routes/work.routines.runs"
import * as route351 from "@/routes/work.routines.runs.$run"
import * as route364 from "@/routes/work.tasks"
import * as route363 from "@/routes/work.tasks.$task"
import * as route353 from "@/routes/work.tasks.$task.accept"
import * as route354 from "@/routes/work.tasks.$task.approve"
import * as route355 from "@/routes/work.tasks.$task.cancel"
import * as route356 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route359 from "@/routes/work.tasks.$task.handovers"
import * as route357 from "@/routes/work.tasks.$task.handovers.accept"
import * as route358 from "@/routes/work.tasks.$task.handovers.decline"
import * as route360 from "@/routes/work.tasks.$task.history"
import * as route361 from "@/routes/work.tasks.$task.results"
import * as route362 from "@/routes/work.tasks.$task.return"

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
  .get("/attendance/leave", ...route44.GET)
  .post("/attendance/leave", ...route44.POST)
  .get("/attendance/schedules", ...route45.GET)
  .post("/attendance/schedules", ...route45.POST)
  .get("/attendance/shifts", ...route46.GET)
  .post("/attendance/shifts", ...route46.POST)
  .get("/attendance/totals", ...route47.GET)
  .get("/catalog/offerings", ...route49.GET)
  .post("/catalog/offerings", ...route49.POST)
  .delete("/catalog/offerings/:offering", ...route48.DELETE)
  .get("/catalog/price-lists", ...route51.GET)
  .post("/catalog/price-lists", ...route51.POST)
  .delete("/catalog/price-lists/:priceList", ...route50.DELETE)
  .get("/commerce/activities", ...route55.GET)
  .post("/commerce/activities", ...route55.POST)
  .get("/commerce/activities/counts", ...route53.GET)
  .get("/commerce/activities/summaries", ...route54.GET)
  .delete("/commerce/activities/:activity", ...route52.DELETE)
  .get("/commerce/contracts", ...route57.GET)
  .post("/commerce/contracts", ...route57.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route56.GET)
  .get("/commerce/inventory/items", ...route59.GET)
  .post("/commerce/inventory/items", ...route59.POST)
  .delete("/commerce/inventory/items/:item", ...route58.DELETE)
  .get("/commerce/inventory/locations", ...route61.GET)
  .post("/commerce/inventory/locations", ...route61.POST)
  .delete("/commerce/inventory/locations/:location", ...route60.DELETE)
  .get("/commerce/inventory/movements", ...route62.GET)
  .post("/commerce/inventory/movements", ...route62.POST)
  .get("/commerce/inventory/on-hand", ...route63.GET)
  .get("/commerce/inventory/stocktakes", ...route64.GET)
  .post("/commerce/inventory/stocktakes", ...route64.POST)
  .get("/commerce/inventory/valuation", ...route65.GET)
  .get("/commerce/opportunities", ...route69.GET)

const routePart2 = createRouteApp()
  .post("/commerce/opportunities", ...route69.POST)
  .get("/commerce/opportunities/stages", ...route68.GET)
  .post("/commerce/opportunities/stages", ...route68.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route67.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route66.DELETE)
  .get("/commerce/orders", ...route70.GET)
  .post("/commerce/orders", ...route70.POST)
  .get("/commerce/purchases", ...route71.GET)
  .post("/commerce/purchases", ...route71.POST)
  .get("/commerce/quotations", ...route72.GET)
  .post("/commerce/quotations", ...route72.POST)
  .get("/commerce/signatures", ...route74.GET)
  .post("/commerce/signatures", ...route74.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route73.GET,
  )
  .get("/commerce/targets", ...route79.GET)
  .post("/commerce/targets", ...route79.POST)
  .get("/commerce/targets/snapshots", ...route78.GET)
  .post("/commerce/targets/snapshots", ...route78.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route77.DELETE)
  .delete("/commerce/targets/:target", ...route76.DELETE)
  .get("/commerce/targets/:target/outlook", ...route75.GET)
  .get("/company/account-directory", ...route80.GET)
  .get("/company/account-employee-links", ...route81.GET)
  .post("/company/account-employee-links", ...route81.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route90.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route90.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route87.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route88.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route89.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route91.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route86.GET,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route86.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route82.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route83.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route84.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route85.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route94.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route94.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route92.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route92.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route92.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route93.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route93.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route96.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route96.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route95.DELETE,
)

const routePart25 = createRouteApp()
  .post("/company/audit-event-exports", ...route97.POST)
  .get("/company/audit-events", ...route99.GET)
  .get("/company/audit-events/:eventId", ...route98.GET)
  .post("/company/authority-resolutions", ...route100.POST)
  .post("/company/bootstrap", ...route101.POST)
  .get("/company/calendars", ...route104.GET)
  .post("/company/calendars", ...route104.POST)
  .get("/company/calendars/business-days", ...route103.GET)
  .delete("/company/calendars/:calendar", ...route102.DELETE)
  .get("/company/capabilities", ...route105.GET)
  .get("/company/changes", ...route106.GET)
  .get("/company/current-profile", ...route107.GET)
  .get("/company/dashboard", ...route109.GET)
  .get("/company/dashboard/management", ...route108.GET)
  .get("/company/definitions", ...route110.GET)
  .post("/company/definitions", ...route110.POST)
  .get("/company/employee-directory", ...route112.GET)
  .get("/company/employee-directory/:code", ...route111.GET)
  .put("/company/employee-directory/:code", ...route111.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route113.GET)
  .get("/company/employee-lifecycle/:code/state", ...route114.GET)
  .post("/company/employee-registrations", ...route115.POST)
  .get("/company/employees", ...route116.GET)
  .post("/company/employees", ...route116.POST)
  .get("/company/employment-start-corrections", ...route117.GET)
  .post("/company/employment-start-corrections", ...route117.POST)
  .get("/company/employments", ...route118.GET)
  .post("/company/employments", ...route118.POST)
  .post("/company/external-identity-imports", ...route119.POST)
  .get("/company/features", ...route120.GET)
  .get("/company/grade-assignment-history", ...route121.GET)
  .get("/company/inbox/counts", ...route122.GET)
  .get("/company/my-direct-reports", ...route123.GET)
  .get("/company/my-organization-units", ...route124.GET)
  .get("/company/my-profile", ...route125.GET)
  .put("/company/my-profile", ...route125.PUT)
  .get("/company/my-unit-access", ...route126.GET)
  .post("/company/notifications", ...route127.POST)
  .get("/company/officers", ...route128.GET)
  .post("/company/officers", ...route128.POST)
  .post("/company/organization-changes", ...route129.POST)
  .get("/company/organization-profile", ...route130.GET)
  .put("/company/organization-profile", ...route130.PUT)
  .get("/company/organization-snapshots", ...route131.GET)
  .get("/company/organization-tree", ...route132.GET)
  .get("/company/organization-units", ...route135.GET)
  .post("/company/organization-units", ...route135.POST)
  .get("/company/organization-units/:code", ...route134.GET)

const routePart26 = createRouteApp()
  .put("/company/organization-units/:code", ...route134.PUT)
  .delete("/company/organization-units/:code", ...route134.DELETE)
  .get("/company/organization-units/:code/members", ...route133.GET)
  .get("/company/people", ...route136.GET)
  .post("/company/people", ...route136.POST)
  .get("/company/person-external-accounts", ...route137.GET)
  .post("/company/person-external-accounts", ...route137.POST)
  .post("/company/personal-data-erasure-requests", ...route139.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route138.POST,
  )
  .get("/company/personnel-action-events", ...route140.GET)
  .post("/company/personnel-action-executions", ...route141.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route142.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route142.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route143.GET)
  .get("/company/personnel-annotations", ...route144.GET)
  .get("/company/profile", ...route145.GET)
  .post("/company/profile", ...route145.POST)
  .get("/company/reporting-lines/:employeeCode", ...route146.GET)
  .get("/company/resource-history/:type/:resource", ...route147.GET)
  .get("/company/unit-roles", ...route148.GET)
  .get("/company/units", ...route153.GET)
  .post("/company/units", ...route153.POST)
  .get("/company/units/:unit", ...route152.GET)
  .put("/company/units/:unit", ...route152.PUT)
  .put("/company/units/:unit/members/:account", ...route149.PUT)
  .delete("/company/units/:unit/members/:account", ...route149.DELETE)
  .put("/company/units/:unit/privacy", ...route150.PUT)
  .put("/company/units/:unit/roles/:role", ...route151.PUT)
  .delete("/company/units/:unit/roles/:role", ...route151.DELETE)
  .get("/compliance/incident-deadlines", ...route154.GET)
  .get("/compliance/incidents", ...route160.GET)
  .post("/compliance/incidents", ...route160.POST)
  .get("/compliance/incidents/:incident", ...route159.GET)
  .get("/compliance/incidents/:incident/entries", ...route155.GET)
  .post("/compliance/incidents/:incident/entries", ...route155.POST)
  .post("/compliance/incidents/:incident/judgments", ...route156.POST)
  .post("/compliance/incidents/:incident/reminders", ...route157.POST)
  .post("/compliance/incidents/:incident/reports", ...route158.POST)
  .get("/compliance/privacy-notices", ...route161.GET)
  .post("/compliance/privacy-notices", ...route161.POST)
  .get("/compliance/privacy-provisions", ...route162.GET)
  .post("/compliance/privacy-provisions", ...route162.POST)
  .get("/compliance/privacy-requests", ...route167.GET)
  .post("/compliance/privacy-requests", ...route167.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route163.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route163.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route164.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route165.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route166.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route166.POST)
  .get("/compliance/whistleblowing-access-events", ...route168.GET)
  .get("/compliance/whistleblowing-designations", ...route169.GET)
  .post("/compliance/whistleblowing-designations", ...route169.POST)
  .post("/compliance/whistleblowing-entries", ...route170.POST)
  .get("/compliance/whistleblowing-exclusions", ...route171.GET)
  .post("/compliance/whistleblowing-exclusions", ...route171.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route172.POST)
  .get("/compliance/whistleblowing-handlers", ...route173.GET)
  .get("/compliance/whistleblowing-notices", ...route174.GET)
  .post("/compliance/whistleblowing-notices", ...route174.POST)
  .get("/compliance/whistleblowing-report-contents", ...route175.GET)

const routePart30 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route176.POST)
  .get("/compliance/whistleblowing-reports", ...route177.GET)
  .post("/compliance/whistleblowing-submissions", ...route178.POST)
  .get("/compliance/whistleblowing-summaries", ...route179.GET)
  .get("/external/affiliations", ...route185.GET)
  .post("/external/affiliations", ...route185.POST)
  .delete("/external/affiliations/:affiliation", ...route184.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route181.GET)
  .post("/external/affiliations/:affiliation/notes", ...route181.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route180.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route183.GET)
  .post("/external/affiliations/:affiliation/roles", ...route183.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route182.DELETE)
  .get("/external/bank-accounts", ...route187.GET)
  .post("/external/bank-accounts", ...route187.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route186.DELETE)
  .get("/external/contacts", ...route189.GET)
  .post("/external/contacts", ...route189.POST)
  .delete("/external/contacts/:contact", ...route188.DELETE)
  .get("/external/counterparties", ...route191.GET)
  .post("/external/counterparties", ...route191.POST)
  .delete("/external/counterparties/:counterparty", ...route190.DELETE)
  .get("/external/credit-limits", ...route193.GET)
  .post("/external/credit-limits", ...route193.POST)
  .get("/external/credit-limits/effective", ...route192.GET)
  .get("/external/organizations", ...route203.GET)
  .post("/external/organizations", ...route203.POST)
  .post("/external/organizations/registrations", ...route200.POST)
  .get("/external/organizations/relations", ...route202.GET)
  .post("/external/organizations/relations", ...route202.POST)
  .delete("/external/organizations/relations/:relation", ...route201.DELETE)
  .delete("/external/organizations/:organization", ...route199.DELETE)
  .get("/external/organizations/:organization/chart", ...route194.GET)
  .get("/external/organizations/:organization/departments", ...route196.GET)
  .post("/external/organizations/:organization/departments", ...route196.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route195.DELETE)
  .get("/external/organizations/:organization/notes", ...route198.GET)
  .post("/external/organizations/:organization/notes", ...route198.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route197.DELETE)
  .get("/external/people", ...route208.GET)
  .post("/external/people", ...route208.POST)
  .post("/external/people/registrations", ...route207.POST)
  .delete("/external/people/:person", ...route206.DELETE)
  .get("/external/people/:person/notes", ...route205.GET)
  .post("/external/people/:person/notes", ...route205.POST)
  .delete("/external/people/:person/notes/:note", ...route204.DELETE)
  .get("/external/screenings", ...route210.GET)
  .post("/external/screenings", ...route210.POST)

const routePart31 = createRouteApp()
  .delete("/external/screenings/:screening", ...route209.DELETE)
  .get("/goal/objectives", ...route216.GET)
  .post("/goal/objectives", ...route216.POST)
  .get("/goal/objectives/indicators", ...route213.GET)
  .post("/goal/objectives/indicators", ...route213.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route212.DELETE)
  .get("/goal/objectives/measurements", ...route215.GET)
  .post("/goal/objectives/measurements", ...route215.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route214.DELETE)
  .delete("/goal/objectives/:objective", ...route211.DELETE)
  .get("/governance/meetings", ...route221.GET)
  .post("/governance/meetings", ...route221.POST)
  .get("/governance/meetings/:meeting", ...route220.GET)
  .post("/governance/meetings/:meeting/minutes", ...route217.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route218.POST)
  .post("/governance/meetings/:meeting/signatures", ...route219.POST)
  .get("/governance/regulations", ...route226.GET)
  .post("/governance/regulations", ...route226.POST)
  .get("/governance/regulations/effective", ...route225.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route222.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route222.POST)
  .get("/governance/regulations/:regulation/events", ...route223.GET)
  .post("/governance/regulations/:regulation/events", ...route223.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route224.GET,
  )
  .get("/governance/resolution-articles", ...route227.GET)
  .post("/governance/resolution-articles", ...route227.POST)
  .get("/governance/resolution-inspections", ...route228.GET)
  .post("/governance/resolution-inspections", ...route228.POST)
  .get("/governance/shareholder-classes", ...route229.GET)
  .post("/governance/shareholder-classes", ...route229.POST)
  .get("/governance/shareholder-inspections", ...route230.GET)
  .post("/governance/shareholder-inspections", ...route230.POST)
  .get("/governance/shareholder-movements", ...route231.GET)
  .post("/governance/shareholder-movements", ...route231.POST)
  .get("/governance/shareholder-register", ...route232.GET)
  .get("/governance/shareholders", ...route235.GET)
  .post("/governance/shareholders", ...route235.POST)
  .get("/governance/shareholders/:shareholder", ...route234.GET)
  .post("/governance/shareholders/:shareholder/links", ...route233.POST)
  .get("/governance/written-resolutions", ...route238.GET)
  .post("/governance/written-resolutions", ...route238.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route237.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route236.POST)
  .get("/knowledge/announcements", ...route242.GET)
  .post("/knowledge/announcements", ...route242.POST)
  .delete("/knowledge/announcements/:announcement", ...route241.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route239.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route239.POST)

const routePart32 = createRouteApp()
  .post("/knowledge/announcements/:announcement/reminders", ...route240.POST)
  .get("/knowledge/documents", ...route244.GET)
  .post("/knowledge/documents", ...route244.POST)
  .delete("/knowledge/documents/:document", ...route243.DELETE)
  .get("/knowledge/files", ...route248.GET)
  .post("/knowledge/files", ...route248.POST)
  .delete("/knowledge/files/:file", ...route247.DELETE)
  .put("/knowledge/files/:file/links/:type/:record", ...route245.PUT)
  .delete("/knowledge/files/:file/links/:type/:record", ...route245.DELETE)
  .get("/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", ...route246.GET)
  .get("/marketing/campaigns", ...route254.GET)
  .post("/marketing/campaigns", ...route254.POST)
  .get("/marketing/campaigns/members", ...route252.GET)
  .post("/marketing/campaigns/members", ...route252.POST)
  .post("/marketing/campaigns/members/additions", ...route251.POST)
  .get("/marketing/campaigns/summaries", ...route253.GET)
  .delete("/marketing/campaigns/:campaign", ...route250.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route249.DELETE)
  .get("/marketing/leads", ...route257.GET)
  .post("/marketing/leads", ...route257.POST)
  .delete("/marketing/leads/:lead", ...route256.DELETE)
  .post("/marketing/leads/:lead/conversion", ...route255.POST)
  .get("/safety/accidents", ...route259.GET)
  .post("/safety/accidents", ...route259.POST)
  .get("/safety/accidents/reports", ...route258.GET)
  .post("/safety/accidents/reports", ...route258.POST)
  .get("/safety/committees", ...route261.GET)
  .post("/safety/committees", ...route261.POST)
  .get("/safety/committees/meetings", ...route260.GET)
  .post("/safety/committees/meetings", ...route260.POST)
  .get("/safety/driving/alcohol-checks", ...route262.GET)
  .post("/safety/driving/alcohol-checks", ...route262.POST)
  .get("/safety/driving/detectors", ...route263.GET)
  .post("/safety/driving/detectors", ...route263.POST)
  .get("/safety/driving/logs", ...route264.GET)
  .post("/safety/driving/logs", ...route264.POST)
  .get("/safety/driving/maintenances", ...route265.GET)
  .post("/safety/driving/maintenances", ...route265.POST)
  .get("/safety/driving/managers", ...route266.GET)
  .post("/safety/driving/managers", ...route266.POST)
  .get("/safety/health/access-events", ...route267.GET)
  .get("/safety/health/designations", ...route268.GET)
  .post("/safety/health/designations", ...route268.POST)
  .get("/safety/health/records", ...route270.GET)
  .post("/safety/health/records", ...route270.POST)
  .get("/safety/health/records/:record", ...route269.GET)
  .get("/support/feedback", ...route276.GET)
  .post("/support/feedback", ...route276.POST)

const routePart33 = createRouteApp()
  .get("/support/feedback/labels", ...route275.GET)
  .post("/support/feedback/labels", ...route275.POST)
  .delete("/support/feedback/labels/:label", ...route274.DELETE)
  .delete("/support/feedback/:feedback", ...route273.DELETE)
  .post("/support/feedback/:feedback/changes", ...route271.POST)
  .get("/support/feedback/:feedback/replies", ...route272.GET)
  .post("/support/feedback/:feedback/replies", ...route272.POST)
  .get("/support/inquiries", ...route282.GET)
  .post("/support/inquiries", ...route282.POST)
  .get("/support/inquiries/disclosure", ...route281.GET)
  .get("/support/inquiries/:inquiry/entries", ...route277.GET)
  .post("/support/inquiries/:inquiry/entries", ...route277.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route278.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route279.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route279.POST)
  .get("/support/inquiries/:inquiry/links", ...route280.GET)
  .post("/support/inquiries/:inquiry/links", ...route280.POST)
  .get("/system/accounts", ...route290.GET)
  .post("/system/accounts", ...route290.POST)
  .get("/system/accounts/:accountId", ...route289.GET)
  .patch("/system/accounts/:accountId", ...route289.PATCH)
  .get("/system/accounts/:accountId/identities", ...route284.GET)
  .post("/system/accounts/:accountId/identities", ...route284.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route283.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route283.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route285.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route286.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route288.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route288.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route287.DELETE)
  .get("/system/applications", ...route293.GET)
  .post("/system/applications", ...route293.POST)
  .patch("/system/applications/:application", ...route292.PATCH)
  .get("/system/applications/:application/access", ...route291.GET)
  .post("/system/attachments", ...route298.POST)
  .post("/system/attachments/purge-unlinked", ...route297.POST)
  .get("/system/attachments/:attachmentId", ...route296.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route295.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route295.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route294.POST)
  .get("/system/audit-disclosure-policies", ...route299.GET)
  .post("/system/audit-disclosure-policies", ...route299.POST)
  .get("/system/audit-events", ...route301.GET)
  .get("/system/audit-events/:eventId", ...route300.GET)
  .post("/system/auth/password/reset", ...route302.POST)
  .patch("/system/auth/password/reset", ...route302.PATCH)
  .get("/system/batch-jobs", ...route303.GET)
  .post("/system/bootstrap", ...route304.POST)

const routePart34 = createRouteApp()
  .get("/system/connectors", ...route306.GET)
  .post("/system/connectors", ...route306.POST)
  .patch("/system/connectors/:connectorId", ...route305.PATCH)
  .get("/system/health", ...route307.GET)
  .post("/system/machine-sessions", ...route308.POST)
  .get("/system/notifications", ...route311.GET)
  .post("/system/notifications", ...route311.POST)
  .patch("/system/notifications", ...route311.PATCH)
  .get("/system/notifications/messages", ...route310.GET)
  .post("/system/notifications/messages", ...route310.POST)
  .get("/system/notifications/unread-count", ...route312.GET)
  .get("/system/notifications/:notification", ...route309.GET)
  .patch("/system/notifications/:notification", ...route309.PATCH)
  .delete("/system/notifications/:notification", ...route309.DELETE)
  .post("/system/passkey-recoveries", ...route313.POST)
  .get("/system/permission-definitions", ...route314.GET)
  .get("/system/principals", ...route318.GET)
  .post("/system/principals", ...route318.POST)
  .get("/system/principals/:principalId", ...route317.GET)
  .patch("/system/principals/:principalId", ...route317.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route316.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route316.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route315.DELETE)
  .get("/system/roles", ...route320.GET)
  .post("/system/roles", ...route320.POST)
  .get("/system/roles/:roleId", ...route319.GET)
  .patch("/system/roles/:roleId", ...route319.PATCH)
  .delete("/system/roles/:roleId", ...route319.DELETE)
  .post("/system/step-up-grants", ...route321.POST)
  .get("/talent/development", ...route323.GET)
  .post("/talent/development", ...route323.POST)
  .delete("/talent/development/:development", ...route322.DELETE)
  .get("/talent/meetings", ...route325.GET)
  .post("/talent/meetings", ...route325.POST)
  .delete("/talent/meetings/:meeting", ...route324.DELETE)
  .get("/talent/recognition", ...route327.GET)
  .post("/talent/recognition", ...route327.POST)
  .delete("/talent/recognition/:recognition", ...route326.DELETE)
  .get("/talent/recruitments/applications", ...route328.GET)
  .post("/talent/recruitments/applications", ...route328.POST)
  .get("/talent/recruitments/erasures", ...route329.GET)
  .post("/talent/recruitments/erasures", ...route329.POST)
  .get("/talent/recruitments/postings", ...route330.GET)
  .post("/talent/recruitments/postings", ...route330.POST)
  .get("/talent/responses", ...route332.GET)
  .post("/talent/responses", ...route332.POST)
  .delete("/talent/responses/:response", ...route331.DELETE)
  .get("/talent/reviews/cycles", ...route334.GET)

const routePart35 = createRouteApp()
  .post("/talent/reviews/cycles", ...route334.POST)
  .get("/talent/reviews/cycles/:cycle", ...route333.GET)
  .get("/talent/reviews/sheets", ...route338.GET)
  .post("/talent/reviews/sheets", ...route338.POST)
  .get("/talent/reviews/sheets/:sheet", ...route337.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route335.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route336.GET)
  .get("/talent/surveys", ...route340.GET)
  .post("/talent/surveys", ...route340.POST)
  .delete("/talent/surveys/:survey", ...route339.DELETE)
  .get("/work/plans/phases", ...route343.GET)
  .post("/work/plans/phases", ...route343.POST)
  .delete("/work/plans/phases/:phase", ...route342.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route341.GET)
  .get("/work/plans/reports", ...route345.GET)
  .post("/work/plans/reports", ...route345.POST)
  .delete("/work/plans/reports/:report", ...route344.DELETE)
  .get("/work/projects", ...route347.GET)
  .post("/work/projects", ...route347.POST)
  .delete("/work/projects/:record", ...route346.DELETE)
  .get("/work/routines/definitions", ...route350.GET)
  .post("/work/routines/definitions", ...route350.POST)
  .delete("/work/routines/definitions/:slug", ...route349.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route348.POST)
  .get("/work/routines/runs", ...route352.GET)
  .post("/work/routines/runs", ...route352.POST)
  .delete("/work/routines/runs/:run", ...route351.DELETE)
  .get("/work/tasks", ...route364.GET)
  .post("/work/tasks", ...route364.POST)
  .get("/work/tasks/:task", ...route363.GET)
  .delete("/work/tasks/:task", ...route363.DELETE)
  .post("/work/tasks/:task/accept", ...route353.POST)
  .post("/work/tasks/:task/approve", ...route354.POST)
  .post("/work/tasks/:task/cancel", ...route355.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route356.GET)
  .post("/work/tasks/:task/handovers", ...route359.POST)
  .post("/work/tasks/:task/handovers/accept", ...route357.POST)
  .post("/work/tasks/:task/handovers/decline", ...route358.POST)
  .get("/work/tasks/:task/history", ...route360.GET)
  .post("/work/tasks/:task/results", ...route361.POST)
  .post("/work/tasks/:task/return", ...route362.POST)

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
