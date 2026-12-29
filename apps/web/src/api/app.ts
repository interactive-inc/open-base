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
import * as route12 from "@/routes/accounting.invoices"
import * as route10 from "@/routes/accounting.invoices.payments"
import * as route11 from "@/routes/accounting.invoices.receivables"
import * as route13 from "@/routes/accounting.journals.accounts"
import * as route15 from "@/routes/accounting.journals.entries"
import * as route14 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId"
import * as route16 from "@/routes/accounting.journals.ledgers"
import * as route17 from "@/routes/accounting.journals.periods"
import * as route18 from "@/routes/accounting.journals.trial-balances"
import * as route20 from "@/routes/accounting.payment-requests"
import * as route19 from "@/routes/accounting.payment-requests.$paymentRequest.revisions.$revision.evidence.$attachmentId"
import * as route22 from "@/routes/accounting.revenue-schedules"
import * as route21 from "@/routes/accounting.revenue-schedules.totals"
import * as route23 from "@/routes/accounting.taxes.calculations"
import * as route24 from "@/routes/accounting.taxes.deductions"
import * as route25 from "@/routes/accounting.taxes.profiles"
import * as route26 from "@/routes/accounting.taxes.rules"
import * as route31 from "@/routes/app.collections"
import * as route27 from "@/routes/app.collections.exceptions"
import * as route28 from "@/routes/app.collections.grants"
import * as route29 from "@/routes/app.collections.inspect"
import * as route30 from "@/routes/app.collections.search"
import * as route33 from "@/routes/asset.bookings"
import * as route32 from "@/routes/asset.bookings.$booking"
import * as route35 from "@/routes/asset.equipment"
import * as route34 from "@/routes/asset.equipment.$equipment"
import * as route39 from "@/routes/asset.licenses"
import * as route36 from "@/routes/asset.licenses.$license"
import * as route38 from "@/routes/asset.licenses.assignments"
import * as route37 from "@/routes/asset.licenses.assignments.$assignment"
import * as route41 from "@/routes/asset.vehicles"
import * as route40 from "@/routes/asset.vehicles.$vehicle"
import * as route42 from "@/routes/attendance.leave"
import * as route43 from "@/routes/attendance.schedules"
import * as route44 from "@/routes/attendance.shifts"
import * as route46 from "@/routes/catalog.offerings"
import * as route45 from "@/routes/catalog.offerings.$offering"
import * as route48 from "@/routes/catalog.price-lists"
import * as route47 from "@/routes/catalog.price-lists.$priceList"
import * as route52 from "@/routes/commerce.activities"
import * as route49 from "@/routes/commerce.activities.$activity"
import * as route50 from "@/routes/commerce.activities.counts"
import * as route51 from "@/routes/commerce.activities.summaries"
import * as route54 from "@/routes/commerce.contracts"
import * as route53 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route56 from "@/routes/commerce.inventory.items"
import * as route55 from "@/routes/commerce.inventory.items.$item"
import * as route58 from "@/routes/commerce.inventory.locations"
import * as route57 from "@/routes/commerce.inventory.locations.$location"
import * as route59 from "@/routes/commerce.inventory.movements"
import * as route60 from "@/routes/commerce.inventory.on-hand"
import * as route61 from "@/routes/commerce.inventory.stocktakes"
import * as route62 from "@/routes/commerce.inventory.valuation"
import * as route66 from "@/routes/commerce.opportunities"
import * as route63 from "@/routes/commerce.opportunities.$opportunity"
import * as route65 from "@/routes/commerce.opportunities.stages"
import * as route64 from "@/routes/commerce.opportunities.stages.$stage"
import * as route67 from "@/routes/commerce.orders"
import * as route68 from "@/routes/commerce.purchases"
import * as route69 from "@/routes/commerce.quotations"
import * as route71 from "@/routes/commerce.signatures"
import * as route70 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route76 from "@/routes/commerce.targets"
import * as route73 from "@/routes/commerce.targets.$target"
import * as route72 from "@/routes/commerce.targets.$target.outlook"
import * as route75 from "@/routes/commerce.targets.snapshots"
import * as route74 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route77 from "@/routes/company.account-directory"
import * as route78 from "@/routes/company.account-employee-links"
import * as route87 from "@/routes/company.application-requests"
import * as route83 from "@/routes/company.application-requests.$applicationRequest"
import * as route79 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route80 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route81 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route82 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route84 from "@/routes/company.application-requests.admin"
import * as route85 from "@/routes/company.application-requests.inbox"
import * as route86 from "@/routes/company.application-requests.me"
import * as route88 from "@/routes/company.application-requests.workflow-repairs"
import * as route91 from "@/routes/company.application-templates"
import * as route89 from "@/routes/company.application-templates.$code"
import * as route90 from "@/routes/company.application-templates.$code.workflow"
import * as route93 from "@/routes/company.approval-delegations"
import * as route92 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route94 from "@/routes/company.audit-event-exports"
import * as route96 from "@/routes/company.audit-events"
import * as route95 from "@/routes/company.audit-events.$eventId"
import * as route97 from "@/routes/company.authority-resolutions"
import * as route98 from "@/routes/company.bootstrap"
import * as route101 from "@/routes/company.calendars"
import * as route99 from "@/routes/company.calendars.$calendar"
import * as route100 from "@/routes/company.calendars.business-days"
import * as route102 from "@/routes/company.capabilities"
import * as route103 from "@/routes/company.changes"
import * as route104 from "@/routes/company.current-profile"
import * as route106 from "@/routes/company.dashboard"
import * as route105 from "@/routes/company.dashboard.management"
import * as route107 from "@/routes/company.definitions"
import * as route109 from "@/routes/company.employee-directory"
import * as route108 from "@/routes/company.employee-directory.$code"
import * as route110 from "@/routes/company.employee-lifecycle.$code.events"
import * as route111 from "@/routes/company.employee-lifecycle.$code.state"
import * as route112 from "@/routes/company.employee-registrations"
import * as route113 from "@/routes/company.employees"
import * as route114 from "@/routes/company.employment-start-corrections"
import * as route115 from "@/routes/company.employments"
import * as route116 from "@/routes/company.external-identity-imports"
import * as route117 from "@/routes/company.features"
import * as route118 from "@/routes/company.grade-assignment-history"
import * as route119 from "@/routes/company.inbox.counts"
import * as route120 from "@/routes/company.my-direct-reports"
import * as route121 from "@/routes/company.my-organization-units"
import * as route122 from "@/routes/company.my-profile"
import * as route123 from "@/routes/company.my-unit-access"
import * as route124 from "@/routes/company.notifications"
import * as route125 from "@/routes/company.officers"
import * as route126 from "@/routes/company.organization-changes"
import * as route127 from "@/routes/company.organization-profile"
import * as route128 from "@/routes/company.organization-snapshots"
import * as route129 from "@/routes/company.organization-tree"
import * as route132 from "@/routes/company.organization-units"
import * as route131 from "@/routes/company.organization-units.$code"
import * as route130 from "@/routes/company.organization-units.$code.members"
import * as route133 from "@/routes/company.people"
import * as route134 from "@/routes/company.person-external-accounts"
import * as route136 from "@/routes/company.personal-data-erasure-requests"
import * as route135 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route137 from "@/routes/company.personnel-action-events"
import * as route138 from "@/routes/company.personnel-action-executions"
import * as route139 from "@/routes/company.personnel-action-requests"
import * as route140 from "@/routes/company.personnel-actions"
import * as route141 from "@/routes/company.personnel-annotations"
import * as route142 from "@/routes/company.profile"
import * as route143 from "@/routes/company.reporting-lines.$employeeCode"
import * as route144 from "@/routes/company.resource-history.$type.$resource"
import * as route145 from "@/routes/company.unit-roles"
import * as route150 from "@/routes/company.units"
import * as route149 from "@/routes/company.units.$unit"
import * as route146 from "@/routes/company.units.$unit.members.$account"
import * as route147 from "@/routes/company.units.$unit.privacy"
import * as route148 from "@/routes/company.units.$unit.roles.$role"
import * as route151 from "@/routes/compliance.incident-deadlines"
import * as route157 from "@/routes/compliance.incidents"
import * as route156 from "@/routes/compliance.incidents.$incident"
import * as route152 from "@/routes/compliance.incidents.$incident.entries"
import * as route153 from "@/routes/compliance.incidents.$incident.judgments"
import * as route154 from "@/routes/compliance.incidents.$incident.reminders"
import * as route155 from "@/routes/compliance.incidents.$incident.reports"
import * as route158 from "@/routes/compliance.privacy-notices"
import * as route159 from "@/routes/compliance.privacy-provisions"
import * as route164 from "@/routes/compliance.privacy-requests"
import * as route160 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route161 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route162 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route163 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route165 from "@/routes/compliance.whistleblowing-access-events"
import * as route166 from "@/routes/compliance.whistleblowing-designations"
import * as route167 from "@/routes/compliance.whistleblowing-entries"
import * as route168 from "@/routes/compliance.whistleblowing-exclusions"
import * as route169 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route170 from "@/routes/compliance.whistleblowing-handlers"
import * as route171 from "@/routes/compliance.whistleblowing-notices"
import * as route172 from "@/routes/compliance.whistleblowing-report-contents"
import * as route173 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route174 from "@/routes/compliance.whistleblowing-reports"
import * as route175 from "@/routes/compliance.whistleblowing-submissions"
import * as route176 from "@/routes/compliance.whistleblowing-summaries"
import * as route182 from "@/routes/external.affiliations"
import * as route181 from "@/routes/external.affiliations.$affiliation"
import * as route178 from "@/routes/external.affiliations.$affiliation.notes"
import * as route177 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route180 from "@/routes/external.affiliations.$affiliation.roles"
import * as route179 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route184 from "@/routes/external.bank-accounts"
import * as route183 from "@/routes/external.bank-accounts.$bankAccount"
import * as route186 from "@/routes/external.contacts"
import * as route185 from "@/routes/external.contacts.$contact"
import * as route188 from "@/routes/external.counterparties"
import * as route187 from "@/routes/external.counterparties.$counterparty"
import * as route190 from "@/routes/external.credit-limits"
import * as route189 from "@/routes/external.credit-limits.effective"
import * as route200 from "@/routes/external.organizations"
import * as route196 from "@/routes/external.organizations.$organization"
import * as route191 from "@/routes/external.organizations.$organization.chart"
import * as route193 from "@/routes/external.organizations.$organization.departments"
import * as route192 from "@/routes/external.organizations.$organization.departments.$department"
import * as route195 from "@/routes/external.organizations.$organization.notes"
import * as route194 from "@/routes/external.organizations.$organization.notes.$note"
import * as route197 from "@/routes/external.organizations.registrations"
import * as route199 from "@/routes/external.organizations.relations"
import * as route198 from "@/routes/external.organizations.relations.$relation"
import * as route205 from "@/routes/external.people"
import * as route203 from "@/routes/external.people.$person"
import * as route202 from "@/routes/external.people.$person.notes"
import * as route201 from "@/routes/external.people.$person.notes.$note"
import * as route204 from "@/routes/external.people.registrations"
import * as route207 from "@/routes/external.screenings"
import * as route206 from "@/routes/external.screenings.$screening"
import * as route213 from "@/routes/goal.objectives"
import * as route208 from "@/routes/goal.objectives.$objective"
import * as route210 from "@/routes/goal.objectives.indicators"
import * as route209 from "@/routes/goal.objectives.indicators.$indicator"
import * as route212 from "@/routes/goal.objectives.measurements"
import * as route211 from "@/routes/goal.objectives.measurements.$measurement"
import * as route218 from "@/routes/governance.meetings"
import * as route217 from "@/routes/governance.meetings.$meeting"
import * as route214 from "@/routes/governance.meetings.$meeting.minutes"
import * as route215 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route216 from "@/routes/governance.meetings.$meeting.signatures"
import * as route223 from "@/routes/governance.regulations"
import * as route219 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route220 from "@/routes/governance.regulations.$regulation.events"
import * as route221 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route222 from "@/routes/governance.regulations.effective"
import * as route224 from "@/routes/governance.resolution-articles"
import * as route225 from "@/routes/governance.resolution-inspections"
import * as route226 from "@/routes/governance.shareholder-classes"
import * as route227 from "@/routes/governance.shareholder-inspections"
import * as route228 from "@/routes/governance.shareholder-movements"
import * as route229 from "@/routes/governance.shareholder-register"
import * as route232 from "@/routes/governance.shareholders"
import * as route231 from "@/routes/governance.shareholders.$shareholder"
import * as route230 from "@/routes/governance.shareholders.$shareholder.links"
import * as route235 from "@/routes/governance.written-resolutions"
import * as route234 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route233 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route239 from "@/routes/knowledge.announcements"
import * as route238 from "@/routes/knowledge.announcements.$announcement"
import * as route236 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route237 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route241 from "@/routes/knowledge.documents"
import * as route240 from "@/routes/knowledge.documents.$document"
import * as route245 from "@/routes/knowledge.files"
import * as route244 from "@/routes/knowledge.files.$file"
import * as route242 from "@/routes/knowledge.files.$file.links.$type.$record"
import * as route243 from "@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId"
import * as route251 from "@/routes/marketing.campaigns"
import * as route247 from "@/routes/marketing.campaigns.$campaign"
import * as route246 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route249 from "@/routes/marketing.campaigns.members"
import * as route248 from "@/routes/marketing.campaigns.members.additions"
import * as route250 from "@/routes/marketing.campaigns.summaries"
import * as route254 from "@/routes/marketing.leads"
import * as route253 from "@/routes/marketing.leads.$lead"
import * as route252 from "@/routes/marketing.leads.$lead.conversion"
import * as route256 from "@/routes/safety.accidents"
import * as route255 from "@/routes/safety.accidents.reports"
import * as route258 from "@/routes/safety.committees"
import * as route257 from "@/routes/safety.committees.meetings"
import * as route259 from "@/routes/safety.driving.alcohol-checks"
import * as route260 from "@/routes/safety.driving.detectors"
import * as route261 from "@/routes/safety.driving.logs"
import * as route262 from "@/routes/safety.driving.maintenances"
import * as route263 from "@/routes/safety.driving.managers"
import * as route264 from "@/routes/safety.health.access-events"
import * as route265 from "@/routes/safety.health.designations"
import * as route267 from "@/routes/safety.health.records"
import * as route266 from "@/routes/safety.health.records.$record"
import * as route273 from "@/routes/support.feedback"
import * as route270 from "@/routes/support.feedback.$feedback"
import * as route268 from "@/routes/support.feedback.$feedback.changes"
import * as route269 from "@/routes/support.feedback.$feedback.replies"
import * as route272 from "@/routes/support.feedback.labels"
import * as route271 from "@/routes/support.feedback.labels.$label"
import * as route279 from "@/routes/support.inquiries"
import * as route274 from "@/routes/support.inquiries.$inquiry.entries"
import * as route275 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route276 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route277 from "@/routes/support.inquiries.$inquiry.links"
import * as route278 from "@/routes/support.inquiries.disclosure"
import * as route287 from "@/routes/system.accounts"
import * as route286 from "@/routes/system.accounts.$accountId"
import * as route281 from "@/routes/system.accounts.$accountId.identities"
import * as route280 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route282 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route283 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route285 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route284 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route289 from "@/routes/system.applications"
import * as route288 from "@/routes/system.applications.$application"
import * as route294 from "@/routes/system.attachments"
import * as route292 from "@/routes/system.attachments.$attachmentId"
import * as route291 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route290 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route293 from "@/routes/system.attachments.purge-unlinked"
import * as route295 from "@/routes/system.audit-disclosure-policies"
import * as route297 from "@/routes/system.audit-events"
import * as route296 from "@/routes/system.audit-events.$eventId"
import * as route298 from "@/routes/system.auth.password.reset"
import * as route299 from "@/routes/system.batch-jobs"
import * as route300 from "@/routes/system.bootstrap"
import * as route302 from "@/routes/system.connectors"
import * as route301 from "@/routes/system.connectors.$connectorId"
import * as route303 from "@/routes/system.health"
import * as route304 from "@/routes/system.machine-sessions"
import * as route307 from "@/routes/system.notifications"
import * as route305 from "@/routes/system.notifications.$notification"
import * as route306 from "@/routes/system.notifications.messages"
import * as route308 from "@/routes/system.notifications.unread-count"
import * as route309 from "@/routes/system.passkey-recoveries"
import * as route310 from "@/routes/system.permission-definitions"
import * as route314 from "@/routes/system.principals"
import * as route313 from "@/routes/system.principals.$principalId"
import * as route312 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route311 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route316 from "@/routes/system.roles"
import * as route315 from "@/routes/system.roles.$roleId"
import * as route317 from "@/routes/system.step-up-grants"
import * as route319 from "@/routes/talent.development"
import * as route318 from "@/routes/talent.development.$development"
import * as route321 from "@/routes/talent.meetings"
import * as route320 from "@/routes/talent.meetings.$meeting"
import * as route323 from "@/routes/talent.recognition"
import * as route322 from "@/routes/talent.recognition.$recognition"
import * as route324 from "@/routes/talent.recruitments.applications"
import * as route325 from "@/routes/talent.recruitments.erasures"
import * as route326 from "@/routes/talent.recruitments.postings"
import * as route328 from "@/routes/talent.responses"
import * as route327 from "@/routes/talent.responses.$response"
import * as route330 from "@/routes/talent.reviews.cycles"
import * as route329 from "@/routes/talent.reviews.cycles.$cycle"
import * as route334 from "@/routes/talent.reviews.sheets"
import * as route333 from "@/routes/talent.reviews.sheets.$sheet"
import * as route331 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route332 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route336 from "@/routes/talent.surveys"
import * as route335 from "@/routes/talent.surveys.$survey"
import * as route339 from "@/routes/work.plans.phases"
import * as route338 from "@/routes/work.plans.phases.$phase"
import * as route337 from "@/routes/work.plans.phases.$phase.impact"
import * as route341 from "@/routes/work.plans.reports"
import * as route340 from "@/routes/work.plans.reports.$report"
import * as route343 from "@/routes/work.projects"
import * as route342 from "@/routes/work.projects.$record"
import * as route346 from "@/routes/work.routines.definitions"
import * as route345 from "@/routes/work.routines.definitions.$slug"
import * as route344 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route348 from "@/routes/work.routines.runs"
import * as route347 from "@/routes/work.routines.runs.$run"
import * as route360 from "@/routes/work.tasks"
import * as route359 from "@/routes/work.tasks.$task"
import * as route349 from "@/routes/work.tasks.$task.accept"
import * as route350 from "@/routes/work.tasks.$task.approve"
import * as route351 from "@/routes/work.tasks.$task.cancel"
import * as route352 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route355 from "@/routes/work.tasks.$task.handovers"
import * as route353 from "@/routes/work.tasks.$task.handovers.accept"
import * as route354 from "@/routes/work.tasks.$task.handovers.decline"
import * as route356 from "@/routes/work.tasks.$task.history"
import * as route357 from "@/routes/work.tasks.$task.results"
import * as route358 from "@/routes/work.tasks.$task.return"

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
  .get("/accounting/invoices", ...route12.GET)
  .post("/accounting/invoices", ...route12.POST)
  .get("/accounting/invoices/payments", ...route10.GET)
  .post("/accounting/invoices/payments", ...route10.POST)
  .get("/accounting/invoices/receivables", ...route11.GET)
  .get("/accounting/journals/accounts", ...route13.GET)
  .post("/accounting/journals/accounts", ...route13.POST)
  .get("/accounting/journals/entries", ...route15.GET)
  .post("/accounting/journals/entries", ...route15.POST)
  .get(
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    ...route14.GET,
  )
  .get("/accounting/journals/ledgers", ...route16.GET)
  .get("/accounting/journals/periods", ...route17.GET)
  .post("/accounting/journals/periods", ...route17.POST)
  .get("/accounting/journals/trial-balances", ...route18.GET)
  .get("/accounting/payment-requests", ...route20.GET)
  .post("/accounting/payment-requests", ...route20.POST)
  .get(
    "/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId",
    ...route19.GET,
  )
  .get("/accounting/revenue-schedules", ...route22.GET)
  .post("/accounting/revenue-schedules", ...route22.POST)
  .get("/accounting/revenue-schedules/totals", ...route21.GET)
  .post("/accounting/taxes/calculations", ...route23.POST)
  .post("/accounting/taxes/deductions", ...route24.POST)
  .get("/accounting/taxes/profiles", ...route25.GET)
  .post("/accounting/taxes/profiles", ...route25.POST)
  .get("/accounting/taxes/rules", ...route26.GET)
  .post("/app/collections", ...route31.POST)
  .post("/app/collections/exceptions", ...route27.POST)
  .post("/app/collections/grants", ...route28.POST)
  .post("/app/collections/inspect", ...route29.POST)
  .post("/app/collections/search", ...route30.POST)
  .get("/asset/bookings", ...route33.GET)
  .post("/asset/bookings", ...route33.POST)
  .delete("/asset/bookings/:booking", ...route32.DELETE)

