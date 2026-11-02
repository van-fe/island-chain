import { StrictMode, useState, version } from "react";
import { createPortal } from "react-dom";

export interface React18Props { title: string; fail?: boolean }

function Orders({ title, fail }: React18Props) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  if (fail) throw new Error("React 18 hydration rejected");
  return <article data-react18-root="">
    <h1>{title}</h1>
    <p data-react-version="">{version}</p>
    <button onClick={() => setCount(count + 1)}>Count: {count}</button>
    <button onClick={() => setOpen(true)}>Open React 18 portal</button>
    {open && createPortal(<aside role="dialog" aria-label="React 18 portal">
      <p>Isolated React 18 portal</p>
      <button onClick={() => setOpen(false)}>Close React 18 portal</button>
    </aside>, document.body)}
  </article>;
}

export function App(props: React18Props) {
  return <StrictMode><Orders {...props} /></StrictMode>;
}
