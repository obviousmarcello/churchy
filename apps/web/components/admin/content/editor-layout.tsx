import type { ReactNode } from "react";

/**
 * Editor screen layout (news, announcements, events, pages): the form on the left and the
 * publish panel (state, preview, publish/schedule, delete) pinned on the right from 1024 px. On
 * phones the form comes first and the panel follows it, next to the form's save button.
 */
export function EditorLayout({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
      <div className="min-w-0">{children}</div>
      <aside className="grid gap-4 lg:sticky lg:top-8">{aside}</aside>
    </div>
  );
}
