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
const route32: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route33: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route42: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route38: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route34: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route35: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route36: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route37: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route39: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route40: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route41: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route43: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route46: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route44: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route45: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route48: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route47: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route49: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route50: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route52: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route51: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route53: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route54: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route55: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route56: RouteModuleLoader = () => import("@/routes/company.changes")
const route57: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route59: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route58: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route60: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route61: RouteModuleLoader = () => import("@/routes/company.definitions")
const route63: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route62: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route64: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route65: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route66: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route67: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route68: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route69: RouteModuleLoader = () => import("@/routes/company.employees")
const route70: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route71: RouteModuleLoader = () => import("@/routes/company.employments")
const route72: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route73: RouteModuleLoader = () => import("@/routes/company.features")
const route74: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route75: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route77: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route78: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route79: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route80: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route81: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route82: RouteModuleLoader = () => import("@/routes/company.notifications")
const route83: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route84: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route85: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route86: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route87: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route90: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route89: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route88: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route91: RouteModuleLoader = () => import("@/routes/company.people")
const route93: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route92: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route94: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route95: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route96: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route97: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route98: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route99: RouteModuleLoader = () => import("@/routes/company.profile")
const route100: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route101: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route102: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route104: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route107: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route105: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route106: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route108: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route109: RouteModuleLoader = () => import("@/routes/party.contacts")
const route110: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route118: RouteModuleLoader = () => import("@/routes/system.accounts")
const route117: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route112: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route111: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route113: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route114: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route116: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route115: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route123: RouteModuleLoader = () => import("@/routes/system.attachments")
const route121: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route120: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route119: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route122: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route124: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route126: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route125: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route127: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route128: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route129: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route136: RouteModuleLoader = () => import("@/routes/system.connectors")
const route135: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route138: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route137: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route140: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route139: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route141: RouteModuleLoader = () => import("@/routes/system.health")
const route143: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route146: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route145: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route144: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route147: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route149: RouteModuleLoader = () => import("@/routes/system.notifications")
const route148: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route150: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route152: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route153: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route156: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route154: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route155: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route160: RouteModuleLoader = () => import("@/routes/system.principals")
const route159: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route158: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route157: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route161: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route163: RouteModuleLoader = () => import("@/routes/system.roles")
const route162: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route165: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route167: RouteModuleLoader = () => import("@/routes/talent.development")
const route168: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route169: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route170: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route171: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route172: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route173: RouteModuleLoader = () => import("@/routes/talent.responses")
const route175: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route174: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route179: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route178: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route176: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route177: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route180: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route181: RouteModuleLoader = () => import("@/routes/work.projects")
const route183: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route182: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route184: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route196: RouteModuleLoader = () => import("@/routes/work.tasks")
const route195: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route185: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route186: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route187: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route188: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route191: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route189: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route190: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route192: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route193: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route194: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/company/account-directory", route32],
  ["GET", "/company/account-employee-links", route33],
  ["POST", "/company/account-employee-links", route33],
  ["GET", "/company/application-requests", route42],
  ["POST", "/company/application-requests", route42],
  ["GET", "/company/application-requests/admin", route39],
  ["GET", "/company/application-requests/inbox", route40],
  ["GET", "/company/application-requests/me", route41],
  ["GET", "/company/application-requests/workflow-repairs", route43],
  ["GET", "/company/application-requests/:applicationRequest", route38],
  ["PUT", "/company/application-requests/:applicationRequest", route38],
  ["DELETE", "/company/application-requests/:applicationRequest", route38],
  ["POST", "/company/application-requests/:applicationRequest/approve", route34],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route35],
  ["POST", "/company/application-requests/:applicationRequest/reject", route36],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route37],
  ["GET", "/company/application-templates", route46],
  ["POST", "/company/application-templates", route46],
  ["GET", "/company/application-templates/:code", route44],
  ["PUT", "/company/application-templates/:code", route44],
  ["DELETE", "/company/application-templates/:code", route44],
  ["GET", "/company/application-templates/:code/workflow", route45],
  ["PUT", "/company/application-templates/:code/workflow", route45],
  ["GET", "/company/approval-delegations", route48],
  ["POST", "/company/approval-delegations", route48],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route47],
  ["GET", "/company/assignment-resource-adoptions", route49],
  ["POST", "/company/assignment-resource-adoptions", route49],
  ["POST", "/company/audit-event-exports", route50],
  ["GET", "/company/audit-events", route52],
  ["GET", "/company/audit-events/:eventId", route51],
  ["POST", "/company/authority-resolutions", route53],
  ["POST", "/company/bootstrap", route54],
  ["GET", "/company/capabilities", route55],
  ["GET", "/company/changes", route56],
  ["GET", "/company/current-profile", route57],
  ["GET", "/company/dashboard", route59],
  ["GET", "/company/dashboard/management", route58],
  ["GET", "/company/definition-resource-adoptions/:commandId", route60],
  ["GET", "/company/definitions", route61],
  ["POST", "/company/definitions", route61],
  ["GET", "/company/employee-directory", route63],
  ["GET", "/company/employee-directory/:code", route62],
  ["PUT", "/company/employee-directory/:code", route62],
  ["GET", "/company/employee-lifecycle/:code/events", route64],
  ["GET", "/company/employee-lifecycle/:code/state", route65],
  ["POST", "/company/employee-registrations", route66],
  ["POST", "/company/employee-resource-adoption-batches", route67],
  ["GET", "/company/employee-resource-adoptions", route68],
  ["POST", "/company/employee-resource-adoptions", route68],
  ["GET", "/company/employees", route69],
  ["POST", "/company/employees", route69],
  ["GET", "/company/employment-start-corrections", route70],
  ["POST", "/company/employment-start-corrections", route70],
  ["GET", "/company/employments", route71],
  ["POST", "/company/employments", route71],
  ["POST", "/company/external-identity-imports", route72],
  ["GET", "/company/features", route73],
  ["GET", "/company/grade-assignment-history", route74],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route76],
  ["GET", "/company/grade-award-archives/:commandId", route75],
  ["GET", "/company/inbox/counts", route77],
  ["GET", "/company/legacy-personnel-action-records", route78],
  ["GET", "/company/my-direct-reports", route79],
  ["GET", "/company/my-organization-units", route80],
  ["GET", "/company/my-profile", route81],
  ["PUT", "/company/my-profile", route81],
  ["POST", "/company/notifications", route82],
  ["POST", "/company/organization-changes", route83],
  ["GET", "/company/organization-profile", route84],
  ["PUT", "/company/organization-profile", route84],
  ["GET", "/company/organization-resource-adoptions", route85],
  ["POST", "/company/organization-resource-adoptions", route85],
  ["GET", "/company/organization-snapshots", route86],
  ["GET", "/company/organization-tree", route87],
  ["GET", "/company/organization-units", route90],
  ["POST", "/company/organization-units", route90],
  ["GET", "/company/organization-units/:code", route89],
  ["PUT", "/company/organization-units/:code", route89],
  ["DELETE", "/company/organization-units/:code", route89],
  ["GET", "/company/organization-units/:code/members", route88],
  ["GET", "/company/people", route91],
  ["POST", "/company/people", route91],
  ["POST", "/company/personal-data-erasure-requests", route93],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route92],
  ["GET", "/company/personnel-action-events", route94],
  ["POST", "/company/personnel-action-executions", route95],
  ["GET", "/company/personnel-action-requests", route96],
  ["POST", "/company/personnel-action-requests", route96],
  ["GET", "/company/personnel-actions", route97],
  ["GET", "/company/personnel-annotations", route98],
  ["GET", "/company/profile", route99],
  ["POST", "/company/profile", route99],
  ["GET", "/company/reporting-lines/:employeeCode", route100],
  ["GET", "/company/resource-history/:type/:resource", route101],
  ["GET", "/company/responsibility-resource-adoptions", route102],
  ["POST", "/company/responsibility-resource-adoptions", route102],
  ["GET", "/company/workforce-connection-completions", route104],
  ["POST", "/company/workforce-connection-completions", route104],
  ["GET", "/knowledge/announcements", route107],
  ["POST", "/knowledge/announcements", route107],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route105],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route105],
  ["POST", "/knowledge/announcements/:announcement/reminders", route106],
  ["GET", "/knowledge/documents", route108],
  ["POST", "/knowledge/documents", route108],
  ["GET", "/party/contacts", route109],
  ["POST", "/party/contacts", route109],
  ["GET", "/party/counterparties", route110],
  ["POST", "/party/counterparties", route110],
  ["GET", "/system/accounts", route118],
  ["POST", "/system/accounts", route118],
  ["GET", "/system/accounts/:accountId", route117],
  ["PATCH", "/system/accounts/:accountId", route117],
  ["GET", "/system/accounts/:accountId/identities", route112],
  ["POST", "/system/accounts/:accountId/identities", route112],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route111],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route111],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route113],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route114],
  ["GET", "/system/accounts/:accountId/role-bindings", route116],
  ["POST", "/system/accounts/:accountId/role-bindings", route116],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route115],
  ["POST", "/system/attachments", route123],
  ["POST", "/system/attachments/purge-unlinked", route122],
  ["GET", "/system/attachments/:attachmentId", route121],
  ["GET", "/system/attachments/:attachmentId/preservations", route120],
  ["POST", "/system/attachments/:attachmentId/preservations", route120],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route119],
  ["GET", "/system/audit-disclosure-policies", route124],
  ["POST", "/system/audit-disclosure-policies", route124],
  ["GET", "/system/audit-events", route126],
  ["GET", "/system/audit-events/:eventId", route125],
  ["POST", "/system/auth/password/reset", route127],
  ["PATCH", "/system/auth/password/reset", route127],
  ["GET", "/system/batch-jobs", route128],
  ["POST", "/system/bootstrap", route129],
  ["GET", "/system/connectors", route136],
  ["POST", "/system/connectors", route136],
  ["PATCH", "/system/connectors/:connectorId", route135],
  ["GET", "/system/dead-letters", route138],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route137],
  ["GET", "/system/deliveries", route140],
  ["POST", "/system/deliveries", route140],
  ["PATCH", "/system/deliveries/:deliveryId", route139],
  ["GET", "/system/health", route141],
  ["PATCH", "/system/inbox-messages/:messageId", route143],
  ["GET", "/system/integration-exchanges", route146],
  ["POST", "/system/integration-exchanges", route146],
  ["GET", "/system/integration-exchanges/:exchangeId", route145],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route145],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route144],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route144],
  ["POST", "/system/machine-sessions", route147],
  ["GET", "/system/notifications", route149],
  ["POST", "/system/notifications", route149],
  ["PATCH", "/system/notifications", route149],
  ["GET", "/system/notifications/unread-count", route150],
  ["GET", "/system/notifications/:notification", route148],
  ["PATCH", "/system/notifications/:notification", route148],
  ["DELETE", "/system/notifications/:notification", route148],
  ["POST", "/system/passkey-recoveries", route152],
  ["GET", "/system/permission-definitions", route153],
  ["GET", "/system/preserved-records", route156],
  ["GET", "/system/preserved-records/:recordId/content", route154],
  ["GET", "/system/preserved-records/:recordId/dossier", route155],
  ["GET", "/system/principals", route160],
  ["POST", "/system/principals", route160],
  ["GET", "/system/principals/:principalId", route159],
  ["PATCH", "/system/principals/:principalId", route159],
  ["GET", "/system/principals/:principalId/machine-credentials", route158],
  ["POST", "/system/principals/:principalId/machine-credentials", route158],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route157],
  ["GET", "/system/proposals/:number/versions/:version", route161],
  ["GET", "/system/roles", route163],
  ["POST", "/system/roles", route163],
  ["GET", "/system/roles/:roleId", route162],
  ["PATCH", "/system/roles/:roleId", route162],
  ["DELETE", "/system/roles/:roleId", route162],
  ["POST", "/system/step-up-grants", route165],
  ["GET", "/talent/development", route167],
  ["POST", "/talent/development", route167],
  ["GET", "/talent/meetings", route168],
  ["POST", "/talent/meetings", route168],
  ["GET", "/talent/recognition", route169],
  ["POST", "/talent/recognition", route169],
  ["GET", "/talent/recruitments/applications", route170],
  ["POST", "/talent/recruitments/applications", route170],
  ["GET", "/talent/recruitments/erasures", route171],
  ["POST", "/talent/recruitments/erasures", route171],
  ["GET", "/talent/recruitments/postings", route172],
  ["POST", "/talent/recruitments/postings", route172],
  ["GET", "/talent/responses", route173],
  ["POST", "/talent/responses", route173],
  ["GET", "/talent/reviews/cycles", route175],
  ["POST", "/talent/reviews/cycles", route175],
  ["GET", "/talent/reviews/cycles/:cycle", route174],
  ["GET", "/talent/reviews/sheets", route179],
  ["POST", "/talent/reviews/sheets", route179],
  ["GET", "/talent/reviews/sheets/:sheet", route178],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route176],
  ["GET", "/talent/reviews/sheets/:sheet/history", route177],
  ["GET", "/talent/surveys", route180],
  ["POST", "/talent/surveys", route180],
  ["GET", "/work/projects", route181],
  ["POST", "/work/projects", route181],
  ["GET", "/work/routines/definitions", route183],
  ["POST", "/work/routines/definitions", route183],
  ["DELETE", "/work/routines/definitions/:slug", route182],
  ["GET", "/work/routines/runs", route184],
  ["POST", "/work/routines/runs", route184],
  ["GET", "/work/tasks", route196],
  ["POST", "/work/tasks", route196],
  ["GET", "/work/tasks/:task", route195],
  ["POST", "/work/tasks/:task/accept", route185],
  ["POST", "/work/tasks/:task/approve", route186],
  ["POST", "/work/tasks/:task/cancel", route187],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route188],
  ["POST", "/work/tasks/:task/handovers", route191],
  ["POST", "/work/tasks/:task/handovers/accept", route189],
  ["POST", "/work/tasks/:task/handovers/decline", route190],
  ["GET", "/work/tasks/:task/history", route192],
  ["POST", "/work/tasks/:task/results", route193],
  ["POST", "/work/tasks/:task/return", route194],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
