import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

// Model output is untrusted: raw HTML is never rendered (no rehype-raw), unsafe
// URL schemes are stripped by react-markdown's default urlTransform, links
// open in a new tab without referrer, and images are shown as their alt text
// so no external content is fetched.
const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  ),
  img: ({ alt, src }) => <span className="text-muted">[image{alt ? `: ${alt}` : ""}{src ? ` — ${src}` : ""}]</span>,
  table: ({ children }) => (
    <div className="table-wrap">
      <table>{children}</table>
    </div>
  ),
};

// Markdown would otherwise consume the backslashes in TeX delimiters.
// Leave code examples alone and don't pair dollar amounts like "$10–$20".
function normalizeMath(text: string) {
  return text.replace(
    /(`+|~{3,})[\s\S]*?\1|(?<!\\)\\\((.+?)\\\)|(?<!\\)\\\[([\s\S]+?)\\\]|(?<![\\$])\$(?=\d[^$\n]*\$\d)/g,
    (match, code, inline, display) => {
      if (code) return match;
      if (inline) return `$${inline}$`;
      if (display) return `\n\n$$\n${display.trim()}\n$$\n\n`;
      return "\\$";
    },
  );
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { trust: false, maxSize: 10 }]]}
        components={components}
        skipHtml
      >
        {normalizeMath(text)}
      </ReactMarkdown>
    </div>
  );
}
