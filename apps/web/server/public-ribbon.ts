import { cache } from "react";
import { addDays, todayInBudapest } from "@churchy/hu";
import { resolveDays } from "@churchy/schedule";
import { RIBBON_LOOKAHEAD_DAYS, buildRibbon, type RibbonGroup } from "@/lib/ujsag/ribbon";
import { scheduleInput, serviceTypeLabel } from "@/lib/service-schedule/view";
import { getRequestNow } from "@/server/clock";
import { getPublicSite } from "@/server/public-seo";
import { getRequestRepositories } from "@/server/repositories";

/**
 * The service ribbon of the request's church (Újság, theme B): what is left of today and the next
 * Sunday, resolved by the schedule engine at the request's clock. Null without the schedule module
 * or without any service in range. Memoized per request, so every page's masthead shares one read.
 */
export const getServiceRibbon = cache(async (): Promise<RibbonGroup[] | null> => {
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
  const days = resolveDays(
    scheduleInput({ locations, data }),
    today,
    addDays(today, RIBBON_LOOKAHEAD_DAYS),
    { includeCancelled: true },
  );
  const { serviceTypes } = site.config;
  const groups = buildRibbon(days, {
    today,
    nowMs: now.getTime(),
    label: (service) => service.title ?? serviceTypeLabel(service.serviceType, serviceTypes),
  });
  return groups.length > 0 ? groups : null;
});
