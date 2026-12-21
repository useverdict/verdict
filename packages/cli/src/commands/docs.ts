import MiniSearch from "minisearch";
import { CommandFailure, defineCommandDefinition } from "../command-definition.js";
import { jsonArg } from "../config.js";
import { createDocsClient, type DocsSearchIndex, type DocsSearchPage } from "../docs-client.js";
import { extractMarkdownSection, plainMarkdown } from "../docs-markdown.js";

const docsArgs = {
  "base-url": {
    type: "string",
    description:
      "Documentation site base URL (default: https://useverdict.dev; overrides VERDICT_DOCS_BASE_URL)",
  },
  refresh: {
    type: "boolean",
    description: "Bypass the local cache and revalidate documentation over the network",
  },
  json: jsonArg,
} as const;
const groupArg = {
  type: "string",
  description: "Filter by documentation section (case-insensitive substring match)",
} as const;
const metadata = {
  kind: "finite" as const,
  aliases: [],
  scope: "local" as const,
  effects: ["Fetches documentation over HTTP", "Updates the local documentation cache"],
  availability: { status: "available" as const },
};

const string = { type: "string" } as const;
function objectSchema(properties: Record<string, object>, required = Object.keys(properties)) {
  return { type: "object", required, additionalProperties: false, properties };
}
const pageProperties = {
  slug: string,
  title: string,
  description: string,
  group: string,
  subgroup: { type: ["string", "null"] },
  url: string,
  mdUrl: string,
};
const headingProperties = { id: string, heading: string, level: { type: "number" } };

function singleValue(value: unknown, name: string): string | undefined {
  if (value === undefined || typeof value === "string") return value;
  throw new CommandFailure("invalid-arguments", `Specify --${name} only once.`);
}

function clientOptions(args: { "base-url"?: string; refresh?: boolean }) {
  return { baseUrl: singleValue(args["base-url"], "base-url"), refresh: args.refresh };
}

function filterPages(pages: DocsSearchPage[], group?: string) {
  if (group === undefined) return pages;
  const normalized = group.trim().toLowerCase();
  return pages.filter((page) => page.group.toLowerCase().includes(normalized));
}

function pageMetadata({ slug, title, description, group, subgroup, url, mdUrl }: DocsSearchPage) {
  return { slug, title, description, group, subgroup, url, mdUrl };
}

type PageMetadata = ReturnType<typeof pageMetadata>;

function listPages(index: DocsSearchIndex, group?: string) {
  const pages = filterPages(index.pages, group).map(pageMetadata);
  const groups = [...new Set([...index.groups, ...pages.map((page) => page.group)])].filter(
    (name) => pages.some((page) => page.group === name),
  );
  return { groups, pages };
}

