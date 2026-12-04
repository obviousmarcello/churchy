import { cache } from "react";
import { liturgicalDay, publicHoliday } from "@churchy/calendar";
import { todayInBudapest } from "@churchy/hu";
import { resolveWeek, weekOf } from "@/lib/service-schedule/view";
import { buildNextServices, type NextServicesView } from "@/lib/home/next-services";
import { getRequestNow } from "@/server/clock";
import { getPublicSite } from "@/server/public-seo";
import { getRequestRepositories } from "@/server/repositories";

/**
 * "Next services" of the request's church at the request's clock (D-10), memoized per request so
 * the block and the live banner share one resolution. Null when the church has no schedule
 * module. Read through the repositories as an anonymous visitor.
 */
export const getHomeNextServices = cache(async (): Promise<NextServicesView | null> => {
  const [site, repos, now] = await Promise.all([
    getPublicSite(),
    getRequestRepositories(),
    getRequestNow(),
  ]);
  if (site === null || !site.config.modules.schedule) return null;
  const [locations, data] = await Promise.all([
    repos.locations.list(site.ctx),
    repos.schedule.getScheduleData(site.ctx),
  ]);
  return buildNextServices({ locations, data }, now);
});

/**
 * The current Monday-first week of the request's church, resolved by the schedule engine with the
 * day's liturgical name (Tábla's home unfolds it in place). Null without the schedule module.
 */
export const getHomeWeek = cache(async () => {
  const [site, repos, now] = await Promise.all([
    getPublicSite(),
    getRequestRepositories(),
    getRequestNow(),
  ]);
  if (site === null || !site.config.modules.schedule) return null;
  const [locations, data] = await Promise.all([
    repos.locations.list(site.ctx),
    repos.schedule.getScheduleData(site.ctx),
  ]);
  const today = todayInBudapest(now);
  const week = weekOf(today, today);
  const family = site.config.calendarFamily;
  const days = resolveWeek({ locations, data }, week, {
    dayContext: (date) => {
      const day = liturgicalDay(date, family);
      const holiday = publicHoliday(date);
      return {
        ...(day.name !== null && (day.isSunday || day.isNotable)
          ? { liturgicalDayName: day.name }
          : {}),
        ...(holiday ? { publicHolidayName: holiday.name } : {}),
      };
    },
  });
  return { week, days, locations, today };
});
