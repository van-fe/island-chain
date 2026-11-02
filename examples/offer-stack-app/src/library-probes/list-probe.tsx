import { useState } from "react";
import { List, type ListRowProps } from "react-virtualized";
import "react-virtualized/styles.css";

export function ListProbe() {
  const [selected, setSelected] = useState<number | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const renderRow = ({ index, key, style }: ListRowProps) => <button
    key={key} style={style} data-virtual-row={index} onClick={() => setSelected(index)}
  >Select virtual row {index}</button>;
  return <section aria-label="Offer virtual list" className="offer-library-probe" data-library-virtual-list>
    <h2>Offer virtual list</h2>
    <List width={360} height={180} rowHeight={36} rowCount={1000} rowRenderer={renderRow}
      onScroll={({ scrollTop: next }) => setScrollTop(Math.round(next))} />
    <output data-library-virtual-scroll>{scrollTop}</output>
    <output data-library-virtual-selected>{selected === null ? "No row selected" : `Selected virtual row ${selected}`}</output>
  </section>;
}
