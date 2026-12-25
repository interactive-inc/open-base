// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { createAppBase } from "@/api/app-base"
import { createRouteApp } from "@/api/http/create-route-app"
import * as route2 from "@/routes/accounting.budgets"
import * as route0 from "@/routes/accounting.budgets.$budget"
import * as route1 from "@/routes/accounting.budgets.$budget.variance"
import * as route4 from "@/routes/accounting.expenses"
import * as route3 from "@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId"
import * as route8 from "@/routes/accounting.fixed-assets"
import * as route5 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route6 from "@/routes/accounting.fixed-assets.property-tax"
import * as route7 from "@/routes/accounting.fixed-assets.runs"
import * as route11 from "@/routes/accounting.invoices"
import * as route9 from "@/routes/accounting.invoices.payments"
import * as route10 from "@/routes/accounting.invoices.receivables"
import * as route12 from "@/routes/accounting.journals.accounts"
import * as route14 from "@/routes/accounting.journals.entries"
import * as route13 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId"
import * as route15 from "@/routes/accounting.journals.ledgers"
import * as route16 from "@/routes/accounting.journals.periods"
import * as route17 from "@/routes/accounting.journals.trial-balances"
import * as route18 from "@/routes/accounting.taxes.calculations"
import * as route19 from "@/routes/accounting.taxes.deductions"
import * as route20 from "@/routes/accounting.taxes.profiles"
import * as route21 from "@/routes/accounting.taxes.rules"
import * as route26 from "@/routes/app.collections"
import * as route22 from "@/routes/app.collections.exceptions"
import * as route23 from "@/routes/app.collections.grants"
import * as route24 from "@/routes/app.collections.inspect"
import * as route25 from "@/routes/app.collections.search"
import * as route28 from "@/routes/asset.bookings"
import * as route27 from "@/routes/asset.bookings.$booking"
import * as route30 from "@/routes/asset.equipment"
import * as route29 from "@/routes/asset.equipment.$equipment"
import * as route34 from "@/routes/asset.licenses"
import * as route31 from "@/routes/asset.licenses.$license"
import * as route33 from "@/routes/asset.licenses.assignments"
import * as route32 from "@/routes/asset.licenses.assignments.$assignment"
import * as route36 from "@/routes/asset.vehicles"
import * as route35 from "@/routes/asset.vehicles.$vehicle"
import * as route37 from "@/routes/attendance.leave"
import * as route38 from "@/routes/attendance.schedules"
import * as route39 from "@/routes/attendance.shifts"
import * as route41 from "@/routes/catalog.offerings"
import * as route40 from "@/routes/catalog.offerings.$offering"
import * as route43 from "@/routes/catalog.price-lists"
import * as route42 from "@/routes/catalog.price-lists.$priceList"
import * as route47 from "@/routes/commerce.activities"
import * as route44 from "@/routes/commerce.activities.$activity"
import * as route45 from "@/routes/commerce.activities.counts"
import * as route46 from "@/routes/commerce.activities.summaries"
import * as route49 from "@/routes/commerce.contracts"
import * as route48 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route51 from "@/routes/commerce.inventory.items"
import * as route50 from "@/routes/commerce.inventory.items.$item"
import * as route53 from "@/routes/commerce.inventory.locations"
import * as route52 from "@/routes/commerce.inventory.locations.$location"
import * as route54 from "@/routes/commerce.inventory.movements"
import * as route55 from "@/routes/commerce.inventory.on-hand"
import * as route56 from "@/routes/commerce.inventory.stocktakes"
import * as route57 from "@/routes/commerce.inventory.valuation"
import * as route61 from "@/routes/commerce.opportunities"
import * as route58 from "@/routes/commerce.opportunities.$opportunity"
import * as route60 from "@/routes/commerce.opportunities.stages"
import * as route59 from "@/routes/commerce.opportunities.stages.$stage"
import * as route62 from "@/routes/commerce.orders"
import * as route63 from "@/routes/commerce.purchases"
import * as route64 from "@/routes/commerce.quotations"
import * as route66 from "@/routes/commerce.signatures"
import * as route65 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route71 from "@/routes/commerce.targets"
import * as route68 from "@/routes/commerce.targets.$target"
import * as route67 from "@/routes/commerce.targets.$target.outlook"
import * as route70 from "@/routes/commerce.targets.snapshots"
import * as route69 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route72 from "@/routes/company.account-directory"
import * as route73 from "@/routes/company.account-employee-links"
import * as route82 from "@/routes/company.application-requests"
import * as route78 from "@/routes/company.application-requests.$applicationRequest"
import * as route74 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route75 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route76 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route77 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route79 from "@/routes/company.application-requests.admin"
import * as route80 from "@/routes/company.application-requests.inbox"
import * as route81 from "@/routes/company.application-requests.me"
import * as route83 from "@/routes/company.application-requests.workflow-repairs"
import * as route86 from "@/routes/company.application-templates"
import * as route84 from "@/routes/company.application-templates.$code"
import * as route85 from "@/routes/company.application-templates.$code.workflow"
import * as route88 from "@/routes/company.approval-delegations"
import * as route87 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route89 from "@/routes/company.audit-event-exports"
import * as route91 from "@/routes/company.audit-events"
import * as route90 from "@/routes/company.audit-events.$eventId"
import * as route92 from "@/routes/company.authority-resolutions"
import * as route93 from "@/routes/company.bootstrap"
import * as route94 from "@/routes/company.capabilities"
import * as route95 from "@/routes/company.changes"
import * as route96 from "@/routes/company.current-profile"
import * as route98 from "@/routes/company.dashboard"
import * as route97 from "@/routes/company.dashboard.management"
import * as route99 from "@/routes/company.definitions"
import * as route101 from "@/routes/company.employee-directory"
import * as route100 from "@/routes/company.employee-directory.$code"
import * as route102 from "@/routes/company.employee-lifecycle.$code.events"
import * as route103 from "@/routes/company.employee-lifecycle.$code.state"
import * as route104 from "@/routes/company.employee-registrations"
import * as route105 from "@/routes/company.employees"
import * as route106 from "@/routes/company.employment-start-corrections"
import * as route107 from "@/routes/company.employments"
import * as route108 from "@/routes/company.external-identity-imports"
import * as route109 from "@/routes/company.features"
import * as route110 from "@/routes/company.grade-assignment-history"
import * as route111 from "@/routes/company.inbox.counts"
import * as route112 from "@/routes/company.my-direct-reports"
import * as route113 from "@/routes/company.my-organization-units"
import * as route114 from "@/routes/company.my-profile"
import * as route115 from "@/routes/company.my-unit-access"
import * as route116 from "@/routes/company.notifications"
import * as route117 from "@/routes/company.officers"
import * as route118 from "@/routes/company.organization-changes"
import * as route119 from "@/routes/company.organization-profile"
import * as route120 from "@/routes/company.organization-snapshots"
import * as route121 from "@/routes/company.organization-tree"
import * as route124 from "@/routes/company.organization-units"
import * as route123 from "@/routes/company.organization-units.$code"
import * as route122 from "@/routes/company.organization-units.$code.members"
import * as route125 from "@/routes/company.people"
import * as route126 from "@/routes/company.person-external-accounts"
import * as route128 from "@/routes/company.personal-data-erasure-requests"
import * as route127 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route129 from "@/routes/company.personnel-action-events"
import * as route130 from "@/routes/company.personnel-action-executions"
import * as route131 from "@/routes/company.personnel-action-requests"
import * as route132 from "@/routes/company.personnel-actions"
import * as route133 from "@/routes/company.personnel-annotations"
import * as route134 from "@/routes/company.profile"
import * as route135 from "@/routes/company.reporting-lines.$employeeCode"
import * as route136 from "@/routes/company.resource-history.$type.$resource"
import * as route137 from "@/routes/company.unit-roles"
import * as route142 from "@/routes/company.units"
import * as route141 from "@/routes/company.units.$unit"
import * as route138 from "@/routes/company.units.$unit.members.$account"
import * as route139 from "@/routes/company.units.$unit.privacy"
import * as route140 from "@/routes/company.units.$unit.roles.$role"
import * as route143 from "@/routes/compliance.incident-deadlines"
import * as route149 from "@/routes/compliance.incidents"
import * as route148 from "@/routes/compliance.incidents.$incident"
import * as route144 from "@/routes/compliance.incidents.$incident.entries"
import * as route145 from "@/routes/compliance.incidents.$incident.judgments"
import * as route146 from "@/routes/compliance.incidents.$incident.reminders"
import * as route147 from "@/routes/compliance.incidents.$incident.reports"
import * as route150 from "@/routes/compliance.privacy-notices"
import * as route151 from "@/routes/compliance.privacy-provisions"
import * as route156 from "@/routes/compliance.privacy-requests"
import * as route152 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route153 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route154 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route155 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route157 from "@/routes/compliance.whistleblowing-access-events"
import * as route158 from "@/routes/compliance.whistleblowing-designations"
import * as route159 from "@/routes/compliance.whistleblowing-entries"
import * as route160 from "@/routes/compliance.whistleblowing-exclusions"
import * as route161 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route162 from "@/routes/compliance.whistleblowing-handlers"
import * as route163 from "@/routes/compliance.whistleblowing-notices"
import * as route164 from "@/routes/compliance.whistleblowing-report-contents"
import * as route165 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route166 from "@/routes/compliance.whistleblowing-reports"
import * as route167 from "@/routes/compliance.whistleblowing-submissions"
import * as route168 from "@/routes/compliance.whistleblowing-summaries"
import * as route174 from "@/routes/external.affiliations"
import * as route173 from "@/routes/external.affiliations.$affiliation"
import * as route170 from "@/routes/external.affiliations.$affiliation.notes"
import * as route169 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route172 from "@/routes/external.affiliations.$affiliation.roles"
import * as route171 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route176 from "@/routes/external.bank-accounts"
import * as route175 from "@/routes/external.bank-accounts.$bankAccount"
import * as route178 from "@/routes/external.contacts"
import * as route177 from "@/routes/external.contacts.$contact"
import * as route180 from "@/routes/external.counterparties"
import * as route179 from "@/routes/external.counterparties.$counterparty"
import * as route182 from "@/routes/external.credit-limits"
import * as route181 from "@/routes/external.credit-limits.effective"
import * as route190 from "@/routes/external.organizations"
import * as route188 from "@/routes/external.organizations.$organization"
import * as route183 from "@/routes/external.organizations.$organization.chart"
import * as route185 from "@/routes/external.organizations.$organization.departments"
import * as route184 from "@/routes/external.organizations.$organization.departments.$department"
import * as route187 from "@/routes/external.organizations.$organization.notes"
import * as route186 from "@/routes/external.organizations.$organization.notes.$note"
import * as route189 from "@/routes/external.organizations.registrations"
import * as route195 from "@/routes/external.people"
import * as route193 from "@/routes/external.people.$person"
import * as route192 from "@/routes/external.people.$person.notes"
import * as route191 from "@/routes/external.people.$person.notes.$note"
import * as route194 from "@/routes/external.people.registrations"
import * as route197 from "@/routes/external.screenings"
import * as route196 from "@/routes/external.screenings.$screening"
import * as route203 from "@/routes/goal.objectives"
import * as route198 from "@/routes/goal.objectives.$objective"
import * as route200 from "@/routes/goal.objectives.indicators"
import * as route199 from "@/routes/goal.objectives.indicators.$indicator"
import * as route202 from "@/routes/goal.objectives.measurements"
import * as route201 from "@/routes/goal.objectives.measurements.$measurement"
import * as route208 from "@/routes/governance.meetings"
import * as route207 from "@/routes/governance.meetings.$meeting"
import * as route204 from "@/routes/governance.meetings.$meeting.minutes"
import * as route205 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route206 from "@/routes/governance.meetings.$meeting.signatures"
import * as route213 from "@/routes/governance.regulations"
import * as route209 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route210 from "@/routes/governance.regulations.$regulation.events"
import * as route211 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route212 from "@/routes/governance.regulations.effective"
import * as route214 from "@/routes/governance.resolution-articles"
import * as route215 from "@/routes/governance.resolution-inspections"
import * as route216 from "@/routes/governance.shareholder-classes"
import * as route217 from "@/routes/governance.shareholder-inspections"
import * as route218 from "@/routes/governance.shareholder-movements"
import * as route219 from "@/routes/governance.shareholder-register"
import * as route222 from "@/routes/governance.shareholders"
import * as route221 from "@/routes/governance.shareholders.$shareholder"
import * as route220 from "@/routes/governance.shareholders.$shareholder.links"
import * as route225 from "@/routes/governance.written-resolutions"
import * as route224 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route223 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route229 from "@/routes/knowledge.announcements"
import * as route228 from "@/routes/knowledge.announcements.$announcement"
import * as route226 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route227 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route231 from "@/routes/knowledge.documents"
import * as route230 from "@/routes/knowledge.documents.$document"
import * as route237 from "@/routes/marketing.campaigns"
import * as route233 from "@/routes/marketing.campaigns.$campaign"
import * as route232 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route235 from "@/routes/marketing.campaigns.members"
import * as route234 from "@/routes/marketing.campaigns.members.additions"
import * as route236 from "@/routes/marketing.campaigns.summaries"
import * as route239 from "@/routes/marketing.leads"
import * as route238 from "@/routes/marketing.leads.$lead"
import * as route241 from "@/routes/safety.accidents"
import * as route240 from "@/routes/safety.accidents.reports"
import * as route243 from "@/routes/safety.committees"
import * as route242 from "@/routes/safety.committees.meetings"
import * as route244 from "@/routes/safety.driving.alcohol-checks"
import * as route245 from "@/routes/safety.driving.detectors"
import * as route246 from "@/routes/safety.driving.logs"
import * as route247 from "@/routes/safety.driving.maintenances"
import * as route248 from "@/routes/safety.driving.managers"
import * as route249 from "@/routes/safety.health.access-events"
import * as route250 from "@/routes/safety.health.designations"
import * as route252 from "@/routes/safety.health.records"
import * as route251 from "@/routes/safety.health.records.$record"
import * as route258 from "@/routes/support.inquiries"
import * as route253 from "@/routes/support.inquiries.$inquiry.entries"
import * as route254 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route255 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route256 from "@/routes/support.inquiries.$inquiry.links"
import * as route257 from "@/routes/support.inquiries.disclosure"
import * as route266 from "@/routes/system.accounts"
import * as route265 from "@/routes/system.accounts.$accountId"
import * as route260 from "@/routes/system.accounts.$accountId.identities"
import * as route259 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route261 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route262 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route264 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route263 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route271 from "@/routes/system.attachments"
import * as route269 from "@/routes/system.attachments.$attachmentId"
import * as route268 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route267 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route270 from "@/routes/system.attachments.purge-unlinked"
import * as route272 from "@/routes/system.audit-disclosure-policies"
import * as route274 from "@/routes/system.audit-events"
import * as route273 from "@/routes/system.audit-events.$eventId"
import * as route275 from "@/routes/system.auth.password.reset"
import * as route276 from "@/routes/system.batch-jobs"
import * as route277 from "@/routes/system.bootstrap"
import * as route279 from "@/routes/system.connectors"
import * as route278 from "@/routes/system.connectors.$connectorId"
import * as route280 from "@/routes/system.health"
import * as route281 from "@/routes/system.machine-sessions"
import * as route283 from "@/routes/system.notifications"
import * as route282 from "@/routes/system.notifications.$notification"
import * as route284 from "@/routes/system.notifications.unread-count"
import * as route285 from "@/routes/system.passkey-recoveries"
import * as route286 from "@/routes/system.permission-definitions"
import * as route290 from "@/routes/system.principals"
import * as route289 from "@/routes/system.principals.$principalId"
import * as route288 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route287 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route291 from "@/routes/system.proposals.$number.versions.$version"
import * as route293 from "@/routes/system.roles"
import * as route292 from "@/routes/system.roles.$roleId"
import * as route294 from "@/routes/system.step-up-grants"
import * as route296 from "@/routes/talent.development"
import * as route295 from "@/routes/talent.development.$development"
import * as route298 from "@/routes/talent.meetings"
import * as route297 from "@/routes/talent.meetings.$meeting"
import * as route300 from "@/routes/talent.recognition"
import * as route299 from "@/routes/talent.recognition.$recognition"
import * as route301 from "@/routes/talent.recruitments.applications"
import * as route302 from "@/routes/talent.recruitments.erasures"
import * as route303 from "@/routes/talent.recruitments.postings"
import * as route305 from "@/routes/talent.responses"
import * as route304 from "@/routes/talent.responses.$response"
import * as route307 from "@/routes/talent.reviews.cycles"
import * as route306 from "@/routes/talent.reviews.cycles.$cycle"
import * as route311 from "@/routes/talent.reviews.sheets"
import * as route310 from "@/routes/talent.reviews.sheets.$sheet"
import * as route308 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route309 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route313 from "@/routes/talent.surveys"
import * as route312 from "@/routes/talent.surveys.$survey"
import * as route316 from "@/routes/work.plans.phases"
import * as route315 from "@/routes/work.plans.phases.$phase"
import * as route314 from "@/routes/work.plans.phases.$phase.impact"
import * as route318 from "@/routes/work.plans.reports"
import * as route317 from "@/routes/work.plans.reports.$report"
import * as route320 from "@/routes/work.projects"
import * as route319 from "@/routes/work.projects.$record"
import * as route323 from "@/routes/work.routines.definitions"
import * as route322 from "@/routes/work.routines.definitions.$slug"
import * as route321 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route325 from "@/routes/work.routines.runs"
import * as route324 from "@/routes/work.routines.runs.$run"
import * as route337 from "@/routes/work.tasks"
import * as route336 from "@/routes/work.tasks.$task"
import * as route326 from "@/routes/work.tasks.$task.accept"
import * as route327 from "@/routes/work.tasks.$task.approve"
import * as route328 from "@/routes/work.tasks.$task.cancel"
import * as route329 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route332 from "@/routes/work.tasks.$task.handovers"
import * as route330 from "@/routes/work.tasks.$task.handovers.accept"
import * as route331 from "@/routes/work.tasks.$task.handovers.decline"
import * as route333 from "@/routes/work.tasks.$task.history"
import * as route334 from "@/routes/work.tasks.$task.results"
import * as route335 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/budgets", ...route2.GET)
  .post("/accounting/budgets", ...route2.POST)
  .delete("/accounting/budgets/:budget", ...route0.DELETE)
  .get("/accounting/budgets/:budget/variance", ...route1.GET)
  .get("/accounting/expenses", ...route4.GET)
  .post("/accounting/expenses", ...route4.POST)
  .get("/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", ...route3.GET)
  .get("/accounting/fixed-assets", ...route8.GET)
  .post("/accounting/fixed-assets", ...route8.POST)
  .get("/accounting/fixed-assets/property-tax", ...route6.GET)
  .get("/accounting/fixed-assets/runs", ...route7.GET)
  .post("/accounting/fixed-assets/runs", ...route7.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route5.GET)
  .get("/accounting/invoices", ...route11.GET)
  .post("/accounting/invoices", ...route11.POST)
  .get("/accounting/invoices/payments", ...route9.GET)
  .post("/accounting/invoices/payments", ...route9.POST)
  .get("/accounting/invoices/receivables", ...route10.GET)
  .get("/accounting/journals/accounts", ...route12.GET)
  .post("/accounting/journals/accounts", ...route12.POST)
  .get("/accounting/journals/entries", ...route14.GET)
  .post("/accounting/journals/entries", ...route14.POST)
  .get(
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    ...route13.GET,
  )
  .get("/accounting/journals/ledgers", ...route15.GET)
  .get("/accounting/journals/periods", ...route16.GET)
  .post("/accounting/journals/periods", ...route16.POST)
  .get("/accounting/journals/trial-balances", ...route17.GET)
  .post("/accounting/taxes/calculations", ...route18.POST)
  .post("/accounting/taxes/deductions", ...route19.POST)
  .get("/accounting/taxes/profiles", ...route20.GET)
  .post("/accounting/taxes/profiles", ...route20.POST)
  .get("/accounting/taxes/rules", ...route21.GET)
  .post("/app/collections", ...route26.POST)
  .post("/app/collections/exceptions", ...route22.POST)
  .post("/app/collections/grants", ...route23.POST)
  .post("/app/collections/inspect", ...route24.POST)
  .post("/app/collections/search", ...route25.POST)
  .get("/asset/bookings", ...route28.GET)
  .post("/asset/bookings", ...route28.POST)
  .delete("/asset/bookings/:booking", ...route27.DELETE)
  .get("/asset/equipment", ...route30.GET)
  .post("/asset/equipment", ...route30.POST)
  .delete("/asset/equipment/:equipment", ...route29.DELETE)
  .get("/asset/licenses", ...route34.GET)
  .post("/asset/licenses", ...route34.POST)
  .get("/asset/licenses/assignments", ...route33.GET)
  .post("/asset/licenses/assignments", ...route33.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route32.DELETE)

