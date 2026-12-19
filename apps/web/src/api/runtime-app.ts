// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route4: RouteModuleLoader = () => import("@/routes/apps.collections")
const route0: RouteModuleLoader = () => import("@/routes/apps.collections.exceptions")
const route1: RouteModuleLoader = () => import("@/routes/apps.collections.grants")
const route2: RouteModuleLoader = () => import("@/routes/apps.collections.inspect")
const route3: RouteModuleLoader = () => import("@/routes/apps.collections.search")
const route5: RouteModuleLoader = () => import("@/routes/assets.bookings")
const route6: RouteModuleLoader = () => import("@/routes/assets.inventory")
const route7: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route8: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route9: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route10: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route11: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route12: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route21: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route17: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route13: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route14: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route15: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route16: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route18: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route19: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route20: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route22: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route25: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route23: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route24: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route27: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route26: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route28: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route29: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route31: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route30: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route32: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route33: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route34: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route35: RouteModuleLoader = () => import("@/routes/company.changes")
const route36: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route38: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route37: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route39: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route40: RouteModuleLoader = () => import("@/routes/company.definitions")
const route42: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route41: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route43: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route44: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route45: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route46: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route47: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route48: RouteModuleLoader = () => import("@/routes/company.employees")
const route49: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route50: RouteModuleLoader = () => import("@/routes/company.employments")
const route51: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route52: RouteModuleLoader = () => import("@/routes/company.features")
const route53: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route54: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route55: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route56: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route57: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route58: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route59: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route60: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route61: RouteModuleLoader = () => import("@/routes/company.notifications")
const route62: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route63: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route64: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route65: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route66: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route69: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route68: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route67: RouteModuleLoader = () => import("@/routes/company.organization-units.$code.members")
const route70: RouteModuleLoader = () => import("@/routes/company.people")
const route72: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route71: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route73: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route74: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route75: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route76: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route77: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route78: RouteModuleLoader = () => import("@/routes/company.profile")
const route79: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route80: RouteModuleLoader = () => import("@/routes/company.resource-history.$type.$resource")
const route81: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route83: RouteModuleLoader = () => import("@/routes/company.workforce-connection-completions")
const route84: RouteModuleLoader = () => import("@/routes/directory.contacts")
const route85: RouteModuleLoader = () => import("@/routes/directory.customers")
const route86: RouteModuleLoader = () => import("@/routes/knowledge.library")
const route87: RouteModuleLoader = () => import("@/routes/operations.projects")
const route99: RouteModuleLoader = () => import("@/routes/operations.tasks")
const route98: RouteModuleLoader = () => import("@/routes/operations.tasks.$task")
const route88: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.accept")
const route89: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.approve")
const route90: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.cancel")
const route91: RouteModuleLoader = () =>
  import("@/routes/operations.tasks.$task.evidence.$attachmentId")
