/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import dockerfileText from "../Dockerfile?raw";
import nginxText from "../nginx.conf?raw";

describe("Dockerfile", () => {
  const dockerfile = dockerfileText;

  it("builds with Node 22 and serves dist/ with nginx", () => {
    expect(dockerfile).toMatch(/^FROM node:22\S* AS build/m);
    expect(dockerfile).toMatch(/^FROM nginx:\S+/m);
    expect(dockerfile).toMatch(
      /COPY --from=build \/app\/dist \/usr\/share\/nginx\/html/,
    );
    expect(dockerfile).toMatch(
      /nginx\.conf \/etc\/nginx\/conf\.d\/default\.conf/,
    );
  });
});

describe("nginx.conf", () => {
  const conf = nginxText;

  it("falls back to index.html for client routes", () => {
    expect(conf).toMatch(/try_files \$uri \$uri\/ \/index\.html;/);
  });

  it("proxies /api/ to the api service on port 8000", () => {
    expect(conf).toMatch(
      /location \/api\/ \{[^}]*proxy_pass http:\/\/api:8000;/s,
    );
  });

  it("passes Host and Origin through, and does not strip Cookie", () => {
    const block = /location \/api\/ \{([^}]*)\}/s.exec(conf)?.[1] ?? "";
    expect(block).toMatch(/proxy_set_header Host \$http_host;/);
    expect(block).toMatch(/proxy_set_header Origin \$http_origin;/);
    expect(block).not.toMatch(/proxy_set_header Cookie\s+""/);
    expect(block).not.toMatch(/proxy_pass_request_headers off/);
  });

  it("adds no CORS headers (same origin, ADR 0005)", () => {
    expect(conf).not.toMatch(/Access-Control-/i);
  });
});

describe("nginx.conf security headers", () => {
  const conf = nginxText;
  // Drop comments, then split the config into the server-level part and location blocks.
  const code = conf.replace(/#.*$/gm, "");
  const locations = [...code.matchAll(/location [^{]+\{[^}]*\}/g)].map(
    (m) => m[0],
  );
  const serverLevel = locations.reduce((rest, l) => rest.replace(l, ""), code);

  const csp = /add_header Content-Security-Policy "([^"]+)" always;/.exec(
    serverLevel,
  )?.[1];

  it("sets every header at server level with `always`", () => {
    expect(csp).toBeDefined();
    expect(serverLevel).toMatch(
      /add_header X-Content-Type-Options "nosniff" always;/,
    );
    expect(serverLevel).toMatch(
      /add_header Referrer-Policy "no-referrer" always;/,
    );
    expect(serverLevel).toMatch(/add_header X-Frame-Options "DENY" always;/);
  });

  it("has the required CSP directives", () => {
    const directives = new Map(
      (csp ?? "").split(";").map((d) => {
        const [name, ...values] = d.trim().split(/\s+/);
        return [name, values.join(" ")] as const;
      }),
    );
    expect(Object.fromEntries(directives)).toEqual({
      "default-src": "'self'",
      "script-src": "'self'",
      "style-src": "'self'",
      "img-src": "'self' https:",
      "connect-src": "'self'",
      "object-src": "'none'",
      "base-uri": "'none'",
      "form-action": "'self'",
      "frame-ancestors": "'none'",
    });
  });

  it("never allows unsafe-eval, or unsafe-inline for scripts", () => {
    expect(csp).not.toMatch(/unsafe-eval/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it("repeats the headers in any location that sets its own add_header", () => {
    for (const loc of locations.filter((l) => /add_header/.test(l))) {
      expect(loc).toMatch(/Content-Security-Policy/);
      expect(loc).toMatch(/X-Content-Type-Options/);
      expect(loc).toMatch(/Referrer-Policy/);
      expect(loc).toMatch(/X-Frame-Options/);
    }
  });

  it("leaves /api/ without its own add_header (only server-level headers apply)", () => {
    const api = locations.find((l) => /location \/api\//.test(l)) ?? "";
    expect(api).not.toMatch(/add_header/);
  });
});