const routePart1 = createRouteApp()
  .delete("/asset/licenses/:license", ...route31.DELETE)
  .get("/asset/vehicles", ...route36.GET)
  .post("/asset/vehicles", ...route36.POST)
  .delete("/asset/vehicles/:vehicle", ...route35.DELETE)
  .get("/attendance/leave", ...route37.GET)
  .post("/attendance/leave", ...route37.POST)
  .get("/attendance/schedules", ...route38.GET)
  .post("/attendance/schedules", ...route38.POST)
  .get("/attendance/shifts", ...route39.GET)
  .post("/attendance/shifts", ...route39.POST)
  .get("/catalog/offerings", ...route41.GET)
  .post("/catalog/offerings", ...route41.POST)
  .delete("/catalog/offerings/:offering", ...route40.DELETE)
  .get("/catalog/price-lists", ...route43.GET)
  .post("/catalog/price-lists", ...route43.POST)
  .delete("/catalog/price-lists/:priceList", ...route42.DELETE)
  .get("/commerce/activities", ...route47.GET)
  .post("/commerce/activities", ...route47.POST)
  .get("/commerce/activities/counts", ...route45.GET)
  .get("/commerce/activities/summaries", ...route46.GET)
  .delete("/commerce/activities/:activity", ...route44.DELETE)
  .get("/commerce/contracts", ...route49.GET)
  .post("/commerce/contracts", ...route49.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route48.GET)
  .get("/commerce/inventory/items", ...route51.GET)
  .post("/commerce/inventory/items", ...route51.POST)
  .delete("/commerce/inventory/items/:item", ...route50.DELETE)
  .get("/commerce/inventory/locations", ...route53.GET)
  .post("/commerce/inventory/locations", ...route53.POST)
  .delete("/commerce/inventory/locations/:location", ...route52.DELETE)
  .get("/commerce/inventory/movements", ...route54.GET)
  .post("/commerce/inventory/movements", ...route54.POST)
  .get("/commerce/inventory/on-hand", ...route55.GET)
  .get("/commerce/inventory/stocktakes", ...route56.GET)
  .post("/commerce/inventory/stocktakes", ...route56.POST)
  .get("/commerce/inventory/valuation", ...route57.GET)
  .get("/commerce/opportunities", ...route61.GET)
  .post("/commerce/opportunities", ...route61.POST)
  .get("/commerce/opportunities/stages", ...route60.GET)
  .post("/commerce/opportunities/stages", ...route60.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route59.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route58.DELETE)
  .get("/commerce/orders", ...route62.GET)
  .post("/commerce/orders", ...route62.POST)
  .get("/commerce/purchases", ...route63.GET)
  .post("/commerce/purchases", ...route63.POST)
  .get("/commerce/quotations", ...route64.GET)
  .post("/commerce/quotations", ...route64.POST)

