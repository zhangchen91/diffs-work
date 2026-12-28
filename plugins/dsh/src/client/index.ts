/** Pending-edit review panel, browser half: footer action, pending list, and whole-file diff viewer. */

import type { ComponentProps, ReactNode } from 'react'
import { createElement } from 'react'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConnectionHandle, SessionId } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: brings the `settings.section` SlotMap entry into this program.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { PendingPanel, SIDEBAR_AUTO_COLLAPSE_PX } from './PendingPanel.tsx'
import { pasteReferenceIntoComposer } from './composer-cover.ts'
import type { PendingPanelProps } from './PendingPanel.tsx'
import { PanelBoundary } from './boundary.tsx'
import { DiffApprovalSettingsTab } from './SettingsTab.tsx'
import { createDiffApprovalPort } from './port.ts'
import { createPendingDiffStore } from './store.ts'
import { attachReferenceRemap } from './remap-sync.ts'
import { conversationAccess } from './conversation-access.ts'
import { shownSessionId, selectedSessionOf } from './session-seat.ts'
import { CHIP_MENU_EVENT, panelHolds, startProducedChipMenu } from './produced-diff.ts'
import type { PendingPanelFace } from './slots.ts'
import { attachDiffDock, createDockState, DIFF_DOCK_ID, DiffDockBody, DiffDockTitle } from './dock.tsx'
import type { DockHostContext } from './dock.tsx'
import { DiffApprovalHeaderEntry } from './header-entry.tsx'
import { attachCodeFont } from './code-font.ts'
import { chipMenuEnabled } from './settings.ts'
import { attachCommentCardTitles } from './comment-card.ts'
import { CommentCardSeat } from './comment-card-seat.tsx'
import { en, NS, zh } from './locales.ts'
import { installDiffsCards } from './diffs-cards.ts'

export type { PendingPanelProps } from './PendingPanel.tsx'
export type { PendingDiffSnapshot, PendingPanelFace } from './slots.ts'
export type { DiffApprovalKey } from './locales.ts'
export { DIFF_APPROVAL_CHANNEL } from './port.ts'

/**
 * The footer seat's registrant: the panel inside its own error boundary, so a
 * crash there cannot retire the entry for the life of the page (see
 * {@link PanelBoundary}).
 * @param props - the seat's runtime props, this plugin's face, and the locale `t`.
 * @returns the boundary-wrapped panel.
 */
function PendingPanelEntry(props: PendingPanelProps): ReactNode {
  // `createElement` rather than JSX: this module is plain `.ts`.
  return createElement(PanelBoundary, { t: props.t }, createElement(PendingPanel, props))
}

/**
 * The header seat's registrant: the entry button inside the same boundary, so a
 * crash costs a visible note rather than the whole button for the page's life.
 * @param props - the seat's runtime props, the face's hooks, and the locale `t`.
 * @returns the boundary-wrapped entry.
 */
function HeaderEntry(props: ComponentProps<typeof DiffApprovalHeaderEntry>): ReactNode {
  return createElement(PanelBoundary, { t: props.t }, createElement(DiffApprovalHeaderEntry, props))
}

/** Required services: locale, slots, the wire channel, the current session, and
 * the layout controller (this plugin collapses the sidebar before its modal opens). */
export const inject = ['slots', 'locale', 'connection', 'sessions', 'layout']

declare const __DIFFS_SITE_CSS__: string;

/**
 * Fill one slot, with the failure contained: a registration runs inside the
 * client's boot (or, for a seat declared later, inside the slot machinery), so a
 * throw here would take down more than this panel. A refused seat costs that one
 * surface, and the reason goes to the console rather than being swallowed.
 * @param slots - the client slot service.
 * @param name - the SlotMap key to fill.
 * @param register - the registration, run when the seat's declaration is live.
 */
function seat(
  slots: { inject(name: string, callback: () => unknown): void },
  name: string,
  register: () => unknown,
): void {
  try {
    slots.inject(name, () => register())
  } catch (error) {
    console.error(`diff-approval could not fill ${name}:`, error)
  }
}

