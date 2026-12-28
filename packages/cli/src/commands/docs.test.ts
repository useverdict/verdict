import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../command-runner.js";
import { commandRegistry } from "../command-registry.js";

const baseUrl = "https://docs.example";
function page(slug: string, title: string, group: string, subgroup: string | null = null) {
  return {
    slug,
    title,
    group,
    subgroup,
    description: `Read about ${title.toLowerCase()}.`,
    url: `${baseUrl}/${slug}`,
    mdUrl: `${baseUrl}/${slug}.md`,
    sections: [],
  };
}
const index = {
  version: 1,
  baseUrl,
  groups: ["Get Started", "Authorization Policies"],
  pages: [
    page("docs", "Introduction", "Get Started"),
    {
      ...page("docs/policies/storage", "Storage", "Authorization Policies", "Design"),
      sections: [
        { id: "overview", heading: "Storage", level: 1, content: "Storage configuration." },
        {
          id: "stored-negation",
          heading: "Stored Negation",
          level: 2,
          content: "Use **stored negation** with the `@table` directive.",
        },
        {
          id: "lookups",
          heading: "Lookups",
          level: 2,
          content: "The @table directive maps existing SQL rows with stored negation.",
        },
      ],
    },
  ],
};
const markdown = [
  "# Language",
  "",
  "## Stored Negation",
  "",
  "Use negation in a rule.",
  "",
  "```md",
  "## Example",
  "```",
  "",
  "### Nested",
  "",
  "Nested details.",
  "",
  "Another heading",
  "---------------",
  "",
  "Other details.",
  "",
].join("\n");
const request = vi.fn<typeof fetch>();
let cacheDir: string;

beforeEach(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), "verdict-docs-test-"));
  vi.stubEnv("VERDICT_DOCS_CACHE_DIR", cacheDir);
  vi.stubEnv("VERDICT_DOCS_BASE_URL", baseUrl);
  vi.stubGlobal("fetch", request);
  request.mockReset();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  process.exitCode = 0;
  await rm(cacheDir, { recursive: true, force: true });
});

async function invoke(...args: string[]) {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    await runCli(["docs", ...args], commandRegistry, "test");
    return {
      stdout: [...log.mock.calls, ...write.mock.calls].map(([value]) => String(value)).join("\n"),
      stderr: error.mock.calls.map(([value]) => String(value)).join("\n"),
      exitCode: process.exitCode,
    };
  } finally {
    log.mockRestore();
    error.mockRestore();
    write.mockRestore();
  }
}

