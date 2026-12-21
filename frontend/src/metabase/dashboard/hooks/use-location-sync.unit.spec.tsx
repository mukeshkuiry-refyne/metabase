import { useRef, useState } from "react";
import { useMount } from "react-use";

import { renderWithProviders, screen } from "__support__/ui";
import type { Location } from "metabase/router";
import {
  Route,
  RouterProviderMemory,
  useLocation,
  useNavigate,
} from "metabase/router";

import { useLocationSync } from "./use-location-sync";

interface SetupOpts {
  initialRoute: string;
  hashAfterRender?: string;
}

function TestDashboard({
  hashAfterRender,
}: Pick<SetupOpts, "hashAfterRender">) {
  // The hook takes the legacy compat `Location`, which adds `query` and `action`
  // on top of what `useLocation` returns. It only reads `hash`, so the narrower
  // location stands in for the route prop the dashboard passes.
  const location = useLocation() as Location;
  const renderCount = useRef(0);
  renderCount.current += 1;

  // Stands in for the embed preview: it changes the hash of the iframe after a render, before the hook writes
  const navigate = useNavigate();
  useMount(() => {
    if (hashAfterRender) {
      navigate({ ...location, hash: hashAfterRender }, { replace: true });
    }
  });

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshPeriod, setRefreshPeriod] = useState<number | null>(null);

  useLocationSync<boolean>({
    key: "fullscreen",
    value: isFullscreen,
    onChange: (value) => setIsFullscreen(value ?? false),
    location,
  });

  useLocationSync<number | null>({
    key: "refresh",
    value: refreshPeriod,
    onChange: setRefreshPeriod,
    location,
  });

  return (
    <div>
      <span data-testid="render-count">{renderCount.current}</span>
      <span data-testid="url">{`${location.pathname}${location.hash}`}</span>
      <span data-testid="fullscreen">{String(isFullscreen)}</span>
    </div>
  );
}

const setup = ({ initialRoute, hashAfterRender }: SetupOpts) =>
  renderWithProviders(
    <Route
      path="/dashboard/1"
      element={<TestDashboard hashAfterRender={hashAfterRender} />}
    />,
    {
      withRouter: true,
      initialRoute,
    },
  );

describe("useLocationSync", () => {
  it("settles instead of looping replaces when the url already matches", async () => {
    setup({ initialRoute: "/dashboard/1" });

    expect(await screen.findByTestId("url")).toHaveTextContent("/dashboard/1");
    expect(Number(screen.getByTestId("render-count").textContent)).toBeLessThan(
      10,
    );
  });

  it("settles when the hash carries a non-default value", async () => {
    setup({ initialRoute: "/dashboard/1#fullscreen=true" });

    expect(await screen.findByTestId("fullscreen")).toHaveTextContent("true");
    expect(screen.getByTestId("url")).toHaveTextContent(
      "/dashboard/1#fullscreen",
    );
    expect(Number(screen.getByTestId("render-count").textContent)).toBeLessThan(
      10,
    );
  });

  it("keeps a hash option that arrives after the render when it has no synced key to write (metabase#61741)", async () => {
    setup({
      initialRoute: "/dashboard/1#bordered=true",
      hashAfterRender: "#theme=night&bordered=true",
    });

    expect(await screen.findByTestId("url")).toHaveTextContent(
      "/dashboard/1#theme=night&bordered",
    );
    expect(screen.getByTestId("fullscreen")).toHaveTextContent("false");
  });

  it("keeps a hash option that arrives after the render when it writes a synced key (metabase#61741)", async () => {
    setup({
      initialRoute: "/dashboard/1#fullscreen=true",
      hashAfterRender: "#theme=night&fullscreen=true",
    });

    expect(await screen.findByTestId("fullscreen")).toHaveTextContent("true");
    expect(screen.getByTestId("url")).toHaveTextContent(
      "/dashboard/1#theme=night&fullscreen",
    );
  });

  it("keeps the path when Metabase runs on a subpath", async () => {
    renderWithProviders(
      <RouterProviderMemory
        routes={[{ path: "/dashboard/1", element: <TestDashboard /> }]}
        initialRoute="/subpath/dashboard/1#fullscreen=true"
        basename="/subpath"
      />,
    );

    expect(await screen.findByTestId("url")).toHaveTextContent(
      "/dashboard/1#fullscreen",
    );
  });
});
