import { integer, signed } from '../lib/formatting';

interface Props {
  value: number;
  sign?: boolean;
  className?: string;
}

/**
 * A moving number. Hidden from assistive technology, which would otherwise
 * announce a new value every second; callers provide a rounded text version.
 * Digits are keyed by place value so that only the ones that change animate.
 */
export function LiveNumber({ value, sign = false, className = '' }: Props) {
  const text = sign ? signed(value) : integer(value);
  const characters = Array.from(text);
  return (
    <span className={`num live ${className}`} aria-hidden="true">
      {characters.map((character, index) => {
        const place = characters.length - index;
        return (
          <span key={`${place}:${character}`} className={/\d/.test(character) ? 'digit' : undefined}>
            {character}
          </span>
        );
      })}
    </span>
  );
}