function formatList({ groups, pages }: ReturnType<typeof listPages>, group?: string): string {
  if (!pages.length) {
    return group === undefined
      ? "No documentation pages are available."
      : `No documentation pages match group "${group}".`;
  }
  return groups
    .map((name) => {
      const subgroups = new Map<string | null, PageMetadata[]>();
      for (const page of pages) {
        if (page.group !== name) continue;
        const entries = subgroups.get(page.subgroup) ?? [];
        entries.push(page);
        subgroups.set(page.subgroup, entries);
      }
      const formatPage = (page: PageMetadata) =>
        page.description
          ? `- ${page.slug} — ${page.title}: ${page.description}`
          : `- ${page.slug} — ${page.title}`;
      const lines = [`## ${name}`, ...(subgroups.get(null) ?? []).map(formatPage)];
      for (const [subgroup, entries] of subgroups) {
        if (subgroup !== null) lines.push(`### ${subgroup}`, ...entries.map(formatPage));
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

export const docsListDefinition = defineCommandDefinition({
  ...metadata,
  path: ["docs", "list"],
  summary: "List published Verdict documentation pages",
  description:
    "Fetch the documentation index from useverdict.dev (with local disk caching) and list published pages grouped by section. Use --group to filter by section or --json for machine-readable output.",
  examples: ["verdict docs list", 'verdict docs list --group "Authorization Policies" --json'],
  args: { group: groupArg, ...docsArgs },
  input: { file: false, stdin: false, description: "Accepts an optional documentation group." },
  result: {
    kind: "json-schema",
    schema: objectSchema({
      groups: { type: "array", items: string },
      pages: { type: "array", items: objectSchema(pageProperties) },
    }),
  },
  normalize: (args) => ({ options: clientOptions(args), group: singleValue(args.group, "group") }),
  async handler({ options, group }) {
    const index = await createDocsClient(options).getIndex();
    return { result: { listing: listPages(index, group), group }, exitCode: 0 };
  },
  project: ({ listing }) => listing,
  human: ({ listing, group }) => [{ stream: "stdout", text: formatList(listing, group) }],
});

function snippet(text: string, terms: string[]) {
  const words = text.split(" ");
  const firstMatch = words.findIndex((word) =>
    terms.some((term) => word.toLowerCase().includes(term)),
  );
  const start = Math.max(0, firstMatch - 5);
  const excerpt = words.slice(start).join(" ");
  const trimmed = excerpt.length > 160 ? excerpt.slice(0, 160).replace(/\s+\S*$/, "") : excerpt;
  return `${start ? "…" : ""}${trimmed}${trimmed.length < excerpt.length ? "…" : ""}`;
}

function searchPages(pages: DocsSearchPage[], query: string, limit: number) {
  const documents = pages.flatMap((page) => {
    const sections = page.sections.length
      ? page.sections
      : [{ id: "overview", heading: page.title, level: 1, content: "" }];
    return sections.map(({ id, heading, level, content }) => ({
      page: pageMetadata(page),
      section: { id, heading, level },
      title: page.title,
      heading,
      description: plainMarkdown(page.description),
      content: plainMarkdown(content),
    }));
  });
  const index = new MiniSearch({
    fields: ["title", "heading", "description", "content"],
    searchOptions: {
      boost: { title: 4, heading: 3, description: 2 },
      combineWith: "AND",
      prefix: true,
    },
  });
  index.addAll(documents.map((document, id) => ({ ...document, id })));
  const matches = [];
  const seenPages = new Set<string>();
  for (const { id, score, terms } of index.search(query)) {
    const { page, section, content, description } = documents[id];
    if (seenPages.has(page.slug)) continue;
    seenPages.add(page.slug);
    matches.push({ ...page, section, score, snippet: snippet(content || description, terms) });
    if (matches.length === limit) break;
  }
  return { query, matches };
}

export const docsSearchDefinition = defineCommandDefinition({
  ...metadata,
  path: ["docs", "search"],
  summary: "Search Verdict documentation by keyword or phrase",
  description:
    "Search the cached Verdict documentation index across page titles, section headings, descriptions, and body text. Returns ranked pages and matching sections with their slugs so you can fetch the full Markdown via verdict docs get.",
  examples: [
    'verdict docs search "@table"',
    'verdict docs search "stored negation" --limit 10 --json',
  ],
  args: {
    query: {
      type: "positional",
      required: true,
      description: "Search phrase; quote phrases containing spaces",
    },
    limit: {
      type: "string",
      default: "5",
      description: "Maximum matches to return, a positive integer (default: 5)",
    },
    group: groupArg,
    ...docsArgs,
  },
  input: { file: false, stdin: false, description: "Requires a search query." },
  result: {
    kind: "json-schema",
    schema: objectSchema({
      query: string,
      matches: {
        type: "array",
        items: objectSchema({
          ...pageProperties,
          section: objectSchema(headingProperties),
          score: { type: "number" },
          snippet: string,
        }),
      },
    }),
  },
  normalize: (args) => {
    if (!args.query.trim())
      throw new CommandFailure("invalid-arguments", "Enter a documentation search query.");
    const rawLimit = singleValue(args.limit, "limit") ?? "5";
    const limit = Number(rawLimit);
    if (!/^\d+$/.test(rawLimit) || !Number.isSafeInteger(limit) || limit < 1) {
      throw new CommandFailure("invalid-arguments", "--limit must be a positive integer.");
    }
    return {
      options: clientOptions(args),
      group: singleValue(args.group, "group"),
      query: args.query,
      limit,
    };
  },
  async handler({ options, group, query, limit }) {
    const { pages } = await createDocsClient(options).getIndex();
    return { result: searchPages(filterPages(pages, group), query, limit), exitCode: 0 };
  },
  project: (result) => result,
  human: ({ query, matches }) => {
    if (!matches.length) {
      return [{ stream: "stdout", text: `No documentation matches ${JSON.stringify(query)}.` }];
    }
    const lines = matches.map(({ slug, title, section, snippet }) => {
      const target = section.id === "overview" ? slug : `${slug}#${section.id}`;
      return `${target} — ${title} · ${section.heading}\n  ${snippet}`;
    });
    lines.push('Run "verdict docs get <slug>" to read a page in full.');
    return [{ stream: "stdout", text: lines.join("\n\n") }];
  },
});

export const docsGetDefinition = defineCommandDefinition({
  ...metadata,
  path: ["docs", "get"],
  summary: "Fetch a Verdict documentation page as Markdown",
  description:
    "Fetch a published documentation page as clean Markdown by its slug (for example, docs/policies/designing-policies or policies/designing-policies). Use --section to extract a single heading section or --json for structured metadata and content.",
  examples: [
    "verdict docs get docs/policies/designing-policies",
    'verdict docs get reference/language --section "Negation"',
    "verdict docs get docs/quickstart --json",
  ],
  args: {
    slug: {
      type: "positional",
      required: true,
      description:
        "Documentation slug or route (e.g. docs/policies/designing-policies or policies/designing-policies)",
    },
    section: {
      type: "string",
      description: "Extract a single section matching this heading text or anchor ID",
    },
    ...docsArgs,
  },
  input: { file: false, stdin: false, description: "Requires a documentation page slug." },
  result: {
    kind: "json-schema",
    schema: objectSchema(
      {
        slug: string,
        url: string,
        mdUrl: string,
        section: objectSchema(headingProperties),
        markdown: string,
      },
      ["slug", "url", "mdUrl", "markdown"],
    ),
  },
  normalize: (args) => {
    const section = singleValue(args.section, "section");
    if (section !== undefined && !section.trim().replace(/^#/, "").trim()) {
      throw new CommandFailure(
        "invalid-arguments",
        "--section must contain a heading or heading ID.",
      );
    }
    return { options: clientOptions(args), slug: args.slug, section };
  },
  async handler({ options, slug, section }) {
    const page = await createDocsClient(options).getPage(slug);
    return {
      result:
        section === undefined
          ? page
          : { ...page, ...extractMarkdownSection(page.markdown, section) },
      exitCode: 0,
    };
  },
  project: (result) => result,
  human: ({ markdown }) => [{ stream: "stdout", text: markdown, newline: false }],
});