/**
 * The dsh web-react renderer gives `div[data-slot="sidebar.footer.action"]` an
 * inline `display: contents`, so every plugin's footer entry root participates
 * directly in the `.footerActions` flex row — several plugins (e.g. this one
 * plus a file-browser) get crammed into one row and a full-width badge
 * overflows. Stack the slot entries vertically instead (the same fix the
 * dsh-footer-order plugin injects), so each plugin gets its own row.
 *
 * We defer to the dedicated dsh-footer-order plugin when it is present, so the
 * two never fight.
 *
 * Why we detect it by its injected stylesheet's `--dsh-footer-order-gap` custom
 * property rather than by `ctx.slots.entriesOfSlot('settings.plugin.item')`
 * (where footer-order registers its settings card, id `footer-order`): that slot
 * key is not in our SlotMap type (would need a cast) and, more importantly, it
 * may not be an active slot in this dsh version at all — footer-order targets a
 * newer dsh settings API, so the detection could miss footer-order and we would
 * then both inject, fighting over the same `!important` rule. The CSS marker is
 * footer-order's own, and its presence is exactly "footer-order's rule is really
 * applied", which is what decides the layout. So only when the marker is absent
 * do we inject our own rule.
 */
function injectFooterStackStyle(): void {
  if (typeof document === 'undefined') return
  if (document.querySelector('style[data-diff-approval-footer-stack]') !== null) return
  const CSS = 'div[data-slot="sidebar.footer.action"]{display:flex!important;flex-direction:column!important;flex:1 1 auto!important;align-items:stretch!important;}'
  const footerOrderInstalled = (): boolean => {
    // footer-order's injected rule carries this marker; scan every stylesheet.
    for (const style of document.querySelectorAll('style')) {
      if ((style.textContent ?? '').includes('--dsh-footer-order-gap')) return true
    }
    return false
  }
  const inject = (): void => {
    if (document.querySelector('style[data-diff-approval-footer-stack]') !== null) return
    if (footerOrderInstalled()) return  // dsh-footer-order is managing this slot
    const style = document.createElement('style')
    style.setAttribute('data-diff-approval-footer-stack', '')
    style.textContent = CSS
    document.head.appendChild(style)
  }
  if (document.querySelector('div[data-slot="sidebar.footer.action"]') !== null) {
    inject()
    return
  }
  // The footer renders after the app boots; watch for the anchor and check once
  // it appears (footer-order's stylesheet is injected at boot, so its marker
  // would already be present then).
  const observer = new MutationObserver(() => {
    if (document.querySelector('div[data-slot="sidebar.footer.action"]') !== null) {
      observer.disconnect()
      inject()
    }
  })
  observer.observe(document.documentElement, { childList: true, subtree: true })
}

/**
 * Bridge the host's theme to the website stylesheet's theme switch.
 *
 * The compiled site CSS is dark by default (`:root` = obsidian) and selects its
 * light "paper" palette only through `html.theme-paper`. DSH carries its own
 * signal — `body[data-ds-dark-theme]` (and root `color-scheme`) — which the site
 * CSS knows nothing about. Without a bridge, a daytime DSH session (white panel)
 * paints the diff's text in the dark palette's light grey (≈#e6e8ee), i.e. pale
 * text on white — exactly the "白天看不清" the reader reports. Mirror the host's
 * resolved scheme onto the class the site CSS already understands, and keep it
 * in sync when the user flips the theme at runtime.
 */
function syncWebsiteTheme(): void {
  if (typeof document === 'undefined' || document.body === null) return
  const body = document.body
  const dark = body.hasAttribute('data-ds-dark-theme')
    || getComputedStyle(document.documentElement).colorScheme === 'dark'
  document.documentElement.classList.toggle('theme-paper', !dark)
}

/** Install the theme bridge once, following the host's live theme changes. */
function watchWebsiteTheme(): void {
  if (typeof document === 'undefined' || document.body === null) return
  syncWebsiteTheme()
  if (typeof MutationObserver === 'undefined') return
  // The host's ThemePresenter toggles this attribute on the body whenever the
  // resolved theme changes (including `system` following the OS).
  const observer = new MutationObserver(syncWebsiteTheme)
  observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  // `color-scheme` is written as an inline style on <html>; observe it too so
  // a host that signals scheme without the body attribute is still followed.
  const rootObserver = new MutationObserver(syncWebsiteTheme)
  rootObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
  if (typeof matchMedia !== 'undefined') {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', syncWebsiteTheme)
  }
}