const route94: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.handovers")
const route92: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.handovers.accept")
const route93: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.handovers.decline")
const route95: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.history")
const route96: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.results")
const route97: RouteModuleLoader = () => import("@/routes/operations.tasks.$task.return")
const route101: RouteModuleLoader = () => import("@/routes/operations.work.definitions")
const route100: RouteModuleLoader = () => import("@/routes/operations.work.definitions.$slug")
const route102: RouteModuleLoader = () => import("@/routes/operations.work.runs")
const route103: RouteModuleLoader = () => import("@/routes/people.development")
const route104: RouteModuleLoader = () => import("@/routes/people.meetings")
const route105: RouteModuleLoader = () => import("@/routes/people.recognition")
const route106: RouteModuleLoader = () => import("@/routes/people.responses")
const route108: RouteModuleLoader = () => import("@/routes/people.reviews.cycles")
const route107: RouteModuleLoader = () => import("@/routes/people.reviews.cycles.$cycle")
const route112: RouteModuleLoader = () => import("@/routes/people.reviews.sheets")
const route111: RouteModuleLoader = () => import("@/routes/people.reviews.sheets.$sheet")
const route109: RouteModuleLoader = () => import("@/routes/people.reviews.sheets.$sheet.commands")
const route110: RouteModuleLoader = () => import("@/routes/people.reviews.sheets.$sheet.history")
const route113: RouteModuleLoader = () => import("@/routes/people.surveys")
const route114: RouteModuleLoader = () => import("@/routes/sales.activities")
const route115: RouteModuleLoader = () => import("@/routes/sales.opportunities")
const route116: RouteModuleLoader = () => import("@/routes/sales.orders")
const route117: RouteModuleLoader = () => import("@/routes/sales.quotations")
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

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["POST", "/apps/collections", route4],
  ["POST", "/apps/collections/exceptions", route0],
  ["POST", "/apps/collections/grants", route1],
  ["POST", "/apps/collections/inspect", route2],
  ["POST", "/apps/collections/search", route3],
  ["GET", "/assets/bookings", route5],
  ["POST", "/assets/bookings", route5],
  ["GET", "/assets/inventory", route6],
  ["POST", "/assets/inventory", route6],
  ["GET", "/attendance/leave", route7],
  ["POST", "/attendance/leave", route7],
  ["GET", "/attendance/schedules", route8],
  ["POST", "/attendance/schedules", route8],
  ["GET", "/attendance/shifts", route9],
  ["POST", "/attendance/shifts", route9],
  ["GET", "/catalog/offerings", route10],
  ["POST", "/catalog/offerings", route10],
  ["GET", "/company/account-directory", route11],
  ["GET", "/company/account-employee-links", route12],
  ["POST", "/company/account-employee-links", route12],
  ["GET", "/company/application-requests", route21],
  ["POST", "/company/application-requests", route21],
  ["GET", "/company/application-requests/admin", route18],
  ["GET", "/company/application-requests/inbox", route19],
  ["GET", "/company/application-requests/me", route20],
  ["GET", "/company/application-requests/workflow-repairs", route22],
  ["GET", "/company/application-requests/:applicationRequest", route17],
  ["PUT", "/company/application-requests/:applicationRequest", route17],
  ["DELETE", "/company/application-requests/:applicationRequest", route17],
  ["POST", "/company/application-requests/:applicationRequest/approve", route13],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route14],
  ["POST", "/company/application-requests/:applicationRequest/reject", route15],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route16],
  ["GET", "/company/application-templates", route25],
  ["POST", "/company/application-templates", route25],
  ["GET", "/company/application-templates/:code", route23],
  ["PUT", "/company/application-templates/:code", route23],
  ["DELETE", "/company/application-templates/:code", route23],
  ["GET", "/company/application-templates/:code/workflow", route24],
  ["PUT", "/company/application-templates/:code/workflow", route24],
  ["GET", "/company/approval-delegations", route27],
  ["POST", "/company/approval-delegations", route27],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route26],
  ["GET", "/company/assignment-resource-adoptions", route28],
  ["POST", "/company/assignment-resource-adoptions", route28],
  ["POST", "/company/audit-event-exports", route29],
  ["GET", "/company/audit-events", route31],
  ["GET", "/company/audit-events/:eventId", route30],
  ["POST", "/company/authority-resolutions", route32],
  ["POST", "/company/bootstrap", route33],
  ["GET", "/company/capabilities", route34],
  ["GET", "/company/changes", route35],
  ["GET", "/company/current-profile", route36],
  ["GET", "/company/dashboard", route38],
  ["GET", "/company/dashboard/management", route37],
  ["GET", "/company/definition-resource-adoptions/:commandId", route39],
  ["GET", "/company/definitions", route40],
  ["POST", "/company/definitions", route40],
  ["GET", "/company/employee-directory", route42],
  ["GET", "/company/employee-directory/:code", route41],
  ["PUT", "/company/employee-directory/:code", route41],
  ["GET", "/company/employee-lifecycle/:code/events", route43],
  ["GET", "/company/employee-lifecycle/:code/state", route44],
  ["POST", "/company/employee-registrations", route45],
  ["POST", "/company/employee-resource-adoption-batches", route46],
  ["GET", "/company/employee-resource-adoptions", route47],
  ["POST", "/company/employee-resource-adoptions", route47],
  ["GET", "/company/employees", route48],
  ["POST", "/company/employees", route48],
  ["GET", "/company/employment-start-corrections", route49],
  ["POST", "/company/employment-start-corrections", route49],
  ["GET", "/company/employments", route50],
  ["POST", "/company/employments", route50],
  ["POST", "/company/external-identity-imports", route51],
  ["GET", "/company/features", route52],
  ["GET", "/company/grade-assignment-history", route53],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route55],
  ["GET", "/company/grade-award-archives/:commandId", route54],
  ["GET", "/company/inbox/counts", route56],
  ["GET", "/company/legacy-personnel-action-records", route57],
  ["GET", "/company/my-direct-reports", route58],
  ["GET", "/company/my-organization-units", route59],
  ["GET", "/company/my-profile", route60],
  ["PUT", "/company/my-profile", route60],
  ["POST", "/company/notifications", route61],
  ["POST", "/company/organization-changes", route62],
  ["GET", "/company/organization-profile", route63],
  ["PUT", "/company/organization-profile", route63],
  ["GET", "/company/organization-resource-adoptions", route64],
  ["POST", "/company/organization-resource-adoptions", route64],
  ["GET", "/company/organization-snapshots", route65],
  ["GET", "/company/organization-tree", route66],
  ["GET", "/company/organization-units", route69],
  ["POST", "/company/organization-units", route69],
  ["GET", "/company/organization-units/:code", route68],
  ["PUT", "/company/organization-units/:code", route68],
  ["DELETE", "/company/organization-units/:code", route68],
  ["GET", "/company/organization-units/:code/members", route67],
  ["GET", "/company/people", route70],
  ["POST", "/company/people", route70],
  ["POST", "/company/personal-data-erasure-requests", route72],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route71],
  ["GET", "/company/personnel-action-events", route73],
  ["POST", "/company/personnel-action-executions", route74],
  ["GET", "/company/personnel-action-requests", route75],
  ["POST", "/company/personnel-action-requests", route75],
  ["GET", "/company/personnel-actions", route76],
  ["GET", "/company/personnel-annotations", route77],
  ["GET", "/company/profile", route78],
  ["POST", "/company/profile", route78],
  ["GET", "/company/reporting-lines/:employeeCode", route79],
  ["GET", "/company/resource-history/:type/:resource", route80],
  ["GET", "/company/responsibility-resource-adoptions", route81],
  ["POST", "/company/responsibility-resource-adoptions", route81],
  ["GET", "/company/workforce-connection-completions", route83],
  ["POST", "/company/workforce-connection-completions", route83],
  ["GET", "/directory/contacts", route84],
  ["POST", "/directory/contacts", route84],
  ["GET", "/directory/customers", route85],
  ["POST", "/directory/customers", route85],
  ["GET", "/knowledge/library", route86],
  ["POST", "/knowledge/library", route86],
  ["GET", "/operations/projects", route87],
  ["POST", "/operations/projects", route87],
  ["GET", "/operations/tasks", route99],
  ["POST", "/operations/tasks", route99],
  ["GET", "/operations/tasks/:task", route98],
  ["POST", "/operations/tasks/:task/accept", route88],
  ["POST", "/operations/tasks/:task/approve", route89],
  ["POST", "/operations/tasks/:task/cancel", route90],
  ["GET", "/operations/tasks/:task/evidence/:attachmentId", route91],
  ["POST", "/operations/tasks/:task/handovers", route94],
  ["POST", "/operations/tasks/:task/handovers/accept", route92],
  ["POST", "/operations/tasks/:task/handovers/decline", route93],
  ["GET", "/operations/tasks/:task/history", route95],
  ["POST", "/operations/tasks/:task/results", route96],
  ["POST", "/operations/tasks/:task/return", route97],
  ["GET", "/operations/work/definitions", route101],
  ["POST", "/operations/work/definitions", route101],
  ["DELETE", "/operations/work/definitions/:slug", route100],
  ["GET", "/operations/work/runs", route102],
  ["POST", "/operations/work/runs", route102],
  ["GET", "/people/development", route103],
  ["POST", "/people/development", route103],
  ["GET", "/people/meetings", route104],
  ["POST", "/people/meetings", route104],
  ["GET", "/people/recognition", route105],
  ["POST", "/people/recognition", route105],
  ["GET", "/people/responses", route106],
  ["POST", "/people/responses", route106],
  ["GET", "/people/reviews/cycles", route108],
  ["POST", "/people/reviews/cycles", route108],
  ["GET", "/people/reviews/cycles/:cycle", route107],
  ["GET", "/people/reviews/sheets", route112],
  ["POST", "/people/reviews/sheets", route112],
  ["GET", "/people/reviews/sheets/:sheet", route111],
  ["POST", "/people/reviews/sheets/:sheet/commands", route109],
  ["GET", "/people/reviews/sheets/:sheet/history", route110],
  ["GET", "/people/surveys", route113],
  ["POST", "/people/surveys", route113],
  ["GET", "/sales/activities", route114],
  ["POST", "/sales/activities", route114],
  ["GET", "/sales/opportunities", route115],
  ["POST", "/sales/opportunities", route115],
  ["GET", "/sales/orders", route116],
  ["POST", "/sales/orders", route116],
  ["GET", "/sales/quotations", route117],
  ["POST", "/sales/quotations", route117],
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
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method))
  }
  return app
}
