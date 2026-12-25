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
import * as route99 from "@/routes/company.capabilities"
import * as route100 from "@/routes/company.changes"
import * as route101 from "@/routes/company.current-profile"
import * as route103 from "@/routes/company.dashboard"
import * as route102 from "@/routes/company.dashboard.management"
import * as route104 from "@/routes/company.definitions"
import * as route106 from "@/routes/company.employee-directory"
import * as route105 from "@/routes/company.employee-directory.$code"
import * as route107 from "@/routes/company.employee-lifecycle.$code.events"
import * as route108 from "@/routes/company.employee-lifecycle.$code.state"
import * as route109 from "@/routes/company.employee-registrations"
import * as route110 from "@/routes/company.employees"
import * as route111 from "@/routes/company.employment-start-corrections"
import * as route112 from "@/routes/company.employments"
import * as route113 from "@/routes/company.external-identity-imports"
import * as route114 from "@/routes/company.features"
import * as route115 from "@/routes/company.grade-assignment-history"
import * as route116 from "@/routes/company.inbox.counts"
import * as route117 from "@/routes/company.my-direct-reports"
import * as route118 from "@/routes/company.my-organization-units"
import * as route119 from "@/routes/company.my-profile"
import * as route120 from "@/routes/company.my-unit-access"
import * as route121 from "@/routes/company.notifications"
import * as route122 from "@/routes/company.officers"
import * as route123 from "@/routes/company.organization-changes"
import * as route124 from "@/routes/company.organization-profile"
import * as route125 from "@/routes/company.organization-snapshots"
import * as route126 from "@/routes/company.organization-tree"
import * as route129 from "@/routes/company.organization-units"
import * as route128 from "@/routes/company.organization-units.$code"
import * as route127 from "@/routes/company.organization-units.$code.members"
import * as route130 from "@/routes/company.people"
import * as route131 from "@/routes/company.person-external-accounts"
import * as route133 from "@/routes/company.personal-data-erasure-requests"
import * as route132 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route134 from "@/routes/company.personnel-action-events"
import * as route135 from "@/routes/company.personnel-action-executions"
import * as route136 from "@/routes/company.personnel-action-requests"
import * as route137 from "@/routes/company.personnel-actions"
import * as route138 from "@/routes/company.personnel-annotations"
import * as route139 from "@/routes/company.profile"
import * as route140 from "@/routes/company.reporting-lines.$employeeCode"
import * as route141 from "@/routes/company.resource-history.$type.$resource"
import * as route142 from "@/routes/company.unit-roles"
import * as route147 from "@/routes/company.units"
import * as route146 from "@/routes/company.units.$unit"
import * as route143 from "@/routes/company.units.$unit.members.$account"
import * as route144 from "@/routes/company.units.$unit.privacy"
import * as route145 from "@/routes/company.units.$unit.roles.$role"
import * as route148 from "@/routes/compliance.incident-deadlines"
import * as route154 from "@/routes/compliance.incidents"
import * as route153 from "@/routes/compliance.incidents.$incident"
import * as route149 from "@/routes/compliance.incidents.$incident.entries"
import * as route150 from "@/routes/compliance.incidents.$incident.judgments"
import * as route151 from "@/routes/compliance.incidents.$incident.reminders"
import * as route152 from "@/routes/compliance.incidents.$incident.reports"
import * as route155 from "@/routes/compliance.privacy-notices"
import * as route156 from "@/routes/compliance.privacy-provisions"
import * as route161 from "@/routes/compliance.privacy-requests"
import * as route157 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route158 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route159 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route160 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route162 from "@/routes/compliance.whistleblowing-access-events"
import * as route163 from "@/routes/compliance.whistleblowing-designations"
import * as route164 from "@/routes/compliance.whistleblowing-entries"
import * as route165 from "@/routes/compliance.whistleblowing-exclusions"
import * as route166 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route167 from "@/routes/compliance.whistleblowing-handlers"
import * as route168 from "@/routes/compliance.whistleblowing-notices"
import * as route169 from "@/routes/compliance.whistleblowing-report-contents"
import * as route170 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route171 from "@/routes/compliance.whistleblowing-reports"
import * as route172 from "@/routes/compliance.whistleblowing-submissions"
import * as route173 from "@/routes/compliance.whistleblowing-summaries"
import * as route179 from "@/routes/external.affiliations"
import * as route178 from "@/routes/external.affiliations.$affiliation"
import * as route175 from "@/routes/external.affiliations.$affiliation.notes"
import * as route174 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route177 from "@/routes/external.affiliations.$affiliation.roles"
import * as route176 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route181 from "@/routes/external.bank-accounts"
import * as route180 from "@/routes/external.bank-accounts.$bankAccount"
import * as route183 from "@/routes/external.contacts"
import * as route182 from "@/routes/external.contacts.$contact"
import * as route185 from "@/routes/external.counterparties"
import * as route184 from "@/routes/external.counterparties.$counterparty"
import * as route187 from "@/routes/external.credit-limits"
import * as route186 from "@/routes/external.credit-limits.effective"
import * as route197 from "@/routes/external.organizations"
import * as route193 from "@/routes/external.organizations.$organization"
import * as route188 from "@/routes/external.organizations.$organization.chart"
import * as route190 from "@/routes/external.organizations.$organization.departments"
import * as route189 from "@/routes/external.organizations.$organization.departments.$department"
import * as route192 from "@/routes/external.organizations.$organization.notes"
import * as route191 from "@/routes/external.organizations.$organization.notes.$note"
import * as route194 from "@/routes/external.organizations.registrations"
import * as route196 from "@/routes/external.organizations.relations"
import * as route195 from "@/routes/external.organizations.relations.$relation"
import * as route202 from "@/routes/external.people"
import * as route200 from "@/routes/external.people.$person"
import * as route199 from "@/routes/external.people.$person.notes"
import * as route198 from "@/routes/external.people.$person.notes.$note"
import * as route201 from "@/routes/external.people.registrations"
import * as route204 from "@/routes/external.screenings"
import * as route203 from "@/routes/external.screenings.$screening"
import * as route210 from "@/routes/goal.objectives"
import * as route205 from "@/routes/goal.objectives.$objective"
import * as route207 from "@/routes/goal.objectives.indicators"
import * as route206 from "@/routes/goal.objectives.indicators.$indicator"
import * as route209 from "@/routes/goal.objectives.measurements"
import * as route208 from "@/routes/goal.objectives.measurements.$measurement"
import * as route215 from "@/routes/governance.meetings"
import * as route214 from "@/routes/governance.meetings.$meeting"
import * as route211 from "@/routes/governance.meetings.$meeting.minutes"
import * as route212 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route213 from "@/routes/governance.meetings.$meeting.signatures"
import * as route220 from "@/routes/governance.regulations"
import * as route216 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route217 from "@/routes/governance.regulations.$regulation.events"
import * as route218 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route219 from "@/routes/governance.regulations.effective"
import * as route221 from "@/routes/governance.resolution-articles"
import * as route222 from "@/routes/governance.resolution-inspections"
import * as route223 from "@/routes/governance.shareholder-classes"
import * as route224 from "@/routes/governance.shareholder-inspections"
import * as route225 from "@/routes/governance.shareholder-movements"
import * as route226 from "@/routes/governance.shareholder-register"
import * as route229 from "@/routes/governance.shareholders"
import * as route228 from "@/routes/governance.shareholders.$shareholder"
import * as route227 from "@/routes/governance.shareholders.$shareholder.links"
import * as route232 from "@/routes/governance.written-resolutions"
import * as route231 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route230 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route236 from "@/routes/knowledge.announcements"
import * as route235 from "@/routes/knowledge.announcements.$announcement"
import * as route233 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route234 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route238 from "@/routes/knowledge.documents"
import * as route237 from "@/routes/knowledge.documents.$document"
import * as route244 from "@/routes/marketing.campaigns"
import * as route240 from "@/routes/marketing.campaigns.$campaign"
import * as route239 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route242 from "@/routes/marketing.campaigns.members"
import * as route241 from "@/routes/marketing.campaigns.members.additions"
import * as route243 from "@/routes/marketing.campaigns.summaries"
import * as route247 from "@/routes/marketing.leads"
import * as route246 from "@/routes/marketing.leads.$lead"
import * as route245 from "@/routes/marketing.leads.$lead.conversion"
import * as route249 from "@/routes/safety.accidents"
import * as route248 from "@/routes/safety.accidents.reports"
import * as route251 from "@/routes/safety.committees"
import * as route250 from "@/routes/safety.committees.meetings"
import * as route252 from "@/routes/safety.driving.alcohol-checks"
import * as route253 from "@/routes/safety.driving.detectors"
import * as route254 from "@/routes/safety.driving.logs"
import * as route255 from "@/routes/safety.driving.maintenances"
import * as route256 from "@/routes/safety.driving.managers"
import * as route257 from "@/routes/safety.health.access-events"
import * as route258 from "@/routes/safety.health.designations"
import * as route260 from "@/routes/safety.health.records"
import * as route259 from "@/routes/safety.health.records.$record"
import * as route266 from "@/routes/support.inquiries"
import * as route261 from "@/routes/support.inquiries.$inquiry.entries"
import * as route262 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route263 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route264 from "@/routes/support.inquiries.$inquiry.links"
import * as route265 from "@/routes/support.inquiries.disclosure"
import * as route274 from "@/routes/system.accounts"
import * as route273 from "@/routes/system.accounts.$accountId"
import * as route268 from "@/routes/system.accounts.$accountId.identities"
import * as route267 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route269 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route270 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route272 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route271 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route279 from "@/routes/system.attachments"
import * as route277 from "@/routes/system.attachments.$attachmentId"
import * as route276 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route275 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route278 from "@/routes/system.attachments.purge-unlinked"
import * as route280 from "@/routes/system.audit-disclosure-policies"
import * as route282 from "@/routes/system.audit-events"
import * as route281 from "@/routes/system.audit-events.$eventId"
import * as route283 from "@/routes/system.auth.password.reset"
import * as route284 from "@/routes/system.batch-jobs"
import * as route285 from "@/routes/system.bootstrap"
import * as route287 from "@/routes/system.connectors"
import * as route286 from "@/routes/system.connectors.$connectorId"
import * as route288 from "@/routes/system.health"
import * as route289 from "@/routes/system.machine-sessions"
import * as route291 from "@/routes/system.notifications"
import * as route290 from "@/routes/system.notifications.$notification"
import * as route292 from "@/routes/system.notifications.unread-count"
import * as route293 from "@/routes/system.passkey-recoveries"
import * as route294 from "@/routes/system.permission-definitions"
import * as route298 from "@/routes/system.principals"
import * as route297 from "@/routes/system.principals.$principalId"
import * as route296 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route295 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route299 from "@/routes/system.proposals.$number.versions.$version"
import * as route301 from "@/routes/system.roles"
import * as route300 from "@/routes/system.roles.$roleId"
import * as route302 from "@/routes/system.step-up-grants"
import * as route304 from "@/routes/talent.development"
import * as route303 from "@/routes/talent.development.$development"
import * as route306 from "@/routes/talent.meetings"
import * as route305 from "@/routes/talent.meetings.$meeting"
import * as route308 from "@/routes/talent.recognition"
import * as route307 from "@/routes/talent.recognition.$recognition"
import * as route309 from "@/routes/talent.recruitments.applications"
import * as route310 from "@/routes/talent.recruitments.erasures"
import * as route311 from "@/routes/talent.recruitments.postings"
import * as route313 from "@/routes/talent.responses"
import * as route312 from "@/routes/talent.responses.$response"
import * as route315 from "@/routes/talent.reviews.cycles"
import * as route314 from "@/routes/talent.reviews.cycles.$cycle"
import * as route319 from "@/routes/talent.reviews.sheets"
import * as route318 from "@/routes/talent.reviews.sheets.$sheet"
import * as route316 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route317 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route321 from "@/routes/talent.surveys"
import * as route320 from "@/routes/talent.surveys.$survey"
import * as route324 from "@/routes/work.plans.phases"
import * as route323 from "@/routes/work.plans.phases.$phase"
import * as route322 from "@/routes/work.plans.phases.$phase.impact"
import * as route326 from "@/routes/work.plans.reports"
import * as route325 from "@/routes/work.plans.reports.$report"
import * as route328 from "@/routes/work.projects"
import * as route327 from "@/routes/work.projects.$record"
import * as route331 from "@/routes/work.routines.definitions"
import * as route330 from "@/routes/work.routines.definitions.$slug"
import * as route329 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route333 from "@/routes/work.routines.runs"
import * as route332 from "@/routes/work.routines.runs.$run"
import * as route345 from "@/routes/work.tasks"
import * as route344 from "@/routes/work.tasks.$task"
import * as route334 from "@/routes/work.tasks.$task.accept"
import * as route335 from "@/routes/work.tasks.$task.approve"
import * as route336 from "@/routes/work.tasks.$task.cancel"
import * as route337 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route340 from "@/routes/work.tasks.$task.handovers"
import * as route338 from "@/routes/work.tasks.$task.handovers.accept"
import * as route339 from "@/routes/work.tasks.$task.handovers.decline"
import * as route341 from "@/routes/work.tasks.$task.history"
import * as route342 from "@/routes/work.tasks.$task.results"
import * as route343 from "@/routes/work.tasks.$task.return"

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

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route83.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route83.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route79.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route80.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route81.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route82.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route91.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route91.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route89.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route89.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route89.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route90.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route90.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route93.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route93.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route92.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route94.POST)
  .get("/company/audit-events", ...route96.GET)
  .get("/company/audit-events/:eventId", ...route95.GET)
  .post("/company/authority-resolutions", ...route97.POST)
  .post("/company/bootstrap", ...route98.POST)
  .get("/company/capabilities", ...route99.GET)
  .get("/company/changes", ...route100.GET)
  .get("/company/current-profile", ...route101.GET)
  .get("/company/dashboard", ...route103.GET)
  .get("/company/dashboard/management", ...route102.GET)
  .get("/company/definitions", ...route104.GET)
  .post("/company/definitions", ...route104.POST)
  .get("/company/employee-directory", ...route106.GET)
  .get("/company/employee-directory/:code", ...route105.GET)
  .put("/company/employee-directory/:code", ...route105.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route107.GET)
  .get("/company/employee-lifecycle/:code/state", ...route108.GET)
  .post("/company/employee-registrations", ...route109.POST)
  .get("/company/employees", ...route110.GET)
  .post("/company/employees", ...route110.POST)
  .get("/company/employment-start-corrections", ...route111.GET)
  .post("/company/employment-start-corrections", ...route111.POST)
  .get("/company/employments", ...route112.GET)
  .post("/company/employments", ...route112.POST)
  .post("/company/external-identity-imports", ...route113.POST)
  .get("/company/features", ...route114.GET)
  .get("/company/grade-assignment-history", ...route115.GET)
  .get("/company/inbox/counts", ...route116.GET)
  .get("/company/my-direct-reports", ...route117.GET)
  .get("/company/my-organization-units", ...route118.GET)
  .get("/company/my-profile", ...route119.GET)
  .put("/company/my-profile", ...route119.PUT)
  .get("/company/my-unit-access", ...route120.GET)
  .post("/company/notifications", ...route121.POST)
  .get("/company/officers", ...route122.GET)
  .post("/company/officers", ...route122.POST)
  .post("/company/organization-changes", ...route123.POST)
  .get("/company/organization-profile", ...route124.GET)
  .put("/company/organization-profile", ...route124.PUT)
  .get("/company/organization-snapshots", ...route125.GET)
  .get("/company/organization-tree", ...route126.GET)
  .get("/company/organization-units", ...route129.GET)
  .post("/company/organization-units", ...route129.POST)
  .get("/company/organization-units/:code", ...route128.GET)
  .put("/company/organization-units/:code", ...route128.PUT)
  .delete("/company/organization-units/:code", ...route128.DELETE)
  .get("/company/organization-units/:code/members", ...route127.GET)
  .get("/company/people", ...route130.GET)