const routePart2 = createRouteApp()
  .get("/commerce/signatures", ...route66.GET)
  .post("/commerce/signatures", ...route66.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route65.GET,
  )
  .get("/commerce/targets", ...route71.GET)
  .post("/commerce/targets", ...route71.POST)
  .get("/commerce/targets/snapshots", ...route70.GET)
  .post("/commerce/targets/snapshots", ...route70.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route69.DELETE)
  .delete("/commerce/targets/:target", ...route68.DELETE)
  .get("/commerce/targets/:target/outlook", ...route67.GET)
  .get("/company/account-directory", ...route72.GET)
  .get("/company/account-employee-links", ...route73.GET)
  .post("/company/account-employee-links", ...route73.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route82.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route82.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route79.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route80.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route81.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route83.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route78.GET,
)

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route78.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route78.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route74.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route75.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route76.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route77.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route86.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route86.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route84.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route84.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route84.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route85.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route85.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route88.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route88.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route87.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route89.POST)
  .get("/company/audit-events", ...route91.GET)
  .get("/company/audit-events/:eventId", ...route90.GET)
  .post("/company/authority-resolutions", ...route92.POST)
  .post("/company/bootstrap", ...route93.POST)
  .get("/company/capabilities", ...route94.GET)
  .get("/company/changes", ...route95.GET)
  .get("/company/current-profile", ...route96.GET)
  .get("/company/dashboard", ...route98.GET)
  .get("/company/dashboard/management", ...route97.GET)
  .get("/company/definitions", ...route99.GET)
  .post("/company/definitions", ...route99.POST)
  .get("/company/employee-directory", ...route101.GET)
  .get("/company/employee-directory/:code", ...route100.GET)
  .put("/company/employee-directory/:code", ...route100.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route102.GET)
  .get("/company/employee-lifecycle/:code/state", ...route103.GET)
  .post("/company/employee-registrations", ...route104.POST)
  .get("/company/employees", ...route105.GET)
  .post("/company/employees", ...route105.POST)
  .get("/company/employment-start-corrections", ...route106.GET)
  .post("/company/employment-start-corrections", ...route106.POST)
  .get("/company/employments", ...route107.GET)
  .post("/company/employments", ...route107.POST)
  .post("/company/external-identity-imports", ...route108.POST)
  .get("/company/features", ...route109.GET)
  .get("/company/grade-assignment-history", ...route110.GET)
  .get("/company/inbox/counts", ...route111.GET)
  .get("/company/my-direct-reports", ...route112.GET)
  .get("/company/my-organization-units", ...route113.GET)
  .get("/company/my-profile", ...route114.GET)
  .put("/company/my-profile", ...route114.PUT)
  .get("/company/my-unit-access", ...route115.GET)
  .post("/company/notifications", ...route116.POST)
  .get("/company/officers", ...route117.GET)
  .post("/company/officers", ...route117.POST)
  .post("/company/organization-changes", ...route118.POST)
  .get("/company/organization-profile", ...route119.GET)
  .put("/company/organization-profile", ...route119.PUT)
  .get("/company/organization-snapshots", ...route120.GET)
  .get("/company/organization-tree", ...route121.GET)
  .get("/company/organization-units", ...route124.GET)
  .post("/company/organization-units", ...route124.POST)
  .get("/company/organization-units/:code", ...route123.GET)
  .put("/company/organization-units/:code", ...route123.PUT)
  .delete("/company/organization-units/:code", ...route123.DELETE)
  .get("/company/organization-units/:code/members", ...route122.GET)
  .get("/company/people", ...route125.GET)

