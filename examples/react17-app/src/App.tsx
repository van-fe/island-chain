import { StrictMode, useState, version } from "react";
import { createPortal } from "react-dom";

export interface React17Props { title: string }

function Orders({ title }: React17Props) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  return <article data-react17-root="">
    <h1>{title}</h1>
    <p data-react-version="">{version}</p>
    <button onClick={() => setCount(count + 1)}>Count: {count}</button>
    <button onClick={() => setOpen(true)}>Open React 17 portal</button>
    {open && createPortal(<aside role="dialog" aria-label="React 17 portal">
      <p>Isolated React 17 portal</p>
      <button onClick={() => setOpen(false)}>Close React 17 portal</button>
    </aside>, document.body)}
  </article>;
}

export function App(props: React17Props) {
  return <StrictMode><Orders {...props} /></StrictMode>;
}
