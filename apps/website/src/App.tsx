import * as React from "react";
import { TopBar, Footer } from "@/components/shell/chrome";
import { CTA, FormatsGrid, HomeHero, HowItWorks, Roadmap, TryNow, WhyLocal, EnginePlan } from "@/components/home/home";
import { Verification } from "@/components/home/verification";
import { ConfigPage } from "@/pages/config";
import { CompareStudio } from "@/components/compare/studio";
import Case1Page from "@/pages/case1";
import { DownloadPage } from "@/pages/download";
import { HowPage } from "@/pages/how";
import { AboutPage } from "@/pages/about";
import { FormatsPage } from "@/pages/formats";
import HubPage from "@/pages/hub";
import { useHashRoute, type Route } from "@/lib/router";
import { useI18n } from "@diffs/i18n";

/** Keeps one broken viewer from taking the whole page down; shows the error instead. */
class Boundary extends React.Component<
  { children: React.ReactNode; name: string },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: unknown) {
    console.error("[diffs] viewer crashed", this.props.name, error, info);
    // keep the failure addressable from a test harness (screenshots alone hide it)
    (globalThis as { __diffsViewerError?: string }).__diffsViewerError = `${this.props.name}: ${error.message}`;
  }
  render() {
    if (this.state.error) {
      return (
        <div className="m-4 rounded-xl border border-red-500/30 bg-red-500/[0.06] p-4 text-[13px] text-red-200">
          {this.props.name}: {this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

const TITLE_KEYS: Record<Route, string> = {
  home: "title.home",
  compare: "title.compare",
  formats: "title.formats",
  how: "title.how",
  download: "title.download",
  about: "title.about",
  verify: "title.verify",
  config: "title.config",
  case1: "Case 1: 01-code.ts",
  hub: "title.compare",
};

export default function App(): React.ReactElement {
  // An iframe on GitHub should show only the diff, not the site chrome.
  const embedMode = window.location.hash.includes("embed=1");
  const [route, go] = useHashRoute();
  const { t, locale, ready } = useI18n();

  React.useEffect(() => {
    document.title = ready ? t(TITLE_KEYS[route]) : "diffs.work";
  }, [route, t, ready, locale]);

  return (
    <div className="flex min-h-full flex-col">
      {embedMode ? null : <TopBar route={route} go={go} />}
      <main className="flex-1">
        {route === "home" ? (
          <>
            <HomeHero go={go} />
            <Verification go={go} />
            <FormatsGrid go={go} />
            <WhyLocal />
            <EnginePlan />
            <HowItWorks />
            <TryNow />
            <Roadmap />
            <CTA go={go} />
          </>
        ) : null}
        {route === "compare" ? (
          <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
            <Boundary name="compare">
              <CompareStudio />
            </Boundary>
            <div className="mt-10">
              <WhyLocal />
            </div>
          </div>
        ) : null}
        {route === "hub" ? <HubPage /> : null}
        {route === "formats" ? <FormatsPage /> : null}
        {route === "how" ? <HowPage /> : null}
        {route === "download" ? <DownloadPage /> : null}
        {route === "about" ? <AboutPage go={go} /> : null}
        {route === "verify" ? <HubPage defaultPath="zhangchen91/diffs-work/commit/2abb6ee177c7c0803cc87514300d41474bfec77a" /> : null}
        {route === "config" ? <ConfigPage go={go} /> : null}
        {route === "case1" ? <Case1Page /> : null}
      </main>
      {embedMode ? null : <Footer go={go} />}
    </div>
  );
}
