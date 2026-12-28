/**
 * Test-only lucide-react stub. The real lucide-react in this monorepo resolves against React 19,
 * but the plugin's render tests run on React 18 — its icons would be React-19 elements that React
 * 18 rejects as children ("Objects are not valid as a React child"). These assertions check diff
 * structure (data-testids), not icons, so a vanilla React component per icon is enough.
 */
import * as React from "react";

const make = (name: string) => {
  const Icon = (_props: Record<string, unknown>) => React.createElement("span", { "data-icon": name });
  Icon.displayName = name;
  return Icon;
};

// Every icon imported by the diff-ui views reachable from website-diff.tsx.
export const ArrowLeftRight = make("ArrowLeftRight");
export const ArrowRightLeft = make("ArrowRightLeft");
export const ChevronDown = make("ChevronDown");
export const ChevronLeft = make("ChevronLeft");
export const ChevronRight = make("ChevronRight");
export const CornerDownRight = make("CornerDownRight");
export const Download = make("Download");
export const ExternalLink = make("ExternalLink");
export const FileSpreadsheet = make("FileSpreadsheet");
export const FileText = make("FileText");
export const Loader2 = make("Loader2");
export const Presentation = make("Presentation");
export const Rows3 = make("Rows3");
export const ScanLine = make("ScanLine");
export const Search = make("Search");
export const ServerOff = make("ServerOff");
export const Terminal = make("Terminal");

// A catch-all default export in case anything imports the namespace.
export default new Proxy({}, { get: (_t, prop) => make(String(prop)) });
