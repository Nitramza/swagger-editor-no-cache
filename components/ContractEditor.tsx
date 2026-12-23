'use client';

import CodeMirror from '@uiw/react-codemirror';
import { yaml } from '@codemirror/lang-yaml';
import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onReady: (view: EditorView) => void;
}

// Tema oscuro con fondo negro y colores pastel. Todo empaquetado localmente.
const darkTheme = EditorView.theme(
  {
    '&': { height: '100%', fontSize: '0.8125rem', backgroundColor: '#000000', color: '#e6e9ef' },
    '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', lineHeight: '1.55' },
    '.cm-content': { caretColor: '#f9d3ff' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#f9d3ff' },
    '.cm-gutters': { backgroundColor: '#050505', color: '#4b5563', border: 'none', borderRight: '1px solid #1a1a1a' },
    '.cm-activeLine': { backgroundColor: '#111418' },
    '.cm-activeLineGutter': { backgroundColor: '#111418', color: '#9ca3af' },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': { backgroundColor: '#23324a !important' },
    '.cm-foldGutter span': { color: '#6b7280' },
  },
  { dark: true },
);

// Colores pastel para la sintaxis YAML.
const pastelHighlight = HighlightStyle.define([
  { tag: tags.propertyName, color: '#a5d8ff' },
  { tag: [tags.string, tags.special(tags.string)], color: '#b8f2c9' },
  { tag: [tags.number, tags.integer, tags.float], color: '#ffd8a8' },
  { tag: [tags.bool, tags.null, tags.atom], color: '#f8b4f0' },
  { tag: tags.comment, color: '#7c8799', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.operator], color: '#c4b5fd' },
  { tag: [tags.meta, tags.processingInstruction, tags.tagName], color: '#fff0a6' },
  { tag: [tags.punctuation, tags.bracket, tags.separator], color: '#9ca3af' },
  { tag: tags.heading, color: '#fda4af', fontWeight: 'bold' },
  { tag: tags.link, color: '#93c5fd', textDecoration: 'underline' },
]);

export default function ContractEditor({ value, onChange, onReady }: Props) {
  return (
    <div className="editor-host">
      <CodeMirror
        value={value}
        onChange={onChange}
        onCreateEditor={(view) => onReady(view)}
        extensions={[yaml(), darkTheme, syntaxHighlighting(pastelHighlight), EditorView.lineWrapping]}
        theme="dark"
        height="100%"
        basicSetup={{ foldGutter: true, lineNumbers: true, highlightActiveLine: true }}
        spellCheck={false}
        autoFocus
      />
    </div>
  );
}
