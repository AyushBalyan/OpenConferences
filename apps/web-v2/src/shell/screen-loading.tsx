import { Loading } from '@/components';
import shell from './shell.module.css';

/** The shape of a screen that is on its way: shown in place of the one being left. */
export function ScreenLoading() {
  return (
    <div className={shell.column}>
      <Loading label="Opening this screen" shape="page" />
    </div>
  );
}
