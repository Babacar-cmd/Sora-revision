import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Pencil,
  Printer,
  Quote as QuoteIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatDateTime, toSafeExternalUrl } from '../../../lib/utils';
import type { NoteBlock, NoteItem } from '../../../models/sora';
import { Button } from '../ui/primitives';

interface NoteReaderViewProps {
  note: NoteItem;
  title: string;
  category: string;
  blocks: NoteBlock[];
  onEdit: () => void;
  onToggleTodo: (blockId: string, checked: boolean) => void;
}

type RenderGroup =
  | { kind: 'single'; block: NoteBlock }
  | { kind: 'bullet-list'; blocks: NoteBlock[] }
  | { kind: 'numbered-list'; blocks: NoteBlock[] }
  | { kind: 'todo-list'; blocks: NoteBlock[] };

function groupBlocksForReading(blocks: NoteBlock[]): RenderGroup[] {
  const groups: RenderGroup[] = [];

  for (const block of blocks) {
    const isContentEmpty =
      block.type === 'table'
        ? !block.rows || block.rows.every((r) => r.every((c) => !c.trim()))
        : block.type === 'image' || block.type === 'link'
          ? !block.url?.trim() && !block.content.trim()
          : !block.content.trim();

    if (isContentEmpty) continue;

    const last = groups[groups.length - 1];
    if (block.type === 'bullet') {
      if (last && last.kind === 'bullet-list') {
        last.blocks.push(block);
      } else {
        groups.push({ kind: 'bullet-list', blocks: [block] });
      }
      continue;
    }

    if (block.type === 'numbered') {
      if (last && last.kind === 'numbered-list') {
        last.blocks.push(block);
      } else {
        groups.push({ kind: 'numbered-list', blocks: [block] });
      }
      continue;
    }

    if (block.type === 'todo') {
      if (last && last.kind === 'todo-list') {
        last.blocks.push(block);
      } else {
        groups.push({ kind: 'todo-list', blocks: [block] });
      }
      continue;
    }

    groups.push({ kind: 'single', block });
  }

  return groups;
}

