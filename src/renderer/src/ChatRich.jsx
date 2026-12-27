/**
 * ChatRich.jsx — a message of a coding tool the way it wrote it: headings, paragraphs, bold and italics, lists
 * (nested, numbered, with ticks), inline code, blocks of code with a copy button, tables, quotes, lines across
 * and links. A link to a page of the web opens in the browser; one that names a file of the folder opens the
 * file in the app (ChatRowsContext `openFile`). Everything is drawn as elements, never as markup.
 */
import { Fragment, useContext, useMemo } from 'react';
import { ChatRowsContext } from './chat-rows-context.js';
import { CodeBlock } from './ChatCopy.jsx';
import { isFileLink } from './chat-steps.js';
import { blocksOf, inlineOf } from './chat-rich.js';
import { call } from './desktop.js';

/** A link of a message is opened where it leads: a file of the folder in the app, a page in the browser. */
function Link({ href, children }) {
  const { openFile } = useContext(ChatRowsContext);
  const file = isFileLink(href);
  const where = file ? decodeURIComponent(href.split(/[?#]/)[0]) : href;
  return (
    <a
      href={href}
      className={file ? 'chat-link-file' : undefined}
      title={file ? `Open ${where} in the app` : href}
      onClick={(event) => {
        event.preventDefault();
        if (file) openFile?.(where);
        else call('open:link', href).catch(() => {});
      }}
    >
      {children}
    </a>
  );
}

function Inline({ parts, k = '' }) {
  return parts.map((p, i) => {
    const key = `${k}${i}`;
    if (p.kind === 'text') return <Fragment key={key}>{p.text}</Fragment>;
    if (p.kind === 'code') return <code key={key}>{p.text}</code>;
    if (p.kind === 'strong')
      return (
        <strong key={key}>
          <Inline parts={p.parts} k={`${key}.`} />
        </strong>
      );
    if (p.kind === 'em')
      return (
        <em key={key}>
          <Inline parts={p.parts} k={`${key}.`} />
        </em>
      );
    if (p.kind === 'del')
      return (
        <del key={key}>
          <Inline parts={p.parts} k={`${key}.`} />
        </del>
      );
    return (
      <Link key={key} href={p.href}>
        <Inline parts={p.parts} k={`${key}.`} />
      </Link>
    );
  });
}

/** A line that asks for a break after it: two spaces or a backslash at its end (Markdown's hard break). */
const HARD_BREAK = /(?:\\| {2,})$/;

/**
 * Words over their lines: a line that simply goes on on the next one reads as one line (Markdown's soft break is a
 * space, as the coding apps paint it); a hard break keeps the break.
 */
function Words({ text }) {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const more = i < lines.length - 1;
    return (
      <Fragment key={i}>
        {i > 0 && (HARD_BREAK.test(lines[i - 1]) ? <br /> : ' ')}
        <Inline parts={inlineOf(more ? line.replace(HARD_BREAK, '') : line)} k={`${i}-`} />
      </Fragment>
    );
  });
}

function List({ list }) {
  const items = list.items.map((item, n) => (
    <li key={n} className={item.check ? `is-${item.check}` : undefined}>
      {item.check && <span className="chat-tick" aria-hidden="true" />}
      <Words text={item.text} />
      {item.list && <List list={item.list} />}
    </li>
  ));
  return list.ordered ? <ol start={list.start}>{items}</ol> : <ul>{items}</ul>;
}

/** A message's text the way the tool wrote it. @param {{ text: string }} props */
export function Rich({ text }) {
  const { toast } = useContext(ChatRowsContext);
  const blocks = useMemo(() => blocksOf(text), [text]);
  return (
    <div className="chat-rich">
      {blocks.map((b, i) => {
        if (b.kind === 'code') return <CodeBlock key={i} text={b.text} lang={b.lang} toast={toast} />;
        if (b.kind === 'h') {
          const Tag = `h${Math.min(6, b.level + 2)}`;
          return (
            <Tag key={i} className={`chat-h chat-h${b.level}`}>
              <Words text={b.text} />
            </Tag>
          );
        }
        if (b.kind === 'rule') return <hr key={i} />;
        if (b.kind === 'quote')
          return (
            <blockquote key={i}>
              <Rich text={b.text} />
            </blockquote>
          );
        if (b.kind === 'table')
          return (
            <div key={i} className="chat-table-wrap">
              <table className="chat-table">
                <thead>
                  <tr>
                    {b.head.map((cell, c) => (
                      <th key={c}>
                        <Words text={cell} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, r) => (
                    <tr key={r}>
                      {b.head.map((_, c) => (
                        <td key={c}>
                          <Words text={row[c] || ''} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        if (b.kind === 'list') return <List key={i} list={b} />;
        return (
          <p key={i}>
            <Words text={b.text} />
          </p>
        );
      })}
    </div>
  );
}
