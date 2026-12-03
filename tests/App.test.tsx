import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";

describe("App", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends a visitor without a session to the login page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: { code: "unauthenticated", message: "Sign in" } },
          { status: 401 },
        ),
      ),
    );
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
  });
});