const routePart27 = createRouteApp()
  .post("/company/people", ...route125.POST)
  .get("/company/person-external-accounts", ...route126.GET)
  .post("/company/person-external-accounts", ...route126.POST)
  .post("/company/personal-data-erasure-requests", ...route128.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route127.POST,
  )
  .get("/company/personnel-action-events", ...route129.GET)
  .post("/company/personnel-action-executions", ...route130.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route131.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route131.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route132.GET)
  .get("/company/personnel-annotations", ...route133.GET)
  .get("/company/profile", ...route134.GET)
  .post("/company/profile", ...route134.POST)
  .get("/company/reporting-lines/:employeeCode", ...route135.GET)
  .get("/company/resource-history/:type/:resource", ...route136.GET)
  .get("/company/unit-roles", ...route137.GET)
  .get("/company/units", ...route142.GET)
  .post("/company/units", ...route142.POST)
  .get("/company/units/:unit", ...route141.GET)
  .put("/company/units/:unit", ...route141.PUT)
  .put("/company/units/:unit/members/:account", ...route138.PUT)
  .delete("/company/units/:unit/members/:account", ...route138.DELETE)
  .put("/company/units/:unit/privacy", ...route139.PUT)
  .put("/company/units/:unit/roles/:role", ...route140.PUT)
  .delete("/company/units/:unit/roles/:role", ...route140.DELETE)
  .get("/compliance/incident-deadlines", ...route143.GET)
  .get("/compliance/incidents", ...route149.GET)
  .post("/compliance/incidents", ...route149.POST)
  .get("/compliance/incidents/:incident", ...route148.GET)
  .get("/compliance/incidents/:incident/entries", ...route144.GET)
  .post("/compliance/incidents/:incident/entries", ...route144.POST)
  .post("/compliance/incidents/:incident/judgments", ...route145.POST)
  .post("/compliance/incidents/:incident/reminders", ...route146.POST)
  .post("/compliance/incidents/:incident/reports", ...route147.POST)
  .get("/compliance/privacy-notices", ...route150.GET)
  .post("/compliance/privacy-notices", ...route150.POST)
  .get("/compliance/privacy-provisions", ...route151.GET)
  .post("/compliance/privacy-provisions", ...route151.POST)
  .get("/compliance/privacy-requests", ...route156.GET)
  .post("/compliance/privacy-requests", ...route156.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route152.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route152.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route153.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route154.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route155.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route155.POST)
  .get("/compliance/whistleblowing-access-events", ...route157.GET)
  .get("/compliance/whistleblowing-designations", ...route158.GET)
  .post("/compliance/whistleblowing-designations", ...route158.POST)
  .post("/compliance/whistleblowing-entries", ...route159.POST)
  .get("/compliance/whistleblowing-exclusions", ...route160.GET)
  .post("/compliance/whistleblowing-exclusions", ...route160.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route161.POST)
  .get("/compliance/whistleblowing-handlers", ...route162.GET)
  .get("/compliance/whistleblowing-notices", ...route163.GET)
  .post("/compliance/whistleblowing-notices", ...route163.POST)
  .get("/compliance/whistleblowing-report-contents", ...route164.GET)