const routePart27 = createRouteApp()
  .post("/company/people", ...route130.POST)
  .get("/company/person-external-accounts", ...route131.GET)
  .post("/company/person-external-accounts", ...route131.POST)
  .post("/company/personal-data-erasure-requests", ...route133.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route132.POST,
  )
  .get("/company/personnel-action-events", ...route134.GET)
  .post("/company/personnel-action-executions", ...route135.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route136.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route136.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route137.GET)
  .get("/company/personnel-annotations", ...route138.GET)
  .get("/company/profile", ...route139.GET)
  .post("/company/profile", ...route139.POST)
  .get("/company/reporting-lines/:employeeCode", ...route140.GET)
  .get("/company/resource-history/:type/:resource", ...route141.GET)
  .get("/company/unit-roles", ...route142.GET)
  .get("/company/units", ...route147.GET)
  .post("/company/units", ...route147.POST)
  .get("/company/units/:unit", ...route146.GET)
  .put("/company/units/:unit", ...route146.PUT)
  .put("/company/units/:unit/members/:account", ...route143.PUT)
  .delete("/company/units/:unit/members/:account", ...route143.DELETE)
  .put("/company/units/:unit/privacy", ...route144.PUT)
  .put("/company/units/:unit/roles/:role", ...route145.PUT)
  .delete("/company/units/:unit/roles/:role", ...route145.DELETE)
  .get("/compliance/incident-deadlines", ...route148.GET)
  .get("/compliance/incidents", ...route154.GET)
  .post("/compliance/incidents", ...route154.POST)
  .get("/compliance/incidents/:incident", ...route153.GET)
  .get("/compliance/incidents/:incident/entries", ...route149.GET)
  .post("/compliance/incidents/:incident/entries", ...route149.POST)
  .post("/compliance/incidents/:incident/judgments", ...route150.POST)
  .post("/compliance/incidents/:incident/reminders", ...route151.POST)
  .post("/compliance/incidents/:incident/reports", ...route152.POST)
  .get("/compliance/privacy-notices", ...route155.GET)
  .post("/compliance/privacy-notices", ...route155.POST)
  .get("/compliance/privacy-provisions", ...route156.GET)
  .post("/compliance/privacy-provisions", ...route156.POST)
  .get("/compliance/privacy-requests", ...route161.GET)
  .post("/compliance/privacy-requests", ...route161.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route157.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route157.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route158.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route159.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route160.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route160.POST)
  .get("/compliance/whistleblowing-access-events", ...route162.GET)
  .get("/compliance/whistleblowing-designations", ...route163.GET)
  .post("/compliance/whistleblowing-designations", ...route163.POST)
  .post("/compliance/whistleblowing-entries", ...route164.POST)
  .get("/compliance/whistleblowing-exclusions", ...route165.GET)
  .post("/compliance/whistleblowing-exclusions", ...route165.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route166.POST)
  .get("/compliance/whistleblowing-handlers", ...route167.GET)
  .get("/compliance/whistleblowing-notices", ...route168.GET)
  .post("/compliance/whistleblowing-notices", ...route168.POST)
  .get("/compliance/whistleblowing-report-contents", ...route169.GET)

