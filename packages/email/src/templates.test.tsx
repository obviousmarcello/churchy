import { describe, expect, it } from "vitest";
import {
  EMAIL_TEMPLATES,
  EMAIL_TEMPLATE_KEYS,
  REFERENCE_ONLY_TEMPLATES,
  absoluteLink,
  isEmailTemplateKey,
  renderEmail,
  renderPush,
  type EmailParams,
  type EmailTemplateKey,
} from "./index";
import { catalog, contextFor, type TestDenomination } from "./testing";

/** Realistic params per template, as the mock adapter writes them to the outbox. */
const PARAMS: Record<EmailTemplateKey, EmailParams> = {
  "request.officeNotification": {
    reference: "KER-2026-0042",
    link: "/munkater/weboldal/kerelmek/req-m1",
  },
  "request.confirmation": { reference: "KER-2026-0042" },
  "hr.ticketCreated": { reference: "HR-2026-0007", link: "/munkater/hr/hr-m1" },
  "hr.ticketReceived": { reference: "HR-2026-0007", link: "/munkater/hr/hr-m1" },
  "hr.ticketUpdated": { reference: "HR-2026-0007", link: "/munkater/hr/hr-m1" },
  "hr.slaReminder": { reference: "HR-2026-0007", link: "/munkater/hr/hr-m1" },
  "hr.slaOverdue": { reference: "HR-2026-0007", link: "/munkater/hr/hr-m1" },
  "event.invitation": {
    eventId: "ev-1",
    startsAt: "2026-11-29T09:00:00Z",
    link: "/munkater/naptar/ev-1",
  },
  "event.reminder": {
    eventId: "ev-1",
    startsAt: "2026-11-29T09:00:00Z",
    link: "/munkater/naptar/ev-1",
  },
  "assignment.reminder": {
    assignmentId: "as-1",
    startsAt: "2026-11-15T17:00:00Z",
    link: "/munkater/beosztas/as-1",
    acceptLink: "/valasz/token-a",
    declineLink: "/valasz/token-d",
  },
  "assignment.declined": {
    assignmentId: "as-1",
    startsAt: "2026-11-15T17:00:00Z",
    link: "/munkater/beosztas/as-1",
  },
  "assignment.swapLeader": {
    assignmentId: "as-1",
    startsAt: "2026-11-15T17:00:00Z",
    link: "/munkater/beosztas/as-1",
  },
  "booking.holdExpired": {
    bookingId: "bk-1",
    room: "Kistermi",
    startsAt: "2026-11-20T17:00:00Z",
    link: "/munkater/foglalas/bk-1",
  },
  "booking.conflict": {
    bookingId: "bk-1",
    room: "Kistermi",
    service: "Vasárnapi alkalom",
    startsAt: "2026-11-20T17:00:00Z",
    link: "/munkater/foglalas/bk-1",
  },
  "booking.dailyList": {
    date: "2026. november 20., péntek",
    count: 2,
    list: "17:00–18:30\t16:45\tKistermi\tIfjúsági óra\t12\tKörben a székek\n19:00–20:00\t18:45\tNagyterem\tKóruspróba\t\t",
    link: "/munkater/foglalas",
  },
  "notify.digest": {
    count: 3,
    kinds: "assignmentRequest:2,mention:1",
    link: "/munkater/ertesitesek",
  },
  "service.cancelled": {
    startsAt: "2026-11-15T17:00:00Z",
    link: "/munkater/liturgia/pl-1",
  },
  "service.moved": {
    startsAt: "2026-11-15T17:00:00Z",
    newStartsAt: "2026-11-22T17:00:00Z",
    link: "/munkater/liturgia/pl-1",
  },
  "service.planChanged": {
    startsAt: "2026-11-15T17:00:00Z",
    added: 2,
    removed: 1,
    moved: 3,
    keyChanges: 0,
    link: "/munkater/liturgia/pl-1",
  },
  "assignment.requested": {
    assignmentId: "as-1",
    startsAt: "2026-11-15T17:00:00Z",
    link: "/munkater/beosztas/as-1",
  },
  "assignment.swapRequested": {
    assignmentId: "as-1",
    startsAt: "2026-11-15T17:00:00Z",
    link: "/munkater/beosztas/as-1",
  },
  "assignment.swapAccepted": {
    assignmentId: "as-1",
    startsAt: "2026-11-15T17:00:00Z",
    link: "/munkater/beosztas/as-1",
  },
  "booking.requested": { bookingId: "bk-1", link: "/munkater/termek/foglalasok/bk-1" },
  "booking.decided": {
    bookingId: "bk-1",
    decision: "approved",
    link: "/munkater/termek/foglalasok/bk-1",
  },
  "plan.reviewRequested": { planId: "pl-1", link: "/munkater/szolgalatok/pl-1" },
  "plan.approved": { planId: "pl-1", link: "/munkater/szolgalatok/pl-1" },
  "plan.mention": { planId: "pl-1", link: "/munkater/szolgalatok/pl-1" },
  "music.eventAdded": {
    eventId: "ev-1",
    startsAt: "2026-11-29T09:00:00Z",
    link: "/munkater/esemenyek/ev-1",
  },
  "music.eventReminder": {
    eventId: "ev-1",
    startsAt: "2026-11-29T09:00:00Z",
    link: "/munkater/esemenyek/ev-1",
  },
  "music.setlist": {
    eventId: "ev-1",
    startsAt: "2026-11-29T09:00:00Z",
    link: "/munkater/esemenyek/ev-1",
  },
  "board.published": {
    postId: "board-1",
    requiresConfirmation: true,
    link: "/munkater/hirek/board-1",
  },
  "member.invitation": { link: "/belepes" },
  "billing.paymentFailed": { link: "/munkater/beallitasok/szamlazas" },
  "contact.message": {
    reference: "KAP-2026-0007",
    name: "Minta Mária",
    email: "minta.maria@example.test",
    phone: "+36301234567",
    subject: "Érdeklődés",
    message: "Első sor.\nMásodik sor.",
  },
};

