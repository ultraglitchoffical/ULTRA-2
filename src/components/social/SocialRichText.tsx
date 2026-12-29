// ULTRA+ Community 2.0 — Safe Plain-Text Rich Renderer
// Parses **bold**, *italic*, `code`, ||spoiler||, @mentions, #hashtags, https:// links, and :custom_emoji:
// Strictly uses React nodes only (zero dangerouslySetInnerHTML / raw HTML injection).

import React, { useState } from 'react';
import { useSocial } from '../../context/SocialContext';
import { sanitizeSafeHttpUrl } from '../../utils/socialValidation';

interface SocialRichTextProps {
  text: string;
  onNavigate?: (path: string) => void;
  onHashtagClick?: (tag: string) => void;
  className?: string;
}

const SpoilerToken: React.FC<{ content: string }> = ({ content }) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((v) => !v);
      }}
      title={revealed ? 'Hide spoiler' : 'Reveal spoiler'}
      className={`inline rounded px-1.5 py-0.5 mx-0.5 text-left transition-colors cursor-pointer ${
        revealed
          ? 'bg-white/10 text-inherit'
          : 'bg-zinc-700/80 text-transparent select-none hover:bg-zinc-600/80'
      }`}
    >
      {content}
    </button>
  );
};

export const SocialRichText: React.FC<SocialRichTextProps> = ({
  text,
  onNavigate,
  onHashtagClick,
  className = ''
}) => {
  const { emojiLibrary } = useSocial();

  const customEmojiMap = React.useMemo(() => {
    const map = new Map<string, { assetUrl: string; name: string }>();
    const allPacks = [
      ...(emojiLibrary?.myPacks || []),
      ...(emojiLibrary?.installedPacks || []),
      ...(emojiLibrary?.publicPacks || [])
    ];
    for (const pack of allPacks) {
      for (const em of pack.emojis || []) {
        if (em.shortcode && em.assetUrl) {
          map.set(em.shortcode.toLowerCase(), { assetUrl: em.assetUrl, name: em.name || em.shortcode });
        }
      }
    }
    return map;
  }, [emojiLibrary]);

  const renderInline = (line: string, keyPrefix: string): React.ReactNode[] => {
    const tokenRegex =
      /(\|\|[^|]{1,300}\|\||\*\*[^*]{1,300}\*\*|\*[^*]{1,300}\*|`[^`]{1,200}`|https?:\/\/[^\s<>"')]+|@[a-zA-Z0-9][a-zA-Z0-9_]{2,29}|#[a-zA-Z0-9_]{2,40}|:[a-zA-Z0-9_]{2,32}:)/g;

    const nodes: React.ReactNode[] = [];
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    let idx = 0;

    while ((match = tokenRegex.exec(line)) !== null) {
      if (match.index > lastIdx) {
        nodes.push(line.slice(lastIdx, match.index));
      }
      const token = match[0];
      const key = `${keyPrefix}-${idx++}`;

      if (token.startsWith('||') && token.endsWith('||')) {
        nodes.push(<SpoilerToken key={key} content={token.slice(2, -2)} />);
      } else if (token.startsWith('**') && token.endsWith('**')) {
        nodes.push(<strong key={key} className="font-semibold">{token.slice(2, -2)}</strong>);
      } else if (token.startsWith('*') && token.endsWith('*')) {
        nodes.push(<em key={key} className="italic">{token.slice(1, -1)}</em>);
      } else if (token.startsWith('`') && token.endsWith('`')) {
        nodes.push(
          <code key={key} className="font-mono text-[0.88em] px-1 py-0.5 rounded bg-white/10">
            {token.slice(1, -1)}
          </code>
        );
      } else if (token.startsWith('http://') || token.startsWith('https://')) {
        const safeUrl = sanitizeSafeHttpUrl(token);
        if (safeUrl) {
          nodes.push(
            <a
              key={key}
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="underline decoration-white/40 hover:decoration-current text-sky-400 break-all"
            >
              {token}
            </a>
          );
        } else {
          nodes.push(token);
        }
      } else if (token.startsWith('@')) {
        const handle = token.slice(1).toLowerCase();
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate?.(`/social/profile/${handle}`);
            }}
            className="font-medium text-sky-400 hover:underline cursor-pointer"
          >
            {token}
          </button>
        );
      } else if (token.startsWith('#')) {
        const tag = token.slice(1).toLowerCase();
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onHashtagClick) {
                onHashtagClick(tag);
              } else {
                onNavigate?.('/social/discover');
              }
            }}
            className="font-medium text-emerald-400 hover:underline cursor-pointer"
          >
            {token}
          </button>
        );
      } else if (token.startsWith(':') && token.endsWith(':')) {
        const code = token.slice(1, -1).toLowerCase();
        const custom = customEmojiMap.get(code);
        if (custom) {
          nodes.push(
            <img
              key={key}
              src={custom.assetUrl}
              alt={`:${code}:`}
              title={custom.name}
              className="inline-block w-5 h-5 align-text-bottom mx-0.5 object-contain"
            />
          );
        } else {
          nodes.push(token);
        }
      } else {
        nodes.push(token);
      }

      lastIdx = tokenRegex.lastIndex;
    }

    if (lastIdx < line.length) {
      nodes.push(line.slice(lastIdx));
    }

    return nodes;
  };

  if (!text) return null;
  const lines = text.split('\n');

  return (
    <div className={`space-y-1 break-words ${className}`}>
      {lines.map((line, lineIdx) => {
        if (/^\s*[-•]\s+/.test(line)) {
          const itemText = line.replace(/^\s*[-•]\s+/, '');
          return (
            <div key={lineIdx} className="flex items-start gap-2 pl-1">
              <span className="opacity-60 select-none">•</span>
              <span className="flex-1 min-w-0">{renderInline(itemText, `l${lineIdx}`)}</span>
            </div>
          );
        }
        return (
          <p key={lineIdx} className={line === '' ? 'h-2' : undefined}>
            {renderInline(line, `l${lineIdx}`)}
          </p>
        );
      })}
    </div>
  );
};