const routePart31 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route165.POST)
  .get("/compliance/whistleblowing-reports", ...route166.GET)
  .post("/compliance/whistleblowing-submissions", ...route167.POST)
  .get("/compliance/whistleblowing-summaries", ...route168.GET)
  .get("/external/affiliations", ...route174.GET)
  .post("/external/affiliations", ...route174.POST)
  .delete("/external/affiliations/:affiliation", ...route173.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route170.GET)
  .post("/external/affiliations/:affiliation/notes", ...route170.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route169.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route172.GET)
  .post("/external/affiliations/:affiliation/roles", ...route172.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route171.DELETE)
  .get("/external/bank-accounts", ...route176.GET)
  .post("/external/bank-accounts", ...route176.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route175.DELETE)
  .get("/external/contacts", ...route178.GET)
  .post("/external/contacts", ...route178.POST)
  .delete("/external/contacts/:contact", ...route177.DELETE)
  .get("/external/counterparties", ...route180.GET)
  .post("/external/counterparties", ...route180.POST)
  .delete("/external/counterparties/:counterparty", ...route179.DELETE)
  .get("/external/credit-limits", ...route182.GET)
  .post("/external/credit-limits", ...route182.POST)
  .get("/external/credit-limits/effective", ...route181.GET)
  .get("/external/organizations", ...route190.GET)
  .post("/external/organizations", ...route190.POST)
  .post("/external/organizations/registrations", ...route189.POST)
  .delete("/external/organizations/:organization", ...route188.DELETE)
  .get("/external/organizations/:organization/chart", ...route183.GET)
  .get("/external/organizations/:organization/departments", ...route185.GET)
  .post("/external/organizations/:organization/departments", ...route185.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route184.DELETE)
  .get("/external/organizations/:organization/notes", ...route187.GET)
  .post("/external/organizations/:organization/notes", ...route187.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route186.DELETE)
  .get("/external/people", ...route195.GET)
  .post("/external/people", ...route195.POST)
  .post("/external/people/registrations", ...route194.POST)
  .delete("/external/people/:person", ...route193.DELETE)
  .get("/external/people/:person/notes", ...route192.GET)
  .post("/external/people/:person/notes", ...route192.POST)
  .delete("/external/people/:person/notes/:note", ...route191.DELETE)
  .get("/external/screenings", ...route197.GET)
  .post("/external/screenings", ...route197.POST)
  .delete("/external/screenings/:screening", ...route196.DELETE)
  .get("/goal/objectives", ...route203.GET)
  .post("/goal/objectives", ...route203.POST)

