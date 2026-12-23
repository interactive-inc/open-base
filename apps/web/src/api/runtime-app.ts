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
const route34: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route33: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route35: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route36: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route37: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route39: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route38: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route41: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route40: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route42: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route44: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route43: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route46: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route45: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route47: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route48: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route49: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route50: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route52: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route51: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route53: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route54: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route55: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route62: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route57: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route56: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route59: RouteModuleLoader = () => import("@/routes/commerce.targets.probabilities")
const route58: RouteModuleLoader = () =>
  import("@/routes/commerce.targets.probabilities.$probability")
const route61: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route60: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route63: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route64: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route73: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route69: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route65: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route66: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route67: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route68: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route70: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route71: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route72: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route74: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route77: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route75: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route79: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route78: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route80: RouteModuleLoader = () => import("@/routes/company.assignment-resource-adoptions")
const route81: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route83: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route82: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route84: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route85: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route86: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route87: RouteModuleLoader = () => import("@/routes/company.changes")
const route88: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route90: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route89: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route91: RouteModuleLoader = () =>
  import("@/routes/company.definition-resource-adoptions.$commandId")
const route92: RouteModuleLoader = () => import("@/routes/company.definitions")
const route94: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route93: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route95: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route96: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route97: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route98: RouteModuleLoader = () =>
  import("@/routes/company.employee-resource-adoption-batches")
const route99: RouteModuleLoader = () => import("@/routes/company.employee-resource-adoptions")
const route100: RouteModuleLoader = () => import("@/routes/company.employees")
const route101: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route102: RouteModuleLoader = () => import("@/routes/company.employments")
const route103: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route104: RouteModuleLoader = () => import("@/routes/company.features")
const route105: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route106: RouteModuleLoader = () => import("@/routes/company.grade-award-archives.$commandId")
const route107: RouteModuleLoader = () =>
  import("@/routes/company.grade-award-archives.by-employee.$employeeId")
const route108: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route109: RouteModuleLoader = () => import("@/routes/company.legacy-personnel-action-records")
const route110: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route111: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route112: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route113: RouteModuleLoader = () => import("@/routes/company.notifications")
const route114: RouteModuleLoader = () => import("@/routes/company.officers")
const route115: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route116: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route117: RouteModuleLoader = () => import("@/routes/company.organization-resource-adoptions")
const route118: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route119: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route122: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route121: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route120: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route123: RouteModuleLoader = () => import("@/routes/company.people")
const route125: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route124: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route126: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route127: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route128: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route129: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route130: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route131: RouteModuleLoader = () => import("@/routes/company.profile")
const route132: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route133: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route134: RouteModuleLoader = () =>
  import("@/routes/company.responsibility-resource-adoptions")
const route135: RouteModuleLoader = () =>
  import("@/routes/company.workforce-connection-completions")
const route136: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route142: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route141: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route137: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route138: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route139: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route140: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route143: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route144: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route149: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route145: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route146: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route147: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route148: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route150: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route151: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route152: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route153: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route154: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route155: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route156: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route157: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route158: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route159: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route160: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route161: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route167: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route166: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route163: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route162: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route165: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route164: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route169: RouteModuleLoader = () => import("@/routes/external.contacts")
const route168: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route171: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route170: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route179: RouteModuleLoader = () => import("@/routes/external.organizations")
const route177: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route172: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route174: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route173: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route176: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route175: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route178: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route184: RouteModuleLoader = () => import("@/routes/external.people")
const route182: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route181: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route180: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route183: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route190: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route185: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route187: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route186: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route189: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route188: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route195: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route194: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route191: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route192: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route193: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route199: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route196: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route197: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route198: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route200: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route201: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route202: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route203: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route204: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route205: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route208: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route207: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route206: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route211: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route210: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route209: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route215: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route214: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route212: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route213: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route217: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route216: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route219: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route218: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route221: RouteModuleLoader = () => import("@/routes/safety.committees")
const route220: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route222: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route223: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route224: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route225: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route226: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route227: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route228: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route230: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route229: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route236: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route231: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route232: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route233: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route234: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route235: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route244: RouteModuleLoader = () => import("@/routes/system.accounts")
const route243: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route238: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route237: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route239: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route240: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route242: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route241: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route249: RouteModuleLoader = () => import("@/routes/system.attachments")
const route247: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route246: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route245: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route248: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route250: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route252: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route251: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route253: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route254: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route255: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route257: RouteModuleLoader = () => import("@/routes/system.connectors")
const route256: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route259: RouteModuleLoader = () => import("@/routes/system.dead-letters")
const route258: RouteModuleLoader = () =>
  import("@/routes/system.dead-letters.$deadLetterId.requeue")
