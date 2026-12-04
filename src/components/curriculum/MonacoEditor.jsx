// The Monaco editor (the editor inside VS Code), bundled with the app: no CDN.
// Only the editor, its features and syntax colouring are loaded; the TypeScript/JSON/CSS/HTML
// language services are left out (they would flag the project's imports as errors here).
// This file is loaded lazily, only when a Build or Break step shows the editor.
import { useEffect, useRef } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/register.all';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { monacoLanguage } from './utils';
import { useAuth } from '../../context/AuthContext';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

monaco.editor.defineTheme('projectm', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#111518',
    'editor.lineHighlightBackground': '#1b2024',
    'editorLineNumber.foreground': '#3e4850',
    'editorLineNumber.activeForeground': '#88929b',
    'editorGutter.background': '#111518',
    'editor.selectionBackground': '#0ea5e955',
    'editorCursor.foreground': '#0ea5e9',
  },
});
loader.config({ monaco });

/**
 * One file in the editor. `path` keeps a separate model (and undo history) per file.
 * `focusText`: when the file opens, the cursor goes to the first line containing it.
 */
export default function MonacoEditor({ path, value, onChange, onSave, focusText, height = 480 }) {
  const editorRef = useRef(null);
  const prefs = useAuth().user?.preferences || {}; // Settings > Code editor
  const saveRef = useRef(onSave);
  useEffect(() => { saveRef.current = onSave; }, [onSave]);

  const focus = (editor) => {
    const model = editor.getModel();
    if (!model || !focusText) return;
    const match = model.findMatches(focusText, false, false, true, null, false)[0];
    if (match) {
      editor.revealLineInCenter(match.range.startLineNumber);
      editor.setPosition({ lineNumber: match.range.startLineNumber, column: match.range.startColumn });
    }
  };

  const handleMount = (editor) => {
    editorRef.current = editor;
    // Ctrl+S / Cmd+S saves, like in VS Code
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current?.());
    focus(editor);
  };

  // switching files: put the cursor where the work is
  useEffect(() => {
    if (editorRef.current) focus(editorRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  return (
    <Editor
      height={height}
      path={path}
      language={monacoLanguage(path)}
      value={value}
      theme="projectm"
      onChange={(v) => onChange?.(v ?? '')}
      onMount={handleMount}
      loading={<div className="text-[13px] text-[#88929b] p-4">Opening the editor...</div>}
      options={{
        fontSize: prefs.editor_font_size || 14,
        wordWrap: prefs.editor_word_wrap ? 'on' : 'off',
        fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
        minimap: { enabled: Boolean(prefs.editor_minimap) },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 4,
        detectIndentation: true,
        renderWhitespace: 'selection',
        padding: { top: 12, bottom: 12 },
        scrollbar: { alwaysConsumeMouseWheel: false },
      }}
    />
  );
}
