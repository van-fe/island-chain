import { useState } from "react";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";

const modules = { toolbar: [["bold", "italic"], [{ list: "ordered" }, { list: "bullet" }]] };

export function EditorProbe() {
  const [value, setValue] = useState("<p>Offer draft</p>");
  const [text, setText] = useState("Offer draft");
  return <section aria-label="Offer rich text editor" className="offer-library-probe">
    <h2>Offer rich text editor</h2>
    <ReactQuill theme="snow" value={value} modules={modules} onChange={(html, _delta, _source, editor) => {
      setValue(html);
      setText(editor.getText().trim());
    }} />
    <output data-library-editor-text>{text}</output>
  </section>;
}
