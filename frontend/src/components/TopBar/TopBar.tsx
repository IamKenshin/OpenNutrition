import styles from './TopBar.module.scss';

/** Slim bar with the product name (no logo yet). */
export function TopBar() {
  return (
    <header className={styles.topbar}>
      <span className={styles.brand}>OpenNutrition</span>
    </header>
  );
}