const routePart31 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route170.POST)
  .get("/compliance/whistleblowing-reports", ...route171.GET)
  .post("/compliance/whistleblowing-submissions", ...route172.POST)
  .get("/compliance/whistleblowing-summaries", ...route173.GET)
  .get("/external/affiliations", ...route179.GET)
  .post("/external/affiliations", ...route179.POST)
  .delete("/external/affiliations/:affiliation", ...route178.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route175.GET)
  .post("/external/affiliations/:affiliation/notes", ...route175.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route174.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route177.GET)
  .post("/external/affiliations/:affiliation/roles", ...route177.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route176.DELETE)
  .get("/external/bank-accounts", ...route181.GET)
  .post("/external/bank-accounts", ...route181.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route180.DELETE)
  .get("/external/contacts", ...route183.GET)
  .post("/external/contacts", ...route183.POST)
  .delete("/external/contacts/:contact", ...route182.DELETE)
  .get("/external/counterparties", ...route185.GET)
  .post("/external/counterparties", ...route185.POST)
  .delete("/external/counterparties/:counterparty", ...route184.DELETE)
  .get("/external/credit-limits", ...route187.GET)
  .post("/external/credit-limits", ...route187.POST)
  .get("/external/credit-limits/effective", ...route186.GET)
  .get("/external/organizations", ...route197.GET)
  .post("/external/organizations", ...route197.POST)
  .post("/external/organizations/registrations", ...route194.POST)
  .get("/external/organizations/relations", ...route196.GET)
  .post("/external/organizations/relations", ...route196.POST)
  .delete("/external/organizations/relations/:relation", ...route195.DELETE)
  .delete("/external/organizations/:organization", ...route193.DELETE)
  .get("/external/organizations/:organization/chart", ...route188.GET)
  .get("/external/organizations/:organization/departments", ...route190.GET)
  .post("/external/organizations/:organization/departments", ...route190.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route189.DELETE)
  .get("/external/organizations/:organization/notes", ...route192.GET)
  .post("/external/organizations/:organization/notes", ...route192.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route191.DELETE)
  .get("/external/people", ...route202.GET)
  .post("/external/people", ...route202.POST)
  .post("/external/people/registrations", ...route201.POST)
  .delete("/external/people/:person", ...route200.DELETE)
  .get("/external/people/:person/notes", ...route199.GET)
  .post("/external/people/:person/notes", ...route199.POST)
  .delete("/external/people/:person/notes/:note", ...route198.DELETE)
  .get("/external/screenings", ...route204.GET)
  .post("/external/screenings", ...route204.POST)

