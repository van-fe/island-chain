import { useState } from "react";
import { Button, Form, Input, Modal, Select, Tooltip } from "antd";
import { Popup } from "antd-mobile";
import { history, useDispatch, useMicroAppProps, useSelector } from "umi";
import PrivateComponents from "@offer-private-components";
import { LibraryProbes } from "../library-probes";

export default function OfferStackPage() {
  const props = useMicroAppProps();
  const dispatch = useDispatch();
  const count = useSelector((state: { offers: { count: number } }) => state.offers.count);
  const [modal, setModal] = useState(false);
  const [popup, setPopup] = useState(false);
  const [submitted, setSubmitted] = useState("");

  return <main className="offer-stack" data-offer-stack>
    <h1>{String(props?.title ?? "Offer stack standalone")}</h1>
    <p>React 17.0.2 · Umi 4.7.25 · Ant Design 4.23.5 · antd-mobile 5.34.0</p>
    <Button onClick={() => dispatch({ type: "offers/increment" })}>DVA count: {count}</Button>
    <Button onClick={() => history.push("/details")}>Open lazy details</Button>
    <Tooltip title="Offer tooltip"><Button>Show offer tooltip</Button></Tooltip>
    <Button onClick={() => setModal(true)}>Open offer modal</Button>
    <Button onClick={() => setPopup(true)}>Open mobile popup</Button>
    <Form className="offer-stack-form" initialValues={{ name: "Ada", channel: "desktop" }} onFinish={(values) => setSubmitted(JSON.stringify(values))}>
      <Form.Item name="name" label="Candidate" rules={[{ required: true }]}><Input aria-label="Candidate" /></Form.Item>
      <Form.Item name="channel" label="Channel"><Select aria-label="Channel" options={[{ value: "desktop", label: "Desktop offer" }, { value: "mobile", label: "Mobile offer" }]} /></Form.Item>
      <Button htmlType="submit">Submit offer form</Button>
    </Form>
    <output data-offer-submitted>{submitted}</output>
    <PrivateComponents />
    <LibraryProbes />
    <Modal title="Offer modal" visible={modal} onCancel={() => setModal(false)} onOk={() => setModal(false)}>
      <p>Offer modal stays in this application.</p>
    </Modal>
    <Popup visible={popup} onMaskClick={() => setPopup(false)}>
      <div className="offer-stack-mobile"><p>Mobile offer popup</p><Button onClick={() => setPopup(false)}>Close mobile popup</Button></div>
    </Popup>
  </main>;
}