const routePart1 = createRouteApp()
  .get("/asset/equipment", ...route35.GET)
  .post("/asset/equipment", ...route35.POST)
  .delete("/asset/equipment/:equipment", ...route34.DELETE)
  .get("/asset/licenses", ...route39.GET)
  .post("/asset/licenses", ...route39.POST)
  .get("/asset/licenses/assignments", ...route38.GET)
  .post("/asset/licenses/assignments", ...route38.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route37.DELETE)
  .delete("/asset/licenses/:license", ...route36.DELETE)
  .get("/asset/vehicles", ...route41.GET)
  .post("/asset/vehicles", ...route41.POST)
  .delete("/asset/vehicles/:vehicle", ...route40.DELETE)
  .get("/attendance/leave", ...route42.GET)
  .post("/attendance/leave", ...route42.POST)
  .get("/attendance/schedules", ...route43.GET)
  .post("/attendance/schedules", ...route43.POST)
  .get("/attendance/shifts", ...route44.GET)
  .post("/attendance/shifts", ...route44.POST)
  .get("/catalog/offerings", ...route46.GET)
  .post("/catalog/offerings", ...route46.POST)
  .delete("/catalog/offerings/:offering", ...route45.DELETE)
  .get("/catalog/price-lists", ...route48.GET)
  .post("/catalog/price-lists", ...route48.POST)
  .delete("/catalog/price-lists/:priceList", ...route47.DELETE)
  .get("/commerce/activities", ...route52.GET)
  .post("/commerce/activities", ...route52.POST)
  .get("/commerce/activities/counts", ...route50.GET)
  .get("/commerce/activities/summaries", ...route51.GET)
  .delete("/commerce/activities/:activity", ...route49.DELETE)
  .get("/commerce/contracts", ...route54.GET)
  .post("/commerce/contracts", ...route54.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route53.GET)
  .get("/commerce/inventory/items", ...route56.GET)
  .post("/commerce/inventory/items", ...route56.POST)
  .delete("/commerce/inventory/items/:item", ...route55.DELETE)
  .get("/commerce/inventory/locations", ...route58.GET)
  .post("/commerce/inventory/locations", ...route58.POST)
  .delete("/commerce/inventory/locations/:location", ...route57.DELETE)
  .get("/commerce/inventory/movements", ...route59.GET)
  .post("/commerce/inventory/movements", ...route59.POST)
  .get("/commerce/inventory/on-hand", ...route60.GET)
  .get("/commerce/inventory/stocktakes", ...route61.GET)
  .post("/commerce/inventory/stocktakes", ...route61.POST)
  .get("/commerce/inventory/valuation", ...route62.GET)
  .get("/commerce/opportunities", ...route66.GET)
  .post("/commerce/opportunities", ...route66.POST)
  .get("/commerce/opportunities/stages", ...route65.GET)
  .post("/commerce/opportunities/stages", ...route65.POST)

