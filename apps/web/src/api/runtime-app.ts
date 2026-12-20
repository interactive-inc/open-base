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
const route5: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route3: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route4: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route6: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route7: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route8: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route9: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route10: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route11: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route12: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route13: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route14: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route19: RouteModuleLoader = () => import("@/routes/app.collections")
const route15: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route16: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route17: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route18: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route20: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route21: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route23: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route22: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route24: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route25: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route26: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route27: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route28: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route29: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route30: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route31: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route32: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route33: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route37: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route34: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route35: RouteModuleLoader = () => import("@/routes/commerce.targets.probabilities")
const route36: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route38: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route39: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route48: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route44: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route40: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route41: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route42: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route43: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route45: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route46: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route47: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route49: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route52: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route50: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route51: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route54: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route53: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route55: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route56: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route58: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route57: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route59: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route60: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route61: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route62: RouteModuleLoader = () => import("@/routes/company.changes")
const route63: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route65: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route64: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route66: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route67: RouteModuleLoader = () => import("@/routes/company.definitions")
const route69: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route68: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route70: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route71: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route72: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route73: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route74: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route75: RouteModuleLoader = () => import("@/routes/company.employees")
const route76: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route77: RouteModuleLoader = () => import("@/routes/company.employments")
const route78: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route79: RouteModuleLoader = () => import("@/routes/company.features")
const route80: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route81: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route82: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route83: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route84: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route85: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route86: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route87: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route88: RouteModuleLoader = () => import("@/routes/company.notifications")
const route89: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route90: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route91: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route92: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route93: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route96: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route95: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route94: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route97: RouteModuleLoader = () => import("@/routes/company.people")
const route99: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route98: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route100: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route101: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route102: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route103: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route104: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route105: RouteModuleLoader = () => import("@/routes/company.profile")
const route106: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route107: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route108: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route110: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route113: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route111: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route112: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route117: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route114: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route115: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route116: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route120: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route118: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route119: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route121: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route122: RouteModuleLoader = () => import("@/routes/party.contacts")
const route123: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route131: RouteModuleLoader = () => import("@/routes/system.accounts")
const route130: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route125: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route124: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route126: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route127: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route129: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route128: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route136: RouteModuleLoader = () => import("@/routes/system.attachments")
const route134: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route133: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route132: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route135: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route137: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route139: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route138: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route140: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route141: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route142: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route149: RouteModuleLoader = () => import("@/routes/system.connectors")
const route148: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route151: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route150: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route153: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route152: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route154: RouteModuleLoader = () => import("@/routes/system.health")
const route156: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route159: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route158: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route157: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route160: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route162: RouteModuleLoader = () => import("@/routes/system.notifications")
const route161: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route163: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route165: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route166: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route169: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route167: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route168: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route173: RouteModuleLoader = () => import("@/routes/system.principals")
const route172: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route171: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route170: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route174: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route176: RouteModuleLoader = () => import("@/routes/system.roles")
const route175: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route178: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route180: RouteModuleLoader = () => import("@/routes/talent.development")
const route181: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route182: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route183: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route184: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route185: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route186: RouteModuleLoader = () => import("@/routes/talent.responses")
const route188: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route187: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route192: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route191: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route189: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route190: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route193: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route195: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route194: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route196: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route197: RouteModuleLoader = () => import("@/routes/work.projects")
const route199: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route198: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route200: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route212: RouteModuleLoader = () => import("@/routes/work.tasks")
const route211: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route201: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route202: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route203: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route204: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route207: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route205: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route206: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route208: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route209: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route210: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/budgets", route1],
  ["POST", "/accounting/budgets", route1],
  ["GET", "/accounting/budgets/:budget/variance", route0],
  ["GET", "/accounting/expenses", route2],
  ["POST", "/accounting/expenses", route2],
  ["GET", "/accounting/invoices", route5],
  ["POST", "/accounting/invoices", route5],
  ["GET", "/accounting/invoices/payments", route3],
  ["POST", "/accounting/invoices/payments", route3],
  ["GET", "/accounting/invoices/receivables", route4],
  ["GET", "/accounting/journals/accounts", route6],
  ["POST", "/accounting/journals/accounts", route6],
  ["GET", "/accounting/journals/entries", route7],
  ["POST", "/accounting/journals/entries", route7],
  ["GET", "/accounting/journals/ledgers", route8],
  ["GET", "/accounting/journals/periods", route9],
  ["POST", "/accounting/journals/periods", route9],
  ["GET", "/accounting/journals/trial-balances", route10],
  ["POST", "/accounting/taxes/calculations", route11],
  ["POST", "/accounting/taxes/deductions", route12],
  ["GET", "/accounting/taxes/profiles", route13],
  ["POST", "/accounting/taxes/profiles", route13],
  ["GET", "/accounting/taxes/rules", route14],
  ["POST", "/app/collections", route19],
  ["POST", "/app/collections/exceptions", route15],
  ["POST", "/app/collections/grants", route16],
  ["POST", "/app/collections/inspect", route17],
  ["POST", "/app/collections/search", route18],
  ["GET", "/asset/bookings", route20],
  ["POST", "/asset/bookings", route20],
  ["GET", "/asset/equipment", route21],
  ["POST", "/asset/equipment", route21],
  ["GET", "/asset/licenses", route23],
  ["POST", "/asset/licenses", route23],
  ["GET", "/asset/licenses/assignments", route22],
  ["POST", "/asset/licenses/assignments", route22],
  ["GET", "/attendance/leave", route24],
  ["POST", "/attendance/leave", route24],
  ["GET", "/attendance/schedules", route25],
  ["POST", "/attendance/schedules", route25],
  ["GET", "/attendance/shifts", route26],
  ["POST", "/attendance/shifts", route26],
  ["GET", "/catalog/offerings", route27],
  ["POST", "/catalog/offerings", route27],
  ["GET", "/commerce/activities", route28],
  ["POST", "/commerce/activities", route28],
  ["GET", "/commerce/contracts", route29],
  ["POST", "/commerce/contracts", route29],
  ["GET", "/commerce/opportunities", route30],
  ["POST", "/commerce/opportunities", route30],
  ["GET", "/commerce/orders", route31],
  ["POST", "/commerce/orders", route31],
  ["GET", "/commerce/purchases", route32],
  ["POST", "/commerce/purchases", route32],
  ["GET", "/commerce/quotations", route33],
  ["POST", "/commerce/quotations", route33],
  ["GET", "/commerce/targets", route37],
  ["POST", "/commerce/targets", route37],
  ["GET", "/commerce/targets/probabilities", route35],
  ["POST", "/commerce/targets/probabilities", route35],
  ["GET", "/commerce/targets/snapshots", route36],
  ["POST", "/commerce/targets/snapshots", route36],
  ["GET", "/commerce/targets/:target/outlook", route34],
  ["GET", "/company/account-directory", route38],
  ["GET", "/company/account-employee-links", route39],
  ["POST", "/company/account-employee-links", route39],
  ["GET", "/company/application-requests", route48],
  ["POST", "/company/application-requests", route48],
  ["GET", "/company/application-requests/admin", route45],
  ["GET", "/company/application-requests/inbox", route46],
  ["GET", "/company/application-requests/me", route47],
  ["GET", "/company/application-requests/workflow-repairs", route49],
  ["GET", "/company/application-requests/:applicationRequest", route44],
  ["PUT", "/company/application-requests/:applicationRequest", route44],
  ["DELETE", "/company/application-requests/:applicationRequest", route44],
  ["POST", "/company/application-requests/:applicationRequest/approve", route40],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route41],
  ["POST", "/company/application-requests/:applicationRequest/reject", route42],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route43],
  ["GET", "/company/application-templates", route52],
  ["POST", "/company/application-templates", route52],
  ["GET", "/company/application-templates/:code", route50],
  ["PUT", "/company/application-templates/:code", route50],
  ["DELETE", "/company/application-templates/:code", route50],
  ["GET", "/company/application-templates/:code/workflow", route51],
  ["PUT", "/company/application-templates/:code/workflow", route51],
  ["GET", "/company/approval-delegations", route54],
  ["POST", "/company/approval-delegations", route54],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route53],
  ["GET", "/company/assignment-resource-adoptions", route55],
  ["POST", "/company/assignment-resource-adoptions", route55],
  ["POST", "/company/audit-event-exports", route56],
  ["GET", "/company/audit-events", route58],
  ["GET", "/company/audit-events/:eventId", route57],
  ["POST", "/company/authority-resolutions", route59],
  ["POST", "/company/bootstrap", route60],
  ["GET", "/company/capabilities", route61],
  ["GET", "/company/changes", route62],
  ["GET", "/company/current-profile", route63],
  ["GET", "/company/dashboard", route65],
  ["GET", "/company/dashboard/management", route64],
  ["GET", "/company/definition-resource-adoptions/:commandId", route66],
  ["GET", "/company/definitions", route67],
  ["POST", "/company/definitions", route67],
  ["GET", "/company/employee-directory", route69],
  ["GET", "/company/employee-directory/:code", route68],
  ["PUT", "/company/employee-directory/:code", route68],
  ["GET", "/company/employee-lifecycle/:code/events", route70],
  ["GET", "/company/employee-lifecycle/:code/state", route71],
  ["POST", "/company/employee-registrations", route72],
  ["POST", "/company/employee-resource-adoption-batches", route73],
  ["GET", "/company/employee-resource-adoptions", route74],
  ["POST", "/company/employee-resource-adoptions", route74],
  ["GET", "/company/employees", route75],
  ["POST", "/company/employees", route75],
  ["GET", "/company/employment-start-corrections", route76],
  ["POST", "/company/employment-start-corrections", route76],
  ["GET", "/company/employments", route77],
  ["POST", "/company/employments", route77],
  ["POST", "/company/external-identity-imports", route78],
  ["GET", "/company/features", route79],
  ["GET", "/company/grade-assignment-history", route80],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route82],
  ["GET", "/company/grade-award-archives/:commandId", route81],
  ["GET", "/company/inbox/counts", route83],
  ["GET", "/company/legacy-personnel-action-records", route84],
  ["GET", "/company/my-direct-reports", route85],
  ["GET", "/company/my-organization-units", route86],
  ["GET", "/company/my-profile", route87],
  ["PUT", "/company/my-profile", route87],
  ["POST", "/company/notifications", route88],
  ["POST", "/company/organization-changes", route89],
  ["GET", "/company/organization-profile", route90],
  ["PUT", "/company/organization-profile", route90],
  ["GET", "/company/organization-resource-adoptions", route91],
  ["POST", "/company/organization-resource-adoptions", route91],
  ["GET", "/company/organization-snapshots", route92],
  ["GET", "/company/organization-tree", route93],
  ["GET", "/company/organization-units", route96],
  ["POST", "/company/organization-units", route96],
  ["GET", "/company/organization-units/:code", route95],
  ["PUT", "/company/organization-units/:code", route95],
  ["DELETE", "/company/organization-units/:code", route95],
  ["GET", "/company/organization-units/:code/members", route94],
  ["GET", "/company/people", route97],
  ["POST", "/company/people", route97],
  ["POST", "/company/personal-data-erasure-requests", route99],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route98],
  ["GET", "/company/personnel-action-events", route100],
  ["POST", "/company/personnel-action-executions", route101],
  ["GET", "/company/personnel-action-requests", route102],
  ["POST", "/company/personnel-action-requests", route102],
  ["GET", "/company/personnel-actions", route103],
  ["GET", "/company/personnel-annotations", route104],
  ["GET", "/company/profile", route105],
  ["POST", "/company/profile", route105],
  ["GET", "/company/reporting-lines/:employeeCode", route106],
  ["GET", "/company/resource-history/:type/:resource", route107],
  ["GET", "/company/responsibility-resource-adoptions", route108],
  ["POST", "/company/responsibility-resource-adoptions", route108],
  ["GET", "/company/workforce-connection-completions", route110],
  ["POST", "/company/workforce-connection-completions", route110],
  ["GET", "/goal/objectives", route113],
  ["POST", "/goal/objectives", route113],
  ["GET", "/goal/objectives/indicators", route111],
  ["POST", "/goal/objectives/indicators", route111],
  ["GET", "/goal/objectives/measurements", route112],
  ["POST", "/goal/objectives/measurements", route112],
  ["GET", "/governance/regulations", route117],
  ["POST", "/governance/regulations", route117],
  ["GET", "/governance/regulations/effective", route116],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route114],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route114],
  ["GET", "/governance/regulations/:regulation/events", route115],
  ["POST", "/governance/regulations/:regulation/events", route115],
  ["GET", "/knowledge/announcements", route120],
  ["POST", "/knowledge/announcements", route120],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route118],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route118],
  ["POST", "/knowledge/announcements/:announcement/reminders", route119],
  ["GET", "/knowledge/documents", route121],
  ["POST", "/knowledge/documents", route121],
  ["GET", "/party/contacts", route122],
  ["POST", "/party/contacts", route122],
  ["GET", "/party/counterparties", route123],
  ["POST", "/party/counterparties", route123],
  ["GET", "/system/accounts", route131],
  ["POST", "/system/accounts", route131],
  ["GET", "/system/accounts/:accountId", route130],
  ["PATCH", "/system/accounts/:accountId", route130],
  ["GET", "/system/accounts/:accountId/identities", route125],
  ["POST", "/system/accounts/:accountId/identities", route125],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route124],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route124],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route126],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route127],
  ["GET", "/system/accounts/:accountId/role-bindings", route129],
  ["POST", "/system/accounts/:accountId/role-bindings", route129],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route128],
  ["POST", "/system/attachments", route136],
  ["POST", "/system/attachments/purge-unlinked", route135],
  ["GET", "/system/attachments/:attachmentId", route134],
  ["GET", "/system/attachments/:attachmentId/preservations", route133],
  ["POST", "/system/attachments/:attachmentId/preservations", route133],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route132],
  ["GET", "/system/audit-disclosure-policies", route137],
  ["POST", "/system/audit-disclosure-policies", route137],
  ["GET", "/system/audit-events", route139],
  ["GET", "/system/audit-events/:eventId", route138],
  ["POST", "/system/auth/password/reset", route140],
  ["PATCH", "/system/auth/password/reset", route140],
  ["GET", "/system/batch-jobs", route141],
  ["POST", "/system/bootstrap", route142],
  ["GET", "/system/connectors", route149],
  ["POST", "/system/connectors", route149],
  ["PATCH", "/system/connectors/:connectorId", route148],
  ["GET", "/system/dead-letters", route151],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route150],
  ["GET", "/system/deliveries", route153],
  ["POST", "/system/deliveries", route153],
  ["PATCH", "/system/deliveries/:deliveryId", route152],
  ["GET", "/system/health", route154],
  ["PATCH", "/system/inbox-messages/:messageId", route156],
  ["GET", "/system/integration-exchanges", route159],
  ["POST", "/system/integration-exchanges", route159],
  ["GET", "/system/integration-exchanges/:exchangeId", route158],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route158],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route157],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route157],
  ["POST", "/system/machine-sessions", route160],
  ["GET", "/system/notifications", route162],
  ["POST", "/system/notifications", route162],
  ["PATCH", "/system/notifications", route162],
  ["GET", "/system/notifications/unread-count", route163],
  ["GET", "/system/notifications/:notification", route161],
  ["PATCH", "/system/notifications/:notification", route161],
  ["DELETE", "/system/notifications/:notification", route161],
  ["POST", "/system/passkey-recoveries", route165],
  ["GET", "/system/permission-definitions", route166],
  ["GET", "/system/preserved-records", route169],
  ["GET", "/system/preserved-records/:recordId/content", route167],
  ["GET", "/system/preserved-records/:recordId/dossier", route168],
  ["GET", "/system/principals", route173],
  ["POST", "/system/principals", route173],
  ["GET", "/system/principals/:principalId", route172],
  ["PATCH", "/system/principals/:principalId", route172],
  ["GET", "/system/principals/:principalId/machine-credentials", route171],
  ["POST", "/system/principals/:principalId/machine-credentials", route171],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route170],
  ["GET", "/system/proposals/:number/versions/:version", route174],
  ["GET", "/system/roles", route176],
  ["POST", "/system/roles", route176],
  ["GET", "/system/roles/:roleId", route175],
  ["PATCH", "/system/roles/:roleId", route175],
  ["DELETE", "/system/roles/:roleId", route175],
  ["POST", "/system/step-up-grants", route178],
  ["GET", "/talent/development", route180],
  ["POST", "/talent/development", route180],
  ["GET", "/talent/meetings", route181],
  ["POST", "/talent/meetings", route181],
  ["GET", "/talent/recognition", route182],
  ["POST", "/talent/recognition", route182],
  ["GET", "/talent/recruitments/applications", route183],
  ["POST", "/talent/recruitments/applications", route183],
  ["GET", "/talent/recruitments/erasures", route184],
  ["POST", "/talent/recruitments/erasures", route184],
  ["GET", "/talent/recruitments/postings", route185],
  ["POST", "/talent/recruitments/postings", route185],
  ["GET", "/talent/responses", route186],
  ["POST", "/talent/responses", route186],
  ["GET", "/talent/reviews/cycles", route188],
  ["POST", "/talent/reviews/cycles", route188],
  ["GET", "/talent/reviews/cycles/:cycle", route187],
  ["GET", "/talent/reviews/sheets", route192],
  ["POST", "/talent/reviews/sheets", route192],
  ["GET", "/talent/reviews/sheets/:sheet", route191],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route189],
  ["GET", "/talent/reviews/sheets/:sheet/history", route190],
  ["GET", "/talent/surveys", route193],
  ["POST", "/talent/surveys", route193],
  ["GET", "/work/plans/phases", route195],
  ["POST", "/work/plans/phases", route195],
  ["GET", "/work/plans/phases/:phase/impact", route194],
  ["GET", "/work/plans/reports", route196],
  ["POST", "/work/plans/reports", route196],
  ["GET", "/work/projects", route197],
  ["POST", "/work/projects", route197],
  ["GET", "/work/routines/definitions", route199],
  ["POST", "/work/routines/definitions", route199],
  ["DELETE", "/work/routines/definitions/:slug", route198],
  ["GET", "/work/routines/runs", route200],
  ["POST", "/work/routines/runs", route200],
  ["GET", "/work/tasks", route212],
  ["POST", "/work/tasks", route212],
  ["GET", "/work/tasks/:task", route211],
  ["POST", "/work/tasks/:task/accept", route201],
  ["POST", "/work/tasks/:task/approve", route202],
  ["POST", "/work/tasks/:task/cancel", route203],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route204],
  ["POST", "/work/tasks/:task/handovers", route207],
  ["POST", "/work/tasks/:task/handovers/accept", route205],
  ["POST", "/work/tasks/:task/handovers/decline", route206],
  ["GET", "/work/tasks/:task/history", route208],
  ["POST", "/work/tasks/:task/results", route209],
  ["POST", "/work/tasks/:task/return", route210],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
