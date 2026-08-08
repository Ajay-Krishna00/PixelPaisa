/**
 * Minimal class joiner.
 *
 * clsx + tailwind-merge would be the familiar choice, but this design system
 * has no conflicting-utility problem to solve: components own their layout
 * classes and callers only ever append. Two dependencies for `filter(Boolean)`
 * isn't a trade worth making here.
 */
export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