const routePart2 = createRouteApp()
  .delete("/commerce/opportunities/stages/:stage", ...route64.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route63.DELETE)
  .get("/commerce/orders", ...route67.GET)
  .post("/commerce/orders", ...route67.POST)
  .get("/commerce/purchases", ...route68.GET)
  .post("/commerce/purchases", ...route68.POST)
  .get("/commerce/quotations", ...route69.GET)
  .post("/commerce/quotations", ...route69.POST)
  .get("/commerce/signatures", ...route71.GET)
  .post("/commerce/signatures", ...route71.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route70.GET,
  )
  .get("/commerce/targets", ...route76.GET)
  .post("/commerce/targets", ...route76.POST)
  .get("/commerce/targets/snapshots", ...route75.GET)
  .post("/commerce/targets/snapshots", ...route75.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route74.DELETE)
  .delete("/commerce/targets/:target", ...route73.DELETE)
  .get("/commerce/targets/:target/outlook", ...route72.GET)
  .get("/company/account-directory", ...route77.GET)
  .get("/company/account-employee-links", ...route78.GET)
  .post("/company/account-employee-links", ...route78.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route87.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route87.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route84.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route85.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route86.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route88.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route83.GET,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route83.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route79.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route80.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route81.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route82.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route91.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route91.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route89.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route89.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route89.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route90.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route90.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route93.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route93.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route92.DELETE,
)

