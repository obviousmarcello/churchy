import type { EmailTemplate } from "./define";
import { BillingPaymentFailed, MemberInvitation } from "./templates/account";
import {
  AssignmentDeclined,
  AssignmentReminder,
  AssignmentRequested,
  AssignmentSwapAccepted,
  AssignmentSwapLeader,
  AssignmentSwapRequested,
} from "./templates/assignment";
import { BoardPublished } from "./templates/board";
import {
  BookingConflict,
  BookingDailyList,
  BookingDecided,
  BookingHoldExpired,
  BookingRequested,
} from "./templates/booking";
import { ContactMessage } from "./templates/contact";
import { MusicEventAdded, MusicEventReminder, MusicSetlist } from "./templates/music";
import { EventInvitation, EventReminder } from "./templates/event";
import {
  HrSlaOverdue,
  HrSlaReminder,
  HrTicketCreated,
  HrTicketReceived,
  HrTicketUpdated,
} from "./templates/hr";
import { NotifyDigest } from "./templates/notify";
import { PlanApproved, PlanMention, PlanReviewRequested } from "./templates/plan";
import { ServiceCancelled, ServiceMoved, ServicePlanChanged } from "./templates/service";
import { RequestConfirmation, RequestOfficeNotification } from "./templates/request";
import type { EmailTemplateKey } from "./types";

/** One template per outbox template key (the type forces the table to stay complete). */
export const EMAIL_TEMPLATES: Readonly<Record<EmailTemplateKey, EmailTemplate>> = {
  "request.officeNotification": RequestOfficeNotification,
  "request.confirmation": RequestConfirmation,
  "hr.ticketCreated": HrTicketCreated,
  "hr.ticketReceived": HrTicketReceived,
  "hr.ticketUpdated": HrTicketUpdated,
  "hr.slaReminder": HrSlaReminder,
  "hr.slaOverdue": HrSlaOverdue,
  "event.invitation": EventInvitation,
  "event.reminder": EventReminder,
  "assignment.requested": AssignmentRequested,
  "assignment.swapRequested": AssignmentSwapRequested,
  "assignment.swapAccepted": AssignmentSwapAccepted,
  "assignment.reminder": AssignmentReminder,
  "assignment.declined": AssignmentDeclined,
  "assignment.swapLeader": AssignmentSwapLeader,
  "booking.requested": BookingRequested,
  "booking.decided": BookingDecided,
  "booking.holdExpired": BookingHoldExpired,
  "booking.conflict": BookingConflict,
  "booking.dailyList": BookingDailyList,
  "plan.reviewRequested": PlanReviewRequested,
  "plan.approved": PlanApproved,
  "plan.mention": PlanMention,
  "member.invitation": MemberInvitation,
  "billing.paymentFailed": BillingPaymentFailed,
  "contact.message": ContactMessage,
  "music.eventAdded": MusicEventAdded,
  "music.eventReminder": MusicEventReminder,
  "music.setlist": MusicSetlist,
  "board.published": BoardPublished,
  "notify.digest": NotifyDigest,
  "service.cancelled": ServiceCancelled,
  "service.moved": ServiceMoved,
  "service.planChanged": ServicePlanChanged,
};

export function isEmailTemplateKey(value: string): value is EmailTemplateKey {
  return Object.hasOwn(EMAIL_TEMPLATES, value);
}
