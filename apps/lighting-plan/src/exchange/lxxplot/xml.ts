/**
 * A small XML reader, enough for .lxxplot files: elements, attributes, text and
 * the five predefined entities plus numeric ones. It has no dependencies, so it
 * runs the same in a browser, a sandboxed page and Node.
 */

export interface XmlElement {
  tag: string;
  attributes: Record<string, string>;
  children: XmlElement[];
  /** The element's own text, with entities decoded. Child elements' text isn't included. */
  text: string;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function decodeEntities(value: string): string {
  if (!value.includes("&")) return value;
  return value.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g,
    (whole, name: string) => {
      if (name[0] === "#") {
        const code =
          name[1] === "x"
            ? parseInt(name.slice(2), 16)
            : parseInt(name.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[name] ?? whole;
    },
  );
}

export class XmlParseError extends Error {}

export function parseXml(source: string): XmlElement {
  const root: XmlElement = {
    tag: "#document",
    attributes: {},
    children: [],
    text: "",
  };
  const stack: XmlElement[] = [root];
  let position = 0;
  const length = source.length;

  while (position < length) {
    const open = source.indexOf("<", position);
    const current = stack[stack.length - 1];
    if (open === -1) {
      current.text += source.slice(position);
      break;
    }
    if (open > position) current.text += source.slice(position, open);

    if (source.startsWith("<!--", open)) {
      const end = source.indexOf("-->", open + 4);
      position = end === -1 ? length : end + 3;
      continue;
    }
    if (source.startsWith("<![CDATA[", open)) {
      const end = source.indexOf("]]>", open + 9);
      // CDATA is literal, so shield its ampersands from the decode below.
      current.text += source
        .slice(open + 9, end === -1 ? length : end)
        .replace(/&/g, "&amp;");
      position = end === -1 ? length : end + 3;
      continue;
    }
    if (source[open + 1] === "?" || source[open + 1] === "!") {
      const end = source.indexOf(">", open);
      position = end === -1 ? length : end + 1;
      continue;
    }

    const close = source.indexOf(">", open);
    if (close === -1)
      throw new XmlParseError("The file ends in the middle of a tag.");

    if (source[open + 1] === "/") {
      const tag = source.slice(open + 2, close).trim();
      if (stack.length === 1 || current.tag !== tag) {
        throw new XmlParseError(
          `Found </${tag}> where </${current.tag}> was expected.`,
        );
      }
      current.text = decodeEntities(current.text);
      stack.pop();
    } else {
      const selfClosing = source[close - 1] === "/";
      const inner = source.slice(open + 1, selfClosing ? close - 1 : close);
      const nameEnd = inner.search(/\s/);
      const tag = nameEnd === -1 ? inner : inner.slice(0, nameEnd);
      const element: XmlElement = {
        tag,
        attributes: {},
        children: [],
        text: "",
      };
      if (nameEnd !== -1) {
        const attribute = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let match: RegExpExecArray | null;
        while ((match = attribute.exec(inner.slice(nameEnd))) !== null) {
          element.attributes[match[1]] = decodeEntities(
            match[2] ?? match[3] ?? "",
          );
        }
      }
      current.children.push(element);
      if (!selfClosing) stack.push(element);
    }
    position = close + 1;
  }

  if (stack.length !== 1) {
    throw new XmlParseError(
      `The file ends before </${stack[stack.length - 1].tag}>.`,
    );
  }
  const top = root.children[0];
  if (!top) throw new XmlParseError("The file has no content.");
  return top;
}

export function child(
  element: XmlElement | undefined,
  tag: string,
): XmlElement | undefined {
  return element?.children.find((candidate) => candidate.tag === tag);
}

export function children(
  element: XmlElement | undefined,
  tag: string,
): XmlElement[] {
  return element
    ? element.children.filter((candidate) => candidate.tag === tag)
    : [];
}

/** The text of a direct child, or undefined when the child is missing. */
export function childText(
  element: XmlElement | undefined,
  tag: string,
): string | undefined {
  return child(element, tag)?.text;
}

/** Follows a path of child tags, such as ["key", "lxdb", "lxdatabase"]. */
export function descend(
  element: XmlElement | undefined,
  path: string[],
): XmlElement | undefined {
  let current = element;
  for (const tag of path) current = child(current, tag);
  return current;
}
