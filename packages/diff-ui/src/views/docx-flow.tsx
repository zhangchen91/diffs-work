import * as React from "react";
import { FileText } from "lucide-react";
import { useI18n } from "@diffs/i18n";
import { cn } from "../lib/cn";
import { REGION_TONE_TEXT, MARK_TONE } from "../lib/revision-tone";
import { Badge } from "../lib/primitives";
import { DocxSplitView } from "./docx-split";
import { CompareShell, CompareNav, NavRow } from "./compare-shell";

/**
 * A Word diff rendered from the kernel's own revision list.
 *
 * The alternative was an editor-grade renderer (31 MB) that lays out pages pixel-for-pixel
 * and can also edit. Reviewing two versions needs neither: it needs the paragraphs in
 * reading order with each change marked. That is exactly what `opc_diff` returns, so the
 * page is built from it and nothing else is shipped.
 *
 * Layout is the shell's job, not this view's (see `compare-shell.tsx`): two panes put the two
 * documents level, one pane prints the new document with its changes marked, and the change
 * list is a side strip in both.
 */
export type DocxOp = "insert" | "delete" | "modify" | "move";

export interface DocxChange {
  kind: DocxOp;
  old?: string;
  new?: string;
  oldIndex?: number;
  newIndex?: number;
  paired?: boolean;
  segments?: Array<{ op: "same" | "ins" | "del"; text: string }>;
}

const OP_CLASS: Record<DocxOp, string> = {
  insert: REGION_TONE_TEXT.insert,
  delete: REGION_TONE_TEXT.delete,
  modify: "bg-amber-500/[0.16] text-amber-800",
  move: REGION_TONE_TEXT.move,
};
const OP_KEY: Record<DocxOp, string> = {
  insert: "word.op.insert",
  delete: "word.op.delete",
  modify: "word.op.modify",
  move: "word.op.move",
};

/** One line of the laid-out page. */
interface Row {
  key: string;
  op: DocxOp | "same";
  text: string;
  segments?: DocxChange["segments"];
  change?: DocxChange;
  /** the new-side paragraph index this row prints, for the change list's jump-to */
  newIndex?: number;
  /** the old-side paragraph index a deleted row came from */
  oldIndex?: number;
}

/**
 * Build the page from the new document's own paragraph order.
 *
 * The kernel returns every paragraph of the new side plus the revisions; walking that list
 * and marking each paragraph that a revision points at keeps the reading order honest.
 * Reconstructing order from the revisions alone duplicated and misplaced paragraphs.
 */
function layout(paragraphs: string[], changes: DocxChange[]): Row[] {
  const byNewIndex = new Map<number, DocxChange>();
  const deletedAt = new Map<number, DocxChange[]>();
  for (const c of changes) {
    if (c.kind === "delete") {
      if (typeof c.oldIndex === "number") {
        const list = deletedAt.get(c.oldIndex) ?? [];
        list.push(c);
        deletedAt.set(c.oldIndex, list);
      }
      continue;
    }
    if (typeof c.newIndex === "number") byNewIndex.set(c.newIndex, c);
  }

  const rows: Row[] = [];
  const used = new Set<string>();
  for (let i = 0; i < paragraphs.length; i++) {
    // a paragraph removed from the old side shows just before the paragraph that took its place
    const gone = deletedAt.get(i);
    if (gone) {
      for (const d of gone) {
        const key = `del-${i}-${d.old ?? ""}`;
        rows.push({ key, op: "delete", text: d.old ?? "", segments: d.segments, change: d, oldIndex: d.oldIndex });
        used.add(key);
      }
    }
    const hit = byNewIndex.get(i);
    rows.push({
      key: `p-${i}`,
      op: hit ? hit.kind : "same",
      text: paragraphs[i] ?? "",
      segments: hit?.segments,
      change: hit,
      newIndex: i,
    });
  }
  // deletions whose index is past the end of the new document
  for (const [idx, list] of deletedAt) {
    if (idx < paragraphs.length) continue;
    for (const d of list) {
      const key = `del-tail-${idx}-${d.old ?? ""}`;
      if (!used.has(key)) rows.push({ key, op: "delete", text: d.old ?? "", segments: d.segments, change: d, oldIndex: d.oldIndex });
    }
  }
  return rows;
}