const routePart32 = createRouteApp()
  .get("/goal/objectives/indicators", ...route200.GET)
  .post("/goal/objectives/indicators", ...route200.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route199.DELETE)
  .get("/goal/objectives/measurements", ...route202.GET)
  .post("/goal/objectives/measurements", ...route202.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route201.DELETE)
  .delete("/goal/objectives/:objective", ...route198.DELETE)
  .get("/governance/meetings", ...route208.GET)
  .post("/governance/meetings", ...route208.POST)
  .get("/governance/meetings/:meeting", ...route207.GET)
  .post("/governance/meetings/:meeting/minutes", ...route204.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route205.POST)
  .post("/governance/meetings/:meeting/signatures", ...route206.POST)
  .get("/governance/regulations", ...route213.GET)
  .post("/governance/regulations", ...route213.POST)
  .get("/governance/regulations/effective", ...route212.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route209.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route209.POST)
  .get("/governance/regulations/:regulation/events", ...route210.GET)
  .post("/governance/regulations/:regulation/events", ...route210.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route211.GET,
  )
  .get("/governance/resolution-articles", ...route214.GET)
  .post("/governance/resolution-articles", ...route214.POST)
  .get("/governance/resolution-inspections", ...route215.GET)
  .post("/governance/resolution-inspections", ...route215.POST)
  .get("/governance/shareholder-classes", ...route216.GET)
  .post("/governance/shareholder-classes", ...route216.POST)
  .get("/governance/shareholder-inspections", ...route217.GET)
  .post("/governance/shareholder-inspections", ...route217.POST)
  .get("/governance/shareholder-movements", ...route218.GET)
  .post("/governance/shareholder-movements", ...route218.POST)
  .get("/governance/shareholder-register", ...route219.GET)
  .get("/governance/shareholders", ...route222.GET)
  .post("/governance/shareholders", ...route222.POST)
  .get("/governance/shareholders/:shareholder", ...route221.GET)
  .post("/governance/shareholders/:shareholder/links", ...route220.POST)
  .get("/governance/written-resolutions", ...route225.GET)
  .post("/governance/written-resolutions", ...route225.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route224.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route223.POST)
  .get("/knowledge/announcements", ...route229.GET)
  .post("/knowledge/announcements", ...route229.POST)
  .delete("/knowledge/announcements/:announcement", ...route228.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route226.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route226.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route227.POST)
  .get("/knowledge/documents", ...route231.GET)
  .post("/knowledge/documents", ...route231.POST)

