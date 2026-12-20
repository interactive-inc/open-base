// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

const route1: RouteModuleLoader = () => import("@/routes/accounting.budgets")
const route0: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget.variance")
const route2: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route6: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets")
const route3: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.$asset.schedule")
const route4: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.property-tax")
const route5: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.runs")
const route9: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route7: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route8: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route10: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route11: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route12: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route13: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route14: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route15: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route16: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route17: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route18: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route23: RouteModuleLoader = () => import("@/routes/app.collections")
const route19: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route20: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route21: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route22: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route25: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route24: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route27: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route26: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route31: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route28: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route30: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route29: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route32: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route33: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route34: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route36: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route35: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route37: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route38: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route39: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route40: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route41: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route42: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route46: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route43: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route44: RouteModuleLoader = () => import("@/routes/commerce.targets.probabilities")
const route45: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route47: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route48: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route57: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route53: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route49: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route50: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route51: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route52: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route54: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route55: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route56: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route58: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route61: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route59: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route60: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route63: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route62: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route64: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route65: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route67: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route66: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route68: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route69: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route70: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route71: RouteModuleLoader = () => import("@/routes/company.changes")
const route72: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route74: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route73: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route75: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route76: RouteModuleLoader = () => import("@/routes/company.definitions")
const route78: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route77: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route79: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route80: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route81: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route82: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route83: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route84: RouteModuleLoader = () => import("@/routes/company.employees")
const route85: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route86: RouteModuleLoader = () => import("@/routes/company.employments")
const route87: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route88: RouteModuleLoader = () => import("@/routes/company.features")
const route89: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route90: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route91: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route92: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route93: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route94: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route95: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route96: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route97: RouteModuleLoader = () => import("@/routes/company.notifications")
const route98: RouteModuleLoader = () => import("@/routes/company.officers")
const route99: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route100: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route101: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route102: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route103: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route106: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route105: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route104: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route107: RouteModuleLoader = () => import("@/routes/company.people")
const route109: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route108: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route110: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route111: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route112: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route113: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route114: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route115: RouteModuleLoader = () => import("@/routes/company.profile")
const route116: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route117: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route118: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route120: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route121: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route127: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route126: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route122: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route123: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route124: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route125: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route128: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route129: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route134: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route130: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route131: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route132: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route133: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route135: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route136: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route137: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route138: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route139: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route140: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route141: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route142: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route143: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route144: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route145: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route146: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route149: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route147: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route148: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route150: RouteModuleLoader = () => import("@/routes/external.contacts")
const route151: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route156: RouteModuleLoader = () => import("@/routes/external.organizations")
const route152: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route153: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route154: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route155: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route159: RouteModuleLoader = () => import("@/routes/external.people")
const route157: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route158: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route165: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route160: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route162: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route161: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route164: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route163: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route170: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route169: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route166: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route167: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route168: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route174: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route171: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route172: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route173: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route175: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route176: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route177: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route178: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route179: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route180: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route183: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route182: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route181: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route186: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route185: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route184: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route190: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route189: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route187: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route188: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route191: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route197: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route192: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route193: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route194: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route195: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route196: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route205: RouteModuleLoader = () => import("@/routes/system.accounts")
const route204: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route199: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route198: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route200: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route201: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route203: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route202: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route210: RouteModuleLoader = () => import("@/routes/system.attachments")
const route208: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route207: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route206: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route209: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route211: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route213: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route212: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route214: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route215: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route216: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route223: RouteModuleLoader = () => import("@/routes/system.connectors")
const route222: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route225: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route224: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route227: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route226: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route228: RouteModuleLoader = () => import("@/routes/system.health")
const route230: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route233: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route232: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route231: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route234: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route236: RouteModuleLoader = () => import("@/routes/system.notifications")
const route235: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route237: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route239: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route240: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route243: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route241: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route242: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route247: RouteModuleLoader = () => import("@/routes/system.principals")
const route246: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route245: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route244: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route248: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route250: RouteModuleLoader = () => import("@/routes/system.roles")
const route249: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route252: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route255: RouteModuleLoader = () => import("@/routes/talent.development")
const route254: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route256: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route258: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route257: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route259: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route260: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route261: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route262: RouteModuleLoader = () => import("@/routes/talent.responses")
const route264: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route263: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route268: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route267: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route265: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route266: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route269: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route272: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route271: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route270: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route274: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route273: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route275: RouteModuleLoader = () => import("@/routes/work.projects")
const route277: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route276: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route279: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route278: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route291: RouteModuleLoader = () => import("@/routes/work.tasks")
const route290: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route280: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route281: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route282: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route283: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route286: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route284: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route285: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route287: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route288: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route289: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/budgets", route1],
  ["POST", "/accounting/budgets", route1],
  ["GET", "/accounting/budgets/:budget/variance", route0],
  ["GET", "/accounting/expenses", route2],
  ["POST", "/accounting/expenses", route2],
  ["GET", "/accounting/fixed-assets", route6],
  ["POST", "/accounting/fixed-assets", route6],
  ["GET", "/accounting/fixed-assets/property-tax", route4],
  ["GET", "/accounting/fixed-assets/runs", route5],
  ["POST", "/accounting/fixed-assets/runs", route5],
  ["GET", "/accounting/fixed-assets/:asset/schedule", route3],
  ["GET", "/accounting/invoices", route9],
  ["POST", "/accounting/invoices", route9],
  ["GET", "/accounting/invoices/payments", route7],
  ["POST", "/accounting/invoices/payments", route7],
  ["GET", "/accounting/invoices/receivables", route8],
  ["GET", "/accounting/journals/accounts", route10],
  ["POST", "/accounting/journals/accounts", route10],
  ["GET", "/accounting/journals/entries", route11],
  ["POST", "/accounting/journals/entries", route11],
  ["GET", "/accounting/journals/ledgers", route12],
  ["GET", "/accounting/journals/periods", route13],
  ["POST", "/accounting/journals/periods", route13],
  ["GET", "/accounting/journals/trial-balances", route14],
  ["POST", "/accounting/taxes/calculations", route15],
  ["POST", "/accounting/taxes/deductions", route16],
  ["GET", "/accounting/taxes/profiles", route17],
  ["POST", "/accounting/taxes/profiles", route17],
  ["GET", "/accounting/taxes/rules", route18],
  ["POST", "/app/collections", route23],
  ["POST", "/app/collections/exceptions", route19],
  ["POST", "/app/collections/grants", route20],
  ["POST", "/app/collections/inspect", route21],
  ["POST", "/app/collections/search", route22],
  ["GET", "/asset/bookings", route25],
  ["POST", "/asset/bookings", route25],
  ["DELETE", "/asset/bookings/:booking", route24],
  ["GET", "/asset/equipment", route27],
  ["POST", "/asset/equipment", route27],
  ["DELETE", "/asset/equipment/:equipment", route26],
  ["GET", "/asset/licenses", route31],
  ["POST", "/asset/licenses", route31],
  ["GET", "/asset/licenses/assignments", route30],
  ["POST", "/asset/licenses/assignments", route30],
  ["DELETE", "/asset/licenses/assignments/:assignment", route29],
  ["DELETE", "/asset/licenses/:license", route28],
  ["GET", "/attendance/leave", route32],
  ["POST", "/attendance/leave", route32],
  ["GET", "/attendance/schedules", route33],
  ["POST", "/attendance/schedules", route33],
  ["GET", "/attendance/shifts", route34],
  ["POST", "/attendance/shifts", route34],
  ["GET", "/catalog/offerings", route36],
  ["POST", "/catalog/offerings", route36],
  ["DELETE", "/catalog/offerings/:offering", route35],
  ["GET", "/commerce/activities", route37],
  ["POST", "/commerce/activities", route37],
  ["GET", "/commerce/contracts", route38],
  ["POST", "/commerce/contracts", route38],
  ["GET", "/commerce/opportunities", route39],
  ["POST", "/commerce/opportunities", route39],
  ["GET", "/commerce/orders", route40],
  ["POST", "/commerce/orders", route40],
  ["GET", "/commerce/purchases", route41],
  ["POST", "/commerce/purchases", route41],
  ["GET", "/commerce/quotations", route42],
  ["POST", "/commerce/quotations", route42],
  ["GET", "/commerce/targets", route46],
  ["POST", "/commerce/targets", route46],
  ["GET", "/commerce/targets/probabilities", route44],
  ["POST", "/commerce/targets/probabilities", route44],
  ["GET", "/commerce/targets/snapshots", route45],
  ["POST", "/commerce/targets/snapshots", route45],
  ["GET", "/commerce/targets/:target/outlook", route43],
  ["GET", "/company/account-directory", route47],
  ["GET", "/company/account-employee-links", route48],
  ["POST", "/company/account-employee-links", route48],
  ["GET", "/company/application-requests", route57],
  ["POST", "/company/application-requests", route57],
  ["GET", "/company/application-requests/admin", route54],
  ["GET", "/company/application-requests/inbox", route55],
  ["GET", "/company/application-requests/me", route56],
  ["GET", "/company/application-requests/workflow-repairs", route58],
  ["GET", "/company/application-requests/:applicationRequest", route53],
  ["PUT", "/company/application-requests/:applicationRequest", route53],
  ["DELETE", "/company/application-requests/:applicationRequest", route53],
  ["POST", "/company/application-requests/:applicationRequest/approve", route49],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route50],
  ["POST", "/company/application-requests/:applicationRequest/reject", route51],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route52],
  ["GET", "/company/application-templates", route61],
  ["POST", "/company/application-templates", route61],
  ["GET", "/company/application-templates/:code", route59],
  ["PUT", "/company/application-templates/:code", route59],
  ["DELETE", "/company/application-templates/:code", route59],
  ["GET", "/company/application-templates/:code/workflow", route60],
  ["PUT", "/company/application-templates/:code/workflow", route60],
  ["GET", "/company/approval-delegations", route63],
  ["POST", "/company/approval-delegations", route63],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route62],
  ["GET", "/company/assignment-resource-adoptions", route64],
  ["POST", "/company/assignment-resource-adoptions", route64],
  ["POST", "/company/audit-event-exports", route65],
  ["GET", "/company/audit-events", route67],
  ["GET", "/company/audit-events/:eventId", route66],
  ["POST", "/company/authority-resolutions", route68],
  ["POST", "/company/bootstrap", route69],
  ["GET", "/company/capabilities", route70],
  ["GET", "/company/changes", route71],
  ["GET", "/company/current-profile", route72],
  ["GET", "/company/dashboard", route74],
  ["GET", "/company/dashboard/management", route73],
  ["GET", "/company/definition-resource-adoptions/:commandId", route75],
  ["GET", "/company/definitions", route76],
  ["POST", "/company/definitions", route76],
  ["GET", "/company/employee-directory", route78],
  ["GET", "/company/employee-directory/:code", route77],
  ["PUT", "/company/employee-directory/:code", route77],
  ["GET", "/company/employee-lifecycle/:code/events", route79],
  ["GET", "/company/employee-lifecycle/:code/state", route80],
  ["POST", "/company/employee-registrations", route81],
  ["POST", "/company/employee-resource-adoption-batches", route82],
  ["GET", "/company/employee-resource-adoptions", route83],
  ["POST", "/company/employee-resource-adoptions", route83],
  ["GET", "/company/employees", route84],
  ["POST", "/company/employees", route84],
  ["GET", "/company/employment-start-corrections", route85],
  ["POST", "/company/employment-start-corrections", route85],
  ["GET", "/company/employments", route86],
  ["POST", "/company/employments", route86],
  ["POST", "/company/external-identity-imports", route87],
  ["GET", "/company/features", route88],
  ["GET", "/company/grade-assignment-history", route89],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route91],
  ["GET", "/company/grade-award-archives/:commandId", route90],
  ["GET", "/company/inbox/counts", route92],
  ["GET", "/company/legacy-personnel-action-records", route93],
  ["GET", "/company/my-direct-reports", route94],
  ["GET", "/company/my-organization-units", route95],
  ["GET", "/company/my-profile", route96],
  ["PUT", "/company/my-profile", route96],
  ["POST", "/company/notifications", route97],
  ["GET", "/company/officers", route98],
  ["POST", "/company/officers", route98],
  ["POST", "/company/organization-changes", route99],
  ["GET", "/company/organization-profile", route100],
  ["PUT", "/company/organization-profile", route100],
  ["GET", "/company/organization-resource-adoptions", route101],
  ["POST", "/company/organization-resource-adoptions", route101],
  ["GET", "/company/organization-snapshots", route102],
  ["GET", "/company/organization-tree", route103],
  ["GET", "/company/organization-units", route106],
  ["POST", "/company/organization-units", route106],
  ["GET", "/company/organization-units/:code", route105],
  ["PUT", "/company/organization-units/:code", route105],
  ["DELETE", "/company/organization-units/:code", route105],
  ["GET", "/company/organization-units/:code/members", route104],
  ["GET", "/company/people", route107],
  ["POST", "/company/people", route107],
  ["POST", "/company/personal-data-erasure-requests", route109],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route108],
  ["GET", "/company/personnel-action-events", route110],
  ["POST", "/company/personnel-action-executions", route111],
  ["GET", "/company/personnel-action-requests", route112],
  ["POST", "/company/personnel-action-requests", route112],
  ["GET", "/company/personnel-actions", route113],
  ["GET", "/company/personnel-annotations", route114],
  ["GET", "/company/profile", route115],
  ["POST", "/company/profile", route115],
  ["GET", "/company/reporting-lines/:employeeCode", route116],
  ["GET", "/company/resource-history/:type/:resource", route117],
  ["GET", "/company/responsibility-resource-adoptions", route118],
  ["POST", "/company/responsibility-resource-adoptions", route118],
  ["GET", "/company/workforce-connection-completions", route120],
  ["POST", "/company/workforce-connection-completions", route120],
  ["GET", "/compliance/incident-deadlines", route121],
  ["GET", "/compliance/incidents", route127],
  ["POST", "/compliance/incidents", route127],
  ["GET", "/compliance/incidents/:incident", route126],
  ["GET", "/compliance/incidents/:incident/entries", route122],
  ["POST", "/compliance/incidents/:incident/entries", route122],
  ["POST", "/compliance/incidents/:incident/judgments", route123],
  ["POST", "/compliance/incidents/:incident/reminders", route124],
  ["POST", "/compliance/incidents/:incident/reports", route125],
  ["GET", "/compliance/privacy-notices", route128],
  ["POST", "/compliance/privacy-notices", route128],
  ["GET", "/compliance/privacy-provisions", route129],
  ["POST", "/compliance/privacy-provisions", route129],
  ["GET", "/compliance/privacy-requests", route134],
  ["POST", "/compliance/privacy-requests", route134],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route130],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route130],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route131],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route132],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route133],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route133],
  ["GET", "/compliance/whistleblowing-access-events", route135],
  ["GET", "/compliance/whistleblowing-designations", route136],
  ["POST", "/compliance/whistleblowing-designations", route136],
  ["POST", "/compliance/whistleblowing-entries", route137],
  ["GET", "/compliance/whistleblowing-exclusions", route138],
  ["POST", "/compliance/whistleblowing-exclusions", route138],
  ["POST", "/compliance/whistleblowing-follow-ups", route139],
  ["GET", "/compliance/whistleblowing-handlers", route140],
  ["GET", "/compliance/whistleblowing-notices", route141],
  ["POST", "/compliance/whistleblowing-notices", route141],
  ["GET", "/compliance/whistleblowing-report-contents", route142],
  ["POST", "/compliance/whistleblowing-report-revisions", route143],
  ["GET", "/compliance/whistleblowing-reports", route144],
  ["POST", "/compliance/whistleblowing-submissions", route145],
  ["GET", "/compliance/whistleblowing-summaries", route146],
  ["GET", "/external/affiliations", route149],
  ["POST", "/external/affiliations", route149],
  ["GET", "/external/affiliations/:affiliation/notes", route147],
  ["POST", "/external/affiliations/:affiliation/notes", route147],
  ["GET", "/external/affiliations/:affiliation/roles", route148],
  ["POST", "/external/affiliations/:affiliation/roles", route148],
  ["GET", "/external/contacts", route150],
  ["POST", "/external/contacts", route150],
  ["GET", "/external/counterparties", route151],
  ["POST", "/external/counterparties", route151],
  ["GET", "/external/organizations", route156],
  ["POST", "/external/organizations", route156],
  ["POST", "/external/organizations/registrations", route155],
  ["GET", "/external/organizations/:organization/chart", route152],
  ["GET", "/external/organizations/:organization/departments", route153],
  ["POST", "/external/organizations/:organization/departments", route153],
  ["GET", "/external/organizations/:organization/notes", route154],
  ["POST", "/external/organizations/:organization/notes", route154],
  ["GET", "/external/people", route159],
  ["POST", "/external/people", route159],
  ["POST", "/external/people/registrations", route158],
  ["GET", "/external/people/:person/notes", route157],
  ["POST", "/external/people/:person/notes", route157],
  ["GET", "/goal/objectives", route165],
  ["POST", "/goal/objectives", route165],
  ["GET", "/goal/objectives/indicators", route162],
  ["POST", "/goal/objectives/indicators", route162],
  ["DELETE", "/goal/objectives/indicators/:indicator", route161],
  ["GET", "/goal/objectives/measurements", route164],
  ["POST", "/goal/objectives/measurements", route164],
  ["DELETE", "/goal/objectives/measurements/:measurement", route163],
  ["DELETE", "/goal/objectives/:objective", route160],
  ["GET", "/governance/meetings", route170],
  ["POST", "/governance/meetings", route170],
  ["GET", "/governance/meetings/:meeting", route169],
  ["POST", "/governance/meetings/:meeting/minutes", route166],
  ["POST", "/governance/meetings/:meeting/resolutions", route167],
  ["POST", "/governance/meetings/:meeting/signatures", route168],
  ["GET", "/governance/regulations", route174],
  ["POST", "/governance/regulations", route174],
  ["GET", "/governance/regulations/effective", route173],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route171],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route171],
  ["GET", "/governance/regulations/:regulation/events", route172],
  ["POST", "/governance/regulations/:regulation/events", route172],
  ["GET", "/governance/resolution-articles", route175],
  ["POST", "/governance/resolution-articles", route175],
  ["GET", "/governance/resolution-inspections", route176],
  ["POST", "/governance/resolution-inspections", route176],
  ["GET", "/governance/shareholder-classes", route177],
  ["POST", "/governance/shareholder-classes", route177],
  ["GET", "/governance/shareholder-inspections", route178],
  ["POST", "/governance/shareholder-inspections", route178],
  ["GET", "/governance/shareholder-movements", route179],
  ["POST", "/governance/shareholder-movements", route179],
  ["GET", "/governance/shareholder-register", route180],
  ["GET", "/governance/shareholders", route183],
  ["POST", "/governance/shareholders", route183],
  ["GET", "/governance/shareholders/:shareholder", route182],
  ["POST", "/governance/shareholders/:shareholder/links", route181],
  ["GET", "/governance/written-resolutions", route186],
  ["POST", "/governance/written-resolutions", route186],
  ["GET", "/governance/written-resolutions/:writtenResolution", route185],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route184],
  ["GET", "/knowledge/announcements", route190],
  ["POST", "/knowledge/announcements", route190],
  ["DELETE", "/knowledge/announcements/:announcement", route189],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route187],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route187],
  ["POST", "/knowledge/announcements/:announcement/reminders", route188],
  ["GET", "/knowledge/documents", route191],
  ["POST", "/knowledge/documents", route191],
  ["GET", "/support/inquiries", route197],
  ["POST", "/support/inquiries", route197],
  ["GET", "/support/inquiries/disclosure", route196],
  ["GET", "/support/inquiries/:inquiry/entries", route192],
  ["POST", "/support/inquiries/:inquiry/entries", route192],
  ["POST", "/support/inquiries/:inquiry/erasure", route193],
  ["GET", "/support/inquiries/:inquiry/harassment", route194],
  ["POST", "/support/inquiries/:inquiry/harassment", route194],
  ["GET", "/support/inquiries/:inquiry/links", route195],
  ["POST", "/support/inquiries/:inquiry/links", route195],
  ["GET", "/system/accounts", route205],
  ["POST", "/system/accounts", route205],
  ["GET", "/system/accounts/:accountId", route204],
  ["PATCH", "/system/accounts/:accountId", route204],
  ["GET", "/system/accounts/:accountId/identities", route199],
  ["POST", "/system/accounts/:accountId/identities", route199],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route198],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route198],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route200],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route201],
  ["GET", "/system/accounts/:accountId/role-bindings", route203],
  ["POST", "/system/accounts/:accountId/role-bindings", route203],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route202],
  ["POST", "/system/attachments", route210],
  ["POST", "/system/attachments/purge-unlinked", route209],
  ["GET", "/system/attachments/:attachmentId", route208],
  ["GET", "/system/attachments/:attachmentId/preservations", route207],
  ["POST", "/system/attachments/:attachmentId/preservations", route207],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route206],
  ["GET", "/system/audit-disclosure-policies", route211],
  ["POST", "/system/audit-disclosure-policies", route211],
  ["GET", "/system/audit-events", route213],
  ["GET", "/system/audit-events/:eventId", route212],
  ["POST", "/system/auth/password/reset", route214],
  ["PATCH", "/system/auth/password/reset", route214],
  ["GET", "/system/batch-jobs", route215],
  ["POST", "/system/bootstrap", route216],
  ["GET", "/system/connectors", route223],
  ["POST", "/system/connectors", route223],
  ["PATCH", "/system/connectors/:connectorId", route222],
  ["GET", "/system/dead-letters", route225],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route224],
  ["GET", "/system/deliveries", route227],
  ["POST", "/system/deliveries", route227],
  ["PATCH", "/system/deliveries/:deliveryId", route226],
  ["GET", "/system/health", route228],
  ["PATCH", "/system/inbox-messages/:messageId", route230],
  ["GET", "/system/integration-exchanges", route233],
  ["POST", "/system/integration-exchanges", route233],
  ["GET", "/system/integration-exchanges/:exchangeId", route232],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route232],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route231],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route231],
  ["POST", "/system/machine-sessions", route234],
  ["GET", "/system/notifications", route236],
  ["POST", "/system/notifications", route236],
  ["PATCH", "/system/notifications", route236],
  ["GET", "/system/notifications/unread-count", route237],
  ["GET", "/system/notifications/:notification", route235],
  ["PATCH", "/system/notifications/:notification", route235],
  ["DELETE", "/system/notifications/:notification", route235],
  ["POST", "/system/passkey-recoveries", route239],
  ["GET", "/system/permission-definitions", route240],
  ["GET", "/system/preserved-records", route243],
  ["GET", "/system/preserved-records/:recordId/content", route241],
  ["GET", "/system/preserved-records/:recordId/dossier", route242],
  ["GET", "/system/principals", route247],
  ["POST", "/system/principals", route247],
  ["GET", "/system/principals/:principalId", route246],
  ["PATCH", "/system/principals/:principalId", route246],
  ["GET", "/system/principals/:principalId/machine-credentials", route245],
  ["POST", "/system/principals/:principalId/machine-credentials", route245],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route244],
  ["GET", "/system/proposals/:number/versions/:version", route248],
  ["GET", "/system/roles", route250],
  ["POST", "/system/roles", route250],
  ["GET", "/system/roles/:roleId", route249],
  ["PATCH", "/system/roles/:roleId", route249],
  ["DELETE", "/system/roles/:roleId", route249],
  ["POST", "/system/step-up-grants", route252],
  ["GET", "/talent/development", route255],
  ["POST", "/talent/development", route255],
  ["DELETE", "/talent/development/:development", route254],
  ["GET", "/talent/meetings", route256],
  ["POST", "/talent/meetings", route256],
  ["GET", "/talent/recognition", route258],
  ["POST", "/talent/recognition", route258],
  ["DELETE", "/talent/recognition/:recognition", route257],
  ["GET", "/talent/recruitments/applications", route259],
  ["POST", "/talent/recruitments/applications", route259],
  ["GET", "/talent/recruitments/erasures", route260],
  ["POST", "/talent/recruitments/erasures", route260],
  ["GET", "/talent/recruitments/postings", route261],
  ["POST", "/talent/recruitments/postings", route261],
  ["GET", "/talent/responses", route262],
  ["POST", "/talent/responses", route262],
  ["GET", "/talent/reviews/cycles", route264],
  ["POST", "/talent/reviews/cycles", route264],
  ["GET", "/talent/reviews/cycles/:cycle", route263],
  ["GET", "/talent/reviews/sheets", route268],
  ["POST", "/talent/reviews/sheets", route268],
  ["GET", "/talent/reviews/sheets/:sheet", route267],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route265],
  ["GET", "/talent/reviews/sheets/:sheet/history", route266],
  ["GET", "/talent/surveys", route269],
  ["POST", "/talent/surveys", route269],
  ["GET", "/work/plans/phases", route272],
  ["POST", "/work/plans/phases", route272],
  ["DELETE", "/work/plans/phases/:phase", route271],
  ["GET", "/work/plans/phases/:phase/impact", route270],
  ["GET", "/work/plans/reports", route274],
  ["POST", "/work/plans/reports", route274],
  ["DELETE", "/work/plans/reports/:report", route273],
  ["GET", "/work/projects", route275],
  ["POST", "/work/projects", route275],
  ["GET", "/work/routines/definitions", route277],
  ["POST", "/work/routines/definitions", route277],
  ["DELETE", "/work/routines/definitions/:slug", route276],
  ["GET", "/work/routines/runs", route279],
  ["POST", "/work/routines/runs", route279],
  ["DELETE", "/work/routines/runs/:run", route278],
  ["GET", "/work/tasks", route291],
  ["POST", "/work/tasks", route291],
  ["GET", "/work/tasks/:task", route290],
  ["POST", "/work/tasks/:task/accept", route280],
  ["POST", "/work/tasks/:task/approve", route281],
  ["POST", "/work/tasks/:task/cancel", route282],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route283],
  ["POST", "/work/tasks/:task/handovers", route286],
  ["POST", "/work/tasks/:task/handovers/accept", route284],
  ["POST", "/work/tasks/:task/handovers/decline", route285],
  ["GET", "/work/tasks/:task/history", route287],
  ["POST", "/work/tasks/:task/results", route288],
  ["POST", "/work/tasks/:task/return", route289],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