const route261: RouteModuleLoader = () => import("@/routes/system.deliveries")
const route260: RouteModuleLoader = () => import("@/routes/system.deliveries.$deliveryId")
const route262: RouteModuleLoader = () => import("@/routes/system.health")
const route263: RouteModuleLoader = () => import("@/routes/system.inbox-messages.$messageId")
const route266: RouteModuleLoader = () => import("@/routes/system.integration-exchanges")
const route265: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId")
const route264: RouteModuleLoader = () =>
  import("@/routes/system.integration-exchanges.$exchangeId.reconciliations")
const route267: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route269: RouteModuleLoader = () => import("@/routes/system.notifications")
const route268: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route270: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route271: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route272: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route275: RouteModuleLoader = () => import("@/routes/system.preserved-records")
const route273: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.content")
const route274: RouteModuleLoader = () =>
  import("@/routes/system.preserved-records.$recordId.dossier")
const route279: RouteModuleLoader = () => import("@/routes/system.principals")
const route278: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route277: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route276: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route280: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route282: RouteModuleLoader = () => import("@/routes/system.roles")
const route281: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route283: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route285: RouteModuleLoader = () => import("@/routes/talent.development")
const route284: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route287: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route286: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route289: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route288: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route290: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route291: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route292: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route294: RouteModuleLoader = () => import("@/routes/talent.responses")
const route293: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route296: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route295: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route300: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route299: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route297: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route298: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route302: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route301: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route305: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route304: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route303: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route307: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route306: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route309: RouteModuleLoader = () => import("@/routes/work.projects")
const route308: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route312: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route311: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route310: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route314: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route313: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route326: RouteModuleLoader = () => import("@/routes/work.tasks")
const route325: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route315: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route316: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route317: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route318: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route321: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route319: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route320: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route322: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route323: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route324: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/asset/vehicles", route34],
  ["POST", "/asset/vehicles", route34],
  ["DELETE", "/asset/vehicles/:vehicle", route33],
  ["GET", "/attendance/leave", route35],
  ["POST", "/attendance/leave", route35],
  ["GET", "/attendance/schedules", route36],
  ["POST", "/attendance/schedules", route36],
  ["GET", "/attendance/shifts", route37],
  ["POST", "/attendance/shifts", route37],
  ["GET", "/catalog/offerings", route39],
  ["POST", "/catalog/offerings", route39],
  ["DELETE", "/catalog/offerings/:offering", route38],
  ["GET", "/commerce/activities", route41],
  ["POST", "/commerce/activities", route41],
  ["DELETE", "/commerce/activities/:activity", route40],
  ["GET", "/commerce/contracts", route42],
  ["POST", "/commerce/contracts", route42],
  ["GET", "/commerce/inventory/items", route44],
  ["POST", "/commerce/inventory/items", route44],
  ["DELETE", "/commerce/inventory/items/:item", route43],
  ["GET", "/commerce/inventory/locations", route46],
  ["POST", "/commerce/inventory/locations", route46],
  ["DELETE", "/commerce/inventory/locations/:location", route45],
  ["GET", "/commerce/inventory/movements", route47],
  ["POST", "/commerce/inventory/movements", route47],
  ["GET", "/commerce/inventory/on-hand", route48],
  ["GET", "/commerce/inventory/stocktakes", route49],
  ["POST", "/commerce/inventory/stocktakes", route49],
  ["GET", "/commerce/inventory/valuation", route50],
  ["GET", "/commerce/opportunities", route52],
  ["POST", "/commerce/opportunities", route52],
  ["DELETE", "/commerce/opportunities/:opportunity", route51],
  ["GET", "/commerce/orders", route53],
  ["POST", "/commerce/orders", route53],
  ["GET", "/commerce/purchases", route54],
  ["POST", "/commerce/purchases", route54],
  ["GET", "/commerce/quotations", route55],
  ["POST", "/commerce/quotations", route55],
  ["GET", "/commerce/targets", route62],
  ["POST", "/commerce/targets", route62],
  ["GET", "/commerce/targets/probabilities", route59],
  ["POST", "/commerce/targets/probabilities", route59],
  ["DELETE", "/commerce/targets/probabilities/:probability", route58],
  ["GET", "/commerce/targets/snapshots", route61],
  ["POST", "/commerce/targets/snapshots", route61],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route60],
  ["DELETE", "/commerce/targets/:target", route57],
  ["GET", "/commerce/targets/:target/outlook", route56],
  ["GET", "/company/account-directory", route63],
  ["GET", "/company/account-employee-links", route64],
  ["POST", "/company/account-employee-links", route64],
  ["GET", "/company/application-requests", route73],
  ["POST", "/company/application-requests", route73],
  ["GET", "/company/application-requests/admin", route70],
  ["GET", "/company/application-requests/inbox", route71],
  ["GET", "/company/application-requests/me", route72],
  ["GET", "/company/application-requests/workflow-repairs", route74],
  ["GET", "/company/application-requests/:applicationRequest", route69],
  ["PUT", "/company/application-requests/:applicationRequest", route69],
  ["DELETE", "/company/application-requests/:applicationRequest", route69],
  ["POST", "/company/application-requests/:applicationRequest/approve", route65],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route66],
  ["POST", "/company/application-requests/:applicationRequest/reject", route67],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route68],
  ["GET", "/company/application-templates", route77],
  ["POST", "/company/application-templates", route77],
  ["GET", "/company/application-templates/:code", route75],
  ["PUT", "/company/application-templates/:code", route75],
  ["DELETE", "/company/application-templates/:code", route75],
  ["GET", "/company/application-templates/:code/workflow", route76],
  ["PUT", "/company/application-templates/:code/workflow", route76],
  ["GET", "/company/approval-delegations", route79],
  ["POST", "/company/approval-delegations", route79],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route78],
  ["GET", "/company/assignment-resource-adoptions", route80],
  ["POST", "/company/assignment-resource-adoptions", route80],
  ["POST", "/company/audit-event-exports", route81],
  ["GET", "/company/audit-events", route83],
  ["GET", "/company/audit-events/:eventId", route82],
  ["POST", "/company/authority-resolutions", route84],
  ["POST", "/company/bootstrap", route85],
  ["GET", "/company/capabilities", route86],
  ["GET", "/company/changes", route87],
  ["GET", "/company/current-profile", route88],
  ["GET", "/company/dashboard", route90],
  ["GET", "/company/dashboard/management", route89],
  ["GET", "/company/definition-resource-adoptions/:commandId", route91],
  ["GET", "/company/definitions", route92],
  ["POST", "/company/definitions", route92],
  ["GET", "/company/employee-directory", route94],
  ["GET", "/company/employee-directory/:code", route93],
  ["PUT", "/company/employee-directory/:code", route93],
  ["GET", "/company/employee-lifecycle/:code/events", route95],
  ["GET", "/company/employee-lifecycle/:code/state", route96],
  ["POST", "/company/employee-registrations", route97],
  ["POST", "/company/employee-resource-adoption-batches", route98],
  ["GET", "/company/employee-resource-adoptions", route99],
  ["POST", "/company/employee-resource-adoptions", route99],
  ["GET", "/company/employees", route100],
  ["POST", "/company/employees", route100],
  ["GET", "/company/employment-start-corrections", route101],
  ["POST", "/company/employment-start-corrections", route101],
  ["GET", "/company/employments", route102],
  ["POST", "/company/employments", route102],
  ["POST", "/company/external-identity-imports", route103],
  ["GET", "/company/features", route104],
  ["GET", "/company/grade-assignment-history", route105],
  ["GET", "/company/grade-award-archives/by-employee/:employeeId", route107],
  ["GET", "/company/grade-award-archives/:commandId", route106],
  ["GET", "/company/inbox/counts", route108],
  ["GET", "/company/legacy-personnel-action-records", route109],
  ["GET", "/company/my-direct-reports", route110],
  ["GET", "/company/my-organization-units", route111],
  ["GET", "/company/my-profile", route112],
  ["PUT", "/company/my-profile", route112],
  ["POST", "/company/notifications", route113],
  ["GET", "/company/officers", route114],
  ["POST", "/company/officers", route114],
  ["POST", "/company/organization-changes", route115],
  ["GET", "/company/organization-profile", route116],
  ["PUT", "/company/organization-profile", route116],
  ["GET", "/company/organization-resource-adoptions", route117],
  ["POST", "/company/organization-resource-adoptions", route117],
  ["GET", "/company/organization-snapshots", route118],
  ["GET", "/company/organization-tree", route119],
  ["GET", "/company/organization-units", route122],
  ["POST", "/company/organization-units", route122],
  ["GET", "/company/organization-units/:code", route121],
  ["PUT", "/company/organization-units/:code", route121],
  ["DELETE", "/company/organization-units/:code", route121],
  ["GET", "/company/organization-units/:code/members", route120],
  ["GET", "/company/people", route123],
  ["POST", "/company/people", route123],
  ["POST", "/company/personal-data-erasure-requests", route125],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route124],
  ["GET", "/company/personnel-action-events", route126],
  ["POST", "/company/personnel-action-executions", route127],
  ["GET", "/company/personnel-action-requests", route128],
  ["POST", "/company/personnel-action-requests", route128],
  ["GET", "/company/personnel-actions", route129],
  ["GET", "/company/personnel-annotations", route130],
  ["GET", "/company/profile", route131],
  ["POST", "/company/profile", route131],
  ["GET", "/company/reporting-lines/:employeeCode", route132],
  ["GET", "/company/resource-history/:type/:resource", route133],
  ["GET", "/company/responsibility-resource-adoptions", route134],
  ["POST", "/company/responsibility-resource-adoptions", route134],
  ["GET", "/company/workforce-connection-completions", route135],
  ["POST", "/company/workforce-connection-completions", route135],
  ["GET", "/compliance/incident-deadlines", route136],
  ["GET", "/compliance/incidents", route142],
  ["POST", "/compliance/incidents", route142],
  ["GET", "/compliance/incidents/:incident", route141],
  ["GET", "/compliance/incidents/:incident/entries", route137],
  ["POST", "/compliance/incidents/:incident/entries", route137],
  ["POST", "/compliance/incidents/:incident/judgments", route138],
  ["POST", "/compliance/incidents/:incident/reminders", route139],
  ["POST", "/compliance/incidents/:incident/reports", route140],
  ["GET", "/compliance/privacy-notices", route143],
  ["POST", "/compliance/privacy-notices", route143],
  ["GET", "/compliance/privacy-provisions", route144],
  ["POST", "/compliance/privacy-provisions", route144],
  ["GET", "/compliance/privacy-requests", route149],
  ["POST", "/compliance/privacy-requests", route149],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route145],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route145],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route146],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route147],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route148],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route148],
  ["GET", "/compliance/whistleblowing-access-events", route150],
  ["GET", "/compliance/whistleblowing-designations", route151],
  ["POST", "/compliance/whistleblowing-designations", route151],
  ["POST", "/compliance/whistleblowing-entries", route152],
  ["GET", "/compliance/whistleblowing-exclusions", route153],
  ["POST", "/compliance/whistleblowing-exclusions", route153],
  ["POST", "/compliance/whistleblowing-follow-ups", route154],
  ["GET", "/compliance/whistleblowing-handlers", route155],
  ["GET", "/compliance/whistleblowing-notices", route156],
  ["POST", "/compliance/whistleblowing-notices", route156],
  ["GET", "/compliance/whistleblowing-report-contents", route157],
  ["POST", "/compliance/whistleblowing-report-revisions", route158],
  ["GET", "/compliance/whistleblowing-reports", route159],
  ["POST", "/compliance/whistleblowing-submissions", route160],
  ["GET", "/compliance/whistleblowing-summaries", route161],
  ["GET", "/external/affiliations", route167],
  ["POST", "/external/affiliations", route167],
  ["DELETE", "/external/affiliations/:affiliation", route166],
  ["GET", "/external/affiliations/:affiliation/notes", route163],
  ["POST", "/external/affiliations/:affiliation/notes", route163],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route162],
  ["GET", "/external/affiliations/:affiliation/roles", route165],
  ["POST", "/external/affiliations/:affiliation/roles", route165],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route164],
  ["GET", "/external/contacts", route169],
  ["POST", "/external/contacts", route169],
  ["DELETE", "/external/contacts/:contact", route168],
  ["GET", "/external/counterparties", route171],
  ["POST", "/external/counterparties", route171],
  ["DELETE", "/external/counterparties/:counterparty", route170],
  ["GET", "/external/organizations", route179],
  ["POST", "/external/organizations", route179],
  ["POST", "/external/organizations/registrations", route178],
  ["DELETE", "/external/organizations/:organization", route177],
  ["GET", "/external/organizations/:organization/chart", route172],
  ["GET", "/external/organizations/:organization/departments", route174],
  ["POST", "/external/organizations/:organization/departments", route174],
  ["DELETE", "/external/organizations/:organization/departments/:department", route173],
  ["GET", "/external/organizations/:organization/notes", route176],
  ["POST", "/external/organizations/:organization/notes", route176],
  ["DELETE", "/external/organizations/:organization/notes/:note", route175],
  ["GET", "/external/people", route184],
  ["POST", "/external/people", route184],
  ["POST", "/external/people/registrations", route183],
  ["DELETE", "/external/people/:person", route182],
  ["GET", "/external/people/:person/notes", route181],
  ["POST", "/external/people/:person/notes", route181],
  ["DELETE", "/external/people/:person/notes/:note", route180],
  ["GET", "/goal/objectives", route190],
  ["POST", "/goal/objectives", route190],
  ["GET", "/goal/objectives/indicators", route187],
  ["POST", "/goal/objectives/indicators", route187],
  ["DELETE", "/goal/objectives/indicators/:indicator", route186],
  ["GET", "/goal/objectives/measurements", route189],
  ["POST", "/goal/objectives/measurements", route189],
  ["DELETE", "/goal/objectives/measurements/:measurement", route188],
  ["DELETE", "/goal/objectives/:objective", route185],
  ["GET", "/governance/meetings", route195],
  ["POST", "/governance/meetings", route195],
  ["GET", "/governance/meetings/:meeting", route194],
  ["POST", "/governance/meetings/:meeting/minutes", route191],
  ["POST", "/governance/meetings/:meeting/resolutions", route192],
  ["POST", "/governance/meetings/:meeting/signatures", route193],
  ["GET", "/governance/regulations", route199],
  ["POST", "/governance/regulations", route199],
  ["GET", "/governance/regulations/effective", route198],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route196],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route196],
  ["GET", "/governance/regulations/:regulation/events", route197],
  ["POST", "/governance/regulations/:regulation/events", route197],
  ["GET", "/governance/resolution-articles", route200],
  ["POST", "/governance/resolution-articles", route200],
  ["GET", "/governance/resolution-inspections", route201],
  ["POST", "/governance/resolution-inspections", route201],
  ["GET", "/governance/shareholder-classes", route202],
  ["POST", "/governance/shareholder-classes", route202],
  ["GET", "/governance/shareholder-inspections", route203],
  ["POST", "/governance/shareholder-inspections", route203],
  ["GET", "/governance/shareholder-movements", route204],
  ["POST", "/governance/shareholder-movements", route204],
  ["GET", "/governance/shareholder-register", route205],
  ["GET", "/governance/shareholders", route208],
  ["POST", "/governance/shareholders", route208],
  ["GET", "/governance/shareholders/:shareholder", route207],
  ["POST", "/governance/shareholders/:shareholder/links", route206],
  ["GET", "/governance/written-resolutions", route211],
  ["POST", "/governance/written-resolutions", route211],
  ["GET", "/governance/written-resolutions/:writtenResolution", route210],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route209],
  ["GET", "/knowledge/announcements", route215],
  ["POST", "/knowledge/announcements", route215],
  ["DELETE", "/knowledge/announcements/:announcement", route214],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route212],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route212],
  ["POST", "/knowledge/announcements/:announcement/reminders", route213],
  ["GET", "/knowledge/documents", route217],
  ["POST", "/knowledge/documents", route217],
  ["DELETE", "/knowledge/documents/:document", route216],
  ["GET", "/safety/accidents", route219],
  ["POST", "/safety/accidents", route219],
  ["GET", "/safety/accidents/reports", route218],
  ["POST", "/safety/accidents/reports", route218],
  ["GET", "/safety/committees", route221],
  ["POST", "/safety/committees", route221],
  ["GET", "/safety/committees/meetings", route220],
  ["POST", "/safety/committees/meetings", route220],
  ["GET", "/safety/driving/alcohol-checks", route222],
  ["POST", "/safety/driving/alcohol-checks", route222],
  ["GET", "/safety/driving/detectors", route223],
  ["POST", "/safety/driving/detectors", route223],
  ["GET", "/safety/driving/logs", route224],
  ["POST", "/safety/driving/logs", route224],
  ["GET", "/safety/driving/maintenances", route225],
  ["POST", "/safety/driving/maintenances", route225],
  ["GET", "/safety/driving/managers", route226],
  ["POST", "/safety/driving/managers", route226],
  ["GET", "/safety/health/access-events", route227],
  ["GET", "/safety/health/designations", route228],
  ["POST", "/safety/health/designations", route228],
  ["GET", "/safety/health/records", route230],
  ["POST", "/safety/health/records", route230],
  ["GET", "/safety/health/records/:record", route229],
  ["GET", "/support/inquiries", route236],
  ["POST", "/support/inquiries", route236],
  ["GET", "/support/inquiries/disclosure", route235],
  ["GET", "/support/inquiries/:inquiry/entries", route231],
  ["POST", "/support/inquiries/:inquiry/entries", route231],
  ["POST", "/support/inquiries/:inquiry/erasure", route232],
  ["GET", "/support/inquiries/:inquiry/harassment", route233],
  ["POST", "/support/inquiries/:inquiry/harassment", route233],
  ["GET", "/support/inquiries/:inquiry/links", route234],
  ["POST", "/support/inquiries/:inquiry/links", route234],
  ["GET", "/system/accounts", route244],
  ["POST", "/system/accounts", route244],
  ["GET", "/system/accounts/:accountId", route243],
  ["PATCH", "/system/accounts/:accountId", route243],
  ["GET", "/system/accounts/:accountId/identities", route238],
  ["POST", "/system/accounts/:accountId/identities", route238],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route237],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route237],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route239],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route240],
  ["GET", "/system/accounts/:accountId/role-bindings", route242],
  ["POST", "/system/accounts/:accountId/role-bindings", route242],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route241],
  ["POST", "/system/attachments", route249],
  ["POST", "/system/attachments/purge-unlinked", route248],
  ["GET", "/system/attachments/:attachmentId", route247],
  ["GET", "/system/attachments/:attachmentId/preservations", route246],
  ["POST", "/system/attachments/:attachmentId/preservations", route246],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route245],
  ["GET", "/system/audit-disclosure-policies", route250],
  ["POST", "/system/audit-disclosure-policies", route250],
  ["GET", "/system/audit-events", route252],
  ["GET", "/system/audit-events/:eventId", route251],
  ["POST", "/system/auth/password/reset", route253],
  ["PATCH", "/system/auth/password/reset", route253],
  ["GET", "/system/batch-jobs", route254],
  ["POST", "/system/bootstrap", route255],
  ["GET", "/system/connectors", route257],
  ["POST", "/system/connectors", route257],
  ["PATCH", "/system/connectors/:connectorId", route256],
  ["GET", "/system/dead-letters", route259],
  ["POST", "/system/dead-letters/:deadLetterId/requeue", route258],
  ["GET", "/system/deliveries", route261],
  ["POST", "/system/deliveries", route261],
  ["PATCH", "/system/deliveries/:deliveryId", route260],
  ["GET", "/system/health", route262],
  ["PATCH", "/system/inbox-messages/:messageId", route263],
  ["GET", "/system/integration-exchanges", route266],
  ["POST", "/system/integration-exchanges", route266],
  ["GET", "/system/integration-exchanges/:exchangeId", route265],
  ["PATCH", "/system/integration-exchanges/:exchangeId", route265],
  ["GET", "/system/integration-exchanges/:exchangeId/reconciliations", route264],
  ["POST", "/system/integration-exchanges/:exchangeId/reconciliations", route264],
  ["POST", "/system/machine-sessions", route267],
  ["GET", "/system/notifications", route269],
  ["POST", "/system/notifications", route269],
  ["PATCH", "/system/notifications", route269],
  ["GET", "/system/notifications/unread-count", route270],
  ["GET", "/system/notifications/:notification", route268],
  ["PATCH", "/system/notifications/:notification", route268],
  ["DELETE", "/system/notifications/:notification", route268],
  ["POST", "/system/passkey-recoveries", route271],
  ["GET", "/system/permission-definitions", route272],
  ["GET", "/system/preserved-records", route275],
  ["GET", "/system/preserved-records/:recordId/content", route273],
  ["GET", "/system/preserved-records/:recordId/dossier", route274],
  ["GET", "/system/principals", route279],
  ["POST", "/system/principals", route279],
  ["GET", "/system/principals/:principalId", route278],
  ["PATCH", "/system/principals/:principalId", route278],
  ["GET", "/system/principals/:principalId/machine-credentials", route277],
  ["POST", "/system/principals/:principalId/machine-credentials", route277],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route276],
  ["GET", "/system/proposals/:number/versions/:version", route280],
  ["GET", "/system/roles", route282],
  ["POST", "/system/roles", route282],
  ["GET", "/system/roles/:roleId", route281],
  ["PATCH", "/system/roles/:roleId", route281],
  ["DELETE", "/system/roles/:roleId", route281],
  ["POST", "/system/step-up-grants", route283],
  ["GET", "/talent/development", route285],
  ["POST", "/talent/development", route285],
  ["DELETE", "/talent/development/:development", route284],
  ["GET", "/talent/meetings", route287],
  ["POST", "/talent/meetings", route287],
  ["DELETE", "/talent/meetings/:meeting", route286],
  ["GET", "/talent/recognition", route289],
  ["POST", "/talent/recognition", route289],
  ["DELETE", "/talent/recognition/:recognition", route288],
  ["GET", "/talent/recruitments/applications", route290],
  ["POST", "/talent/recruitments/applications", route290],
  ["GET", "/talent/recruitments/erasures", route291],
  ["POST", "/talent/recruitments/erasures", route291],
  ["GET", "/talent/recruitments/postings", route292],
  ["POST", "/talent/recruitments/postings", route292],
  ["GET", "/talent/responses", route294],
  ["POST", "/talent/responses", route294],
  ["DELETE", "/talent/responses/:response", route293],
  ["GET", "/talent/reviews/cycles", route296],
  ["POST", "/talent/reviews/cycles", route296],
  ["GET", "/talent/reviews/cycles/:cycle", route295],
  ["GET", "/talent/reviews/sheets", route300],
  ["POST", "/talent/reviews/sheets", route300],
  ["GET", "/talent/reviews/sheets/:sheet", route299],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route297],
  ["GET", "/talent/reviews/sheets/:sheet/history", route298],
  ["GET", "/talent/surveys", route302],
  ["POST", "/talent/surveys", route302],
  ["DELETE", "/talent/surveys/:survey", route301],
  ["GET", "/work/plans/phases", route305],
  ["POST", "/work/plans/phases", route305],
  ["DELETE", "/work/plans/phases/:phase", route304],
  ["GET", "/work/plans/phases/:phase/impact", route303],
  ["GET", "/work/plans/reports", route307],
  ["POST", "/work/plans/reports", route307],
  ["DELETE", "/work/plans/reports/:report", route306],
  ["GET", "/work/projects", route309],
  ["POST", "/work/projects", route309],
  ["DELETE", "/work/projects/:record", route308],
  ["GET", "/work/routines/definitions", route312],
  ["POST", "/work/routines/definitions", route312],
  ["DELETE", "/work/routines/definitions/:slug", route311],
  ["POST", "/work/routines/definitions/:slug/replacement", route310],
  ["GET", "/work/routines/runs", route314],
  ["POST", "/work/routines/runs", route314],
  ["DELETE", "/work/routines/runs/:run", route313],
  ["GET", "/work/tasks", route326],
  ["POST", "/work/tasks", route326],
  ["GET", "/work/tasks/:task", route325],
  ["DELETE", "/work/tasks/:task", route325],
  ["POST", "/work/tasks/:task/accept", route315],
  ["POST", "/work/tasks/:task/approve", route316],
  ["POST", "/work/tasks/:task/cancel", route317],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route318],
  ["POST", "/work/tasks/:task/handovers", route321],
  ["POST", "/work/tasks/:task/handovers/accept", route319],
  ["POST", "/work/tasks/:task/handovers/decline", route320],
  ["GET", "/work/tasks/:task/history", route322],
  ["POST", "/work/tasks/:task/results", route323],
  ["POST", "/work/tasks/:task/return", route324],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
