/**
 * Extracts the artifact filename from `npm pack --json` output.
 *
 * @param packed Parsed JSON output from `npm pack --json`.
 * @returns The package archive filename.
 * @throws If the output does not contain a non-empty filename.
 */
export function getPackedFilename(packed) {
  const filename = Array.isArray(packed) ? packed[0]?.filename : undefined;

  if (typeof filename !== 'string' || filename.trim().length === 0) {
    throw new Error('npm pack did not return a package filename');
  }

  return filename;
}