describe("verdict docs", () => {
  it("lists matching groups and subgroups and reports empty filters from the index", async () => {
    request.mockResolvedValueOnce(Response.json(index));
    const result = await invoke("list", "--group", "authorization policies");
    expect(result.stdout).toBe(
      "## Authorization Policies\n### Design\n- docs/policies/storage — Storage: Read about storage.",
    );
    expect((await invoke("list", "--group", "Other")).stdout).toBe(
      'No documentation pages match group "Other".',
    );
    expect(JSON.parse((await invoke("list", "--json")).stdout)).toMatchObject({
      groups: index.groups,
      pages: index.pages.map(({ slug }) => ({ slug })),
    });
    expect(request).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/docs/search-index.json`,
      expect.anything(),
    );
  });

  it("ranks matching sections, applies the group and limit, and prints plain-text snippets", async () => {
    request.mockResolvedValueOnce(Response.json(index));
    const result = await invoke("search", "stored negation", "--limit", "1");
    expect(result.stdout).toBe(
      'docs/policies/storage#stored-negation — Storage · Stored Negation\n  Use stored negation with the @table directive.\n\nRun "verdict docs get <slug>" to read a page in full.',
    );
    expect((await invoke("search", "stored negation", "--group", "Get Started")).stdout).toBe(
      'No documentation matches "stored negation".',
    );
    const matches = JSON.parse(
      (await invoke("search", "@table", "--limit", "1", "--json")).stdout,
    ).matches;
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ slug: "docs/policies/storage" });
  });

  it("keeps the best matching section per page before applying the search limit", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        ...index,
        pages: [
          ...index.pages,
          {
            ...page("docs/quickstart", "Quickstart", "Get Started"),
            sections: [
              {
                id: "overview",
                heading: "Quickstart",
                level: 1,
                content: "For an advanced topic, read about stored negation in the storage guide.",
              },
            ],
          },
        ],
      }),
    );
    const result = await invoke("search", "stored negation", "--limit", "2", "--json");
    expect(JSON.parse(result.stdout).matches).toMatchObject([
      { slug: "docs/policies/storage", section: { id: "stored-negation" } },
      { slug: "docs/quickstart", section: { id: "overview" } },
    ]);
  });

  it.each([
    ["docs", "docs"],
    ["/docs", "docs"],
    ["docs/quickstart", "docs/quickstart"],
    ["quickstart", "docs/quickstart"],
    ["/docs/quickstart.md", "docs/quickstart"],
    ["policies/designing-policies", "docs/policies/designing-policies"],
  ])("fetches %s as raw Markdown from the explicit base URL", async (slug, normalized) => {
    request.mockResolvedValueOnce(new Response(markdown));
    const result = await invoke("get", slug, "--base-url", "https://override.example/");
    expect(result).toEqual({ stdout: markdown, stderr: "", exitCode: 0 });
    expect(request).toHaveBeenCalledExactlyOnceWith(
      `https://override.example/${normalized}.md`,
      expect.anything(),
    );
  });

  it("selects a heading by ID or substring and preserves nested headings and fences", async () => {
    request.mockResolvedValueOnce(new Response(markdown));
    const result = await invoke(
      "get",
      "reference/language",
      "--section",
      "#STORED-NEGATION",
      "--json",
    );
    const content = markdown.slice(
      markdown.indexOf("## Stored"),
      markdown.indexOf("Another heading"),
    );
    expect(JSON.parse(result.stdout)).toMatchObject({
      slug: "docs/reference/language",
      markdown: content,
    });
    expect((await invoke("get", "reference/language", "--section", "negation")).stdout).toBe(
      content,
    );
    const missing = await invoke("get", "reference/language", "--section", "Lists");
    expect(missing.stderr).toContain(
      "Available headings: Language, Stored Negation, Nested, Another heading",
    );
    expect(missing.stderr).not.toContain("Example");
    expect(missing.exitCode).toBe(1);
  });

  it("selects a numbered heading by its published ID", async () => {
    const section = "## 1. Install the CLI\n\nInstall Verdict with your package manager.\n\n";
    request.mockResolvedValueOnce(new Response(`# Quickstart\n\n${section}## 2. Run Verdict\n`));
    const result = await invoke("get", "quickstart", "--section", "1-install-the-cli");
    expect(result).toEqual({ stdout: section, stderr: "", exitCode: 0 });
  });

  it.each([
    ["get", "../quickstart"],
    ["get", "docs/%2e%2e/quickstart"],
    ["get", "quick start"],
    ["list", "--base-url", "file:///tmp"],
    ["search", "", "--limit", "1"],
    ["search", "storage", "--limit", "1.5"],
  ])("rejects invalid arguments before fetching (%s)", async (...args) => {
    const result = await invoke(...args, "--json");
    expect(JSON.parse(result.stdout).error.code).toBe("invalid-arguments");
    expect(result.exitCode).toBe(1);
    expect(request).not.toHaveBeenCalled();
  });

  it("explains how to find valid slugs after a 404", async () => {
    request.mockResolvedValueOnce(new Response(null, { status: 404 }));
    const result = await invoke("get", "missing");
    expect(result.stderr).toContain("verdict docs list");
    expect(result.stderr).toContain("verdict docs search");
    expect(result.exitCode).toBe(1);
  });

  it.each(["text/html; charset=UTF-8", "Application/XHTML+XML"])(
    "rejects a %s response without caching it as Markdown",
    async (contentType) => {
      request
        .mockResolvedValueOnce(
          new Response("<html><body>Website fallback</body></html>", {
            headers: { "Content-Type": contentType, ETag: '"html"' },
          }),
        )
        .mockResolvedValueOnce(new Response(markdown));
      const result = await invoke("get", "quickstart", "--json");
      expect(JSON.parse(result.stdout)).toMatchObject({
        error: { code: "io-error", message: expect.stringContaining("HTML") },
      });
      expect(result.exitCode).toBe(1);
      expect((await invoke("get", "quickstart")).stdout).toBe(markdown);
      expect(request).toHaveBeenCalledTimes(2);
      expect(new Headers(request.mock.calls[1]?.[1]?.headers).has("If-None-Match")).toBe(false);
    },
  );

  it("reports an invalid index as an I/O error", async () => {
    request.mockResolvedValueOnce(Response.json({ ...index, pages: [null] }));
    const result = await invoke("list", "--json");
    expect(JSON.parse(result.stdout).error.code).toBe("io-error");
    expect(result.exitCode).toBe(1);
  });

  it("reuses fresh cache entries and revalidates stale entries with their ETag", async () => {
    const ttl = 15 * 60 * 1000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    request
      .mockResolvedValueOnce(Response.json(index, { headers: { etag: '"v1"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const first = await invoke("list", "--json");
    clock.mockReturnValue(1000 + ttl - 1);
    expect(await invoke("list", "--json")).toEqual(first);
    expect(request).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(1000 + ttl);
    expect(await invoke("list", "--json")).toEqual(first);
    expect(new Headers(request.mock.calls[1]?.[1]?.headers).get("If-None-Match")).toBe('"v1"');
    clock.mockReturnValue(1000 + 2 * ttl - 1);
    expect(await invoke("list", "--json")).toEqual(first);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("falls back to stale Markdown on network errors and requires a network response on refresh", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    request
      .mockResolvedValueOnce(new Response(markdown))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response("# Updated\n"));
    expect((await invoke("get", "docs")).stdout).toBe(markdown);
    clock.mockReturnValue(1000 + 15 * 60 * 1000);
    expect((await invoke("get", "docs")).stdout).toBe(markdown);
    const failed = await invoke("get", "docs", "--refresh");
    expect(failed.stderr).toContain("Could not reach");
    expect(failed.exitCode).toBe(1);
    clock.mockReturnValue(1001);
    expect((await invoke("get", "docs", "--refresh")).stdout).toBe("# Updated\n");
    expect((await invoke("get", "docs")).stdout).toBe("# Updated\n");
    expect(request).toHaveBeenCalledTimes(4);
  });
});
