import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Sheet.module.css';

type Props = { title: string; onClose: () => void; children: ReactNode };

/** A native modal dialog, which traps focus and closes on Escape by itself. */
export function Sheet({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // Already open when StrictMode runs this a second time.
    if (!ref.current!.open) ref.current!.showModal();
  }, []);

  return (
    <dialog ref={ref} className={styles.sheet} aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}
