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
