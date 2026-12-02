import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  compareStates,
  parseServerDownloadPage,
  updateDockerfileArtifact,
} from '../scripts/check-fxserver-versions.mjs';

const source =
  'https://docs.fivem.net/docs/server-download/?platform=legacy&os=linux';
const archives = 'https://cfx-downloads.akamaized.net/prod/';
const archiveUrl = (character) =>
  `${archives}01a23106-6b53-78ac-9777-${character.repeat(12)}/fx.tar.xz`;
const entry = (version, character) => ({
  displayName: 'fx.tar.xz',
  subtitle: `build ${version}`,
  downloadURL: archiveUrl(character),
});
const page = ({ latest = [], recommended = [] }) =>
  `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        legacy: {
          latest: { linux: latest },
          recommended: { linux: recommended },
        },
      },
    },
  })}</script>`;

test('reads latest and recommended from the Server Download page data', () => {
  const html = readFileSync(
    new URL('./fixtures/server-download.html', import.meta.url),
    'utf8',
  );

  const state = parseServerDownloadPage(html, source);
  assert.deepEqual(state, {
    source,
    latest: {
      version: '35945',
      url: archiveUrl('c'),
    },
    recommended: {
      version: '35245',
      url: archiveUrl('b'),
    },
  });
});

test('rejects a malformed displayed build number', () => {
  const malformed = entry('500', 'a');
  malformed.subtitle = 'release 500';

  assert.throws(
    () =>
      parseServerDownloadPage(
        page({ latest: [malformed], recommended: [entry('400', 'b')] }),
        source,
      ),
    /does not have a numeric build subtitle/,
  );
});

test('fails safely when either required channel is missing', () => {
  assert.throws(
    () =>
      parseServerDownloadPage(page({ recommended: [entry('400', 'a')] }), source),
    /does not identify a valid latest build/,
  );
  assert.throws(
    () => parseServerDownloadPage(page({ latest: [entry('500', 'b')] }), source),
    /does not identify a valid recommended build/,
  );
});

test('compares channels and rewrites the pinned Docker argument', () => {
  const state = {
    source,
    latest: { version: '2', url: archiveUrl('a') },
    recommended: { version: '1', url: archiveUrl('b') },
  };

  assert.deepEqual(compareStates(state, structuredClone(state)), {
    latest: false,
    recommended: false,
    changed: false,
  });

  const changed = structuredClone(state);
  changed.recommended = structuredClone(state.latest);
  assert.equal(compareStates(state, changed).recommended, true);

  assert.equal(
    updateDockerfileArtifact(
      'FROM alpine\nARG FXSERVER_ARTIFACT_URL=old\nRUN true\n',
      state.latest.url,
    ),
    `FROM alpine\nARG FXSERVER_ARTIFACT_URL=${state.latest.url}\nRUN true\n`,
  );
});
