// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route2: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route0: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route1: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route3: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route4: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route5: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route6: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route7: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route8: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route9: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route10: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route11: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route16: RouteModuleLoader = () => import("@/routes/app.collections")
const route12: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route13: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route14: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route15: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route17: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route18: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route19: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route20: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route21: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route22: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route23: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route24: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route25: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route26: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route27: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route28: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route29: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route30: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route39: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route35: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route31: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route32: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route33: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route34: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route36: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route37: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route38: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route40: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route43: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route41: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route42: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route45: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route44: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route46: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route47: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route49: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route48: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route50: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route51: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route52: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route53: RouteModuleLoader = () => import("@/routes/company.changes")
const route54: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route56: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route55: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route57: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route58: RouteModuleLoader = () => import("@/routes/company.definitions")
const route60: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route59: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route61: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route62: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route63: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route64: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route65: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route66: RouteModuleLoader = () => import("@/routes/company.employees")
const route67: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route68: RouteModuleLoader = () => import("@/routes/company.employments")
const route69: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route70: RouteModuleLoader = () => import("@/routes/company.features")
const route71: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route72: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route73: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route74: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route75: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route76: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route77: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route78: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route79: RouteModuleLoader = () => import("@/routes/company.notifications")
const route80: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route81: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route82: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route83: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route84: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route87: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route86: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route85: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route88: RouteModuleLoader = () => import("@/routes/company.people")
const route90: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route89: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route91: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route92: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route93: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route94: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route95: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route96: RouteModuleLoader = () => import("@/routes/company.profile")
const route97: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route98: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route99: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route101: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route102: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route103: RouteModuleLoader = () => import("@/routes/party.contacts")
const route104: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route112: RouteModuleLoader = () => import("@/routes/system.accounts")
const route111: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route106: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route105: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route107: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route108: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route110: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route109: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route117: RouteModuleLoader = () => import("@/routes/system.attachments")
const route115: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route114: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route113: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route116: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route118: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route120: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route119: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route121: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route122: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route123: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route130: RouteModuleLoader = () => import("@/routes/system.connectors")
const route129: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route132: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route131: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route134: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route133: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route135: RouteModuleLoader = () => import("@/routes/system.health")
const route137: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route140: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route139: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route138: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route141: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route143: RouteModuleLoader = () => import("@/routes/system.notifications")
const route142: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route144: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route146: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route147: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route150: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route148: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route149: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route154: RouteModuleLoader = () => import("@/routes/system.principals")
const route153: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route152: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route151: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route155: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route157: RouteModuleLoader = () => import("@/routes/system.roles")
const route156: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route159: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route161: RouteModuleLoader = () => import("@/routes/talent.development")
const route162: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route163: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route164: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route165: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route166: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route167: RouteModuleLoader = () => import("@/routes/talent.responses")
const route169: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route168: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route173: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route172: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route170: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route171: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route174: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route175: RouteModuleLoader = () => import("@/routes/work.projects")
const route177: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route176: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route178: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route190: RouteModuleLoader = () => import("@/routes/work.tasks")
const route189: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route179: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route180: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route181: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route182: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route185: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route183: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route184: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route186: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route187: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route188: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/invoices", route2],
  ["POST", "/accounting/invoices", route2],
  ["GET", "/accounting/invoices/payments", route0],
  ["POST", "/accounting/invoices/payments", route0],
  ["GET", "/accounting/invoices/receivables", route1],
  ["GET", "/accounting/journals/accounts", route3],
  ["POST", "/accounting/journals/accounts", route3],
  ["GET", "/accounting/journals/entries", route4],
  ["POST", "/accounting/journals/entries", route4],
  ["GET", "/accounting/journals/ledgers", route5],
  ["GET", "/accounting/journals/periods", route6],
  ["POST", "/accounting/journals/periods", route6],
  ["GET", "/accounting/journals/trial-balances", route7],
  ["POST", "/accounting/taxes/calculations", route8],
  ["POST", "/accounting/taxes/deductions", route9],
  ["GET", "/accounting/taxes/profiles", route10],
  ["POST", "/accounting/taxes/profiles", route10],
  ["GET", "/accounting/taxes/rules", route11],
  ["POST", "/app/collections", route16],
  ["POST", "/app/collections/exceptions", route12],
  ["POST", "/app/collections/grants", route13],
  ["POST", "/app/collections/inspect", route14],
  ["POST", "/app/collections/search", route15],
  ["GET", "/asset/bookings", route17],
  ["POST", "/asset/bookings", route17],
  ["GET", "/asset/equipment", route18],
  ["POST", "/asset/equipment", route18],
  ["GET", "/attendance/leave", route19],
  ["POST", "/attendance/leave", route19],
  ["GET", "/attendance/schedules", route20],
  ["POST", "/attendance/schedules", route20],
  ["GET", "/attendance/shifts", route21],
  ["POST", "/attendance/shifts", route21],
  ["GET", "/catalog/offerings", route22],
  ["POST", "/catalog/offerings", route22],
  ["GET", "/commerce/activities", route23],
  ["POST", "/commerce/activities", route23],
  ["GET", "/commerce/contracts", route24],
  ["POST", "/commerce/contracts", route24],
  ["GET", "/commerce/opportunities", route25],
  ["POST", "/commerce/opportunities", route25],
  ["GET", "/commerce/orders", route26],
  ["POST", "/commerce/orders", route26],
  ["GET", "/commerce/purchases", route27],
  ["POST", "/commerce/purchases", route27],
  ["GET", "/commerce/quotations", route28],
  ["POST", "/commerce/quotations", route28],
  ["GET", "/company/account-directory", route29],
  ["GET", "/company/account-employee-links", route30],
  ["POST", "/company/account-employee-links", route30],
  ["GET", "/company/application-requests", route39],
  ["POST", "/company/application-requests", route39],
  ["GET", "/company/application-requests/admin", route36],
  ["GET", "/company/application-requests/inbox", route37],
  ["GET", "/company/application-requests/me", route38],
  ["GET", "/company/application-requests/workflow-repairs", route40],
  ["GET", "/company/application-requests/:applicationRequest", route35],
  ["PUT", "/company/application-requests/:applicationRequest", route35],
  ["DELETE", "/company/application-requests/:applicationRequest", route35],
  ["POST", "/company/application-requests/:applicationRequest/approve", route31],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route32],
  ["POST", "/company/application-requests/:applicationRequest/reject", route33],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route34],
  ["GET", "/company/application-templates", route43],
  ["POST", "/company/application-templates", route43],
  ["GET", "/company/application-templates/:code", route41],
  ["PUT", "/company/application-templates/:code", route41],
  ["DELETE", "/company/application-templates/:code", route41],
  ["GET", "/company/application-templates/:code/workflow", route42],
  ["PUT", "/company/application-templates/:code/workflow", route42],
  ["GET", "/company/approval-delegations", route45],
  ["POST", "/company/approval-delegations", route45],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route44],
  ["GET", "/company/assignment-resource-adoptions", route46],
  ["POST", "/company/assignment-resource-adoptions", route46],
  ["POST", "/company/audit-event-exports", route47],
  ["GET", "/company/audit-events", route49],
  ["GET", "/company/audit-events/:eventId", route48],
  ["POST", "/company/authority-resolutions", route50],
  ["POST", "/company/bootstrap", route51],
  ["GET", "/company/capabilities", route52],
  ["GET", "/company/changes", route53],
  ["GET", "/company/current-profile", route54],
  ["GET", "/company/dashboard", route56],
  ["GET", "/company/dashboard/management", route55],
  ["GET", "/company/definition-resource-adoptions/:commandId", route57],
  ["GET", "/company/definitions", route58],
  ["POST", "/company/definitions", route58],
  ["GET", "/company/employee-directory", route60],
  ["GET", "/company/employee-directory/:code", route59],
  ["PUT", "/company/employee-directory/:code", route59],
  ["GET", "/company/employee-lifecycle/:code/events", route61],
  ["GET", "/company/employee-lifecycle/:code/state", route62],
  ["POST", "/company/employee-registrations", route63],
  ["POST", "/company/employee-resource-adoption-batches", route64],
  ["GET", "/company/employee-resource-adoptions", route65],
  ["POST", "/company/employee-resource-adoptions", route65],
  ["GET", "/company/employees", route66],
  ["POST", "/company/employees", route66],
  ["GET", "/company/employment-start-corrections", route67],
  ["POST", "/company/employment-start-corrections", route67],
  ["GET", "/company/employments", route68],
  ["POST", "/company/employments", route68],
  ["POST", "/company/external-identity-imports", route69],
  ["GET", "/company/features", route70],
  ["GET", "/company/grade-assignment-history", route71],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route73],
  ["GET", "/company/grade-award-archives/:commandId", route72],
  ["GET", "/company/inbox/counts", route74],
  ["GET", "/company/legacy-personnel-action-records", route75],
  ["GET", "/company/my-direct-reports", route76],
  ["GET", "/company/my-organization-units", route77],
  ["GET", "/company/my-profile", route78],
  ["PUT", "/company/my-profile", route78],
  ["POST", "/company/notifications", route79],
  ["POST", "/company/organization-changes", route80],
  ["GET", "/company/organization-profile", route81],
  ["PUT", "/company/organization-profile", route81],
  ["GET", "/company/organization-resource-adoptions", route82],
  ["POST", "/company/organization-resource-adoptions", route82],
  ["GET", "/company/organization-snapshots", route83],
  ["GET", "/company/organization-tree", route84],
  ["GET", "/company/organization-units", route87],
  ["POST", "/company/organization-units", route87],
  ["GET", "/company/organization-units/:code", route86],
  ["PUT", "/company/organization-units/:code", route86],
  ["DELETE", "/company/organization-units/:code", route86],
  ["GET", "/company/organization-units/:code/members", route85],
  ["GET", "/company/people", route88],
  ["POST", "/company/people", route88],
  ["POST", "/company/personal-data-erasure-requests", route90],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route89],
  ["GET", "/company/personnel-action-events", route91],
  ["POST", "/company/personnel-action-executions", route92],
  ["GET", "/company/personnel-action-requests", route93],
  ["POST", "/company/personnel-action-requests", route93],
  ["GET", "/company/personnel-actions", route94],
  ["GET", "/company/personnel-annotations", route95],
  ["GET", "/company/profile", route96],
  ["POST", "/company/profile", route96],
  ["GET", "/company/reporting-lines/:employeeCode", route97],
  ["GET", "/company/resource-history/:type/:resource", route98],
  ["GET", "/company/responsibility-resource-adoptions", route99],
  ["POST", "/company/responsibility-resource-adoptions", route99],
  ["GET", "/company/workforce-connection-completions", route101],
  ["POST", "/company/workforce-connection-completions", route101],
  ["GET", "/knowledge/documents", route102],
  ["POST", "/knowledge/documents", route102],
  ["GET", "/party/contacts", route103],
  ["POST", "/party/contacts", route103],
  ["GET", "/party/counterparties", route104],
  ["POST", "/party/counterparties", route104],
  ["GET", "/system/accounts", route112],
  ["POST", "/system/accounts", route112],
  ["GET", "/system/accounts/:accountId", route111],
  ["PATCH", "/system/accounts/:accountId", route111],
  ["GET", "/system/accounts/:accountId/identities", route106],
  ["POST", "/system/accounts/:accountId/identities", route106],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route105],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route105],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route107],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route108],
  ["GET", "/system/accounts/:accountId/role-bindings", route110],
  ["POST", "/system/accounts/:accountId/role-bindings", route110],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route109],
  ["POST", "/system/attachments", route117],
  ["POST", "/system/attachments/purge-unlinked", route116],
  ["GET", "/system/attachments/:attachmentId", route115],
  ["GET", "/system/attachments/:attachmentId/preservations", route114],
  ["POST", "/system/attachments/:attachmentId/preservations", route114],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route113],
  ["GET", "/system/audit-disclosure-policies", route118],
  ["POST", "/system/audit-disclosure-policies", route118],
  ["GET", "/system/audit-events", route120],
  ["GET", "/system/audit-events/:eventId", route119],
  ["POST", "/system/auth/password/reset", route121],
  ["PATCH", "/system/auth/password/reset", route121],
  ["GET", "/system/batch-jobs", route122],
  ["POST", "/system/bootstrap", route123],
  ["GET", "/system/connectors", route130],
  ["POST", "/system/connectors", route130],
  ["PATCH", "/system/connectors/:connectorId", route129],
  ["GET", "/system/dead-letters", route132],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route131],
  ["GET", "/system/deliveries", route134],
  ["POST", "/system/deliveries", route134],
  ["PATCH", "/system/deliveries/:deliveryId", route133],
  ["GET", "/system/health", route135],
  ["PATCH", "/system/inbox-messages/:messageId", route137],
  ["GET", "/system/integration-exchanges", route140],
  ["POST", "/system/integration-exchanges", route140],
  ["GET", "/system/integration-exchanges/:exchangeId", route139],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route139],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route138],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route138],
  ["POST", "/system/machine-sessions", route141],
  ["GET", "/system/notifications", route143],
  ["POST", "/system/notifications", route143],
  ["PATCH", "/system/notifications", route143],
  ["GET", "/system/notifications/unread-count", route144],
  ["GET", "/system/notifications/:notification", route142],
  ["PATCH", "/system/notifications/:notification", route142],
  ["DELETE", "/system/notifications/:notification", route142],
  ["POST", "/system/passkey-recoveries", route146],
  ["GET", "/system/permission-definitions", route147],
  ["GET", "/system/preserved-records", route150],
  ["GET", "/system/preserved-records/:recordId/content", route148],
  ["GET", "/system/preserved-records/:recordId/dossier", route149],
  ["GET", "/system/principals", route154],
  ["POST", "/system/principals", route154],
  ["GET", "/system/principals/:principalId", route153],
  ["PATCH", "/system/principals/:principalId", route153],
  ["GET", "/system/principals/:principalId/machine-credentials", route152],
  ["POST", "/system/principals/:principalId/machine-credentials", route152],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route151],
  ["GET", "/system/proposals/:number/versions/:version", route155],
  ["GET", "/system/roles", route157],
  ["POST", "/system/roles", route157],
  ["GET", "/system/roles/:roleId", route156],
  ["PATCH", "/system/roles/:roleId", route156],
  ["DELETE", "/system/roles/:roleId", route156],
  ["POST", "/system/step-up-grants", route159],
  ["GET", "/talent/development", route161],
  ["POST", "/talent/development", route161],
  ["GET", "/talent/meetings", route162],
  ["POST", "/talent/meetings", route162],
  ["GET", "/talent/recognition", route163],
  ["POST", "/talent/recognition", route163],
  ["GET", "/talent/recruitments/applications", route164],
  ["POST", "/talent/recruitments/applications", route164],
  ["GET", "/talent/recruitments/erasures", route165],
  ["POST", "/talent/recruitments/erasures", route165],
  ["GET", "/talent/recruitments/postings", route166],
  ["POST", "/talent/recruitments/postings", route166],
  ["GET", "/talent/responses", route167],
  ["POST", "/talent/responses", route167],
  ["GET", "/talent/reviews/cycles", route169],
  ["POST", "/talent/reviews/cycles", route169],
  ["GET", "/talent/reviews/cycles/:cycle", route168],
  ["GET", "/talent/reviews/sheets", route173],
  ["POST", "/talent/reviews/sheets", route173],
  ["GET", "/talent/reviews/sheets/:sheet", route172],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route170],
  ["GET", "/talent/reviews/sheets/:sheet/history", route171],
  ["GET", "/talent/surveys", route174],
  ["POST", "/talent/surveys", route174],
  ["GET", "/work/projects", route175],
  ["POST", "/work/projects", route175],
  ["GET", "/work/routines/definitions", route177],
  ["POST", "/work/routines/definitions", route177],
  ["DELETE", "/work/routines/definitions/:slug", route176],
  ["GET", "/work/routines/runs", route178],
  ["POST", "/work/routines/runs", route178],
  ["GET", "/work/tasks", route190],
  ["POST", "/work/tasks", route190],
  ["GET", "/work/tasks/:task", route189],
  ["POST", "/work/tasks/:task/accept", route179],
  ["POST", "/work/tasks/:task/approve", route180],
  ["POST", "/work/tasks/:task/cancel", route181],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route182],
  ["POST", "/work/tasks/:task/handovers", route185],
  ["POST", "/work/tasks/:task/handovers/accept", route183],
  ["POST", "/work/tasks/:task/handovers/decline", route184],
  ["GET", "/work/tasks/:task/history", route186],
  ["POST", "/work/tasks/:task/results", route187],
  ["POST", "/work/tasks/:task/return", route188],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method))
  }
  return app
}
