// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route1: RouteModuleLoader = () => import("@/routes/accounting.budgets")
const route0: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget.variance")
const route2: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route6: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets")
const route3: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.$asset.schedule")
const route4: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.property-tax")
const route5: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.runs")
const route9: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route7: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route8: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route10: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route11: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route12: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route13: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route14: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route15: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route16: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route17: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route18: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route23: RouteModuleLoader = () => import("@/routes/app.collections")
const route19: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route20: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route21: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route22: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route24: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route25: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route27: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route26: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route28: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route29: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route30: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route31: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route32: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route33: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route34: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route35: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route36: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route37: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route41: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route38: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route39: RouteModuleLoader = () => import("@/routes/commerce.targets.probabilities")
const route40: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route42: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route43: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route52: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route48: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route44: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route45: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route46: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route47: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route49: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route50: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route51: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route53: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route56: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route54: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route55: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route58: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route57: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route59: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route60: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route62: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route61: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route63: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route64: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route65: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route66: RouteModuleLoader = () => import("@/routes/company.changes")
const route67: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route69: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route68: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route70: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route71: RouteModuleLoader = () => import("@/routes/company.definitions")
const route73: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route72: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route74: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route75: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route76: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route77: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route78: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route79: RouteModuleLoader = () => import("@/routes/company.employees")
const route80: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route81: RouteModuleLoader = () => import("@/routes/company.employments")
const route82: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route83: RouteModuleLoader = () => import("@/routes/company.features")
const route84: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route85: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route86: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route87: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route88: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route89: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route90: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route91: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route92: RouteModuleLoader = () => import("@/routes/company.notifications")
const route93: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route94: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route95: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route96: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route97: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route100: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route99: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route98: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route101: RouteModuleLoader = () => import("@/routes/company.people")
const route103: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route102: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route104: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route105: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route106: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route107: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route108: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route109: RouteModuleLoader = () => import("@/routes/company.profile")
const route110: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route111: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route112: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route114: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route115: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route116: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route121: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route117: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route118: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route119: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route120: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route124: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route122: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route123: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route125: RouteModuleLoader = () => import("@/routes/external.contacts")
const route126: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route130: RouteModuleLoader = () => import("@/routes/external.organizations")
const route127: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route128: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route129: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route132: RouteModuleLoader = () => import("@/routes/external.people")
const route131: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route135: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route133: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route134: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route139: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route136: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route137: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route138: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route142: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route140: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route141: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route143: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route149: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route144: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route145: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route146: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route147: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route148: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route157: RouteModuleLoader = () => import("@/routes/system.accounts")
const route156: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route151: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route150: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route152: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route153: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route155: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route154: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route162: RouteModuleLoader = () => import("@/routes/system.attachments")
const route160: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route159: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route158: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route161: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route163: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route165: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route164: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route166: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route167: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route168: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route175: RouteModuleLoader = () => import("@/routes/system.connectors")
const route174: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route177: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route176: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route179: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route178: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route180: RouteModuleLoader = () => import("@/routes/system.health")
const route182: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route185: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route184: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route183: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route186: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route188: RouteModuleLoader = () => import("@/routes/system.notifications")
const route187: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route189: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route191: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route192: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route195: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route193: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route194: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route199: RouteModuleLoader = () => import("@/routes/system.principals")
const route198: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route197: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route196: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route200: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route202: RouteModuleLoader = () => import("@/routes/system.roles")
const route201: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route204: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route206: RouteModuleLoader = () => import("@/routes/talent.development")
const route207: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route208: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route209: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route210: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route211: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route212: RouteModuleLoader = () => import("@/routes/talent.responses")
const route214: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route213: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route218: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route217: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route215: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route216: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route219: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route221: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route220: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route222: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route223: RouteModuleLoader = () => import("@/routes/work.projects")
const route225: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route224: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route226: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route238: RouteModuleLoader = () => import("@/routes/work.tasks")
const route237: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route227: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route228: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route229: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route230: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route233: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route231: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route232: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route234: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route235: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route236: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/budgets", route1],
  ["POST", "/accounting/budgets", route1],
  ["GET", "/accounting/budgets/:budget/variance", route0],
  ["GET", "/accounting/expenses", route2],
  ["POST", "/accounting/expenses", route2],
  ["GET", "/accounting/fixed-assets", route6],
  ["POST", "/accounting/fixed-assets", route6],
  ["GET", "/accounting/fixed-assets/property-tax", route4],
  ["GET", "/accounting/fixed-assets/runs", route5],
  ["POST", "/accounting/fixed-assets/runs", route5],
  ["GET", "/accounting/fixed-assets/:asset/schedule", route3],
  ["GET", "/accounting/invoices", route9],
  ["POST", "/accounting/invoices", route9],
  ["GET", "/accounting/invoices/payments", route7],
  ["POST", "/accounting/invoices/payments", route7],
  ["GET", "/accounting/invoices/receivables", route8],
  ["GET", "/accounting/journals/accounts", route10],
  ["POST", "/accounting/journals/accounts", route10],
  ["GET", "/accounting/journals/entries", route11],
  ["POST", "/accounting/journals/entries", route11],
  ["GET", "/accounting/journals/ledgers", route12],
  ["GET", "/accounting/journals/periods", route13],
  ["POST", "/accounting/journals/periods", route13],
  ["GET", "/accounting/journals/trial-balances", route14],
  ["POST", "/accounting/taxes/calculations", route15],
  ["POST", "/accounting/taxes/deductions", route16],
  ["GET", "/accounting/taxes/profiles", route17],
  ["POST", "/accounting/taxes/profiles", route17],
  ["GET", "/accounting/taxes/rules", route18],
  ["POST", "/app/collections", route23],
  ["POST", "/app/collections/exceptions", route19],
  ["POST", "/app/collections/grants", route20],
  ["POST", "/app/collections/inspect", route21],
  ["POST", "/app/collections/search", route22],
  ["GET", "/asset/bookings", route24],
  ["POST", "/asset/bookings", route24],
  ["GET", "/asset/equipment", route25],
  ["POST", "/asset/equipment", route25],
  ["GET", "/asset/licenses", route27],
  ["POST", "/asset/licenses", route27],
  ["GET", "/asset/licenses/assignments", route26],
  ["POST", "/asset/licenses/assignments", route26],
  ["GET", "/attendance/leave", route28],
  ["POST", "/attendance/leave", route28],
  ["GET", "/attendance/schedules", route29],
  ["POST", "/attendance/schedules", route29],
  ["GET", "/attendance/shifts", route30],
  ["POST", "/attendance/shifts", route30],
  ["GET", "/catalog/offerings", route31],
  ["POST", "/catalog/offerings", route31],
  ["GET", "/commerce/activities", route32],
  ["POST", "/commerce/activities", route32],
  ["GET", "/commerce/contracts", route33],
  ["POST", "/commerce/contracts", route33],
  ["GET", "/commerce/opportunities", route34],
  ["POST", "/commerce/opportunities", route34],
  ["GET", "/commerce/orders", route35],
  ["POST", "/commerce/orders", route35],
  ["GET", "/commerce/purchases", route36],
  ["POST", "/commerce/purchases", route36],
  ["GET", "/commerce/quotations", route37],
  ["POST", "/commerce/quotations", route37],
  ["GET", "/commerce/targets", route41],
  ["POST", "/commerce/targets", route41],
  ["GET", "/commerce/targets/probabilities", route39],
  ["POST", "/commerce/targets/probabilities", route39],
  ["GET", "/commerce/targets/snapshots", route40],
  ["POST", "/commerce/targets/snapshots", route40],
  ["GET", "/commerce/targets/:target/outlook", route38],
  ["GET", "/company/account-directory", route42],
  ["GET", "/company/account-employee-links", route43],
  ["POST", "/company/account-employee-links", route43],
  ["GET", "/company/application-requests", route52],
  ["POST", "/company/application-requests", route52],
  ["GET", "/company/application-requests/admin", route49],
  ["GET", "/company/application-requests/inbox", route50],
  ["GET", "/company/application-requests/me", route51],
  ["GET", "/company/application-requests/workflow-repairs", route53],
  ["GET", "/company/application-requests/:applicationRequest", route48],
  ["PUT", "/company/application-requests/:applicationRequest", route48],
  ["DELETE", "/company/application-requests/:applicationRequest", route48],
  ["POST", "/company/application-requests/:applicationRequest/approve", route44],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route45],
  ["POST", "/company/application-requests/:applicationRequest/reject", route46],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route47],
  ["GET", "/company/application-templates", route56],
  ["POST", "/company/application-templates", route56],
  ["GET", "/company/application-templates/:code", route54],
  ["PUT", "/company/application-templates/:code", route54],
  ["DELETE", "/company/application-templates/:code", route54],
  ["GET", "/company/application-templates/:code/workflow", route55],
  ["PUT", "/company/application-templates/:code/workflow", route55],
  ["GET", "/company/approval-delegations", route58],
  ["POST", "/company/approval-delegations", route58],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route57],
  ["GET", "/company/assignment-resource-adoptions", route59],
  ["POST", "/company/assignment-resource-adoptions", route59],
  ["POST", "/company/audit-event-exports", route60],
  ["GET", "/company/audit-events", route62],
  ["GET", "/company/audit-events/:eventId", route61],
  ["POST", "/company/authority-resolutions", route63],
  ["POST", "/company/bootstrap", route64],
  ["GET", "/company/capabilities", route65],
  ["GET", "/company/changes", route66],
  ["GET", "/company/current-profile", route67],
  ["GET", "/company/dashboard", route69],
  ["GET", "/company/dashboard/management", route68],
  ["GET", "/company/definition-resource-adoptions/:commandId", route70],
  ["GET", "/company/definitions", route71],
  ["POST", "/company/definitions", route71],
  ["GET", "/company/employee-directory", route73],
  ["GET", "/company/employee-directory/:code", route72],
  ["PUT", "/company/employee-directory/:code", route72],
  ["GET", "/company/employee-lifecycle/:code/events", route74],
  ["GET", "/company/employee-lifecycle/:code/state", route75],
  ["POST", "/company/employee-registrations", route76],
  ["POST", "/company/employee-resource-adoption-batches", route77],
  ["GET", "/company/employee-resource-adoptions", route78],
  ["POST", "/company/employee-resource-adoptions", route78],
  ["GET", "/company/employees", route79],
  ["POST", "/company/employees", route79],
  ["GET", "/company/employment-start-corrections", route80],
  ["POST", "/company/employment-start-corrections", route80],
  ["GET", "/company/employments", route81],
  ["POST", "/company/employments", route81],
  ["POST", "/company/external-identity-imports", route82],
  ["GET", "/company/features", route83],
  ["GET", "/company/grade-assignment-history", route84],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route86],
  ["GET", "/company/grade-award-archives/:commandId", route85],
  ["GET", "/company/inbox/counts", route87],
  ["GET", "/company/legacy-personnel-action-records", route88],
  ["GET", "/company/my-direct-reports", route89],
  ["GET", "/company/my-organization-units", route90],
  ["GET", "/company/my-profile", route91],
  ["PUT", "/company/my-profile", route91],
  ["POST", "/company/notifications", route92],
  ["POST", "/company/organization-changes", route93],
  ["GET", "/company/organization-profile", route94],
  ["PUT", "/company/organization-profile", route94],
  ["GET", "/company/organization-resource-adoptions", route95],
  ["POST", "/company/organization-resource-adoptions", route95],
  ["GET", "/company/organization-snapshots", route96],
  ["GET", "/company/organization-tree", route97],
  ["GET", "/company/organization-units", route100],
  ["POST", "/company/organization-units", route100],
  ["GET", "/company/organization-units/:code", route99],
  ["PUT", "/company/organization-units/:code", route99],
  ["DELETE", "/company/organization-units/:code", route99],
  ["GET", "/company/organization-units/:code/members", route98],
  ["GET", "/company/people", route101],
  ["POST", "/company/people", route101],
  ["POST", "/company/personal-data-erasure-requests", route103],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route102],
  ["GET", "/company/personnel-action-events", route104],
  ["POST", "/company/personnel-action-executions", route105],
  ["GET", "/company/personnel-action-requests", route106],
  ["POST", "/company/personnel-action-requests", route106],
  ["GET", "/company/personnel-actions", route107],
  ["GET", "/company/personnel-annotations", route108],
  ["GET", "/company/profile", route109],
  ["POST", "/company/profile", route109],
  ["GET", "/company/reporting-lines/:employeeCode", route110],
  ["GET", "/company/resource-history/:type/:resource", route111],
  ["GET", "/company/responsibility-resource-adoptions", route112],
  ["POST", "/company/responsibility-resource-adoptions", route112],
  ["GET", "/company/workforce-connection-completions", route114],
  ["POST", "/company/workforce-connection-completions", route114],
  ["GET", "/compliance/privacy-notices", route115],
  ["POST", "/compliance/privacy-notices", route115],
  ["GET", "/compliance/privacy-provisions", route116],
  ["POST", "/compliance/privacy-provisions", route116],
  ["GET", "/compliance/privacy-requests", route121],
  ["POST", "/compliance/privacy-requests", route121],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route117],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route117],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route118],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route119],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route120],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route120],
  ["GET", "/external/affiliations", route124],
  ["POST", "/external/affiliations", route124],
  ["GET", "/external/affiliations/:affiliation/notes", route122],
  ["POST", "/external/affiliations/:affiliation/notes", route122],
  ["GET", "/external/affiliations/:affiliation/roles", route123],
  ["POST", "/external/affiliations/:affiliation/roles", route123],
  ["GET", "/external/contacts", route125],
  ["POST", "/external/contacts", route125],
  ["GET", "/external/counterparties", route126],
  ["POST", "/external/counterparties", route126],
  ["GET", "/external/organizations", route130],
  ["POST", "/external/organizations", route130],
  ["GET", "/external/organizations/:organization/chart", route127],
  ["GET", "/external/organizations/:organization/departments", route128],
  ["POST", "/external/organizations/:organization/departments", route128],
  ["GET", "/external/organizations/:organization/notes", route129],
  ["POST", "/external/organizations/:organization/notes", route129],
  ["GET", "/external/people", route132],
  ["POST", "/external/people", route132],
  ["GET", "/external/people/:person/notes", route131],
  ["POST", "/external/people/:person/notes", route131],
  ["GET", "/goal/objectives", route135],
  ["POST", "/goal/objectives", route135],
  ["GET", "/goal/objectives/indicators", route133],
  ["POST", "/goal/objectives/indicators", route133],
  ["GET", "/goal/objectives/measurements", route134],
  ["POST", "/goal/objectives/measurements", route134],
  ["GET", "/governance/regulations", route139],
  ["POST", "/governance/regulations", route139],
  ["GET", "/governance/regulations/effective", route138],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route136],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route136],
  ["GET", "/governance/regulations/:regulation/events", route137],
  ["POST", "/governance/regulations/:regulation/events", route137],
  ["GET", "/knowledge/announcements", route142],
  ["POST", "/knowledge/announcements", route142],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route140],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route140],
  ["POST", "/knowledge/announcements/:announcement/reminders", route141],
  ["GET", "/knowledge/documents", route143],
  ["POST", "/knowledge/documents", route143],
  ["GET", "/support/inquiries", route149],
  ["POST", "/support/inquiries", route149],
  ["GET", "/support/inquiries/disclosure", route148],
  ["GET", "/support/inquiries/:inquiry/entries", route144],
  ["POST", "/support/inquiries/:inquiry/entries", route144],
  ["POST", "/support/inquiries/:inquiry/erasure", route145],
  ["GET", "/support/inquiries/:inquiry/harassment", route146],
  ["POST", "/support/inquiries/:inquiry/harassment", route146],
  ["GET", "/support/inquiries/:inquiry/links", route147],
  ["POST", "/support/inquiries/:inquiry/links", route147],
  ["GET", "/system/accounts", route157],
  ["POST", "/system/accounts", route157],
  ["GET", "/system/accounts/:accountId", route156],
  ["PATCH", "/system/accounts/:accountId", route156],
  ["GET", "/system/accounts/:accountId/identities", route151],
  ["POST", "/system/accounts/:accountId/identities", route151],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route150],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route150],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route152],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route153],
  ["GET", "/system/accounts/:accountId/role-bindings", route155],
  ["POST", "/system/accounts/:accountId/role-bindings", route155],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route154],
  ["POST", "/system/attachments", route162],
  ["POST", "/system/attachments/purge-unlinked", route161],
  ["GET", "/system/attachments/:attachmentId", route160],
  ["GET", "/system/attachments/:attachmentId/preservations", route159],
  ["POST", "/system/attachments/:attachmentId/preservations", route159],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route158],
  ["GET", "/system/audit-disclosure-policies", route163],
  ["POST", "/system/audit-disclosure-policies", route163],
  ["GET", "/system/audit-events", route165],
  ["GET", "/system/audit-events/:eventId", route164],
  ["POST", "/system/auth/password/reset", route166],
  ["PATCH", "/system/auth/password/reset", route166],
  ["GET", "/system/batch-jobs", route167],
  ["POST", "/system/bootstrap", route168],
  ["GET", "/system/connectors", route175],
  ["POST", "/system/connectors", route175],
  ["PATCH", "/system/connectors/:connectorId", route174],
  ["GET", "/system/dead-letters", route177],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route176],
  ["GET", "/system/deliveries", route179],
  ["POST", "/system/deliveries", route179],
  ["PATCH", "/system/deliveries/:deliveryId", route178],
  ["GET", "/system/health", route180],
  ["PATCH", "/system/inbox-messages/:messageId", route182],
  ["GET", "/system/integration-exchanges", route185],
  ["POST", "/system/integration-exchanges", route185],
  ["GET", "/system/integration-exchanges/:exchangeId", route184],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route184],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route183],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route183],
  ["POST", "/system/machine-sessions", route186],
  ["GET", "/system/notifications", route188],
  ["POST", "/system/notifications", route188],
  ["PATCH", "/system/notifications", route188],
  ["GET", "/system/notifications/unread-count", route189],
  ["GET", "/system/notifications/:notification", route187],
  ["PATCH", "/system/notifications/:notification", route187],
  ["DELETE", "/system/notifications/:notification", route187],
  ["POST", "/system/passkey-recoveries", route191],
  ["GET", "/system/permission-definitions", route192],
  ["GET", "/system/preserved-records", route195],
  ["GET", "/system/preserved-records/:recordId/content", route193],
  ["GET", "/system/preserved-records/:recordId/dossier", route194],
  ["GET", "/system/principals", route199],
  ["POST", "/system/principals", route199],
  ["GET", "/system/principals/:principalId", route198],
  ["PATCH", "/system/principals/:principalId", route198],
  ["GET", "/system/principals/:principalId/machine-credentials", route197],
  ["POST", "/system/principals/:principalId/machine-credentials", route197],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route196],
  ["GET", "/system/proposals/:number/versions/:version", route200],
  ["GET", "/system/roles", route202],
  ["POST", "/system/roles", route202],
  ["GET", "/system/roles/:roleId", route201],
  ["PATCH", "/system/roles/:roleId", route201],
  ["DELETE", "/system/roles/:roleId", route201],
  ["POST", "/system/step-up-grants", route204],
  ["GET", "/talent/development", route206],
  ["POST", "/talent/development", route206],
  ["GET", "/talent/meetings", route207],
  ["POST", "/talent/meetings", route207],
  ["GET", "/talent/recognition", route208],
  ["POST", "/talent/recognition", route208],
  ["GET", "/talent/recruitments/applications", route209],
  ["POST", "/talent/recruitments/applications", route209],
  ["GET", "/talent/recruitments/erasures", route210],
  ["POST", "/talent/recruitments/erasures", route210],
  ["GET", "/talent/recruitments/postings", route211],
  ["POST", "/talent/recruitments/postings", route211],
  ["GET", "/talent/responses", route212],
  ["POST", "/talent/responses", route212],
  ["GET", "/talent/reviews/cycles", route214],
  ["POST", "/talent/reviews/cycles", route214],
  ["GET", "/talent/reviews/cycles/:cycle", route213],
  ["GET", "/talent/reviews/sheets", route218],
  ["POST", "/talent/reviews/sheets", route218],
  ["GET", "/talent/reviews/sheets/:sheet", route217],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route215],
  ["GET", "/talent/reviews/sheets/:sheet/history", route216],
  ["GET", "/talent/surveys", route219],
  ["POST", "/talent/surveys", route219],
  ["GET", "/work/plans/phases", route221],
  ["POST", "/work/plans/phases", route221],
  ["GET", "/work/plans/phases/:phase/impact", route220],
  ["GET", "/work/plans/reports", route222],
  ["POST", "/work/plans/reports", route222],
  ["GET", "/work/projects", route223],
  ["POST", "/work/projects", route223],
  ["GET", "/work/routines/definitions", route225],
  ["POST", "/work/routines/definitions", route225],
  ["DELETE", "/work/routines/definitions/:slug", route224],
  ["GET", "/work/routines/runs", route226],
  ["POST", "/work/routines/runs", route226],
  ["GET", "/work/tasks", route238],
  ["POST", "/work/tasks", route238],
  ["GET", "/work/tasks/:task", route237],
  ["POST", "/work/tasks/:task/accept", route227],
  ["POST", "/work/tasks/:task/approve", route228],
  ["POST", "/work/tasks/:task/cancel", route229],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route230],
  ["POST", "/work/tasks/:task/handovers", route233],
  ["POST", "/work/tasks/:task/handovers/accept", route231],
  ["POST", "/work/tasks/:task/handovers/decline", route232],
  ["GET", "/work/tasks/:task/history", route234],
  ["POST", "/work/tasks/:task/results", route235],
  ["POST", "/work/tasks/:task/return", route236],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