const routePart33 = createRouteApp()
  .delete("/knowledge/documents/:document", ...route230.DELETE)
  .get("/marketing/campaigns", ...route237.GET)
  .post("/marketing/campaigns", ...route237.POST)
  .get("/marketing/campaigns/members", ...route235.GET)
  .post("/marketing/campaigns/members", ...route235.POST)
  .post("/marketing/campaigns/members/additions", ...route234.POST)
  .get("/marketing/campaigns/summaries", ...route236.GET)
  .delete("/marketing/campaigns/:campaign", ...route233.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route232.DELETE)
  .get("/marketing/leads", ...route239.GET)
  .post("/marketing/leads", ...route239.POST)
  .delete("/marketing/leads/:lead", ...route238.DELETE)
  .get("/safety/accidents", ...route241.GET)
  .post("/safety/accidents", ...route241.POST)
  .get("/safety/accidents/reports", ...route240.GET)
  .post("/safety/accidents/reports", ...route240.POST)
  .get("/safety/committees", ...route243.GET)
  .post("/safety/committees", ...route243.POST)
  .get("/safety/committees/meetings", ...route242.GET)
  .post("/safety/committees/meetings", ...route242.POST)
  .get("/safety/driving/alcohol-checks", ...route244.GET)
  .post("/safety/driving/alcohol-checks", ...route244.POST)
  .get("/safety/driving/detectors", ...route245.GET)
  .post("/safety/driving/detectors", ...route245.POST)
  .get("/safety/driving/logs", ...route246.GET)
  .post("/safety/driving/logs", ...route246.POST)
  .get("/safety/driving/maintenances", ...route247.GET)
  .post("/safety/driving/maintenances", ...route247.POST)
  .get("/safety/driving/managers", ...route248.GET)
  .post("/safety/driving/managers", ...route248.POST)
  .get("/safety/health/access-events", ...route249.GET)
  .get("/safety/health/designations", ...route250.GET)
  .post("/safety/health/designations", ...route250.POST)
  .get("/safety/health/records", ...route252.GET)
  .post("/safety/health/records", ...route252.POST)
  .get("/safety/health/records/:record", ...route251.GET)
  .get("/support/inquiries", ...route258.GET)
  .post("/support/inquiries", ...route258.POST)
  .get("/support/inquiries/disclosure", ...route257.GET)
  .get("/support/inquiries/:inquiry/entries", ...route253.GET)
  .post("/support/inquiries/:inquiry/entries", ...route253.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route254.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route255.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route255.POST)
  .get("/support/inquiries/:inquiry/links", ...route256.GET)
  .post("/support/inquiries/:inquiry/links", ...route256.POST)
  .get("/system/accounts", ...route266.GET)
  .post("/system/accounts", ...route266.POST)

