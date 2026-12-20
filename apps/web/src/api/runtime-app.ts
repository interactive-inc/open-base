// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route0: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route3: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route1: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route2: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route4: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route5: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route6: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route7: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route8: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route9: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route10: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route11: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route12: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route17: RouteModuleLoader = () => import("@/routes/app.collections")
const route13: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route14: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route15: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route16: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route18: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route19: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route21: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route20: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route22: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route23: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route24: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route25: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route26: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route27: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route28: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route29: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route30: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route31: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route35: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route32: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route33: RouteModuleLoader = () => import("@/routes/commerce.targets.probabilities")
const route34: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route36: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route37: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route46: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route42: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route38: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route39: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route40: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route41: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route43: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route44: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route45: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route47: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route50: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route48: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route49: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route52: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route51: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route53: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route54: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route56: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route55: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route57: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route58: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route59: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route60: RouteModuleLoader = () => import("@/routes/company.changes")
const route61: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route63: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route62: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route64: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route65: RouteModuleLoader = () => import("@/routes/company.definitions")
const route67: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route66: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route68: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route69: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route70: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route71: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route72: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route73: RouteModuleLoader = () => import("@/routes/company.employees")
const route74: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route75: RouteModuleLoader = () => import("@/routes/company.employments")
const route76: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route77: RouteModuleLoader = () => import("@/routes/company.features")
const route78: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route79: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route80: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route81: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route82: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route83: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route84: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route85: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route86: RouteModuleLoader = () => import("@/routes/company.notifications")
const route87: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route88: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route89: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route90: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route91: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route94: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route93: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route92: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route95: RouteModuleLoader = () => import("@/routes/company.people")
const route97: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route96: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route98: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route99: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route100: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route101: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route102: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route103: RouteModuleLoader = () => import("@/routes/company.profile")
const route104: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route105: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route106: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route108: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route111: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route109: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route110: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route114: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route112: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route113: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route115: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route116: RouteModuleLoader = () => import("@/routes/party.contacts")
const route117: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route125: RouteModuleLoader = () => import("@/routes/system.accounts")
const route124: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route119: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route118: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route120: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route121: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route123: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route122: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route130: RouteModuleLoader = () => import("@/routes/system.attachments")
const route128: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route127: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route126: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route129: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route131: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route133: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route132: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route134: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route135: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route136: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route143: RouteModuleLoader = () => import("@/routes/system.connectors")
const route142: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route145: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route144: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route147: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route146: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route148: RouteModuleLoader = () => import("@/routes/system.health")
const route150: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route153: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route152: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route151: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route154: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route156: RouteModuleLoader = () => import("@/routes/system.notifications")
const route155: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route157: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route159: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route160: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route163: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route161: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route162: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route167: RouteModuleLoader = () => import("@/routes/system.principals")
const route166: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route165: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route164: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route168: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route170: RouteModuleLoader = () => import("@/routes/system.roles")
const route169: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route172: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route174: RouteModuleLoader = () => import("@/routes/talent.development")
const route175: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route176: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route177: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route178: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route179: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route180: RouteModuleLoader = () => import("@/routes/talent.responses")
const route182: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route181: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route186: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route185: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route183: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route184: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route187: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route189: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route188: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route190: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route191: RouteModuleLoader = () => import("@/routes/work.projects")
const route193: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route192: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route194: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route206: RouteModuleLoader = () => import("@/routes/work.tasks")
const route205: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route195: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route196: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route197: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route198: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route201: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route199: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route200: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route202: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route203: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route204: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/expenses", route0],
  ["POST", "/accounting/expenses", route0],
  ["GET", "/accounting/invoices", route3],
  ["POST", "/accounting/invoices", route3],
  ["GET", "/accounting/invoices/payments", route1],
  ["POST", "/accounting/invoices/payments", route1],
  ["GET", "/accounting/invoices/receivables", route2],
  ["GET", "/accounting/journals/accounts", route4],
  ["POST", "/accounting/journals/accounts", route4],
  ["GET", "/accounting/journals/entries", route5],
  ["POST", "/accounting/journals/entries", route5],
  ["GET", "/accounting/journals/ledgers", route6],
  ["GET", "/accounting/journals/periods", route7],
  ["POST", "/accounting/journals/periods", route7],
  ["GET", "/accounting/journals/trial-balances", route8],
  ["POST", "/accounting/taxes/calculations", route9],
  ["POST", "/accounting/taxes/deductions", route10],
  ["GET", "/accounting/taxes/profiles", route11],
  ["POST", "/accounting/taxes/profiles", route11],
  ["GET", "/accounting/taxes/rules", route12],
  ["POST", "/app/collections", route17],
  ["POST", "/app/collections/exceptions", route13],
  ["POST", "/app/collections/grants", route14],
  ["POST", "/app/collections/inspect", route15],
  ["POST", "/app/collections/search", route16],
  ["GET", "/asset/bookings", route18],
  ["POST", "/asset/bookings", route18],
  ["GET", "/asset/equipment", route19],
  ["POST", "/asset/equipment", route19],
  ["GET", "/asset/licenses", route21],
  ["POST", "/asset/licenses", route21],
  ["GET", "/asset/licenses/assignments", route20],
  ["POST", "/asset/licenses/assignments", route20],
  ["GET", "/attendance/leave", route22],
  ["POST", "/attendance/leave", route22],
  ["GET", "/attendance/schedules", route23],
  ["POST", "/attendance/schedules", route23],
  ["GET", "/attendance/shifts", route24],
  ["POST", "/attendance/shifts", route24],
  ["GET", "/catalog/offerings", route25],
  ["POST", "/catalog/offerings", route25],
  ["GET", "/commerce/activities", route26],
  ["POST", "/commerce/activities", route26],
  ["GET", "/commerce/contracts", route27],
  ["POST", "/commerce/contracts", route27],
  ["GET", "/commerce/opportunities", route28],
  ["POST", "/commerce/opportunities", route28],
  ["GET", "/commerce/orders", route29],
  ["POST", "/commerce/orders", route29],
  ["GET", "/commerce/purchases", route30],
  ["POST", "/commerce/purchases", route30],
  ["GET", "/commerce/quotations", route31],
  ["POST", "/commerce/quotations", route31],
  ["GET", "/commerce/targets", route35],
  ["POST", "/commerce/targets", route35],
  ["GET", "/commerce/targets/probabilities", route33],
  ["POST", "/commerce/targets/probabilities", route33],
  ["GET", "/commerce/targets/snapshots", route34],
  ["POST", "/commerce/targets/snapshots", route34],
  ["GET", "/commerce/targets/:target/outlook", route32],
  ["GET", "/company/account-directory", route36],
  ["GET", "/company/account-employee-links", route37],
  ["POST", "/company/account-employee-links", route37],
  ["GET", "/company/application-requests", route46],
  ["POST", "/company/application-requests", route46],
  ["GET", "/company/application-requests/admin", route43],
  ["GET", "/company/application-requests/inbox", route44],
  ["GET", "/company/application-requests/me", route45],
  ["GET", "/company/application-requests/workflow-repairs", route47],
  ["GET", "/company/application-requests/:applicationRequest", route42],
  ["PUT", "/company/application-requests/:applicationRequest", route42],
  ["DELETE", "/company/application-requests/:applicationRequest", route42],
  ["POST", "/company/application-requests/:applicationRequest/approve", route38],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route39],
  ["POST", "/company/application-requests/:applicationRequest/reject", route40],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route41],
  ["GET", "/company/application-templates", route50],
  ["POST", "/company/application-templates", route50],
  ["GET", "/company/application-templates/:code", route48],
  ["PUT", "/company/application-templates/:code", route48],
  ["DELETE", "/company/application-templates/:code", route48],
  ["GET", "/company/application-templates/:code/workflow", route49],
  ["PUT", "/company/application-templates/:code/workflow", route49],
  ["GET", "/company/approval-delegations", route52],
  ["POST", "/company/approval-delegations", route52],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route51],
  ["GET", "/company/assignment-resource-adoptions", route53],
  ["POST", "/company/assignment-resource-adoptions", route53],
  ["POST", "/company/audit-event-exports", route54],
  ["GET", "/company/audit-events", route56],
  ["GET", "/company/audit-events/:eventId", route55],
  ["POST", "/company/authority-resolutions", route57],
  ["POST", "/company/bootstrap", route58],
  ["GET", "/company/capabilities", route59],
  ["GET", "/company/changes", route60],
  ["GET", "/company/current-profile", route61],
  ["GET", "/company/dashboard", route63],
  ["GET", "/company/dashboard/management", route62],
  ["GET", "/company/definition-resource-adoptions/:commandId", route64],
  ["GET", "/company/definitions", route65],
  ["POST", "/company/definitions", route65],
  ["GET", "/company/employee-directory", route67],
  ["GET", "/company/employee-directory/:code", route66],
  ["PUT", "/company/employee-directory/:code", route66],
  ["GET", "/company/employee-lifecycle/:code/events", route68],
  ["GET", "/company/employee-lifecycle/:code/state", route69],
  ["POST", "/company/employee-registrations", route70],
  ["POST", "/company/employee-resource-adoption-batches", route71],
  ["GET", "/company/employee-resource-adoptions", route72],
  ["POST", "/company/employee-resource-adoptions", route72],
  ["GET", "/company/employees", route73],
  ["POST", "/company/employees", route73],
  ["GET", "/company/employment-start-corrections", route74],
  ["POST", "/company/employment-start-corrections", route74],
  ["GET", "/company/employments", route75],
  ["POST", "/company/employments", route75],
  ["POST", "/company/external-identity-imports", route76],
  ["GET", "/company/features", route77],
  ["GET", "/company/grade-assignment-history", route78],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route80],
  ["GET", "/company/grade-award-archives/:commandId", route79],
  ["GET", "/company/inbox/counts", route81],
  ["GET", "/company/legacy-personnel-action-records", route82],
  ["GET", "/company/my-direct-reports", route83],
  ["GET", "/company/my-organization-units", route84],
  ["GET", "/company/my-profile", route85],
  ["PUT", "/company/my-profile", route85],
  ["POST", "/company/notifications", route86],
  ["POST", "/company/organization-changes", route87],
  ["GET", "/company/organization-profile", route88],
  ["PUT", "/company/organization-profile", route88],
  ["GET", "/company/organization-resource-adoptions", route89],
  ["POST", "/company/organization-resource-adoptions", route89],
  ["GET", "/company/organization-snapshots", route90],
  ["GET", "/company/organization-tree", route91],
  ["GET", "/company/organization-units", route94],
  ["POST", "/company/organization-units", route94],
  ["GET", "/company/organization-units/:code", route93],
  ["PUT", "/company/organization-units/:code", route93],
  ["DELETE", "/company/organization-units/:code", route93],
  ["GET", "/company/organization-units/:code/members", route92],
  ["GET", "/company/people", route95],
  ["POST", "/company/people", route95],
  ["POST", "/company/personal-data-erasure-requests", route97],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route96],
  ["GET", "/company/personnel-action-events", route98],
  ["POST", "/company/personnel-action-executions", route99],
  ["GET", "/company/personnel-action-requests", route100],
  ["POST", "/company/personnel-action-requests", route100],
  ["GET", "/company/personnel-actions", route101],
  ["GET", "/company/personnel-annotations", route102],
  ["GET", "/company/profile", route103],
  ["POST", "/company/profile", route103],
  ["GET", "/company/reporting-lines/:employeeCode", route104],
  ["GET", "/company/resource-history/:type/:resource", route105],
  ["GET", "/company/responsibility-resource-adoptions", route106],
  ["POST", "/company/responsibility-resource-adoptions", route106],
  ["GET", "/company/workforce-connection-completions", route108],
  ["POST", "/company/workforce-connection-completions", route108],
  ["GET", "/goal/objectives", route111],
  ["POST", "/goal/objectives", route111],
  ["GET", "/goal/objectives/indicators", route109],
  ["POST", "/goal/objectives/indicators", route109],
  ["GET", "/goal/objectives/measurements", route110],
  ["POST", "/goal/objectives/measurements", route110],
  ["GET", "/knowledge/announcements", route114],
  ["POST", "/knowledge/announcements", route114],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route112],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route112],
  ["POST", "/knowledge/announcements/:announcement/reminders", route113],
  ["GET", "/knowledge/documents", route115],
  ["POST", "/knowledge/documents", route115],
  ["GET", "/party/contacts", route116],
  ["POST", "/party/contacts", route116],
  ["GET", "/party/counterparties", route117],
  ["POST", "/party/counterparties", route117],
  ["GET", "/system/accounts", route125],
  ["POST", "/system/accounts", route125],
  ["GET", "/system/accounts/:accountId", route124],
  ["PATCH", "/system/accounts/:accountId", route124],
  ["GET", "/system/accounts/:accountId/identities", route119],
  ["POST", "/system/accounts/:accountId/identities", route119],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route118],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route118],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route120],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route121],
  ["GET", "/system/accounts/:accountId/role-bindings", route123],
  ["POST", "/system/accounts/:accountId/role-bindings", route123],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route122],
  ["POST", "/system/attachments", route130],
  ["POST", "/system/attachments/purge-unlinked", route129],
  ["GET", "/system/attachments/:attachmentId", route128],
  ["GET", "/system/attachments/:attachmentId/preservations", route127],
  ["POST", "/system/attachments/:attachmentId/preservations", route127],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route126],
  ["GET", "/system/audit-disclosure-policies", route131],
  ["POST", "/system/audit-disclosure-policies", route131],
  ["GET", "/system/audit-events", route133],
  ["GET", "/system/audit-events/:eventId", route132],
  ["POST", "/system/auth/password/reset", route134],
  ["PATCH", "/system/auth/password/reset", route134],
  ["GET", "/system/batch-jobs", route135],
  ["POST", "/system/bootstrap", route136],
  ["GET", "/system/connectors", route143],
  ["POST", "/system/connectors", route143],
  ["PATCH", "/system/connectors/:connectorId", route142],
  ["GET", "/system/dead-letters", route145],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route144],
  ["GET", "/system/deliveries", route147],
  ["POST", "/system/deliveries", route147],
  ["PATCH", "/system/deliveries/:deliveryId", route146],
  ["GET", "/system/health", route148],
  ["PATCH", "/system/inbox-messages/:messageId", route150],
  ["GET", "/system/integration-exchanges", route153],
  ["POST", "/system/integration-exchanges", route153],
  ["GET", "/system/integration-exchanges/:exchangeId", route152],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route152],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route151],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route151],
  ["POST", "/system/machine-sessions", route154],
  ["GET", "/system/notifications", route156],
  ["POST", "/system/notifications", route156],
  ["PATCH", "/system/notifications", route156],
  ["GET", "/system/notifications/unread-count", route157],
  ["GET", "/system/notifications/:notification", route155],
  ["PATCH", "/system/notifications/:notification", route155],
  ["DELETE", "/system/notifications/:notification", route155],
  ["POST", "/system/passkey-recoveries", route159],
  ["GET", "/system/permission-definitions", route160],
  ["GET", "/system/preserved-records", route163],
  ["GET", "/system/preserved-records/:recordId/content", route161],
  ["GET", "/system/preserved-records/:recordId/dossier", route162],
  ["GET", "/system/principals", route167],
  ["POST", "/system/principals", route167],
  ["GET", "/system/principals/:principalId", route166],
  ["PATCH", "/system/principals/:principalId", route166],
  ["GET", "/system/principals/:principalId/machine-credentials", route165],
  ["POST", "/system/principals/:principalId/machine-credentials", route165],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route164],
  ["GET", "/system/proposals/:number/versions/:version", route168],
  ["GET", "/system/roles", route170],
  ["POST", "/system/roles", route170],
  ["GET", "/system/roles/:roleId", route169],
  ["PATCH", "/system/roles/:roleId", route169],
  ["DELETE", "/system/roles/:roleId", route169],
  ["POST", "/system/step-up-grants", route172],
  ["GET", "/talent/development", route174],
  ["POST", "/talent/development", route174],
  ["GET", "/talent/meetings", route175],
  ["POST", "/talent/meetings", route175],
  ["GET", "/talent/recognition", route176],
  ["POST", "/talent/recognition", route176],
  ["GET", "/talent/recruitments/applications", route177],
  ["POST", "/talent/recruitments/applications", route177],
  ["GET", "/talent/recruitments/erasures", route178],
  ["POST", "/talent/recruitments/erasures", route178],
  ["GET", "/talent/recruitments/postings", route179],
  ["POST", "/talent/recruitments/postings", route179],
  ["GET", "/talent/responses", route180],
  ["POST", "/talent/responses", route180],
  ["GET", "/talent/reviews/cycles", route182],
  ["POST", "/talent/reviews/cycles", route182],
  ["GET", "/talent/reviews/cycles/:cycle", route181],
  ["GET", "/talent/reviews/sheets", route186],
  ["POST", "/talent/reviews/sheets", route186],
  ["GET", "/talent/reviews/sheets/:sheet", route185],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route183],
  ["GET", "/talent/reviews/sheets/:sheet/history", route184],
  ["GET", "/talent/surveys", route187],
  ["POST", "/talent/surveys", route187],
  ["GET", "/work/plans/phases", route189],
  ["POST", "/work/plans/phases", route189],
  ["GET", "/work/plans/phases/:phase/impact", route188],
  ["GET", "/work/plans/reports", route190],
  ["POST", "/work/plans/reports", route190],
  ["GET", "/work/projects", route191],
  ["POST", "/work/projects", route191],
  ["GET", "/work/routines/definitions", route193],
  ["POST", "/work/routines/definitions", route193],
  ["DELETE", "/work/routines/definitions/:slug", route192],
  ["GET", "/work/routines/runs", route194],
  ["POST", "/work/routines/runs", route194],
  ["GET", "/work/tasks", route206],
  ["POST", "/work/tasks", route206],
  ["GET", "/work/tasks/:task", route205],
  ["POST", "/work/tasks/:task/accept", route195],
  ["POST", "/work/tasks/:task/approve", route196],
  ["POST", "/work/tasks/:task/cancel", route197],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route198],
  ["POST", "/work/tasks/:task/handovers", route201],
  ["POST", "/work/tasks/:task/handovers/accept", route199],
  ["POST", "/work/tasks/:task/handovers/decline", route200],
  ["GET", "/work/tasks/:task/history", route202],
  ["POST", "/work/tasks/:task/results", route203],
  ["POST", "/work/tasks/:task/return", route204],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
