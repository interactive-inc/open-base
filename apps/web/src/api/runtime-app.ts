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
const route20: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route21: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route22: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route23: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route24: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route25: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route26: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route27: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route28: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route29: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route30: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route31: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route40: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route36: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route32: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route33: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route34: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route35: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route37: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route38: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route39: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route41: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route44: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route42: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route43: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route46: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route45: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route47: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route48: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route50: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route49: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route51: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route52: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route53: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route54: RouteModuleLoader = () => import("@/routes/company.changes")
const route55: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route57: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route56: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route58: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route59: RouteModuleLoader = () => import("@/routes/company.definitions")
const route61: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route60: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route62: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route63: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route64: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route65: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route66: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route67: RouteModuleLoader = () => import("@/routes/company.employees")
const route68: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route69: RouteModuleLoader = () => import("@/routes/company.employments")
const route70: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route71: RouteModuleLoader = () => import("@/routes/company.features")
const route72: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route73: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route74: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route75: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route76: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route77: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route78: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route79: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route80: RouteModuleLoader = () => import("@/routes/company.notifications")
const route81: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route82: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route83: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route84: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route85: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route88: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route87: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route86: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route89: RouteModuleLoader = () => import("@/routes/company.people")
const route91: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route90: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route92: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route93: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route94: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route95: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route96: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route97: RouteModuleLoader = () => import("@/routes/company.profile")
const route98: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route99: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route100: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route102: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route105: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route103: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route104: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route106: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route107: RouteModuleLoader = () => import("@/routes/party.contacts")
const route108: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route116: RouteModuleLoader = () => import("@/routes/system.accounts")
const route115: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route110: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route109: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route111: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route112: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route114: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route113: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route121: RouteModuleLoader = () => import("@/routes/system.attachments")
const route119: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route118: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route117: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route120: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route122: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route124: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route123: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route125: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route126: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route127: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route134: RouteModuleLoader = () => import("@/routes/system.connectors")
const route133: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route136: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route135: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route138: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route137: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route139: RouteModuleLoader = () => import("@/routes/system.health")
const route141: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route144: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route143: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route142: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route145: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route147: RouteModuleLoader = () => import("@/routes/system.notifications")
const route146: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route148: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route150: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route151: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route154: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route152: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route153: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route158: RouteModuleLoader = () => import("@/routes/system.principals")
const route157: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route156: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route155: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route159: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route161: RouteModuleLoader = () => import("@/routes/system.roles")
const route160: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route163: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route165: RouteModuleLoader = () => import("@/routes/talent.development")
const route166: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route167: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route168: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route169: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route170: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route171: RouteModuleLoader = () => import("@/routes/talent.responses")
const route173: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route172: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route177: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route176: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route174: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route175: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route178: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route179: RouteModuleLoader = () => import("@/routes/work.projects")
const route181: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route180: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route182: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route194: RouteModuleLoader = () => import("@/routes/work.tasks")
const route193: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route183: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route184: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route185: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route186: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route189: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route187: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route188: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route190: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route191: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route192: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/attendance/leave", route20],
  ["POST", "/attendance/leave", route20],
  ["GET", "/attendance/schedules", route21],
  ["POST", "/attendance/schedules", route21],
  ["GET", "/attendance/shifts", route22],
  ["POST", "/attendance/shifts", route22],
  ["GET", "/catalog/offerings", route23],
  ["POST", "/catalog/offerings", route23],
  ["GET", "/commerce/activities", route24],
  ["POST", "/commerce/activities", route24],
  ["GET", "/commerce/contracts", route25],
  ["POST", "/commerce/contracts", route25],
  ["GET", "/commerce/opportunities", route26],
  ["POST", "/commerce/opportunities", route26],
  ["GET", "/commerce/orders", route27],
  ["POST", "/commerce/orders", route27],
  ["GET", "/commerce/purchases", route28],
  ["POST", "/commerce/purchases", route28],
  ["GET", "/commerce/quotations", route29],
  ["POST", "/commerce/quotations", route29],
  ["GET", "/company/account-directory", route30],
  ["GET", "/company/account-employee-links", route31],
  ["POST", "/company/account-employee-links", route31],
  ["GET", "/company/application-requests", route40],
  ["POST", "/company/application-requests", route40],
  ["GET", "/company/application-requests/admin", route37],
  ["GET", "/company/application-requests/inbox", route38],
  ["GET", "/company/application-requests/me", route39],
  ["GET", "/company/application-requests/workflow-repairs", route41],
  ["GET", "/company/application-requests/:applicationRequest", route36],
  ["PUT", "/company/application-requests/:applicationRequest", route36],
  ["DELETE", "/company/application-requests/:applicationRequest", route36],
  ["POST", "/company/application-requests/:applicationRequest/approve", route32],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route33],
  ["POST", "/company/application-requests/:applicationRequest/reject", route34],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route35],
  ["GET", "/company/application-templates", route44],
  ["POST", "/company/application-templates", route44],
  ["GET", "/company/application-templates/:code", route42],
  ["PUT", "/company/application-templates/:code", route42],
  ["DELETE", "/company/application-templates/:code", route42],
  ["GET", "/company/application-templates/:code/workflow", route43],
  ["PUT", "/company/application-templates/:code/workflow", route43],
  ["GET", "/company/approval-delegations", route46],
  ["POST", "/company/approval-delegations", route46],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route45],
  ["GET", "/company/assignment-resource-adoptions", route47],
  ["POST", "/company/assignment-resource-adoptions", route47],
  ["POST", "/company/audit-event-exports", route48],
  ["GET", "/company/audit-events", route50],
  ["GET", "/company/audit-events/:eventId", route49],
  ["POST", "/company/authority-resolutions", route51],
  ["POST", "/company/bootstrap", route52],
  ["GET", "/company/capabilities", route53],
  ["GET", "/company/changes", route54],
  ["GET", "/company/current-profile", route55],
  ["GET", "/company/dashboard", route57],
  ["GET", "/company/dashboard/management", route56],
  ["GET", "/company/definition-resource-adoptions/:commandId", route58],
  ["GET", "/company/definitions", route59],
  ["POST", "/company/definitions", route59],
  ["GET", "/company/employee-directory", route61],
  ["GET", "/company/employee-directory/:code", route60],
  ["PUT", "/company/employee-directory/:code", route60],
  ["GET", "/company/employee-lifecycle/:code/events", route62],
  ["GET", "/company/employee-lifecycle/:code/state", route63],
  ["POST", "/company/employee-registrations", route64],
  ["POST", "/company/employee-resource-adoption-batches", route65],
  ["GET", "/company/employee-resource-adoptions", route66],
  ["POST", "/company/employee-resource-adoptions", route66],
  ["GET", "/company/employees", route67],
  ["POST", "/company/employees", route67],
  ["GET", "/company/employment-start-corrections", route68],
  ["POST", "/company/employment-start-corrections", route68],
  ["GET", "/company/employments", route69],
  ["POST", "/company/employments", route69],
  ["POST", "/company/external-identity-imports", route70],
  ["GET", "/company/features", route71],
  ["GET", "/company/grade-assignment-history", route72],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route74],
  ["GET", "/company/grade-award-archives/:commandId", route73],
  ["GET", "/company/inbox/counts", route75],
  ["GET", "/company/legacy-personnel-action-records", route76],
  ["GET", "/company/my-direct-reports", route77],
  ["GET", "/company/my-organization-units", route78],
  ["GET", "/company/my-profile", route79],
  ["PUT", "/company/my-profile", route79],
  ["POST", "/company/notifications", route80],
  ["POST", "/company/organization-changes", route81],
  ["GET", "/company/organization-profile", route82],
  ["PUT", "/company/organization-profile", route82],
  ["GET", "/company/organization-resource-adoptions", route83],
  ["POST", "/company/organization-resource-adoptions", route83],
  ["GET", "/company/organization-snapshots", route84],
  ["GET", "/company/organization-tree", route85],
  ["GET", "/company/organization-units", route88],
  ["POST", "/company/organization-units", route88],
  ["GET", "/company/organization-units/:code", route87],
  ["PUT", "/company/organization-units/:code", route87],
  ["DELETE", "/company/organization-units/:code", route87],
  ["GET", "/company/organization-units/:code/members", route86],
  ["GET", "/company/people", route89],
  ["POST", "/company/people", route89],
  ["POST", "/company/personal-data-erasure-requests", route91],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route90],
  ["GET", "/company/personnel-action-events", route92],
  ["POST", "/company/personnel-action-executions", route93],
  ["GET", "/company/personnel-action-requests", route94],
  ["POST", "/company/personnel-action-requests", route94],
  ["GET", "/company/personnel-actions", route95],
  ["GET", "/company/personnel-annotations", route96],
  ["GET", "/company/profile", route97],
  ["POST", "/company/profile", route97],
  ["GET", "/company/reporting-lines/:employeeCode", route98],
  ["GET", "/company/resource-history/:type/:resource", route99],
  ["GET", "/company/responsibility-resource-adoptions", route100],
  ["POST", "/company/responsibility-resource-adoptions", route100],
  ["GET", "/company/workforce-connection-completions", route102],
  ["POST", "/company/workforce-connection-completions", route102],
  ["GET", "/knowledge/announcements", route105],
  ["POST", "/knowledge/announcements", route105],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route103],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route103],
  ["POST", "/knowledge/announcements/:announcement/reminders", route104],
  ["GET", "/knowledge/documents", route106],
  ["POST", "/knowledge/documents", route106],
  ["GET", "/party/contacts", route107],
  ["POST", "/party/contacts", route107],
  ["GET", "/party/counterparties", route108],
  ["POST", "/party/counterparties", route108],
  ["GET", "/system/accounts", route116],
  ["POST", "/system/accounts", route116],
  ["GET", "/system/accounts/:accountId", route115],
  ["PATCH", "/system/accounts/:accountId", route115],
  ["GET", "/system/accounts/:accountId/identities", route110],
  ["POST", "/system/accounts/:accountId/identities", route110],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route109],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route109],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route111],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route112],
  ["GET", "/system/accounts/:accountId/role-bindings", route114],
  ["POST", "/system/accounts/:accountId/role-bindings", route114],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route113],
  ["POST", "/system/attachments", route121],
  ["POST", "/system/attachments/purge-unlinked", route120],
  ["GET", "/system/attachments/:attachmentId", route119],
  ["GET", "/system/attachments/:attachmentId/preservations", route118],
  ["POST", "/system/attachments/:attachmentId/preservations", route118],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route117],
  ["GET", "/system/audit-disclosure-policies", route122],
  ["POST", "/system/audit-disclosure-policies", route122],
  ["GET", "/system/audit-events", route124],
  ["GET", "/system/audit-events/:eventId", route123],
  ["POST", "/system/auth/password/reset", route125],
  ["PATCH", "/system/auth/password/reset", route125],
  ["GET", "/system/batch-jobs", route126],
  ["POST", "/system/bootstrap", route127],
  ["GET", "/system/connectors", route134],
  ["POST", "/system/connectors", route134],
  ["PATCH", "/system/connectors/:connectorId", route133],
  ["GET", "/system/dead-letters", route136],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route135],
  ["GET", "/system/deliveries", route138],
  ["POST", "/system/deliveries", route138],
  ["PATCH", "/system/deliveries/:deliveryId", route137],
  ["GET", "/system/health", route139],
  ["PATCH", "/system/inbox-messages/:messageId", route141],
  ["GET", "/system/integration-exchanges", route144],
  ["POST", "/system/integration-exchanges", route144],
  ["GET", "/system/integration-exchanges/:exchangeId", route143],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route143],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route142],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route142],
  ["POST", "/system/machine-sessions", route145],
  ["GET", "/system/notifications", route147],
  ["POST", "/system/notifications", route147],
  ["PATCH", "/system/notifications", route147],
  ["GET", "/system/notifications/unread-count", route148],
  ["GET", "/system/notifications/:notification", route146],
  ["PATCH", "/system/notifications/:notification", route146],
  ["DELETE", "/system/notifications/:notification", route146],
  ["POST", "/system/passkey-recoveries", route150],
  ["GET", "/system/permission-definitions", route151],
  ["GET", "/system/preserved-records", route154],
  ["GET", "/system/preserved-records/:recordId/content", route152],
  ["GET", "/system/preserved-records/:recordId/dossier", route153],
  ["GET", "/system/principals", route158],
  ["POST", "/system/principals", route158],
  ["GET", "/system/principals/:principalId", route157],
  ["PATCH", "/system/principals/:principalId", route157],
  ["GET", "/system/principals/:principalId/machine-credentials", route156],
  ["POST", "/system/principals/:principalId/machine-credentials", route156],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route155],
  ["GET", "/system/proposals/:number/versions/:version", route159],
  ["GET", "/system/roles", route161],
  ["POST", "/system/roles", route161],
  ["GET", "/system/roles/:roleId", route160],
  ["PATCH", "/system/roles/:roleId", route160],
  ["DELETE", "/system/roles/:roleId", route160],
  ["POST", "/system/step-up-grants", route163],
  ["GET", "/talent/development", route165],
  ["POST", "/talent/development", route165],
  ["GET", "/talent/meetings", route166],
  ["POST", "/talent/meetings", route166],
  ["GET", "/talent/recognition", route167],
  ["POST", "/talent/recognition", route167],
  ["GET", "/talent/recruitments/applications", route168],
  ["POST", "/talent/recruitments/applications", route168],
  ["GET", "/talent/recruitments/erasures", route169],
  ["POST", "/talent/recruitments/erasures", route169],
  ["GET", "/talent/recruitments/postings", route170],
  ["POST", "/talent/recruitments/postings", route170],
  ["GET", "/talent/responses", route171],
  ["POST", "/talent/responses", route171],
  ["GET", "/talent/reviews/cycles", route173],
  ["POST", "/talent/reviews/cycles", route173],
  ["GET", "/talent/reviews/cycles/:cycle", route172],
  ["GET", "/talent/reviews/sheets", route177],
  ["POST", "/talent/reviews/sheets", route177],
  ["GET", "/talent/reviews/sheets/:sheet", route176],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route174],
  ["GET", "/talent/reviews/sheets/:sheet/history", route175],
  ["GET", "/talent/surveys", route178],
  ["POST", "/talent/surveys", route178],
  ["GET", "/work/projects", route179],
  ["POST", "/work/projects", route179],
  ["GET", "/work/routines/definitions", route181],
  ["POST", "/work/routines/definitions", route181],
  ["DELETE", "/work/routines/definitions/:slug", route180],
  ["GET", "/work/routines/runs", route182],
  ["POST", "/work/routines/runs", route182],
  ["GET", "/work/tasks", route194],
  ["POST", "/work/tasks", route194],
  ["GET", "/work/tasks/:task", route193],
  ["POST", "/work/tasks/:task/accept", route183],
  ["POST", "/work/tasks/:task/approve", route184],
  ["POST", "/work/tasks/:task/cancel", route185],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route186],
  ["POST", "/work/tasks/:task/handovers", route189],
  ["POST", "/work/tasks/:task/handovers/accept", route187],
  ["POST", "/work/tasks/:task/handovers/decline", route188],
  ["GET", "/work/tasks/:task/history", route190],
  ["POST", "/work/tasks/:task/results", route191],
  ["POST", "/work/tasks/:task/return", route192],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
