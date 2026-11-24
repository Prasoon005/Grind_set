"use client";

import Editor, { type Monaco, type OnMount } from "@monaco-editor/react";
import type { editor as MonacoEditor, Position } from "monaco-editor";
import { useTheme } from "next-themes";
import { Skeleton } from "@/components/ui/loaders";
import { HOVER_DOCS, MONACO_LANG, SNIPPETS, type EditorLang } from "@/lib/editor/snippets";
import { useMounted } from "@/lib/hooks";

/* Templates from the user's vault, readable by the (global) completion provider. */
export type VaultTemplate = { shortcut: string; name: string; language: EditorLang; code: string; description?: string | null };
let vault: VaultTemplate[] = [];
export function setVaultTemplates(t: VaultTemplate[]) {
  vault = t;
}

let registered = false;

function registerLanguageFeatures(monaco: Monaco) {
  if (registered) return;
  registered = true;

  monaco.editor.defineTheme("grindset-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "c792ea" },
      { token: "string", foreground: "a5e075" },
      { token: "number", foreground: "f78c6c" },
      { token: "comment", foreground: "637089", fontStyle: "italic" },
      { token: "type", foreground: "82aaff" },
      { token: "identifier", foreground: "e6e9f2" },
      { token: "delimiter", foreground: "89ddff" },
    ],
    colors: {
      "editor.background": "#0b1020",
      "editor.lineHighlightBackground": "#ffffff08",
      "editorLineNumber.foreground": "#3a4258",
      "editorLineNumber.activeForeground": "#a78bfa",
      "editorCursor.foreground": "#a78bfa",
      "editor.selectionBackground": "#a78bfa33",
      "editorIndentGuide.background1": "#ffffff0d",
      "editorWidget.background": "#121829",
      "editorSuggestWidget.background": "#121829",
      "editorSuggestWidget.selectedBackground": "#a78bfa26",
      "editorHoverWidget.background": "#121829",
    },
  });
  monaco.editor.defineTheme("grindset-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "8b5cf6" },
      { token: "string", foreground: "16a34a" },
      { token: "number", foreground: "d97706" },
      { token: "comment", foreground: "94a3b8", fontStyle: "italic" },
      { token: "type", foreground: "2563eb" },
    ],
    colors: {
      "editor.background": "#fbfcff",
      "editor.lineHighlightBackground": "#0f172a08",
      "editorCursor.foreground": "#6d5dfc",
      "editorLineNumber.activeForeground": "#6d5dfc",
    },
  });

  (Object.keys(MONACO_LANG) as EditorLang[]).forEach((lang) => {
    const id = MONACO_LANG[lang];
    monaco.languages.registerCompletionItemProvider(id, {
      provideCompletionItems(model: MonacoEditor.ITextModel, position: Position) {
        const word = model.getWordUntilPosition(position);
        const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
        const snippetItems = SNIPPETS[lang].map((s) => ({
          label: s.prefix,
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: `snippet · ${s.label}`,
          documentation: s.body.replace(/\$\{\d+:?([^}]*)\}/g, "$1").replace(/\$\d/g, ""),
          insertText: s.body,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          sortText: `0${s.prefix}`,
          range,
        }));
        const templateItems = vault
          .filter((t) => t.language === lang)
          .map((t) => ({
            label: t.shortcut,
            kind: monaco.languages.CompletionItemKind.Module,
            detail: `template · ${t.name}`,
            documentation: t.description ?? t.code.slice(0, 400),
            insertText: t.code,
            sortText: `00${t.shortcut}`,
            range,
          }));
        return { suggestions: [...templateItems, ...snippetItems] };
      },
    });
    monaco.languages.registerHoverProvider(id, {
      provideHover(model: MonacoEditor.ITextModel, position: Position) {
        const w = model.getWordAtPosition(position);
        const doc = w && HOVER_DOCS[lang][w.word];
        if (!w || !doc) return null;
        return {
          range: new monaco.Range(position.lineNumber, w.startColumn, position.lineNumber, w.endColumn),
          contents: [{ value: "```" + MONACO_LANG[lang] + "\n" + doc[0] + "\n```" }, { value: doc[1] }],
        };
      },
    });
  });
}

export function CodeEditor({
  language,
  value,
  onChange,
  readOnly = false,
  onMount,
  height = "100%",
  fontSize = 14,
}: {
  language: EditorLang;
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  onMount?: OnMount;
  height?: string | number;
  fontSize?: number;
}) {
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();

  return (
    <Editor
      height={height}
      language={MONACO_LANG[language]}
      value={value}
      theme={mounted && resolvedTheme === "light" ? "grindset-light" : "grindset-dark"}
      beforeMount={registerLanguageFeatures}
      onMount={onMount}
      onChange={(v) => onChange?.(v ?? "")}
      loading={<Skeleton className="m-4 h-[60%] w-[calc(100%-2rem)] rounded-xl" />}
      options={{
        readOnly,
        fontSize,
        fontFamily: "var(--font-geist-mono), 'JetBrains Mono', ui-monospace, monospace",
        fontLigatures: true,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        cursorSmoothCaretAnimation: "on",
        cursorBlinking: "smooth",
        padding: { top: 16, bottom: 16 },
        renderLineHighlight: "all",
        tabSize: 4,
        automaticLayout: true,
        quickSuggestions: { other: true, comments: false, strings: false },
        suggest: { showWords: true, preview: true },
        bracketPairColorization: { enabled: true },
        stickyScroll: { enabled: false },
        scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
      }}
    />
  );
}
