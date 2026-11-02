import { Button } from "antd";
import { history, useMicroAppProps } from "umi";
import "./details.less";

export default function OfferDetailsPage() {
  const props = useMicroAppProps();
  return <section className="offer-stack offer-stack-details" data-offer-details>
    <h1>Lazy offer details</h1>
    <p>{String(props?.title ?? "Offer stack standalone")}</p>
    <Button onClick={() => history.push("/")}>Back to offers</Button>
  </section>;
}
