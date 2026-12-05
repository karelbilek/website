"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => GemtextPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var import_state = require("@codemirror/state");
var import_view = require("@codemirror/view");
var import_commands = require("@codemirror/commands");

// gemtext.ts
function classify(line, inPre) {
  if (line.startsWith("```")) return { kind: "fence", text: line.slice(3) };
  if (inPre) return { kind: "pre", text: line };
  if (line.startsWith("=>")) {
    const m = /^=>\s*(\S+)\s*(.*)$/.exec(line);
    return { kind: "link", url: m?.[1] ?? "", text: m?.[2] ?? "" };
  }
  if (line.startsWith("###")) return { kind: "h3", text: line.slice(3).trim() };
  if (line.startsWith("##")) return { kind: "h2", text: line.slice(2).trim() };
  if (line.startsWith("#")) return { kind: "h1", text: line.slice(1).trim() };
  if (line.startsWith("* ")) return { kind: "list", text: line.slice(2) };
  if (line.startsWith(">")) return { kind: "quote", text: line.slice(1).trimStart() };
  return { kind: "text", text: line };
}
function parse(src) {
  let pre = false;
  return src.split("\n").map((l) => {
    const r = classify(l, pre);
    if (r.kind === "fence") pre = !pre;
    return r;
  });
}
var hasScheme = (url) => /^[a-z][a-z0-9+.-]*:/i.test(url);
function resolve(dir, href) {
  let path = href.replace(/[?#].*$/, "");
  if (path === "" || path.endsWith("/")) path += "index.gmi";
  const parts = path.startsWith("/") ? [] : dir.split("/").filter(Boolean);
  for (const p of path.split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  return parts.join("/");
}

// main.ts
var VIEW_TYPE = "gemtext";
var LINE_CLASS = {
  h1: "HyperMD-header HyperMD-header-1",
  h2: "HyperMD-header HyperMD-header-2",
  h3: "HyperMD-header HyperMD-header-3",
  list: "HyperMD-list-line HyperMD-list-line-1",
  quote: "HyperMD-quote HyperMD-quote-1",
  pre: "HyperMD-codeblock HyperMD-codeblock-bg",
  fence: "HyperMD-codeblock HyperMD-codeblock-bg",
  link: "gmi-link",
  text: ""
};
var mark = (cls) => import_view.Decoration.mark({ class: cls });
function decorate(view) {
  const out = [];
  const doc = view.state.doc;
  let pre = false;
  for (let i = 1; i <= doc.lines; i++) {
    const line = doc.line(i);
    const { kind, text } = classify(line.text, pre);
    const f = line.from;
    let cls = LINE_CLASS[kind];
    if (kind === "fence") {
      cls += pre ? " HyperMD-codeblock-end HyperMD-codeblock-end-bg" : " HyperMD-codeblock-begin HyperMD-codeblock-begin-bg";
      pre = !pre;
    }
    if (cls) out.push(import_view.Decoration.line({ class: cls }).range(f));
    const n = line.text.length - text.length;
    if (kind.startsWith("h") || kind === "fence") out.push(mark("cm-formatting cm-formatting-header").range(f, f + Math.min(n, 3)));
    else if (kind === "list") out.push(mark("cm-formatting cm-formatting-list cm-formatting-list-ul").range(f, f + 2));
    else if (kind === "quote") {
      out.push(mark("cm-formatting cm-formatting-quote").range(f, f + 1));
      if (text) out.push(mark("cm-quote").range(f + n, line.to));
    } else if (kind === "link") {
      const m = /^(=>\s*)(\S*)(\s*)/.exec(line.text);
      out.push(mark("cm-formatting cm-formatting-link").range(f, f + m[1].length));
      if (m[2]) out.push(mark("cm-url").range(f + m[1].length, f + m[1].length + m[2].length));
      if (text) out.push(mark("cm-link").range(f + m[0].length, line.to));
    }
  }
  return import_view.Decoration.set(out, true);
}
var gemtextHighlight = import_view.ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = decorate(view);
    }
    update(u) {
      if (u.docChanged) this.decorations = decorate(u.view);
    }
  },
  { decorations: (v) => v.decorations }
);
var GemtextView = class extends import_obsidian.TextFileView {
  constructor(leaf) {
    super(leaf);
    this.previewing = false;
    this.loading = false;
    this.contentEl.addClass("gmi-view");
    const vault = this.app.vault;
    const readable = vault.getConfig?.("readableLineLength") !== false;
    const editorEl = this.contentEl.createDiv({ cls: "markdown-source-view cm-s-obsidian mod-cm6 gmi-editor" });
    editorEl.toggleClass("is-readable-line-width", readable);
    this.editor = new import_view.EditorView({
      parent: editorEl,
      state: import_state.EditorState.create({
        extensions: [
          (0, import_commands.history)(),
          import_view.keymap.of([...import_commands.defaultKeymap, ...import_commands.historyKeymap]),
          import_view.EditorView.lineWrapping,
          import_view.EditorView.domEventHandlers({
            mousedown: (e, view) => {
              if (!(e.metaKey || e.ctrlKey)) return false;
              const pos = view.posAtCoords(e);
              return pos != null && this.followLinkAt(pos, true);
            }
          }),
          gemtextHighlight,
          import_view.EditorView.updateListener.of((u) => {
            if (u.docChanged && !this.loading) this.requestSave();
          })
        ]
      })
    });
    const previewEl = this.contentEl.createDiv({ cls: "markdown-preview-view markdown-rendered gmi-preview" });
    previewEl.toggleClass("is-readable-line-width", readable);
    this.preview = previewEl.createDiv({ cls: "markdown-preview-sizer markdown-preview-section" });
    this.registerDomEvent(previewEl, "click", (e) => {
      const a = e.target.closest("a");
      if (!a || hasScheme(a.getAttribute("href") ?? "")) return;
      e.preventDefault();
      void this.openLink(a.getAttribute("href") ?? "", e.metaKey || e.ctrlKey);
    });
  }
  async onOpen() {
    this.addAction("book-open", "Toggle preview", () => this.toggle());
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return this.file?.basename ?? "Gemtext";
  }
  getViewData() {
    return this.editor.state.doc.toString();
  }
  setViewData(data) {
    this.loading = true;
    this.editor.dispatch({ changes: { from: 0, to: this.editor.state.doc.length, insert: data } });
    this.loading = false;
    if (this.previewing) this.render();
  }
  clear() {
    this.setViewData("");
  }
  async onClose() {
    this.editor.destroy();
  }
  // Returns true if line at pos was a link line.
  followLinkAt(pos, newLeaf = false) {
    const doc = this.editor.state.doc;
    const n = doc.lineAt(pos).number;
    let pre = false;
    for (let i = 1; i < n; i++) if (doc.line(i).text.startsWith("```")) pre = !pre;
    const l = classify(doc.line(n).text, pre);
    if (l.kind !== "link" || !l.url) return false;
    void this.openLink(l.url, newLeaf);
    return true;
  }
  async openLink(url, newLeaf = false) {
    if (hasScheme(url)) {
      window.open(url);
      return;
    }
    let path = resolve(this.file?.parent?.path ?? "", url);
    let f = this.app.vault.getFileByPath(path) ?? this.app.vault.getFileByPath(path + ".gmi");
    if (!f) {
      if (!/\.[a-z0-9]+$/i.test(path)) path += ".gmi";
      const dir = path.slice(0, path.lastIndexOf("/"));
      if (dir && !this.app.vault.getFolderByPath(dir)) await this.app.vault.createFolder(dir);
      f = await this.app.vault.create(path, "");
    }
    await this.app.workspace.getLeaf(newLeaf).openFile(f);
  }
  toggle() {
    this.previewing = !this.previewing;
    this.contentEl.toggleClass("gmi-previewing", this.previewing);
    if (this.previewing) this.render();
    else this.editor.focus();
  }
  render() {
    const root = this.preview;
    root.empty();
    let ul = null;
    let pre = null;
    for (const l of parse(this.getViewData())) {
      if (l.kind !== "list") ul = null;
      switch (l.kind) {
        case "fence":
          pre = pre ? null : root.createEl("pre", { attr: l.text ? { "aria-label": l.text } : {} });
          break;
        case "pre":
          pre.appendText(l.text + "\n");
          break;
        case "h1":
        case "h2":
        case "h3":
          root.createEl(l.kind, { text: l.text });
          break;
        case "list":
          (ul ?? (ul = root.createEl("ul"))).createEl("li", { text: l.text });
          break;
        case "quote":
          root.createEl("blockquote", { text: l.text });
          break;
        case "link":
          root.createEl("p").createEl("a", {
            text: l.text || l.url,
            href: l.url,
            cls: hasScheme(l.url ?? "") ? "external-link" : "internal-link",
            attr: { rel: "noopener" }
          });
          break;
        default:
          root.createEl("p", { text: l.text });
      }
    }
  }
};
var GemtextPlugin = class extends import_obsidian.Plugin {
  onload() {
    this.registerView(VIEW_TYPE, (leaf) => new GemtextView(leaf));
    this.registerExtensions(["gmi", "gemini"], VIEW_TYPE);
    this.addCommand({
      id: "follow-link",
      name: "Follow link under cursor",
      checkCallback: (checking) => {
        const v = this.app.workspace.getActiveViewOfType(GemtextView);
        if (!v || v.previewing) return false;
        if (!checking) v.followLinkAt(v.editor.state.selection.main.head);
        return true;
      }
    });
  }
};

/* nosourcemap */