const routePart32 = createRouteApp()
  .delete("/external/screenings/:screening", ...route203.DELETE)
  .get("/goal/objectives", ...route210.GET)
  .post("/goal/objectives", ...route210.POST)
  .get("/goal/objectives/indicators", ...route207.GET)
  .post("/goal/objectives/indicators", ...route207.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route206.DELETE)
  .get("/goal/objectives/measurements", ...route209.GET)
  .post("/goal/objectives/measurements", ...route209.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route208.DELETE)
  .delete("/goal/objectives/:objective", ...route205.DELETE)
  .get("/governance/meetings", ...route215.GET)
  .post("/governance/meetings", ...route215.POST)
  .get("/governance/meetings/:meeting", ...route214.GET)
  .post("/governance/meetings/:meeting/minutes", ...route211.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route212.POST)
  .post("/governance/meetings/:meeting/signatures", ...route213.POST)
  .get("/governance/regulations", ...route220.GET)
  .post("/governance/regulations", ...route220.POST)
  .get("/governance/regulations/effective", ...route219.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route216.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route216.POST)
  .get("/governance/regulations/:regulation/events", ...route217.GET)
  .post("/governance/regulations/:regulation/events", ...route217.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route218.GET,
  )
  .get("/governance/resolution-articles", ...route221.GET)
  .post("/governance/resolution-articles", ...route221.POST)
  .get("/governance/resolution-inspections", ...route222.GET)
  .post("/governance/resolution-inspections", ...route222.POST)
  .get("/governance/shareholder-classes", ...route223.GET)
  .post("/governance/shareholder-classes", ...route223.POST)
  .get("/governance/shareholder-inspections", ...route224.GET)
  .post("/governance/shareholder-inspections", ...route224.POST)
  .get("/governance/shareholder-movements", ...route225.GET)
  .post("/governance/shareholder-movements", ...route225.POST)
  .get("/governance/shareholder-register", ...route226.GET)
  .get("/governance/shareholders", ...route229.GET)
  .post("/governance/shareholders", ...route229.POST)
  .get("/governance/shareholders/:shareholder", ...route228.GET)
  .post("/governance/shareholders/:shareholder/links", ...route227.POST)
  .get("/governance/written-resolutions", ...route232.GET)
  .post("/governance/written-resolutions", ...route232.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route231.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route230.POST)
  .get("/knowledge/announcements", ...route236.GET)
  .post("/knowledge/announcements", ...route236.POST)
  .delete("/knowledge/announcements/:announcement", ...route235.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route233.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route233.POST)