function extractReadableText(title: string, category: string, blocks: NoteBlock[]): string {
  const lines: string[] = [title || 'Sans titre', `Catégorie : ${category}`, ''];
  let numCounter = 0;

  for (const block of blocks) {
    if (block.type !== 'numbered') numCounter = 0;

    if (block.type === 'table' && block.rows) {
      const nonEmptyRows = block.rows.filter((r) => r.some((c) => c.trim()));
      if (nonEmptyRows.length > 0) {
        lines.push(...nonEmptyRows.map((r) => r.join(' | ')));
        lines.push('');
      }
      continue;
    }

    if (block.type === 'image') {
      if (block.caption || block.url) {
        lines.push(`[Image] ${block.caption || ''} ${block.url || ''}`.trim());
        lines.push('');
      }
      continue;
    }

    if (block.type === 'link') {
      if (block.content || block.url) {
        lines.push(`${block.content || 'Lien'} : ${block.url || ''}`.trim());
        lines.push('');
      }
      continue;
    }

    const text = block.content.trim();
    if (!text) continue;

    switch (block.type) {
      case 'h1':
        lines.push(`# ${text}`, '');
        break;
      case 'h2':
        lines.push(`## ${text}`, '');
        break;
      case 'h3':
        lines.push(`### ${text}`, '');
        break;
      case 'bullet':
        lines.push(`• ${text}`);
        break;
      case 'numbered':
        numCounter += 1;
        lines.push(`${numCounter}. ${text}`);
        break;
      case 'todo':
        lines.push(`[${block.checked ? 'x' : ' '}] ${text}`);
        break;
      case 'quote':
        lines.push(`« ${text} »`, '');
        break;
      case 'code':
        lines.push('```' + (block.language || ''), text, '```', '');
        break;
      default:
        lines.push(text, '');
        break;
    }
  }

  return lines.join('\n').trim();
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function NoteReaderView({
  note,
  title,
  category,
  blocks,
  onEdit,
  onToggleTodo,
}: NoteReaderViewProps) {
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [copiedNote, setCopiedNote] = useState(false);

  const groups = useMemo(() => groupBlocksForReading(blocks), [blocks]);

  const stats = useMemo(() => {
    const rawText = blocks
      .map((b) => {
        if (b.type === 'table' && b.rows) {
          return b.rows.flat().join(' ');
        }
        return [b.content, b.caption].filter(Boolean).join(' ');
      })
      .join(' ')
      .trim();

    const words = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;
    const readingMinutes = Math.max(1, Math.ceil(words / 200));
    const todoBlocks = blocks.filter((b) => b.type === 'todo' && b.content.trim());
    const completedTodos = todoBlocks.filter((b) => b.checked).length;

    return { words, readingMinutes, todoTotal: todoBlocks.length, completedTodos };
  }, [blocks]);

  const handleCopyCode = async (blockId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedCodeId(blockId);
      window.setTimeout(() => setCopiedCodeId((curr) => (curr === blockId ? null : curr)), 1800);
    } catch {
      toast.error('Impossible de copier le code.');
    }
  };

  const handleCopyFullNote = async () => {
    try {
      const formatted = extractReadableText(title, category, blocks);
      await navigator.clipboard.writeText(formatted);
      setCopiedNote(true);
      toast.success('Note copiée dans le presse-papiers.');
      window.setTimeout(() => setCopiedNote(false), 1800);
    } catch {
      toast.error('Copie impossible.');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <article className="px-5 py-6 sm:px-8 sm:py-8 lg:px-10">
      <div className="mx-auto max-w-[68ch]">
        {/* Editorial Document Header */}
        <header className="border-b border-slate-100 pb-5 dark:border-slate-800/90">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <p className="font-medium tracking-wide text-accent">{category || 'Cours'}</p>
            <div className="flex items-center gap-1 print:hidden">
              <button
                type="button"
                onClick={handleCopyFullNote}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedNote ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedNote ? 'Copiée' : 'Copier'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Imprimer</span>
              </button>
            </div>
          </div>

          <h1 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-[#0B162C] [text-wrap:balance] dark:text-white sm:text-3xl">
            {title.trim() || 'Sans titre'}
          </h1>

          <p className="mt-3 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Mis à jour le {formatDateTime(note.updated_at)}
            {' · '}
            {stats.words} {stats.words > 1 ? 'mots' : 'mot'}
            {' · '}
            ~{stats.readingMinutes} min de lecture
            {stats.todoTotal > 0 && ` · ${stats.completedTodos}/${stats.todoTotal} tâches`}
          </p>
        </header>

        {/* Readable Content Body */}
        {groups.length === 0 ? (
          <div className="py-12 text-center">
            <p className="font-display text-base font-semibold text-slate-800 dark:text-slate-100">
              Cette note est encore vide
            </p>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Passe en mode édition pour rédiger ton cours, ajouter des listes, tableaux ou extraits de code.
            </p>
            <Button variant="primary" size="md" className="mt-5" onClick={onEdit}>
              <Pencil className="h-4 w-4" />
              Commencer à rédiger
            </Button>
          </div>
        ) : (
          <div className="mt-6 space-y-5 text-[15px] leading-[1.78] text-slate-700 dark:text-slate-200">
            {groups.map((group, gIdx) => {
              if (group.kind === 'bullet-list') {
                return (
                  <ul
                    key={`ul-${gIdx}`}
                    className="list-disc space-y-2 pl-5 marker:text-slate-400 dark:marker:text-slate-500"
                  >
                    {group.blocks.map((item) => (
                      <li key={item.id} className="pl-1 leading-[1.72]">
                        {item.content}
                      </li>
                    ))}
                  </ul>
                );
              }

              if (group.kind === 'numbered-list') {
                return (
                  <ol
                    key={`ol-${gIdx}`}
                    className="list-decimal space-y-2 pl-5 tabular-nums marker:font-mono marker:text-xs marker:font-semibold marker:text-slate-400 dark:marker:text-slate-500"
                  >
                    {group.blocks.map((item) => (
                      <li key={item.id} className="pl-1 leading-[1.72]">
                        {item.content}
                      </li>
                    ))}
                  </ol>
                );
              }

              if (group.kind === 'todo-list') {
                return (
                  <div
                    key={`todo-${gIdx}`}
                    className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40"
                  >
                    {group.blocks.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-start gap-3 text-[15px] leading-relaxed cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(item.checked)}
                          onChange={(e) => onToggleTodo(item.id, e.target.checked)}
                          className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <span
                          className={
                            item.checked
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-100'
                          }
                        >
                          {item.content}
                        </span>
                      </label>
                    ))}
                  </div>
                );
              }

              const { block } = group;

              if (block.type === 'h1') {
                return (
                  <h2
                    key={block.id}
                    className="mt-8 border-b border-slate-100 pb-2 font-display text-xl font-bold tracking-tight text-[#0B162C] first:mt-0 dark:border-slate-800/80 dark:text-white sm:text-2xl"
                  >
                    {block.content}
                  </h2>
                );
              }

              if (block.type === 'h2') {
                return (
                  <h3
                    key={block.id}
                    className="mt-7 font-display text-lg font-semibold tracking-tight text-[#0B162C] first:mt-0 dark:text-white sm:text-xl"
                  >
                    {block.content}
                  </h3>
                );
              }

              if (block.type === 'h3') {
                return (
                  <h4
                    key={block.id}
                    className="mt-5 font-display text-base font-semibold text-slate-900 first:mt-0 dark:text-slate-100"
                  >
                    {block.content}
                  </h4>
                );
              }

              if (block.type === 'paragraph') {
                return (
                  <p key={block.id} className="whitespace-pre-wrap text-[15px] leading-[1.8] text-slate-700 dark:text-slate-200">
                    {block.content}
                  </p>
                );
              }

              if (block.type === 'quote') {
                return (
                  <blockquote
                    key={block.id}
                    className="rounded-xl border border-slate-200/90 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <div className="flex items-start gap-3">
                      <QuoteIcon className="mt-1 h-4 w-4 shrink-0 text-accent/70" />
                      <p className="whitespace-pre-wrap text-[15px] italic leading-[1.75] text-slate-700 dark:text-slate-200">
                        {block.content}
                      </p>
                    </div>
                  </blockquote>
                );
              }

              if (block.type === 'code') {
                return (
                  <div
                    key={block.id}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-[#0B162C] text-slate-100 dark:border-slate-700/80"
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
                      <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-blue-300">
                        {block.language || 'code'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(block.id, block.content)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer print:hidden"
                      >
                        {copiedCodeId === block.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span>Copié</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copier</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-slate-100">
                      <code>{block.content}</code>
                    </pre>
                  </div>
                );
              }

              if (block.type === 'table' && block.rows && block.rows.length > 0) {
                const [headerRow, ...bodyRows] = block.rows;
                return (
                  <div
                    key={block.id}
                    className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
                  >
                    <table className="w-full border-collapse text-left text-sm">
                      {headerRow && (
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-900/70">
                            {headerRow.map((cell, cIdx) => (
                              <th
                                key={cIdx}
                                className="px-4 py-2.5 font-display text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200"
                              >
                                {cell || '—'}
                              </th>
                            ))}
                          </tr>
                        </thead>
                      )}
                      {bodyRows.length > 0 && (
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {bodyRows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="transition-colors hover:bg-slate-50/60 dark:hover:bg-slate-900/40"
                            >
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      )}
                    </table>
                  </div>
                );
              }

              if (block.type === 'image') {
                const safeUrl = toSafeExternalUrl(block.url);
                if (!safeUrl) return null;
                return (
                  <figure
                    key={block.id}
                    className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-900/30"
                  >
                    <img
                      src={safeUrl}
                      alt={block.caption || 'Illustration de note'}
                      referrerPolicy="no-referrer"
                      className="mx-auto max-h-[420px] rounded-lg object-contain"
                    />
                    {block.caption && (
                      <figcaption className="mt-2.5 text-center text-xs text-slate-500 dark:text-slate-400">
                        {block.caption}
                      </figcaption>
                    )}
                  </figure>
                );
              }

              if (block.type === 'link') {
                const safeUrl = toSafeExternalUrl(block.url);
                if (!safeUrl) {
                  return block.content ? (
                    <p key={block.id} className="text-sm text-slate-600 dark:text-slate-300">
                      {block.content}
                    </p>
                  ) : null;
                }
                return (
                  <a
                    key={block.id}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 transition-colors hover:border-blue-400 hover:bg-white dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-blue-500 dark:hover:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {block.content.trim() || getHostname(safeUrl)}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                        {getHostname(safeUrl)}
                      </p>
                    </div>
                    <ExternalLink className="h-4 w-4 shrink-0 text-accent" />
                  </a>
                );
              }

              return null;
            })}
          </div>
        )}
      </div>
    </article>
  );
}
