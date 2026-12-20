"use client";

import CodeMirror from "@uiw/react-codemirror";
import { python } from "@codemirror/lang-python";
import { EditorView, keymap } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting, indentUnit } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { tags as t } from "@lezer/highlight";
import { C, CODE } from "@/lib/palette";

const highlight = HighlightStyle.define([
  { tag: t.comment, color: CODE.comment, fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.operatorKeyword, t.modifier], color: CODE.keyword },
  { tag: [t.string, t.special(t.string)], color: CODE.string },
  { tag: [t.number, t.bool, t.null], color: CODE.number },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: CODE.fn },
  { tag: [t.className, t.standard(t.variableName)], color: CODE.builtin },
  { tag: [t.operator, t.punctuation, t.bracket], color: CODE.punct },
  { tag: t.self, color: CODE.keyword, fontStyle: "italic" },
]);

const theme = EditorView.theme(
  {
    "&": { color: CODE.fg, backgroundColor: "transparent" },
    ".cm-content": { padding: "14px 0", caretColor: C.signal },
    ".cm-line": { padding: "0 16px 0 6px" },
    ".cm-gutterElement": { padding: "0 4px 0 14px !important", fontSize: "12px" },
  },
  { dark: false },
);

export default function CodeMirrorEditor({
  value,
  onChange,
  onRun,
  minHeight,
}: {
  value: string;
  onChange: (v: string) => void;
  onRun: () => void;
  minHeight?: string;
}) {
  const runKeys = Prec.highest(
    keymap.of([
      { key: "Shift-Enter", run: () => (onRun(), true) },
      { key: "Mod-Enter", run: () => (onRun(), true) },
    ]),
  );
  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      theme="none"
      minHeight={minHeight}
      basicSetup={{
        lineNumbers: true,
        foldGutter: false,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        autocompletion: true,
        bracketMatching: true,
        closeBrackets: true,
        indentOnInput: true,
        tabSize: 4,
      }}
      extensions={[python(), theme, syntaxHighlighting(highlight), indentUnit.of("    "), runKeys, EditorView.lineWrapping]}
    />
  );
}