const routePart33 = createRouteApp()
  .post("/knowledge/announcements/:announcement/reminders", ...route234.POST)
  .get("/knowledge/documents", ...route238.GET)
  .post("/knowledge/documents", ...route238.POST)
  .delete("/knowledge/documents/:document", ...route237.DELETE)
  .get("/marketing/campaigns", ...route244.GET)
  .post("/marketing/campaigns", ...route244.POST)
  .get("/marketing/campaigns/members", ...route242.GET)
  .post("/marketing/campaigns/members", ...route242.POST)
  .post("/marketing/campaigns/members/additions", ...route241.POST)
  .get("/marketing/campaigns/summaries", ...route243.GET)
  .delete("/marketing/campaigns/:campaign", ...route240.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route239.DELETE)
  .get("/marketing/leads", ...route247.GET)
  .post("/marketing/leads", ...route247.POST)
  .delete("/marketing/leads/:lead", ...route246.DELETE)
  .post("/marketing/leads/:lead/conversion", ...route245.POST)
  .get("/safety/accidents", ...route249.GET)
  .post("/safety/accidents", ...route249.POST)
  .get("/safety/accidents/reports", ...route248.GET)
  .post("/safety/accidents/reports", ...route248.POST)
  .get("/safety/committees", ...route251.GET)
  .post("/safety/committees", ...route251.POST)
  .get("/safety/committees/meetings", ...route250.GET)
  .post("/safety/committees/meetings", ...route250.POST)
  .get("/safety/driving/alcohol-checks", ...route252.GET)
  .post("/safety/driving/alcohol-checks", ...route252.POST)
  .get("/safety/driving/detectors", ...route253.GET)
  .post("/safety/driving/detectors", ...route253.POST)
  .get("/safety/driving/logs", ...route254.GET)
  .post("/safety/driving/logs", ...route254.POST)
  .get("/safety/driving/maintenances", ...route255.GET)
  .post("/safety/driving/maintenances", ...route255.POST)
  .get("/safety/driving/managers", ...route256.GET)
  .post("/safety/driving/managers", ...route256.POST)
  .get("/safety/health/access-events", ...route257.GET)
  .get("/safety/health/designations", ...route258.GET)
  .post("/safety/health/designations", ...route258.POST)
  .get("/safety/health/records", ...route260.GET)
  .post("/safety/health/records", ...route260.POST)
  .get("/safety/health/records/:record", ...route259.GET)
  .get("/support/inquiries", ...route266.GET)
  .post("/support/inquiries", ...route266.POST)
  .get("/support/inquiries/disclosure", ...route265.GET)
  .get("/support/inquiries/:inquiry/entries", ...route261.GET)
  .post("/support/inquiries/:inquiry/entries", ...route261.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route262.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route263.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route263.POST)

