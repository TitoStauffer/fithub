import type { ReactNode } from 'react';

/**
 * Markdown dos textos legais em elementos React (DEV-0355), para a landing publicar a política e os termos a partir
 * dos arquivos oficiais de docs/00-oficial/legal, sem copiar o texto à mão. Cobre só o que esses textos usam:
 * títulos, parágrafos, listas com `-` (aninhadas por recuo de 2 espaços), tabelas, **negrito**, `código` e links.
 * O texto vira nó de texto do React, nunca HTML cru.
 *
 * Link para outro documento: só a política e os termos têm página (`links`); o resto (termo de consentimento, ADR)
 * fica como texto, porque não é publicado. Link externo só com http(s) ou mailto.
 */
export type LinkMap = Readonly<Record<string, string>>;

interface ListItem {
    text: string;
    children: ListItem[];
}

type Block =
    | { kind: 'heading'; level: number; text: string }
    | { kind: 'paragraph'; text: string }
    | { kind: 'list'; items: ListItem[] }
    | { kind: 'table'; header: string[]; rows: string[][] };

const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^(\s*)-\s+(.*)$/;

function cells(line: string): string[] {
    return line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());
}

function startsBlock(line: string): boolean {
    return HEADING.test(line) || LIST_ITEM.test(line) || line.trim().startsWith('|');
}

export function parseMarkdown(source: string): Block[] {
    const lines = source.replace(/\r\n?/g, '\n').split('\n');
    const blocks: Block[] = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i] ?? '';
        if (line.trim() === '') {
            i++;
            continue;
        }
        const heading = HEADING.exec(line);
        if (heading) {
            blocks.push({ kind: 'heading', level: heading[1]?.length ?? 1, text: heading[2] ?? '' });
            i++;
            continue;
        }
        if (line.trim().startsWith('|')) {
            const tableLines: string[] = [];
            while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
                tableLines.push(lines[i] ?? '');
                i++;
            }
            // A segunda linha é a separadora (|---|---|).
            blocks.push({
                kind: 'table',
                header: cells(tableLines[0] ?? ''),
                rows: tableLines.slice(2).map(cells),
            });
            continue;
        }
        if (LIST_ITEM.test(line)) {
            const items: ListItem[] = [];
            // Pilha dos itens abertos por nível de recuo; a continuação (linha recuada sem "-") vai para o último.
            const open: { indent: number; item: ListItem }[] = [];
            while (i < lines.length && (lines[i] ?? '').trim() !== '') {
                const current = lines[i] ?? '';
                const match = LIST_ITEM.exec(current);
                if (match) {
                    const indent = match[1]?.length ?? 0;
                    const item: ListItem = { text: match[2] ?? '', children: [] };
                    while (open.length > 0 && (open[open.length - 1]?.indent ?? 0) >= indent) {
                        open.pop();
                    }
                    const parent = open[open.length - 1];
                    (parent ? parent.item.children : items).push(item);
                    open.push({ indent, item });
                } else if (/^\s/.test(current) && open.length > 0) {
                    const last = open[open.length - 1];
                    if (last) {
                        last.item.text += ` ${current.trim()}`;
                    }
                } else {
                    break;
                }
                i++;
            }
            blocks.push({ kind: 'list', items });
            continue;
        }
        const paragraph: string[] = [];
        while (i < lines.length && (lines[i] ?? '').trim() !== '' && !startsBlock(lines[i] ?? '')) {
            paragraph.push((lines[i] ?? '').trim());
            i++;
        }
        blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    }
    return blocks;
}

const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

function resolveHref(href: string, links: LinkMap): string | null {
    if (/^(https?:|mailto:)/.test(href)) {
        return href;
    }
    const [file = '', anchor] = href.split('#');
    const page = links[file];
    if (page === undefined) {
        return null;
    }
    return anchor ? `${page}#${anchor}` : page;
}

export function renderInline(text: string, links: LinkMap): ReactNode[] {
    const nodes: ReactNode[] = [];
    let last = 0;
    for (const match of text.matchAll(INLINE)) {
        const start = match.index;
        if (start > last) {
            nodes.push(text.slice(last, start));
        }
        const [, bold, code, label, href] = match;
        if (bold !== undefined) {
            nodes.push(<strong key={start}>{renderInline(bold, links)}</strong>);
        } else if (code !== undefined) {
            nodes.push(<code key={start}>{code}</code>);
        } else if (label !== undefined && href !== undefined) {
            const target = resolveHref(href, links);
            nodes.push(
                target === null ? (
                    label
                ) : (
                    <a key={start} href={target}>
                        {label}
                    </a>
                ),
            );
        }
        last = start + match[0].length;
    }
    if (last < text.length) {
        nodes.push(text.slice(last));
    }
    return nodes;
}

function List({ items, links }: { items: ListItem[]; links: LinkMap }) {
    return (
        <ul>
            {items.map((item, index) => (
                <li key={index}>
                    {renderInline(item.text, links)}
                    {item.children.length > 0 ? <List items={item.children} links={links} /> : null}
                </li>
            ))}
        </ul>
    );
}

/** O documento inteiro. O `#` do arquivo vira o h1 da página; os demais níveis seguem a ordem do arquivo. */
export function Markdown({ source, links }: { source: string; links: LinkMap }) {
    return (
        <>
            {parseMarkdown(source).map((block, index) => {
                switch (block.kind) {
                    case 'heading': {
                        const Tag = `h${Math.min(block.level, 6)}` as 'h1';
                        return <Tag key={index}>{renderInline(block.text, links)}</Tag>;
                    }
                    case 'paragraph':
                        return <p key={index}>{renderInline(block.text, links)}</p>;
                    case 'list':
                        return <List key={index} items={block.items} links={links} />;
                    case 'table':
                        return (
                            // A tabela larga rola de lado no celular: a área recebe o foco para rolar pelo teclado.
                            <div
                                key={index}
                                className="table-scroll"
                                role="region"
                                aria-label="Tabela"
                                tabIndex={0}
                            >
                                <table>
                                    <thead>
                                        <tr>
                                            {block.header.map((cell, column) => (
                                                <th key={column} scope="col">
                                                    {renderInline(cell, links)}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {block.rows.map((row, rowIndex) => (
                                            <tr key={rowIndex}>
                                                {row.map((cell, column) => (
                                                    <td key={column}>{renderInline(cell, links)}</td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        );
                }
            })}
        </>
    );
}
