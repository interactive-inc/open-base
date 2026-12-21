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
const route39: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route38: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route40: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route42: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route41: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route43: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route44: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route45: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route52: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route47: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route46: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route49: RouteModuleLoader = () => import("@/routes/commerce.targets.probabilities")
const route48: RouteModuleLoader = () =>
  import("@/routes/commerce.targets.probabilities.$probability")
const route51: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route50: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route53: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route54: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route63: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route59: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route55: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route56: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route57: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route58: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route60: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route61: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route62: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route64: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route67: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route65: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route66: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route69: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route68: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route70: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route71: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route73: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route72: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route74: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route75: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route76: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route77: RouteModuleLoader = () => import("@/routes/company.changes")
const route78: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route80: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route79: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route81: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route82: RouteModuleLoader = () => import("@/routes/company.definitions")
const route84: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route83: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route85: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route86: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route87: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route88: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route89: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route90: RouteModuleLoader = () => import("@/routes/company.employees")
const route91: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route92: RouteModuleLoader = () => import("@/routes/company.employments")
const route93: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route94: RouteModuleLoader = () => import("@/routes/company.features")
const route95: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route96: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route97: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route98: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route99: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route100: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route101: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route102: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route103: RouteModuleLoader = () => import("@/routes/company.notifications")
const route104: RouteModuleLoader = () => import("@/routes/company.officers")
const route105: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route106: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route107: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route108: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route109: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route112: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route111: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route110: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route113: RouteModuleLoader = () => import("@/routes/company.people")
const route115: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route114: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route116: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route117: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route118: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route119: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route120: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route121: RouteModuleLoader = () => import("@/routes/company.profile")
const route122: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route123: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route124: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route126: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route127: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route133: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route132: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route128: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route129: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route130: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route131: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route134: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route135: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route140: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route136: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route137: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route138: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route139: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route141: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route142: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route143: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route144: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route145: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route146: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route147: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route148: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route149: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route150: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route151: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route152: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route158: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route157: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route154: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route153: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route156: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route155: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route160: RouteModuleLoader = () => import("@/routes/external.contacts")
const route159: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route162: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route161: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route170: RouteModuleLoader = () => import("@/routes/external.organizations")
const route168: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route163: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route165: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route164: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route167: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route166: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route169: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route175: RouteModuleLoader = () => import("@/routes/external.people")
const route173: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route172: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route171: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route174: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route181: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route176: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route178: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route177: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route180: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route179: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route186: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route185: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route182: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route183: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route184: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route190: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route187: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route188: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route189: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route191: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route192: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route193: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route194: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route195: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route196: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route199: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route198: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route197: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route202: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route201: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route200: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route206: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route205: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route203: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route204: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route208: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route207: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route214: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route209: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route210: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route211: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route212: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route213: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route222: RouteModuleLoader = () => import("@/routes/system.accounts")
const route221: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route216: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route215: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route217: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route218: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route220: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route219: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route227: RouteModuleLoader = () => import("@/routes/system.attachments")
const route225: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route224: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route223: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route226: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route228: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route230: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route229: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route231: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route232: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route233: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route240: RouteModuleLoader = () => import("@/routes/system.connectors")
const route239: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route242: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route241: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route244: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route243: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route245: RouteModuleLoader = () => import("@/routes/system.health")
const route247: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route250: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route249: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route248: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route251: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route253: RouteModuleLoader = () => import("@/routes/system.notifications")
const route252: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route254: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route256: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route257: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route260: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route258: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route259: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route264: RouteModuleLoader = () => import("@/routes/system.principals")
const route263: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route262: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route261: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route265: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route267: RouteModuleLoader = () => import("@/routes/system.roles")
const route266: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route269: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route272: RouteModuleLoader = () => import("@/routes/talent.development")
const route271: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route274: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route273: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route276: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route275: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route277: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route278: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route279: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route281: RouteModuleLoader = () => import("@/routes/talent.responses")
const route280: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route283: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route282: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route287: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route286: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route284: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route285: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route289: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route288: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route292: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route291: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route290: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route294: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route293: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route296: RouteModuleLoader = () => import("@/routes/work.projects")
const route295: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route299: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route298: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route297: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route301: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route300: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route313: RouteModuleLoader = () => import("@/routes/work.tasks")
const route312: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route302: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route303: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route304: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route305: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route308: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route306: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route307: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route309: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route310: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route311: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/commerce/activities", route39],
  ["POST", "/commerce/activities", route39],
  ["DELETE", "/commerce/activities/:activity", route38],
  ["GET", "/commerce/contracts", route40],
  ["POST", "/commerce/contracts", route40],
  ["GET", "/commerce/opportunities", route42],
  ["POST", "/commerce/opportunities", route42],
  ["DELETE", "/commerce/opportunities/:opportunity", route41],
  ["GET", "/commerce/orders", route43],
  ["POST", "/commerce/orders", route43],
  ["GET", "/commerce/purchases", route44],
  ["POST", "/commerce/purchases", route44],
  ["GET", "/commerce/quotations", route45],
  ["POST", "/commerce/quotations", route45],
  ["GET", "/commerce/targets", route52],
  ["POST", "/commerce/targets", route52],
  ["GET", "/commerce/targets/probabilities", route49],
  ["POST", "/commerce/targets/probabilities", route49],
  ["DELETE", "/commerce/targets/probabilities/:probability", route48],
  ["GET", "/commerce/targets/snapshots", route51],
  ["POST", "/commerce/targets/snapshots", route51],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route50],
  ["DELETE", "/commerce/targets/:target", route47],
  ["GET", "/commerce/targets/:target/outlook", route46],
  ["GET", "/company/account-directory", route53],
  ["GET", "/company/account-employee-links", route54],
  ["POST", "/company/account-employee-links", route54],
  ["GET", "/company/application-requests", route63],
  ["POST", "/company/application-requests", route63],
  ["GET", "/company/application-requests/admin", route60],
  ["GET", "/company/application-requests/inbox", route61],
  ["GET", "/company/application-requests/me", route62],
  ["GET", "/company/application-requests/workflow-repairs", route64],
  ["GET", "/company/application-requests/:applicationRequest", route59],
  ["PUT", "/company/application-requests/:applicationRequest", route59],
  ["DELETE", "/company/application-requests/:applicationRequest", route59],
  ["POST", "/company/application-requests/:applicationRequest/approve", route55],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route56],
  ["POST", "/company/application-requests/:applicationRequest/reject", route57],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route58],
  ["GET", "/company/application-templates", route67],
  ["POST", "/company/application-templates", route67],
  ["GET", "/company/application-templates/:code", route65],
  ["PUT", "/company/application-templates/:code", route65],
  ["DELETE", "/company/application-templates/:code", route65],
  ["GET", "/company/application-templates/:code/workflow", route66],
  ["PUT", "/company/application-templates/:code/workflow", route66],
  ["GET", "/company/approval-delegations", route69],
  ["POST", "/company/approval-delegations", route69],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route68],
  ["GET", "/company/assignment-resource-adoptions", route70],
  ["POST", "/company/assignment-resource-adoptions", route70],
  ["POST", "/company/audit-event-exports", route71],
  ["GET", "/company/audit-events", route73],
  ["GET", "/company/audit-events/:eventId", route72],
  ["POST", "/company/authority-resolutions", route74],
  ["POST", "/company/bootstrap", route75],
  ["GET", "/company/capabilities", route76],
  ["GET", "/company/changes", route77],
  ["GET", "/company/current-profile", route78],
  ["GET", "/company/dashboard", route80],
  ["GET", "/company/dashboard/management", route79],
  ["GET", "/company/definition-resource-adoptions/:commandId", route81],
  ["GET", "/company/definitions", route82],
  ["POST", "/company/definitions", route82],
  ["GET", "/company/employee-directory", route84],
  ["GET", "/company/employee-directory/:code", route83],
  ["PUT", "/company/employee-directory/:code", route83],
  ["GET", "/company/employee-lifecycle/:code/events", route85],
  ["GET", "/company/employee-lifecycle/:code/state", route86],
  ["POST", "/company/employee-registrations", route87],
  ["POST", "/company/employee-resource-adoption-batches", route88],
  ["GET", "/company/employee-resource-adoptions", route89],
  ["POST", "/company/employee-resource-adoptions", route89],
  ["GET", "/company/employees", route90],
  ["POST", "/company/employees", route90],
  ["GET", "/company/employment-start-corrections", route91],
  ["POST", "/company/employment-start-corrections", route91],
  ["GET", "/company/employments", route92],
  ["POST", "/company/employments", route92],
  ["POST", "/company/external-identity-imports", route93],
  ["GET", "/company/features", route94],
  ["GET", "/company/grade-assignment-history", route95],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route97],
  ["GET", "/company/grade-award-archives/:commandId", route96],
  ["GET", "/company/inbox/counts", route98],
  ["GET", "/company/legacy-personnel-action-records", route99],
  ["GET", "/company/my-direct-reports", route100],
  ["GET", "/company/my-organization-units", route101],
  ["GET", "/company/my-profile", route102],
  ["PUT", "/company/my-profile", route102],
  ["POST", "/company/notifications", route103],
  ["GET", "/company/officers", route104],
  ["POST", "/company/officers", route104],
  ["POST", "/company/organization-changes", route105],
  ["GET", "/company/organization-profile", route106],
  ["PUT", "/company/organization-profile", route106],
  ["GET", "/company/organization-resource-adoptions", route107],
  ["POST", "/company/organization-resource-adoptions", route107],
  ["GET", "/company/organization-snapshots", route108],
  ["GET", "/company/organization-tree", route109],
  ["GET", "/company/organization-units", route112],
  ["POST", "/company/organization-units", route112],
  ["GET", "/company/organization-units/:code", route111],
  ["PUT", "/company/organization-units/:code", route111],
  ["DELETE", "/company/organization-units/:code", route111],
  ["GET", "/company/organization-units/:code/members", route110],
  ["GET", "/company/people", route113],
  ["POST", "/company/people", route113],
  ["POST", "/company/personal-data-erasure-requests", route115],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route114],
  ["GET", "/company/personnel-action-events", route116],
  ["POST", "/company/personnel-action-executions", route117],
  ["GET", "/company/personnel-action-requests", route118],
  ["POST", "/company/personnel-action-requests", route118],
  ["GET", "/company/personnel-actions", route119],
  ["GET", "/company/personnel-annotations", route120],
  ["GET", "/company/profile", route121],
  ["POST", "/company/profile", route121],
  ["GET", "/company/reporting-lines/:employeeCode", route122],
  ["GET", "/company/resource-history/:type/:resource", route123],
  ["GET", "/company/responsibility-resource-adoptions", route124],
  ["POST", "/company/responsibility-resource-adoptions", route124],
  ["GET", "/company/workforce-connection-completions", route126],
  ["POST", "/company/workforce-connection-completions", route126],
  ["GET", "/compliance/incident-deadlines", route127],
  ["GET", "/compliance/incidents", route133],
  ["POST", "/compliance/incidents", route133],
  ["GET", "/compliance/incidents/:incident", route132],
  ["GET", "/compliance/incidents/:incident/entries", route128],
  ["POST", "/compliance/incidents/:incident/entries", route128],
  ["POST", "/compliance/incidents/:incident/judgments", route129],
  ["POST", "/compliance/incidents/:incident/reminders", route130],
  ["POST", "/compliance/incidents/:incident/reports", route131],
  ["GET", "/compliance/privacy-notices", route134],
  ["POST", "/compliance/privacy-notices", route134],
  ["GET", "/compliance/privacy-provisions", route135],
  ["POST", "/compliance/privacy-provisions", route135],
  ["GET", "/compliance/privacy-requests", route140],
  ["POST", "/compliance/privacy-requests", route140],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route136],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route136],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route137],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route138],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route139],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route139],
  ["GET", "/compliance/whistleblowing-access-events", route141],
  ["GET", "/compliance/whistleblowing-designations", route142],
  ["POST", "/compliance/whistleblowing-designations", route142],
  ["POST", "/compliance/whistleblowing-entries", route143],
  ["GET", "/compliance/whistleblowing-exclusions", route144],
  ["POST", "/compliance/whistleblowing-exclusions", route144],
  ["POST", "/compliance/whistleblowing-follow-ups", route145],
  ["GET", "/compliance/whistleblowing-handlers", route146],
  ["GET", "/compliance/whistleblowing-notices", route147],
  ["POST", "/compliance/whistleblowing-notices", route147],
  ["GET", "/compliance/whistleblowing-report-contents", route148],
  ["POST", "/compliance/whistleblowing-report-revisions", route149],
  ["GET", "/compliance/whistleblowing-reports", route150],
  ["POST", "/compliance/whistleblowing-submissions", route151],
  ["GET", "/compliance/whistleblowing-summaries", route152],
  ["GET", "/external/affiliations", route158],
  ["POST", "/external/affiliations", route158],
  ["DELETE", "/external/affiliations/:affiliation", route157],
  ["GET", "/external/affiliations/:affiliation/notes", route154],
  ["POST", "/external/affiliations/:affiliation/notes", route154],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route153],
  ["GET", "/external/affiliations/:affiliation/roles", route156],
  ["POST", "/external/affiliations/:affiliation/roles", route156],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route155],
  ["GET", "/external/contacts", route160],
  ["POST", "/external/contacts", route160],
  ["DELETE", "/external/contacts/:contact", route159],
  ["GET", "/external/counterparties", route162],
  ["POST", "/external/counterparties", route162],
  ["DELETE", "/external/counterparties/:counterparty", route161],
  ["GET", "/external/organizations", route170],
  ["POST", "/external/organizations", route170],
  ["POST", "/external/organizations/registrations", route169],
  ["DELETE", "/external/organizations/:organization", route168],
  ["GET", "/external/organizations/:organization/chart", route163],
  ["GET", "/external/organizations/:organization/departments", route165],
  ["POST", "/external/organizations/:organization/departments", route165],
  ["DELETE", "/external/organizations/:organization/departments/:department", route164],
  ["GET", "/external/organizations/:organization/notes", route167],
  ["POST", "/external/organizations/:organization/notes", route167],
  ["DELETE", "/external/organizations/:organization/notes/:note", route166],
  ["GET", "/external/people", route175],
  ["POST", "/external/people", route175],
  ["POST", "/external/people/registrations", route174],
  ["DELETE", "/external/people/:person", route173],
  ["GET", "/external/people/:person/notes", route172],
  ["POST", "/external/people/:person/notes", route172],
  ["DELETE", "/external/people/:person/notes/:note", route171],
  ["GET", "/goal/objectives", route181],
  ["POST", "/goal/objectives", route181],
  ["GET", "/goal/objectives/indicators", route178],
  ["POST", "/goal/objectives/indicators", route178],
  ["DELETE", "/goal/objectives/indicators/:indicator", route177],
  ["GET", "/goal/objectives/measurements", route180],
  ["POST", "/goal/objectives/measurements", route180],
  ["DELETE", "/goal/objectives/measurements/:measurement", route179],
  ["DELETE", "/goal/objectives/:objective", route176],
  ["GET", "/governance/meetings", route186],
  ["POST", "/governance/meetings", route186],
  ["GET", "/governance/meetings/:meeting", route185],
  ["POST", "/governance/meetings/:meeting/minutes", route182],
  ["POST", "/governance/meetings/:meeting/resolutions", route183],
  ["POST", "/governance/meetings/:meeting/signatures", route184],
  ["GET", "/governance/regulations", route190],
  ["POST", "/governance/regulations", route190],
  ["GET", "/governance/regulations/effective", route189],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route187],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route187],
  ["GET", "/governance/regulations/:regulation/events", route188],
  ["POST", "/governance/regulations/:regulation/events", route188],
  ["GET", "/governance/resolution-articles", route191],
  ["POST", "/governance/resolution-articles", route191],
  ["GET", "/governance/resolution-inspections", route192],
  ["POST", "/governance/resolution-inspections", route192],
  ["GET", "/governance/shareholder-classes", route193],
  ["POST", "/governance/shareholder-classes", route193],
  ["GET", "/governance/shareholder-inspections", route194],
  ["POST", "/governance/shareholder-inspections", route194],
  ["GET", "/governance/shareholder-movements", route195],
  ["POST", "/governance/shareholder-movements", route195],
  ["GET", "/governance/shareholder-register", route196],
  ["GET", "/governance/shareholders", route199],
  ["POST", "/governance/shareholders", route199],
  ["GET", "/governance/shareholders/:shareholder", route198],
  ["POST", "/governance/shareholders/:shareholder/links", route197],
  ["GET", "/governance/written-resolutions", route202],
  ["POST", "/governance/written-resolutions", route202],
  ["GET", "/governance/written-resolutions/:writtenResolution", route201],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route200],
  ["GET", "/knowledge/announcements", route206],
  ["POST", "/knowledge/announcements", route206],
  ["DELETE", "/knowledge/announcements/:announcement", route205],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route203],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route203],
  ["POST", "/knowledge/announcements/:announcement/reminders", route204],
  ["GET", "/knowledge/documents", route208],
  ["POST", "/knowledge/documents", route208],
  ["DELETE", "/knowledge/documents/:document", route207],
  ["GET", "/support/inquiries", route214],
  ["POST", "/support/inquiries", route214],
  ["GET", "/support/inquiries/disclosure", route213],
  ["GET", "/support/inquiries/:inquiry/entries", route209],
  ["POST", "/support/inquiries/:inquiry/entries", route209],
  ["POST", "/support/inquiries/:inquiry/erasure", route210],
  ["GET", "/support/inquiries/:inquiry/harassment", route211],
  ["POST", "/support/inquiries/:inquiry/harassment", route211],
  ["GET", "/support/inquiries/:inquiry/links", route212],
  ["POST", "/support/inquiries/:inquiry/links", route212],
  ["GET", "/system/accounts", route222],
  ["POST", "/system/accounts", route222],
  ["GET", "/system/accounts/:accountId", route221],
  ["PATCH", "/system/accounts/:accountId", route221],
  ["GET", "/system/accounts/:accountId/identities", route216],
  ["POST", "/system/accounts/:accountId/identities", route216],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route215],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route215],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route217],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route218],
  ["GET", "/system/accounts/:accountId/role-bindings", route220],
  ["POST", "/system/accounts/:accountId/role-bindings", route220],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route219],
  ["POST", "/system/attachments", route227],
  ["POST", "/system/attachments/purge-unlinked", route226],
  ["GET", "/system/attachments/:attachmentId", route225],
  ["GET", "/system/attachments/:attachmentId/preservations", route224],
  ["POST", "/system/attachments/:attachmentId/preservations", route224],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route223],
  ["GET", "/system/audit-disclosure-policies", route228],
  ["POST", "/system/audit-disclosure-policies", route228],
  ["GET", "/system/audit-events", route230],
  ["GET", "/system/audit-events/:eventId", route229],
  ["POST", "/system/auth/password/reset", route231],
  ["PATCH", "/system/auth/password/reset", route231],
  ["GET", "/system/batch-jobs", route232],
  ["POST", "/system/bootstrap", route233],
  ["GET", "/system/connectors", route240],
  ["POST", "/system/connectors", route240],
  ["PATCH", "/system/connectors/:connectorId", route239],
  ["GET", "/system/dead-letters", route242],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route241],
  ["GET", "/system/deliveries", route244],
  ["POST", "/system/deliveries", route244],
  ["PATCH", "/system/deliveries/:deliveryId", route243],
  ["GET", "/system/health", route245],
  ["PATCH", "/system/inbox-messages/:messageId", route247],
  ["GET", "/system/integration-exchanges", route250],
  ["POST", "/system/integration-exchanges", route250],
  ["GET", "/system/integration-exchanges/:exchangeId", route249],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route249],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route248],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route248],
  ["POST", "/system/machine-sessions", route251],
  ["GET", "/system/notifications", route253],
  ["POST", "/system/notifications", route253],
  ["PATCH", "/system/notifications", route253],
  ["GET", "/system/notifications/unread-count", route254],
  ["GET", "/system/notifications/:notification", route252],
  ["PATCH", "/system/notifications/:notification", route252],
  ["DELETE", "/system/notifications/:notification", route252],
  ["POST", "/system/passkey-recoveries", route256],
  ["GET", "/system/permission-definitions", route257],
  ["GET", "/system/preserved-records", route260],
  ["GET", "/system/preserved-records/:recordId/content", route258],
  ["GET", "/system/preserved-records/:recordId/dossier", route259],
  ["GET", "/system/principals", route264],
  ["POST", "/system/principals", route264],
  ["GET", "/system/principals/:principalId", route263],
  ["PATCH", "/system/principals/:principalId", route263],
  ["GET", "/system/principals/:principalId/machine-credentials", route262],
  ["POST", "/system/principals/:principalId/machine-credentials", route262],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route261],
  ["GET", "/system/proposals/:number/versions/:version", route265],
  ["GET", "/system/roles", route267],
  ["POST", "/system/roles", route267],
  ["GET", "/system/roles/:roleId", route266],
  ["PATCH", "/system/roles/:roleId", route266],
  ["DELETE", "/system/roles/:roleId", route266],
  ["POST", "/system/step-up-grants", route269],
  ["GET", "/talent/development", route272],
  ["POST", "/talent/development", route272],
  ["DELETE", "/talent/development/:development", route271],
  ["GET", "/talent/meetings", route274],
  ["POST", "/talent/meetings", route274],
  ["DELETE", "/talent/meetings/:meeting", route273],
  ["GET", "/talent/recognition", route276],
  ["POST", "/talent/recognition", route276],
  ["DELETE", "/talent/recognition/:recognition", route275],
  ["GET", "/talent/recruitments/applications", route277],
  ["POST", "/talent/recruitments/applications", route277],
  ["GET", "/talent/recruitments/erasures", route278],
  ["POST", "/talent/recruitments/erasures", route278],
  ["GET", "/talent/recruitments/postings", route279],
  ["POST", "/talent/recruitments/postings", route279],
  ["GET", "/talent/responses", route281],
  ["POST", "/talent/responses", route281],
  ["DELETE", "/talent/responses/:response", route280],
  ["GET", "/talent/reviews/cycles", route283],
  ["POST", "/talent/reviews/cycles", route283],
  ["GET", "/talent/reviews/cycles/:cycle", route282],
  ["GET", "/talent/reviews/sheets", route287],
  ["POST", "/talent/reviews/sheets", route287],
  ["GET", "/talent/reviews/sheets/:sheet", route286],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route284],
  ["GET", "/talent/reviews/sheets/:sheet/history", route285],
  ["GET", "/talent/surveys", route289],
  ["POST", "/talent/surveys", route289],
  ["DELETE", "/talent/surveys/:survey", route288],
  ["GET", "/work/plans/phases", route292],
  ["POST", "/work/plans/phases", route292],
  ["DELETE", "/work/plans/phases/:phase", route291],
  ["GET", "/work/plans/phases/:phase/impact", route290],
  ["GET", "/work/plans/reports", route294],
  ["POST", "/work/plans/reports", route294],
  ["DELETE", "/work/plans/reports/:report", route293],
  ["GET", "/work/projects", route296],
  ["POST", "/work/projects", route296],
  ["DELETE", "/work/projects/:record", route295],
  ["GET", "/work/routines/definitions", route299],
  ["POST", "/work/routines/definitions", route299],
  ["DELETE", "/work/routines/definitions/:slug", route298],
  ["POST", "/work/routines/definitions/:slug/replacement", route297],
  ["GET", "/work/routines/runs", route301],
  ["POST", "/work/routines/runs", route301],
  ["DELETE", "/work/routines/runs/:run", route300],
  ["GET", "/work/tasks", route313],
  ["POST", "/work/tasks", route313],
  ["GET", "/work/tasks/:task", route312],
  ["DELETE", "/work/tasks/:task", route312],
  ["POST", "/work/tasks/:task/accept", route302],
  ["POST", "/work/tasks/:task/approve", route303],
  ["POST", "/work/tasks/:task/cancel", route304],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route305],
  ["POST", "/work/tasks/:task/handovers", route308],
  ["POST", "/work/tasks/:task/handovers/accept", route306],
  ["POST", "/work/tasks/:task/handovers/decline", route307],
  ["GET", "/work/tasks/:task/history", route309],
  ["POST", "/work/tasks/:task/results", route310],
  ["POST", "/work/tasks/:task/return", route311],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
