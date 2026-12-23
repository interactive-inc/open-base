// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import { lazyRouteHandlers } from "@/api/http/lazy-route-handlers"

type RouteModuleLoader = Parameters<typeof lazyRouteHandlers>[0]
type RouteMethod = Parameters<typeof lazyRouteHandlers>[1]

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
const route80: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route82: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route81: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route83: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route84: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route85: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route86: RouteModuleLoader = () => import("@/routes/company.changes")
const route87: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route89: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route88: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route90: RouteModuleLoader = () => import("@/routes/company.definitions")
const route92: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route91: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route93: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route94: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route95: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route96: RouteModuleLoader = () => import("@/routes/company.employees")
const route97: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route98: RouteModuleLoader = () => import("@/routes/company.employments")
const route99: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route100: RouteModuleLoader = () => import("@/routes/company.features")
const route101: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route102: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route103: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route104: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route105: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route106: RouteModuleLoader = () => import("@/routes/company.notifications")
const route107: RouteModuleLoader = () => import("@/routes/company.officers")
const route108: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route109: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route110: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route111: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route114: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route113: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route112: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route115: RouteModuleLoader = () => import("@/routes/company.people")
const route117: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route116: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route118: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route119: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route120: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route121: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route122: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route123: RouteModuleLoader = () => import("@/routes/company.profile")
const route124: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route125: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route126: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route132: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route131: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route127: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route128: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route129: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route130: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route133: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route134: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route139: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route135: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route136: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route137: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route138: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route140: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route141: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route142: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route143: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route144: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route145: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route146: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route147: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route148: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route149: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route150: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route151: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route157: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route156: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route153: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route152: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route155: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route154: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route159: RouteModuleLoader = () => import("@/routes/external.contacts")
const route158: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route161: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route160: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route169: RouteModuleLoader = () => import("@/routes/external.organizations")
const route167: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route162: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route164: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route163: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route166: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route165: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route168: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route174: RouteModuleLoader = () => import("@/routes/external.people")
const route172: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route171: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route170: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route173: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route180: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route175: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route177: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route176: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route179: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route178: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route185: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route184: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route181: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route182: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route183: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route189: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route186: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route187: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route188: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route190: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route191: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route192: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route193: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route194: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route195: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route198: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route197: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route196: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route201: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route200: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route199: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route205: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route204: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route202: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route203: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route207: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route206: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route209: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route208: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route211: RouteModuleLoader = () => import("@/routes/safety.committees")
const route210: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route212: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route213: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route214: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route215: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route216: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route217: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route218: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route220: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route219: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route226: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route221: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route222: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route223: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route224: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route225: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route234: RouteModuleLoader = () => import("@/routes/system.accounts")
const route233: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route228: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route227: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route229: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route230: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route232: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route231: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route239: RouteModuleLoader = () => import("@/routes/system.attachments")
const route237: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route236: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route235: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route238: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route240: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route242: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route241: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route243: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route244: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route245: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route247: RouteModuleLoader = () => import("@/routes/system.connectors")
const route246: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route248: RouteModuleLoader = () => import("@/routes/system.health")
const route249: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route251: RouteModuleLoader = () => import("@/routes/system.notifications")
const route250: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route252: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route253: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route254: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route258: RouteModuleLoader = () => import("@/routes/system.principals")
const route257: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route256: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route255: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route259: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route261: RouteModuleLoader = () => import("@/routes/system.roles")
const route260: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route262: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route264: RouteModuleLoader = () => import("@/routes/talent.development")
const route263: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route266: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route265: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route268: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route267: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route269: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route270: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route271: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route273: RouteModuleLoader = () => import("@/routes/talent.responses")
const route272: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route275: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route274: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route279: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route278: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route276: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route277: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route281: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route280: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route284: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route283: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route282: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route286: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route285: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route288: RouteModuleLoader = () => import("@/routes/work.projects")
const route287: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route291: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route290: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route289: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route293: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route292: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route305: RouteModuleLoader = () => import("@/routes/work.tasks")
const route304: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route294: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route295: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route296: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route297: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route300: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route298: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route299: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route301: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route302: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route303: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["POST", "/company/audit-event-exports", route80],
  ["GET", "/company/audit-events", route82],
  ["GET", "/company/audit-events/:eventId", route81],
  ["POST", "/company/authority-resolutions", route83],
  ["POST", "/company/bootstrap", route84],
  ["GET", "/company/capabilities", route85],
  ["GET", "/company/changes", route86],
  ["GET", "/company/current-profile", route87],
  ["GET", "/company/dashboard", route89],
  ["GET", "/company/dashboard/management", route88],
  ["GET", "/company/definitions", route90],
  ["POST", "/company/definitions", route90],
  ["GET", "/company/employee-directory", route92],
  ["GET", "/company/employee-directory/:code", route91],
  ["PUT", "/company/employee-directory/:code", route91],
  ["GET", "/company/employee-lifecycle/:code/events", route93],
  ["GET", "/company/employee-lifecycle/:code/state", route94],
  ["POST", "/company/employee-registrations", route95],
  ["GET", "/company/employees", route96],
  ["POST", "/company/employees", route96],
  ["GET", "/company/employment-start-corrections", route97],
  ["POST", "/company/employment-start-corrections", route97],
  ["GET", "/company/employments", route98],
  ["POST", "/company/employments", route98],
  ["POST", "/company/external-identity-imports", route99],
  ["GET", "/company/features", route100],
  ["GET", "/company/grade-assignment-history", route101],
  ["GET", "/company/inbox/counts", route102],
  ["GET", "/company/my-direct-reports", route103],
  ["GET", "/company/my-organization-units", route104],
  ["GET", "/company/my-profile", route105],
  ["PUT", "/company/my-profile", route105],
  ["POST", "/company/notifications", route106],
  ["GET", "/company/officers", route107],
  ["POST", "/company/officers", route107],
  ["POST", "/company/organization-changes", route108],
  ["GET", "/company/organization-profile", route109],
  ["PUT", "/company/organization-profile", route109],
  ["GET", "/company/organization-snapshots", route110],
  ["GET", "/company/organization-tree", route111],
  ["GET", "/company/organization-units", route114],
  ["POST", "/company/organization-units", route114],
  ["GET", "/company/organization-units/:code", route113],
  ["PUT", "/company/organization-units/:code", route113],
  ["DELETE", "/company/organization-units/:code", route113],
  ["GET", "/company/organization-units/:code/members", route112],
  ["GET", "/company/people", route115],
  ["POST", "/company/people", route115],
  ["POST", "/company/personal-data-erasure-requests", route117],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route116],
  ["GET", "/company/personnel-action-events", route118],
  ["POST", "/company/personnel-action-executions", route119],
  ["GET", "/company/personnel-action-requests", route120],
  ["POST", "/company/personnel-action-requests", route120],
  ["GET", "/company/personnel-actions", route121],
  ["GET", "/company/personnel-annotations", route122],
  ["GET", "/company/profile", route123],
  ["POST", "/company/profile", route123],
  ["GET", "/company/reporting-lines/:employeeCode", route124],
  ["GET", "/company/resource-history/:type/:resource", route125],
  ["GET", "/compliance/incident-deadlines", route126],
  ["GET", "/compliance/incidents", route132],
  ["POST", "/compliance/incidents", route132],
  ["GET", "/compliance/incidents/:incident", route131],
  ["GET", "/compliance/incidents/:incident/entries", route127],
  ["POST", "/compliance/incidents/:incident/entries", route127],
  ["POST", "/compliance/incidents/:incident/judgments", route128],
  ["POST", "/compliance/incidents/:incident/reminders", route129],
  ["POST", "/compliance/incidents/:incident/reports", route130],
  ["GET", "/compliance/privacy-notices", route133],
  ["POST", "/compliance/privacy-notices", route133],
  ["GET", "/compliance/privacy-provisions", route134],
  ["POST", "/compliance/privacy-provisions", route134],
  ["GET", "/compliance/privacy-requests", route139],
  ["POST", "/compliance/privacy-requests", route139],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route135],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route135],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route136],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route137],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route138],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route138],
  ["GET", "/compliance/whistleblowing-access-events", route140],
  ["GET", "/compliance/whistleblowing-designations", route141],
  ["POST", "/compliance/whistleblowing-designations", route141],
  ["POST", "/compliance/whistleblowing-entries", route142],
  ["GET", "/compliance/whistleblowing-exclusions", route143],
  ["POST", "/compliance/whistleblowing-exclusions", route143],
  ["POST", "/compliance/whistleblowing-follow-ups", route144],
  ["GET", "/compliance/whistleblowing-handlers", route145],
  ["GET", "/compliance/whistleblowing-notices", route146],
  ["POST", "/compliance/whistleblowing-notices", route146],
  ["GET", "/compliance/whistleblowing-report-contents", route147],
  ["POST", "/compliance/whistleblowing-report-revisions", route148],
  ["GET", "/compliance/whistleblowing-reports", route149],
  ["POST", "/compliance/whistleblowing-submissions", route150],
  ["GET", "/compliance/whistleblowing-summaries", route151],
  ["GET", "/external/affiliations", route157],
  ["POST", "/external/affiliations", route157],
  ["DELETE", "/external/affiliations/:affiliation", route156],
  ["GET", "/external/affiliations/:affiliation/notes", route153],
  ["POST", "/external/affiliations/:affiliation/notes", route153],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route152],
  ["GET", "/external/affiliations/:affiliation/roles", route155],
  ["POST", "/external/affiliations/:affiliation/roles", route155],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route154],
  ["GET", "/external/contacts", route159],
  ["POST", "/external/contacts", route159],
  ["DELETE", "/external/contacts/:contact", route158],
  ["GET", "/external/counterparties", route161],
  ["POST", "/external/counterparties", route161],
  ["DELETE", "/external/counterparties/:counterparty", route160],
  ["GET", "/external/organizations", route169],
  ["POST", "/external/organizations", route169],
  ["POST", "/external/organizations/registrations", route168],
  ["DELETE", "/external/organizations/:organization", route167],
  ["GET", "/external/organizations/:organization/chart", route162],
  ["GET", "/external/organizations/:organization/departments", route164],
  ["POST", "/external/organizations/:organization/departments", route164],
  ["DELETE", "/external/organizations/:organization/departments/:department", route163],
  ["GET", "/external/organizations/:organization/notes", route166],
  ["POST", "/external/organizations/:organization/notes", route166],
  ["DELETE", "/external/organizations/:organization/notes/:note", route165],
  ["GET", "/external/people", route174],
  ["POST", "/external/people", route174],
  ["POST", "/external/people/registrations", route173],
  ["DELETE", "/external/people/:person", route172],
  ["GET", "/external/people/:person/notes", route171],
  ["POST", "/external/people/:person/notes", route171],
  ["DELETE", "/external/people/:person/notes/:note", route170],
  ["GET", "/goal/objectives", route180],
  ["POST", "/goal/objectives", route180],
  ["GET", "/goal/objectives/indicators", route177],
  ["POST", "/goal/objectives/indicators", route177],
  ["DELETE", "/goal/objectives/indicators/:indicator", route176],
  ["GET", "/goal/objectives/measurements", route179],
  ["POST", "/goal/objectives/measurements", route179],
  ["DELETE", "/goal/objectives/measurements/:measurement", route178],
  ["DELETE", "/goal/objectives/:objective", route175],
  ["GET", "/governance/meetings", route185],
  ["POST", "/governance/meetings", route185],
  ["GET", "/governance/meetings/:meeting", route184],
  ["POST", "/governance/meetings/:meeting/minutes", route181],
  ["POST", "/governance/meetings/:meeting/resolutions", route182],
  ["POST", "/governance/meetings/:meeting/signatures", route183],
  ["GET", "/governance/regulations", route189],
  ["POST", "/governance/regulations", route189],
  ["GET", "/governance/regulations/effective", route188],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route186],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route186],
  ["GET", "/governance/regulations/:regulation/events", route187],
  ["POST", "/governance/regulations/:regulation/events", route187],
  ["GET", "/governance/resolution-articles", route190],
  ["POST", "/governance/resolution-articles", route190],
  ["GET", "/governance/resolution-inspections", route191],
  ["POST", "/governance/resolution-inspections", route191],
  ["GET", "/governance/shareholder-classes", route192],
  ["POST", "/governance/shareholder-classes", route192],
  ["GET", "/governance/shareholder-inspections", route193],
  ["POST", "/governance/shareholder-inspections", route193],
  ["GET", "/governance/shareholder-movements", route194],
  ["POST", "/governance/shareholder-movements", route194],
  ["GET", "/governance/shareholder-register", route195],
  ["GET", "/governance/shareholders", route198],
  ["POST", "/governance/shareholders", route198],
  ["GET", "/governance/shareholders/:shareholder", route197],
  ["POST", "/governance/shareholders/:shareholder/links", route196],
  ["GET", "/governance/written-resolutions", route201],
  ["POST", "/governance/written-resolutions", route201],
  ["GET", "/governance/written-resolutions/:writtenResolution", route200],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route199],
  ["GET", "/knowledge/announcements", route205],
  ["POST", "/knowledge/announcements", route205],
  ["DELETE", "/knowledge/announcements/:announcement", route204],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route202],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route202],
  ["POST", "/knowledge/announcements/:announcement/reminders", route203],
  ["GET", "/knowledge/documents", route207],
  ["POST", "/knowledge/documents", route207],
  ["DELETE", "/knowledge/documents/:document", route206],
  ["GET", "/safety/accidents", route209],
  ["POST", "/safety/accidents", route209],
  ["GET", "/safety/accidents/reports", route208],
  ["POST", "/safety/accidents/reports", route208],
  ["GET", "/safety/committees", route211],
  ["POST", "/safety/committees", route211],
  ["GET", "/safety/committees/meetings", route210],
  ["POST", "/safety/committees/meetings", route210],
  ["GET", "/safety/driving/alcohol-checks", route212],
  ["POST", "/safety/driving/alcohol-checks", route212],
  ["GET", "/safety/driving/detectors", route213],
  ["POST", "/safety/driving/detectors", route213],
  ["GET", "/safety/driving/logs", route214],
  ["POST", "/safety/driving/logs", route214],
  ["GET", "/safety/driving/maintenances", route215],
  ["POST", "/safety/driving/maintenances", route215],
  ["GET", "/safety/driving/managers", route216],
  ["POST", "/safety/driving/managers", route216],
  ["GET", "/safety/health/access-events", route217],
  ["GET", "/safety/health/designations", route218],
  ["POST", "/safety/health/designations", route218],
  ["GET", "/safety/health/records", route220],
  ["POST", "/safety/health/records", route220],
  ["GET", "/safety/health/records/:record", route219],
  ["GET", "/support/inquiries", route226],
  ["POST", "/support/inquiries", route226],
  ["GET", "/support/inquiries/disclosure", route225],
  ["GET", "/support/inquiries/:inquiry/entries", route221],
  ["POST", "/support/inquiries/:inquiry/entries", route221],
  ["POST", "/support/inquiries/:inquiry/erasure", route222],
  ["GET", "/support/inquiries/:inquiry/harassment", route223],
  ["POST", "/support/inquiries/:inquiry/harassment", route223],
  ["GET", "/support/inquiries/:inquiry/links", route224],
  ["POST", "/support/inquiries/:inquiry/links", route224],
  ["GET", "/system/accounts", route234],
  ["POST", "/system/accounts", route234],
  ["GET", "/system/accounts/:accountId", route233],
  ["PATCH", "/system/accounts/:accountId", route233],
  ["GET", "/system/accounts/:accountId/identities", route228],
  ["POST", "/system/accounts/:accountId/identities", route228],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route227],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route227],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route229],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route230],
  ["GET", "/system/accounts/:accountId/role-bindings", route232],
  ["POST", "/system/accounts/:accountId/role-bindings", route232],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route231],
  ["POST", "/system/attachments", route239],
  ["POST", "/system/attachments/purge-unlinked", route238],
  ["GET", "/system/attachments/:attachmentId", route237],
  ["GET", "/system/attachments/:attachmentId/preservations", route236],
  ["POST", "/system/attachments/:attachmentId/preservations", route236],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route235],
  ["GET", "/system/audit-disclosure-policies", route240],
  ["POST", "/system/audit-disclosure-policies", route240],
  ["GET", "/system/audit-events", route242],
  ["GET", "/system/audit-events/:eventId", route241],
  ["POST", "/system/auth/password/reset", route243],
  ["PATCH", "/system/auth/password/reset", route243],
  ["GET", "/system/batch-jobs", route244],
  ["POST", "/system/bootstrap", route245],
  ["GET", "/system/connectors", route247],
  ["POST", "/system/connectors", route247],
  ["PATCH", "/system/connectors/:connectorId", route246],
  ["GET", "/system/health", route248],
  ["POST", "/system/machine-sessions", route249],
  ["GET", "/system/notifications", route251],
  ["POST", "/system/notifications", route251],
  ["PATCH", "/system/notifications", route251],
  ["GET", "/system/notifications/unread-count", route252],
  ["GET", "/system/notifications/:notification", route250],
  ["PATCH", "/system/notifications/:notification", route250],
  ["DELETE", "/system/notifications/:notification", route250],
  ["POST", "/system/passkey-recoveries", route253],
  ["GET", "/system/permission-definitions", route254],
  ["GET", "/system/principals", route258],
  ["POST", "/system/principals", route258],
  ["GET", "/system/principals/:principalId", route257],
  ["PATCH", "/system/principals/:principalId", route257],
  ["GET", "/system/principals/:principalId/machine-credentials", route256],
  ["POST", "/system/principals/:principalId/machine-credentials", route256],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route255],
  ["GET", "/system/proposals/:number/versions/:version", route259],
  ["GET", "/system/roles", route261],
  ["POST", "/system/roles", route261],
  ["GET", "/system/roles/:roleId", route260],
  ["PATCH", "/system/roles/:roleId", route260],
  ["DELETE", "/system/roles/:roleId", route260],
  ["POST", "/system/step-up-grants", route262],
  ["GET", "/talent/development", route264],
  ["POST", "/talent/development", route264],
  ["DELETE", "/talent/development/:development", route263],
  ["GET", "/talent/meetings", route266],
  ["POST", "/talent/meetings", route266],
  ["DELETE", "/talent/meetings/:meeting", route265],
  ["GET", "/talent/recognition", route268],
  ["POST", "/talent/recognition", route268],
  ["DELETE", "/talent/recognition/:recognition", route267],
  ["GET", "/talent/recruitments/applications", route269],
  ["POST", "/talent/recruitments/applications", route269],
  ["GET", "/talent/recruitments/erasures", route270],
  ["POST", "/talent/recruitments/erasures", route270],
  ["GET", "/talent/recruitments/postings", route271],
  ["POST", "/talent/recruitments/postings", route271],
  ["GET", "/talent/responses", route273],
  ["POST", "/talent/responses", route273],
  ["DELETE", "/talent/responses/:response", route272],
  ["GET", "/talent/reviews/cycles", route275],
  ["POST", "/talent/reviews/cycles", route275],
  ["GET", "/talent/reviews/cycles/:cycle", route274],
  ["GET", "/talent/reviews/sheets", route279],
  ["POST", "/talent/reviews/sheets", route279],
  ["GET", "/talent/reviews/sheets/:sheet", route278],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route276],
  ["GET", "/talent/reviews/sheets/:sheet/history", route277],
  ["GET", "/talent/surveys", route281],
  ["POST", "/talent/surveys", route281],
  ["DELETE", "/talent/surveys/:survey", route280],
  ["GET", "/work/plans/phases", route284],
  ["POST", "/work/plans/phases", route284],
  ["DELETE", "/work/plans/phases/:phase", route283],
  ["GET", "/work/plans/phases/:phase/impact", route282],
  ["GET", "/work/plans/reports", route286],
  ["POST", "/work/plans/reports", route286],
  ["DELETE", "/work/plans/reports/:report", route285],
  ["GET", "/work/projects", route288],
  ["POST", "/work/projects", route288],
  ["DELETE", "/work/projects/:record", route287],
  ["GET", "/work/routines/definitions", route291],
  ["POST", "/work/routines/definitions", route291],
  ["DELETE", "/work/routines/definitions/:slug", route290],
  ["POST", "/work/routines/definitions/:slug/replacement", route289],
  ["GET", "/work/routines/runs", route293],
  ["POST", "/work/routines/runs", route293],
  ["DELETE", "/work/routines/runs/:run", route292],
  ["GET", "/work/tasks", route305],
  ["POST", "/work/tasks", route305],
  ["GET", "/work/tasks/:task", route304],
  ["DELETE", "/work/tasks/:task", route304],
  ["POST", "/work/tasks/:task/accept", route294],
  ["POST", "/work/tasks/:task/approve", route295],
  ["POST", "/work/tasks/:task/cancel", route296],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route297],
  ["POST", "/work/tasks/:task/handovers", route300],
  ["POST", "/work/tasks/:task/handovers/accept", route298],
  ["POST", "/work/tasks/:task/handovers/decline", route299],
  ["GET", "/work/tasks/:task/history", route301],
  ["POST", "/work/tasks/:task/results", route302],
  ["POST", "/work/tasks/:task/return", route303],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
