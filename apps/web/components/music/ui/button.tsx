import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { buttonClasses, cn, type ButtonSize, type ButtonVariant } from "@churchy/ui";

// Music Sheet DB's shadcn button, drawn by Churchy's design-system button classes
// (`buttonClasses()`): their variants and sizes map onto Churchy's; base-ui's primitive stays for
// its `render` prop (links that look like buttons).

type MusicVariant =
  "default" | "outline" | "secondary" | "ghost" | "ghostDanger" | "destructive" | "link";
type MusicSize = "default" | "xs" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg";

const VARIANTS: Record<MusicVariant, ButtonVariant> = {
  default: "primary",
  outline: "outline",
  secondary: "outline",
  ghost: "ghost",
  ghostDanger: "ghostDanger",
  destructive: "destructive",
  link: "ghost",
};
const SIZES: Record<MusicSize, ButtonSize> = {
  default: "md",
  xs: "sm",
  sm: "sm",
  lg: "lg",
  icon: "md",
  "icon-xs": "sm",
  "icon-sm": "sm",
  "icon-lg": "lg",
};

export interface ButtonVariantProps {
  variant?: MusicVariant | null;
  size?: MusicSize | null;
  className?: string;
}

// Music Sheet DB merged classes with `tailwind-merge`; Churchy's `cn()` only joins them, so a
// utility in `className` that the base classes also set would fight them, and the later rule in
// the stylesheet wins. The base classes that a caller's class replaces are left out instead:
// `hidden` (the base is `inline-flex`), `absolute`, `fixed` and `sticky` (the base is `relative`)
// and any `rounded-*` (the base is `rounded-button`).
const REPLACES: [caller: RegExp, base: RegExp][] = [
  [/(^|\s)hidden(\s|$)/, /(^|\s)inline-flex(?=\s|$)/],
  [/(^|\s)(absolute|fixed|sticky)(\s|$)/, /(^|\s)relative(?=\s|$)/],
  [/(^|\s)rounded(-\S+)?(\s|$)/, /(^|\s)rounded-button(?=\s|$)/],
];

function withoutOverridden(base: string, className: string | undefined): string {
  if (!className) return base;
  return REPLACES.reduce(
    (classes, [caller, replaced]) =>
      caller.test(className) ? classes.replace(replaced, "") : classes,
    base,
  );
}

/** The classes of a button, e.g. for a link that looks like one. */
function buttonVariants({ variant, size, className }: ButtonVariantProps = {}) {
  const s = size ?? "default";
  const base = buttonClasses({
    variant: VARIANTS[variant ?? "default"],
    size: SIZES[s],
    iconOnly: s.startsWith("icon"),
  });
  return cn(
    withoutOverridden(base, className),
    variant === "link" && "underline-offset-4 hover:underline",
    className,
  );
}

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & ButtonVariantProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={buttonVariants({ variant, size, className: className as string | undefined })}
      {...props}
    />
  );
}

export { Button, buttonVariants };
