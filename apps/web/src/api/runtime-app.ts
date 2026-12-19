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
const route12: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route13: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route14: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route15: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route16: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route25: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route21: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route17: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route18: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route19: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route20: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route22: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route23: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route24: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route26: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route29: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route27: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route28: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route31: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route30: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route32: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route33: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route35: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route34: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route36: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route37: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route38: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route39: RouteModuleLoader = () => import("@/routes/company.changes")
const route40: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route42: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route41: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route43: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route44: RouteModuleLoader = () => import("@/routes/company.definitions")
const route46: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route45: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route47: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route48: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route49: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route50: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route51: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route52: RouteModuleLoader = () => import("@/routes/company.employees")
const route53: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route54: RouteModuleLoader = () => import("@/routes/company.employments")
const route55: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route56: RouteModuleLoader = () => import("@/routes/company.features")
const route57: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route58: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route59: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route60: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route61: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route62: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route63: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route64: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route65: RouteModuleLoader = () => import("@/routes/company.notifications")
const route66: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route67: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route68: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route69: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route70: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route73: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route72: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route71: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route74: RouteModuleLoader = () => import("@/routes/company.people")
const route76: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route75: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route77: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route78: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route79: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route80: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route81: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route82: RouteModuleLoader = () => import("@/routes/company.profile")
const route83: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route84: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route85: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route87: RouteModuleLoader = () => import("@/routes/company.workforce-connection-completions")
const route88: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route89: RouteModuleLoader = () => import("@/routes/party.contacts")
const route90: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route98: RouteModuleLoader = () => import("@/routes/system.accounts")
const route97: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route92: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route91: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route93: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route94: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route96: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.role-bindings")
const route95: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route103: RouteModuleLoader = () => import("@/routes/system.attachments")
const route101: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route100: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route99: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route102: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route104: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route106: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route105: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route107: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route108: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route109: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route116: RouteModuleLoader = () => import("@/routes/system.connectors")
const route115: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route118: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route117: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route120: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route119: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route121: RouteModuleLoader = () => import("@/routes/system.health")
const route123: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route126: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route125: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route124: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route127: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route129: RouteModuleLoader = () => import("@/routes/system.notifications")
const route128: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route130: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route132: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route133: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route136: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route134: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route135: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route140: RouteModuleLoader = () => import("@/routes/system.principals")
const route139: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route138: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route137: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route141: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route143: RouteModuleLoader = () => import("@/routes/system.roles")
const route142: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route145: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route147: RouteModuleLoader = () => import("@/routes/talent.development")
const route148: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route149: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route150: RouteModuleLoader = () => import("@/routes/talent.responses")
const route152: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route151: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route156: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route155: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route153: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route154: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route157: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route158: RouteModuleLoader = () => import("@/routes/work.projects")
const route160: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route159: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route161: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route173: RouteModuleLoader = () => import("@/routes/work.tasks")
const route172: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route162: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route163: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route164: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route165: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route168: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route166: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route167: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route169: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route170: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route171: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/commerce/opportunities", route12],
  ["POST", "/commerce/opportunities", route12],
  ["GET", "/commerce/orders", route13],
  ["POST", "/commerce/orders", route13],
  ["GET", "/commerce/quotations", route14],
  ["POST", "/commerce/quotations", route14],
  ["GET", "/company/account-directory", route15],
  ["GET", "/company/account-employee-links", route16],
  ["POST", "/company/account-employee-links", route16],
  ["GET", "/company/application-requests", route25],
  ["POST", "/company/application-requests", route25],
  ["GET", "/company/application-requests/admin", route22],
  ["GET", "/company/application-requests/inbox", route23],
  ["GET", "/company/application-requests/me", route24],
  ["GET", "/company/application-requests/workflow-repairs", route26],
  ["GET", "/company/application-requests/:applicationRequest", route21],
  ["PUT", "/company/application-requests/:applicationRequest", route21],
  ["DELETE", "/company/application-requests/:applicationRequest", route21],
  ["POST", "/company/application-requests/:applicationRequest/approve", route17],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route18],
  ["POST", "/company/application-requests/:applicationRequest/reject", route19],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route20],
  ["GET", "/company/application-templates", route29],
  ["POST", "/company/application-templates", route29],
  ["GET", "/company/application-templates/:code", route27],
  ["PUT", "/company/application-templates/:code", route27],
  ["DELETE", "/company/application-templates/:code", route27],
  ["GET", "/company/application-templates/:code/workflow", route28],
  ["PUT", "/company/application-templates/:code/workflow", route28],
  ["GET", "/company/approval-delegations", route31],
  ["POST", "/company/approval-delegations", route31],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route30],
  ["GET", "/company/assignment-resource-adoptions", route32],
  ["POST", "/company/assignment-resource-adoptions", route32],
  ["POST", "/company/audit-event-exports", route33],
  ["GET", "/company/audit-events", route35],
  ["GET", "/company/audit-events/:eventId", route34],
  ["POST", "/company/authority-resolutions", route36],
  ["POST", "/company/bootstrap", route37],
  ["GET", "/company/capabilities", route38],
  ["GET", "/company/changes", route39],
  ["GET", "/company/current-profile", route40],
  ["GET", "/company/dashboard", route42],
  ["GET", "/company/dashboard/management", route41],
  ["GET", "/company/definition-resource-adoptions/:commandId", route43],
  ["GET", "/company/definitions", route44],
  ["POST", "/company/definitions", route44],
  ["GET", "/company/employee-directory", route46],
  ["GET", "/company/employee-directory/:code", route45],
  ["PUT", "/company/employee-directory/:code", route45],
  ["GET", "/company/employee-lifecycle/:code/events", route47],
  ["GET", "/company/employee-lifecycle/:code/state", route48],
  ["POST", "/company/employee-registrations", route49],
  ["POST", "/company/employee-resource-adoption-batches", route50],
  ["GET", "/company/employee-resource-adoptions", route51],
  ["POST", "/company/employee-resource-adoptions", route51],
  ["GET", "/company/employees", route52],
  ["POST", "/company/employees", route52],
  ["GET", "/company/employment-start-corrections", route53],
  ["POST", "/company/employment-start-corrections", route53],
  ["GET", "/company/employments", route54],
  ["POST", "/company/employments", route54],
  ["POST", "/company/external-identity-imports", route55],
  ["GET", "/company/features", route56],
  ["GET", "/company/grade-assignment-history", route57],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route59],
  ["GET", "/company/grade-award-archives/:commandId", route58],
  ["GET", "/company/inbox/counts", route60],
  ["GET", "/company/legacy-personnel-action-records", route61],
  ["GET", "/company/my-direct-reports", route62],
  ["GET", "/company/my-organization-units", route63],
  ["GET", "/company/my-profile", route64],
  ["PUT", "/company/my-profile", route64],
  ["POST", "/company/notifications", route65],
  ["POST", "/company/organization-changes", route66],
  ["GET", "/company/organization-profile", route67],
  ["PUT", "/company/organization-profile", route67],
  ["GET", "/company/organization-resource-adoptions", route68],
  ["POST", "/company/organization-resource-adoptions", route68],
  ["GET", "/company/organization-snapshots", route69],
  ["GET", "/company/organization-tree", route70],
  ["GET", "/company/organization-units", route73],
  ["POST", "/company/organization-units", route73],
  ["GET", "/company/organization-units/:code", route72],
  ["PUT", "/company/organization-units/:code", route72],
  ["DELETE", "/company/organization-units/:code", route72],
  ["GET", "/company/organization-units/:code/members", route71],
  ["GET", "/company/people", route74],
  ["POST", "/company/people", route74],
  ["POST", "/company/personal-data-erasure-requests", route76],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route75],
  ["GET", "/company/personnel-action-events", route77],
  ["POST", "/company/personnel-action-executions", route78],
  ["GET", "/company/personnel-action-requests", route79],
  ["POST", "/company/personnel-action-requests", route79],
  ["GET", "/company/personnel-actions", route80],
  ["GET", "/company/personnel-annotations", route81],
  ["GET", "/company/profile", route82],
  ["POST", "/company/profile", route82],
  ["GET", "/company/reporting-lines/:employeeCode", route83],
  ["GET", "/company/resource-history/:type/:resource", route84],
  ["GET", "/company/responsibility-resource-adoptions", route85],
  ["POST", "/company/responsibility-resource-adoptions", route85],
  ["GET", "/company/workforce-connection-completions", route87],
  ["POST", "/company/workforce-connection-completions", route87],
  ["GET", "/knowledge/documents", route88],
  ["POST", "/knowledge/documents", route88],
  ["GET", "/party/contacts", route89],
  ["POST", "/party/contacts", route89],
  ["GET", "/party/counterparties", route90],
  ["POST", "/party/counterparties", route90],
  ["GET", "/system/accounts", route98],
  ["POST", "/system/accounts", route98],
  ["GET", "/system/accounts/:accountId", route97],
  ["PATCH", "/system/accounts/:accountId", route97],
  ["GET", "/system/accounts/:accountId/identities", route92],
  ["POST", "/system/accounts/:accountId/identities", route92],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route91],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route91],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route93],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route94],
  ["GET", "/system/accounts/:accountId/role-bindings", route96],
  ["POST", "/system/accounts/:accountId/role-bindings", route96],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route95],
  ["POST", "/system/attachments", route103],
  ["POST", "/system/attachments/purge-unlinked", route102],
  ["GET", "/system/attachments/:attachmentId", route101],
  ["GET", "/system/attachments/:attachmentId/preservations", route100],
  ["POST", "/system/attachments/:attachmentId/preservations", route100],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route99],
  ["GET", "/system/audit-disclosure-policies", route104],
  ["POST", "/system/audit-disclosure-policies", route104],
  ["GET", "/system/audit-events", route106],
  ["GET", "/system/audit-events/:eventId", route105],
  ["POST", "/system/auth/password/reset", route107],
  ["PATCH", "/system/auth/password/reset", route107],
  ["GET", "/system/batch-jobs", route108],
  ["POST", "/system/bootstrap", route109],
  ["GET", "/system/connectors", route116],
  ["POST", "/system/connectors", route116],
  ["PATCH", "/system/connectors/:connectorId", route115],
  ["GET", "/system/dead-letters", route118],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route117],
  ["GET", "/system/deliveries", route120],
  ["POST", "/system/deliveries", route120],
  ["PATCH", "/system/deliveries/:deliveryId", route119],
  ["GET", "/system/health", route121],
  ["PATCH", "/system/inbox-messages/:messageId", route123],
  ["GET", "/system/integration-exchanges", route126],
  ["POST", "/system/integration-exchanges", route126],
  ["GET", "/system/integration-exchanges/:exchangeId", route125],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route125],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route124],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route124],
  ["POST", "/system/machine-sessions", route127],
  ["GET", "/system/notifications", route129],
  ["POST", "/system/notifications", route129],
  ["PATCH", "/system/notifications", route129],
  ["GET", "/system/notifications/unread-count", route130],
  ["GET", "/system/notifications/:notification", route128],
  ["PATCH", "/system/notifications/:notification", route128],
  ["DELETE", "/system/notifications/:notification", route128],
  ["POST", "/system/passkey-recoveries", route132],
  ["GET", "/system/permission-definitions", route133],
  ["GET", "/system/preserved-records", route136],
  ["GET", "/system/preserved-records/:recordId/content", route134],
  ["GET", "/system/preserved-records/:recordId/dossier", route135],
  ["GET", "/system/principals", route140],
  ["POST", "/system/principals", route140],
  ["GET", "/system/principals/:principalId", route139],
  ["PATCH", "/system/principals/:principalId", route139],
  ["GET", "/system/principals/:principalId/machine-credentials", route138],
  ["POST", "/system/principals/:principalId/machine-credentials", route138],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route137],
  ["GET", "/system/proposals/:number/versions/:version", route141],
  ["GET", "/system/roles", route143],
  ["POST", "/system/roles", route143],
  ["GET", "/system/roles/:roleId", route142],
  ["PATCH", "/system/roles/:roleId", route142],
  ["DELETE", "/system/roles/:roleId", route142],
  ["POST", "/system/step-up-grants", route145],
  ["GET", "/talent/development", route147],
  ["POST", "/talent/development", route147],
  ["GET", "/talent/meetings", route148],
  ["POST", "/talent/meetings", route148],
  ["GET", "/talent/recognition", route149],
  ["POST", "/talent/recognition", route149],
  ["GET", "/talent/responses", route150],
  ["POST", "/talent/responses", route150],
  ["GET", "/talent/reviews/cycles", route152],
  ["POST", "/talent/reviews/cycles", route152],
  ["GET", "/talent/reviews/cycles/:cycle", route151],
  ["GET", "/talent/reviews/sheets", route156],
  ["POST", "/talent/reviews/sheets", route156],
  ["GET", "/talent/reviews/sheets/:sheet", route155],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route153],
  ["GET", "/talent/reviews/sheets/:sheet/history", route154],
  ["GET", "/talent/surveys", route157],
  ["POST", "/talent/surveys", route157],
  ["GET", "/work/projects", route158],
  ["POST", "/work/projects", route158],
  ["GET", "/work/routines/definitions", route160],
  ["POST", "/work/routines/definitions", route160],
  ["DELETE", "/work/routines/definitions/:slug", route159],
  ["GET", "/work/routines/runs", route161],
  ["POST", "/work/routines/runs", route161],
  ["GET", "/work/tasks", route173],
  ["POST", "/work/tasks", route173],
  ["GET", "/work/tasks/:task", route172],
  ["POST", "/work/tasks/:task/accept", route162],
  ["POST", "/work/tasks/:task/approve", route163],
  ["POST", "/work/tasks/:task/cancel", route164],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route165],
  ["POST", "/work/tasks/:task/handovers", route168],
  ["POST", "/work/tasks/:task/handovers/accept", route166],
  ["POST", "/work/tasks/:task/handovers/decline", route167],
  ["GET", "/work/tasks/:task/history", route169],
  ["POST", "/work/tasks/:task/results", route170],
  ["POST", "/work/tasks/:task/return", route171],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method))
  }
  return app
}
