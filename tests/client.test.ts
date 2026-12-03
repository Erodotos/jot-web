import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import {
  ApiError,
  api,
  type Note,
  type NoteSummary,
  type User,
} from "../src/api/client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("api client", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  function lastCall(): { url: string; init: RequestInit } {
    const call = fetchMock.mock.calls.at(-1);
    if (!call) throw new Error("fetch was not called");
    return { url: String(call[0]), init: call[1] ?? {} };
  }

  it("GETs under /api with same-origin credentials and parses the JSON body", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { id: "u1", email: "ana@example.com" }),
    );

    const user = await api.get("/me");

    expect(user).toEqual({ id: "u1", email: "ana@example.com" });
    const { url, init } = lastCall();
    expect(url).toBe("/api/me");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("same-origin");
    expect(new Headers(init.headers).get("Accept")).toBe("application/json");
  });

  it("sends JSON bodies with a JSON content type", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, { id: "u1", email: "ana@example.com" }),
    );

    await api.post("/auth/signup", {
      email: "ana@example.com",
      password: "correct horse",
    });

    const { url, init } = lastCall();
    expect(url).toBe("/api/auth/signup");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(new Headers(init.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      email: "ana@example.com",
      password: "correct horse",
    });
  });

  it("PUTs JSON to a path with an id", async () => {
    const note = {
      id: "n1",
      title: "t",
      body: "b",
      version: 2,
      created_at: "2026-11-29T00:00:00Z",
      updated_at: "2026-11-29T00:00:01Z",
    };
    fetchMock.mockResolvedValue(jsonResponse(200, note));

    const saved = await api.put("/notes/n1", {
      title: "t",
      body: "b",
      version: 1,
    });

    expect(saved).toEqual(note);
    const { url, init } = lastCall();
    expect(url).toBe("/api/notes/n1");
    expect(init.method).toBe("PUT");
  });

  it("sends a JSON content type and an empty JSON body on a bodiless POST (the contract requires it)", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const result = await api.post("/auth/logout");

    expect(result).toBeUndefined();
    const { init } = lastCall();
    expect(init.method).toBe("POST");
    // jot-api refuses a state-changing request without a JSON body, so an empty object goes out.
    expect(init.body).toBe("{}");
    expect(new Headers(init.headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("turns the contract Error body into a typed ApiError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, {
        error: {
          code: "validation_failed",
          message: "Check the highlighted fields",
          fields: { password: "At least 8 characters" },
        },
      }),
    );

    const error = await api
      .post("/auth/signup", { email: "ana@example.com", password: "short" })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: "validation_failed",
      message: "Check the highlighted fields",
      fields: { password: "At least 8 characters" },
    });
  });

  it("gives an empty fields map when the Error body has none", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, {
        error: { code: "unauthenticated", message: "Sign in first" },
      }),
    );

    const error = await api.get("/me").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 401,
      code: "unauthenticated",
      fields: {},
    });
  });

  it("raises an ApiError with a null code when the error body is not the contract shape", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>Bad Gateway</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    );

    const error = await api.get("/notes").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 502, code: null, fields: {} });
  });

  it("does not treat an unknown error code as a contract error", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(500, { error: { code: "boom", message: "x" } }),
    );

    const error = await api.get("/notes").catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 500, code: null });
  });
});

describe("api client types", () => {
  it("takes paths, bodies and response types from the contract", () => {
    // Only type-checked (by tsc in `make lint`); never called.
    const typeChecks = () => {
      expectTypeOf(api.get("/me")).resolves.toEqualTypeOf<User>();
      expectTypeOf(api.get("/notes")).resolves.toEqualTypeOf<{
        items: NoteSummary[];
      }>();
      expectTypeOf(api.get(`/notes/${"id"}`)).resolves.toEqualTypeOf<Note>();
      expectTypeOf(
        api.post("/notes", { title: "t", body: "b" }),
      ).resolves.toEqualTypeOf<Note>();
      expectTypeOf(
        api.post("/auth/logout"),
      ).resolves.toEqualTypeOf<undefined>();
      // @ts-expect-error not a contract path
      void api.get("/nope");
      // @ts-expect-error PUT needs the version the edit was based on
      void api.put("/notes/n1", { title: "t", body: "b" });
      // @ts-expect-error logout takes no body
      void api.post("/auth/logout", {});
      // @ts-expect-error signup needs a body
      void api.post("/auth/signup");
    };
    expectTypeOf(typeChecks).toBeFunction();
  });

  describe("server and network failures", () => {
    const GENERIC = "Something went wrong. Please try again.";
    const fetchMock = vi.fn<typeof fetch>();
    beforeEach(() => {
      vi.stubGlobal("fetch", fetchMock);
    });
    afterEach(() => {
      fetchMock.mockReset();
      vi.unstubAllGlobals();
    });

    it("replaces the message of a 500 internal_error with the generic one", async () => {
      fetchMock.mockResolvedValue(
        jsonResponse(500, {
          error: {
            code: "internal_error",
            message: "pq: connection refused at 10.0.0.5",
          },
        }),
      );

      const error = await api.get("/me").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({
        status: 500,
        code: "internal_error",
        message: GENERIC,
      });
    });

    it("uses the generic message for any 5xx, even with a raw body", async () => {
      fetchMock.mockResolvedValue(
        new Response("<html>boom</html>", { status: 502 }),
      );

      await expect(api.get("/me")).rejects.toMatchObject({
        status: 502,
        code: null,
        message: GENERIC,
      });
    });

    it("turns a network failure into an ApiError with the generic message", async () => {
      fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

      const error = await api.get("/me").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ code: null, message: GENERIC });
    });
  });
});