const MESSAGE_PARTS = ["subject", "preheader", "heading", "body", "cta", "pushTitle", "pushBody"];

/** HTML to text, enough to search for content without markup noise. */
const visibleText = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

describe("template catalog", () => {
  it("has one template per outbox key", () => {
    expect(Object.keys(EMAIL_TEMPLATES).sort()).toEqual([...EMAIL_TEMPLATE_KEYS].sort());
    expect(Object.keys(PARAMS).sort()).toEqual([...EMAIL_TEMPLATE_KEYS].sort());
    for (const key of EMAIL_TEMPLATE_KEYS) expect(isEmailTemplateKey(key)).toBe(true);
    expect(isEmailTemplateKey("request.unknown")).toBe(false);
    expect(isEmailTemplateKey("toString")).toBe(false);
  });

  // Informal address (tegező) everywhere, emails included (decision 2026-11-24).
  it("has Hungarian copy in messages/hu.json for every template, in the informal address", () => {
    const email = catalog["email"] as Record<string, Record<string, Record<string, string>>>;
    for (const key of EMAIL_TEMPLATE_KEYS) {
      const [family, name] = key.split(".") as [string, string];
      for (const part of MESSAGE_PARTS) {
        const text = email[family]?.[name]?.[part];
        expect(typeof text, `email.${key}.${part}`).toBe("string");
        expect(text, `email.${key}.${part}`).not.toMatch(
          /(?<!\p{L})(Ön|Önt|Önnek|Öntől|Önnel|Önök|kérjük|kérelmét|ügyét|ügye|ügyében)(?!\p{L})/iu,
        );
      }
    }
  });
});

