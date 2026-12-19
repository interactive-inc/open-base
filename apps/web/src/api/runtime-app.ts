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
const route15: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route16: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route17: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route18: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route27: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route23: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route19: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route20: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route21: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route22: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route24: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route25: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route26: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route28: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route31: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route29: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route30: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route33: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route32: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route34: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route35: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route37: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route36: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route38: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route39: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route40: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route41: RouteModuleLoader = () => import("@/routes/company.changes")
const route42: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route44: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route43: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route45: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route46: RouteModuleLoader = () => import("@/routes/company.definitions")
const route48: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route47: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route49: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route50: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route51: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route52: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route53: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route54: RouteModuleLoader = () => import("@/routes/company.employees")
const route55: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route56: RouteModuleLoader = () => import("@/routes/company.employments")
const route57: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route58: RouteModuleLoader = () => import("@/routes/company.features")
const route59: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route60: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route61: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route62: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route63: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route64: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route65: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route66: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route67: RouteModuleLoader = () => import("@/routes/company.notifications")
const route68: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route69: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route70: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route71: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route72: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route75: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route74: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route73: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route76: RouteModuleLoader = () => import("@/routes/company.people")
const route78: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route77: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route79: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route80: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route81: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route82: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route83: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route84: RouteModuleLoader = () => import("@/routes/company.profile")
const route85: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route86: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route87: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route89: RouteModuleLoader = () => import("@/routes/company.workforce-connection-completions")
const route90: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route91: RouteModuleLoader = () => import("@/routes/party.contacts")
const route92: RouteModuleLoader = () => import("@/routes/party.counterparties")
const route100: RouteModuleLoader = () => import("@/routes/system.accounts")
const route99: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route94: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route93: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route95: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route96: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route98: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.role-bindings")
const route97: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route105: RouteModuleLoader = () => import("@/routes/system.attachments")
const route103: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route102: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route101: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route104: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route106: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route108: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route107: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route109: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route110: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route111: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route118: RouteModuleLoader = () => import("@/routes/system.connectors")
const route117: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route120: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route119: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route122: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route121: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route123: RouteModuleLoader = () => import("@/routes/system.health")
const route125: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route128: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route127: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route126: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route129: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route131: RouteModuleLoader = () => import("@/routes/system.notifications")
const route130: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route132: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route134: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route135: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route138: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route136: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route137: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route142: RouteModuleLoader = () => import("@/routes/system.principals")
const route141: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route140: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route139: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route143: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route145: RouteModuleLoader = () => import("@/routes/system.roles")
const route144: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route147: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route149: RouteModuleLoader = () => import("@/routes/talent.development")
const route150: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route151: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route152: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route153: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route154: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route155: RouteModuleLoader = () => import("@/routes/talent.responses")
const route157: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route156: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route161: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route160: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route158: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route159: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route162: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route163: RouteModuleLoader = () => import("@/routes/work.projects")
const route165: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route164: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route166: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route178: RouteModuleLoader = () => import("@/routes/work.tasks")
const route177: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route167: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route168: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route169: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route170: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route173: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route171: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route172: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route174: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route175: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route176: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/commerce/purchases", route15],
  ["POST", "/commerce/purchases", route15],
  ["GET", "/commerce/quotations", route16],
  ["POST", "/commerce/quotations", route16],
  ["GET", "/company/account-directory", route17],
  ["GET", "/company/account-employee-links", route18],
  ["POST", "/company/account-employee-links", route18],
  ["GET", "/company/application-requests", route27],
  ["POST", "/company/application-requests", route27],
  ["GET", "/company/application-requests/admin", route24],
  ["GET", "/company/application-requests/inbox", route25],
  ["GET", "/company/application-requests/me", route26],
  ["GET", "/company/application-requests/workflow-repairs", route28],
  ["GET", "/company/application-requests/:applicationRequest", route23],
  ["PUT", "/company/application-requests/:applicationRequest", route23],
  ["DELETE", "/company/application-requests/:applicationRequest", route23],
  ["POST", "/company/application-requests/:applicationRequest/approve", route19],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route20],
  ["POST", "/company/application-requests/:applicationRequest/reject", route21],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route22],
  ["GET", "/company/application-templates", route31],
  ["POST", "/company/application-templates", route31],
  ["GET", "/company/application-templates/:code", route29],
  ["PUT", "/company/application-templates/:code", route29],
  ["DELETE", "/company/application-templates/:code", route29],
  ["GET", "/company/application-templates/:code/workflow", route30],
  ["PUT", "/company/application-templates/:code/workflow", route30],
  ["GET", "/company/approval-delegations", route33],
  ["POST", "/company/approval-delegations", route33],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route32],
  ["GET", "/company/assignment-resource-adoptions", route34],
  ["POST", "/company/assignment-resource-adoptions", route34],
  ["POST", "/company/audit-event-exports", route35],
  ["GET", "/company/audit-events", route37],
  ["GET", "/company/audit-events/:eventId", route36],
  ["POST", "/company/authority-resolutions", route38],
  ["POST", "/company/bootstrap", route39],
  ["GET", "/company/capabilities", route40],
  ["GET", "/company/changes", route41],
  ["GET", "/company/current-profile", route42],
  ["GET", "/company/dashboard", route44],
  ["GET", "/company/dashboard/management", route43],
  ["GET", "/company/definition-resource-adoptions/:commandId", route45],
  ["GET", "/company/definitions", route46],
  ["POST", "/company/definitions", route46],
  ["GET", "/company/employee-directory", route48],
  ["GET", "/company/employee-directory/:code", route47],
  ["PUT", "/company/employee-directory/:code", route47],
  ["GET", "/company/employee-lifecycle/:code/events", route49],
  ["GET", "/company/employee-lifecycle/:code/state", route50],
  ["POST", "/company/employee-registrations", route51],
  ["POST", "/company/employee-resource-adoption-batches", route52],
  ["GET", "/company/employee-resource-adoptions", route53],
  ["POST", "/company/employee-resource-adoptions", route53],
  ["GET", "/company/employees", route54],
  ["POST", "/company/employees", route54],
  ["GET", "/company/employment-start-corrections", route55],
  ["POST", "/company/employment-start-corrections", route55],
  ["GET", "/company/employments", route56],
  ["POST", "/company/employments", route56],
  ["POST", "/company/external-identity-imports", route57],
  ["GET", "/company/features", route58],
  ["GET", "/company/grade-assignment-history", route59],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route61],
  ["GET", "/company/grade-award-archives/:commandId", route60],
  ["GET", "/company/inbox/counts", route62],
  ["GET", "/company/legacy-personnel-action-records", route63],
  ["GET", "/company/my-direct-reports", route64],
  ["GET", "/company/my-organization-units", route65],
  ["GET", "/company/my-profile", route66],
  ["PUT", "/company/my-profile", route66],
  ["POST", "/company/notifications", route67],
  ["POST", "/company/organization-changes", route68],
  ["GET", "/company/organization-profile", route69],
  ["PUT", "/company/organization-profile", route69],
  ["GET", "/company/organization-resource-adoptions", route70],
  ["POST", "/company/organization-resource-adoptions", route70],
  ["GET", "/company/organization-snapshots", route71],
  ["GET", "/company/organization-tree", route72],
  ["GET", "/company/organization-units", route75],
  ["POST", "/company/organization-units", route75],
  ["GET", "/company/organization-units/:code", route74],
  ["PUT", "/company/organization-units/:code", route74],
  ["DELETE", "/company/organization-units/:code", route74],
  ["GET", "/company/organization-units/:code/members", route73],
  ["GET", "/company/people", route76],
  ["POST", "/company/people", route76],
  ["POST", "/company/personal-data-erasure-requests", route78],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route77],
  ["GET", "/company/personnel-action-events", route79],
  ["POST", "/company/personnel-action-executions", route80],
  ["GET", "/company/personnel-action-requests", route81],
  ["POST", "/company/personnel-action-requests", route81],
  ["GET", "/company/personnel-actions", route82],
  ["GET", "/company/personnel-annotations", route83],
  ["GET", "/company/profile", route84],
  ["POST", "/company/profile", route84],
  ["GET", "/company/reporting-lines/:employeeCode", route85],
  ["GET", "/company/resource-history/:type/:resource", route86],
  ["GET", "/company/responsibility-resource-adoptions", route87],
  ["POST", "/company/responsibility-resource-adoptions", route87],
  ["GET", "/company/workforce-connection-completions", route89],
  ["POST", "/company/workforce-connection-completions", route89],
  ["GET", "/knowledge/documents", route90],
  ["POST", "/knowledge/documents", route90],
  ["GET", "/party/contacts", route91],
  ["POST", "/party/contacts", route91],
  ["GET", "/party/counterparties", route92],
  ["POST", "/party/counterparties", route92],
  ["GET", "/system/accounts", route100],
  ["POST", "/system/accounts", route100],
  ["GET", "/system/accounts/:accountId", route99],
  ["PATCH", "/system/accounts/:accountId", route99],
  ["GET", "/system/accounts/:accountId/identities", route94],
  ["POST", "/system/accounts/:accountId/identities", route94],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route93],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route93],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route95],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route96],
  ["GET", "/system/accounts/:accountId/role-bindings", route98],
  ["POST", "/system/accounts/:accountId/role-bindings", route98],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route97],
  ["POST", "/system/attachments", route105],
  ["POST", "/system/attachments/purge-unlinked", route104],
  ["GET", "/system/attachments/:attachmentId", route103],
  ["GET", "/system/attachments/:attachmentId/preservations", route102],
  ["POST", "/system/attachments/:attachmentId/preservations", route102],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route101],
  ["GET", "/system/audit-disclosure-policies", route106],
  ["POST", "/system/audit-disclosure-policies", route106],
  ["GET", "/system/audit-events", route108],
  ["GET", "/system/audit-events/:eventId", route107],
  ["POST", "/system/auth/password/reset", route109],
  ["PATCH", "/system/auth/password/reset", route109],
  ["GET", "/system/batch-jobs", route110],
  ["POST", "/system/bootstrap", route111],
  ["GET", "/system/connectors", route118],
  ["POST", "/system/connectors", route118],
  ["PATCH", "/system/connectors/:connectorId", route117],
  ["GET", "/system/dead-letters", route120],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route119],
  ["GET", "/system/deliveries", route122],
  ["POST", "/system/deliveries", route122],
  ["PATCH", "/system/deliveries/:deliveryId", route121],
  ["GET", "/system/health", route123],
  ["PATCH", "/system/inbox-messages/:messageId", route125],
  ["GET", "/system/integration-exchanges", route128],
  ["POST", "/system/integration-exchanges", route128],
  ["GET", "/system/integration-exchanges/:exchangeId", route127],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route127],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route126],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route126],
  ["POST", "/system/machine-sessions", route129],
  ["GET", "/system/notifications", route131],
  ["POST", "/system/notifications", route131],
  ["PATCH", "/system/notifications", route131],
  ["GET", "/system/notifications/unread-count", route132],
  ["GET", "/system/notifications/:notification", route130],
  ["PATCH", "/system/notifications/:notification", route130],
  ["DELETE", "/system/notifications/:notification", route130],
  ["POST", "/system/passkey-recoveries", route134],
  ["GET", "/system/permission-definitions", route135],
  ["GET", "/system/preserved-records", route138],
  ["GET", "/system/preserved-records/:recordId/content", route136],
  ["GET", "/system/preserved-records/:recordId/dossier", route137],
  ["GET", "/system/principals", route142],
  ["POST", "/system/principals", route142],
  ["GET", "/system/principals/:principalId", route141],
  ["PATCH", "/system/principals/:principalId", route141],
  ["GET", "/system/principals/:principalId/machine-credentials", route140],
  ["POST", "/system/principals/:principalId/machine-credentials", route140],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route139],
  ["GET", "/system/proposals/:number/versions/:version", route143],
  ["GET", "/system/roles", route145],
  ["POST", "/system/roles", route145],
  ["GET", "/system/roles/:roleId", route144],
  ["PATCH", "/system/roles/:roleId", route144],
  ["DELETE", "/system/roles/:roleId", route144],
  ["POST", "/system/step-up-grants", route147],
  ["GET", "/talent/development", route149],
  ["POST", "/talent/development", route149],
  ["GET", "/talent/meetings", route150],
  ["POST", "/talent/meetings", route150],
  ["GET", "/talent/recognition", route151],
  ["POST", "/talent/recognition", route151],
  ["GET", "/talent/recruitments/applications", route152],
  ["POST", "/talent/recruitments/applications", route152],
  ["GET", "/talent/recruitments/erasures", route153],
  ["POST", "/talent/recruitments/erasures", route153],
  ["GET", "/talent/recruitments/postings", route154],
  ["POST", "/talent/recruitments/postings", route154],
  ["GET", "/talent/responses", route155],
  ["POST", "/talent/responses", route155],
  ["GET", "/talent/reviews/cycles", route157],
  ["POST", "/talent/reviews/cycles", route157],
  ["GET", "/talent/reviews/cycles/:cycle", route156],
  ["GET", "/talent/reviews/sheets", route161],
  ["POST", "/talent/reviews/sheets", route161],
  ["GET", "/talent/reviews/sheets/:sheet", route160],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route158],
  ["GET", "/talent/reviews/sheets/:sheet/history", route159],
  ["GET", "/talent/surveys", route162],
  ["POST", "/talent/surveys", route162],
  ["GET", "/work/projects", route163],
  ["POST", "/work/projects", route163],
  ["GET", "/work/routines/definitions", route165],
  ["POST", "/work/routines/definitions", route165],
  ["DELETE", "/work/routines/definitions/:slug", route164],
  ["GET", "/work/routines/runs", route166],
  ["POST", "/work/routines/runs", route166],
  ["GET", "/work/tasks", route178],
  ["POST", "/work/tasks", route178],
  ["GET", "/work/tasks/:task", route177],
  ["POST", "/work/tasks/:task/accept", route167],
  ["POST", "/work/tasks/:task/approve", route168],
  ["POST", "/work/tasks/:task/cancel", route169],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route170],
  ["POST", "/work/tasks/:task/handovers", route173],
  ["POST", "/work/tasks/:task/handovers/accept", route171],
  ["POST", "/work/tasks/:task/handovers/decline", route172],
  ["GET", "/work/tasks/:task/history", route174],
  ["POST", "/work/tasks/:task/results", route175],
  ["POST", "/work/tasks/:task/return", route176],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method))
  }
  return app
}
