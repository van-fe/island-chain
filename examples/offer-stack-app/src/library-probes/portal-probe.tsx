import { useState } from "react";
import { Portal } from "react-portal";
import { CSSTransition } from "react-transition-group";

export function PortalProbe() {
  const [open, setOpen] = useState(false);
  const [phases, setPhases] = useState<string[]>([]);
  const record = (phase: string) => setPhases((previous) => [...previous, phase]);
  return <section aria-label="Offer portal transition" className="offer-library-probe">
    <h2>Offer portal transition</h2>
    <button onClick={() => setOpen(true)}>Open library portal</button>
    <output data-library-transition-phases>{phases.join(",")}</output>
    <Portal>
      <CSSTransition in={open} timeout={160} classNames="offer-library-motion" unmountOnExit
        onEnter={() => record("entering")} onEntered={() => record("entered")}
        onExit={() => record("exiting")} onExited={() => record("exited")}>
        <aside role="dialog" aria-label="Offer library portal" className="offer-library-portal">
          <p>Offer portal content</p>
          <button onClick={() => setOpen(false)}>Close library portal</button>
        </aside>
      </CSSTransition>
    </Portal>
  </section>;
}
