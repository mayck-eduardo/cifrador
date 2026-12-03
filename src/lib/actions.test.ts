import test from 'node:test';
import assert from 'node:assert';
import { processMusicQuery, processManualMusicQuery } from './actions';

test('processMusicQuery returns success:false and directUrl on 403 Forbidden from CifraClub', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calledUrls.push(url);

    if (url.startsWith('https://solr.sscdn.co/cc/c7/')) {
      return new Response(
        JSON.stringify({
          response: {
            docs: [
              {
                tipo: '2',
                dns: 'gabriela-rocha',
                url: 'lugar-secreto',
                txt: 'Lugar Secreto',
                art: 'Gabriela Rocha',
              },
            ],
          },
        }),
        {
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/json' },
        }
      );
    }

    if (url === 'https://www.cifraclub.com.br/gabriela-rocha/lugar-secreto/') {
      return new Response('<html><body>Forbidden</body></html>', {
        status: 403,
        statusText: 'Forbidden',
        headers: { 'content-type': 'text/html' },
      });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  try {
    const result = await processMusicQuery('Lugar Secreto Gabriela Rocha');
    assert.strictEqual(result.success, false);
    if (!result.success) {
      assert.strictEqual(
        result.directUrl,
        'https://www.cifraclub.com.br/gabriela-rocha/lugar-secreto/'
      );
      assert.ok(result.error.includes('403 Forbidden'));
    }
    assert.strictEqual(calledUrls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('processMusicQuery preserves original error behavior for non-403 HTTP errors (e.g. 500)', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.startsWith('https://solr.sscdn.co/cc/c7/')) {
      return new Response(
        JSON.stringify({
          response: {
            docs: [
              {
                tipo: '2',
                dns: 'gabriela-rocha',
                url: 'lugar-secreto',
                txt: 'Lugar Secreto',
                art: 'Gabriela Rocha',
              },
            ],
          },
        }),
        {
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/json' },
        }
      );
    }

    return new Response('Internal Server Error', {
      status: 500,
      statusText: 'Internal Server Error',
      headers: { 'content-type': 'text/html' },
    });
  }) as typeof fetch;

  try {
    const result = await processMusicQuery('Lugar Secreto Gabriela Rocha');
    assert.strictEqual(result.success, false);
    if (!result.success) {
      assert.strictEqual(result.error, 'Não foi possível acessar a página da cifra.');
      assert.strictEqual(result.directUrl, undefined);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('processManualMusicQuery processes pasted text without calling fetch, transposes chords by transposeBy, and returns DOCX/PDF data', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCallCount = 0;

  globalThis.fetch = (async () => {
    fetchCallCount++;
    throw new Error('processManualMusicQuery must not make external fetch requests');
  }) as typeof fetch;

  const pastedCipher = [
    '[Intro] C G Am F',
    '',
    '[Verse 1]',
    'C          G',
    'Lugar secreto',
    'Am         F',
    'Onde posso te ouvir',
  ].join('\n');

  try {
    const detectResult = await processManualMusicQuery('Lugar Secreto', 'Gabriela Rocha', pastedCipher, {
      detectOnly: true,
    });
    assert.strictEqual(detectResult.success, true);
    if (detectResult.success && 'detectOnly' in detectResult) {
      assert.strictEqual(detectResult.detectedKey, 'C');
      assert.strictEqual(detectResult.detectedLabel, 'C');
    }

    const result = await processManualMusicQuery('Lugar Secreto', 'Gabriela Rocha', pastedCipher, {
      formats: ['docx', 'pdf'],
      transposeBy: 2,
    });

    assert.strictEqual(fetchCallCount, 0);
    assert.strictEqual(result.success, true);
    if (result.success && !('detectOnly' in result)) {
      assert.strictEqual(result.songName, 'Lugar Secreto');
      assert.strictEqual(result.artistName, 'Gabriela Rocha');
      assert.strictEqual(result.filename, 'Gabriela Rocha - Lugar Secreto');
      assert.ok(result.data && result.data.length > 0);
      assert.ok(result.pdfData && result.pdfData.length > 0);
      assert.ok(result.previewText.includes('[Intro] D A Bm G'));
      assert.ok(result.previewText.includes('D          A'));
      assert.ok(result.previewText.includes('Bm         G'));
      assert.ok(result.previewText.includes('Lugar secreto'));
      assert.ok(!result.previewText.includes('C          G'));
      assert.ok(!result.previewText.includes('Am         F'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('processManualMusicQuery fails with empty text and makes zero fetch calls', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCallCount = 0;

  globalThis.fetch = (async () => {
    fetchCallCount++;
    throw new Error('processManualMusicQuery must not make external fetch requests');
  }) as typeof fetch;

  try {
    const result = await processManualMusicQuery('Teste', 'Artista', '');
    assert.strictEqual(fetchCallCount, 0);
    assert.strictEqual(result.success, false);
    if (!result.success) {
      assert.strictEqual(result.error, 'Por favor, insira o texto da cifra.');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
