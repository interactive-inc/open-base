// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route2: RouteModuleLoader = () => import("@/routes/accounting.budgets")
const route0: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget")
const route1: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget.variance")
const route3: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route7: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets")
const route4: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.$asset.schedule")
const route5: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.property-tax")
const route6: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.runs")
const route10: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route8: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route9: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route11: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route12: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route13: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route14: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route15: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route16: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route17: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route18: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route19: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route24: RouteModuleLoader = () => import("@/routes/app.collections")
const route20: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route21: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route22: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route23: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route26: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route25: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route28: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route27: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route32: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route29: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route31: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route30: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route33: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route34: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route35: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route37: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route36: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route38: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route39: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route40: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route41: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route42: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route43: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route47: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route44: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route45: RouteModuleLoader = () => import("@/routes/commerce.targets.probabilities")
const route46: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route48: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route49: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route58: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route54: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route50: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route51: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route52: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route53: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route55: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route56: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route57: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route59: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route62: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route60: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route61: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route64: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route63: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route65: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route66: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route68: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route67: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route69: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route70: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route71: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route72: RouteModuleLoader = () => import("@/routes/company.changes")
const route73: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route75: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route74: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route77: RouteModuleLoader = () => import("@/routes/company.definitions")
const route79: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route78: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route80: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route81: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route82: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route83: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route84: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route85: RouteModuleLoader = () => import("@/routes/company.employees")
const route86: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route87: RouteModuleLoader = () => import("@/routes/company.employments")
const route88: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route89: RouteModuleLoader = () => import("@/routes/company.features")
const route90: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route91: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route92: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route93: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route94: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route95: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route96: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route97: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route98: RouteModuleLoader = () => import("@/routes/company.notifications")
const route99: RouteModuleLoader = () => import("@/routes/company.officers")
const route100: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route101: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route102: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route103: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route104: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route107: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route106: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route105: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route108: RouteModuleLoader = () => import("@/routes/company.people")
const route110: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route109: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route111: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route112: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route113: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route114: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route115: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route116: RouteModuleLoader = () => import("@/routes/company.profile")
const route117: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route118: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route119: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route121: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route122: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route128: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route127: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route123: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route124: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route125: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route126: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route129: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route130: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route135: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route131: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route132: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route133: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route134: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route136: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route137: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route138: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route139: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route140: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route141: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route142: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route143: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route144: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route145: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route146: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route147: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route150: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route148: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route149: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route151: RouteModuleLoader = () => import("@/routes/external.contacts")
const route152: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route157: RouteModuleLoader = () => import("@/routes/external.organizations")
const route153: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route154: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route155: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route156: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route160: RouteModuleLoader = () => import("@/routes/external.people")
const route158: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route159: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route166: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route161: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route163: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route162: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route165: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route164: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route171: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route170: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route167: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route168: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route169: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route175: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route172: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route173: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route174: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route176: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route177: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route178: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route179: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route180: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route181: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route184: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route183: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route182: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route187: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route186: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route185: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route191: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route190: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route188: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route189: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route193: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route192: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route199: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route194: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route195: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route196: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route197: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route198: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route207: RouteModuleLoader = () => import("@/routes/system.accounts")
const route206: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route201: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route200: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route202: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route203: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route205: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route204: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route212: RouteModuleLoader = () => import("@/routes/system.attachments")
const route210: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route209: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route208: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route211: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route213: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route215: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route214: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route216: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route217: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route218: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route225: RouteModuleLoader = () => import("@/routes/system.connectors")
const route224: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route227: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route226: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route229: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route228: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route230: RouteModuleLoader = () => import("@/routes/system.health")
const route232: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route235: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route234: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route233: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route236: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route238: RouteModuleLoader = () => import("@/routes/system.notifications")
const route237: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route239: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route241: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route242: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route245: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route243: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route244: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route249: RouteModuleLoader = () => import("@/routes/system.principals")
const route248: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route247: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route246: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route250: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route252: RouteModuleLoader = () => import("@/routes/system.roles")
const route251: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route254: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route257: RouteModuleLoader = () => import("@/routes/talent.development")
const route256: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route259: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route258: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route261: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route260: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route262: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route263: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route264: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route266: RouteModuleLoader = () => import("@/routes/talent.responses")
const route265: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route268: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route267: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route272: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route271: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route269: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route270: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route274: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route273: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route277: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route276: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route275: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route279: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route278: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route281: RouteModuleLoader = () => import("@/routes/work.projects")
const route280: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route283: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route282: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route285: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route284: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route297: RouteModuleLoader = () => import("@/routes/work.tasks")
const route296: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route286: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route287: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route288: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route289: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route292: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route290: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route291: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route293: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route294: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route295: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/budgets", route2],
  ["POST", "/accounting/budgets", route2],
  ["DELETE", "/accounting/budgets/:budget", route0],
  ["GET", "/accounting/budgets/:budget/variance", route1],
  ["GET", "/accounting/expenses", route3],
  ["POST", "/accounting/expenses", route3],
  ["GET", "/accounting/fixed-assets", route7],
  ["POST", "/accounting/fixed-assets", route7],
  ["GET", "/accounting/fixed-assets/property-tax", route5],
  ["GET", "/accounting/fixed-assets/runs", route6],
  ["POST", "/accounting/fixed-assets/runs", route6],
  ["GET", "/accounting/fixed-assets/:asset/schedule", route4],
  ["GET", "/accounting/invoices", route10],
  ["POST", "/accounting/invoices", route10],
  ["GET", "/accounting/invoices/payments", route8],
  ["POST", "/accounting/invoices/payments", route8],
  ["GET", "/accounting/invoices/receivables", route9],
  ["GET", "/accounting/journals/accounts", route11],
  ["POST", "/accounting/journals/accounts", route11],
  ["GET", "/accounting/journals/entries", route12],
  ["POST", "/accounting/journals/entries", route12],
  ["GET", "/accounting/journals/ledgers", route13],
  ["GET", "/accounting/journals/periods", route14],
  ["POST", "/accounting/journals/periods", route14],
  ["GET", "/accounting/journals/trial-balances", route15],
  ["POST", "/accounting/taxes/calculations", route16],
  ["POST", "/accounting/taxes/deductions", route17],
  ["GET", "/accounting/taxes/profiles", route18],
  ["POST", "/accounting/taxes/profiles", route18],
  ["GET", "/accounting/taxes/rules", route19],
  ["POST", "/app/collections", route24],
  ["POST", "/app/collections/exceptions", route20],
  ["POST", "/app/collections/grants", route21],
  ["POST", "/app/collections/inspect", route22],
  ["POST", "/app/collections/search", route23],
  ["GET", "/asset/bookings", route26],
  ["POST", "/asset/bookings", route26],
  ["DELETE", "/asset/bookings/:booking", route25],
  ["GET", "/asset/equipment", route28],
  ["POST", "/asset/equipment", route28],
  ["DELETE", "/asset/equipment/:equipment", route27],
  ["GET", "/asset/licenses", route32],
  ["POST", "/asset/licenses", route32],
  ["GET", "/asset/licenses/assignments", route31],
  ["POST", "/asset/licenses/assignments", route31],
  ["DELETE", "/asset/licenses/assignments/:assignment", route30],
  ["DELETE", "/asset/licenses/:license", route29],
  ["GET", "/attendance/leave", route33],
  ["POST", "/attendance/leave", route33],
  ["GET", "/attendance/schedules", route34],
  ["POST", "/attendance/schedules", route34],
  ["GET", "/attendance/shifts", route35],
  ["POST", "/attendance/shifts", route35],
  ["GET", "/catalog/offerings", route37],
  ["POST", "/catalog/offerings", route37],
  ["DELETE", "/catalog/offerings/:offering", route36],
  ["GET", "/commerce/activities", route38],
  ["POST", "/commerce/activities", route38],
  ["GET", "/commerce/contracts", route39],
  ["POST", "/commerce/contracts", route39],
  ["GET", "/commerce/opportunities", route40],
  ["POST", "/commerce/opportunities", route40],
  ["GET", "/commerce/orders", route41],
  ["POST", "/commerce/orders", route41],
  ["GET", "/commerce/purchases", route42],
  ["POST", "/commerce/purchases", route42],
  ["GET", "/commerce/quotations", route43],
  ["POST", "/commerce/quotations", route43],
  ["GET", "/commerce/targets", route47],
  ["POST", "/commerce/targets", route47],
  ["GET", "/commerce/targets/probabilities", route45],
  ["POST", "/commerce/targets/probabilities", route45],
  ["GET", "/commerce/targets/snapshots", route46],
  ["POST", "/commerce/targets/snapshots", route46],
  ["GET", "/commerce/targets/:target/outlook", route44],
  ["GET", "/company/account-directory", route48],
  ["GET", "/company/account-employee-links", route49],
  ["POST", "/company/account-employee-links", route49],
  ["GET", "/company/application-requests", route58],
  ["POST", "/company/application-requests", route58],
  ["GET", "/company/application-requests/admin", route55],
  ["GET", "/company/application-requests/inbox", route56],
  ["GET", "/company/application-requests/me", route57],
  ["GET", "/company/application-requests/workflow-repairs", route59],
  ["GET", "/company/application-requests/:applicationRequest", route54],
  ["PUT", "/company/application-requests/:applicationRequest", route54],
  ["DELETE", "/company/application-requests/:applicationRequest", route54],
  ["POST", "/company/application-requests/:applicationRequest/approve", route50],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route51],
  ["POST", "/company/application-requests/:applicationRequest/reject", route52],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route53],
  ["GET", "/company/application-templates", route62],
  ["POST", "/company/application-templates", route62],
  ["GET", "/company/application-templates/:code", route60],
  ["PUT", "/company/application-templates/:code", route60],
  ["DELETE", "/company/application-templates/:code", route60],
  ["GET", "/company/application-templates/:code/workflow", route61],
  ["PUT", "/company/application-templates/:code/workflow", route61],
  ["GET", "/company/approval-delegations", route64],
  ["POST", "/company/approval-delegations", route64],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route63],
  ["GET", "/company/assignment-resource-adoptions", route65],
  ["POST", "/company/assignment-resource-adoptions", route65],
  ["POST", "/company/audit-event-exports", route66],
  ["GET", "/company/audit-events", route68],
  ["GET", "/company/audit-events/:eventId", route67],
  ["POST", "/company/authority-resolutions", route69],
  ["POST", "/company/bootstrap", route70],
  ["GET", "/company/capabilities", route71],
  ["GET", "/company/changes", route72],
  ["GET", "/company/current-profile", route73],
  ["GET", "/company/dashboard", route75],
  ["GET", "/company/dashboard/management", route74],
  ["GET", "/company/definition-resource-adoptions/:commandId", route76],
  ["GET", "/company/definitions", route77],
  ["POST", "/company/definitions", route77],
  ["GET", "/company/employee-directory", route79],
  ["GET", "/company/employee-directory/:code", route78],
  ["PUT", "/company/employee-directory/:code", route78],
  ["GET", "/company/employee-lifecycle/:code/events", route80],
  ["GET", "/company/employee-lifecycle/:code/state", route81],
  ["POST", "/company/employee-registrations", route82],
  ["POST", "/company/employee-resource-adoption-batches", route83],
  ["GET", "/company/employee-resource-adoptions", route84],
  ["POST", "/company/employee-resource-adoptions", route84],
  ["GET", "/company/employees", route85],
  ["POST", "/company/employees", route85],
  ["GET", "/company/employment-start-corrections", route86],
  ["POST", "/company/employment-start-corrections", route86],
  ["GET", "/company/employments", route87],
  ["POST", "/company/employments", route87],
  ["POST", "/company/external-identity-imports", route88],
  ["GET", "/company/features", route89],
  ["GET", "/company/grade-assignment-history", route90],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route92],
  ["GET", "/company/grade-award-archives/:commandId", route91],
  ["GET", "/company/inbox/counts", route93],
  ["GET", "/company/legacy-personnel-action-records", route94],
  ["GET", "/company/my-direct-reports", route95],
  ["GET", "/company/my-organization-units", route96],
  ["GET", "/company/my-profile", route97],
  ["PUT", "/company/my-profile", route97],
  ["POST", "/company/notifications", route98],
  ["GET", "/company/officers", route99],
  ["POST", "/company/officers", route99],
  ["POST", "/company/organization-changes", route100],
  ["GET", "/company/organization-profile", route101],
  ["PUT", "/company/organization-profile", route101],
  ["GET", "/company/organization-resource-adoptions", route102],
  ["POST", "/company/organization-resource-adoptions", route102],
  ["GET", "/company/organization-snapshots", route103],
  ["GET", "/company/organization-tree", route104],
  ["GET", "/company/organization-units", route107],
  ["POST", "/company/organization-units", route107],
  ["GET", "/company/organization-units/:code", route106],
  ["PUT", "/company/organization-units/:code", route106],
  ["DELETE", "/company/organization-units/:code", route106],
  ["GET", "/company/organization-units/:code/members", route105],
  ["GET", "/company/people", route108],
  ["POST", "/company/people", route108],
  ["POST", "/company/personal-data-erasure-requests", route110],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route109],
  ["GET", "/company/personnel-action-events", route111],
  ["POST", "/company/personnel-action-executions", route112],
  ["GET", "/company/personnel-action-requests", route113],
  ["POST", "/company/personnel-action-requests", route113],
  ["GET", "/company/personnel-actions", route114],
  ["GET", "/company/personnel-annotations", route115],
  ["GET", "/company/profile", route116],
  ["POST", "/company/profile", route116],
  ["GET", "/company/reporting-lines/:employeeCode", route117],
  ["GET", "/company/resource-history/:type/:resource", route118],
  ["GET", "/company/responsibility-resource-adoptions", route119],
  ["POST", "/company/responsibility-resource-adoptions", route119],
  ["GET", "/company/workforce-connection-completions", route121],
  ["POST", "/company/workforce-connection-completions", route121],
  ["GET", "/compliance/incident-deadlines", route122],
  ["GET", "/compliance/incidents", route128],
  ["POST", "/compliance/incidents", route128],
  ["GET", "/compliance/incidents/:incident", route127],
  ["GET", "/compliance/incidents/:incident/entries", route123],
  ["POST", "/compliance/incidents/:incident/entries", route123],
  ["POST", "/compliance/incidents/:incident/judgments", route124],
  ["POST", "/compliance/incidents/:incident/reminders", route125],
  ["POST", "/compliance/incidents/:incident/reports", route126],
  ["GET", "/compliance/privacy-notices", route129],
  ["POST", "/compliance/privacy-notices", route129],
  ["GET", "/compliance/privacy-provisions", route130],
  ["POST", "/compliance/privacy-provisions", route130],
  ["GET", "/compliance/privacy-requests", route135],
  ["POST", "/compliance/privacy-requests", route135],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route131],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route131],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route132],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route133],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route134],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route134],
  ["GET", "/compliance/whistleblowing-access-events", route136],
  ["GET", "/compliance/whistleblowing-designations", route137],
  ["POST", "/compliance/whistleblowing-designations", route137],
  ["POST", "/compliance/whistleblowing-entries", route138],
  ["GET", "/compliance/whistleblowing-exclusions", route139],
  ["POST", "/compliance/whistleblowing-exclusions", route139],
  ["POST", "/compliance/whistleblowing-follow-ups", route140],
  ["GET", "/compliance/whistleblowing-handlers", route141],
  ["GET", "/compliance/whistleblowing-notices", route142],
  ["POST", "/compliance/whistleblowing-notices", route142],
  ["GET", "/compliance/whistleblowing-report-contents", route143],
  ["POST", "/compliance/whistleblowing-report-revisions", route144],
  ["GET", "/compliance/whistleblowing-reports", route145],
  ["POST", "/compliance/whistleblowing-submissions", route146],
  ["GET", "/compliance/whistleblowing-summaries", route147],
  ["GET", "/external/affiliations", route150],
  ["POST", "/external/affiliations", route150],
  ["GET", "/external/affiliations/:affiliation/notes", route148],
  ["POST", "/external/affiliations/:affiliation/notes", route148],
  ["GET", "/external/affiliations/:affiliation/roles", route149],
  ["POST", "/external/affiliations/:affiliation/roles", route149],
  ["GET", "/external/contacts", route151],
  ["POST", "/external/contacts", route151],
  ["GET", "/external/counterparties", route152],
  ["POST", "/external/counterparties", route152],
  ["GET", "/external/organizations", route157],
  ["POST", "/external/organizations", route157],
  ["POST", "/external/organizations/registrations", route156],
  ["GET", "/external/organizations/:organization/chart", route153],
  ["GET", "/external/organizations/:organization/departments", route154],
  ["POST", "/external/organizations/:organization/departments", route154],
  ["GET", "/external/organizations/:organization/notes", route155],
  ["POST", "/external/organizations/:organization/notes", route155],
  ["GET", "/external/people", route160],
  ["POST", "/external/people", route160],
  ["POST", "/external/people/registrations", route159],
  ["GET", "/external/people/:person/notes", route158],
  ["POST", "/external/people/:person/notes", route158],
  ["GET", "/goal/objectives", route166],
  ["POST", "/goal/objectives", route166],
  ["GET", "/goal/objectives/indicators", route163],
  ["POST", "/goal/objectives/indicators", route163],
  ["DELETE", "/goal/objectives/indicators/:indicator", route162],
  ["GET", "/goal/objectives/measurements", route165],
  ["POST", "/goal/objectives/measurements", route165],
  ["DELETE", "/goal/objectives/measurements/:measurement", route164],
  ["DELETE", "/goal/objectives/:objective", route161],
  ["GET", "/governance/meetings", route171],
  ["POST", "/governance/meetings", route171],
  ["GET", "/governance/meetings/:meeting", route170],
  ["POST", "/governance/meetings/:meeting/minutes", route167],
  ["POST", "/governance/meetings/:meeting/resolutions", route168],
  ["POST", "/governance/meetings/:meeting/signatures", route169],
  ["GET", "/governance/regulations", route175],
  ["POST", "/governance/regulations", route175],
  ["GET", "/governance/regulations/effective", route174],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route172],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route172],
  ["GET", "/governance/regulations/:regulation/events", route173],
  ["POST", "/governance/regulations/:regulation/events", route173],
  ["GET", "/governance/resolution-articles", route176],
  ["POST", "/governance/resolution-articles", route176],
  ["GET", "/governance/resolution-inspections", route177],
  ["POST", "/governance/resolution-inspections", route177],
  ["GET", "/governance/shareholder-classes", route178],
  ["POST", "/governance/shareholder-classes", route178],
  ["GET", "/governance/shareholder-inspections", route179],
  ["POST", "/governance/shareholder-inspections", route179],
  ["GET", "/governance/shareholder-movements", route180],
  ["POST", "/governance/shareholder-movements", route180],
  ["GET", "/governance/shareholder-register", route181],
  ["GET", "/governance/shareholders", route184],
  ["POST", "/governance/shareholders", route184],
  ["GET", "/governance/shareholders/:shareholder", route183],
  ["POST", "/governance/shareholders/:shareholder/links", route182],
  ["GET", "/governance/written-resolutions", route187],
  ["POST", "/governance/written-resolutions", route187],
  ["GET", "/governance/written-resolutions/:writtenResolution", route186],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route185],
  ["GET", "/knowledge/announcements", route191],
  ["POST", "/knowledge/announcements", route191],
  ["DELETE", "/knowledge/announcements/:announcement", route190],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route188],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route188],
  ["POST", "/knowledge/announcements/:announcement/reminders", route189],
  ["GET", "/knowledge/documents", route193],
  ["POST", "/knowledge/documents", route193],
  ["DELETE", "/knowledge/documents/:document", route192],
  ["GET", "/support/inquiries", route199],
  ["POST", "/support/inquiries", route199],
  ["GET", "/support/inquiries/disclosure", route198],
  ["GET", "/support/inquiries/:inquiry/entries", route194],
  ["POST", "/support/inquiries/:inquiry/entries", route194],
  ["POST", "/support/inquiries/:inquiry/erasure", route195],
  ["GET", "/support/inquiries/:inquiry/harassment", route196],
  ["POST", "/support/inquiries/:inquiry/harassment", route196],
  ["GET", "/support/inquiries/:inquiry/links", route197],
  ["POST", "/support/inquiries/:inquiry/links", route197],
  ["GET", "/system/accounts", route207],
  ["POST", "/system/accounts", route207],
  ["GET", "/system/accounts/:accountId", route206],
  ["PATCH", "/system/accounts/:accountId", route206],
  ["GET", "/system/accounts/:accountId/identities", route201],
  ["POST", "/system/accounts/:accountId/identities", route201],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route200],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route200],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route202],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route203],
  ["GET", "/system/accounts/:accountId/role-bindings", route205],
  ["POST", "/system/accounts/:accountId/role-bindings", route205],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route204],
  ["POST", "/system/attachments", route212],
  ["POST", "/system/attachments/purge-unlinked", route211],
  ["GET", "/system/attachments/:attachmentId", route210],
  ["GET", "/system/attachments/:attachmentId/preservations", route209],
  ["POST", "/system/attachments/:attachmentId/preservations", route209],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route208],
  ["GET", "/system/audit-disclosure-policies", route213],
  ["POST", "/system/audit-disclosure-policies", route213],
  ["GET", "/system/audit-events", route215],
  ["GET", "/system/audit-events/:eventId", route214],
  ["POST", "/system/auth/password/reset", route216],
  ["PATCH", "/system/auth/password/reset", route216],
  ["GET", "/system/batch-jobs", route217],
  ["POST", "/system/bootstrap", route218],
  ["GET", "/system/connectors", route225],
  ["POST", "/system/connectors", route225],
  ["PATCH", "/system/connectors/:connectorId", route224],
  ["GET", "/system/dead-letters", route227],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route226],
  ["GET", "/system/deliveries", route229],
  ["POST", "/system/deliveries", route229],
  ["PATCH", "/system/deliveries/:deliveryId", route228],
  ["GET", "/system/health", route230],
  ["PATCH", "/system/inbox-messages/:messageId", route232],
  ["GET", "/system/integration-exchanges", route235],
  ["POST", "/system/integration-exchanges", route235],
  ["GET", "/system/integration-exchanges/:exchangeId", route234],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route234],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route233],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route233],
  ["POST", "/system/machine-sessions", route236],
  ["GET", "/system/notifications", route238],
  ["POST", "/system/notifications", route238],
  ["PATCH", "/system/notifications", route238],
  ["GET", "/system/notifications/unread-count", route239],
  ["GET", "/system/notifications/:notification", route237],
  ["PATCH", "/system/notifications/:notification", route237],
  ["DELETE", "/system/notifications/:notification", route237],
  ["POST", "/system/passkey-recoveries", route241],
  ["GET", "/system/permission-definitions", route242],
  ["GET", "/system/preserved-records", route245],
  ["GET", "/system/preserved-records/:recordId/content", route243],
  ["GET", "/system/preserved-records/:recordId/dossier", route244],
  ["GET", "/system/principals", route249],
  ["POST", "/system/principals", route249],
  ["GET", "/system/principals/:principalId", route248],
  ["PATCH", "/system/principals/:principalId", route248],
  ["GET", "/system/principals/:principalId/machine-credentials", route247],
  ["POST", "/system/principals/:principalId/machine-credentials", route247],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route246],
  ["GET", "/system/proposals/:number/versions/:version", route250],
  ["GET", "/system/roles", route252],
  ["POST", "/system/roles", route252],
  ["GET", "/system/roles/:roleId", route251],
  ["PATCH", "/system/roles/:roleId", route251],
  ["DELETE", "/system/roles/:roleId", route251],
  ["POST", "/system/step-up-grants", route254],
  ["GET", "/talent/development", route257],
  ["POST", "/talent/development", route257],
  ["DELETE", "/talent/development/:development", route256],
  ["GET", "/talent/meetings", route259],
  ["POST", "/talent/meetings", route259],
  ["DELETE", "/talent/meetings/:meeting", route258],
  ["GET", "/talent/recognition", route261],
  ["POST", "/talent/recognition", route261],
  ["DELETE", "/talent/recognition/:recognition", route260],
  ["GET", "/talent/recruitments/applications", route262],
  ["POST", "/talent/recruitments/applications", route262],
  ["GET", "/talent/recruitments/erasures", route263],
  ["POST", "/talent/recruitments/erasures", route263],
  ["GET", "/talent/recruitments/postings", route264],
  ["POST", "/talent/recruitments/postings", route264],
  ["GET", "/talent/responses", route266],
  ["POST", "/talent/responses", route266],
  ["DELETE", "/talent/responses/:response", route265],
  ["GET", "/talent/reviews/cycles", route268],
  ["POST", "/talent/reviews/cycles", route268],
  ["GET", "/talent/reviews/cycles/:cycle", route267],
  ["GET", "/talent/reviews/sheets", route272],
  ["POST", "/talent/reviews/sheets", route272],
  ["GET", "/talent/reviews/sheets/:sheet", route271],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route269],
  ["GET", "/talent/reviews/sheets/:sheet/history", route270],
  ["GET", "/talent/surveys", route274],
  ["POST", "/talent/surveys", route274],
  ["DELETE", "/talent/surveys/:survey", route273],
  ["GET", "/work/plans/phases", route277],
  ["POST", "/work/plans/phases", route277],
  ["DELETE", "/work/plans/phases/:phase", route276],
  ["GET", "/work/plans/phases/:phase/impact", route275],
  ["GET", "/work/plans/reports", route279],
  ["POST", "/work/plans/reports", route279],
  ["DELETE", "/work/plans/reports/:report", route278],
  ["GET", "/work/projects", route281],
  ["POST", "/work/projects", route281],
  ["DELETE", "/work/projects/:record", route280],
  ["GET", "/work/routines/definitions", route283],
  ["POST", "/work/routines/definitions", route283],
  ["DELETE", "/work/routines/definitions/:slug", route282],
  ["GET", "/work/routines/runs", route285],
  ["POST", "/work/routines/runs", route285],
  ["DELETE", "/work/routines/runs/:run", route284],
  ["GET", "/work/tasks", route297],
  ["POST", "/work/tasks", route297],
  ["GET", "/work/tasks/:task", route296],
  ["DELETE", "/work/tasks/:task", route296],
  ["POST", "/work/tasks/:task/accept", route286],
  ["POST", "/work/tasks/:task/approve", route287],
  ["POST", "/work/tasks/:task/cancel", route288],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route289],
  ["POST", "/work/tasks/:task/handovers", route292],
  ["POST", "/work/tasks/:task/handovers/accept", route290],
  ["POST", "/work/tasks/:task/handovers/decline", route291],
  ["GET", "/work/tasks/:task/history", route293],
  ["POST", "/work/tasks/:task/results", route294],
  ["POST", "/work/tasks/:task/return", route295],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
