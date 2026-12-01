import { useRef, useState, type ComponentProps, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { assignmentLaunch } from '../../core/assignmentLaunch';
import type { Item } from '../../core/types';
import { useT } from '../i18n';
import { sendToBackground } from '../messaging';

export function AssignmentLink({ item, children, ...props }: ComponentProps<'a'> & { item: Item }) {
  const t = useT();
  const busy = useRef(false);
  const [state, setState] = useState<'opening' | 'manual' | null>(null);
  const open = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!assignmentLaunch(item)) return;
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setState('opening');
    const opened = await sendToBackground<boolean>({ type: 'openAssignment', item }).catch(() => false);
    busy.current = false;
    setState(opened === true ? null : 'manual');
  };
  return (
    <>
      <a {...props} href={item.url} onClick={open} aria-busy={state === 'opening' || undefined}>{children}</a>
      {state && createPortal(
        <div className="db-rise fixed bottom-6 left-1/2 z-50 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3 rounded-xl bg-db-ink px-4 py-2 body-6 text-db-on-ink shadow-lg">
          <span role="status">{t(state === 'opening' ? 'assignment.opening' : 'assignment.manual', { title: item.title })}</span>
          {state === 'manual' && <>
            <a className="text-db-on-ink underline" href={item.url} target="_blank" rel="noopener noreferrer" onClick={() => setState(null)}>{t('assignment.continue')}</a>
            <button className="text-db-on-ink underline" type="button" onClick={() => setState(null)}>{t('assignment.dismiss')}</button>
          </>}
        </div>,
        document.body,
      )}
    </>
  );
}