/**
 * Mount the pending-edit review panel.
 * @param ctx - Client Cordis context carrying the wire and slot services.
 */
export function apply(ctx: ClientContext): void {
  // The website renderer paints with the site's compiled stylesheet. Inject it
  // once per page, before the first diff body mounts. Syntax token hues are
  // declared for both color schemes so they stay legible when the reader flips
  // the host theme; `token-colours.ts` is the shared source of these values.
  if (typeof document !== 'undefined' && typeof __DIFFS_SITE_CSS__ === 'string' && __DIFFS_SITE_CSS__ !== '' && document.getElementById('diffs-site-css') === null) {
    const style = document.createElement('style');
    style.id = 'diffs-site-css';
    style.textContent = __DIFFS_SITE_CSS__ + '\n'
      + '.dsw-hl-keyword{color:#0a5fa8}.dsw-hl-string{color:#0f7a52}.dsw-hl-comment{color:#5c6470;font-style:italic}'
      + 'body[data-ds-dark-theme] .dsw-hl-keyword{color:#8ecdf5}'
      + 'body[data-ds-dark-theme] .dsw-hl-string{color:#7ee2b8}'
      + 'body[data-ds-dark-theme] .dsw-hl-comment{color:#8b93a7}'
      // The site's `@theme inline` maps `white` / `slate-100` / `slate-200` to
      // FOREGROUND tokens (`--c-fg-strong` / `--c-fg`) so `text-white` reads on
      // its dark canvas. The SAME tokens back the `bg-*` utilities, so on the
      // paper theme a "white" PDF page, a docx pane or a slate "light grey"
      // strip paints in the dark foreground colour — a murky dark panel on the
      // host's white surface. Re-map only the BACKGROUND utilities on the light
      // theme; `text-*` rules keep the (correct, dark) foreground colours.
      + 'html.theme-paper .bg-white{background-color:#ffffff}'
      + 'html.theme-paper .bg-white\\/10{background-color:rgba(255,255,255,.1)}'
      + 'html.theme-paper .bg-white\\/95{background-color:rgba(255,255,255,.95)}'
      + 'html.theme-paper .bg-white\\/\\[0\\.07\\]{background-color:rgba(255,255,255,.07)}'
      + 'html.theme-paper .bg-white\\/\\[0\\.03\\]{background-color:rgba(255,255,255,.03)}'
      + 'html.theme-paper .bg-white\\/\\[0\\.04\\],html.theme-paper .bg-white\\/\\[0\\.06\\],html.theme-paper .bg-white\\/\\[0\\.08\\]{background-color:rgba(255,255,255,.06)}'
      + 'html.theme-paper .bg-slate-100{background-color:#f1f5f9}'
      + 'html.theme-paper .bg-slate-200{background-color:#e2e8f0}'
      // The code view paints extracted/inlined rows with a 50%-opaque dark navy
      // (`bg-[#1d3a4d]/50`) tuned for the dark canvas — on the paper theme it is
      // a murky dark stripe that drowns the line text. Lighten it to a faint tint.
      + 'html.theme-paper .bg-\\[\\#1d3a4d\\]\\/50{background-color:rgba(29,58,77,.08)}'
      // The unified view paints inlined rows cyan (`bg-[#06b6d4]/10`) while the
      // split view uses the navy above — the same operation, two hues. Align the
      // unified one to the navy so single- and two-pane read identically.
      + 'html.theme-paper .bg-\\[\\#06b6d4\\]\\/10{background-color:rgba(29,58,77,.08)}'
      // The unified view adds a faint blue overlay on move-edit rows
      // (`bg-[#009fff]/5`) that the split view does not paint; drop it so both
      // views show the same 10% move tint for that operation.
      + 'html.theme-paper .bg-\\[\\#009fff\\]\\/5{background-color:transparent}'
      // Semantic operation labels (extracted / inlined / renamed / moved) are
      // `text-slate-500` (`--c-muted`) — a small grey note that is hard to read
      // on the tinted rows. Darken just those labels on the light theme.
      // Keep the labels readable but visibly secondary to the code beside them:
      // full-strength foreground made them look like part of the source line.
      + 'html.theme-paper .select-none.text-slate-500{color:color-mix(in srgb, var(--c-fg) 65%, transparent)}'
      // The family views (Excel cells, change lists, Word/Slide/PDF panes)
      // paint values with Tailwind's bright palette (`text-emerald-400`,
      // `text-red-200`, `text-amber-400` …) tuned for the dark canvas. Those
      // are FIXED oklch colours, not theme tokens, so on the paper theme they
      // stay pale and wash out on white. Deepen every bright foreground the
      // viewers use; the tinted BACKGROUNDS (`bg-*-25`, `/10`) stay as-is.
      + 'html.theme-paper .text-emerald-100,html.theme-paper .text-emerald-200,html.theme-paper .text-emerald-300,html.theme-paper .text-emerald-400{color:#065f46}'
      + 'html.theme-paper .text-red-100,html.theme-paper .text-red-200,html.theme-paper .text-red-300,html.theme-paper .text-red-400{color:#991b1b}'
      + 'html.theme-paper .text-amber-200,html.theme-paper .text-amber-300,html.theme-paper .text-amber-400{color:#92400e}'
      + 'html.theme-paper .text-fuchsia-300{color:#86198f}'
      + 'html.theme-paper .text-sky-200,html.theme-paper .text-sky-400{color:#075985}'
      + 'html.theme-paper .text-violet-200,html.theme-paper .text-violet-300,html.theme-paper .text-violet-400{color:#5b21b6}';
    document.head.appendChild(style);
  }
  watchWebsiteTheme()
  // diffs.work's own multi-format comparison card (conversation surface).
  installDiffsCards(ctx as never)
  injectFooterStackStyle()
  // The bundled code font: fetched manifest, injected `@font-face` rules, and
  // the one rule that puts the code column on its 2:1 grid — mobile only, code
  // only, ligatures off. Silent when the host does not serve the slices.
  ctx.effect(() => attachCodeFont(), 'diff-approval: code font')
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-diff-approval: dictionaries')
  const t = ctx.locale.bind(NS)

  const connection = ctx.get('connection') as ConnectionHandle
  // Kept as its own binding as well as being handed to the store: the update check is about the
  // PACKAGE rather than about a session, so it does not belong in the store's own verbs.
  const port = createDiffApprovalPort(connection.rpc)
  const store = createPendingDiffStore(port)

  // The sessions service, read only for the store's own selected session: the other half of "which
  // session is the page showing" is what the Session header entry published (`session-seat.ts`). This is
  // NOT "the session some mount refreshed last" — see `shownSession` below.
  const sessions = ctx.get('sessions') as { current?(): unknown } | undefined
  const selectedFromStore = (): SessionId | undefined => {
    try {
      return selectedSessionOf(sessions?.current?.())
    } catch {
      return undefined
    }
  }

  // Rewrite stale references in the composer the reader is looking at, and in its queued messages, when
  // a pending file's content changes (agent edit, block revert, or an external adoption). `remapFile` is
  // also called directly after a whole-file revert (whose entry leaves the list, so the observation loop
  // cannot see its content change).
  //
  // Every reader below is addressed to the session the PAGE IS SHOWING (`shownSessionId`, resolved per
  // call). It used to be one `currentSessionId` pointer written by whichever seat refreshed last
  // (`onRefresh`): a dock tab left open on another session moved it on every one of that tab's polls, so
  // the remap's baselines were dropped about once a second (a changed file was only ever re-seeded and
  // never remapped), and the draft/queue edits could be aimed at a composer that was not on screen.
  const shownSession = (): SessionId | undefined => shownSessionId(selectedFromStore)
  let remapFile: (sessionId: SessionId, path: string, oldText: string, newText: string) => void = () => {}
  const access = conversationAccess(ctx, shownSession)
  ctx.effect(() => {
    const attached = attachReferenceRemap({
      store,
      readDraft: () => document.querySelector<HTMLTextAreaElement>('[data-composer-card] textarea')?.value,
      writeDraft: access.writeDraft,
      readQueue: access.readQueue,
      writeQueue: access.writeQueue,
      // The draft and the queue this rewrites are the shown session's, so the list it follows is that
      // session's own view. The stored baselines are dropped only when this answers a different session.
      sessionId: shownSession,
    })
    remapFile = attached.remapFile
    return attached.unsubscribe
  }, 'diff-approval: reference remap')

  // Collapse the DSH sidebar before this plugin's modal opens, but only on the
  // narrow (auto-collapse) breakpoint: a wide expanded sidebar is fine (the
  // modal covers it) and must NOT be auto-collapsed. Narrow + manually
  // re-expanded is the overlap case we collapse. The shell marks a closed
  // sidebar with `data-sidebar-collapsed` on `.frame`; we only toggle when it
  // is currently expanded, and guard the toggle so an unwired layout service
  // never crashes the panel.
  const collapseSidebar = (): void => {
    if (window.innerWidth >= SIDEBAR_AUTO_COLLAPSE_PX) return
    const ctxLayout = (ctx as unknown as { layout?: { toggleSidebar(): void } }).layout
    if (ctxLayout === undefined) return
    if (document.querySelector('[data-sidebar-collapsed]') !== null) return
    try {
      ctxLayout.toggleSidebar()
    } catch {
      // The layout face may not be attached yet; the panel still opens.
    }
  }

  ctx.on('connection/reset', () => { store.reset() })

  // The right sidebar as a host for the panel: its state exists from here on, so
  // the footer entry (seated once, below) can carry an observable that flips to
  // "available" whenever the sidebar's services show up. In a build without a
  // right sidebar it simply stays unavailable and the panel keeps opening as the
  // floating overlay. The wiring itself happens *after* the essential
  // registrations: this feature is optional and must never be able to take the
  // panel down with it.
  const dock = createDockState()

  /** The face both the footer panel and the docked tab render with. */
  const buildFace = (): PendingPanelFace => ({
      hooks: { pending: store, dock: dock.face.hooks.dock },
      // The per-session read every seat draws from: a seat asks for ITS session's view and gets that
      // one, so a poll another seat runs for another session cannot put its files under this badge.
      // It sits beside `hooks` rather than inside it — that compartment holds observables only, and
      // the framework binds each of those onto the props (see `PendingViewHooks`).
      pendingView: (sessionId, select) => select(store.viewFor(sessionId)),
      onOpenDock: dock.face.open,
      onDockShowing: dock.face.setShowing,
      onDockClose: dock.face.setClose,
      closeDock: dock.face.close,
      // The read itself, for the session the seat asked about. Nothing else is latched from it: what the
      // page is showing is answered by `shownSession` above, and every reader that knows its own session
      // passes it explicitly (the panel's seats all do).
      onRefresh: (sessionId) => { void store.refresh(sessionId) },
      // The badge's tick, for a seat with nothing on screen: one number, no file content (see
      // `PendingDiffStore.refreshCount`, which also degrades to `refresh` on a host without the endpoint).
      onRefreshCount: (sessionId) => { void store.refreshCount(sessionId) },
      onMarkSeen: (sessionId, id) => { if (sessionId !== undefined) void store.markSeen(sessionId, id) },
      onKeep: (sessionId, path, keepListed) => store.keep(sessionId, path, keepListed),
      onRevert: (sessionId, path, keepListed) => {
        // The entry comes from THIS session's own view: the whole-page snapshot may be pointed at another
        // session's read (another seat's poll), and the reference remap below is about the reader's file.
        const entry = store.viewFor(sessionId).files.find(file => file.id === path)
        const before = entry?.newText
        const after = entry?.oldText
        const filePath = entry?.path
        return store.revert(sessionId, path, keepListed).then(() => {
          // A whole-file revert writes the old text back, so references to the
          // file shift from `newText` to `oldText`.
          if (filePath !== undefined && before !== undefined && after !== undefined) {
            remapFile(sessionId, filePath, before, after)
          }
        })
      },
      onBlockKeep: (sessionId, id, block, removeWhenResolved) => store.blockKeep(sessionId, id, block, removeWhenResolved),
      onBlockRevert: (sessionId, id, block, removeWhenResolved) => store.blockRevert(sessionId, id, block, removeWhenResolved),
      onOpen: (sessionId, id, action) => store.open(sessionId, id, action),
      onPreviewImage: (sessionId, path) => store.previewImage(sessionId, path),
      onUndo: (sessionId) => store.undo(sessionId),
      onRedo: (sessionId) => store.redo(sessionId),
      onImportVcs: (sessionId, includeUntracked) => store.importVcs(sessionId, includeUntracked),
      onRefreshVcs: (sessionId, id, includeUntracked) => store.refreshVcs(sessionId, id, includeUntracked),
      onBrowse: (sessionId, path) => store.browse(sessionId, path),
      onAddPath: (sessionId, path, includeUnchanged, exact) => store.addPath(sessionId, path, includeUnchanged, exact),
      onKeepAll: (sessionId) => store.keepAll(sessionId),
      onRevertAll: (sessionId) => store.revertAll(sessionId),
      onKeepMany: (sessionId, ids, keepListed) => store.keepMany(sessionId, ids, keepListed),
      onRevertMany: (sessionId, ids, keepListed) => store.revertMany(sessionId, ids, keepListed),
      onCommentAdd: (sessionId, comment) => store.commentAdd(sessionId, comment),
      onCommentRemove: (sessionId, id) => store.commentRemove(sessionId, id),
      onCommentRemoveMany: (sessionId, ids) => store.commentRemoveMany(sessionId, ids),
      // The one check that is not about a review: whether a newer RELEASE of this plugin is
      // published. Straight to the port — the store answers about pending entries, and this answers
      // about the package — and the panel asks it once per mount, in the background.
      onCheckUpdate: () => port.checkUpdate(),
      onCommentAsk: (sessionId, id, prompt, text) => store.commentAsk(sessionId, id, prompt, text),
      onCommentSeen: (sessionId, id) => { void store.commentSeen(sessionId, id) },
      onAckRedoCleared: () => store.clearRedoCleared(),
      onAckUndoNotice: () => store.clearUndoNotice(),
      onPasteReference: (sessionId, reference) => {
        // Append the reference to the session's composer draft (replace only
        // when empty), addressed explicitly to the copied reference's session
        // rather than the current-session accessor used by the remap sync. The
        // caret follows only when the panel is not over the composer — see
        // `pasteReferenceIntoComposer`.
        pasteReferenceIntoComposer(
          (text) => { conversationAccess(ctx, () => sessionId).appendDraft(text) },
          reference,
        )
      },
      collapseSidebar,
  })

  // The two seats this plugin cannot work without — its footer entry and its
  // Settings section — are seated under a guard each. A refused or failing
  // registration must cost that one surface, never the plugin's load: `apply`
  // runs inside the client's boot, and a throw here (a seat that was already
  // taken, a registration racing a reload) would take the app down with it rather
  // than just this panel. The failure is said on the console instead of swallowed.
  seat(ctx.slots, 'sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'diff-approval-panel',
    locale: NS,
    inject: buildFace,
  }, PendingPanelEntry))

  // The docked panel's body and chip live in the sidebar's keyed seats. Both
  // registrations are harmless where those seats do not exist (an older app):
  // `ctx.slots.inject` simply never fires. The seat names are strings here
  // because the sidebar's package is not part of this program's SlotMap — the
  // same reason the whole feature is optional.
  const looseSlots = ctx.slots as unknown as {
    inject(name: string, callback: () => unknown): void
    register(config: Record<string, unknown>, component: unknown): unknown
  }
  // The Session header's entry: the same action as the footer's, seated in the
  // header's right-aligned utilities — the cluster the app puts its own
  // more-actions button in (behind which the session-log export lives), and the
  // one place a session's controls stay visible with the sidebar collapsed or
  // hidden. `order: -5` keeps the app's more-actions button last, as its own
  // design has it: the cluster runs ascending, and the app's sits at the default
  // 0, after "open in app" at -10.
  //
  // Guarded on its own: like the docked seats, this slot belongs to a UI package
  // that is not part of this program's SlotMap (so the name is a string), and a
  // host without it must cost the header entry only — never the footer entry.
  try {
    looseSlots.inject('conversation.session.header.utilities', () => looseSlots.register({
      name: 'conversation.session.header.utilities',
      id: 'diff-approval-entry',
      order: -5,
      locale: NS,
      inject: () => ({ ...buildFace() }),
    }, HeaderEntry))
  } catch {
    // No header utilities in this host.
  }

  // The same slot carries this plugin's INVISIBLE comment-card seat: the shell merges `sessionId` and
  // `useChat` onto session-scope slots, and the seat publishes the conversation snapshot so a delivered
  // comment's trigger card can be titled with the file and lines it came from (see `comment-card.ts`).
  // Its own try: a host that refuses the seat costs the card titles, never the header entry above.
  try {
    looseSlots.inject('conversation.session.header.utilities', () => looseSlots.register({
      name: 'conversation.session.header.utilities',
      id: 'diff-approval-comment-card',
      order: -4,
      locale: NS,
      inject: () => ({}),
    }, CommentCardSeat))
  } catch {
    // No session-scope seats in this host: comments still deliver, just with the shell's generic title.
  }

  // The DOM half of the same feature: retitle the trigger cards of comments this plugin delivered.
  ctx.effect(() => attachCommentCardTitles({ t }), 'diff-approval: comment card titles')

  // Guarded as a whole: a seat whose contract differs from the one this was
  // written against costs the docked tab, never the footer entry seated above.
  try {
    looseSlots.inject('sidebar.right.pane.tab', () => looseSlots.register({
      name: 'sidebar.right.pane.tab',
      // A keyed seat dispatches by `key` — here the tab type's own id, which is
      // what the seat looks the body up under. (`id` is the non-keyed seats'
      // spelling; passing it here fails the registration.)
      key: DIFF_DOCK_ID,
      locale: NS,
      inject: () => ({ ...buildFace(), docked: true }),
    }, DiffDockBody))
    looseSlots.inject('sidebar.right.pane.tab.title', () => looseSlots.register({
      name: 'sidebar.right.pane.tab.title',
      key: DIFF_DOCK_ID,
      locale: NS,
      inject: () => ({ ...buildFace() }),
    }, DiffDockTitle))
  } catch {
    // No docked tab in this host.
  }

  // A produced-file chip's own press is a branch: for a file the panel is holding, the press
  // belongs to the panel and becomes a menu (DSH's own open, or the review panel); for every other
  // file the press is left exactly as DSH has it. This is a DOM-level bridge (the harness's
  // ProducedFiles component is untouched) and it injects no control of its own — see produced-diff.ts.
  if (typeof window !== 'undefined') {
    ctx.effect(() => startProducedChipMenu({
      // The panel's list, read at press time: the press is answered on this call, so it cannot wait for a
      // poll. This press carries NO session (the chip is DSH's own DOM, not one of this plugin's seats), so
      // there is no "the session this chip is in" to ask for. What CAN be answered honestly is the
      // page-wide question: is this path pending in any session this page has read?
      //
      // `panelHolds` answers it from every held view's FRESHEST read — the light read's paths as well as
      // the last full read's rows. A file edited since that full read lives only in the paths (nothing
      // re-reads the list while every surface is shut), and it is exactly the newest row the reader
      // presses; a stale answer here under-offers review actions for a file the host would have accepted.
      isPending: (path) => panelHolds(store.views(), path),
      // The reader's setting, read at every press: with the file menu switched off the bridge stands down
      // before it looks at anything (see `ProducedChipBridge.enabled`).
      enabled: () => chipMenuEnabled(),
      onMenu: (detail) => {
        window.dispatchEvent(new CustomEvent(CHIP_MENU_EVENT, { detail }))
      },
    }), 'diff-approval: produced-file chip menu')
  }

  // Now the optional part: discover the right sidebar, register the tab type, and
  // let it host the panel. Guarded as a whole — the panel above is already seated,
  // so a host that rejects any of this (a sandbox, an unexpected service shape)
  // costs the dock, never the panel.
  try {
    attachDiffDock(ctx as unknown as DockHostContext, {
      title: () => t('panel.title'),
      guideDescription: () => t('panel.dockGuide'),
    }, (sidebar, reason) => dock.attach(sidebar, reason))
  } catch {
    // No dock; the footer entry keeps working as the floating overlay.
  }

  // Contribute this plugin's page as a top-level DSH Settings section.
  seat(ctx.slots, 'settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'diff-approval',
    order: 100,
    label: () => t('settings.tabLabel'),
    locale: NS,
  }, DiffApprovalSettingsTab))
}
