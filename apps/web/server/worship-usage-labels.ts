import { getT } from "@/i18n/server";

/** Translator of the song rights statuses (the song form's labels), for the report and its CSV. */
export async function getRightsLabel(): Promise<(status: string) => string> {
  const t = await getT("munkater.songs.form");
  const labels: Record<string, string> = {
    public_domain: t("rightsStatuses.public_domain"),
    licensed: t("rightsStatuses.licensed"),
    permitted: t("rightsStatuses.permitted"),
    partial: t("rightsStatuses.partial"),
    unknown: t("rightsStatuses.unknown"),
  };
  return (status) => labels[status] ?? labels["unknown"] ?? "";
}
