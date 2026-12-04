import { type FormEvent, useId } from 'react';
import styles from './SearchForm.module.scss';

interface SearchFormProps {
  value: string;
  onChange: (value: string) => void;
  /** Called with the trimmed query when the user presses Enter or clicks the button. */
  onSubmit: (query: string) => void;
  /** Hidden label for screen readers. */
  label: string;
  placeholder?: string;
  minLength: number;
  maxLength: number;
  /** Disables the button, e.g. while a search is running. */
  busy?: boolean;
}

/** A search box with the submit button inside it. No autocomplete. */
export function SearchForm({
  value,
  onChange,
  onSubmit,
  label,
  placeholder,
  minLength,
  maxLength,
  busy = false,
}: SearchFormProps) {
  const inputId = useId();
  const query = value.trim();
  const canSubmit = query.length >= minLength && !busy;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSubmit) onSubmit(query);
  }

  return (
    <form className={styles.search} role="search" onSubmit={handleSubmit}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      <input
        id={inputId}
        className={styles.input}
        type="search"
        placeholder={placeholder}
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="submit" className={styles.button} disabled={!canSubmit}>
        Search
      </button>
    </form>
  );
}
