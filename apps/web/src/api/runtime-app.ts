// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route0: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route1: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route2: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route3: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route4: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route5: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route6: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route7: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route8: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route13: RouteModuleLoader = () => import("@/routes/app.collections")
const route9: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route10: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route11: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route12: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route14: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route15: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route16: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route17: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route18: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route19: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route20: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route21: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route22: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route23: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route24: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route25: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route26: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route27: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route36: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route32: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route28: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route29: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route30: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route31: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route33: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route34: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route35: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route37: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route40: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route38: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route39: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route42: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route41: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route43: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route44: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route46: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route45: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route47: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route48: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route49: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route50: RouteModuleLoader = () => import("@/routes/company.changes")
const route51: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route53: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route52: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route54: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route55: RouteModuleLoader = () => import("@/routes/company.definitions")
const route57: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route56: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route58: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route59: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route60: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route61: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route62: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route63: RouteModuleLoader = () => import("@/routes/company.employees")
const route64: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route65: RouteModuleLoader = () => import("@/routes/company.employments")
const route66: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route67: RouteModuleLoader = () => import("@/routes/company.features")
const route68: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route69: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route70: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route71: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route72: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route73: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route74: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route75: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route76: RouteModuleLoader = () => import("@/routes/company.notifications")
const route77: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route78: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route79: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route80: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route81: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route84: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route83: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route82: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route85: RouteModuleLoader = () => import("@/routes/company.people")
const route87: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route86: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route88: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route89: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route90: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route91: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route92: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route93: RouteModuleLoader = () => import("@/routes/company.profile")
const route94: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route95: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route96: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route98: RouteModuleLoader = () => import("@/routes/company.workforce-connection-completions")
const route99: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route100: RouteModuleLoader = () => import("@/routes/party.contacts")
const route101: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route109: RouteModuleLoader = () => import("@/routes/system.accounts")
const route108: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route103: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route102: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route104: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route105: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route107: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route106: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route114: RouteModuleLoader = () => import("@/routes/system.attachments")
const route112: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route111: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route110: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route113: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route115: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route117: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route116: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route118: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route119: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route120: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route127: RouteModuleLoader = () => import("@/routes/system.connectors")
const route126: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route129: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route128: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route131: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route130: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route132: RouteModuleLoader = () => import("@/routes/system.health")
const route134: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route137: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route136: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route135: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route138: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route140: RouteModuleLoader = () => import("@/routes/system.notifications")
const route139: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route141: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route143: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route144: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route147: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route145: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route146: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route151: RouteModuleLoader = () => import("@/routes/system.principals")
const route150: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route149: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route148: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route152: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route154: RouteModuleLoader = () => import("@/routes/system.roles")
const route153: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route156: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route158: RouteModuleLoader = () => import("@/routes/talent.development")
const route159: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route160: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route161: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route162: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route163: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route164: RouteModuleLoader = () => import("@/routes/talent.responses")
const route166: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route165: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route170: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route169: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route167: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route168: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route171: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route172: RouteModuleLoader = () => import("@/routes/work.projects")
const route174: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route173: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route175: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route187: RouteModuleLoader = () => import("@/routes/work.tasks")
const route186: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route176: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route177: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route178: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route179: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route182: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route180: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route181: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route183: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route184: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route185: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/journals/accounts", route0],
  ["POST", "/accounting/journals/accounts", route0],
  ["GET", "/accounting/journals/entries", route1],
  ["POST", "/accounting/journals/entries", route1],
  ["GET", "/accounting/journals/ledgers", route2],
  ["GET", "/accounting/journals/periods", route3],
  ["POST", "/accounting/journals/periods", route3],
  ["GET", "/accounting/journals/trial-balances", route4],
  ["POST", "/accounting/taxes/calculations", route5],
  ["POST", "/accounting/taxes/deductions", route6],
  ["GET", "/accounting/taxes/profiles", route7],
  ["POST", "/accounting/taxes/profiles", route7],
  ["GET", "/accounting/taxes/rules", route8],
  ["POST", "/app/collections", route13],
  ["POST", "/app/collections/exceptions", route9],
  ["POST", "/app/collections/grants", route10],
  ["POST", "/app/collections/inspect", route11],
  ["POST", "/app/collections/search", route12],
  ["GET", "/asset/bookings", route14],
  ["POST", "/asset/bookings", route14],
  ["GET", "/asset/equipment", route15],
  ["POST", "/asset/equipment", route15],
  ["GET", "/attendance/leave", route16],
  ["POST", "/attendance/leave", route16],
  ["GET", "/attendance/schedules", route17],
  ["POST", "/attendance/schedules", route17],
  ["GET", "/attendance/shifts", route18],
  ["POST", "/attendance/shifts", route18],
  ["GET", "/catalog/offerings", route19],
  ["POST", "/catalog/offerings", route19],
  ["GET", "/commerce/activities", route20],
  ["POST", "/commerce/activities", route20],
  ["GET", "/commerce/contracts", route21],
  ["POST", "/commerce/contracts", route21],
  ["GET", "/commerce/opportunities", route22],
  ["POST", "/commerce/opportunities", route22],
  ["GET", "/commerce/orders", route23],
  ["POST", "/commerce/orders", route23],
  ["GET", "/commerce/purchases", route24],
  ["POST", "/commerce/purchases", route24],
  ["GET", "/commerce/quotations", route25],
  ["POST", "/commerce/quotations", route25],
  ["GET", "/company/account-directory", route26],
  ["GET", "/company/account-employee-links", route27],
  ["POST", "/company/account-employee-links", route27],
  ["GET", "/company/application-requests", route36],
  ["POST", "/company/application-requests", route36],
  ["GET", "/company/application-requests/admin", route33],
  ["GET", "/company/application-requests/inbox", route34],
  ["GET", "/company/application-requests/me", route35],
  ["GET", "/company/application-requests/workflow-repairs", route37],
  ["GET", "/company/application-requests/:applicationRequest", route32],
  ["PUT", "/company/application-requests/:applicationRequest", route32],
  ["DELETE", "/company/application-requests/:applicationRequest", route32],
  ["POST", "/company/application-requests/:applicationRequest/approve", route28],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route29],
  ["POST", "/company/application-requests/:applicationRequest/reject", route30],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route31],
  ["GET", "/company/application-templates", route40],
  ["POST", "/company/application-templates", route40],
  ["GET", "/company/application-templates/:code", route38],
  ["PUT", "/company/application-templates/:code", route38],
  ["DELETE", "/company/application-templates/:code", route38],
  ["GET", "/company/application-templates/:code/workflow", route39],
  ["PUT", "/company/application-templates/:code/workflow", route39],
  ["GET", "/company/approval-delegations", route42],
  ["POST", "/company/approval-delegations", route42],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route41],
  ["GET", "/company/assignment-resource-adoptions", route43],
  ["POST", "/company/assignment-resource-adoptions", route43],
  ["POST", "/company/audit-event-exports", route44],
  ["GET", "/company/audit-events", route46],
  ["GET", "/company/audit-events/:eventId", route45],
  ["POST", "/company/authority-resolutions", route47],
  ["POST", "/company/bootstrap", route48],
  ["GET", "/company/capabilities", route49],
  ["GET", "/company/changes", route50],
  ["GET", "/company/current-profile", route51],
  ["GET", "/company/dashboard", route53],
  ["GET", "/company/dashboard/management", route52],
  ["GET", "/company/definition-resource-adoptions/:commandId", route54],
  ["GET", "/company/definitions", route55],
  ["POST", "/company/definitions", route55],
  ["GET", "/company/employee-directory", route57],
  ["GET", "/company/employee-directory/:code", route56],
  ["PUT", "/company/employee-directory/:code", route56],
  ["GET", "/company/employee-lifecycle/:code/events", route58],
  ["GET", "/company/employee-lifecycle/:code/state", route59],
  ["POST", "/company/employee-registrations", route60],
  ["POST", "/company/employee-resource-adoption-batches", route61],
  ["GET", "/company/employee-resource-adoptions", route62],
  ["POST", "/company/employee-resource-adoptions", route62],
  ["GET", "/company/employees", route63],
  ["POST", "/company/employees", route63],
  ["GET", "/company/employment-start-corrections", route64],
  ["POST", "/company/employment-start-corrections", route64],
  ["GET", "/company/employments", route65],
  ["POST", "/company/employments", route65],
  ["POST", "/company/external-identity-imports", route66],
  ["GET", "/company/features", route67],
  ["GET", "/company/grade-assignment-history", route68],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route70],
  ["GET", "/company/grade-award-archives/:commandId", route69],
  ["GET", "/company/inbox/counts", route71],
  ["GET", "/company/legacy-personnel-action-records", route72],
  ["GET", "/company/my-direct-reports", route73],
  ["GET", "/company/my-organization-units", route74],
  ["GET", "/company/my-profile", route75],
  ["PUT", "/company/my-profile", route75],
  ["POST", "/company/notifications", route76],
  ["POST", "/company/organization-changes", route77],
  ["GET", "/company/organization-profile", route78],
  ["PUT", "/company/organization-profile", route78],
  ["GET", "/company/organization-resource-adoptions", route79],
  ["POST", "/company/organization-resource-adoptions", route79],
  ["GET", "/company/organization-snapshots", route80],
  ["GET", "/company/organization-tree", route81],
  ["GET", "/company/organization-units", route84],
  ["POST", "/company/organization-units", route84],
  ["GET", "/company/organization-units/:code", route83],
  ["PUT", "/company/organization-units/:code", route83],
  ["DELETE", "/company/organization-units/:code", route83],
  ["GET", "/company/organization-units/:code/members", route82],
  ["GET", "/company/people", route85],
  ["POST", "/company/people", route85],
  ["POST", "/company/personal-data-erasure-requests", route87],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route86],
  ["GET", "/company/personnel-action-events", route88],
  ["POST", "/company/personnel-action-executions", route89],
  ["GET", "/company/personnel-action-requests", route90],
  ["POST", "/company/personnel-action-requests", route90],
  ["GET", "/company/personnel-actions", route91],
  ["GET", "/company/personnel-annotations", route92],
  ["GET", "/company/profile", route93],
  ["POST", "/company/profile", route93],
  ["GET", "/company/reporting-lines/:employeeCode", route94],
  ["GET", "/company/resource-history/:type/:resource", route95],
  ["GET", "/company/responsibility-resource-adoptions", route96],
  ["POST", "/company/responsibility-resource-adoptions", route96],
  ["GET", "/company/workforce-connection-completions", route98],
  ["POST", "/company/workforce-connection-completions", route98],
  ["GET", "/knowledge/documents", route99],
  ["POST", "/knowledge/documents", route99],
  ["GET", "/party/contacts", route100],
  ["POST", "/party/contacts", route100],
  ["GET", "/party/counterparties", route101],
  ["POST", "/party/counterparties", route101],
  ["GET", "/system/accounts", route109],
  ["POST", "/system/accounts", route109],
  ["GET", "/system/accounts/:accountId", route108],
  ["PATCH", "/system/accounts/:accountId", route108],
  ["GET", "/system/accounts/:accountId/identities", route103],
  ["POST", "/system/accounts/:accountId/identities", route103],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route102],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route102],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route104],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route105],
  ["GET", "/system/accounts/:accountId/role-bindings", route107],
  ["POST", "/system/accounts/:accountId/role-bindings", route107],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route106],
  ["POST", "/system/attachments", route114],
  ["POST", "/system/attachments/purge-unlinked", route113],
  ["GET", "/system/attachments/:attachmentId", route112],
  ["GET", "/system/attachments/:attachmentId/preservations", route111],
  ["POST", "/system/attachments/:attachmentId/preservations", route111],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route110],
  ["GET", "/system/audit-disclosure-policies", route115],
  ["POST", "/system/audit-disclosure-policies", route115],
  ["GET", "/system/audit-events", route117],
  ["GET", "/system/audit-events/:eventId", route116],
  ["POST", "/system/auth/password/reset", route118],
  ["PATCH", "/system/auth/password/reset", route118],
  ["GET", "/system/batch-jobs", route119],
  ["POST", "/system/bootstrap", route120],
  ["GET", "/system/connectors", route127],
  ["POST", "/system/connectors", route127],
  ["PATCH", "/system/connectors/:connectorId", route126],
  ["GET", "/system/dead-letters", route129],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route128],
  ["GET", "/system/deliveries", route131],
  ["POST", "/system/deliveries", route131],
  ["PATCH", "/system/deliveries/:deliveryId", route130],
  ["GET", "/system/health", route132],
  ["PATCH", "/system/inbox-messages/:messageId", route134],
  ["GET", "/system/integration-exchanges", route137],
  ["POST", "/system/integration-exchanges", route137],
  ["GET", "/system/integration-exchanges/:exchangeId", route136],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route136],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route135],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route135],
  ["POST", "/system/machine-sessions", route138],
  ["GET", "/system/notifications", route140],
  ["POST", "/system/notifications", route140],
  ["PATCH", "/system/notifications", route140],
  ["GET", "/system/notifications/unread-count", route141],
  ["GET", "/system/notifications/:notification", route139],
  ["PATCH", "/system/notifications/:notification", route139],
  ["DELETE", "/system/notifications/:notification", route139],
  ["POST", "/system/passkey-recoveries", route143],
  ["GET", "/system/permission-definitions", route144],
  ["GET", "/system/preserved-records", route147],
  ["GET", "/system/preserved-records/:recordId/content", route145],
  ["GET", "/system/preserved-records/:recordId/dossier", route146],
  ["GET", "/system/principals", route151],
  ["POST", "/system/principals", route151],
  ["GET", "/system/principals/:principalId", route150],
  ["PATCH", "/system/principals/:principalId", route150],
  ["GET", "/system/principals/:principalId/machine-credentials", route149],
  ["POST", "/system/principals/:principalId/machine-credentials", route149],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route148],
  ["GET", "/system/proposals/:number/versions/:version", route152],
  ["GET", "/system/roles", route154],
  ["POST", "/system/roles", route154],
  ["GET", "/system/roles/:roleId", route153],
  ["PATCH", "/system/roles/:roleId", route153],
  ["DELETE", "/system/roles/:roleId", route153],
  ["POST", "/system/step-up-grants", route156],
  ["GET", "/talent/development", route158],
  ["POST", "/talent/development", route158],
  ["GET", "/talent/meetings", route159],
  ["POST", "/talent/meetings", route159],
  ["GET", "/talent/recognition", route160],
  ["POST", "/talent/recognition", route160],
  ["GET", "/talent/recruitments/applications", route161],
  ["POST", "/talent/recruitments/applications", route161],
  ["GET", "/talent/recruitments/erasures", route162],
  ["POST", "/talent/recruitments/erasures", route162],
  ["GET", "/talent/recruitments/postings", route163],
  ["POST", "/talent/recruitments/postings", route163],
  ["GET", "/talent/responses", route164],
  ["POST", "/talent/responses", route164],
  ["GET", "/talent/reviews/cycles", route166],
  ["POST", "/talent/reviews/cycles", route166],
  ["GET", "/talent/reviews/cycles/:cycle", route165],
  ["GET", "/talent/reviews/sheets", route170],
  ["POST", "/talent/reviews/sheets", route170],
  ["GET", "/talent/reviews/sheets/:sheet", route169],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route167],
  ["GET", "/talent/reviews/sheets/:sheet/history", route168],
  ["GET", "/talent/surveys", route171],
  ["POST", "/talent/surveys", route171],
  ["GET", "/work/projects", route172],
  ["POST", "/work/projects", route172],
  ["GET", "/work/routines/definitions", route174],
  ["POST", "/work/routines/definitions", route174],
  ["DELETE", "/work/routines/definitions/:slug", route173],
  ["GET", "/work/routines/runs", route175],
  ["POST", "/work/routines/runs", route175],
  ["GET", "/work/tasks", route187],
  ["POST", "/work/tasks", route187],
  ["GET", "/work/tasks/:task", route186],
  ["POST", "/work/tasks/:task/accept", route176],
  ["POST", "/work/tasks/:task/approve", route177],
  ["POST", "/work/tasks/:task/cancel", route178],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route179],
  ["POST", "/work/tasks/:task/handovers", route182],
  ["POST", "/work/tasks/:task/handovers/accept", route180],
  ["POST", "/work/tasks/:task/handovers/decline", route181],
  ["GET", "/work/tasks/:task/history", route183],
  ["POST", "/work/tasks/:task/results", route184],
  ["POST", "/work/tasks/:task/return", route185],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method))
  }
  return app
}