const routePart25 = createRouteApp()
  .post("/company/audit-event-exports", ...route94.POST)
  .get("/company/audit-events", ...route96.GET)
  .get("/company/audit-events/:eventId", ...route95.GET)
  .post("/company/authority-resolutions", ...route97.POST)
  .post("/company/bootstrap", ...route98.POST)
  .get("/company/calendars", ...route101.GET)
  .post("/company/calendars", ...route101.POST)
  .get("/company/calendars/business-days", ...route100.GET)
  .delete("/company/calendars/:calendar", ...route99.DELETE)
  .get("/company/capabilities", ...route102.GET)
  .get("/company/changes", ...route103.GET)
  .get("/company/current-profile", ...route104.GET)
  .get("/company/dashboard", ...route106.GET)
  .get("/company/dashboard/management", ...route105.GET)
  .get("/company/definitions", ...route107.GET)
  .post("/company/definitions", ...route107.POST)
  .get("/company/employee-directory", ...route109.GET)
  .get("/company/employee-directory/:code", ...route108.GET)
  .put("/company/employee-directory/:code", ...route108.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route110.GET)
  .get("/company/employee-lifecycle/:code/state", ...route111.GET)
  .post("/company/employee-registrations", ...route112.POST)
  .get("/company/employees", ...route113.GET)
  .post("/company/employees", ...route113.POST)
  .get("/company/employment-start-corrections", ...route114.GET)
  .post("/company/employment-start-corrections", ...route114.POST)
  .get("/company/employments", ...route115.GET)
  .post("/company/employments", ...route115.POST)
  .post("/company/external-identity-imports", ...route116.POST)
  .get("/company/features", ...route117.GET)
  .get("/company/grade-assignment-history", ...route118.GET)
  .get("/company/inbox/counts", ...route119.GET)
  .get("/company/my-direct-reports", ...route120.GET)
  .get("/company/my-organization-units", ...route121.GET)
  .get("/company/my-profile", ...route122.GET)
  .put("/company/my-profile", ...route122.PUT)
  .get("/company/my-unit-access", ...route123.GET)
  .post("/company/notifications", ...route124.POST)
  .get("/company/officers", ...route125.GET)
  .post("/company/officers", ...route125.POST)
  .post("/company/organization-changes", ...route126.POST)
  .get("/company/organization-profile", ...route127.GET)
  .put("/company/organization-profile", ...route127.PUT)
  .get("/company/organization-snapshots", ...route128.GET)
  .get("/company/organization-tree", ...route129.GET)
  .get("/company/organization-units", ...route132.GET)
  .post("/company/organization-units", ...route132.POST)
  .get("/company/organization-units/:code", ...route131.GET)

