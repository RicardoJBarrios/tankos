import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getPackedFilename } from './authn-pack-result.mjs';

describe('getPackedFilename', () => {
  it('rejects an empty pack result with a focused error', () => {
    assert.throws(
      () => getPackedFilename([]),
      /npm pack did not return a package filename/,
    );
  });

  it('rejects a missing or blank filename', () => {
    for (const packed of [[{}], [{ filename: '  ' }]]) {
      assert.throws(
        () => getPackedFilename(packed),
        /npm pack did not return a package filename/,
      );
    }
  });

  it('returns the archive filename for valid pack output', () => {
    assert.equal(
      getPackedFilename([{ filename: 'tankos-authn-1.0.0.tgz' }]),
      'tankos-authn-1.0.0.tgz',
    );
  });
});