const routePart34 = createRouteApp()
  .get("/support/inquiries/:inquiry/links", ...route264.GET)
  .post("/support/inquiries/:inquiry/links", ...route264.POST)
  .get("/system/accounts", ...route274.GET)
  .post("/system/accounts", ...route274.POST)
  .get("/system/accounts/:accountId", ...route273.GET)
  .patch("/system/accounts/:accountId", ...route273.PATCH)
  .get("/system/accounts/:accountId/identities", ...route268.GET)
  .post("/system/accounts/:accountId/identities", ...route268.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route267.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route267.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route269.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route270.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route272.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route272.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route271.DELETE)
  .post("/system/attachments", ...route279.POST)
  .post("/system/attachments/purge-unlinked", ...route278.POST)
  .get("/system/attachments/:attachmentId", ...route277.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route276.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route276.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route275.POST)
  .get("/system/audit-disclosure-policies", ...route280.GET)
  .post("/system/audit-disclosure-policies", ...route280.POST)
  .get("/system/audit-events", ...route282.GET)
  .get("/system/audit-events/:eventId", ...route281.GET)
  .post("/system/auth/password/reset", ...route283.POST)
  .patch("/system/auth/password/reset", ...route283.PATCH)
  .get("/system/batch-jobs", ...route284.GET)
  .post("/system/bootstrap", ...route285.POST)
  .get("/system/connectors", ...route287.GET)
  .post("/system/connectors", ...route287.POST)
  .patch("/system/connectors/:connectorId", ...route286.PATCH)
  .get("/system/health", ...route288.GET)
  .post("/system/machine-sessions", ...route289.POST)
  .get("/system/notifications", ...route291.GET)
  .post("/system/notifications", ...route291.POST)
  .patch("/system/notifications", ...route291.PATCH)
  .get("/system/notifications/unread-count", ...route292.GET)
  .get("/system/notifications/:notification", ...route290.GET)
  .patch("/system/notifications/:notification", ...route290.PATCH)
  .delete("/system/notifications/:notification", ...route290.DELETE)
  .post("/system/passkey-recoveries", ...route293.POST)
  .get("/system/permission-definitions", ...route294.GET)
  .get("/system/principals", ...route298.GET)
  .post("/system/principals", ...route298.POST)
  .get("/system/principals/:principalId", ...route297.GET)
  .patch("/system/principals/:principalId", ...route297.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route296.GET)