const routePart26 = createRouteApp()
  .put("/company/organization-units/:code", ...route131.PUT)
  .delete("/company/organization-units/:code", ...route131.DELETE)
  .get("/company/organization-units/:code/members", ...route130.GET)
  .get("/company/people", ...route133.GET)
  .post("/company/people", ...route133.POST)
  .get("/company/person-external-accounts", ...route134.GET)
  .post("/company/person-external-accounts", ...route134.POST)
  .post("/company/personal-data-erasure-requests", ...route136.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route135.POST,
  )
  .get("/company/personnel-action-events", ...route137.GET)
  .post("/company/personnel-action-executions", ...route138.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route139.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route139.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route140.GET)
  .get("/company/personnel-annotations", ...route141.GET)
  .get("/company/profile", ...route142.GET)
  .post("/company/profile", ...route142.POST)
  .get("/company/reporting-lines/:employeeCode", ...route143.GET)
  .get("/company/resource-history/:type/:resource", ...route144.GET)
  .get("/company/unit-roles", ...route145.GET)
  .get("/company/units", ...route150.GET)
  .post("/company/units", ...route150.POST)
  .get("/company/units/:unit", ...route149.GET)
  .put("/company/units/:unit", ...route149.PUT)
  .put("/company/units/:unit/members/:account", ...route146.PUT)
  .delete("/company/units/:unit/members/:account", ...route146.DELETE)
  .put("/company/units/:unit/privacy", ...route147.PUT)
  .put("/company/units/:unit/roles/:role", ...route148.PUT)
  .delete("/company/units/:unit/roles/:role", ...route148.DELETE)
  .get("/compliance/incident-deadlines", ...route151.GET)
  .get("/compliance/incidents", ...route157.GET)
  .post("/compliance/incidents", ...route157.POST)
  .get("/compliance/incidents/:incident", ...route156.GET)
  .get("/compliance/incidents/:incident/entries", ...route152.GET)
  .post("/compliance/incidents/:incident/entries", ...route152.POST)
  .post("/compliance/incidents/:incident/judgments", ...route153.POST)
  .post("/compliance/incidents/:incident/reminders", ...route154.POST)
  .post("/compliance/incidents/:incident/reports", ...route155.POST)
  .get("/compliance/privacy-notices", ...route158.GET)
  .post("/compliance/privacy-notices", ...route158.POST)
  .get("/compliance/privacy-provisions", ...route159.GET)
  .post("/compliance/privacy-provisions", ...route159.POST)
  .get("/compliance/privacy-requests", ...route164.GET)
  .post("/compliance/privacy-requests", ...route164.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route160.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route160.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route161.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route162.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route163.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route163.POST)
  .get("/compliance/whistleblowing-access-events", ...route165.GET)
  .get("/compliance/whistleblowing-designations", ...route166.GET)
  .post("/compliance/whistleblowing-designations", ...route166.POST)
  .post("/compliance/whistleblowing-entries", ...route167.POST)
  .get("/compliance/whistleblowing-exclusions", ...route168.GET)
  .post("/compliance/whistleblowing-exclusions", ...route168.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route169.POST)
  .get("/compliance/whistleblowing-handlers", ...route170.GET)
  .get("/compliance/whistleblowing-notices", ...route171.GET)
  .post("/compliance/whistleblowing-notices", ...route171.POST)
  .get("/compliance/whistleblowing-report-contents", ...route172.GET)

