import Markdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';

export function SafeMarkdown({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  return (
    <div className={className ?? 'space-y-3 text-base leading-relaxed text-text'}>
      <Markdown
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ href, children, ...props }) => {
            const safeHref =
              href && /^(https?:\/\/|mailto:|\/)/i.test(href) ? href : undefined;
            if (!safeHref) {
              return <span>{children}</span>;
            }
            const isExternal = /^https?:\/\//i.test(safeHref);
            return (
              <a
                href={safeHref}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                className="font-medium text-action underline hover:text-action-hover"
                {...props}
              >
                {children}
              </a>
            );
          },
          h1: ({ children }) => <h2 className="text-xl font-bold text-text">{children}</h2>,
          h2: ({ children }) => <h3 className="text-lg font-bold text-text">{children}</h3>,
          h3: ({ children }) => <h4 className="text-base font-bold text-text">{children}</h4>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-action/50 pl-3 text-text-muted italic">
              {children}
            </blockquote>
          ),
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