export function DocxFlowView({
  changes,
  paragraphs = [],
  oldParagraphs = [],
  split,
}: {
  changes: DocxChange[];
  paragraphs?: string[];
  oldParagraphs?: string[];
  /** The one switch the toolbar owns: true → old | new; false → the new document only. */
  split?: boolean;
}): React.ReactElement {
  const { t } = useI18n();
  // Defaults to the wide layout only when nothing drives the switch; the toolbar normally does.
  const [wide, setWide] = React.useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 900px)").matches);
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const twoPane = split ?? wide;

  const rows = React.useMemo(() => layout(paragraphs, changes), [paragraphs, changes]);
  const [active, setActive] = React.useState(-1);
  const rowRefs = React.useRef<Array<HTMLDivElement | null>>(new Map() as never);
  const setRowRef = (key: string) => (el: HTMLDivElement | null) => {
    const m = rowRefs.current as unknown as Map<string, HTMLDivElement | null>;
    m.set(key, el);
  };

  React.useEffect(() => {
    if (active < 0) return;
    const r = rows[active];
    if (!r) return;
    const m = rowRefs.current as unknown as Map<string, HTMLDivElement | null>;
    m.get(r.key)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [active, rows]);

  const counts = React.useMemo(() => {
    const c: Record<DocxOp, number> = { insert: 0, delete: 0, modify: 0, move: 0 };
    for (const ch of changes) c[ch.kind]++;
    return c;
  }, [changes]);

  const newIndex = React.useMemo(() => {
    const m = new Map<number, number>();
    rows.forEach((r, i) => {
      if (r.newIndex !== undefined) m.set(r.newIndex, i);
    });
    return m;
  }, [rows]);

  const jump = (change: DocxChange) => {
    // land on the paragraph this change is about on the new side; a pure deletion has none, so
    // fall back to the row it deleted
    const byNew = change.newIndex !== undefined ? newIndex.get(change.newIndex) : undefined;
    if (byNew !== undefined) return setActive(byNew);
    const i = rows.findIndex((r) => r.change === change);
    setActive(i >= 0 ? i : 0);
  };

  const step = (d: number) => {
    if (!rows.length) return;
    setActive((i) => (i < 0 ? (d > 0 ? 0 : rows.length - 1) : (i + d + rows.length) % rows.length));
  };

  const list = (
    <CompareNav
      title={t("word.changes", { count: changes.length })}
      onPrev={() => step(-1)}
      onNext={() => step(1)}
      testId="docx-nav"
      counts={(["insert", "delete", "modify", "move"] as DocxOp[]).map((k) => (
        <Badge key={k} tone="muted" className={OP_CLASS[k]}>
          {t(OP_KEY[k])} {counts[k]}
        </Badge>
      ))}
    >
      {changes.map((c, i) => (
        <NavRow
          key={i}
          chip={t(OP_KEY[c.kind])}
          tone={OP_CLASS[c.kind]}
          active={active >= 0 && rows[active]?.change === c}
          onClick={() => jump(c)}
        >
          {c.old && c.new ? `${c.old} → ${c.new}` : (c.new ?? c.old ?? "")}
        </NavRow>
      ))}
    </CompareNav>
  );

  const oldSide = {
    side: "old" as const,
    caption: t("word.oldVersion"),
    content: (
      <div className="px-3 py-3 text-[14px] leading-relaxed sm:px-6" style={{ color: "#1f2328" }}>
        {oldParagraphs.map((p, i) => {
          const gone = changes.filter((c) => c.kind === "delete" && c.oldIndex === i);
          return (
            <div key={i} className={cn("mb-1 rounded px-1", gone.length && "bg-red-500/[0.10]")}>
              {gone.some((g) => g.segments?.length)
                ? gone.find((g) => g.segments?.length)!.segments!.map((s, k) =>
                    s.op === "del" ? (
                      <span key={k} className={MARK_TONE.del}>{s.text}</span>
                    ) : s.op === "same" ? (
                      <span key={k}>{s.text}</span>
                    ) : null,
                  )
                : <span className={cn(gone.length && "line-through decoration-red-400/60")}>{p}</span>}
            </div>
          );
        })}
      </div>
    ),
  };

  const newSide = {
    side: "new" as const,
    caption: t("word.newVersion"),
    content: (
      <div className="px-3 py-3 text-[14px] leading-relaxed sm:px-6" style={{ color: "#1f2328" }} data-testid="docx-flow">
        {rows.map((r, i) => (
          <div
            key={r.key}
            ref={setRowRef(r.key)}
            className={cn(
              "mb-1 rounded px-1",
              r.op !== "same" && OP_CLASS[r.op as DocxOp],
              active >= 0 && rows[active]?.key === r.key && "ring-2 ring-brand",
            )}
          >
            {r.segments
              ? r.segments.map((s, k) =>
                  s.op === "del" ? (
                    <span key={k} className={MARK_TONE.del}>{s.text}</span>
                  ) : s.op === "ins" ? (
                    <span key={k} className={MARK_TONE.ins}>{s.text}</span>
                  ) : (
                    <span key={k}>{s.text}</span>
                  ),
                )
              : r.text}
          </div>
        ))}
      </div>
    ),
  };

  // Two panes put the two documents level: `DocxSplitView` builds the row-aligned pairs (old and
  // new on the same row), so the shell is given that single aligned body plus the two side
  // descriptors for its headers. One pane prints the new document with its changes marked.
  const splitBody = twoPane && oldParagraphs.length > 0;
  const aligned = splitBody ? <DocxSplitView before={oldParagraphs} after={paragraphs} changes={changes as never} /> : null;
  return (
    <CompareShell
      twoPane={splitBody}
      oldSide={{ side: "old", caption: t("word.oldVersion"), content: aligned ?? oldSide.content }}
      newSide={{ side: "new", caption: t("word.newVersion"), content: newSide.content }}
      alignedBody={aligned ?? undefined}
      nav={list}
      testId="docx-view"
    />
  );
}