// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route4: RouteModuleLoader = () => import("@/routes/app.collections")
const route0: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route1: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route2: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route3: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route5: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route6: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route7: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route8: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route9: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route10: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route11: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route12: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route13: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route14: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route15: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route16: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route17: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route26: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route22: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route18: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route19: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route20: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route21: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route23: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route24: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route25: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route27: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route30: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route28: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route29: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route32: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route31: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route33: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route34: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route36: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route35: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route37: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route38: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route39: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route40: RouteModuleLoader = () => import("@/routes/company.changes")
const route41: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route43: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route42: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route44: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route45: RouteModuleLoader = () => import("@/routes/company.definitions")
const route47: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route46: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route48: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route49: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route50: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route51: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route52: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route53: RouteModuleLoader = () => import("@/routes/company.employees")
const route54: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route55: RouteModuleLoader = () => import("@/routes/company.employments")
const route56: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route57: RouteModuleLoader = () => import("@/routes/company.features")
const route58: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route59: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route60: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route61: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route62: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route63: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route64: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route65: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route66: RouteModuleLoader = () => import("@/routes/company.notifications")
const route67: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route68: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route69: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route70: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route71: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route74: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route73: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route72: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route75: RouteModuleLoader = () => import("@/routes/company.people")
const route77: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route78: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route79: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route80: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route81: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route82: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route83: RouteModuleLoader = () => import("@/routes/company.profile")
const route84: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route85: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route86: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route88: RouteModuleLoader = () => import("@/routes/company.workforce-connection-completions")
const route89: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route90: RouteModuleLoader = () => import("@/routes/party.contacts")
const route91: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route99: RouteModuleLoader = () => import("@/routes/system.accounts")
const route98: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route93: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route92: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route94: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route95: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route97: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.role-bindings")
const route96: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route104: RouteModuleLoader = () => import("@/routes/system.attachments")
const route102: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route101: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route100: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route103: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route105: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route107: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route106: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route108: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route109: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route110: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route117: RouteModuleLoader = () => import("@/routes/system.connectors")
const route116: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route119: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route118: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route121: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route120: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route122: RouteModuleLoader = () => import("@/routes/system.health")
const route124: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route127: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route126: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route125: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route128: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route130: RouteModuleLoader = () => import("@/routes/system.notifications")
const route129: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route131: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route133: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route134: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route137: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route135: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route136: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route141: RouteModuleLoader = () => import("@/routes/system.principals")
const route140: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route139: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route138: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route142: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route144: RouteModuleLoader = () => import("@/routes/system.roles")
const route143: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route146: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route148: RouteModuleLoader = () => import("@/routes/talent.development")
const route149: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route150: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route151: RouteModuleLoader = () => import("@/routes/talent.responses")
const route153: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route152: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route157: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route156: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route154: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route155: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route158: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route159: RouteModuleLoader = () => import("@/routes/work.projects")
const route161: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route160: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route162: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route174: RouteModuleLoader = () => import("@/routes/work.tasks")
const route173: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route163: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route164: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route165: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route166: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route169: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route167: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route168: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route170: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route171: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route172: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["POST", "/app/collections", route4],
  ["POST", "/app/collections/exceptions", route0],
  ["POST", "/app/collections/grants", route1],
  ["POST", "/app/collections/inspect", route2],
  ["POST", "/app/collections/search", route3],
  ["GET", "/asset/bookings", route5],
  ["POST", "/asset/bookings", route5],
  ["GET", "/asset/equipment", route6],
  ["POST", "/asset/equipment", route6],
  ["GET", "/attendance/leave", route7],
  ["POST", "/attendance/leave", route7],
  ["GET", "/attendance/schedules", route8],
  ["POST", "/attendance/schedules", route8],
  ["GET", "/attendance/shifts", route9],
  ["POST", "/attendance/shifts", route9],
  ["GET", "/catalog/offerings", route10],
  ["POST", "/catalog/offerings", route10],
  ["GET", "/commerce/activities", route11],
  ["POST", "/commerce/activities", route11],
  ["GET", "/commerce/contracts", route12],
  ["POST", "/commerce/contracts", route12],
  ["GET", "/commerce/opportunities", route13],
  ["POST", "/commerce/opportunities", route13],
  ["GET", "/commerce/orders", route14],
  ["POST", "/commerce/orders", route14],
  ["GET", "/commerce/quotations", route15],
  ["POST", "/commerce/quotations", route15],
  ["GET", "/company/account-directory", route16],
  ["GET", "/company/account-employee-links", route17],
  ["POST", "/company/account-employee-links", route17],
  ["GET", "/company/application-requests", route26],
  ["POST", "/company/application-requests", route26],
  ["GET", "/company/application-requests/admin", route23],
  ["GET", "/company/application-requests/inbox", route24],
  ["GET", "/company/application-requests/me", route25],
  ["GET", "/company/application-requests/workflow-repairs", route27],
  ["GET", "/company/application-requests/:applicationRequest", route22],
  ["PUT", "/company/application-requests/:applicationRequest", route22],
  ["DELETE", "/company/application-requests/:applicationRequest", route22],
  ["POST", "/company/application-requests/:applicationRequest/approve", route18],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route19],
  ["POST", "/company/application-requests/:applicationRequest/reject", route20],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route21],
  ["GET", "/company/application-templates", route30],
  ["POST", "/company/application-templates", route30],
  ["GET", "/company/application-templates/:code", route28],
  ["PUT", "/company/application-templates/:code", route28],
  ["DELETE", "/company/application-templates/:code", route28],
  ["GET", "/company/application-templates/:code/workflow", route29],
  ["PUT", "/company/application-templates/:code/workflow", route29],
  ["GET", "/company/approval-delegations", route32],
  ["POST", "/company/approval-delegations", route32],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route31],
  ["GET", "/company/assignment-resource-adoptions", route33],
  ["POST", "/company/assignment-resource-adoptions", route33],
  ["POST", "/company/audit-event-exports", route34],
  ["GET", "/company/audit-events", route36],
  ["GET", "/company/audit-events/:eventId", route35],
  ["POST", "/company/authority-resolutions", route37],
  ["POST", "/company/bootstrap", route38],
  ["GET", "/company/capabilities", route39],
  ["GET", "/company/changes", route40],
  ["GET", "/company/current-profile", route41],
  ["GET", "/company/dashboard", route43],
  ["GET", "/company/dashboard/management", route42],
  ["GET", "/company/definition-resource-adoptions/:commandId", route44],
  ["GET", "/company/definitions", route45],
  ["POST", "/company/definitions", route45],
  ["GET", "/company/employee-directory", route47],
  ["GET", "/company/employee-directory/:code", route46],
  ["PUT", "/company/employee-directory/:code", route46],
  ["GET", "/company/employee-lifecycle/:code/events", route48],
  ["GET", "/company/employee-lifecycle/:code/state", route49],
  ["POST", "/company/employee-registrations", route50],
  ["POST", "/company/employee-resource-adoption-batches", route51],
  ["GET", "/company/employee-resource-adoptions", route52],
  ["POST", "/company/employee-resource-adoptions", route52],
  ["GET", "/company/employees", route53],
  ["POST", "/company/employees", route53],
  ["GET", "/company/employment-start-corrections", route54],
  ["POST", "/company/employment-start-corrections", route54],
  ["GET", "/company/employments", route55],
  ["POST", "/company/employments", route55],
  ["POST", "/company/external-identity-imports", route56],
  ["GET", "/company/features", route57],
  ["GET", "/company/grade-assignment-history", route58],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route60],
  ["GET", "/company/grade-award-archives/:commandId", route59],
  ["GET", "/company/inbox/counts", route61],
  ["GET", "/company/legacy-personnel-action-records", route62],
  ["GET", "/company/my-direct-reports", route63],
  ["GET", "/company/my-organization-units", route64],
  ["GET", "/company/my-profile", route65],
  ["PUT", "/company/my-profile", route65],
  ["POST", "/company/notifications", route66],
  ["POST", "/company/organization-changes", route67],
  ["GET", "/company/organization-profile", route68],
  ["PUT", "/company/organization-profile", route68],
  ["GET", "/company/organization-resource-adoptions", route69],
  ["POST", "/company/organization-resource-adoptions", route69],
  ["GET", "/company/organization-snapshots", route70],
  ["GET", "/company/organization-tree", route71],
  ["GET", "/company/organization-units", route74],
  ["POST", "/company/organization-units", route74],
  ["GET", "/company/organization-units/:code", route73],
  ["PUT", "/company/organization-units/:code", route73],
  ["DELETE", "/company/organization-units/:code", route73],
  ["GET", "/company/organization-units/:code/members", route72],
  ["GET", "/company/people", route75],
  ["POST", "/company/people", route75],
  ["POST", "/company/personal-data-erasure-requests", route77],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route76],
  ["GET", "/company/personnel-action-events", route78],
  ["POST", "/company/personnel-action-executions", route79],
  ["GET", "/company/personnel-action-requests", route80],
  ["POST", "/company/personnel-action-requests", route80],
  ["GET", "/company/personnel-actions", route81],
  ["GET", "/company/personnel-annotations", route82],
  ["GET", "/company/profile", route83],
  ["POST", "/company/profile", route83],
  ["GET", "/company/reporting-lines/:employeeCode", route84],
  ["GET", "/company/resource-history/:type/:resource", route85],
  ["GET", "/company/responsibility-resource-adoptions", route86],
  ["POST", "/company/responsibility-resource-adoptions", route86],
  ["GET", "/company/workforce-connection-completions", route88],
  ["POST", "/company/workforce-connection-completions", route88],
  ["GET", "/knowledge/documents", route89],
  ["POST", "/knowledge/documents", route89],
  ["GET", "/party/contacts", route90],
  ["POST", "/party/contacts", route90],
  ["GET", "/party/counterparties", route91],
  ["POST", "/party/counterparties", route91],
  ["GET", "/system/accounts", route99],
  ["POST", "/system/accounts", route99],
  ["GET", "/system/accounts/:accountId", route98],
  ["PATCH", "/system/accounts/:accountId", route98],
  ["GET", "/system/accounts/:accountId/identities", route93],
  ["POST", "/system/accounts/:accountId/identities", route93],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route92],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route92],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route94],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route95],
  ["GET", "/system/accounts/:accountId/role-bindings", route97],
  ["POST", "/system/accounts/:accountId/role-bindings", route97],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route96],
  ["POST", "/system/attachments", route104],
  ["POST", "/system/attachments/purge-unlinked", route103],
  ["GET", "/system/attachments/:attachmentId", route102],
  ["GET", "/system/attachments/:attachmentId/preservations", route101],
  ["POST", "/system/attachments/:attachmentId/preservations", route101],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route100],
  ["GET", "/system/audit-disclosure-policies", route105],
  ["POST", "/system/audit-disclosure-policies", route105],
  ["GET", "/system/audit-events", route107],
  ["GET", "/system/audit-events/:eventId", route106],
  ["POST", "/system/auth/password/reset", route108],
  ["PATCH", "/system/auth/password/reset", route108],
  ["GET", "/system/batch-jobs", route109],
  ["POST", "/system/bootstrap", route110],
  ["GET", "/system/connectors", route117],
  ["POST", "/system/connectors", route117],
  ["PATCH", "/system/connectors/:connectorId", route116],
  ["GET", "/system/dead-letters", route119],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route118],
  ["GET", "/system/deliveries", route121],
  ["POST", "/system/deliveries", route121],
  ["PATCH", "/system/deliveries/:deliveryId", route120],
  ["GET", "/system/health", route122],
  ["PATCH", "/system/inbox-messages/:messageId", route124],
  ["GET", "/system/integration-exchanges", route127],
  ["POST", "/system/integration-exchanges", route127],
  ["GET", "/system/integration-exchanges/:exchangeId", route126],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route126],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route125],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route125],
  ["POST", "/system/machine-sessions", route128],
  ["GET", "/system/notifications", route130],
  ["POST", "/system/notifications", route130],
  ["PATCH", "/system/notifications", route130],
  ["GET", "/system/notifications/unread-count", route131],
  ["GET", "/system/notifications/:notification", route129],
  ["PATCH", "/system/notifications/:notification", route129],
  ["DELETE", "/system/notifications/:notification", route129],
  ["POST", "/system/passkey-recoveries", route133],
  ["GET", "/system/permission-definitions", route134],
  ["GET", "/system/preserved-records", route137],
  ["GET", "/system/preserved-records/:recordId/content", route135],
  ["GET", "/system/preserved-records/:recordId/dossier", route136],
  ["GET", "/system/principals", route141],
  ["POST", "/system/principals", route141],
  ["GET", "/system/principals/:principalId", route140],
  ["PATCH", "/system/principals/:principalId", route140],
  ["GET", "/system/principals/:principalId/machine-credentials", route139],
  ["POST", "/system/principals/:principalId/machine-credentials", route139],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route138],
  ["GET", "/system/proposals/:number/versions/:version", route142],
  ["GET", "/system/roles", route144],
  ["POST", "/system/roles", route144],
  ["GET", "/system/roles/:roleId", route143],
  ["PATCH", "/system/roles/:roleId", route143],
  ["DELETE", "/system/roles/:roleId", route143],
  ["POST", "/system/step-up-grants", route146],
  ["GET", "/talent/development", route148],
  ["POST", "/talent/development", route148],
  ["GET", "/talent/meetings", route149],
  ["POST", "/talent/meetings", route149],
  ["GET", "/talent/recognition", route150],
  ["POST", "/talent/recognition", route150],
  ["GET", "/talent/responses", route151],
  ["POST", "/talent/responses", route151],
  ["GET", "/talent/reviews/cycles", route153],
  ["POST", "/talent/reviews/cycles", route153],
  ["GET", "/talent/reviews/cycles/:cycle", route152],
  ["GET", "/talent/reviews/sheets", route157],
  ["POST", "/talent/reviews/sheets", route157],
  ["GET", "/talent/reviews/sheets/:sheet", route156],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route154],
  ["GET", "/talent/reviews/sheets/:sheet/history", route155],
  ["GET", "/talent/surveys", route158],
  ["POST", "/talent/surveys", route158],
  ["GET", "/work/projects", route159],
  ["POST", "/work/projects", route159],
  ["GET", "/work/routines/definitions", route161],
  ["POST", "/work/routines/definitions", route161],
  ["DELETE", "/work/routines/definitions/:slug", route160],
  ["GET", "/work/routines/runs", route162],
  ["POST", "/work/routines/runs", route162],
  ["GET", "/work/tasks", route174],
  ["POST", "/work/tasks", route174],
  ["GET", "/work/tasks/:task", route173],
  ["POST", "/work/tasks/:task/accept", route163],
  ["POST", "/work/tasks/:task/approve", route164],
  ["POST", "/work/tasks/:task/cancel", route165],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route166],
  ["POST", "/work/tasks/:task/handovers", route169],
  ["POST", "/work/tasks/:task/handovers/accept", route167],
  ["POST", "/work/tasks/:task/handovers/decline", route168],
  ["GET", "/work/tasks/:task/history", route170],
  ["POST", "/work/tasks/:task/results", route171],
  ["POST", "/work/tasks/:task/return", route172],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method))
  }
  return app
}
