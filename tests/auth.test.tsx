import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../src/App";
import { AuthProvider, useBeforeLogout } from "../src/auth/AuthContext";

vi.mock("../src/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } };
});

import { ApiError, api } from "../src/api/client";

const get = vi.mocked(api.get) as unknown as ReturnType<typeof vi.fn>;
const post = vi.mocked(api.post) as unknown as ReturnType<typeof vi.fn>;

const ana = {
  id: "u1",
  email: "ana@example.com",
  created_at: "2026-12-01T00:00:00Z",
};

const unauthenticated = () =>
  new ApiError(401, "unauthenticated", "Sign in to continue");

function renderAt(path: string, extra?: React.ReactNode) {
  return render(
    <AuthProvider>
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: [path] })}
      />
      {extra}
    </AuthProvider>,
  );
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

// GET /me answers with the user, GET /notes with an empty list.
function signedIn() {
  get.mockImplementation(async (path: string) =>
    path === "/notes" ? { items: [] } : ana,
  );
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe("route guard", () => {
  it("calls GET /me and redirects to login on 401", async () => {
    get.mockRejectedValue(unauthenticated());
    renderAt("/");
    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/me");
  });

  it("shows the protected page and the signed-in email when /me succeeds", async () => {
    signedIn();
    renderAt("/");
    expect(await screen.findByText("ana@example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("shows an error, not the login page, when /me fails for another reason", async () => {
    get.mockRejectedValue(new ApiError(502, null, "Request failed"));
    renderAt("/");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not check your session",
    );
  });
});

describe("sign-up", () => {
  it("creates the account, signs in and lands on the app", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockResolvedValue(ana);
    renderAt("/signup");
    await screen.findByRole("heading", { name: "Sign up" });
    fill("Email", "ana@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByText("ana@example.com")).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/auth/signup", {
      email: "ana@example.com",
      password: "correct horse",
    });
  });

  it("shows validation_failed messages next to their fields", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockRejectedValue(
      new ApiError(422, "validation_failed", "Invalid input", {
        email: "enter a valid email address",
        password: "must be at least 8 characters",
      }),
    );
    renderAt("/signup");
    await screen.findByRole("heading", { name: "Sign up" });
    fill("Email", "nope");
    fill("Password", "short");
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    expect(
      await screen.findByText("enter a valid email address"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("must be at least 8 characters"),
    ).toBeInTheDocument();
  });

  it("shows the email_taken message", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockRejectedValue(
      new ApiError(
        409,
        "email_taken",
        "an account with this email already exists",
      ),
    );
    renderAt("/signup");
    await screen.findByRole("heading", { name: "Sign up" });
    fill("Email", "ana@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "an account with this email already exists",
    );
  });
});

describe("server and network errors", () => {
  const GENERIC = "Something went wrong. Please try again.";

  it.each(["/signup", "/login"])(
    "%s shows the generic message for internal_error, never server text",
    async (path) => {
      get.mockRejectedValue(unauthenticated());
      post.mockRejectedValue(
        new ApiError(500, "internal_error", "raw server detail"),
      );
      renderAt(path);
      await screen.findByRole("button");
      fill("Email", "ana@example.com");
      fill("Password", "correct horse");
      fireEvent.click(
        screen.getByRole("button", { name: /^(Sign up|Log in)$/ }),
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(GENERIC);
      expect(alert).not.toHaveTextContent("raw server detail");
    },
  );

  it("shows the generic message for a 5xx whose message is not the contract's", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockRejectedValue(new ApiError(503, null, "upstream down"));
    renderAt("/login");
    await screen.findByRole("heading", { name: "Log in" });
    fill("Email", "ana@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(GENERIC);
  });

  it("shows the generic message when the network fails", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockRejectedValue(new TypeError("Failed to fetch"));
    renderAt("/login");
    await screen.findByRole("heading", { name: "Log in" });
    fill("Email", "ana@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(GENERIC);
  });
});

describe("login", () => {
  it("signs in and lands on the app", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockResolvedValue(ana);
    renderAt("/login");
    await screen.findByRole("heading", { name: "Log in" });
    fill("Email", "ana@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("ana@example.com")).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/auth/login", {
      email: "ana@example.com",
      password: "correct horse",
    });
  });

  it("shows the generic invalid_credentials message", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockRejectedValue(
      new ApiError(
        401,
        "invalid_credentials",
        "email or password is incorrect",
      ),
    );
    renderAt("/login");
    await screen.findByRole("heading", { name: "Log in" });
    fill("Email", "ana@example.com");
    fill("Password", "wrong password");
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "email or password is incorrect",
    );
  });

  it("shows validation_failed messages next to their fields", async () => {
    get.mockRejectedValue(unauthenticated());
    post.mockRejectedValue(
      new ApiError(422, "validation_failed", "Invalid input", {
        email: "enter a valid email address",
      }),
    );
    renderAt("/login");
    await screen.findByRole("heading", { name: "Log in" });
    fill("Email", "nope");
    fill("Password", "whatever");
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByText("enter a valid email address"),
    ).toBeInTheDocument();
  });

  it("sends a signed-in visitor on to the app", async () => {
    signedIn();
    renderAt("/login");
    expect(await screen.findByText("ana@example.com")).toBeInTheDocument();
  });
});

describe("log out", () => {
  it("calls POST /auth/logout and returns to the login page", async () => {
    signedIn();
    post.mockResolvedValue(undefined);
    renderAt("/");
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }));

    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/auth/logout");
  });

  it("stays signed in when the logout request fails", async () => {
    signedIn();
    post.mockRejectedValue(new ApiError(500, null, "Request failed"));
    renderAt("/");
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not log out",
    );
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
  });

  it("lets an onBeforeLogout hook veto the logout", async () => {
    signedIn();
    const veto = vi.fn(() => false);
    function Editor() {
      useBeforeLogout(veto);
      return null;
    }
    renderAt("/", <Editor />);
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }));

    await waitFor(() => expect(veto).toHaveBeenCalled());
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
  });

  it("logs out when the hook allows it", async () => {
    signedIn();
    post.mockResolvedValue(undefined);
    function Editor() {
      useBeforeLogout(() => Promise.resolve(true));
      return null;
    }
    renderAt("/", <Editor />);
    fireEvent.click(await screen.findByRole("button", { name: "Log out" }));

    expect(
      await screen.findByRole("heading", { name: "Log in" }),
    ).toBeInTheDocument();
  });
});