const routePart30 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route173.POST)
  .get("/compliance/whistleblowing-reports", ...route174.GET)
  .post("/compliance/whistleblowing-submissions", ...route175.POST)
  .get("/compliance/whistleblowing-summaries", ...route176.GET)
  .get("/external/affiliations", ...route182.GET)
  .post("/external/affiliations", ...route182.POST)
  .delete("/external/affiliations/:affiliation", ...route181.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route178.GET)
  .post("/external/affiliations/:affiliation/notes", ...route178.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route177.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route180.GET)
  .post("/external/affiliations/:affiliation/roles", ...route180.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route179.DELETE)
  .get("/external/bank-accounts", ...route184.GET)
  .post("/external/bank-accounts", ...route184.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route183.DELETE)
  .get("/external/contacts", ...route186.GET)
  .post("/external/contacts", ...route186.POST)
  .delete("/external/contacts/:contact", ...route185.DELETE)
  .get("/external/counterparties", ...route188.GET)
  .post("/external/counterparties", ...route188.POST)
  .delete("/external/counterparties/:counterparty", ...route187.DELETE)
  .get("/external/credit-limits", ...route190.GET)
  .post("/external/credit-limits", ...route190.POST)
  .get("/external/credit-limits/effective", ...route189.GET)
  .get("/external/organizations", ...route200.GET)
  .post("/external/organizations", ...route200.POST)
  .post("/external/organizations/registrations", ...route197.POST)
  .get("/external/organizations/relations", ...route199.GET)
  .post("/external/organizations/relations", ...route199.POST)
  .delete("/external/organizations/relations/:relation", ...route198.DELETE)
  .delete("/external/organizations/:organization", ...route196.DELETE)
  .get("/external/organizations/:organization/chart", ...route191.GET)
  .get("/external/organizations/:organization/departments", ...route193.GET)
  .post("/external/organizations/:organization/departments", ...route193.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route192.DELETE)
  .get("/external/organizations/:organization/notes", ...route195.GET)
  .post("/external/organizations/:organization/notes", ...route195.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route194.DELETE)
  .get("/external/people", ...route205.GET)
  .post("/external/people", ...route205.POST)
  .post("/external/people/registrations", ...route204.POST)
  .delete("/external/people/:person", ...route203.DELETE)
  .get("/external/people/:person/notes", ...route202.GET)
  .post("/external/people/:person/notes", ...route202.POST)
  .delete("/external/people/:person/notes/:note", ...route201.DELETE)
  .get("/external/screenings", ...route207.GET)
  .post("/external/screenings", ...route207.POST)

