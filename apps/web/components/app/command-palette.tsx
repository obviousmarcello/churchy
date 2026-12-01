"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { Dialog, cn } from "@churchy/ui";
import type { AppShellGroup } from "./app-shell";

/** Lower case without diacritics, so `naptar` finds *Naptár* and `hirdet` finds *Hirdetések*. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("hu");
}

/**
 * Jump to any permitted page (⌘K / Ctrl+K, or the *Ugrás…* button): a combobox over the shell's
 * own navigation, so it can never offer a page the menu hides. Arrow keys move, Enter opens.
 */
export function CommandPalette({
  open,
  onClose,
  groups,
  labels,
}: {
  open: boolean;
  onClose: () => void;
  groups: readonly AppShellGroup[];
  labels: {
    title: string;
    label: string;
    placeholder: string;
    empty: string;
    hint: string;
    close: string;
  };
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const all = useMemo(
    () =>
      groups.flatMap((g) =>
        g.items.map((item) => ({
          ...item,
          group: g.label,
          key: fold(`${item.label} ${g.label ?? ""}`),
        })),
      ),
    [groups],
  );
  const results = useMemo(() => {
    const q = fold(query.trim());
    return q === "" ? all : all.filter((item) => item.key.includes(q));
  }, [all, query]);
  const current = Math.min(active, Math.max(results.length - 1, 0));

  const go = (href: string) => {
    onClose();
    setQuery("");
    setActive(0);
    router.push(href);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setQuery("");
          setActive(0);
        }
      }}
      title={labels.title}
      closeLabel={labels.close}
    >
      <div className="grid gap-3">
        <input
          type="text"
          role="combobox"
          aria-label={labels.label}
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results[current] ? `${listId}-${results[current].id}` : undefined}
          aria-describedby={`${listId}-hint`}
          autoComplete="off"
          spellCheck={false}
          placeholder={labels.placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && results[current]) {
              e.preventDefault();
              go(results[current].href);
            }
          }}
          className="min-h-12 w-full rounded-control border border-border-strong bg-surface-raised px-3 text-fs-4 text-text placeholder:text-muted focus:border-primary focus:outline-2 focus:outline-offset-2 focus:outline-(--c-focus)"
        />
        <p id={`${listId}-hint`} className="m-0 text-fs-2 text-muted">
          {labels.hint}
        </p>
        <ul
          id={listId}
          role="listbox"
          aria-label={labels.title}
          className="m-0 grid max-h-[50dvh] list-none gap-0.5 overflow-y-auto p-0"
        >
          {results.length === 0 ? (
            <li role="presentation" className="px-3 py-3 text-muted">
              {labels.empty}
            </li>
          ) : (
            results.map((item, i) => (
              <li
                key={`${item.group ?? ""}-${item.id}`}
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={i === current}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(item.href)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-control px-3",
                  i === current ? "bg-primary-soft text-primary" : "text-text",
                )}
              >
                <span className="font-medium">{item.label}</span>
                {item.group ? <span className="text-fs-2 text-muted">{item.group}</span> : null}
              </li>
            ))
          )}
        </ul>
      </div>
    </Dialog>
  );
}
