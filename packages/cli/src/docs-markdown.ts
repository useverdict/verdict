import { CommandFailure } from "./command-definition.js";

type Heading = { heading: string; level: number; offset: number };

function plainInlineMarkdown(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/`+|\*{1,3}|~~+/g, "")
    .replace(/(?<!\w)_{1,3}(?=\S)|(?<=\S)_{1,3}(?!\w)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function plainMarkdown(markdown: string): string {
  return plainInlineMarkdown(
    markdown.replace(/(?:^|\n) {0,3}(?:#{1,6}|>|[-+*]|\d+\.)[ \t]+/g, " "),
  );
}

function headingId(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replace(/\s+/g, "-");
}

function markdownHeadings(markdown: string): Heading[] {
  const headings: Heading[] = [];
  let fence: string | undefined;
  let previous: { line: string; offset: number } | undefined;
  for (const match of markdown.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    const line = match[0].replace(/[\r\n]+$/, "");
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
      continue;
    }
    if (marker && !(marker[1][0] === "`" && marker[2].includes("`"))) {
      fence = marker[1];
      previous = undefined;
      continue;
    }
    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)/.exec(line);
    const setext = /^ {0,3}(=+|-+)[ \t]*$/.exec(line);
    if (atx) {
      const heading = plainInlineMarkdown((atx[2] ?? "").replace(/(?:^|[ \t]+)#+[ \t]*$/, ""));
      headings.push({ heading, level: atx[1].length, offset: match.index });
      previous = undefined;
    } else if (setext && previous) {
      headings.push({
        heading: plainInlineMarkdown(previous.line),
        level: setext[1][0] === "=" ? 1 : 2,
        offset: previous.offset,
      });
      previous = undefined;
    } else {
      previous =
        /^ {0,3}\S/.test(line) && !/^ {0,3}(?:>|[-+*] |\d+[.)] |(?:[*_-] *){3,}$)/.test(line)
          ? { line, offset: match.index }
          : undefined;
    }
  }
  return headings;
}

export function extractMarkdownSection(markdown: string, section: string) {
  const headings = markdownHeadings(markdown);
  const query = section.trim().toLowerCase().replace(/^#/, "");
  const ids = new Set<string>();
  const sections = headings.map((heading) => {
    const base = headingId(heading.heading);
    let id = base;
    for (let suffix = 1; ids.has(id); suffix++) id = `${base}-${suffix}`;
    ids.add(id);
    return { ...heading, id };
  });
  const found =
    sections.find(({ id }) => id === query) ??
    sections.find(({ heading }) => heading.toLowerCase().includes(query));
  if (!found) {
    const available = headings.map(({ heading }) => heading).filter(Boolean);
    throw new CommandFailure(
      "invalid-arguments",
      `No documentation section matches ${JSON.stringify(section)}. ${available.length ? `Available headings: ${available.join(", ")}.` : "This page has no headings."}`,
    );
  }
  const end = headings.find(({ offset, level }) => offset > found.offset && level <= found.level);
  return {
    section: { id: found.id, heading: found.heading, level: found.level },
    markdown: markdown.slice(found.offset, end?.offset),
  };
}
