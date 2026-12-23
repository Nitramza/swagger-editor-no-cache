'use client';

import { useDeferredValue, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import dynamic from 'next/dynamic';
import type { EditorView } from '@codemirror/view';
import { analyzeContract, anchorForLine, collectAnchors, type Diagnostic } from '@/lib/contract';
import { DEFAULT_EXAMPLE } from '@/lib/examples';
import ApiDocs from '@/components/ApiDocs';

// CodeMirror sólo se carga en el cliente.
const ContractEditor = dynamic(() => import('@/components/ContractEditor'), {
  ssr: false,
  loading: () => <div className="editor-loading">Cargando editor…</div>,
});

function downloadText(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // El archivo ya está en manos del usuario: liberar la URL de inmediato. Nada queda guardado.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Cierra el menú <details> que contiene el botón pulsado. */
function closeMenu(e: MouseEvent<HTMLElement>) {
  e.currentTarget.closest('details')?.removeAttribute('open');
}

const ACCEPTED_EXT = ['.yaml', '.yml', '.json'];
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB: suficiente para cualquier contrato y evita bloquear la pestaña.

/** Icono de la aplicación (mismo diseño que app/icon.svg). */
function AppIcon() {
  return (
    <svg className="app-icon" width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="app-icon-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7dd3fc" />
          <stop offset="1" stopColor="#c4b5fd" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#app-icon-g)" />
      <rect x="7" y="8" width="11" height="2.6" rx="1.3" fill="#0f172a" />
      <rect x="10" y="13.5" width="13" height="2.6" rx="1.3" fill="#0f172a" opacity="0.85" />
      <rect x="10" y="19" width="9" height="2.6" rx="1.3" fill="#0f172a" opacity="0.65" />
      <circle cx="23.5" cy="21.5" r="4" fill="#0f172a" />
      <path d="M21.6 21.5l1.3 1.3 2.4-2.5" fill="none" stroke="#b8f2c9" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Home() {
  const [text, setText] = useState<string>(DEFAULT_EXAMPLE);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Proporción del editor (0.2–0.8). Sólo vive en memoria: no se guarda en el navegador.
  const [split, setSplit] = useState(0.5);
  const workspaceRef = useRef<HTMLElement>(null);
  const dragDepth = useRef(0);
  const viewRef = useRef<EditorView | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // El análisis se recalcula en memoria; no se persiste nada.
  const deferred = useDeferredValue(text);
  const analysis = analyzeContract(deferred);
  // Secciones navegables del contrato y la línea donde está el cursor del editor.
  const anchors = useMemo(() => collectAnchors(deferred), [deferred]);
  const [cursorLine, setCursorLine] = useState(1);
  const focusKey = useMemo(() => {
    const a = anchorForLine(anchors, cursorLine);
    return a ? JSON.stringify(a.path) : undefined;
  }, [anchors, cursorLine]);

  /** Clic en la documentación: el cursor del editor salta a la sección elegida. */
  function selectAnchor(key: string) {
    const a = anchors.find((x) => JSON.stringify(x.path) === key);
    const view = viewRef.current;
    if (!a || !view) return;
    const lineNo = Math.min(Math.max(a.line, 1), view.state.doc.lines);
    const line = view.state.doc.line(lineNo);
    const pos = Math.min(line.from + Math.max(a.col - 1, 0), line.to);
    setCursorLine(lineNo);
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  }
  const errors = analysis.diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = analysis.diagnostics.length - errors;

  const title = typeof analysis.spec?.info?.title === 'string' ? analysis.spec.info.title : 'contrato';
  const fileBase = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contrato';

  const formatLabel =
    analysis.family === 'swagger2'
      ? 'Swagger 2.0'
      : analysis.family === 'openapi3'
        ? `OpenAPI ${analysis.specVersion}`
        : analysis.family === 'asyncapi'
          ? `AsyncAPI ${analysis.specVersion}`
          : 'Formato no reconocido';

  function jumpTo(d: Diagnostic) {
    const view = viewRef.current;
    if (!view) return;
    const lineNo = Math.min(Math.max(d.line, 1), view.state.doc.lines);
    const line = view.state.doc.line(lineNo);
    const pos = Math.min(line.from + Math.max(d.col - 1, 0), line.to);
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    view.focus();
  }

  /** Carga un archivo local. Sólo se lee en memoria del navegador; nada se envía ni se guarda. */
  async function importFile(file: File) {
    const name = file.name.toLowerCase();
    if (!ACCEPTED_EXT.some((ext) => name.endsWith(ext))) {
      setNotice(`"${file.name}" no es compatible. Use un archivo .yaml, .yml o .json.`);
      return;
    }
    if (file.size > MAX_BYTES) {
      setNotice(`"${file.name}" pesa más de 5 MB y no se carga.`);
      return;
    }
    setText(await file.text());
    setNotice(null);
  }

  function clampSplit(v: number) {
    return Math.min(0.8, Math.max(0.2, v));
  }

  function onSplitterMove(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const rect = workspaceRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    setSplit(clampSplit((e.clientX - rect.left) / rect.width));
  }

  function onSplitterKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft') setSplit((v) => clampSplit(v - 0.02));
    if (e.key === 'ArrowRight') setSplit((v) => clampSplit(v + 0.02));
    if (e.key === 'Home') setSplit(0.2);
    if (e.key === 'End') setSplit(0.8);
  }

  function hasFiles(e: DragEvent) {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files');
  }

  function onDragEnter(e: DragEvent<HTMLDivElement>) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function onDragOver(e: DragEvent<HTMLDivElement>) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }

  function onDragLeave(e: DragEvent<HTMLDivElement>) {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void importFile(file);
  }

  return (
    <div
      className="app"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-box">
            <strong>Suelte el contrato aquí</strong>
            <span>.yaml · .yml · .json — se carga automáticamente</span>
          </div>
        </div>
      )}
      {notice && (
        <button type="button" className="toast" onClick={() => setNotice(null)} title="Cerrar">
          {notice}
        </button>
      )}
      <header className="topbar">
        <div className="brand">
          <AppIcon />
          <span>Editor de YAML</span>
        </div>

        <nav className="menus">
          <details className="menu">
            <summary>Archivo</summary>
            <div className="menu-list">
              <button type="button" onClick={(e) => { closeMenu(e); fileInput.current?.click(); }}>
                Importar archivo…
              </button>
              <button type="button" onClick={(e) => { closeMenu(e); downloadText(text, `${fileBase}.yaml`, 'application/yaml'); }}>
                Guardar como YAML
              </button>
              <button
                type="button"
                disabled={!analysis.spec}
                onClick={(e) => {
                  closeMenu(e);
                  if (analysis.spec) downloadText(JSON.stringify(analysis.spec, null, 2), `${fileBase}.json`, 'application/json');
                }}
              >
                Guardar como JSON
              </button>
              <hr />
              <button type="button" className="danger" onClick={(e) => { closeMenu(e); setText(''); }}>
                Limpiar editor
              </button>
            </div>
          </details>


        </nav>

        <span className={`format-badge ${analysis.family ? 'ok' : 'bad'}`}>{formatLabel}</span>
        <span className="privacy-pill" title="El contenido vive sólo en esta pestaña y se pierde al cerrarla.">
          Sin caché · sin almacenamiento
        </span>

        <input
          ref={fileInput}
          type="file"
          accept=".yaml,.yml,.json,text/yaml,application/x-yaml,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = '';
          }}
        />
      </header>

      <main className="workspace" ref={workspaceRef} style={{ '--split': split } as CSSProperties}>
        <section className="pane editor-pane">
          <div className="pane-title">Editor</div>
          <div className="editor-area">
            <ContractEditor
              value={text}
              onChange={setText}
              onReady={(v) => {
                viewRef.current = v;
              }}
              onCursorLine={setCursorLine}
            />
          </div>
          <div className="status">
            <div className="status-head">
              <span className={errors ? 'err' : 'ok'}>{errors} errores</span>
              <span className="warn">{warnings} avisos</span>
            </div>
            <ul className="diag-list">
              {analysis.diagnostics.map((d, i) => (
                <li key={i} className={d.severity}>
                  <button type="button" onClick={() => jumpTo(d)}>
                    <span className="loc">L{d.line}:{d.col}</span> {d.message}
                  </button>
                </li>
              ))}
              {analysis.diagnostics.length === 0 && <li className="ok-text">Sin errores ni avisos.</li>}
            </ul>
          </div>
        </section>

        <div
          className="splitter"
          role="separator"
          aria-orientation="vertical"
          aria-label="Cambiar el ancho del editor y la documentación"
          aria-valuemin={20}
          aria-valuemax={80}
          aria-valuenow={Math.round(split * 100)}
          tabIndex={0}
          title="Arrastre para cambiar el ancho · doble clic para restablecer"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={onSplitterMove}
          onPointerUp={(e) => e.currentTarget.releasePointerCapture(e.pointerId)}
          onDoubleClick={() => setSplit(0.5)}
          onKeyDown={onSplitterKey}
        />

        <section className="pane docs-pane">
          <div className="pane-title">Documentación</div>
          <div className="docs-scroll">
            <ApiDocs spec={analysis.spec} family={analysis.family} focusKey={focusKey} onSelect={selectAnchor} />
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>Editor de YAML · Swagger 2.0, OpenAPI 3.x y AsyncAPI 2.x / 3.x</span>
        <span>Sin caché · sin almacenamiento</span>
      </footer>
    </div>
  );
}