const routePart35 = createRouteApp()
  .post("/system/principals/:principalId/machine-credentials", ...route296.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route295.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route299.GET)
  .get("/system/roles", ...route301.GET)
  .post("/system/roles", ...route301.POST)
  .get("/system/roles/:roleId", ...route300.GET)
  .patch("/system/roles/:roleId", ...route300.PATCH)
  .delete("/system/roles/:roleId", ...route300.DELETE)
  .post("/system/step-up-grants", ...route302.POST)
  .get("/talent/development", ...route304.GET)
  .post("/talent/development", ...route304.POST)
  .delete("/talent/development/:development", ...route303.DELETE)
  .get("/talent/meetings", ...route306.GET)
  .post("/talent/meetings", ...route306.POST)
  .delete("/talent/meetings/:meeting", ...route305.DELETE)
  .get("/talent/recognition", ...route308.GET)
  .post("/talent/recognition", ...route308.POST)
  .delete("/talent/recognition/:recognition", ...route307.DELETE)
  .get("/talent/recruitments/applications", ...route309.GET)
  .post("/talent/recruitments/applications", ...route309.POST)
  .get("/talent/recruitments/erasures", ...route310.GET)
  .post("/talent/recruitments/erasures", ...route310.POST)
  .get("/talent/recruitments/postings", ...route311.GET)
  .post("/talent/recruitments/postings", ...route311.POST)
  .get("/talent/responses", ...route313.GET)
  .post("/talent/responses", ...route313.POST)
  .delete("/talent/responses/:response", ...route312.DELETE)
  .get("/talent/reviews/cycles", ...route315.GET)
  .post("/talent/reviews/cycles", ...route315.POST)
  .get("/talent/reviews/cycles/:cycle", ...route314.GET)
  .get("/talent/reviews/sheets", ...route319.GET)
  .post("/talent/reviews/sheets", ...route319.POST)
  .get("/talent/reviews/sheets/:sheet", ...route318.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route316.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route317.GET)
  .get("/talent/surveys", ...route321.GET)
  .post("/talent/surveys", ...route321.POST)
  .delete("/talent/surveys/:survey", ...route320.DELETE)
  .get("/work/plans/phases", ...route324.GET)
  .post("/work/plans/phases", ...route324.POST)
  .delete("/work/plans/phases/:phase", ...route323.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route322.GET)
  .get("/work/plans/reports", ...route326.GET)
  .post("/work/plans/reports", ...route326.POST)
  .delete("/work/plans/reports/:report", ...route325.DELETE)
  .get("/work/projects", ...route328.GET)
  .post("/work/projects", ...route328.POST)
  .delete("/work/projects/:record", ...route327.DELETE)

const routePart36 = createRouteApp()
  .get("/work/routines/definitions", ...route331.GET)
  .post("/work/routines/definitions", ...route331.POST)
  .delete("/work/routines/definitions/:slug", ...route330.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route329.POST)
  .get("/work/routines/runs", ...route333.GET)
  .post("/work/routines/runs", ...route333.POST)
  .delete("/work/routines/runs/:run", ...route332.DELETE)
  .get("/work/tasks", ...route345.GET)
  .post("/work/tasks", ...route345.POST)
  .get("/work/tasks/:task", ...route344.GET)
  .delete("/work/tasks/:task", ...route344.DELETE)
  .post("/work/tasks/:task/accept", ...route334.POST)
  .post("/work/tasks/:task/approve", ...route335.POST)
  .post("/work/tasks/:task/cancel", ...route336.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route337.GET)
  .post("/work/tasks/:task/handovers", ...route340.POST)
  .post("/work/tasks/:task/handovers/accept", ...route338.POST)
  .post("/work/tasks/:task/handovers/decline", ...route339.POST)
  .get("/work/tasks/:task/history", ...route341.GET)
  .post("/work/tasks/:task/results", ...route342.POST)
  .post("/work/tasks/:task/return", ...route343.POST)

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
