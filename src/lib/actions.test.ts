import test from 'node:test';
import assert from 'node:assert';
import { processMusicQuery, processManualMusicQuery, processBulkMusicQuery } from './actions';

test('processMusicQuery returns success:false, directUrl, songName and artistName on 403 Forbidden from CifraClub (including detectOnly)', async () => {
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
      assert.strictEqual(result.songName, 'Lugar Secreto');
      assert.strictEqual(result.artistName, 'Gabriela Rocha');
      assert.ok(result.error.includes('403 Forbidden'));
    }

    const detectResult = await processMusicQuery('Lugar Secreto Gabriela Rocha', { detectOnly: true });
    assert.strictEqual(detectResult.success, false);
    if (!detectResult.success) {
      assert.strictEqual(
        detectResult.directUrl,
        'https://www.cifraclub.com.br/gabriela-rocha/lugar-secreto/'
      );
      assert.strictEqual(detectResult.songName, 'Lugar Secreto');
      assert.strictEqual(detectResult.artistName, 'Gabriela Rocha');
    }
    assert.strictEqual(calledUrls.length, 4);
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

test('musical corpus: C7M/Cmaj7/Am7 detected as C major with accurate degrees (maj7 not parsed as minor)', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('Must not fetch');
  }) as typeof fetch;

  const cipher = [
    'C7M        Am7        Fmaj7      G',
    'Acorde com sétima maior continua maior',
    'Cmaj7      F          G          C7M',
    'Finalizando no primeiro grau',
  ].join('\n');

  try {
    const res = await processManualMusicQuery('Bossa', 'Tom', cipher, { detectOnly: true });
    assert.strictEqual(res.success, true);
    if (res.success && 'detectOnly' in res) {
      assert.strictEqual(res.detectedKey, 'C');
      assert.strictEqual(res.detectedIsMinor, false);
      assert.deepStrictEqual(res.degrees, [
        'C (I)',
        'Dm (ii)',
        'Em (iii)',
        'F (IV)',
        'G (V)',
        'Am (vi)',
        'B° (vii°)',
      ]);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('musical corpus: flat keys, sharp minor keys, slash chords spacing, and mode-preserving transposition', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('Must not fetch');
  }) as typeof fetch;

  try {
    // 1. Flat key detection (Bb)
    const flatCipher = [
      'Bb         Eb         F          Bb',
      'Subindo em si bemol',
      'Gm         Eb         F          Bb',
      'Fechando na tônica bemol',
    ].join('\n');

    const flatDetect = await processManualMusicQuery('Flat', 'Artist', flatCipher, { detectOnly: true });
    assert.strictEqual(flatDetect.success, true);
    if (flatDetect.success && 'detectOnly' in flatDetect) {
      assert.strictEqual(flatDetect.detectedKey, 'Bb');
      assert.strictEqual(flatDetect.detectedIsMinor, false);
      assert.ok(flatDetect.degrees.includes('Bb (I)'));
      assert.ok(flatDetect.degrees.includes('Eb (IV)'));
    }

    // 2. Transposing C -> F uses Bb (preferFlats = true), not A#
    const cToFCipher = [
      'C/E        F          G          C',
      'Inversão e bemol na transposição',
    ].join('\n');

    const cToF = await processManualMusicQuery('Inversao', 'Artist', cToFCipher, {
      formats: ['docx', 'pdf'],
      targetKey: 'F',
      targetIsMinor: false,
    });
    assert.strictEqual(cToF.success, true);
    if (cToF.success && !('detectOnly' in cToF)) {
      assert.strictEqual(cToF.preferFlats, true);
      assert.ok(cToF.previewText.includes('F/A        Bb         C          F'));
      assert.ok(!cToF.previewText.includes('A#'));
      assert.ok(cToF.data && cToF.data.length > 0);
      assert.ok(cToF.pdfData && cToF.pdfData.length > 0);
    }

    // 3. Sharp minor key (F#m) detection and degree labels without undefined
    const sharpMinorCipher = [
      'F#m        D          A          E',
      'Campo harmônico menor com sustenidos',
      'F#m        Bm         C#m        F#m',
      'Finalizando em fá sustenido menor',
    ].join('\n');

    const sharpMinorDetect = await processManualMusicQuery('SharpMinor', 'Artist', sharpMinorCipher, {
      detectOnly: true,
    });
    assert.strictEqual(sharpMinorDetect.success, true);
    if (sharpMinorDetect.success && 'detectOnly' in sharpMinorDetect) {
      assert.strictEqual(sharpMinorDetect.detectedKey, 'F#');
      assert.strictEqual(sharpMinorDetect.detectedIsMinor, true);
      assert.strictEqual(sharpMinorDetect.detectedLabel, 'F#m');
      assert.ok(sharpMinorDetect.degrees.every((d) => !d.includes('undefined')));
      assert.ok(sharpMinorDetect.degrees.includes('F#m (i)'));
      assert.ok(sharpMinorDetect.degrees.includes('D (VI)'));
    }

    // 4. Rejects mode mismatch (e.g., trying to switch minor target from major song)
    const mismatch = await processManualMusicQuery('Inversao', 'Artist', cToFCipher, {
      targetKey: 'A',
      targetIsMinor: true,
    });
    assert.strictEqual(mismatch.success, false);
    if (!mismatch.success) {
      assert.ok(mismatch.error.includes('preserva o modo'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('musical corpus: ambiguous relative progression flags isAmbiguous, returns 2nd candidate, and supports sourceKey override', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('Must not fetch');
  }) as typeof fetch;

  const ambiguousCipher = [
    'Am         F          C          G',
    'Progressão relativa clássica',
    'Am         F          C          G',
    'Pode ser lá menor ou dó maior',
  ].join('\n');

  try {
    const detectRes = await processManualMusicQuery('Ambigua', 'Artist', ambiguousCipher, {
      detectOnly: true,
    });
    assert.strictEqual(detectRes.success, true);
    if (detectRes.success && 'detectOnly' in detectRes) {
      assert.strictEqual(detectRes.isAmbiguous, true);
      assert.ok(detectRes.confidence <= 0.72);
      const topTwo = detectRes.candidates.slice(0, 2).map((c) => c.root + (c.isMinor ? 'm' : ''));
      assert.ok(topTwo.includes('Am'));
      assert.ok(topTwo.includes('C'));
    }

    // User confirms C major as sourceKey and transposes to D major (+2 st)
    const overrideRes = await processManualMusicQuery('Ambigua', 'Artist', ambiguousCipher, {
      formats: [],
      sourceKey: 'C',
      sourceIsMinor: false,
      targetKey: 'D',
      targetIsMinor: false,
    });
    assert.strictEqual(overrideRes.success, true);
    if (overrideRes.success && !('detectOnly' in overrideRes)) {
      assert.ok(overrideRes.previewText.includes('Bm         G          D          A'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('security: rejects disallowed URLs (SSRF/hostname spoofing) with 0 fetch calls and blocks cross-domain redirects', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;

  const maliciousUrls = [
    'http://169.254.169.254/latest/meta-data',
    'https://evil.com/cifraclub.com.br/artista/musica/',
    'https://cifraclub.com.br.evil.com/artista/musica/',
    'https://evil.com/youtube.com/watch?v=dQw4w9WgXcQ',
  ];

  globalThis.fetch = (async () => {
    fetchCount++;
    return new Response(null, {
      status: 302,
      statusText: 'Found',
      headers: { location: 'https://evil.com/steal-data' },
    });
  }) as typeof fetch;

  try {
    for (const badUrl of maliciousUrls) {
      const res = await processMusicQuery(badUrl);
      assert.strictEqual(res.success, false, `Expected ${badUrl} to fail`);
      if (!res.success) {
        assert.ok(res.error.includes('Link inválido ou domínio não permitido'));
      }
    }
    assert.strictEqual(fetchCount, 0, 'Disallowed URLs must never trigger fetch');

    // Allowed URL that redirects to evil.com must be aborted on redirect check
    const redirectAttempt = await processMusicQuery('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.strictEqual(redirectAttempt.success, false);
    assert.strictEqual(fetchCount, 1);
    if (!redirectAttempt.success) {
      assert.ok(redirectAttempt.error.includes('Redirecionamento bloqueado'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('processBulkMusicQuery bounds external concurrency to max 3 workers and surfaces per-song 403 directUrl', async () => {
  const originalFetch = globalThis.fetch;
  let inFlight = 0;
  let maxInFlight = 0;

  globalThis.fetch = (async (input: string | URL | Request) => {
    inFlight++;
    if (inFlight > maxInFlight) maxInFlight = inFlight;

    await new Promise((r) => setTimeout(r, 15));
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://solr.sscdn.co/cc/c7/')) {
        const q = new URL(url).searchParams.get('q') || 'song';
        const slug = q.toLowerCase().replace(/\s+/g, '-');
        return new Response(
          JSON.stringify({
            response: {
              docs: [{ tipo: '2', dns: 'artista', url: slug, txt: q, art: 'Artista' }],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.includes('musica-bloqueada')) {
        return new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
      }

      return new Response(
        '<html><body><h1>Música</h1><h2 class="t3">Artista</h2><pre class="cifra_cnt">C    G\nLetra de teste\nAm   F\nMais uma linha</pre></body></html>',
        { status: 200, headers: { 'content-type': 'text/html' } }
      );
    } finally {
      inFlight--;
    }
  }) as typeof fetch;

  try {
    const queries = [
      'Musica 1',
      'Musica 2',
      'Musica Bloqueada',
      'Musica 4',
      'Musica 5',
      'Musica 6',
    ];
    const bulk = await processBulkMusicQuery(queries, { formats: [] });
    assert.strictEqual(bulk.success, true);
    assert.ok(maxInFlight <= 3, `Expected max concurrency <= 3, observed ${maxInFlight}`);
    if (bulk.success) {
      assert.strictEqual(bulk.songs.length, 6);
      const blockedSong = bulk.songs[2];
      assert.ok(blockedSong.error?.includes('403 Forbidden'));
      assert.strictEqual(blockedSong.directUrl, 'https://www.cifraclub.com.br/artista/musica-bloqueada/');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
