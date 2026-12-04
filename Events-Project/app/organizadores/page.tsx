import { redirect } from "next/navigation";

// Short address to share: eventmap…/organizadores opens the sales page.
export default function OrganizersShortcut() {
  redirect("/para-organizadores");
}
