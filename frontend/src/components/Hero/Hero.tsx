import type { ReactNode } from 'react';
import styles from './Hero.module.scss';

interface HeroProps {
  title: string;
  tagline: string;
  /** Shown under the tagline, e.g. the search form. */
  children?: ReactNode;
}

/** Page heading on a dark green gradient that fades into the page background. */
export function Hero({ title, tagline, children }: HeroProps) {
  return (
    <section className={styles.hero}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.tagline}>{tagline}</p>
      {children}
    </section>
  );
}
