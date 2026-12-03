/**
 * Raw-text template tag for Phase 7 content.
 *
 * Backslashes are kept verbatim (so Dockerfile line continuations, regexes such as \d and
 * Python escapes such as "\n" survive), and the only escapes needed inside the template are
 * \` for a backtick and \$ for a literal "${" (GitHub Actions expressions, shell variables).
 * Interpolation is not used in the content. A single leading newline is dropped.
 */
export function md(strings: TemplateStringsArray, ...values: unknown[]): string {
  return String.raw({ raw: strings.raw }, ...values)
    .replace(/\\`/g, '`')
    .replace(/\\\$/g, '$')
    .replace(/^\n/, '');
}