const routePart31 = createRouteApp()
  .delete("/external/screenings/:screening", ...route206.DELETE)
  .get("/goal/objectives", ...route213.GET)
  .post("/goal/objectives", ...route213.POST)
  .get("/goal/objectives/indicators", ...route210.GET)
  .post("/goal/objectives/indicators", ...route210.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route209.DELETE)
  .get("/goal/objectives/measurements", ...route212.GET)
  .post("/goal/objectives/measurements", ...route212.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route211.DELETE)
  .delete("/goal/objectives/:objective", ...route208.DELETE)
  .get("/governance/meetings", ...route218.GET)
  .post("/governance/meetings", ...route218.POST)
  .get("/governance/meetings/:meeting", ...route217.GET)
  .post("/governance/meetings/:meeting/minutes", ...route214.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route215.POST)
  .post("/governance/meetings/:meeting/signatures", ...route216.POST)
  .get("/governance/regulations", ...route223.GET)
  .post("/governance/regulations", ...route223.POST)
  .get("/governance/regulations/effective", ...route222.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route219.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route219.POST)
  .get("/governance/regulations/:regulation/events", ...route220.GET)
  .post("/governance/regulations/:regulation/events", ...route220.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route221.GET,
  )
  .get("/governance/resolution-articles", ...route224.GET)
  .post("/governance/resolution-articles", ...route224.POST)
  .get("/governance/resolution-inspections", ...route225.GET)
  .post("/governance/resolution-inspections", ...route225.POST)
  .get("/governance/shareholder-classes", ...route226.GET)
  .post("/governance/shareholder-classes", ...route226.POST)
  .get("/governance/shareholder-inspections", ...route227.GET)
  .post("/governance/shareholder-inspections", ...route227.POST)
  .get("/governance/shareholder-movements", ...route228.GET)
  .post("/governance/shareholder-movements", ...route228.POST)
  .get("/governance/shareholder-register", ...route229.GET)
  .get("/governance/shareholders", ...route232.GET)
  .post("/governance/shareholders", ...route232.POST)
  .get("/governance/shareholders/:shareholder", ...route231.GET)
  .post("/governance/shareholders/:shareholder/links", ...route230.POST)
  .get("/governance/written-resolutions", ...route235.GET)
  .post("/governance/written-resolutions", ...route235.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route234.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route233.POST)
  .get("/knowledge/announcements", ...route239.GET)
  .post("/knowledge/announcements", ...route239.POST)
  .delete("/knowledge/announcements/:announcement", ...route238.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route236.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route236.POST)

const routePart32 = createRouteApp()
  .post("/knowledge/announcements/:announcement/reminders", ...route237.POST)
  .get("/knowledge/documents", ...route241.GET)
  .post("/knowledge/documents", ...route241.POST)
  .delete("/knowledge/documents/:document", ...route240.DELETE)
  .get("/knowledge/files", ...route245.GET)
  .post("/knowledge/files", ...route245.POST)
  .delete("/knowledge/files/:file", ...route244.DELETE)
  .put("/knowledge/files/:file/links/:type/:record", ...route242.PUT)
  .delete("/knowledge/files/:file/links/:type/:record", ...route242.DELETE)
  .get("/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", ...route243.GET)
  .get("/marketing/campaigns", ...route251.GET)
  .post("/marketing/campaigns", ...route251.POST)
  .get("/marketing/campaigns/members", ...route249.GET)
  .post("/marketing/campaigns/members", ...route249.POST)
  .post("/marketing/campaigns/members/additions", ...route248.POST)
  .get("/marketing/campaigns/summaries", ...route250.GET)
  .delete("/marketing/campaigns/:campaign", ...route247.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route246.DELETE)
  .get("/marketing/leads", ...route254.GET)
  .post("/marketing/leads", ...route254.POST)
  .delete("/marketing/leads/:lead", ...route253.DELETE)
  .post("/marketing/leads/:lead/conversion", ...route252.POST)
  .get("/safety/accidents", ...route256.GET)
  .post("/safety/accidents", ...route256.POST)
  .get("/safety/accidents/reports", ...route255.GET)
  .post("/safety/accidents/reports", ...route255.POST)
  .get("/safety/committees", ...route258.GET)
  .post("/safety/committees", ...route258.POST)
  .get("/safety/committees/meetings", ...route257.GET)
  .post("/safety/committees/meetings", ...route257.POST)
  .get("/safety/driving/alcohol-checks", ...route259.GET)
  .post("/safety/driving/alcohol-checks", ...route259.POST)
  .get("/safety/driving/detectors", ...route260.GET)
  .post("/safety/driving/detectors", ...route260.POST)
  .get("/safety/driving/logs", ...route261.GET)
  .post("/safety/driving/logs", ...route261.POST)
  .get("/safety/driving/maintenances", ...route262.GET)
  .post("/safety/driving/maintenances", ...route262.POST)
  .get("/safety/driving/managers", ...route263.GET)
  .post("/safety/driving/managers", ...route263.POST)
  .get("/safety/health/access-events", ...route264.GET)
  .get("/safety/health/designations", ...route265.GET)
  .post("/safety/health/designations", ...route265.POST)
  .get("/safety/health/records", ...route267.GET)
  .post("/safety/health/records", ...route267.POST)
  .get("/safety/health/records/:record", ...route266.GET)
  .get("/support/feedback", ...route273.GET)
  .post("/support/feedback", ...route273.POST)

const routePart33 = createRouteApp()
  .get("/support/feedback/labels", ...route272.GET)
  .post("/support/feedback/labels", ...route272.POST)
  .delete("/support/feedback/labels/:label", ...route271.DELETE)
  .delete("/support/feedback/:feedback", ...route270.DELETE)
  .post("/support/feedback/:feedback/changes", ...route268.POST)
  .get("/support/feedback/:feedback/replies", ...route269.GET)
  .post("/support/feedback/:feedback/replies", ...route269.POST)
  .get("/support/inquiries", ...route279.GET)
  .post("/support/inquiries", ...route279.POST)
  .get("/support/inquiries/disclosure", ...route278.GET)
  .get("/support/inquiries/:inquiry/entries", ...route274.GET)
  .post("/support/inquiries/:inquiry/entries", ...route274.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route275.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route276.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route276.POST)
  .get("/support/inquiries/:inquiry/links", ...route277.GET)
  .post("/support/inquiries/:inquiry/links", ...route277.POST)
  .get("/system/accounts", ...route287.GET)
  .post("/system/accounts", ...route287.POST)
  .get("/system/accounts/:accountId", ...route286.GET)
  .patch("/system/accounts/:accountId", ...route286.PATCH)
  .get("/system/accounts/:accountId/identities", ...route281.GET)
  .post("/system/accounts/:accountId/identities", ...route281.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route280.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route280.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route282.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route283.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route285.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route285.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route284.DELETE)
  .get("/system/applications", ...route289.GET)
  .post("/system/applications", ...route289.POST)
  .patch("/system/applications/:application", ...route288.PATCH)
  .post("/system/attachments", ...route294.POST)
  .post("/system/attachments/purge-unlinked", ...route293.POST)
  .get("/system/attachments/:attachmentId", ...route292.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route291.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route291.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route290.POST)
  .get("/system/audit-disclosure-policies", ...route295.GET)
  .post("/system/audit-disclosure-policies", ...route295.POST)
  .get("/system/audit-events", ...route297.GET)
  .get("/system/audit-events/:eventId", ...route296.GET)
  .post("/system/auth/password/reset", ...route298.POST)
  .patch("/system/auth/password/reset", ...route298.PATCH)
  .get("/system/batch-jobs", ...route299.GET)
  .post("/system/bootstrap", ...route300.POST)
  .get("/system/connectors", ...route302.GET)

