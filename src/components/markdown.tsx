import ReactMarkdown from "react-markdown";

/**
 * Organizer-written Markdown (descriptions and rules). Raw HTML is skipped and react-markdown's
 * default URL filter drops javascript: and other unsafe links, so this is safe to render.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-3 leading-relaxed [&_a]:text-brand [&_a]:underline [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc [&_blockquote]:border-l-4 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1">
      <ReactMarkdown
        skipHtml
        disallowedElements={["img"]}
        components={{
          // Links inside the site stay normal links (they matter for internal linking); others open apart.
          a: ({ node: _node, ...props }) =>
            props.href?.startsWith("/") && !props.href.startsWith("//") ? <a {...props} /> : <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
