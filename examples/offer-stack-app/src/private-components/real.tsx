import { Form } from "antd";
import InputBigNumber from "@hg-info/components/es/components/DataEntry/InputBigNumber";
import Select from "@hg-info/components/es/components/DataEntry/Select";
import Button from "@hg-info/components/es/components/General/Button";
import HgConfigProvider from "@hg-info/components/es/components/Others/HgConfigProvider";
import { useState } from "react";

interface ProbeValues {
  amount: string;
  channel: string;
}

const initialValues: ProbeValues = { amount: "1200.5", channel: "desktop" };
const channels = [
  { label: "Desktop offer", value: "desktop" },
  { label: "Mobile offer", value: "mobile" },
];

export default function PrivateComponentsProbe() {
  const [values, setValues] = useState(initialValues);
  const [submitted, setSubmitted] = useState<ProbeValues>();

  return (
    <section data-private-components="1.3.2-offer.alpha.20" aria-label="Private components">
      <h2>Private components</h2>
      <HgConfigProvider>
        <Form<ProbeValues>
          name="private-components"
          initialValues={initialValues}
          onValuesChange={(_changed: Partial<ProbeValues>, next: ProbeValues) => setValues(next)}
          onFinish={setSubmitted}
        >
          <Form.Item label="Private amount" name="amount" rules={[{ required: true }]}>
            <InputBigNumber
              aria-label="Private amount"
              decimalPlaces={2}
              showThousandsSeparator
              fixedDp
              showStep={false}
            />
          </Form.Item>
          <Form.Item label="Private channel" name="channel" rules={[{ required: true }]}>
            <Select aria-label="Private channel" options={channels} showSearch={false} allowClear={false} />
          </Form.Item>
          <Button htmlType="submit">Submit private form</Button>
        </Form>
      </HgConfigProvider>
      <output data-private-values>{JSON.stringify(values)}</output>
      <output data-private-submitted>{submitted ? JSON.stringify(submitted) : "Not submitted"}</output>
    </section>
  );
}
