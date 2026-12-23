import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Icon } from './icons';

/** A laptop window: fixed head, scrolling body. `back` is the way up one level; `page` resets the scroll when it changes. */
export function Win({
  title,
  back,
  tools,
  children,
  page,
}: {
  title: string;
  back?: (() => void) | undefined;
  tools?: ComponentChildren;
  children: ComponentChildren;
  page: string;
}) {
  const body = useRef<HTMLDivElement>(null),
    head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    body.current!.scrollTop = 0;
    // The button that led here is gone, and the keyboard would start over at the top of the page.
    if (!document.activeElement || document.activeElement === document.body) head.current!.focus({ preventScroll: true });
  }, [page]);
  return (
    <section class="win" aria-label={title}>
      <header>
        {back && (
          <button class="iconbtn" aria-label="Back" onClick={back}>
            <Icon name="back" />
          </button>
        )}
        <h1 ref={head} tabIndex={-1}>
          {title}
        </h1>
        {tools}
      </header>
      <div class="scroll page" ref={body}>
        {children}
      </div>
    </section>
  );
}

export function Tabs<T extends string>({ at, tabs, onPick }: { at: T; tabs: readonly { id: T; text: string }[]; onPick: (t: T) => void }) {
  return (
    <div class="tabs" role="tablist">
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={t.id === at} onClick={() => onPick(t.id)}>
          {t.text}
        </button>
      ))}
    </div>
  );
}
