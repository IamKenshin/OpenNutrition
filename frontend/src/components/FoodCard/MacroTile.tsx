import { formatGrams } from './format.ts';
import styles from './MacroTile.module.scss';

/** One macronutrient amount in grams; "—" when the data has none. */
export function MacroTile({ label, grams }: { label: string; grams: number | null }) {
  return (
    <div className={styles.tile}>
      <span className={styles.value}>{grams === null ? '—' : formatGrams(grams)}</span>
      <span className={styles.label}>{label}</span>
    </div>
  );
}
