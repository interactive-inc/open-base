// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route0: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route1: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route2: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route3: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route8: RouteModuleLoader = () => import("@/routes/app.collections")
const route4: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route5: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route6: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route7: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route9: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route10: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route11: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route12: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route13: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route14: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route15: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route16: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route17: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route18: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route19: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route20: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route21: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route22: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route31: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route27: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route23: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route24: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route25: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route26: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route28: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route29: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route30: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route32: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route35: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route33: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route34: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route37: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route36: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route38: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route39: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route41: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route40: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route42: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route43: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route44: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route45: RouteModuleLoader = () => import("@/routes/company.changes")
const route46: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route48: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route47: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route49: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route50: RouteModuleLoader = () => import("@/routes/company.definitions")
const route52: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route51: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route53: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route54: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route55: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route56: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route57: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route58: RouteModuleLoader = () => import("@/routes/company.employees")
const route59: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route60: RouteModuleLoader = () => import("@/routes/company.employments")
const route61: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route62: RouteModuleLoader = () => import("@/routes/company.features")
const route63: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route64: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route65: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route66: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route67: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route68: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route69: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route70: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route71: RouteModuleLoader = () => import("@/routes/company.notifications")
const route72: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route73: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route74: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route75: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route76: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route79: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route78: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route77: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route80: RouteModuleLoader = () => import("@/routes/company.people")
const route82: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route81: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route83: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route84: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route85: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route86: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route87: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route88: RouteModuleLoader = () => import("@/routes/company.profile")
const route89: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route90: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route91: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route93: RouteModuleLoader = () => import("@/routes/company.workforce-connection-completions")
const route94: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route95: RouteModuleLoader = () => import("@/routes/party.contacts")
const route96: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route104: RouteModuleLoader = () => import("@/routes/system.accounts")
const route103: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route98: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route97: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route99: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route100: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route102: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route101: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route109: RouteModuleLoader = () => import("@/routes/system.attachments")
const route107: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route106: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route105: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route108: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route110: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route112: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route111: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route113: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route114: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route115: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route122: RouteModuleLoader = () => import("@/routes/system.connectors")
const route121: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route124: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route123: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route126: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route125: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route127: RouteModuleLoader = () => import("@/routes/system.health")
const route129: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route132: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route131: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route130: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route133: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route135: RouteModuleLoader = () => import("@/routes/system.notifications")
const route134: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route136: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route138: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route139: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route142: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route140: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route141: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route146: RouteModuleLoader = () => import("@/routes/system.principals")
const route145: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route144: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route143: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route147: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route149: RouteModuleLoader = () => import("@/routes/system.roles")
const route148: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route151: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route153: RouteModuleLoader = () => import("@/routes/talent.development")
const route154: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route155: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route156: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route157: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route158: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route159: RouteModuleLoader = () => import("@/routes/talent.responses")
const route161: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route160: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route165: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route164: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route162: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route163: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route166: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route167: RouteModuleLoader = () => import("@/routes/work.projects")
const route169: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route168: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route170: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route182: RouteModuleLoader = () => import("@/routes/work.tasks")
const route181: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route171: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route172: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route173: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route174: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route177: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route175: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route176: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route178: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route179: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route180: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["POST", "/accounting/taxes/calculations", route0],
  ["POST", "/accounting/taxes/deductions", route1],
  ["GET", "/accounting/taxes/profiles", route2],
  ["POST", "/accounting/taxes/profiles", route2],
  ["GET", "/accounting/taxes/rules", route3],
  ["POST", "/app/collections", route8],
  ["POST", "/app/collections/exceptions", route4],
  ["POST", "/app/collections/grants", route5],
  ["POST", "/app/collections/inspect", route6],
  ["POST", "/app/collections/search", route7],
  ["GET", "/asset/bookings", route9],
  ["POST", "/asset/bookings", route9],
  ["GET", "/asset/equipment", route10],
  ["POST", "/asset/equipment", route10],
  ["GET", "/attendance/leave", route11],
  ["POST", "/attendance/leave", route11],
  ["GET", "/attendance/schedules", route12],
  ["POST", "/attendance/schedules", route12],
  ["GET", "/attendance/shifts", route13],
  ["POST", "/attendance/shifts", route13],
  ["GET", "/catalog/offerings", route14],
  ["POST", "/catalog/offerings", route14],
  ["GET", "/commerce/activities", route15],
  ["POST", "/commerce/activities", route15],
  ["GET", "/commerce/contracts", route16],
  ["POST", "/commerce/contracts", route16],
  ["GET", "/commerce/opportunities", route17],
  ["POST", "/commerce/opportunities", route17],
  ["GET", "/commerce/orders", route18],
  ["POST", "/commerce/orders", route18],
  ["GET", "/commerce/purchases", route19],
  ["POST", "/commerce/purchases", route19],
  ["GET", "/commerce/quotations", route20],
  ["POST", "/commerce/quotations", route20],
  ["GET", "/company/account-directory", route21],
  ["GET", "/company/account-employee-links", route22],
  ["POST", "/company/account-employee-links", route22],
  ["GET", "/company/application-requests", route31],
  ["POST", "/company/application-requests", route31],
  ["GET", "/company/application-requests/admin", route28],
  ["GET", "/company/application-requests/inbox", route29],
  ["GET", "/company/application-requests/me", route30],
  ["GET", "/company/application-requests/workflow-repairs", route32],
  ["GET", "/company/application-requests/:applicationRequest", route27],
  ["PUT", "/company/application-requests/:applicationRequest", route27],
  ["DELETE", "/company/application-requests/:applicationRequest", route27],
  ["POST", "/company/application-requests/:applicationRequest/approve", route23],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route24],
  ["POST", "/company/application-requests/:applicationRequest/reject", route25],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route26],
  ["GET", "/company/application-templates", route35],
  ["POST", "/company/application-templates", route35],
  ["GET", "/company/application-templates/:code", route33],
  ["PUT", "/company/application-templates/:code", route33],
  ["DELETE", "/company/application-templates/:code", route33],
  ["GET", "/company/application-templates/:code/workflow", route34],
  ["PUT", "/company/application-templates/:code/workflow", route34],
  ["GET", "/company/approval-delegations", route37],
  ["POST", "/company/approval-delegations", route37],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route36],
  ["GET", "/company/assignment-resource-adoptions", route38],
  ["POST", "/company/assignment-resource-adoptions", route38],
  ["POST", "/company/audit-event-exports", route39],
  ["GET", "/company/audit-events", route41],
  ["GET", "/company/audit-events/:eventId", route40],
  ["POST", "/company/authority-resolutions", route42],
  ["POST", "/company/bootstrap", route43],
  ["GET", "/company/capabilities", route44],
  ["GET", "/company/changes", route45],
  ["GET", "/company/current-profile", route46],
  ["GET", "/company/dashboard", route48],
  ["GET", "/company/dashboard/management", route47],
  ["GET", "/company/definition-resource-adoptions/:commandId", route49],
  ["GET", "/company/definitions", route50],
  ["POST", "/company/definitions", route50],
  ["GET", "/company/employee-directory", route52],
  ["GET", "/company/employee-directory/:code", route51],
  ["PUT", "/company/employee-directory/:code", route51],
  ["GET", "/company/employee-lifecycle/:code/events", route53],
  ["GET", "/company/employee-lifecycle/:code/state", route54],
  ["POST", "/company/employee-registrations", route55],
  ["POST", "/company/employee-resource-adoption-batches", route56],
  ["GET", "/company/employee-resource-adoptions", route57],
  ["POST", "/company/employee-resource-adoptions", route57],
  ["GET", "/company/employees", route58],
  ["POST", "/company/employees", route58],
  ["GET", "/company/employment-start-corrections", route59],
  ["POST", "/company/employment-start-corrections", route59],
  ["GET", "/company/employments", route60],
  ["POST", "/company/employments", route60],
  ["POST", "/company/external-identity-imports", route61],
  ["GET", "/company/features", route62],
  ["GET", "/company/grade-assignment-history", route63],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route65],
  ["GET", "/company/grade-award-archives/:commandId", route64],
  ["GET", "/company/inbox/counts", route66],
  ["GET", "/company/legacy-personnel-action-records", route67],
  ["GET", "/company/my-direct-reports", route68],
  ["GET", "/company/my-organization-units", route69],
  ["GET", "/company/my-profile", route70],
  ["PUT", "/company/my-profile", route70],
  ["POST", "/company/notifications", route71],
  ["POST", "/company/organization-changes", route72],
  ["GET", "/company/organization-profile", route73],
  ["PUT", "/company/organization-profile", route73],
  ["GET", "/company/organization-resource-adoptions", route74],
  ["POST", "/company/organization-resource-adoptions", route74],
  ["GET", "/company/organization-snapshots", route75],
  ["GET", "/company/organization-tree", route76],
  ["GET", "/company/organization-units", route79],
  ["POST", "/company/organization-units", route79],
  ["GET", "/company/organization-units/:code", route78],
  ["PUT", "/company/organization-units/:code", route78],
  ["DELETE", "/company/organization-units/:code", route78],
  ["GET", "/company/organization-units/:code/members", route77],
  ["GET", "/company/people", route80],
  ["POST", "/company/people", route80],
  ["POST", "/company/personal-data-erasure-requests", route82],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route81],
  ["GET", "/company/personnel-action-events", route83],
  ["POST", "/company/personnel-action-executions", route84],
  ["GET", "/company/personnel-action-requests", route85],
  ["POST", "/company/personnel-action-requests", route85],
  ["GET", "/company/personnel-actions", route86],
  ["GET", "/company/personnel-annotations", route87],
  ["GET", "/company/profile", route88],
  ["POST", "/company/profile", route88],
  ["GET", "/company/reporting-lines/:employeeCode", route89],
  ["GET", "/company/resource-history/:type/:resource", route90],
  ["GET", "/company/responsibility-resource-adoptions", route91],
  ["POST", "/company/responsibility-resource-adoptions", route91],
  ["GET", "/company/workforce-connection-completions", route93],
  ["POST", "/company/workforce-connection-completions", route93],
  ["GET", "/knowledge/documents", route94],
  ["POST", "/knowledge/documents", route94],
  ["GET", "/party/contacts", route95],
  ["POST", "/party/contacts", route95],
  ["GET", "/party/counterparties", route96],
  ["POST", "/party/counterparties", route96],
  ["GET", "/system/accounts", route104],
  ["POST", "/system/accounts", route104],
  ["GET", "/system/accounts/:accountId", route103],
  ["PATCH", "/system/accounts/:accountId", route103],
  ["GET", "/system/accounts/:accountId/identities", route98],
  ["POST", "/system/accounts/:accountId/identities", route98],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route97],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route97],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route99],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route100],
  ["GET", "/system/accounts/:accountId/role-bindings", route102],
  ["POST", "/system/accounts/:accountId/role-bindings", route102],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route101],
  ["POST", "/system/attachments", route109],
  ["POST", "/system/attachments/purge-unlinked", route108],
  ["GET", "/system/attachments/:attachmentId", route107],
  ["GET", "/system/attachments/:attachmentId/preservations", route106],
  ["POST", "/system/attachments/:attachmentId/preservations", route106],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route105],
  ["GET", "/system/audit-disclosure-policies", route110],
  ["POST", "/system/audit-disclosure-policies", route110],
  ["GET", "/system/audit-events", route112],
  ["GET", "/system/audit-events/:eventId", route111],
  ["POST", "/system/auth/password/reset", route113],
  ["PATCH", "/system/auth/password/reset", route113],
  ["GET", "/system/batch-jobs", route114],
  ["POST", "/system/bootstrap", route115],
  ["GET", "/system/connectors", route122],
  ["POST", "/system/connectors", route122],
  ["PATCH", "/system/connectors/:connectorId", route121],
  ["GET", "/system/dead-letters", route124],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route123],
  ["GET", "/system/deliveries", route126],
  ["POST", "/system/deliveries", route126],
  ["PATCH", "/system/deliveries/:deliveryId", route125],
  ["GET", "/system/health", route127],
  ["PATCH", "/system/inbox-messages/:messageId", route129],
  ["GET", "/system/integration-exchanges", route132],
  ["POST", "/system/integration-exchanges", route132],
  ["GET", "/system/integration-exchanges/:exchangeId", route131],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route131],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route130],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route130],
  ["POST", "/system/machine-sessions", route133],
  ["GET", "/system/notifications", route135],
  ["POST", "/system/notifications", route135],
  ["PATCH", "/system/notifications", route135],
  ["GET", "/system/notifications/unread-count", route136],
  ["GET", "/system/notifications/:notification", route134],
  ["PATCH", "/system/notifications/:notification", route134],
  ["DELETE", "/system/notifications/:notification", route134],
  ["POST", "/system/passkey-recoveries", route138],
  ["GET", "/system/permission-definitions", route139],
  ["GET", "/system/preserved-records", route142],
  ["GET", "/system/preserved-records/:recordId/content", route140],
  ["GET", "/system/preserved-records/:recordId/dossier", route141],
  ["GET", "/system/principals", route146],
  ["POST", "/system/principals", route146],
  ["GET", "/system/principals/:principalId", route145],
  ["PATCH", "/system/principals/:principalId", route145],
  ["GET", "/system/principals/:principalId/machine-credentials", route144],
  ["POST", "/system/principals/:principalId/machine-credentials", route144],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route143],
  ["GET", "/system/proposals/:number/versions/:version", route147],
  ["GET", "/system/roles", route149],
  ["POST", "/system/roles", route149],
  ["GET", "/system/roles/:roleId", route148],
  ["PATCH", "/system/roles/:roleId", route148],
  ["DELETE", "/system/roles/:roleId", route148],
  ["POST", "/system/step-up-grants", route151],
  ["GET", "/talent/development", route153],
  ["POST", "/talent/development", route153],
  ["GET", "/talent/meetings", route154],
  ["POST", "/talent/meetings", route154],
  ["GET", "/talent/recognition", route155],
  ["POST", "/talent/recognition", route155],
  ["GET", "/talent/recruitments/applications", route156],
  ["POST", "/talent/recruitments/applications", route156],
  ["GET", "/talent/recruitments/erasures", route157],
  ["POST", "/talent/recruitments/erasures", route157],
  ["GET", "/talent/recruitments/postings", route158],
  ["POST", "/talent/recruitments/postings", route158],
  ["GET", "/talent/responses", route159],
  ["POST", "/talent/responses", route159],
  ["GET", "/talent/reviews/cycles", route161],
  ["POST", "/talent/reviews/cycles", route161],
  ["GET", "/talent/reviews/cycles/:cycle", route160],
  ["GET", "/talent/reviews/sheets", route165],
  ["POST", "/talent/reviews/sheets", route165],
  ["GET", "/talent/reviews/sheets/:sheet", route164],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route162],
  ["GET", "/talent/reviews/sheets/:sheet/history", route163],
  ["GET", "/talent/surveys", route166],
  ["POST", "/talent/surveys", route166],
  ["GET", "/work/projects", route167],
  ["POST", "/work/projects", route167],
  ["GET", "/work/routines/definitions", route169],
  ["POST", "/work/routines/definitions", route169],
  ["DELETE", "/work/routines/definitions/:slug", route168],
  ["GET", "/work/routines/runs", route170],
  ["POST", "/work/routines/runs", route170],
  ["GET", "/work/tasks", route182],
  ["POST", "/work/tasks", route182],
  ["GET", "/work/tasks/:task", route181],
  ["POST", "/work/tasks/:task/accept", route171],
  ["POST", "/work/tasks/:task/approve", route172],
  ["POST", "/work/tasks/:task/cancel", route173],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route174],
  ["POST", "/work/tasks/:task/handovers", route177],
  ["POST", "/work/tasks/:task/handovers/accept", route175],
  ["POST", "/work/tasks/:task/handovers/decline", route176],
  ["GET", "/work/tasks/:task/history", route178],
  ["POST", "/work/tasks/:task/results", route179],
  ["POST", "/work/tasks/:task/return", route180],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method))
  }
  return app
}
