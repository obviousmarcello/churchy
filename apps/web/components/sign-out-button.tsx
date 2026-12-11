import { LogOutIcon, buttonClasses } from "@churchy/ui";
import { OfflineSignOutGuard } from "@/components/worship/offline-sign-out-guard";
import { signOut } from "@/server/auth-actions";

/**
 * *Kilépés*: a form button that ends the session (the visitor persona in the demo) and returns to
 * the landing page, after the offline plans of this device are removed (D-69). Used in the admin frame and in the header of the workspace and the diocesan
 * portal; works without JavaScript.
 */
export function SignOutButton({ label, className }: { label: string; className?: string }) {
  return (
    <form action={signOut} className="contents">
      <OfflineSignOutGuard />
      <button
        type="submit"
        data-testid="sign-out"
        className={className ?? buttonClasses({ variant: "ghost", size: "sm" })}
      >
        <LogOutIcon />
        {label}
      </button>
    </form>
  );
}
