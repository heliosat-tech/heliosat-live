import type { ComponentProps, MouseEvent } from "react";

// Preserve the mounted fleet, threshold and notification providers between views.
// Regular hrefs also work with open-in-new-tab and browser history.
export function MissionLink({ href, children, ...props }: ComponentProps<"a"> & { href: string }) {
  function navigate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    window.history.pushState(null, "", href);
    window.scrollTo(0, 0);
    document.getElementById("mission")?.focus({ preventScroll: true });
  }
  return <a {...props} href={href} onClick={navigate}>{children}</a>;
}
