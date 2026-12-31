import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Sheet.module.css';

type Props = {
  title: string;
  /** Focus the first field, which opens the keyboard on a phone. */
  focusField?: boolean;
  onClose: () => void;
  children: ReactNode;
};

/** A native modal dialog, which traps focus and closes on Escape by itself. */
export function Sheet({ title, focusField = false, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // Already open when StrictMode runs this a second time.
    const dialog = ref.current!;
    if (dialog.open) return;
    // showModal() focuses the first field unless something else asks for focus.
    // Set here because React doesn't write the autofocus attribute.
    heading.current!.toggleAttribute('autofocus', !focusField);
    dialog.showModal();
  }, [focusField]);

  return (
    <dialog ref={ref} className={styles.sheet} aria-label={title} onClose={onClose}>
      <h2 ref={heading} tabIndex={focusField ? undefined : -1}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}
