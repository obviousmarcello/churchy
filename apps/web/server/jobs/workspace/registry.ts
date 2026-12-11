import type { JobContext, JobResult } from "./runner";
import { digestJob } from "./digest";
import { roomDailyListJob } from "./rooms-daily-list";
import { roomHoldExpiryJob } from "./rooms-hold-expiry";
import { roomServiceBlocksJob } from "./rooms-service-blocks";
import { occurrenceMaterializeJob, occurrenceSyncJob } from "./occurrences";
import { planAutoLockJob, planChangeSummaryJob } from "./plan-lock";
import { rotaRemindersJob } from "./rota-reminders";
import { eventRemindersJob } from "./event-reminders";
import { hrSlaJob } from "./hr-sla";

/** A scheduled workspace job: `run` works on one tenant; the runner calls it for every tenant. */
export type WorkspaceJob = {
  /** pg-boss queue name, also the namespace of its `jobMarkers` keys. */
  queue: string;
  /** Cron expression, evaluated in Europe/Budapest. */
  cron: string;
  run(job: JobContext): Promise<JobResult>;
};

/** Every workspace job; each job module adds one line here. */
export const WORKSPACE_JOBS: WorkspaceJob[] = [
  digestJob,
  roomHoldExpiryJob,
  roomServiceBlocksJob,
  roomDailyListJob,
  occurrenceMaterializeJob,
  occurrenceSyncJob,
  planAutoLockJob,
  planChangeSummaryJob,
  rotaRemindersJob,
  eventRemindersJob,
  hrSlaJob,
];
