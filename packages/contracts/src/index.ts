// @churchy/contracts — Zod schemas, repository interfaces and the adapter registry (D-90).
// Contract-test helpers live in the separate entry `@churchy/contracts/testing`.
export * from "./primitives";
export * from "./errors";
export * from "./roles";
export * from "./ctx";
export * from "./common";
export * from "./registry";

export * from "./modules/tenants";
export * from "./modules/members";
export * from "./modules/billing";
export * from "./modules/organizations";
export * from "./modules/locations";
export * from "./modules/schedule";
export * from "./modules/announcements";
export * from "./modules/news";
export * from "./modules/events";
export * from "./modules/pages";
export * from "./modules/media";
export * from "./modules/people";
export * from "./modules/teams";
export * from "./modules/requests";
export * from "./modules/rooms";
export * from "./modules/bookings";
export * from "./modules/songs";
export * from "./modules/attachments";
export * from "./modules/service-plans";
export * from "./modules/assignments";
export * from "./modules/hr";
export * from "./modules/absences";
export * from "./modules/notifications";
export * from "./modules/outbox";
export * from "./modules/contact";
export * from "./modules/documents";
export * from "./modules/board";
export * from "./modules/job-markers";
export * from "./modules/import";