describe("rendering through React Email", () => {
  for (const key of EMAIL_TEMPLATE_KEYS) {
    it(`${key}: renders HTML and plain text with the Hungarian copy`, async () => {
      const ctx = contextFor();
      const mail = await renderEmail(key, PARAMS[key], ctx);

      expect(mail.subject).toBe(EMAIL_TEMPLATES[key].subject(PARAMS[key], ctx));
      expect(mail.subject.length).toBeGreaterThan(5);
      expect(mail.html).toMatch(/^<!DOCTYPE html/i);
      expect(mail.html).toContain('lang="hu"');
      expect(visibleText(mail.html)).toContain("Belvárosi Plébánia");
      expect(mail.text).toContain("Belvárosi Plébánia");
      expect(mail.text).not.toMatch(/<[a-z]+[ >]/i);

      expect(visibleText(mail.html)).toContain("Churchy");
      if (mail.link) {
        expect(visibleText(mail.html)).toContain(ctx.t(`${key}.cta`));
        expect(mail.html).toContain(mail.link);
        expect(mail.text).toContain(mail.link);
        expect(mail.link.startsWith("https://demo.churchy.test/")).toBe(true);
      }
    });

    it(`${key}: has a push title and body`, () => {
      const push = renderPush(key, PARAMS[key], contextFor());
      expect(push.title.length).toBeGreaterThan(2);
      expect(push.body.length).toBeGreaterThan(5);
    });
  }

  it("shows the assignment time in Hungarian, in Budapest time", async () => {
    const mail = await renderEmail(
      "assignment.requested",
      PARAMS["assignment.requested"]!,
      contextFor(),
    );
    expect(mail.subject).toBe("Új szolgálati beosztás: 2026. november 15., vasárnap, 18:00");
    expect(visibleText(mail.html)).toContain("2026. november 15., vasárnap, 18:00");
  });

  it("shows the booking decision", async () => {
    const ctx = contextFor();
    const approved = await renderEmail("booking.decided", PARAMS["booking.decided"]!, ctx);
    expect(approved.subject).toBe("Döntés született a foglalásodról: Jóváhagyva");
    const rejected = await renderEmail(
      "booking.decided",
      { bookingId: "bk-1", decision: "rejected", link: "/x" },
      ctx,
    );
    expect(rejected.subject).toBe("Döntés született a foglalásodról: Elutasítva");
  });

  it("renders without optional params (no time, no link)", async () => {
    const ctx = contextFor();
    const mail = await renderEmail("assignment.requested", {}, ctx);
    expect(mail.link).toBeNull();
    // No call to action: no button (the footer's settings link is the only link left).
    expect(mail.html).not.toContain(`class="em-btn em-btn-cell"`);
    expect(mail.html).not.toContain("v:roundrect");
    expect(renderPush("assignment.requested", {}, ctx).link).toBeNull();
  });

  it("uses the denomination's own terms, never a hard-coded one", async () => {
    const subjects = {} as Record<TestDenomination, string>;
    for (const denomination of ["rk", "ref", "bapt"] as const) {
      subjects[denomination] = (
        await renderEmail(
          "plan.reviewRequested",
          PARAMS["plan.reviewRequested"]!,
          contextFor(denomination),
        )
      ).subject;
    }
    expect(subjects.rk).toBe("Jóváhagyásra vár a szentmise terve");
    expect(subjects.ref).toBe("Jóváhagyásra vár az istentisztelet terve");
    expect(subjects.bapt).toBe("Jóváhagyásra vár az istentisztelet terve");
    for (const key of ["plan.approved", "plan.mention"] as const) {
      const reformed = await renderEmail(key, PARAMS[key], contextFor("ref"));
      expect(reformed.html.toLowerCase()).not.toContain("szentmise");
      expect(reformed.text.toLowerCase()).not.toContain("szentmise");
    }
  });
});

