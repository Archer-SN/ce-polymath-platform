import katex from "katex";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Renders inline LaTeX `$...$` segments via KaTeX at build time.
 * Escaped `\$` is rendered as a literal `$` (for currency like `\$20B`).
 */
export function renderInlineMath(input: string): string {
  if (!input) return "";
  const placeholder = "\u0000DOLLAR\u0000";
  const normalized = input.replaceAll("\\$", placeholder);

  let out = "";
  let i = 0;
  while (i < normalized.length) {
    const open = normalized.indexOf("$", i);
    if (open === -1) {
      out += escapeHtml(normalized.slice(i));
      break;
    }
    const close = normalized.indexOf("$", open + 1);
    if (close === -1) {
      out += escapeHtml(normalized.slice(i));
      break;
    }

    out += escapeHtml(normalized.slice(i, open));
    const expr = normalized.slice(open + 1, close).trim();
    if (expr.length === 0) {
      out += "$$";
    } else {
      try {
        out += katex.renderToString(expr, {
          throwOnError: false,
          displayMode: false,
          output: "html",
        });
      } catch {
        out += escapeHtml(`$${expr}$`);
      }
    }
    i = close + 1;
  }

  return out.replaceAll(placeholder, "$");
}
