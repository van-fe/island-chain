import { useState, type HTMLAttributes } from "react";
import { Scrollbars } from "react-custom-scrollbars";

function ScrollView(props: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} data-library-scroll-view />;
}

export function ScrollbarProbe() {
  const [scrollTop, setScrollTop] = useState(0);
  return <section aria-label="Offer custom scrollbar" className="offer-library-probe">
    <h2>Offer custom scrollbar</h2>
    <Scrollbars style={{ width: 360, height: 180 }} renderView={ScrollView}
      onScrollFrame={(values) => setScrollTop(Math.round(values.scrollTop))}>
      {Array.from({ length: 50 }, (_, index) => <p className="offer-scroll-row" key={index}>Scroll row {index}</p>)}
    </Scrollbars>
    <output data-library-scroll-top>{scrollTop}</output>
  </section>;
}
