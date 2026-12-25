import { Loading } from '@/components';
import shell from './shell.module.css';

/** The shape of a screen that is on its way: shown in place of the one being left. */
export function ScreenLoading({ href }: { href: string }) {
  const route = href.split('?')[0]!.split('/').pop();
  const shape =
    route === 'analytics' || /^\/c\/[^/]+$/.test(href)
      ? 'overview'
      : route === 'settings'
        ? 'page'
        : 'queue';
  return (
    <div className={shell.column}>
      <Loading label="Opening this screen" shape={shape} count={shape === 'queue' ? 6 : 3} />
    </div>
  );
}