const routePart34 = createRouteApp()
  .get("/system/accounts/:accountId", ...route265.GET)
  .patch("/system/accounts/:accountId", ...route265.PATCH)
  .get("/system/accounts/:accountId/identities", ...route260.GET)
  .post("/system/accounts/:accountId/identities", ...route260.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route259.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route259.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route261.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route262.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route264.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route264.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route263.DELETE)
  .post("/system/attachments", ...route271.POST)
  .post("/system/attachments/purge-unlinked", ...route270.POST)
  .get("/system/attachments/:attachmentId", ...route269.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route268.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route268.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route267.POST)
  .get("/system/audit-disclosure-policies", ...route272.GET)
  .post("/system/audit-disclosure-policies", ...route272.POST)
  .get("/system/audit-events", ...route274.GET)
  .get("/system/audit-events/:eventId", ...route273.GET)
  .post("/system/auth/password/reset", ...route275.POST)
  .patch("/system/auth/password/reset", ...route275.PATCH)
  .get("/system/batch-jobs", ...route276.GET)
  .post("/system/bootstrap", ...route277.POST)
  .get("/system/connectors", ...route279.GET)
  .post("/system/connectors", ...route279.POST)
  .patch("/system/connectors/:connectorId", ...route278.PATCH)
  .get("/system/health", ...route280.GET)
  .post("/system/machine-sessions", ...route281.POST)
  .get("/system/notifications", ...route283.GET)
  .post("/system/notifications", ...route283.POST)
  .patch("/system/notifications", ...route283.PATCH)
  .get("/system/notifications/unread-count", ...route284.GET)
  .get("/system/notifications/:notification", ...route282.GET)
  .patch("/system/notifications/:notification", ...route282.PATCH)
  .delete("/system/notifications/:notification", ...route282.DELETE)
  .post("/system/passkey-recoveries", ...route285.POST)
  .get("/system/permission-definitions", ...route286.GET)
  .get("/system/principals", ...route290.GET)
  .post("/system/principals", ...route290.POST)
  .get("/system/principals/:principalId", ...route289.GET)
  .patch("/system/principals/:principalId", ...route289.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route288.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route288.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route287.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route291.GET)
  .get("/system/roles", ...route293.GET)

const routePart35 = createRouteApp()
  .post("/system/roles", ...route293.POST)
  .get("/system/roles/:roleId", ...route292.GET)
  .patch("/system/roles/:roleId", ...route292.PATCH)
  .delete("/system/roles/:roleId", ...route292.DELETE)
  .post("/system/step-up-grants", ...route294.POST)
  .get("/talent/development", ...route296.GET)
  .post("/talent/development", ...route296.POST)
  .delete("/talent/development/:development", ...route295.DELETE)
  .get("/talent/meetings", ...route298.GET)
  .post("/talent/meetings", ...route298.POST)
  .delete("/talent/meetings/:meeting", ...route297.DELETE)
  .get("/talent/recognition", ...route300.GET)
  .post("/talent/recognition", ...route300.POST)
  .delete("/talent/recognition/:recognition", ...route299.DELETE)
  .get("/talent/recruitments/applications", ...route301.GET)
  .post("/talent/recruitments/applications", ...route301.POST)
  .get("/talent/recruitments/erasures", ...route302.GET)
  .post("/talent/recruitments/erasures", ...route302.POST)
  .get("/talent/recruitments/postings", ...route303.GET)
  .post("/talent/recruitments/postings", ...route303.POST)
  .get("/talent/responses", ...route305.GET)
  .post("/talent/responses", ...route305.POST)
  .delete("/talent/responses/:response", ...route304.DELETE)
  .get("/talent/reviews/cycles", ...route307.GET)
  .post("/talent/reviews/cycles", ...route307.POST)
  .get("/talent/reviews/cycles/:cycle", ...route306.GET)
  .get("/talent/reviews/sheets", ...route311.GET)
  .post("/talent/reviews/sheets", ...route311.POST)
  .get("/talent/reviews/sheets/:sheet", ...route310.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route308.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route309.GET)
  .get("/talent/surveys", ...route313.GET)
  .post("/talent/surveys", ...route313.POST)
  .delete("/talent/surveys/:survey", ...route312.DELETE)
  .get("/work/plans/phases", ...route316.GET)
  .post("/work/plans/phases", ...route316.POST)
  .delete("/work/plans/phases/:phase", ...route315.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route314.GET)
  .get("/work/plans/reports", ...route318.GET)
  .post("/work/plans/reports", ...route318.POST)
  .delete("/work/plans/reports/:report", ...route317.DELETE)
  .get("/work/projects", ...route320.GET)
  .post("/work/projects", ...route320.POST)
  .delete("/work/projects/:record", ...route319.DELETE)
  .get("/work/routines/definitions", ...route323.GET)
  .post("/work/routines/definitions", ...route323.POST)
  .delete("/work/routines/definitions/:slug", ...route322.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route321.POST)

const routePart36 = createRouteApp()
  .get("/work/routines/runs", ...route325.GET)
  .post("/work/routines/runs", ...route325.POST)
  .delete("/work/routines/runs/:run", ...route324.DELETE)
  .get("/work/tasks", ...route337.GET)
  .post("/work/tasks", ...route337.POST)
  .get("/work/tasks/:task", ...route336.GET)
  .delete("/work/tasks/:task", ...route336.DELETE)
  .post("/work/tasks/:task/accept", ...route326.POST)
  .post("/work/tasks/:task/approve", ...route327.POST)
  .post("/work/tasks/:task/cancel", ...route328.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route329.GET)
  .post("/work/tasks/:task/handovers", ...route332.POST)
  .post("/work/tasks/:task/handovers/accept", ...route330.POST)
  .post("/work/tasks/:task/handovers/decline", ...route331.POST)
  .get("/work/tasks/:task/history", ...route333.GET)
  .post("/work/tasks/:task/results", ...route334.POST)
  .post("/work/tasks/:task/return", ...route335.POST)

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
