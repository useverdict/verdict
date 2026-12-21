import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { CommandFailure } from "./command-definition.js";

export interface DocsSearchSection {
  id: string;
  heading: string;
  level: number;
  content: string;
}

export interface DocsSearchPage {
  slug: string;
  title: string;
  description: string;
  group: string;
  subgroup: string | null;
  url: string;
  mdUrl: string;
  sections: DocsSearchSection[];
}

export interface DocsSearchIndex {
  version: 1;
  baseUrl: string;
  groups: string[];
  pages: DocsSearchPage[];
}

type DocsClientOptions = {
  baseUrl?: string;
  refresh?: boolean;
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => number;
};

type CacheEntry = { etag?: string; fetchedAt: number; body: string };

const cacheTtl = 15 * 60 * 1000;

function parseBaseUrl(value: string): string {
  const url = URL.parse(value);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new CommandFailure(
      "invalid-arguments",
      "The documentation base URL must be an HTTP or HTTPS URL without credentials, a query, or a fragment.",
    );
  }
  return url.href.replace(/\/+$/, "");
}

export function normalizeDocsSlug(value: string): string {
  const slug = value.trim().replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.md$/, "");
  if (!/^[a-z\d_-]+(?:\/[a-z\d_-]+)*$/i.test(slug)) {
    throw new CommandFailure(
      "invalid-arguments",
      `Invalid documentation slug ${JSON.stringify(value)}.`,
    );
  }
  return slug === "docs" || slug.startsWith("docs/") ? slug : `docs/${slug}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSection(value: unknown): value is DocsSearchSection {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.heading === "string" &&
    typeof value.level === "number" &&
    typeof value.content === "string"
  );
}

function isPage(value: unknown): value is DocsSearchPage {
  return (
    isRecord(value) &&
    typeof value.slug === "string" &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    typeof value.group === "string" &&
    (typeof value.subgroup === "string" || value.subgroup === null) &&
    typeof value.url === "string" &&
    typeof value.mdUrl === "string" &&
    Array.isArray(value.sections) &&
    value.sections.every(isSection)
  );
}

function parseIndex(body: string): DocsSearchIndex {
  let index: unknown;
  try {
    index = JSON.parse(body);
  } catch {
    throw new CommandFailure("io-error", "The documentation search index contains invalid JSON.");
  }
  if (
    !isRecord(index) ||
    index.version !== 1 ||
    typeof index.baseUrl !== "string" ||
    !Array.isArray(index.groups) ||
    !index.groups.every((group: unknown) => typeof group === "string") ||
    !Array.isArray(index.pages) ||
    !index.pages.every(isPage)
  ) {
    throw new CommandFailure(
      "io-error",
      "The documentation search index has an unsupported format.",
    );
  }
  return { version: 1, baseUrl: index.baseUrl, groups: index.groups, pages: index.pages };
}

async function readCache(file: string): Promise<CacheEntry | undefined> {
  try {
    const entry: unknown = JSON.parse(await readFile(file, "utf8"));
    if (
      isRecord(entry) &&
      typeof entry.body === "string" &&
      typeof entry.fetchedAt === "number" &&
      Number.isFinite(entry.fetchedAt) &&
      (entry.etag === undefined || typeof entry.etag === "string")
    ) {
      return { body: entry.body, fetchedAt: entry.fetchedAt, etag: entry.etag };
    }
  } catch {
    // A missing, unreadable, or incomplete cache entry is a cache miss.
  }
}

async function writeCache(dir: string, file: string, entry: CacheEntry): Promise<void> {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(temporary, JSON.stringify(entry), { mode: 0o600 });
    await rename(temporary, file);
  } catch {
    // The response remains usable when the cache directory is unavailable.
    await rm(temporary, { force: true }).catch(() => {});
  }
}

export function createDocsClient(options: DocsClientOptions = {}) {
  const baseUrl = parseBaseUrl(
    options.baseUrl ?? process.env.VERDICT_DOCS_BASE_URL ?? "https://useverdict.dev",
  );
  const cacheDir =
    options.cacheDir ??
    process.env.VERDICT_DOCS_CACHE_DIR ??
    join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "verdict", "docs");
  const fetchResource = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const baseHash = createHash("sha256").update(baseUrl).digest("hex");

  async function getResource<Result>(
    resource: string,
    decode: (body: string) => Result,
    {
      missingMessage,
      validateResponse,
    }: { missingMessage?: string; validateResponse?: (response: Response) => void } = {},
  ): Promise<Result> {
    const resourceHash = createHash("sha256").update(resource).digest("hex");
    const file = join(cacheDir, `${baseHash}-${resourceHash}.json`);
    const cached = await readCache(file);
    if (!options.refresh && cached && now() - cached.fetchedAt < cacheTtl) {
      return decode(cached.body);
    }

    const url = `${baseUrl}/${resource}`;
    const useStale = () => {
      if (!options.refresh && cached) return decode(cached.body);
      throw new CommandFailure(
        "io-error",
        `Could not reach ${url} to fetch Verdict documentation.`,
      );
    };
    let response: Response;
    try {
      response = await fetchResource(url, {
        headers: cached?.etag ? { "If-None-Match": cached.etag } : {},
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return useStale();
    }

    const etag = response.headers.get("ETag") ?? undefined;
    if (response.status === 304 && cached) {
      const result = decode(cached.body);
      await writeCache(cacheDir, file, { ...cached, etag: etag ?? cached.etag, fetchedAt: now() });
      return result;
    }
    if (!response.ok) {
      throw new CommandFailure(
        "io-error",
        response.status === 404 && missingMessage
          ? missingMessage
          : `Could not fetch Verdict documentation from ${url} (HTTP ${response.status}).`,
      );
    }

    validateResponse?.(response);
    let body: string;
    try {
      body = await response.text();
    } catch {
      return useStale();
    }
    const result = decode(body);
    await writeCache(cacheDir, file, { etag, fetchedAt: now(), body });
    return result;
  }

  return {
    getIndex: () => getResource("docs/search-index.json", parseIndex),
    async getPage(slug: string) {
      const path = normalizeDocsSlug(slug);
      const url = `${baseUrl}/${path}`;
      const markdown = await getResource(`${path}.md`, (body) => body, {
        missingMessage: `Documentation page "${path}" was not found. Run "verdict docs list" or "verdict docs search <query>" to find valid slugs.`,
        validateResponse(response) {
          const mediaType = response.headers
            .get("Content-Type")
            ?.split(";", 1)[0]
            .trim()
            .toLowerCase();
          if (mediaType === "text/html" || mediaType === "application/xhtml+xml") {
            throw new CommandFailure(
              "io-error",
              `Expected Markdown for "${path}" but received HTML (${mediaType}) from ${url}.md.`,
            );
          }
        },
      });
      return { slug: path, url, mdUrl: `${url}.md`, markdown };
    },
  };
}