describe("frame", () => {
  const params = PARAMS["hr.ticketCreated"];

  it("is a 600 px table layout with inline styles and a Figtree-first system font stack", async () => {
    const { html } = await renderEmail("hr.ticketCreated", params, contextFor());
    expect(html).toContain("max-width:600px");
    expect(html).toContain('role="presentation"');
    expect(html).toMatch(/font-family:Figtree, system-ui,/);
    expect(html).not.toMatch(/<img|url\(/);
  });

  it("is safe in dark mode: scheme meta, a dark palette and no pure black or white", async () => {
    const { html } = await renderEmail("hr.ticketCreated", params, contextFor());
    expect(html).toContain('<meta name="color-scheme" content="light dark"/>');
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html.toLowerCase()).not.toMatch(/#000000|#000(?![0-9a-f])|#fff(?![0-9a-f])/);
    // The sheet and the ink are the product's near-white and near-black.
    expect(html).toContain("background-color:#fcfdfc");
    expect(html).toContain("color:#131a16");
  });

  it("has one bulletproof primary button (green, 6 px radius, Outlook VML) and no pills", async () => {
    const { html } = await renderEmail("hr.ticketCreated", params, contextFor());
    expect(html.match(/class="em-btn em-btn-cell"/g)).toHaveLength(1);
    expect(html).toContain("background-color:#005f3f;border-radius:6px");
    expect(html).toContain("<!--[if mso]><v:roundrect");
    expect(html).toContain('href="https://demo.churchy.test/munkater/hr/hr-m1"');
    expect(html).not.toMatch(/border-radius:(999|\d{2,}px)/);
  });

  it("sets the reference number in tabular figures", async () => {
    const { html } = await renderEmail("hr.ticketCreated", params, contextFor());
    expect(html).toMatch(/font-variant-numeric:tabular-nums[^>]*>HR-2026-0007</);
  });

  it("explains why the message arrived and how to change notifications, by audience", async () => {
    const ctx = contextFor();
    const settings = "https://demo.churchy.test/munkater/ertesitesek";
    const member = await renderEmail("hr.ticketCreated", params, ctx);
    expect(visibleText(member.html)).toContain(ctx.t("layout.why.member"));
    expect(member.html).toContain(`href="${settings}"`);
    expect(member.text).toContain(settings);

    const office = await renderEmail("contact.message", PARAMS["contact.message"], ctx);
    expect(visibleText(office.html)).toContain(ctx.t("layout.why.office"));
    expect(office.html).toContain(`href="${settings}"`);

    // People without an account cannot change anything: no settings link.
    for (const key of ["request.confirmation", "member.invitation"] as const) {
      const mail = await renderEmail(key, PARAMS[key], ctx);
      expect(mail.html, key).not.toContain(settings);
      expect(mail.text, key).not.toContain(settings);
    }
    const visitor = await renderEmail("request.confirmation", PARAMS["request.confirmation"], ctx);
    expect(visibleText(visitor.html)).toContain(ctx.t("layout.why.visitor"));
  });

  it("lays the plain text out cleanly: no upper-casing, aligned facts, the link once", async () => {
    const ctx = contextFor();
    const mail = await renderEmail("hr.ticketCreated", params, ctx);
    const rule = "-".repeat(40);
    expect(mail.text).toBe(
      [
        "Belvárosi Plébánia  ·  Churchy",
        rule,
        ctx.t("hr.ticketCreated.heading"),
        ctx.t("hr.ticketCreated.body"),
        "Hivatkozási szám: HR-2026-0007\nKategória:        Munkatársi ügy",
        `${ctx.t("hr.ticketCreated.cta")}:\nhttps://demo.churchy.test/munkater/hr/hr-m1`,
        rule,
        [
          ctx.t("layout.why.member"),
          `${ctx.t("layout.settingsText")} https://demo.churchy.test/munkater/ertesitesek`,
          ctx.t("layout.footerNotice"),
        ].join("\n"),
      ].join("\n\n") + "\n",
    );
    expect(mail.text.match(/munkater\/hr\/hr-m1/g)).toHaveLength(1);
  });
});

describe("contact.message", () => {
  const params = PARAMS["contact.message"];

  it("delivers the visitor's message to the office, with the sender's details", async () => {
    const mail = await renderEmail("contact.message", params, contextFor());
    const text = visibleText(mail.html);
    for (const expected of [
      "KAP-2026-0007",
      "Minta Mária",
      "minta.maria@example.test",
      "+36 30 123 4567",
      "Érdeklődés",
      "Első sor.",
      "Második sor.",
    ]) {
      expect(text, expected).toContain(expected);
      expect(mail.text, expected).toContain(expected);
    }
    // Line breaks of the message survive in the HTML.
    expect(mail.html).toContain("white-space:pre-line");
    expect(mail.link).toBeNull();
  });

  it("keeps the subject line and the push notification free of the message content", async () => {
    const ctx = contextFor();
    const mail = await renderEmail("contact.message", params, ctx);
    const push = renderPush("contact.message", params, ctx);
    expect(mail.subject).toBe("Új üzenet a honlapról: KAP-2026-0007");
    for (const field of [mail.subject, push.title, push.body]) {
      for (const secret of ["Minta Mária", "minta.maria", "Érdeklődés", "Első sor"]) {
        expect(field).not.toContain(secret);
      }
    }
  });

  it("omits the phone row when no phone was given", async () => {
    const mail = await renderEmail("contact.message", { ...params, phone: null }, contextFor());
    expect(visibleText(mail.html)).not.toContain("Telefonszám");
  });

  it("is not a reference-only template", () => {
    expect(REFERENCE_ONLY_TEMPLATES as readonly string[]).not.toContain("contact.message");
  });
});

describe("links", () => {
  it("accepts app paths only", () => {
    const base = "https://demo.churchy.test";
    expect(absoluteLink("/munkater/weboldal/kerelmek/1", base)).toBe(
      "https://demo.churchy.test/munkater/weboldal/kerelmek/1",
    );
    for (const bad of [
      "https://evil.example/x",
      "//evil.example/x",
      "javascript:alert(1)",
      "admin/kerelmek",
      "",
      null,
      42,
      undefined,
    ]) {
      expect(absoluteLink(bad, base), String(bad)).toBeNull();
    }
    expect(absoluteLink("/x", "not a url")).toBeNull();
  });

  it("never turns a hostile link param into a link", async () => {
    const mail = await renderEmail(
      "member.invitation",
      { link: "javascript:alert(1)" },
      contextFor(),
    );
    expect(mail.link).toBeNull();
    expect(mail.html).not.toContain("javascript:");
  });
});

/**
 * D-91 AC / CLAUDE.md: emails about requests and HR tickets contain ONLY the reference number, the
 * category and a link. The test feeds the templates params that carry content and proves none of
 * it appears, and that the templates never even read it.
 */
describe("request and HR mails carry only reference, category and link", () => {
  const SECRETS = {
    name: "Titkos Tivadar",
    email: "titkos.tivadar@example.test",
    phone: "+36 30 000 0000",
    note: "TITKOS-KERELEM-SZOVEG",
    subject: "TITKOS-TARGY",
    content: "TITKOS-TARTALOM",
    health: "TITKOS-EGESZSEGUGYI-ADAT",
    leaveDays: 987654,
  };
  const ALLOWED = new Set(["reference", "link"]);

  for (const key of REFERENCE_ONLY_TEMPLATES) {
    describe(key, () => {
      const reference = "KER-2026-0042";
      const params: EmailParams = {
        reference,
        link: "/munkater/weboldal/kerelmek/req-m1",
        ...SECRETS,
      };

      it("never reads any param except reference and link", async () => {
        const read = new Set<string>();
        const spy = new Proxy(params, {
          get(target, prop, receiver) {
            if (typeof prop === "string") read.add(prop);
            return Reflect.get(target, prop, receiver);
          },
          has(target, prop) {
            if (typeof prop === "string") read.add(prop);
            return Reflect.has(target, prop);
          },
          ownKeys(target) {
            read.add("<enumerated>");
            return Reflect.ownKeys(target);
          },
        });
        const ctx = contextFor();
        await renderEmail(key, spy, ctx);
        renderPush(key, spy, ctx);
        EMAIL_TEMPLATES[key].subject(spy, ctx);
        expect([...read].filter((name) => !ALLOWED.has(name))).toEqual([]);
      });

      it("shows the reference, the category and the link, and none of the submitted content", async () => {
        const ctx = contextFor();
        const mail = await renderEmail(key, params, ctx);
        const push = renderPush(key, params, ctx);
        const everything = [mail.subject, mail.html, mail.text, push.title, push.body].join("\n");

        expect(everything).toContain(reference);
        const category = ctx.t(
          key.startsWith("hr.") ? "labels.categoryHr" : "labels.categoryRequest",
        );
        expect(visibleText(mail.html)).toContain(category);
        expect(mail.text).toContain(category);
        if (key !== "request.confirmation") {
          expect(mail.link).toBe("https://demo.churchy.test/munkater/weboldal/kerelmek/req-m1");
          expect(mail.html).toContain(
            "https://demo.churchy.test/munkater/weboldal/kerelmek/req-m1",
          );
        }

        for (const secret of Object.values(SECRETS)) {
          expect(everything, String(secret)).not.toContain(String(secret));
        }
      });

      it("has a catalog text that uses no placeholder other than the reference", () => {
        const [family, name] = key.split(".") as [string, string];
        const messages = (
          catalog["email"] as Record<string, Record<string, Record<string, string>>>
        )[family]![name]!;
        for (const [part, text] of Object.entries(messages)) {
          const placeholders = [...text.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
          expect(
            placeholders.filter((p) => p !== "reference"),
            `email.${key}.${part}`,
          ).toEqual([]);
        }
      });
    });
  }
});
