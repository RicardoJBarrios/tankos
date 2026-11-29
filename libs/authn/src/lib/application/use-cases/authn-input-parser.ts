/**
 * Runtime parser that validates untrusted input into a domain-specific value.
 */
export interface AuthnInputParser<T> {
  /**
   * Validates and returns the supplied input.
   *
   * @param input Untrusted input value.
   * @returns The validated value.
   */
  parse(input: unknown): T;
}
