import { EditorProbe } from "./editor-probe";
import { ListProbe } from "./list-probe";
import { PortalProbe } from "./portal-probe";
import { ScrollbarProbe } from "./scrollbar-probe";
import "./probes.less";

export function LibraryProbes() {
  return <section aria-label="Offer component libraries" data-library-probes>
    <EditorProbe />
    <ListProbe />
    <ScrollbarProbe />
    <PortalProbe />
  </section>;
}
