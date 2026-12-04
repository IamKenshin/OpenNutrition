import type { ReactNode } from 'react';
import styles from './FoodCardGrid.module.scss';

/** Lays out FoodCards: up to four in a row on desktop, one column on phones. */
export function FoodCardGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}