const routePart34 = createRouteApp()
  .post("/system/connectors", ...route302.POST)
  .patch("/system/connectors/:connectorId", ...route301.PATCH)
  .get("/system/health", ...route303.GET)
  .post("/system/machine-sessions", ...route304.POST)
  .get("/system/notifications", ...route307.GET)
  .post("/system/notifications", ...route307.POST)
  .patch("/system/notifications", ...route307.PATCH)
  .get("/system/notifications/messages", ...route306.GET)
  .post("/system/notifications/messages", ...route306.POST)
  .get("/system/notifications/unread-count", ...route308.GET)
  .get("/system/notifications/:notification", ...route305.GET)
  .patch("/system/notifications/:notification", ...route305.PATCH)
  .delete("/system/notifications/:notification", ...route305.DELETE)
  .post("/system/passkey-recoveries", ...route309.POST)
  .get("/system/permission-definitions", ...route310.GET)
  .get("/system/principals", ...route314.GET)
  .post("/system/principals", ...route314.POST)
  .get("/system/principals/:principalId", ...route313.GET)
  .patch("/system/principals/:principalId", ...route313.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route312.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route312.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route311.DELETE)
  .get("/system/roles", ...route316.GET)
  .post("/system/roles", ...route316.POST)
  .get("/system/roles/:roleId", ...route315.GET)
  .patch("/system/roles/:roleId", ...route315.PATCH)
  .delete("/system/roles/:roleId", ...route315.DELETE)
  .post("/system/step-up-grants", ...route317.POST)
  .get("/talent/development", ...route319.GET)
  .post("/talent/development", ...route319.POST)
  .delete("/talent/development/:development", ...route318.DELETE)
  .get("/talent/meetings", ...route321.GET)
  .post("/talent/meetings", ...route321.POST)
  .delete("/talent/meetings/:meeting", ...route320.DELETE)
  .get("/talent/recognition", ...route323.GET)
  .post("/talent/recognition", ...route323.POST)
  .delete("/talent/recognition/:recognition", ...route322.DELETE)
  .get("/talent/recruitments/applications", ...route324.GET)
  .post("/talent/recruitments/applications", ...route324.POST)
  .get("/talent/recruitments/erasures", ...route325.GET)
  .post("/talent/recruitments/erasures", ...route325.POST)
  .get("/talent/recruitments/postings", ...route326.GET)
  .post("/talent/recruitments/postings", ...route326.POST)
  .get("/talent/responses", ...route328.GET)
  .post("/talent/responses", ...route328.POST)
  .delete("/talent/responses/:response", ...route327.DELETE)
  .get("/talent/reviews/cycles", ...route330.GET)
  .post("/talent/reviews/cycles", ...route330.POST)

const routePart35 = createRouteApp()
  .get("/talent/reviews/cycles/:cycle", ...route329.GET)
  .get("/talent/reviews/sheets", ...route334.GET)
  .post("/talent/reviews/sheets", ...route334.POST)
  .get("/talent/reviews/sheets/:sheet", ...route333.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route331.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route332.GET)
  .get("/talent/surveys", ...route336.GET)
  .post("/talent/surveys", ...route336.POST)
  .delete("/talent/surveys/:survey", ...route335.DELETE)
  .get("/work/plans/phases", ...route339.GET)
  .post("/work/plans/phases", ...route339.POST)
  .delete("/work/plans/phases/:phase", ...route338.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route337.GET)
  .get("/work/plans/reports", ...route341.GET)
  .post("/work/plans/reports", ...route341.POST)
  .delete("/work/plans/reports/:report", ...route340.DELETE)
  .get("/work/projects", ...route343.GET)
  .post("/work/projects", ...route343.POST)
  .delete("/work/projects/:record", ...route342.DELETE)
  .get("/work/routines/definitions", ...route346.GET)
  .post("/work/routines/definitions", ...route346.POST)
  .delete("/work/routines/definitions/:slug", ...route345.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route344.POST)
  .get("/work/routines/runs", ...route348.GET)
  .post("/work/routines/runs", ...route348.POST)
  .delete("/work/routines/runs/:run", ...route347.DELETE)
  .get("/work/tasks", ...route360.GET)
  .post("/work/tasks", ...route360.POST)
  .get("/work/tasks/:task", ...route359.GET)
  .delete("/work/tasks/:task", ...route359.DELETE)
  .post("/work/tasks/:task/accept", ...route349.POST)
  .post("/work/tasks/:task/approve", ...route350.POST)
  .post("/work/tasks/:task/cancel", ...route351.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route352.GET)
  .post("/work/tasks/:task/handovers", ...route355.POST)
  .post("/work/tasks/:task/handovers/accept", ...route353.POST)
  .post("/work/tasks/:task/handovers/decline", ...route354.POST)
  .get("/work/tasks/:task/history", ...route356.GET)
  .post("/work/tasks/:task/results", ...route357.POST)
  .post("/work/tasks/:task/return", ...route358.POST)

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
