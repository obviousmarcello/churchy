import { defineTemplate } from "../define";
import { numberOf, textOf } from "../params";

/**
 * The daily digest (D-54 AC3): the unread notifications of the last 24 hours the person chose to
 * get as a digest. It carries counts per kind only (`kinds` = `kind:n,kind:n`) and a link, never
 * the content of any notification.
 */
export const NotifyDigest = defineTemplate("notify.digest", {
  values: (params) => ({ count: String(numberOf(params, "count") ?? 0) }),
  facts: (params, t) =>
    (textOf(params, "kinds") ?? "")
      .split(",")
      .flatMap((part) => {
        const [kind, n] = part.split(":");
        const count = Number(n);
        return kind && /^[A-Za-z]+$/.test(kind) && Number.isFinite(count)
          ? [{ label: t(`notify.kinds.${kind}`), value: String(count) }]
          : [];
      }),
});
