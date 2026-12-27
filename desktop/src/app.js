// VertexTV — renderer.
// All data comes from the Rust backend via Tauri commands; nothing is
// hardcoded and no feed/stream URL, key or repo path appears in this file.
// Stream URLs are runtime data only — they are never written to disk by
// this file and never logged.
//
// When the Tauri bridge is absent (static-server smoke test), a small
// in-file mock answers the same commands so the UI can be exercised. The
// shipped app always calls the real commands when the bridge exists.

const tauriInvoke = window.__TAURI__?.core?.invoke || null;
const MOCK = !tauriInvoke;

// --- Mock data (smoke-test only; no real URLs) ---------------------------
// resolve_* in mock mode plays the stream passed as ?mockStream=<m3u8> in
// the page URL, if any; otherwise it rejects so the error overlay can be
// exercised. Nothing here is a real stream address.
let mockProxySettings = { enabled: false, kind: 'http', host: '', port: 8080, username: '', hasPassword: false };
const mockHlCached = new Set();
// Mock health fixture: one mixed channel (1 of 2 online), one
// fully offline, one healthy; IPTV ch-1's host is offline. The
// shapes match the real channel_latency / iptv_ping results.
const MOCK_CHANNEL_HEALTH = {
  c1: [
    { index: 0, ms: 82, health: 'online', checked: true },
    { index: 1, ms: null, health: 'offline', checked: true },
  ],
  c2: [{ index: 0, ms: null, health: 'offline', checked: true }],
  c3: [{ index: 0, ms: 140, health: 'online', checked: true }],
};
const MOCK_IPTV_HEALTH = {
  'ch-0': { ms: 64, health: 'online' },
  'ch-1': { ms: null, health: 'offline' },
  'ch-2': { ms: 210, health: 'online' },
};
function mockChannelLatency(ids) {
  return (ids || []).map((id) => {
    const streams = MOCK_CHANNEL_HEALTH[String(id)]
      || [{ index: 0, ms: 120, health: 'online', checked: true }];
    const agg = aggregateHealth(streams);
    return { id: String(id), ms: agg.ms, health: agg.health, streams };
  });
}
function mockIptvPing(ids) {
  return (ids || []).map((id) => {
    const hit = MOCK_IPTV_HEALTH[String(id)] || { ms: 120, health: 'online' };
    return { id: String(id), ms: hit.ms, health: hit.health, streams: [] };
  });
}
async function mockInvoke(cmd, args) {
  /* ?mockFail=home|channels|highlights|scores|iptv exercises the
     AniFam error/offline state per route (slice 3B verification). */
  const mockFail = new URLSearchParams(location.search).get('mockFail');
  const failCmds = {
    home: ['get_live_events'], channels: ['get_channels'],
    highlights: ['get_highlights'],
    scores: ['get_sofascore_scores', 'get_sofascore_scores_cached',
      'get_sofascore_match_detail', 'get_livescore_scores',
      'get_livescore_scores_cached', 'get_espn_scores',
      'get_espn_scores_cached'],
    iptv: ['iptv_list_playlists'],
  }[mockFail] || [];
  if (failCmds.includes(cmd)) {
    return Promise.reject(new Error('mock: feed unreachable (?mockFail=' + mockFail + ')'));
  }
  const now = Math.floor(Date.now() / 1000);
  const ev = (id, status, mins, t1, t2, tourn, sport, streams) => ({
    id, status,
    start_time_utc: new Date((now + mins * 60) * 1000).toISOString(),
    start_timestamp: now + mins * 60,
    tournament: { id: 't-' + tourn, name: tourn, logo: '' },
    sport: { id: 's-' + sport, name: sport },
    team1: { id: 'tm-' + t1, name: t1, logo: '' },
    team2: { id: 'tm-' + t2, name: t2, logo: '' },
    match_type: { id: 'league', name: 'League' },
    streams: (streams || []).map((t, i) => ({ id: 'st-' + id + '-' + i, title: t, stream_type: 'hls', position: i, has_token: true, token_source: 'primary' })),
  });
  switch (cmd) {
    case 'warm_source_hosts': return Promise.resolve(null);
    case 'get_live_events': {
      /* ?mockHome=rich (round 24): deliberately scrambled feed order
         (small leagues first) so the Home ordering — featured and
         Live/Upcoming/Ended groups, every source — can be checked
         in the DOM and screenshots. Demo data, labelled in the UI. */
      if (new URLSearchParams(location.search).get('mockHome') === 'rich') {
        return Promise.resolve({
          status: 'ok', server_time_utc: new Date(now * 1000).toISOString(),
          live: [
            ev('r1', 'live', -20, 'Smalltown FC', 'Village United', 'Regional League', 'Football', ['HD']),
            ev('r2', 'live', -35, 'Dhaka Abahani', 'Bashundhara Kings', 'Bangladesh Premier League', 'Football', ['HD']),
            ev('r3', 'live', -25, 'Flamengo', 'Palmeiras', 'Brasileirão Série A', 'Football', ['HD']),
            ev('r4', 'live', -40, 'Mumbai City', 'Mohun Bagan', 'Indian Super League', 'Football', ['HD']),
            ev('r5', 'live', -55, 'Chelsea', 'Newcastle', 'FA Cup', 'Football', ['HD']),
            ev('r6', 'live', -30, 'Roma', 'Sevilla', 'UEFA Europa League', 'Football', ['HD']),
            ev('r7', 'live', -45, 'PSG', 'Marseille', 'Ligue 1', 'Football', ['HD']),
            ev('r8', 'live', -60, 'Bayern Munich', 'Dortmund', 'Bundesliga', 'Football', ['HD']),
            ev('r9', 'live', -50, 'Inter', 'Napoli', 'Serie A', 'Football', ['HD']),
            ev('r10', 'live', -70, 'Barcelona', 'Atletico Madrid', 'LaLiga', 'Football', ['HD']),
            ev('r11', 'live', -15, 'Arsenal', 'Tottenham', 'Premier League', 'Football', ['HD']),
            ev('r12', 'live', -80, 'Liverpool', 'Man City', 'Premier League', 'Football', ['HD']),
            ev('r13', 'live', -65, 'Real Madrid', 'Bayern Munich', 'UEFA Champions League', 'Football', ['HD']),
            ev('r14', 'live', -90, 'Argentina', 'France', 'FIFA World Cup', 'Football', ['HD']),
          ],
          upcoming: [
            ev('r15', 'upcoming', 300, 'Harbour Town', 'Portside', 'Regional League', 'Football', ['HD']),
            ev('r16', 'upcoming', 240, 'Kerala Blasters', 'Bengaluru FC', 'Indian Super League', 'Football', ['HD']),
            ev('r17', 'upcoming', 180, 'Real Sociedad', 'Valencia', 'Copa del Rey', 'Football', ['HD']),
            ev('r18', 'upcoming', 150, 'Fiorentina', 'West Ham', 'UEFA Conference League', 'Football', ['HD']),
            ev('r19', 'upcoming', 120, 'Man United', 'Chelsea', 'Premier League', 'Football', ['HD']),
            ev('r20', 'upcoming', 90, 'Brazil', 'Germany', 'FIFA World Cup', 'Football', ['HD']),
          ],
          ended: [
            ev('r21', 'ended', -400, 'Smalltown FC', 'Harbour Town', 'Regional League', 'Football', ['HD']),
            ev('r22', 'ended', -300, 'Dhaka Mohammedan', 'Sheikh Russel', 'Bangladesh Premier League', 'Football', ['HD']),
            ev('r23', 'ended', -200, 'Arsenal', 'Liverpool', 'Premier League', 'Football', ['HD']),
            ev('r24', 'ended', -500, 'Spain', 'Italy', 'UEFA Euro 2028', 'Football', ['HD']),
          ],
        });
      }
      // Default-source fixture: distinct ids (source-prefixed like
      // the backend), live matches with their own server names.
      return Promise.resolve({
        status: 'ok', server_time_utc: new Date(now * 1000).toISOString(),
        live: [
          ev(args && args.source === 'livxow' ? 'livxow:e:0' : 'm1', 'live', -42, 'Real Madrid', 'Barcelona', 'LaLiga', 'Football', ['WILLOW FHD', 'SKY SPORTS FHD']),
          ev('m2', 'live', -15, 'India', 'Australia', 'ICC World Cup', 'Cricket', ['STAR SPORTS 1 HD']),
        ],
        upcoming: [
          ev('m3', 'upcoming', 95, 'Liverpool', 'Arsenal', 'Premier League', 'Football', ['SKY SPORTS FHD', 'FANCODE FHD']),
          ev('m4', 'upcoming', 190, 'PSG', 'Marseille', 'Ligue 1', 'Football', []),
        ],
        ended: [
          // Every server tokenless: the feed-known offline row.
          (() => {
            const e = ev('m5', 'ended', -180, 'Man City', 'Chelsea', 'Premier League', 'Football', ['SKY SPORTS FHD']);
            e.streams.forEach((st) => { st.has_token = false; st.token_source = 'none'; });
            return e;
          })(),
        ],
      });
    }
    case 'get_channels': {
// Round 9 rich fixture (?mockChannels=rich): per-source
      // category shapes from the Drive videos, for click-through
      // and screenshots. Default fixture below stays for tests.
      if (new URLSearchParams(location.search).get('mockChannels') === 'rich') {
        const src = (args && args.source) || 'crexify';
        const ch = (id, name, category, extra) => ({ id, name, logo: '', category,
          streams: [{ title: 'HD', has_token: true }], ...(extra || {}) });
        const poster = (label, colour) => 'data:image/svg+xml,' + encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="${colour}"/><circle cx="100" cy="120" r="46" fill="rgba(255,255,255,.25)"/><text x="100" y="255" font-family="sans-serif" font-size="19" fill="#fff" text-anchor="middle">${label}</text></svg>`);
        const cats = {
          crexify: [
            { name: 'All Countries', logo: '', lazy: true, list: 'c', index: 0, channels: [] },
            { name: 'India', logo: '', channels: [
              ch('r1', 'Star Sports 1 (1080p)', 'India', { group: 'Sports' }),
              ch('r2', 'Sony Ten 1 (1080p)', 'India', { group: 'Sports' }),
              ch('r3', 'Aaj Tak (720p)', 'India', { group: 'News' }),
              ch('r4', 'NDTV India', 'India', { group: 'News' }),
              ch('r5', 'Aastha TV', 'India', { group: 'Religious' }),
              ch('r6', 'Star Sports 1 (1080p)', 'India', { group: 'Sports' }),
            ] },
            { name: 'Bangladesh', logo: '', channels: [
              ch('r7', 'GTV', 'Bangladesh', { group: 'Sports' }),
              ch('r8', 'Somoy TV', 'Bangladesh', { group: 'News' }),
            ] },
            { name: 'Sony IND', logo: '', lazy: true, list: 'c', index: 3, channels: [] },
            { name: 'Sony IND', logo: '', lazy: true, list: 'c', index: 4, channels: [] },
          ],
          playz: [
            { name: 'PlayZ TV', logo: '', channels: [] },
            { name: 'Live Sports', logo: '', channels: [
              ch('p1', 'Willow TV', 'Live Sports', { group: 'Cricket' }),
              ch('p2', 'Sky Sports Football', 'Live Sports', { group: 'Football' }),
              ch('p3', 'Star Sports 1', 'Live Sports', { group: 'Cricket' }),
            ] },
            { name: 'India', logo: '', channels: [ch('p4', 'Sony Ten 2', 'India'), ch('p5', 'Colors HD', 'India')] },
            { name: 'Bangla', logo: '', channels: [ch('p6', 'Star Jalsha', 'Bangla'), ch('p7', 'Zee Bangla', 'Bangla')] },
            { name: 'Kolkata', logo: '', channels: [ch('p8', 'ABP Ananda', 'Kolkata')] },
            { name: 'Pakistan', logo: '', channels: [
              ch('p9', 'PTV Sports', 'Pakistan', { group: 'Sports' }),
              ch('p10', 'Geo News', 'Pakistan', { group: 'News' }),
              ch('p11', 'PTV Sports', 'Pakistan', { group: 'Sports' }),
            ] },
          ],
          maxliv: [
            { name: 'SonyLIV Live', logo: '', channels: [
              ch('x1', 'India vs Australia', 'SonyLIV Live', { group: 'Cricket' }),
              ch('x2', 'Real Madrid vs Barcelona', 'SonyLIV Live', { group: 'Football' }),
              ch('x3', 'Liverpool vs Arsenal', 'SonyLIV Live', { group: 'Football' }),
            ] },
            { name: 'Tamil-2026', logo: '', channels: [
              ch('x4', 'Tamil Movie One (2026)', 'Tamil-2026', { poster: poster('Tamil One', '#7b2d8b') }),
              ch('x5', 'Tamil Movie Two (2026)', 'Tamil-2026', { poster: poster('Tamil Two', '#1f6f8b') }),
              ch('x6', 'Tamil Movie Three', 'Tamil-2026', {}),
            ] },
            { name: 'HINDI-2026', logo: '', channels: [
              ch('x7', 'Hindi Movie One (2026)', 'HINDI-2026', { poster: poster('Hindi One', '#b03a2e') }),
              ch('x8', 'Hindi Movie Two (2026)', 'HINDI-2026', { poster: poster('Hindi Two', '#2e7d32') }),
            ] },
            { name: 'Web Series-English', logo: '', channels: [
              ch('x9', 'Series One S01', 'Web Series-English', { poster: poster('Series One', '#37474f') }),
            ] },
          ],
          livxow: [
            { name: 'Sports', logo: '', channels: [
              ch('livxow:ch:c:0:0', 'Willow FHD', 'Sports', { group: 'Cricket' }),
              ch('livxow:ch:c:0:1', 'Sky Sports FHD', 'Sports', { group: 'Football' }),
              ch('livxow:ch:c:0:2', 'Star Sports 1 HD', 'Sports', { group: 'Cricket' }),
            ] },
            { name: 'Bangla', logo: '', lazy: true, list: 'c', index: 1, channels: [] },
            { name: 'News', logo: '', channels: [ch('livxow:ch:c:2:0', 'News 24', 'News')] },
          ],
          meda: [
            { name: 'Sports', logo: '', channels: [
              ch('d1', 'beIN Sports 1', 'Sports', { country: 'Qatar', broadcaster: 'beIN', programme: 'LaLiga: Real Madrid vs Barcelona' }),
              ch('d2', 'beIN Sports 2', 'Sports', { country: 'Qatar', broadcaster: 'beIN', programme: 'Ligue 1: PSG vs Marseille' }),
              ch('d3', 'DAZN 1', 'Sports', { country: 'Germany', broadcaster: 'DAZN', programme: 'Bundesliga: Bayern vs Dortmund' }),
              ch('d4', 'ESPN 1', 'Sports', { country: 'USA', broadcaster: 'ESPN', programme: 'NBA Tonight' }),
              ch('d5', 'Sky Sports Main Event', 'Sports', { country: 'UK', programme: 'Premier League: Liverpool vs Arsenal' }),
            ] },
            { name: 'News', logo: '', channels: [
              ch('d6', 'BBC News', 'News', { country: 'UK', programme: 'BBC News at Ten' }),
              ch('d7', 'CNN', 'News', { country: 'USA', programme: 'CNN Tonight' }),
            ] },
            { name: 'Movies', logo: '', channels: [
              ch('d8', 'HBO', 'Movies', { country: 'USA', programme: 'Movie Premiere' }),
            ] },
            { name: 'Kids', logo: '', channels: [ch('d9', 'Cartoon Network', 'Kids', { country: 'USA' })] },
          ],
        };
        return Promise.resolve({ status: 'ok', data: { categories: cats[src] || cats.crexify, playlists: [] } });
      }
      return Promise.resolve({
        status: 'ok',
        data: {
          categories: [
            { name: 'Sports', logo: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%2064%2064%27%3E%3Ccircle%20cx%3D%2732%27%20cy%3D%2732%27%20r%3D%2730%27%20fill%3D%27%232f6fb2%27/%3E%3Cpath%20d%3D%27M22%2018h20v6c0%208-4%2013-10%2013S22%2032%2022%2024z%27%20fill%3D%27%23fff%27/%3E%3Crect%20x%3D%2729%27%20y%3D%2737%27%20width%3D%276%27%20height%3D%277%27%20fill%3D%27%23fff%27/%3E%3Crect%20x%3D%2723%27%20y%3D%2744%27%20width%3D%2718%27%20height%3D%274%27%20rx%3D%272%27%20fill%3D%27%23fff%27/%3E%3C/svg%3E', channels: [] },
            { name: 'Football', logo: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%2064%2064%27%3E%3Ccircle%20cx%3D%2732%27%20cy%3D%2732%27%20r%3D%2730%27%20fill%3D%27%232e9e5b%27/%3E%3Ccircle%20cx%3D%2732%27%20cy%3D%2732%27%20r%3D%2717%27%20fill%3D%27%23fff%27/%3E%3Cpath%20d%3D%27M32%2024l6%205-2%207h-8l-2-7z%27%20fill%3D%27%23222%27/%3E%3Cpath%20d%3D%27M32%2015v9M47%2027l-9%202M42%2045l-6-9M22%2045l6-9M17%2027l9%202%27%20stroke%3D%27%23222%27%20stroke-width%3D%272%27/%3E%3C/svg%3E', channels: [] },
            { name: 'Cricket', logo: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%2064%2064%27%3E%3Ccircle%20cx%3D%2732%27%20cy%3D%2732%27%20r%3D%2730%27%20fill%3D%27%23c7512f%27/%3E%3Crect%20x%3D%2728%27%20y%3D%2712%27%20width%3D%277%27%20height%3D%2730%27%20rx%3D%273%27%20transform%3D%27rotate%2824%2032%2032%29%27%20fill%3D%27%23fff%27/%3E%3Ccircle%20cx%3D%2744%27%20cy%3D%2744%27%20r%3D%277%27%20fill%3D%27%23fff%27/%3E%3C/svg%3E', channels: [] },
          ],
          playlists: [
            {
              name: 'Sports', channels: [
                { id: 'c1', name: 'Star Sports 1 HD', logo: '', category: 'Cricket', streams: [{ title: 'HD', has_token: true }, { title: 'SD', has_token: true }] },
                { id: 'c2', name: 'Sky Sports Football', logo: '', category: 'Football', streams: [{ title: 'HD', has_token: true }] },
                { id: 'c3', name: 'Willow TV', logo: '', category: 'Cricket', streams: [{ title: 'FHD', has_token: true }] },
              ],
            },
          ],
        },
      });
    }
    case 'get_crexify_category_channels':
    case 'get_playz_category_channels':
    case 'get_livxow_category_channels':
    case 'get_maxliv_category_channels': {
      // Browser-preview only: the real backend parses the playlist.
      if (new URLSearchParams(location.search).get('mockChannels') === 'rich') {
        const mk = (id, name, group) => ({ id, name, logo: '', group,
          streams: [{ title: 'HD', has_token: true }] });
        return Promise.resolve({ name: 'Mock category', logo: '', channels: [
          mk('lz1', 'Lazy Sports One', 'Sports'), mk('lz2', 'Lazy News One', 'News'),
          mk('lz3', 'Lazy Sports Two', 'Sports'),
        ] });
      }
      return Promise.resolve({ name: 'Mock category', logo: '', channels: [] });
    }
    case 'get_highlights':
      return Promise.resolve([
        { id: args && args.source === 'livxow' ? 'livxow:hl:0' : 'hl1', title: 'Real Madrid 3–1 Barcelona — Highlights', team1: { name: 'Real Madrid' }, team2: { name: 'Barcelona' }, tournament: { name: 'LaLiga' }, date: '2026-12-02' },
        { id: 'hl2', title: 'India vs Australia — 2nd Innings Highlights', team1: { name: 'India' }, team2: { name: 'Australia' }, tournament: { name: 'ICC World Cup' }, date: '2026-12-01' },
      ]);
    case 'get_sofascore_scores': {
      // Harness: ?mockSofaSlow=1 delays the fresh fetch 3 s
      // (paced category fetch on PC) while the disk cache
      // answers instantly — cache-first paint measurement.
      if (new URLSearchParams(location.search).get('mockSofaSlow') === '1') {
        await new Promise((r) => setTimeout(r, 3000));
      }
      // Harness: ?mockSofaBlocked=1 shows the blocked state
      // (status diag + Retry now) over fallback rows.
      if (new URLSearchParams(location.search).get('mockSofaBlocked') === '1'
          && !window.__sofaRetryDone) {
        return Promise.reject(new Error('Sofascore request failed: '
          + 'Sofascore HTTP 403 (challenge) — cooling down, retry in 3 min'));
      }
      // Harness fixture in the normalized Sofascore shape (Rust
      // sofascore.rs): same rows as ESPN plus sofascoreId, which
      // unlocks the match page. ?mockSofascoreFail=1
      // exercises the ESPN fallback; window.__mockSofascoreScores
      // (real fetched rows injected by the screenshot harness)
      // wins over the fixture. Demo data, labelled in the UI.
      if (new URLSearchParams(location.search).get('mockSofascoreFail') === '1') {
        return Promise.reject(new Error('Sofascore unavailable'));
      }
      if (Array.isArray(window.__mockSofascoreScores)) {
        return Promise.resolve(window.__mockSofascoreScores);
      }
      const sf = (id, h, hs, a, as, gh, ga, league, country, short, long, elapsed, koMins, venue) => ({
        sofascoreId: id,
        teams: { home: { name: h, shortName: hs, logo: '' },
                 away: { name: a, shortName: as, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: league, country, round: '' },
        status: { short, long, elapsed },
        kickoff: koMins == null ? ''
          : new Date((now + koMins * 60) * 1000).toISOString(),
        venue: venue || '',
      });
      return Promise.resolve([
        sf(9001, 'Real Madrid', 'RMA', 'Barcelona', 'BAR', 2, 1, 'LaLiga', 'ESP', '2H', "67'", 67, -67, 'Santiago Bernabeu'),
        sf(9002, 'Liverpool', 'LIV', 'Manchester City', 'MCI', 2, 2, 'Premier League', 'ENG', 'HT', 'Halftime', 45, -50, 'Anfield'),
        sf(9003, 'Bayern Munich', 'BAY', 'Borussia Dortmund', 'BVB', null, null, 'Bundesliga', 'GER', 'NS', 'Not Started', null, 120, 'Allianz Arena'),
        sf(9004, 'Arsenal', 'ARS', 'Chelsea', 'CHE', 3, 1, 'Premier League', 'ENG', 'FT', 'Finished', 90, -180, 'Emirates Stadium'),
        sf(9005, 'Argentina', 'ARG', 'France', 'FRA', 2, 2, 'World Cup', 'World', '2H', "78'", 78, -78, ''),
        sf(9006, 'Brazil', 'BRA', 'Germany', 'GER', null, null, 'World Cup', 'World', 'NS', 'Not Started', null, 240, ''),
        sf(9007, 'Morocco', 'MAR', 'Senegal', 'SEN', 1, 0, 'Africa Cup of Nations', 'Africa', 'FT', 'Finished', 90, -300, ''),
        sf(9008, 'Atletico Madrid', 'ATM', 'Real Sociedad', 'RSO', null, null, 'Copa del Rey', 'Spain', 'NS', 'Not Started', null, 420, ''),
        sf(9009, 'FC Barcelona', 'BAR', 'Paris Saint-Germain', 'PSG', 3, 2, 'UEFA Champions League', 'Europe', 'FT', 'Finished', 90, -1500, ''),
        sf(9010, 'Real Madrid', 'RMA', 'Athletic Club', 'ATH', null, null, 'Supercopa de España', 'Spain', 'NS', 'Not Started', null, 1800, ''),
        sf(9011, 'Bangladesh', 'BAN', 'India', 'IND', null, null, 'Friendly', 'World', 'NS', 'Not Started', null, 600, ''),
        sf(9012, 'Spain', 'ESP', 'Japan', 'JPN', 2, 1, 'World Cup Group E', 'World', 'FT', 'Finished', 90, -2900, ''),
        sf(9013, 'England', 'ENG', 'Croatia', 'CRO', null, null, 'World Cup Knockout', 'World', 'NS', 'Not Started', null, 3200, ''),
      ]);
    }
    case 'get_sofascore_match_detail_cached':
    case 'get_sofascore_team_cached':
    case 'get_sofascore_player_cached':
      return Promise.resolve(null);
    case 'get_sofascore_match_detail': {
      // Demo detail per fixture id; ?mockDetailFail=1 exercises
      // the match-page error state.
      if (new URLSearchParams(location.search).get('mockDetailFail') === '1') {
        return Promise.reject(new Error('Sofascore detail unavailable'));
      }
      const details = {
        9001: {
          events: [
            { minute: 12, added: 0, type: 'goal', team: 'home', player: 'Vinicius Junior', assist: 'Jude Bellingham', text: '', homeScore: 1, awayScore: 0 },
            { minute: 34, added: 0, type: 'goal', team: 'away', player: 'Robert Lewandowski', assist: 'Lamine Yamal', text: '', homeScore: 1, awayScore: 1 },
            { minute: 45, added: 2, type: 'yellow', team: 'away', player: 'Frenkie de Jong', assist: '', text: '', homeScore: 1, awayScore: 1 },
            { minute: 64, added: 0, type: 'substitution', team: 'home', player: 'Brahim Diaz', assist: 'Rodrygo', text: '', homeScore: 1, awayScore: 1 },
            { minute: 71, added: 0, type: 'goal', team: 'home', player: 'Kylian Mbappe', assist: 'Brahim Diaz', text: '', homeScore: 2, awayScore: 1 },
          ],
          stats: [
            { name: 'Ball possession', home: '54%', away: '46%' },
            { name: 'Expected goals', home: '2.31', away: '1.12' },
            { name: 'Total shots', home: 11, away: 8 },
            { name: 'Shots on target', home: 5, away: 3 },
            { name: 'Corners', home: 6, away: 4 },
            { name: 'Fouls', home: 9, away: 12 },
          ],
        },
        9002: {
          events: [
            { minute: 8, added: 0, type: 'goal', team: 'home', player: 'Mohamed Salah', assist: '', text: '', homeScore: 1, awayScore: 0 },
            { minute: 21, added: 0, type: 'goal', team: 'away', player: 'Erling Haaland', assist: 'Kevin De Bruyne', text: '', homeScore: 1, awayScore: 1 },
            { minute: 39, added: 0, type: 'goal', team: 'home', player: 'Cody Gakpo', assist: 'Trent Alexander-Arnold', text: '', homeScore: 2, awayScore: 1 },
            { minute: 45, added: 1, type: 'goal', team: 'away', player: 'Phil Foden', assist: '', text: '', homeScore: 2, awayScore: 2 },
          ],
          stats: [
            { name: 'Ball possession', home: '48%', away: '52%' },
            { name: 'Total shots', home: 9, away: 10 },
            { name: 'Shots on target', home: 4, away: 5 },
          ],
        },
        9003: { events: [], stats: [] },
        9004: {
          events: [
            { minute: 18, added: 0, type: 'goal', team: 'home', player: 'Bukayo Saka', assist: 'Martin Odegaard', text: '', homeScore: 1, awayScore: 0 },
            { minute: 52, added: 0, type: 'goal', team: 'away', player: 'Cole Palmer', assist: '', text: '', homeScore: 1, awayScore: 1 },
            { minute: 71, added: 0, type: 'goal', team: 'home', player: 'Kai Havertz', assist: 'Bukayo Saka', text: '', homeScore: 2, awayScore: 1 },
            { minute: 88, added: 0, type: 'goal', team: 'home', player: 'Leandro Trossard', assist: '', text: '', homeScore: 3, awayScore: 1 },
          ],
          stats: [
            { name: 'Ball possession', home: '57%', away: '43%' },
            { name: 'Total shots', home: 14, away: 9 },
            { name: 'Shots on target', home: 7, away: 3 },
          ],
        },
      };
      const mkPlayers = (rows) => rows.map(([number, name, position, substitute, rating, minutes]) =>
        ({ number, name, shortName: name, position, substitute, rating, minutes,
           photo: '', captain: name === 'J. Bellingham' || name === 'M. ter Stegen' }));
      details[9001].lineups = {
        confirmed: true,
        home: { formation: '4-3-3', coach: 'Carlo Ancelotti', coachPhoto: '', players: mkPlayers([
          [1, 'T. Courtois', 'G', false, 7.1, 67], [2, 'D. Carvajal', 'D', false, 6.8, 67],
          [3, 'E. Militao', 'D', false, 6.9, 67], [4, 'D. Alaba', 'D', false, 6.4, 67],
          [23, 'F. Mendy', 'D', false, 6.6, 67], [8, 'F. Valverde', 'M', false, 7.4, 67],
          [14, 'A. Tchouameni', 'M', false, 6.7, 67], [5, 'J. Bellingham', 'M', false, 7.9, 67],
          [11, 'Rodrygo', 'F', false, 7.2, 64], [9, 'K. Mbappe', 'F', false, 8.3, 67],
          [7, 'Vinicius Junior', 'F', false, 7.6, 67],
          [21, 'Brahim Diaz', 'F', true, 6.5, 3], [15, 'A. Guler', 'M', true, null, null],
          [13, 'A. Lunin', 'G', true, null, null],
        ]) },
        away: { formation: '4-2-3-1', coach: 'Hans-Dieter Flick', coachPhoto: 'https://img.sofascore.com/api/v1/manager/793676/image', players: mkPlayers([
          [1, 'M. ter Stegen', 'G', false, 6.7, 67], [23, 'J. Kounde', 'D', false, 6.5, 67],
          [4, 'R. Araujo', 'D', false, 6.2, 67], [2, 'P. Cubarsi', 'D', false, 6.8, 67],
          [3, 'A. Balde', 'D', false, 5.9, 67], [8, 'Pedri', 'M', false, 7.3, 67],
          [21, 'F. de Jong', 'M', false, 6.4, 67], [19, 'Lamine Yamal', 'F', false, 7.5, 67],
          [20, 'D. Olmo', 'M', false, 6.6, 67], [11, 'Raphinha', 'F', false, 6.9, 67],
          [9, 'R. Lewandowski', 'F', false, 7.0, 67],
          [7, 'F. Torres', 'F', true, null, null], [6, 'Gavi', 'M', true, null, null],
        ]) },
      };
      details[9003].lineups = {
        confirmed: false,
        home: { formation: '4-2-3-1', players: mkPlayers([
          [1, 'M. Neuer', 'G', false, null, null], [9, 'H. Kane', 'F', false, null, null],
        ]) },
        away: { formation: '3-4-2-1', players: mkPlayers([
          [1, 'G. Kobel', 'G', false, null, null], [9, 'S. Guirassy', 'F', false, null, null],
        ]) },
      };
      details[9001].h2h = {
        homeWins: 104, draws: 52, awayWins: 100,
        meetings: [
          { sofascoreId: 8901, teams: { home: { name: 'Barcelona', logo: '' }, away: { name: 'Real Madrid', logo: '' } },
            goals: { home: 2, away: 3 }, league: { name: 'LaLiga', country: 'Spain', round: '' },
            status: { short: 'FT', long: 'Finished', elapsed: null },
            kickoff: new Date((now - 60 * 86400) * 1000).toISOString(), venue: '' },
          { sofascoreId: 8902, teams: { home: { name: 'Real Madrid', logo: '' }, away: { name: 'Barcelona', logo: '' } },
            goals: { home: 1, away: 1 }, league: { name: 'Copa del Rey', country: 'Spain', round: '' },
            status: { short: 'FT', long: 'Finished', elapsed: null },
            kickoff: new Date((now - 150 * 86400) * 1000).toISOString(), venue: '' },
          { sofascoreId: 8903, teams: { home: { name: 'Barcelona', logo: '' }, away: { name: 'Real Madrid', logo: '' } },
            goals: { home: 0, away: 2 }, league: { name: 'LaLiga', country: 'Spain', round: '' },
            status: { short: 'FT', long: 'Finished', elapsed: null },
            kickoff: new Date((now - 240 * 86400) * 1000).toISOString(), venue: '' },
        ],
      };
      const hit = details[String(args && args.id)];
      if (!hit) return Promise.reject(new Error('mock: unknown sofascore id'));
      return Promise.resolve(hit);
    }
    case 'get_sofascore_search': {
      // Demo search fixture (real endpoint probed 2026-12-23).
      const q = String((args && args.query) || '').toLowerCase();
      const teams = [
        { id: 2829, name: 'Real Madrid', logo: '', country: 'Spain' },
        { id: 2817, name: 'FC Barcelona', logo: '', country: 'Spain' },
      ].filter((t) => t.name.toLowerCase().includes(q) || q.length < 3);
      const players = [
        { id: 1402912, name: 'Lamine Yamal', photo: '', team: 'FC Barcelona', teamId: 2817, position: 'M' },
        { id: 826643, name: 'Kylian Mbappe', photo: '', team: 'Real Madrid', teamId: 2829, position: 'F' },
        { id: 868812, name: 'Vinicius Junior', photo: '', team: 'Real Madrid', teamId: 2829, position: 'F' },
      ].filter((pl) => pl.name.toLowerCase().includes(q) || pl.team.toLowerCase().includes(q) || q.length < 3);
      const competitions = [
        { id: 8, name: 'LaLiga', logo: '', country: 'Spain' },
        { id: 17, name: 'Premier League', logo: '', country: 'England' },
      ].filter((c) => c.name.toLowerCase().includes(q) || q.length < 3);
      const countries = [
        { id: 32, name: 'Spain', code: 'ES' },
        { id: 1, name: 'England', code: 'EN' },
      ].filter((c) => c.name.toLowerCase().includes(q) || q.length < 3);
      return Promise.resolve({ teams, players, competitions, countries });
    }
    case 'get_sofascore_popular': {
      return Promise.resolve({
        teams: [
          { id: 2817, name: 'FC Barcelona', logo: '', country: 'Spain' },
          { id: 2829, name: 'Real Madrid', logo: '', country: 'Spain' },
          { id: 42, name: 'Arsenal', logo: '', country: 'England' },
          { id: 17, name: 'Manchester City', logo: '', country: 'England' },
        ],
        players: [
          { id: 1402912, name: 'Lamine Yamal', photo: '', team: 'FC Barcelona' },
          { id: 826643, name: 'Kylian Mbappe', photo: '', team: 'Real Madrid' },
          { id: 839956, name: 'Erling Haaland', photo: '', team: 'Manchester City' },
        ],
        competitions: [
          { id: 8, name: 'LaLiga', logo: '', country: 'Spain' },
          { id: 17, name: 'Premier League', logo: '', country: 'England' },
        ],
        countries: [
          { id: 32, name: 'Spain', code: 'ES' },
          { id: 1, name: 'England', code: 'EN' },
          { id: 1088, name: 'Bangladesh', code: 'BD' },
        ],
      });
    }
    case 'get_sofascore_country': {
      const row = (id, h, a, gh, ga, short, long, koMins) => ({
        sofascoreId: id,
        teams: { home: { id: 2817, name: h, logo: '' },
                 away: { id: 2829, name: a, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: 'LaLiga', country: 'Spain', round: '' },
        status: { short, long, elapsed: null },
        kickoff: new Date((now + koMins * 60) * 1000).toISOString(), venue: '',
      });
      return Promise.resolve({
        country: { id: 32, name: 'Spain' },
        leagues: [
          { id: 8, name: 'LaLiga', userCount: 999 },
          { id: 54, name: 'LaLiga2', userCount: 120 },
          { id: 329, name: 'Copa del Rey', userCount: 300 },
        ],
        matches: [
          row(9001, 'FC Barcelona', 'Real Madrid', null, null, 'NS', 'Not Started', 2880),
          row(9005, 'Atletico Madrid', 'Sevilla', 2, 0, 'FT', 'Finished', -180),
        ],
        teams: [
          { id: 2817, name: 'FC Barcelona', logo: '' },
          { id: 2829, name: 'Real Madrid', logo: '' },
          { id: 2836, name: 'Atletico Madrid', logo: '' },
          { id: 2833, name: 'Sevilla', logo: '' },
        ],
      });
    }
    case 'get_sofascore_competition': {
      const row = (id, h, a, gh, ga, short, long, koMins) => ({
        sofascoreId: id,
        teams: { home: { id: 2829, name: h, logo: '' },
                 away: { id: 2817, name: a, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: 'LaLiga', country: 'Spain', round: '' },
        status: { short, long, elapsed: null },
        kickoff: new Date((now + koMins * 60) * 1000).toISOString(), venue: '',
      });
      return Promise.resolve({
        competition: { id: 8, name: 'LaLiga', logo: '', country: 'Spain',
          season: 'LaLiga 26/27' },
        rows: ['FC Barcelona', 'Real Madrid', 'Atletico Madrid', 'Villarreal',
          'Real Betis', 'Sevilla'].map((team, i) => ({
          position: i + 1, teamId: 2817 + i, team, logo: '', played: 18,
          wins: 14 - i, draws: 2, losses: 2 + i, gd: '+' + (30 - i * 7),
          points: 44 - i * 3 })),
        next: [row(9001, 'Real Madrid', 'Barcelona', null, null, 'NS', 'Not Started', 2880)],
        last: [row(9005, 'Real Madrid', 'Atletico Madrid', 2, 0, 'FT', 'Finished', -4320)],
      });
    }
    case 'get_sofascore_team_standings': {
      const mkRows = (names) => names.map((team, i) => ({
        position: i + 1, teamId: team === 'FC Barcelona' ? 2817 : 3000 + i, team, logo: '', played: 18,
        wins: 14 - i, draws: 2, losses: 2 + i, gd: '+' + (30 - i * 7),
        points: 44 - i * 3 }));
      return Promise.resolve({ boxes: [
        { competition: { id: 7, name: 'UEFA Champions League', logo: '', country: 'Europe' },
          season: 'UEFA Champions League 26/27',
          rows: mkRows(['Arsenal', 'FC Barcelona', 'Real Madrid', 'Bayern Munich']), note: '' },
        { competition: { id: 8, name: 'LaLiga', logo: '', country: 'Spain' },
          season: 'LaLiga 26/27',
          rows: mkRows(['FC Barcelona', 'Real Madrid', 'Atletico Madrid', 'Villarreal']), note: '' },
        { competition: { id: 329, name: 'Copa del Rey', logo: '', country: 'Spain' },
          season: '', rows: [],
          note: 'No standings table for this competition (cup format).' },
        { competition: { id: 213, name: 'Supercopa de España', logo: '', country: 'Spain' },
          season: '', rows: [],
          note: 'No standings table for this competition (cup format).' },
      ] });
    }
    case 'get_sofascore_team': {
      const sfRow = (id, h, a, gh, ga, league, short, long, koMins,
        round, country) => ({
        sofascoreId: id,
        teams: { home: { id: 2829, name: h, shortName: h, logo: '' },
                 away: { id: 2817, name: a, shortName: a, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: league, country: country || 'Spain',
          round: round || '' },
        status: { short, long, elapsed: null },
        kickoff: new Date((now + koMins * 60) * 1000).toISOString(),
        venue: '',
      });
      if (new URLSearchParams(location.search).get('mockTeam') === 'national') {
        return Promise.resolve({
          team: { id: 4705, name: 'Bangladesh', logo: '',
            country: 'Bangladesh', league: '', manager: '', venue: '' },
          next: [
            sfRow(9201, 'Bangladesh', 'Nepal', null, null, 'Friendly',
              'NS', 'Not Started', 4320, '', 'World'),
            sfRow(9202, 'Bangladesh', 'Lebanon', null, null,
              'World Cup Qualification', 'NS', 'Not Started', 10080,
              'Round 2', 'World'),
            sfRow(9203, 'Palestine', 'Bangladesh', null, null,
              'World Cup Qualification', 'NS', 'Not Started', 14400,
              'Round 3', 'World'),
            sfRow(9204, 'Bangladesh', 'India', null, null,
              'AFC Asian Cup', 'NS', 'Not Started', 28800,
              'Group A', 'Asia'),
          ],
          last: [
            sfRow(9211, 'Australia', 'Bangladesh', 7, 0,
              'World Cup Qualification', 'FT', 'Finished', -10080,
              'Round 2', 'World'),
            sfRow(9212, 'Bangladesh', 'Maldives', 2, 1,
              'World Cup Qualification', 'FT', 'Finished', -14400,
              'Round 1', 'World'),
            sfRow(9213, 'Bangladesh', 'Bhutan', 1, 0, 'Friendly',
              'FT', 'Finished', -28800, '', 'World'),
          ],
          nextHasNext: false, lastHasNext: false,
          competitions: [
            { id: 16, name: 'World Cup Qualification', logo: '',
              country: 'World' },
            { id: 246, name: 'AFC Asian Cup', logo: '', country: 'Asia' },
            { id: 851, name: 'Friendly', logo: '', country: 'World' },
          ],
          form: ['L', 'W', 'W'], standings: null, starters: [],
          squad: [],
        });
      }
      // ?mockTeamMatches=big (round26 perf harness): 30-row
      // first page like the real Sofascore page size, so Load
      // more render cost can be measured at real scale.
      const bigTeam = new URLSearchParams(location.search)
        .get('mockTeamMatches') === 'big';
      const bigRows = (kind, page) => Array.from({ length: 30 }, (_, i) => {
        const n = page * 30 + i;
        const league = i % 5 === 4 ? 'UEFA Champions League' : 'LaLiga';
        return kind === 'next'
          ? sfRow(9300 + n, 'Real Madrid', 'Team ' + n, null, null,
            league, 'NS', 'Not Started', 2880 + n * 4320, '', 'Spain')
          : sfRow(9400 + n, 'Real Madrid', 'Team ' + n, 2, 1,
            league, 'FT', 'Finished', -2880 - n * 4320, '', 'Spain');
      });
      return Promise.resolve({
        team: (args && String(args.id) === '2817')
          ? { id: 2817, name: 'FC Barcelona', logo: '', country: 'Spain',
              league: 'LaLiga', manager: 'Hans-Dieter Flick',
              managerPhoto: new URLSearchParams(location.search).get('mockCoachPhoto') || 'https://img.sofascore.com/api/v1/manager/793676/image', venue: 'Camp Nou' }
          : { id: 2829, name: 'Real Madrid', logo: '', country: 'Spain',
              league: 'LaLiga', manager: 'Carlo Ancelotti', managerPhoto: '', venue: 'Santiago Bernabeu' },
        next: bigTeam ? bigRows('next', 0) : [sfRow(9001, 'Real Madrid', 'Barcelona', null, null, 'LaLiga', 'NS', 'Not Started', 2880, 'Round 19'),
               sfRow(9011, 'Real Madrid', 'Sevilla', null, null, 'LaLiga', 'NS', 'Not Started', 7200, 'Round 20'),
               sfRow(9012, 'Real Madrid', 'Bayern Munich', null, null, 'UEFA Champions League', 'NS', 'Not Started', 14400, 'League phase', 'Europe'),
               sfRow(9014, 'Real Madrid', 'Real Sociedad', null, null, 'Copa del Rey', 'NS', 'Not Started', 18000, 'Round of 16'),
               sfRow(9015, 'Getafe', 'Real Madrid', null, null, 'LaLiga', 'NS', 'Not Started', 21600, 'Round 21'),
               sfRow(9013, 'Real Madrid', 'Athletic Club', null, null, 'Supercopa de España', 'NS', 'Not Started', 25200, 'Semi-final')],
        last: bigTeam ? bigRows('last', 0) : [sfRow(9005, 'Real Madrid', 'Atletico Madrid', 2, 0, 'LaLiga', 'FT', 'Finished', -4320, 'Round 18'),
               sfRow(9006, 'Valencia', 'Real Madrid', 1, 2, 'LaLiga', 'FT', 'Finished', -10080, 'Round 17'),
               sfRow(9007, 'Real Madrid', 'Manchester City', 3, 2, 'UEFA Champions League', 'FT', 'Finished', -20160, 'League phase', 'Europe'),
               sfRow(9008, 'Real Madrid', 'Celta Vigo', 3, 0, 'Copa del Rey', 'FT', 'Finished', -28800, 'Round of 32')],
        nextHasNext: true,
        lastHasNext: true,
        competitions: [
          { id: 7, name: 'UEFA Champions League', logo: '', country: 'Europe' },
          { id: 8, name: 'LaLiga', logo: '', country: 'Spain' },
          { id: 213, name: 'Supercopa de España', logo: '', country: 'Spain' },
          { id: 329, name: 'Copa del Rey', logo: '', country: 'Spain' },
        ],
        form: ['W', 'W', 'D', 'W', 'L'],
        standings: { league: 'LaLiga', competitionId: 8, season: 'LaLiga 26/27',
          rows: ['FC Barcelona', 'Real Madrid', 'Atletico Madrid'].map((team, i) => ({
            position: i + 1, teamId: i === 1 ? 2829 : 2817 + i, team, logo: '',
            played: 18, wins: 14 - i, draws: 2, losses: 2 + i,
            gd: '+' + (30 - i * 7), points: 44 - i * 3 })) },
        starters: [
          [1, 'T. Courtois', 'G'], [2, 'D. Carvajal', 'D'], [3, 'E. Militao', 'D'],
          [4, 'D. Alaba', 'D'], [23, 'F. Mendy', 'D'], [8, 'F. Valverde', 'M'],
          [14, 'A. Tchouameni', 'M'], [5, 'J. Bellingham', 'M'],
          [11, 'Rodrygo', 'F'], [9, 'K. Mbappe', 'F'], [7, 'Vinicius Junior', 'F'],
        ].map(([number, name, position]) => ({ id: number, name, shortName: name,
          photo: '', position, number, starts: 3 })),
        squad: [
          { id: 1, name: 'Thibaut Courtois', photo: '', position: 'G', number: 1, country: 'Belgium' },
          { id: 5, name: 'Jude Bellingham', photo: '', position: 'M', number: 5, country: 'England' },
          { id: 7, name: 'Vinicius Junior', photo: '', position: 'F', number: 7, country: 'Brazil' },
          { id: 826643, name: 'Kylian Mbappe', photo: '', position: 'F', number: 9, country: 'France' },
          { id: 11, name: 'Rodrygo', photo: '', position: 'F', number: 11, country: 'Brazil' },
          { id: 8, name: 'Federico Valverde', photo: '', position: 'M', number: 8, country: 'Uruguay' },
          { id: 3, name: 'Eder Militao', photo: '', position: 'D', number: 3, country: 'Brazil' },
          { id: 2, name: 'Dani Carvajal', photo: '', position: 'D', number: 2, country: 'Spain' },
          { id: 13, name: 'Andriy Lunin', photo: '', position: 'G', number: 13, country: 'Ukraine' },
        ],
      });
    }
    case 'get_sofascore_player': {
      return Promise.resolve({
        player: { id: 1402912, name: 'Lamine Yamal', photo: '', team: 'FC Barcelona',
          teamId: 2817, teamLogo: '', position: 'M', number: '10',
          country: 'Spain', age: 19, height: 183, foot: 'Left' },
        stats: { tournament: 'LaLiga', season: 'LaLiga 26/27', rating: 7.93,
          goals: 16, assists: 11, appearances: 28, minutes: 2310,
          yellowCards: 3, redCards: 0 },
        matches: [{
          sofascoreId: 9001,
          teams: { home: { id: 2829, name: 'Real Madrid', logo: '' },
                   away: { id: 2817, name: 'Barcelona', logo: '' } },
          goals: { home: 2, away: 1 },
          league: { name: 'LaLiga', country: 'Spain', round: '' },
          status: { short: '2H', long: "67'", elapsed: 67 },
          kickoff: new Date((now - 4020) * 1000).toISOString(), venue: '',
        }],
      });
    }
    case 'get_sofascore_cricket': {
      // Demo cricket rows in the Rust normalized shape
      // (sport cricket + innings scoreText).
      const ck = (id, h, a, gh, ga, text, league, country, short, long, koMins) => ({
        sofascoreId: id, sport: 'cricket', scoreText: text,
        teams: { home: { name: h, shortName: h, logo: '' },
                 away: { name: a, shortName: a, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: league, country, round: '', tournamentId: 11191, logo: '' },
        status: { short, long, elapsed: null },
        kickoff: new Date((now + koMins * 60) * 1000).toISOString(),
        venue: '',
      });
      return Promise.resolve({ partial: false, rows: [
        ck(9101, 'India', 'Sri Lanka', 169, 168,
          '169/5 (16.3 ov) – 168/8 (20 ov)',
          'Sri Lanka in India, 3 T20I Series', 'World', 'FT', 'Ended', -300),
        ck(9102, 'Bangladesh', 'Pakistan', 142, null,
          '142/4 (15.2 ov) – ',
          'Pakistan in Bangladesh, 3 T20I Series', 'World', 'LIVE', 'In progress', -95),
        ck(9103, 'Australia', 'England', null, null, '',
          'The Ashes', 'Australia', 'NS', 'Not started', 1500),
      ] });
    }
    case 'get_sofascore_team_matches': {
      const kind = (args && args.kind) || 'next';
      const page = Number(args && args.page) || 0;
      const row = (id, h, a, gh, ga, league, short, long, koMins) => ({
        sofascoreId: id,
        teams: { home: { id: 2829, name: h, logo: '' },
                 away: { id: 2817, name: a, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: league, country: 'Spain', round: '' },
        status: { short, long, elapsed: null },
        kickoff: new Date((now + koMins * 60) * 1000).toISOString(),
        venue: '',
      });
      if (new URLSearchParams(location.search)
          .get('mockTeamMatches') === 'big') {
        const big = Array.from({ length: 30 }, (_, i) => {
          const n = page * 30 + i;
          const league = i % 5 === 4
            ? 'UEFA Champions League' : 'LaLiga';
          return kind === 'next'
            ? row(9300 + n, 'Real Madrid', 'Team ' + n, null, null,
              league, 'NS', 'Not Started', 2880 + n * 4320)
            : row(9400 + n, 'Real Madrid', 'Team ' + n, 2, 1,
              league, 'FT', 'Finished', -2880 - n * 4320);
        });
        return Promise.resolve(
          { rows: big, hasNextPage: page < 9, page, kind });
      }
      const rows = kind === 'next'
        ? [row(9020 + page, 'Real Madrid', 'Real Sociedad', null, null,
            'LaLiga', 'NS', 'Not Started', 28800 + page * 10080)]
        : [row(9030 + page, 'Real Betis', 'Real Madrid', 1, 3,
            'LaLiga', 'FT', 'Finished', -40320 - page * 10080)];
      return Promise.resolve({ rows, hasNextPage: page < 1, page, kind });
    }
    case 'get_sofascore_team_top_players': {
      return Promise.resolve({
        competitionId: (args && args.competitionId) || 8,
        season: 'LaLiga 26/27',
        players: [
          { id: 826643, name: 'Kylian Mbappe', photo: '', position: 'F',
            rating: 7.98, goals: 18, assists: 4, appearances: 17 },
          { id: 5, name: 'Jude Bellingham', photo: '', position: 'M',
            rating: 7.61, goals: 7, assists: 6, appearances: 16 },
          { id: 7, name: 'Vinicius Junior', photo: '', position: 'F',
            rating: 7.44, goals: 9, assists: 8, appearances: 17 },
        ],
      });
    }
    case 'get_sofascore_table': {
      const league = (args && args.league) || 'laliga';
      const names = {
        laliga: ['FC Barcelona', 'Real Madrid', 'Atletico Madrid', 'Villarreal', 'Real Betis', 'Sevilla'],
        ucl: ['Real Madrid', 'Bayern Munich', 'Arsenal', 'FC Barcelona', 'Liverpool', 'PSG'],
        epl: ['Arsenal', 'Manchester City', 'Liverpool', 'Chelsea', 'Tottenham', 'Newcastle'],
        seriea: ['Lazio', 'Inter', 'Napoli', 'Juventus', 'AC Milan', 'AS Roma'],
        bundesliga: ['Bayer Leverkusen', 'Bayern Munich', 'Borussia Dortmund', 'RB Leipzig', 'Stuttgart', 'Frankfurt'],
        ligue1: ['Paris Saint-Germain', 'Marseille', 'Monaco', 'Lille', 'Lyon', 'Lens'],
        isl: ['Mohun Bagan', 'Mumbai City', 'Bengaluru', 'Kerala Blasters', 'FC Goa', 'East Bengal'],
      };
      const label = { laliga: 'LaLiga', ucl: 'Champions League', epl: 'Premier League',
        seriea: 'Serie A', bundesliga: 'Bundesliga', ligue1: 'Ligue 1',
        isl: 'Indian Super League' }[league] || 'LaLiga';
      const rows = (names[league] || names.laliga).map((team, i) => ({
        position: i + 1, teamId: 2829 + i, team, logo: '',
        played: 18, wins: 14 - i, draws: 2, losses: 2 + i,
        gf: 44 - i * 4, ga: 14 + i * 3, gd: (30 - i * 7 >= 0 ? '+' : '') + (30 - i * 7), points: 44 - i * 3,
      }));
      return Promise.resolve({ league: label, season: label + ' 26/27', rows });
    }
    case 'get_sofascore_scores_cached': {
      if (Array.isArray(window.__mockSofascoreCachedScores)) {
        return Promise.resolve(window.__mockSofascoreCachedScores);
      }
      // Distinct stale rows so the harness can prove cached
      // Sofascore shows only after every fresh source fails.
      return Promise.resolve([{
        sofascoreId: 9101,
        teams: { home: { name: 'Cached Sofa United', shortName: 'CSU', logo: '' },
                 away: { name: 'Cached Sofa City', shortName: 'CSC', logo: '' } },
        goals: { home: 1, away: 1 },
        league: { name: 'Premier League', country: 'England', round: '' },
        status: { short: 'FT', long: 'Match Finished', elapsed: null },
        kickoff: '', venue: '',
      }]);
    }
    case 'get_livescore_scores': {
      // Harness fixture in the normalized Livescore shape (Rust
      // livescore.rs): livescoreId rows, no Sofascore detail.
      // ?mockLivescoreFail=1 exercises the ESPN step;
      // window.__mockLivescoreScores (real fetched rows injected
      // by the screenshot harness) wins over the fixture.
      if (new URLSearchParams(location.search).get('mockLivescoreFail') === '1') {
        return Promise.reject(new Error('Livescore unavailable'));
      }
      if (Array.isArray(window.__mockLivescoreScores)) {
        return Promise.resolve(window.__mockLivescoreScores);
      }
      const ls = (id, h, hs, a, as, gh, ga, league, country, short, long, elapsed, koMins) => ({
        livescoreId: id,
        teams: { home: { name: h, shortName: hs, logo: '' },
                 away: { name: a, shortName: as, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: league, country, round: '' },
        status: { short, long, elapsed },
        kickoff: koMins == null ? ''
          : new Date((now + koMins * 60) * 1000).toISOString(),
        venue: '',
      });
      return Promise.resolve([
        ls('ls1', 'Inter', 'INT', 'Lazio', 'LAZ', 0, 1, 'Super Cup', 'Italy', '2H', "47'", 47, -47),
        ls('ls2', 'SC Braga', 'SBR', 'Academico Viseu', 'ACA', 3, 2, 'Primeira Liga', 'Portugal', 'FT', 'Match Finished', null, -180),
        ls('ls3', 'Al Nassr', 'NAS', 'Al Ahli', 'AHL', null, null, 'Super Cup', 'Saudi Arabia', 'NS', 'Not Started', null, 240),
      ]);
    }
    case 'get_livescore_scores_cached': {
      return Promise.resolve([{
        livescoreId: 'ls-cached',
        teams: { home: { name: 'Cached Live United', shortName: 'CLU', logo: '' },
                 away: { name: 'Cached Live City', shortName: 'CLC', logo: '' } },
        goals: { home: 2, away: 0 },
        league: { name: 'LaLiga', country: 'Spain', round: '' },
        status: { short: 'FT', long: 'Match Finished', elapsed: null },
        kickoff: '', venue: '',
      }]);
    }
    case 'get_espn_scores_cached': {
      // Distinct stale rows so the harness can prove cached ESPN
      // shows only after ESPN fresh fails.
      return Promise.resolve([{
        teams: { home: { name: 'Cached United', shortName: 'CAC', logo: '' },
                 away: { name: 'Cached City', shortName: 'CTY', logo: '' } },
        goals: { home: 1, away: 0 },
        league: { name: 'Premier League', country: 'ENG', round: '' },
        status: { short: '2H', long: "67'", elapsed: 67 },
        kickoff: '',
      }]);
    }
    case 'get_espn_scores': {
      // Harness fixture in the normalized ESPN shape (Rust
      // espn.rs). ?mockEspnFail=1 exercises the fallback order
      // (today: cached ESPN after fresh fails);
      // window.__mockEspnScores (real fetched ESPN rows injected
      // by the screenshot harness) wins over the fixture.
      if (new URLSearchParams(location.search).get('mockEspnFail') === '1') {
        return Promise.reject(new Error('ESPN unavailable'));
      }
      if (Array.isArray(window.__mockEspnScores)) {
        return Promise.resolve(window.__mockEspnScores);
      }
      const fm = (h, hs, a, as, gh, ga, league, country, short, long, elapsed) => ({
        teams: { home: { name: h, shortName: hs, logo: '' },
                 away: { name: a, shortName: as, logo: '' } },
        goals: { home: gh, away: ga },
        league: { name: league, country, round: '' },
        status: { short, long, elapsed }, kickoff: '',
      });
      return Promise.resolve([
        fm('Real Madrid', 'RMA', 'Barcelona', 'BAR', 2, 1, 'Champions League', 'INT', '2H', "67'", 67),
        fm('Liverpool', 'LIV', 'Manchester City', 'MCI', 2, 2, 'Premier League', 'ENG', 'HT', 'Halftime', 45),
        fm('Bayern Munich', 'BAY', 'Borussia Dortmund', 'BVB', null, null, 'Bundesliga', 'GER', 'NS', 'Not Started', null),
      ]);
    }
    case 'reset_sofascore_breaker':
      window.__sofaRetryDone = true;
      return Promise.resolve(true);
    case 'app_version':
      return Promise.resolve('2.0.18');
    case 'resolve_stream':
    case 'resolve_channel': {
      // Fixture: c1's SD server is the known-dead one (403), so
      // the race/picker offline treatment can be exercised.
      if (cmd === 'resolve_channel' && args
          && args.channelId === 'c1'
          && args.streamIndex === 1) {
        return Promise.reject(new Error('blocked (403)'));
      }
      const u = new URLSearchParams(location.search).get('mockStream');
      if (u) return Promise.resolve({ proxy_url: u, title: 'Mock stream', stream_type: 'hls' });
      return Promise.reject(new Error('mock: no ?mockStream= given'));
    }
    case 'refresh_feeds':
      return Promise.resolve({ status: 'ok' });
    case 'export_loaded_data':
      // Harness fallback for the Rust backup command: same bundle
      // shape the real command returns, no real stream links.
      return Promise.resolve(JSON.stringify({
        format: 'vertextv-loaded-data', version: 1, exported_at: now,
        iptv_playlists: [{ id: 'mock-pl', kind: 'm3u', title: 'Sample IPTV', url: 'https://example.invalid/sample.m3u' }],
        catalogs: { 'mock-pl': { fetched_at: now, catalog: { channels: [{ id: 'ch-0' }], movies: [], series: [] } } },
        stream_links: {},
      }));
    case 'import_loaded_data': {
      // Merge, never replace: validate the bundle shape and
      // report what it carried, like the Rust command's counts.
      let parsed = null;
      try { parsed = JSON.parse((args && args.content) || ''); } catch { /* below */ }
      if (!parsed || parsed.format !== 'vertextv-loaded-data') {
        return Promise.reject(new Error('the import file is not a VertexTV data bundle'));
      }
      const items = (v) => {
        if (!v || typeof v !== 'object') return 0;
        let n = 0;
        ['matches', 'channels', 'live', 'upcoming', 'ended', 'matchList'].forEach((k) => {
          if (Array.isArray(v[k])) n += v[k].length;
        });
        if (Array.isArray(v.categories)) {
          v.categories.forEach((c) => { if (Array.isArray(c.channels)) n += c.channels.length; });
        }
        return n;
      };
      const catalogs = parsed.catalogs && typeof parsed.catalogs === 'object'
        ? Object.values(parsed.catalogs) : [];
      return Promise.resolve({
        iptv_playlists: {
          added: 0, merged: Array.isArray(parsed.iptv_playlists) ? parsed.iptv_playlists.length : 0,
          total: Array.isArray(parsed.iptv_playlists) ? parsed.iptv_playlists.length : 0,
        },
        catalogs: {
          catalogs: catalogs.length, items_added: 0,
          items_total: catalogs.reduce((n, c) => n + items(c && c.catalog), 0),
          skipped_empty: 0,
        },
        stream_links: { added: 0, total: 0 },
      });
    }
    case 'iptv_list_playlists': {
      // ?mockIptv=rich: three long-URL playlists so the compact
      // Option A cards / one-line URL truncation can be checked.
      if (new URLSearchParams(location.search).get('mockIptv') === 'rich') {
        const mk = (id, title, url, count) => ({
          id, kind: 'm3u', title, url, username: '', enabled: true,
          use_default_ua: true, user_agent: '', update_interval: 'daily',
          enable_channels: true, enable_movies: false, enable_series: false,
          stream_type: 'm3u8', archive_duration: 'auto', load_epg: true,
          use_all_guides: true, count, movie_count: 0, series_count: 0,
          updated_at: now, created_at: now, expires_at: null, status: null,
          epg_urls: [], server_timezone: null, allowed_formats: ['m3u8'],
        });
        return Promise.resolve([
          mk('mock-pl', 'Free IPTV', 'https://iptv-org.github.io/iptv/categories/sports.m3u', 614),
          mk('mock-pl2', 'Streamline Sports', 'https://cdn.jsdelivr.net/gh/streamline-iptv/iptv-playlists@dist/categories/sports.m3u', 384),
          mk('mock-pl3', 'FreeSports', 'https://raw.githubusercontent.com/ayaannm2007/FreeSports-IPTV/main/FreeSports.m3u', 56),
        ]);
      }
      return Promise.resolve([{
        id: 'mock-pl', kind: 'm3u', title: 'Sample IPTV', url: 'https://example.invalid/sample.m3u',
        username: '', enabled: true, use_default_ua: true, user_agent: '', update_interval: 'daily',
        enable_channels: true, enable_movies: false, enable_series: false, stream_type: 'm3u8',
        archive_duration: 'auto', load_epg: true, use_all_guides: true, count: 3, movie_count: 0,
        series_count: 0, updated_at: now, created_at: now, expires_at: null, status: null,
        epg_urls: [], server_timezone: null, allowed_formats: ['m3u8'],
      }]);
    }
    case 'iptv_browse':
      return Promise.resolve({
        playlist: {
          id: 'mock-pl', kind: 'm3u', title: 'Sample IPTV', url: 'https://example.invalid/sample.m3u',
          username: '', enabled: true, use_default_ua: true, user_agent: '', update_interval: 'daily',
          enable_channels: true, enable_movies: false, enable_series: false, stream_type: 'm3u8',
          archive_duration: 'auto', load_epg: true, use_all_guides: true, count: 3, movie_count: 0,
          series_count: 0, updated_at: now, created_at: now, expires_at: null, status: null,
          epg_urls: [], server_timezone: null, allowed_formats: ['m3u8'],
        },
        groups: [['News', 2], ['Sports', 1]],
        channels: [
          { id: 'ch-0', name: 'Sample News 1', logo: '', group: 'News', epg_id: '', kind: 'live' },
          { id: 'ch-1', name: 'Sample News 2', logo: '', group: 'News', epg_id: '', kind: 'live' },
          { id: 'ch-2', name: 'Sample Sports 1', logo: '', group: 'Sports', epg_id: '', kind: 'live', hasArchive: true, archiveDays: 7 },
        ],
        movies: [], series: [], total: 3,
      });
    case 'iptv_add_m3u':
    case 'iptv_add_m3u_text':
      return Promise.resolve({
        id: 'mock-pl', kind: 'm3u', title: (args && args.title) || 'Sample IPTV',
        url: (args && args.url) || '', username: '', enabled: !args || args.enabled !== false, use_default_ua: true,
        user_agent: '', update_interval: 'daily', enable_channels: true, enable_movies: false,
        enable_series: false, stream_type: 'm3u8', archive_duration: 'auto', load_epg: true,
        use_all_guides: true, count: 3, movie_count: 0, series_count: 0, updated_at: now,
        created_at: now, expires_at: null, status: null, epg_urls: [],
        server_timezone: null, allowed_formats: ['m3u8'],
      });
    case 'iptv_add_xtream':
      return Promise.resolve({
        id: 'mock-xt', kind: 'xtream', title: (args && args.form && args.form.title) || 'Xtream',
        url: (args && args.form && args.form.server) || '', username: (args && args.form && args.form.username) || '',
        enabled: true, use_default_ua: true, user_agent: '', update_interval: 'daily',
        enable_channels: true, enable_movies: true, enable_series: true, stream_type: 'ts',
        archive_duration: 'auto', load_epg: true, use_all_guides: true, count: 2, movie_count: 1,
        series_count: 1, updated_at: now, created_at: now, expires_at: now + 86400 * 30,
        status: 'active', epg_urls: [], server_timezone: null, allowed_formats: ['m3u8', 'ts'],
      });
    case 'iptv_update_m3u':
      return Promise.resolve({
        id: (args && args.id) || 'mock-pl', kind: 'm3u', title: (args && args.title) || 'Sample IPTV',
        url: (args && args.url) || '', username: '', enabled: !args || args.enabled !== false, use_default_ua: !(args && args.userAgent),
        user_agent: (args && args.userAgent) || '', update_interval: 'daily', enable_channels: true,
        enable_movies: false, enable_series: false, stream_type: 'm3u8', archive_duration: 'auto',
        load_epg: true, use_all_guides: true, count: 3, movie_count: 0, series_count: 0,
        updated_at: now, created_at: now, expires_at: null, status: null, epg_urls: [],
        server_timezone: null, allowed_formats: ['m3u8'],
      });
    case 'iptv_update_xtream': {
      const f = (args && args.form) || {};
      return Promise.resolve({
        id: (args && args.id) || 'mock-xt', kind: 'xtream', title: f.title || 'Xtream',
        url: f.server || '', username: f.username || '',
        enabled: f.enabled !== false, use_default_ua: f.use_default_ua !== false, user_agent: '',
        update_interval: f.update_interval || 'daily',
        enable_channels: f.enable_channels !== false, enable_movies: f.enable_movies !== false,
        enable_series: f.enable_series !== false, stream_type: f.stream_type || 'ts',
        archive_duration: f.archive_duration || 'auto', load_epg: f.load_epg !== false,
        use_all_guides: f.use_all_guides !== false, count: 2, movie_count: 1,
        series_count: 1, updated_at: now, created_at: now, expires_at: now + 86400 * 30,
        status: 'active', epg_urls: [], server_timezone: null, allowed_formats: ['m3u8', 'ts'],
      });
    }
    case 'iptv_missing_presets':
      // Rich mock already carries the three presets.
      if (new URLSearchParams(location.search).get('mockIptv') === 'rich') {
        return Promise.resolve([]);
      }
      // Mock list has no preset, so all three restore rows show.
      return Promise.resolve([
        { key: 'free-iptv', title: 'Free IPTV', description: 'The free public sports playlist that came with VertexTV is not in your playlists. Restore it to browse its channels again.' },
        { key: 'streamline-sports', title: 'Streamline Sports', description: 'A free public sports playlist that came with VertexTV is not in your playlists. Restore it to browse its channels again.' },
        { key: 'freesports', title: 'FreeSports', description: 'A free public sports playlist that came with VertexTV is not in your playlists. Restore it to browse its channels again.' },
      ]);
    case 'iptv_restore_preset': {
      const titles = { 'free-iptv': 'Free IPTV', 'streamline-sports': 'Streamline Sports', freesports: 'FreeSports' };
      const key = (args && args.key) || 'free-iptv';
      return Promise.resolve({
        id: 'mock-' + key, kind: 'm3u', title: titles[key] || 'Preset',
        url: 'https://example.invalid/' + key + '.m3u', username: '', enabled: true,
        use_default_ua: true, user_agent: '', update_interval: 'daily',
        enable_channels: true, enable_movies: false, enable_series: false,
        stream_type: 'm3u8', archive_duration: 'auto', load_epg: true,
        use_all_guides: true, count: 3, movie_count: 0, series_count: 0,
        updated_at: now, created_at: now, expires_at: null, status: null,
        epg_urls: [], server_timezone: null, allowed_formats: ['m3u8'],
        preset_key: key,
      });
    }
    case 'iptv_delete_playlist':
      return Promise.resolve(null);
    case 'iptv_set_playlist_enabled':
      return Promise.resolve({ id: args.id, enabled: args.enabled });
    case 'iptv_refresh_playlist':
      return Promise.resolve({ id: args.id, updated_at: now });
    case 'iptv_epg':
      return Promise.resolve([]);
    case 'iptv_series_episodes':
      return Promise.resolve([]);
    case 'iptv_resolve_channel': {
      const u = new URLSearchParams(location.search).get('mockStream');
      if (u) return Promise.resolve({ proxy_url: u, title: 'Mock IPTV stream', stream_type: 'hls' });
      return Promise.reject(new Error('mock: no ?mockStream= given'));
    }
    case 'get_proxy_settings':
      return Promise.resolve({ ...mockProxySettings });
    case 'set_proxy_settings': {
      const s = (args && args.settings) || {};
      mockProxySettings = {
        enabled: !!s.enabled, kind: s.kind || 'http', host: s.host || '',
        port: s.port || 8080, username: s.username || '',
        hasPassword: !!(s.password || mockProxySettings.hasPassword),
      };
      return Promise.resolve(null);
    }
    case 'channel_latency':
      return Promise.resolve(mockChannelLatency(args && args.channelIds));
    case 'iptv_ping':
      return Promise.resolve(mockIptvPing(args && args.itemIds));
    case 'search_iptv': {
      const q = String((args && args.query) || '').toLowerCase();
      const hits = [
        { playlistId: 'mock-pl', playlistName: 'Sample IPTV', itemId: 'ch-0', kind: 'live', name: 'Sample News 1', group: 'News' },
        { playlistId: 'mock-pl', playlistName: 'Sample IPTV', itemId: 'ch-1', kind: 'live', name: 'Sample News 2', group: 'News' },
        { playlistId: 'mock-pl', playlistName: 'Sample IPTV', itemId: 'ch-2', kind: 'live', name: 'Sample Sports 1', group: 'Sports' },
      ];
      return Promise.resolve(hits.filter((h) => !q || h.name.toLowerCase().includes(q)));
    }
    case 'highlight_cache_info':
      return Promise.resolve({ bytes: 0, count: 0, capBytes: 2 * 1024 * 1024 * 1024 });
    case 'clear_highlight_cache':
      return Promise.resolve(null);
    case 'highlight_cached':
      return Promise.resolve(mockHlCached.has(String(args && args.highlightId)));
    case 'download_highlight':
      return new Promise((resolve) => setTimeout(() => {
        mockHlCached.add(String(args && args.highlightId));
        resolve(null);
      }, 50));
    case 'iptv_catchup_programs':
      return Promise.resolve([
        { title: 'Sample Match Replay', startUtc: now - 2 * 3600, endUtc: now - 3600, description: 'Mock catch-up programme.' },
        { title: 'Sample Pre-Match Show', startUtc: now - 3 * 3600, endUtc: now - 2 * 3600, description: '' },
        { title: 'Future Programme', startUtc: now + 3600, endUtc: now + 7200, description: '' },
      ]);
    case 'iptv_resolve_catchup': {
      const u = new URLSearchParams(location.search).get('mockStream');
      if (u) return Promise.resolve({ proxy_url: u, title: 'Mock catch-up', stream_type: 'catchup' });
      return Promise.reject(new Error('mock: no ?mockStream= given'));
    }
    case 'check_update':
      return Promise.resolve({ current: '2.0.18', latest: null, available: false, url: null, asset: null, os: 'windows' });
    case 'download_update':
      return Promise.resolve({ version: (args && args.version) || '', name: (args && args.asset && args.asset.name) || '', size: (args && args.asset && args.asset.size) || 0 });
    case 'cancel_update_download':
    case 'install_update':
      return Promise.resolve(null);
    case 'send_notification':
    case 'open_external':
      return Promise.resolve(null);
    default:
      return Promise.reject(new Error('mock: unknown command ' + cmd));
  }
}

/* Speed must-haves (v2.0.0): identical read-only invokes dedupe
   in flight (parallel callers share one backend call); the three
   feed lists get one short retry on a transient failure. Sofascore
   commands are excluded: their pace/cache/breaker shape must not
   change, and resolve commands keep race/failover ownership. */
const INVOKE_DEDUP = new Set(['get_live_events', 'get_channels',
  'get_highlights', 'get_espn_scores', 'iptv_list_playlists',
  'iptv_browse', 'iptv_epg', 'highlight_cached', 'app_version']);
const INVOKE_RETRY = new Set(['get_live_events', 'get_channels', 'get_highlights']);
const invokeInFlight = new Map();
async function invoke(cmd, args) {
  const call = () => tauriInvoke ? tauriInvoke(cmd, args || {}) : mockInvoke(cmd, args || {});
  if (!INVOKE_DEDUP.has(cmd)) return call();
  const key = cmd + '|' + JSON.stringify(args || {});
  const hit = invokeInFlight.get(key);
  if (hit) return hit;
  const run = (async () => {
    try { return await call(); }
    catch (e) {
      if (!INVOKE_RETRY.has(cmd)) throw e;
      await new Promise((r) => setTimeout(r, 300));
      return call();
    }
  })();
  invokeInFlight.set(key, run);
  try { return await run; }
  finally { if (invokeInFlight.get(key) === run) invokeInFlight.delete(key); }
}

// --- helpers ---------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const els = {
  sideTabs: document.querySelectorAll('#sidebar .side-item[data-tab]'),
  channelSearch: $('channelSearch'),
  channelSearchClear: $('channelSearchClear'),
  iptvSearch: $('iptvSearch'),
  iptvSearchClear: $('iptvSearchClear'),
  btnTheme: $('btnTheme'),
  btnSidebarToggle: $('btnSidebarToggle'),
  favStatus: $('favStatus'),
  favList: $('favList'),
  favEmpty: $('favEmpty'),
  btnSource: $('btnSource'),
  sourceMenu: $('sourceMenu'),
  sourceName: $('sourceName'),
  refresh: $('btnRefresh'),
  sideMatches: $('sideMatches'),
  countLive: $('countLive'),
  countUpcoming: $('countUpcoming'),
  countEnded: $('countEnded'),
  sideVersion: $('sideVersion'),
  topbar: $('topbar'),
  tbWinControls: $('tbWinControls'),
  tbWinMin: $('tb-win-min'),
  tbWinMax: $('tb-win-max'),
  tbWinClose: $('tb-win-close'),
  btnBack: $('btnBack'),
  btnForward: $('btnForward'),
  globalSearchInput: $('globalSearchInput'),
  globalSearchResults: $('globalSearchResults'),
  mainScroll: document.querySelector('.app-main'),
  // watch page (slice 2)
  watchView: $('view-watch'),
  watchPage: $('watchPage'),
  watchSlot: $('watchSlot'),
  watchTitle: $('watchTitle'),
  watchMeta: $('watchMeta'),
  watchActions: $('watchActions'),
  watchServersHost: $('watchServersHost'),
  watchScheduleHost: $('watchScheduleHost'),
  watchMiniPlaceholder: $('watchMiniPlaceholder'),
  watchMiniPoster: $('watchMiniPoster'),
  watchMiniStrong: $('watchMiniStrong'),
  watchMiniSpan: $('watchMiniSpan'),
  watchMiniRestore: $('watchMiniRestore'),
  homeFilterRow: document.querySelector('#view-home .filter-row'),
  viewHighlights: $('view-highlights'),
  aboutVersion: $('aboutVersion'),
  // home
  sportChips: $('sportChips'),
  homeGreeting: $('homeGreeting'),
  homeGreetingSub: $('homeGreetingSub'),
  homeStatus: $('homeStatus'),
  homeLoading: $('homeLoading'),
  homeError: $('homeError'),
  eventList: $('eventList'),
  homeEmpty: $('homeEmpty'),
  // channels
  channelChips: $('channelChips'),
  channelStatus: $('channelStatus'),
  channelLoading: $('channelLoading'),
  channelError: $('channelError'),
  channelGrid: $('channelGrid'),
  channelHead: $('channelHead'),
  channelEmpty: $('channelEmpty'),
  // highlights
  hlStatus: $('hlStatus'),
  hlLoading: $('hlLoading'),
  hlError: $('hlError'),
  hlGrid: $('hlGrid'),
  hlEmpty: $('hlEmpty'),
  // scores
  scoreDateStrip: $('scoreDateStrip'),
  scoreChips: $('scoreChips'),
  scoreStatus: $('scoreStatus'),
  scoreRetryNow: $('scoreRetryNow'),
  scoreLoading: $('scoreLoading'),
  scoreError: $('scoreError'),
  scoreList: $('scoreList'),
  scoreEmpty: $('scoreEmpty'),
  scoreListView: $('scoreListView'),
  scoreMatchView: $('scoreMatchView'),
  scoreMatchBack: $('scoreMatchBack'),
  scoreMatchHead: $('scoreMatchHead'),
  scoreMatchBody: $('scoreMatchBody'),
  scoreSearchInput: $('scoreSearchInput'),
  scoreTablesBtn: $('scoreTablesBtn'),
  scoreMoreBtn: $('scoreMoreBtn'),
  scoreSubView: $('scoreSubView'),
  scoreSubBack: $('scoreSubBack'),
  scoreSubBody: $('scoreSubBody'),
  scoreSuggest: $('scoreSuggest'),
  scoreTrending: $('scoreTrending'),
  // settings
  qualityPref: $('qualityPref'),
  forceLow: $('forceLow'),
  bufferPref: $('bufferPref'),
  favTeamNotify: $('favTeamNotify'),
  proxyEnabled: $('proxyEnabled'),
  proxyKind: $('proxyKind'),
  proxyHost: $('proxyHost'),
  proxyPort: $('proxyPort'),
  proxyUsername: $('proxyUsername'),
  proxyPassword: $('proxyPassword'),
  proxySave: $('proxySave'),
  proxyStatus: $('proxyStatus'),
  backupExport: $('backupExport'),
  backupImport: $('backupImport'),
  backupFile: $('backupFile'),
  backupStatus: $('backupStatus'),
  highlightCacheInfo: $('highlightCacheInfo'),
  highlightCacheClear: $('highlightCacheClear'),
  updateCheckBtn: $('updateCheckBtn'),
  updateStatus: $('updateStatus'),
  toast: $('toast'),
  // feed health banner (degraded feed only — v0.3.1 removed the
  // dynamic-keys note; the limitation is no longer announced)
  feedBanner: $('feedBanner'),
  // iptv (v0.3.3)
  iptvStatus: $('iptvStatus'),
  iptvError: $('iptvError'),
  iptvListBody: $('iptvListBody'),
  iptvRestore: $('iptvRestore'),
  iptvEmpty: $('iptvEmpty'),
  iptvList: $('iptvList'),
  iptvFormM3u: $('iptvFormM3u'),
  iptvFormXtream: $('iptvFormXtream'),
  iptvBrowse: $('iptvBrowse'),
  iptvBrowseTitle: $('iptvBrowseTitle'),
  iptvBrowseStatus: $('iptvBrowseStatus'),
  iptvBrowseError: $('iptvBrowseError'),
  iptvBrowseBody: $('iptvBrowseBody'),
  iptvSeg: $('iptvSeg'),
  // custom playlists (league lists)
  customListBody: $('customListBody'),
  customEmpty: $('customEmpty'),
  iptvCustomForm: $('iptvCustomForm'),
  iptvCustomBrowse: $('iptvCustomBrowse'),
  customBrowseTitle: $('customBrowseTitle'),
  customBrowseStatus: $('customBrowseStatus'),
  customBrowseBody: $('customBrowseBody'),
  customBrowseEmpty: $('customBrowseEmpty'),
  m3uName: $('m3uName'),
  m3uUrl: $('m3uUrl'),
  m3uFile: $('m3uFile'),
  m3uUa: $('m3uUa'),
  m3uEnabled: $('m3uEnabled'),
  m3uError: $('m3uError'),
  xtName: $('xtName'),
  xtUser: $('xtUser'),
  xtPass: $('xtPass'),
  xtServer: $('xtServer'),
  xtDefaultUa: $('xtDefaultUa'),
  xtEnabled: $('xtEnabled'),
  xtInterval: $('xtInterval'),
  xtEnableChannels: $('xtEnableChannels'),
  xtEnableMovies: $('xtEnableMovies'),
  xtEnableSeries: $('xtEnableSeries'),
  xtStreamType: $('xtStreamType'),
  xtArchive: $('xtArchive'),
  xtLoadEpg: $('xtLoadEpg'),
  xtAllGuides: $('xtAllGuides'),
  xtError: $('xtError'),
};

const VIEWS = { home: 'view-home', channels: 'view-channels', highlights: 'view-highlights', scores: 'view-scores', favourites: 'view-favourites', iptv: 'view-iptv', settings: 'view-settings', watch: 'view-watch' };

/* One-time localStorage key migration (v0.4.0 rename): copy each legacy
   krira.* value to its vertex.* key when the new key is absent. This
   only helps when the webview profile survived the rename (dev/mock
   runs in a browser); with the new app identifier the shipped app gets
   a fresh webview profile, so favourites/theme/quality start empty
   there. IPTV playlists migrate on the Rust side instead (main.rs). */
function migrateLegacyKeys(keys) {
  for (const key of keys) {
    try {
      if (localStorage.getItem('vertex.' + key) === null) {
        const legacy = localStorage.getItem('krira.' + key);
        if (legacy !== null) localStorage.setItem('vertex.' + key, legacy);
      }
    } catch { /* private mode */ }
  }
}
migrateLegacyKeys(['favs', 'quality', 'forceLow', 'theme']);

const SOURCE_NAMES = { crexify: 'CrexiFy TV', maxliv: 'MaxLIV', playz: 'PlayZ TV', meda: 'MEDA+', livxow: 'LivXow' };
// Highlights data exists in all five sources.
function sourceHasHighlights(src) { const s = src || state.source; return s === 'crexify' || s === 'maxliv' || s === 'playz' || s === 'meda' || s === 'livxow'; }
/* Channels category boxes + Home Live/Upcoming/Ended exist in all five
   sources. */
function sourceHasChannels(src) { return sourceHasHighlights(src); }
function sourceHasSections(src) { return sourceHasHighlights(src); }
/* Curated league colours (real league identities) — colour fallback
   when no team crest can be sampled. Crest -> league -> Vertex red. */
const LEAGUE_COLOURS = [
  // Country-qualified names first: Bangladesh/Indian Premier League
  // and Serie A Brazil must not wear the English/Italian colours
  // (same false positives leagueRank guards, round 24).
  [/bangladesh premier|\bbpl\b/i, '#0e7a5f'],
  [/indian super league|\bisl\b/i, '#e4572e'],
  [/indian premier|\bipl\b/i, '#f59e0b'],
  [/brasileir|serie a.*brazil|brazil.*serie a/i, '#1d9e75'],
  [/world cup/i, '#b8860b'],
  [/champions league|ucl|uefa champions/i, '#2a4bd7'],
  [/premier league/i, '#7b2d8b'],
  [/la ?liga|primera/i, '#e63b2e'],
  [/ligue 1/i, '#1d9e75'],
  [/serie a/i, '#1f7ac0'],
  [/bundesliga/i, '#d20515'],
  [/icc|cricket world cup/i, '#2563eb'],
  [/europa/i, '#f97316'],
  [/fa cup/i, '#b91c1c'],
  [/nba/i, '#c2410c'],
  [/nfl/i, '#1e40af'],
  [/f1|formula/i, '#e10600'],
  [/tennis|atp|wta/i, '#65a30d'],
];
function leagueColour(name) {
  const n = String(name || '');
  for (const [re, hex] of LEAGUE_COLOURS) if (re.test(n)) return hex;
  return 'hsl(' + leagueTint(n) + ', 48%, 40%)';
}
function sourceName(src) { return SOURCE_NAMES[src || state.source] || SOURCE_NAMES.crexify; }

const state = {
  tab: 'home',
  // Active feed source (Design D3 switch above Settings).
  // Default PlayZ TV on first launch / no saved source (user
  // order 2026-12-23, Android parity); a saved vertex.source
  // always wins, so a later switch persists across restarts.
  source: ['crexify', 'maxliv', 'playz', 'meda', 'livxow'].includes(localStorage.getItem('vertex.source'))
    ? localStorage.getItem('vertex.source')
    : (localStorage.getItem('vertex.source') ? 'livxow' : 'playz'),
  events: { live: [], upcoming: [], ended: [] },
  serverTime: null,
  mirrorServerTime: null,
  eventsFetchedAt: 0,
  statusFilter: 'live',
  sportFilter: 'all',
  homeQuery: '',
  hlQuery: '',
  hlShown: 400,
  channelQuery: '',
  favourites: new Set((JSON.parse(localStorage.getItem('vertex.favs') || '[]') || []).filter((key) => typeof key === 'string' && !/^(ev|ch|hl):(?!crexify:|maxliv:|playz:|meda:|livxow:)[a-z]+:/i.test(key))),
  channels: [],
  channelCategories: [],
  // Category metadata from get_channels: {name, logo, lazy, list, index}.
  // lazy categories (CrexiFy m3u playlists) load on first chip click.
  channelDirs: [],
  channelLazyLoading: new Set(),
  channelLazyLoaded: new Set(),
  channelCategory: 'all',
  channelView: 'boxes', // boxes | broadcasters (MEDA+) | list
  channelGroup: 'all', // Choose sub-group
  channelBroadcaster: null,
  channelCountry: 'all',
  channelScroll: {}, // boxes/broadcasters scroll restore
  highlights: [],
  scoresData: null, // [{sport, m}] football Scores list (Sofascore/ESPN)
  scoresLoadedAt: 0,
  scoresSource: '', // sofascore | livescore | espn | *-cache (origin, status line)
  scoresDiag: '', // last Sofascore challenge/cooldown diag (Retry now gate)
  scoresLoadFailed: false, // today total miss: error card is the ONLY empty state
  cricketLoading: false,
  scoreFilter: 'live', // live | all | football | cricket | favourites
  scoreDateOffset: 0, // -30..+30 (strip -3..+7); 0 = today
  // Day the Scores page last anchored to (YYYYMMDD);
  // entering after it rolls over resets the strip to Today.
  scoresDayKey: scoresDateKey(0),
  scoresCap: 60,
  heroScores: {}, // sport -> ESPN score list, feeding the row scores
  rowScoreIndex: {}, // sport -> Map("normA|normB" -> score record), for row scores
  version: '2.0.18',
  expandedGroups: new Set(), // league names expanded past the 5-row cap
  loaded: { home: false, channels: false, highlights: false, scores: false, iptv: false },
  // Bumped on every successful feed load / favourite toggle; the
  // page-return render-skip keys below read these, so returning to
  // a tab whose inputs have not changed keeps its existing DOM.
  dataVersion: { home: 0, channels: 0, highlights: 0, scores: 0 },
  favVersion: 0,
  // IPTV (v0.3.3): saved playlists, the open browser playlist, the
  // Channels/Movies/Series tab, the expanded category row, and the
  // now/next EPG fetched per channel (Xtream only).
  iptv: {
    sub: 'list', // list | m3u | xtream | browse | customForm | customBrowse
    limits: {}, // render caps per browse section key (show-more grows by 400)
    playlists: [],
    browse: null, // { playlist, groups, channels, movies, series, total }
    kind: 'live',
    openGroup: null, // group title, or '__all__'
    query: '', // playlist-browser search (name filter, all categories)
    openSeries: null, // series id with its episodes expanded
    episodes: {}, // series id -> [episodes]
    epg: {}, // channel id -> [programmes]
    editing: null, // playlist id open in an edit form, null when adding
    customId: null, // custom playlist open in the custom browser
    customEditing: null, // custom playlist id in the rename form, null when creating
  },
  qualityPref: localStorage.getItem('vertex.quality') || 'auto',
  forceLow: localStorage.getItem('vertex.forceLow') === '1',
  bufferPref: localStorage.getItem('vertex.bufferPref') || 'balanced',
  // Favourite-team match notifications: ON unless turned off in
  // Settings (vertex.favTeamNotify = '0').
  favTeamNotify: localStorage.getItem('vertex.favTeamNotify') !== '0',
};

/* AniFam final slice (3B): anifam-final.js owns backdrop/tint,
   feedback components, gamepad and diagnostics.
   Every hook guards for its absence (VM tests load app.js alone). */
const VAF = () => window.VertexAniFam || null;
function toast(msg, ms) {
  const v = VAF();
  if (v) { v.toast(msg, ms); return; }
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.add('hidden'), ms || 3400);
}
/* Feed failure with nothing cached: AniFam error/offline state
   (56px disc, Retry, 10/30/60/120 auto-retry countdown) + the
   topbar net chip. Fallback keeps the legacy retry button ids. */
const offlineFeeds = new Set();
function feedError(host, title, err, retryFn, legacyId) {
  if (host && host.id) offlineFeeds.add(host.id);
  const v = VAF();
  const detail = err && err.message ? err.message : String(err || '');
  if (v && host && typeof host.replaceChildren === 'function') {
    v.setOffline(true, 'Offline');
    v.paintError(host, {
      title, offline: true, retry: retryFn,
      message: (detail ? detail + ' — ' : '') +
        'Check your connection and try again.',
    });
    return;
  }
  host.innerHTML = `${esc(title)}: ${esc(detail)}<br><button class="btn primary" id="${legacyId}" type="button">Retry</button>`;
  host.classList.remove('hidden');
  const btn = $(legacyId);
  if (btn) btn.onclick = retryFn;
}
function feedOk(hostId) {
  if (hostId) offlineFeeds.delete(hostId);
  const v = VAF();
  if (v) {
    /* One feed recovering must not clear the chip while another
       feed's error state is still on screen. */
    v.setOffline(offlineFeeds.size > 0
      || (typeof navigator !== 'undefined' && navigator.onLine === false), 'Offline');
  }
}
/* Quiet-empty (AniFam): icon + title + sub, centred. */
function quietEmptyInto(host, title, sub, iconName) {
  const v = VAF();
  if (v && host && typeof host.replaceChildren === 'function') {
    v.paintQuietEmpty(host, { title, sub, iconName: iconName || 'compass' });
  } else if (host) {
    host.textContent = sub ? `${title} ${sub}` : title;
    host.classList.remove('hidden');
  }
}

/* Backdrop + tint context (AniFam accent.js): home hero and the
   watch page set it; leaving restores home or clears to the idle
   plum gradient. Art sampling falls back to the league/category
   colour when there is no logo or canvas CORS blocks the read. */
let homeArtContext = null;
function eventArtContext(ev) {
  if (!ev) return null;
  const league = (ev.tournament && ev.tournament.name) || '';
  return {
    /* Crest first (home team), then league logo; sampled dominant
       colour tints page+accent, league colour is the fallback. */
    url: (ev.team1 && ev.team1.logo)
      || (ev.tournament && ev.tournament.logo) || '',
    colour: leagueColour(league),
  };
}
function setHomeArtContext(hero) {
  const v = VAF();
  homeArtContext = hero && hero.length ? eventArtContext(hero[0]) : null;
  if (!v || watchMounted()) return;
  if (state.tab === 'home' && homeArtContext) v.setArtContext(homeArtContext);
  else if (state.tab === 'home') v.clearArtContext();
}
function setWatchArtContext(play) {
  const v = VAF();
  if (!v || !play) return;
  const w = watchMeta(play) || {};
  let colour = '';
  if (w.kind === 'match' && w.ev) {
    colour = leagueColour((w.ev.tournament && w.ev.tournament.name) || '');
  } else if (w.kind === 'channel' && w.channel) {
    colour = 'hsl(' + crestHue(w.channel.category || w.channel.name || '') + ', 55%, 42%)';
  } else if (w.kind === 'highlight' && w.highlight) {
    colour = 'hsl(' + leagueTint(w.highlight.tourn || '') + ', 48%, 40%)';
  } else if (w.kind === 'iptv' && w.item) {
    colour = 'hsl(' + crestHue(w.item.group || w.item.name || '') + ', 55%, 42%)';
  }
  v.setArtContext({ url: watchArtUrl(play), colour });
}
function restoreBrowseArtContext() {
  const v = VAF();
  if (!v) return;
  if (state.tab === 'home' && homeArtContext) v.setArtContext(homeArtContext);
  else v.clearArtContext();
}

/* --- theme switch (v0.2.0 restructure) ------------------------------------
   The boot script in <head> already applied the saved theme before
   first paint; this only wires the title-bar toggle. The button shows
   the theme you switch TO (sun in dark mode, moon in light mode).
   Persisted as vertex.theme in localStorage. */
const THEME_KEY = 'vertex.theme';
const THEME_SVG = {
  sun: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/></svg>',
  moon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13.5A8 8 0 1 1 10.5 4 6.5 6.5 0 0 0 20 13.5z"/></svg>',
};
function currentTheme() { return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'; }
function syncThemeBtn() {
  if (!els.btnTheme) return;
  const resolved = currentTheme();
  els.btnTheme.innerHTML = resolved === 'dark' ? THEME_SVG.sun : THEME_SVG.moon;
  const label = `Theme: ${resolved} (click or Ctrl+D for ${resolved === 'dark' ? 'light' : 'dark'})`;
  els.btnTheme.title = label;
  els.btnTheme.setAttribute('aria-label', label);
}
function applyTheme(t) {
  /* shell.js owns the auto/dark/light preference (AniFam theme.js);
     this stays as the explicit dark/light entry point. */
  if (window.VertexShell && window.VertexShell.setThemePref) {
    window.VertexShell.setThemePref(t);
  } else {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem(THEME_KEY, t); } catch { /* private mode */ }
  }
  syncThemeBtn();
}
if (els.btnTheme) {
  syncThemeBtn();
  els.btnTheme.addEventListener('click', () => {
    if (window.VertexShell && window.VertexShell.toggleTheme) window.VertexShell.toggleTheme();
    else applyTheme(currentTheme() === 'light' ? 'dark' : 'light');
    syncThemeBtn();
  });
}

/* --- sidebar collapse (AniStation hamburger) ------------------------------
   The titlebar hamburger collapses the 248px sidebar to the 76px
   icon rail (body.sidebar-collapsed); the choice persists as
   vertex.sidebarCollapsed and the boot script in index.html applies
   it before first paint. */
function syncSidebarToggle() {
  if (!els.btnSidebarToggle) return;
  els.btnSidebarToggle.setAttribute('aria-expanded',
    String(!document.body.classList.contains('sidebar-collapsed')));
}
if (els.btnSidebarToggle) {
  syncSidebarToggle();
  els.btnSidebarToggle.addEventListener('click', () => {
    const collapsed = document.body.classList.toggle('sidebar-collapsed');
    try { localStorage.setItem('vertex.sidebarCollapsed', collapsed ? '1' : '0'); } catch { /* private mode */ }
    syncSidebarToggle();
  });
}

/* --- source switch (Design D3) --------------------------------------------
   Sidebar bottom, above Settings: swap icon + active source name +
   chevron; the menu opens above the button (fixed-positioned, so
   the collapsed icon rail cannot clip it) with a dot on the active
   source. Switching needs no restart: every source-fed cache
   (events / channels / highlights / scores, row scores, prefetch,
   channel health) clears, filters reset, the current tab reloads
   from the new source, and a toast names it. Highlights has no data in some sources, so its sidebar item
   hides there (switching while on that tab lands on Home).
   IPTV is untouched. Favourites / reminders / multi-view keep
   working through the existing models — backend ids are already
   source-prefixed, and resolve closures capture the source they
   were built under (buildEventOptions / channelOptions), so a
   playing or queued stream still resolves against its own source
   after a switch. */
function syncSourceUi() {
  const name = sourceName();
  if (els.sourceName) els.sourceName.textContent = name;
  if (els.btnSource) {
    const label = `Source: ${name} — switch source`;
    els.btnSource.title = label;
    els.btnSource.setAttribute('aria-label', label);
  }
  if (els.sourceMenu) {
    els.sourceMenu.querySelectorAll('.source-menu-item').forEach((item) => {
      const active = item.dataset.source === state.source;
      item.classList.toggle('active', active);
      item.setAttribute('aria-checked', String(active));
    });
  }
  // Highlights are available in every source. Scores
  // is source-independent (ESPN football + cricket, Android
  // parity), so it stays visible in every source.
  const noHighlights = !sourceHasHighlights();
  els.sideTabs.forEach((b) => {
    if (b.dataset.tab === 'highlights') b.classList.toggle('hidden', noHighlights);
    if (b.dataset.tab === 'channels') b.classList.toggle('hidden', !sourceHasChannels());
  });
  if (els.sideMatches) els.sideMatches.classList.toggle('hidden', !sourceHasSections() || state.tab !== 'home');
  if (els.sportChips) els.sportChips.classList.toggle('hidden', !sourceHasSections());
}
function isSourceMenuOpen() {
  return !!(els.sourceMenu && !els.sourceMenu.classList.contains('hidden'));
}
function openSourceMenu(focusItem) {
  if (!els.sourceMenu || !els.btnSource) return;
  syncSourceUi();
  // Anchor above the button, fixed so the sidebar's overflow (the
  // 76px collapsed rail especially) cannot clip the menu.
  const r = els.btnSource.getBoundingClientRect();
  els.sourceMenu.style.left = Math.max(12, Math.min(r.left, window.innerWidth - Math.max(220, r.width) - 12)) + 'px';
  els.sourceMenu.style.bottom = Math.max(12, window.innerHeight - r.top + 8) + 'px';
  els.sourceMenu.style.width = Math.max(220, r.width) + 'px';
  els.sourceMenu.style.maxHeight = Math.max(160, window.innerHeight - 24) + 'px';
  els.sourceMenu.classList.remove('hidden');
  els.btnSource.setAttribute('aria-expanded', 'true');
  if (focusItem) {
    const items = [...els.sourceMenu.querySelectorAll('.source-menu-item')];
    const active = items.find((i) => i.dataset.source === state.source) || items[0];
    if (active) active.focus();
  }
}
function closeSourceMenu(refocus) {
  if (!els.sourceMenu) return;
  els.sourceMenu.classList.add('hidden');
  if (els.btnSource) els.btnSource.setAttribute('aria-expanded', 'false');
  if (refocus && els.btnSource) els.btnSource.focus();
}
// Per-source session cache (round 10): switching back to a source
// loaded earlier this session restores its last data instantly and
// refreshes behind it — skeleton only on a source's first load,
// never-delete-loaded-data. Old-source data still never shows
// under a different source.
const sourceSessionCache = {};
function snapshotSourceCache(src) {
  if (!state.loaded.home && !state.loaded.channels && !state.loaded.highlights) return;
  sourceSessionCache[src] = {
    events: state.events, serverTime: state.serverTime,
    mirrorServerTime: state.mirrorServerTime,
    eventsFetchedAt: state.eventsFetchedAt,
    channels: state.channels, channelCategories: state.channelCategories,
    channelDirs: state.channelDirs, highlights: state.highlights,
    loaded: { home: state.loaded.home, channels: state.loaded.channels,
      highlights: state.loaded.highlights },
    sig: { home: payloadSig.home, channels: payloadSig.channels,
      highlights: payloadSig.highlights },
  };
}
function restoreSourceCache(src) {
  const c = sourceSessionCache[src];
  if (!c) return false;
  state.events = c.events; state.serverTime = c.serverTime;
  state.mirrorServerTime = c.mirrorServerTime;
  state.eventsFetchedAt = c.eventsFetchedAt;
  state.channels = c.channels; state.channelCategories = c.channelCategories;
  state.channelDirs = c.channelDirs; state.highlights = c.highlights;
  state.loaded.home = c.loaded.home; state.loaded.channels = c.loaded.channels;
  state.loaded.highlights = c.loaded.highlights;
  payloadSig.home = c.sig.home; payloadSig.channels = c.sig.channels;
  payloadSig.highlights = c.sig.highlights;
  state.dataVersion.home++; state.dataVersion.channels++;
  state.dataVersion.highlights++;
  dirtyRender.home = true; dirtyRender.channels = true;
  dirtyRender.highlights = true;
  buildSportChips(); buildChannelChips(); updateMatchCounts();
  // Paint the restored page now; the reload below refreshes behind
  // it (cached, so no skeleton) and swaps in place if changed.
  if (!watchMounted()) {
    if (state.tab === 'home' && c.loaded.home) renderQuiet(els.eventList, renderEvents);
    else if (state.tab === 'channels' && c.loaded.channels && sourceHasChannels(src)) renderQuiet(els.channelGrid, renderChannels);
    else if (state.tab === 'highlights' && c.loaded.highlights && sourceHasHighlights(src)) renderQuiet(els.hlGrid, renderHighlights);
  }
  return true;
}
// Drop everything the old source fed. IPTV state, favourites,
// reminders and the player/multi-view are deliberately untouched.
function clearSourceCaches() {
  state.events = { live: [], upcoming: [], ended: [] };
  state.serverTime = null;
  state.mirrorServerTime = null;
  state.eventsFetchedAt = 0;
  state.channels = [];
  state.channelCategories = [];
  state.channelDirs = [];
  state.channelLazyLoading.clear();
  state.channelLazyLoaded.clear();
  state.highlights = [];
  // Scores data survives: Scores is source-independent (ESPN
  // football + Vertex cricket, same in both sources).
  state.heroScores = {};
  state.rowScoreIndex = {};
  state.loaded.home = false;
  state.loaded.channels = false;
  state.loaded.highlights = false;
  state.dataVersion.home++;
  state.dataVersion.channels++;
  state.dataVersion.highlights++;
  renderedKey.home = null;
  renderedKey.channels = null;
  renderedKey.highlights = null;
  // Old-source chunks must never append into the new source's lists,
  // and payload signatures reset so the first new-source payload
  // always renders (even if it coincidentally matches the old one).
  cancelProgressive('home');
  cancelProgressive('channels');
  cancelProgressive('highlights');
  payloadSig.home = null;
  payloadSig.channels = null;
  payloadSig.highlights = null;
  dirtyRender.home = false;
  dirtyRender.channels = false;
  dirtyRender.highlights = false;
  // In-flight loads for the old source are abandoned: their
  // completions are source-guarded and discarded, and clearing the
  // slots lets the new source's loads start immediately.
  delete loadInFlight.home;
  delete loadInFlight.channels;
  delete loadInFlight.highlights;
  Object.keys(loadInFlight).forEach((k) => {
    if (k.startsWith('scores:')) delete loadInFlight[k];
  });
  Object.keys(prefetchCache).forEach((k) => delete prefetchCache[k]);
  Object.keys(channelPrefetchCache).forEach((k) => delete channelPrefetchCache[k]);
  Object.keys(highlightPrefetchCache).forEach((k) => delete highlightPrefetchCache[k]);
  // Channel health is source data; IPTV host health stays.
  [...latCache.keys()].forEach((k) => {
    if (k.startsWith('krira:')) latCache.delete(k);
  });
  latPending = false;
  gsLazyDone = false;
  // Invalidate any in-flight global search and clear its query:
  // results built from the old source must never render (or be
  // re-run on focus) under the new one.
  gsSeq++;
  gsItems = [];
  if (els.globalSearchInput) els.globalSearchInput.value = '';
  gsClose();
  // Filters reset sensibly for a different catalogue.
  state.statusFilter = 'live';
  document.querySelectorAll('.side-match').forEach((x) =>
    x.classList.toggle('active', x.dataset.status === 'live'));
  state.sportFilter = 'all';
  state.channelCategory = 'all';
  state.channelView = 'boxes';
  state.channelGroup = 'all';
  state.channelBroadcaster = null;
  state.channelCountry = 'all';
  state.channelScroll = {};
  state.hlShown = 400;
  // Scores filter/date are source-independent too: a source
  // switch never resets the Scores page the user is looking at.
  state.homeQuery = '';
  state.channelQuery = '';
  state.hlQuery = '';
  state.expandedGroups.clear();
  clearPageSearch(els.homeSearch, $('homeSearchClear'));
  clearPageSearch(els.channelSearch, els.channelSearchClear);
  clearPageSearch($('hlSearch'), $('hlSearchClear'));
  updateMatchCounts();
  if (els.feedBanner) {
    els.feedBanner.classList.add('hidden');
    els.feedBanner.textContent = '';
  }
  // Stale DOM from the old source never lingers behind a skeleton.
  els.eventList.innerHTML = '';
  els.channelGrid.innerHTML = '';
  els.hlGrid.innerHTML = '';
  els.homeError.classList.add('hidden');
  els.channelError.classList.add('hidden');
  els.hlError.classList.add('hidden');
  els.scoreError.classList.add('hidden');
  buildSportChips();
  buildChannelChips();
  // Scroll + nav history reset: old-source entries carry stale
  // scroll offsets and filter snapshots, so Back must not restore
  // them. The stack restarts at the current tab (Home when the
  // tab does not exist in the new source); a playing/mini player
  // entry survives — its descriptor captured its own source.
  Object.keys(tabScroll).forEach((k) => delete tabScroll[k]);
  if (els.mainScroll) els.mainScroll.scrollTop = 0;
  const player = navStack.find((e) => e.kind === 'player');
  const playerWasCurrent = !!player && navStack[navIdx] === player;
  const landing = ((!sourceHasHighlights() && state.tab === 'highlights')
    || (!sourceHasChannels() && state.tab === 'channels')) ? 'home' : state.tab;
  navStack.length = 0;
  navStack.push(viewEntry(landing));
  if (player) navStack.push(player);
  navIdx = playerWasCurrent ? navStack.length - 1 : 0;
  navSeq++; // pending scroll restores for old entries are void
  syncNavButtons();
}
function switchSource(next) {
  if (!SOURCE_NAMES[next]) return false;
  closeSourceMenu(true); // focus returns to the switch button
  if (next === state.source) { syncSourceUi(); return false; }
  // Watching: source switch is a navigate-away — mini + placeholder
  // in the slot; the schedule stays keyed to the captured source.
  const watchWasMounted = watchMounted();
  const watchScrollWas = els.mainScroll ? els.mainScroll.scrollTop || 0 : 0;
  watchCaptureSourceEvents();
  if (watchWasMounted && isFullOpen()) enterMiniPlayer();
  snapshotSourceCache(state.source);
  state.source = next;
  try { localStorage.setItem('vertex.source', next); } catch { /* private mode */ }
  syncSourceUi();
  clearSourceCaches();
  restoreSourceCache(next);
  toast(`Source: ${sourceName()}`);
  // Highlights does not exist outside VertexTV: land on Home.
  // Scores stays (source-independent ESPN/Vertex scores).
  if ((!sourceHasHighlights(next) && state.tab === 'highlights')
    || (!sourceHasChannels(next) && state.tab === 'channels')) {
    goTab('home'); // loads the new source's events on entry
    return true;
  }
  // Super-fast switch (2026-12-24): only the visible tab loads.
  // Scores is source-independent — never refetch it here.
  // Events lazy-load on Home entry when not on screen.
  if (state.tab === 'home' || watchWasMounted) loadEvents(true);
  if (state.tab === 'channels' && sourceHasChannels()) loadChannels(true);
  else if (state.tab === 'highlights') loadHighlights(true);
  if (watchWasMounted) {
    // clearSourceCaches zeroed the scroll for the new source's
    // lists; the watch page keeps its own place.
    if (els.mainScroll) els.mainScroll.scrollTop = watchScrollWas;
    ensureWatchScheduleEvents(true);
    paintWatchSchedule();
    syncWatchPlaceholder();
  }
  // Visible badges (e.g. a custom list on the IPTV tab) re-probe
  // now that the health cache cleared.
  scheduleLatencyMeasure();
  // Warm the new source's other pages behind the visible one.
  setTimeout(() => {
    if (state.source !== next) return;
    if (!state.loaded.channels && sourceHasChannels(next)) loadChannels(false, true);
    if (!state.loaded.highlights && sourceHasHighlights(next)) loadHighlights(false, true);
  }, 400);
  return true;
}
if (els.btnSource && els.sourceMenu) {
  syncSourceUi();
  closeSourceMenu(false); // menu starts closed, whatever the markup state
  els.btnSource.addEventListener('click', () => {
    if (isSourceMenuOpen()) closeSourceMenu(true);
    else openSourceMenu(true);
  });
  els.btnSource.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openSourceMenu(true);
    } else if (e.key === 'Escape' && isSourceMenuOpen()) {
      e.preventDefault();
      closeSourceMenu(true);
    }
  });
  els.sourceMenu.querySelectorAll('.source-menu-item').forEach((item) => {
    item.addEventListener('click', () => switchSource(item.dataset.source));
  });
  els.sourceMenu.addEventListener('keydown', (e) => {
    const items = [...els.sourceMenu.querySelectorAll('.source-menu-item')];
    const at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSourceMenu(true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = items[(at + step + items.length) % items.length];
      if (next) next.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (items[0]) items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      if (items.length) items[items.length - 1].focus();
    } else if (e.key === 'Tab') {
      closeSourceMenu(false);
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!isSourceMenuOpen()) return;
    if (e.target && e.target.closest
        && e.target.closest('#sourceSwitch')) return;
    closeSourceMenu(false);
  });
  window.addEventListener('resize', () => closeSourceMenu(
    !!(document.activeElement && els.sourceMenu.contains(document.activeElement))));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isSourceMenuOpen()) {
      e.stopPropagation();
      e.preventDefault();
      closeSourceMenu(true);
    }
  }, true);
}

/* --- page search boxes -----------------------------------------------------
   Per-page search lives right of the chips / toolbar row: Home,
   Channels, Highlights and the IPTV playlist browser. Live filter as
   he types (120 ms debounce); the clear button and Escape both empty
   the box and restore the unfiltered list. The titlebar pill is the
   separate universal search (wireGlobalSearch below). */
function debounce(fn, ms) {
  let t = null;
  const wrapped = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  wrapped.cancel = () => clearTimeout(t);
  return wrapped;
}
function wirePageSearch(input, clearBtn, onChange) {
  if (!input) return;
  const sync = () => { if (clearBtn) clearBtn.classList.toggle('hidden', !input.value); };
  // 120 ms debounce: filtering a few hundred cards per keystroke is
  // wasted work; Escape / clear still apply immediately.
  const debounced = debounce((v) => onChange(v), 120);
  input.addEventListener('input', () => { sync(); debounced(input.value); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) {
      e.stopPropagation();
      debounced.cancel();
      input.value = '';
      sync();
      onChange('');
    }
  });
  if (clearBtn) clearBtn.addEventListener('click', () => {
    debounced.cancel();
    input.value = '';
    sync();
    onChange('');
    input.focus();
  });
  sync();
}
function clearPageSearch(input, clearBtn) {
  if (input) input.value = '';
  if (clearBtn) clearBtn.classList.add('hidden');
}
function setPageSearchValue(input, clearBtn, value) {
  if (input) input.value = value || '';
  if (clearBtn) clearBtn.classList.toggle('hidden', !value);
}
// Home / Highlights page searches are created here (index.html only
// ships the Channels / IPTV ones) with the exact same .page-search
// shell, right of the chips / toolbar row.
const SEARCH_ICO_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>';
const CLEAR_ICO_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
function makePageSearch(id, placeholder, label) {
  const wrap = document.createElement('div');
  wrap.className = 'page-search';
  wrap.setAttribute('role', 'search');
  wrap.innerHTML = `<span class="page-search-ico" aria-hidden="true">${SEARCH_ICO_SVG}</span>`
    + `<input id="${id}" type="text" placeholder="${esc(placeholder)}" autocomplete="off" aria-label="${esc(label)}">`
    + `<button id="${id}Clear" class="page-search-clear hidden" type="button" title="Clear search" aria-label="Clear search">${CLEAR_ICO_SVG}</button>`;
  return wrap;
}

/* --- frameless window controls (v0.2.0) ------------------------------------
   The window is frameless (tauri.conf decorations:false), so this topbar
   IS the title bar and carries the single min/max/close set (mockup 3).
   Real Tauri window APIs, same as the player's own controls and the
   AniStation reference: close closes, minimise minimises, maximise
   toggles maximise/restore and the glyph flips on the live maximised
   state (re-read, never trusted from the last click — the OS can also
   maximise the window). Hidden entirely when the Tauri bridge is
   absent (static-server smoke test). Drag is JS-only (AniStation
   lesson): the native data-tauri-drag-region raced the window buttons
   and the double-click toggle. Drag starts on pointer MOVE >4px, never
   on pointerdown, so clicks keep working; interactive children are
   excluded. Double-click on the bar toggles maximise/restore. */
/* AniFam winGlyph (icons.js): 12-unit grid, 1px stroke, glyph in the
   middle 10 — minimize dash, maximize 10x10 r2, restore offset
   squares, close 10x10 diagonals. */
const TB_WIN_SVG = {
  min: '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true"><path d="M1 6h10"/></svg>',
  max: '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true"><rect x="1" y="1" width="10" height="10" rx="2"/></svg>',
  restore: '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true"><rect x="1" y="3" width="8" height="8" rx="1.5"/><path d="M5 1h6M11 1v6"/></svg>',
  close: '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11"/></svg>',
};
function tbWindow() {
  try { return window.__TAURI__?.window?.getCurrentWindow?.() || null; } catch { return null; }
}
async function syncTbWinMax() {
  const w = tbWindow();
  if (!w || !els.tbWinMax) return;
  try {
    const m = await w.isMaximized();
    els.tbWinMax.innerHTML = m ? TB_WIN_SVG.restore : TB_WIN_SVG.max;
    els.tbWinMax.classList.toggle('maximized', !!m);
    els.tbWinMax.title = m ? 'Restore' : 'Maximise';
    els.tbWinMax.setAttribute('aria-label', m ? 'Restore' : 'Maximise');
  } catch { /* no window api */ }
}
/* The glyph was reading stale state: toggleMaximize() resolves before
   the window manager applies the new state, so an immediate re-read
   returns the old value. Re-sync twice — once on the resize the
   geometry change always fires (debounced, like the player), and once
   on a short delay after every toggle, so the glyph follows the live
   state even if the resize event never arrives. */
let tbMaxTimer = null;
function syncTbWinMaxSoon() {
  clearTimeout(tbMaxTimer);
  tbMaxTimer = setTimeout(syncTbWinMax, 150);
}
window.addEventListener('resize', syncTbWinMaxSoon);
if (els.tbWinMin && els.tbWinMax && els.tbWinClose) {
  els.tbWinMin.innerHTML = TB_WIN_SVG.min;
  els.tbWinMax.innerHTML = TB_WIN_SVG.max;
  els.tbWinClose.innerHTML = TB_WIN_SVG.close;
  if (!tbWindow()) {
    els.tbWinControls.style.display = 'none';
  } else {
    els.tbWinMin.onclick = async () => { try { await tbWindow()?.minimize(); } catch { /* no window api */ } };
    els.tbWinMax.onclick = async () => {
      const w = tbWindow();
      if (!w) return;
      // Maximise is maximise, always — including on the watch page
      // with the player open (user report 2026-12-27: maximise from
      // the watch position jumped the video into fullscreen). The
      // old AniStation routing sent this button to element
      // fullscreen whenever isPlayerOpen(), and the watch slot
      // counts as open, so the window never maximised there.
      // Fullscreen stays on F / the player button / centre
      // double-click; F11 stays whole-app fullscreen.
      try { await w.toggleMaximize(); await syncTbWinMax(); syncTbWinMaxSoon(); } catch { /* no window api */ }
    };
    els.tbWinClose.onclick = async () => { try { await tbWindow()?.close(); } catch { window.close(); } };
    try {
      const w = tbWindow();
      if (w && typeof w.onResized === 'function') w.onResized(() => { syncTbWinMax(); });
    } catch { /* no window api */ }
    syncTbWinMax();
  }
  let tbPress = null, tbDragging = false;
  els.topbar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('button, input, textarea, a, select, [data-tauri-drag-region="false"]')) return;
    tbPress = { x: e.clientX, y: e.clientY };
    tbDragging = false;
  });
  window.addEventListener('pointermove', async (e) => {
    if (!tbPress || tbDragging) return;
    if (Math.hypot(e.clientX - tbPress.x, e.clientY - tbPress.y) < 4) return;
    tbDragging = true;
    tbPress = null;
    try { await tbWindow()?.startDragging(); } catch { /* no window api */ }
    tbDragging = false;
  });
  const clearTbPress = () => { tbPress = null; };
  window.addEventListener('pointerup', clearTbPress);
  window.addEventListener('pointercancel', clearTbPress);
  els.topbar.addEventListener('dblclick', async (e) => {
    if (e.target.closest('button, input, textarea, a, select, [data-tauri-drag-region="false"]')) return;
    // Title-bar double-click maximises/restores the window, never
    // fullscreen (user report 2026-12-27). With the deep
    // data-tauri-drag-region present (watch page included — the
    // watch slot is not player-mode) Tauri maximises natively, so
    // JS must not toggle again. In detached player mode shell.js
    // removes the drag region, so JS does the same toggle there.
    if (els.topbar.getAttribute('data-tauri-drag-region') === 'deep') return;
    const w = tbWindow();
    if (!w) return;
    try { await w.toggleMaximize(); await syncTbWinMax(); syncTbWinMaxSoon(); } catch { /* no window api */ }
  });
}

function saveFavs() {
  localStorage.setItem('vertex.favs', JSON.stringify([...state.favourites]));
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function asArray(v) {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') {
    for (const k of ['data', 'items', 'matches', 'events', 'highlights', 'channels', 'scores']) {
      if (Array.isArray(v[k])) return v[k];
    }
  }
  return [];
}

function fmtLatency(ms) {
  if (ms == null || !isFinite(ms)) return '';
  return ms < 1000 ? Math.round(ms) + 'ms' : (ms / 1000).toFixed(1) + 's';
}

// Short, honest reason for a failed resolve — never a URL, key or token
// (the Rust side never puts those in errors, and this strips any
// scheme-like text anyway). Shown next to "Unavailable" in the picker
// so the marking reflects the real cause, not a guess.
function shortFailReason(e) {
  let m = (e && e.message ? e.message : String(e || 'resolve failed'));
  m = m.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  if (/no stream url/i.test(m) || /no token/i.test(m) || /no stream with id/i.test(m)) return 'no stream URL in feed';
  if (/widevine/i.test(m)) return 'needs Widevine DRM';
  if (/clearkey/i.test(m)) return 'protected, no keys';
  if (/timed? ?out/i.test(m) || /abort/i.test(m)) return 'timed out';
  if (/\b451\b/.test(m)) return 'unavailable (451)';
  if (/403|forbidden/i.test(m)) return 'blocked (403)';
  if (/404|not found/i.test(m)) return 'not found (404)';
  return (m || 'resolve failed').slice(0, 60);
}

function normName(n) {
  return String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fmtTime(ev) {
  const ts = ev.start_timestamp ? ev.start_timestamp * 1000
    : ev.start_time_utc ? Date.parse(ev.start_time_utc) : NaN;
  if (!isFinite(ts)) return '—';
  return new Date(ts).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// Favourite star (AniStation ICO.star / starFill paths): outline when
// off, filled amber when on — SVG, never a text glyph.
function starSvg(fav, size) {
  const d = 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z';
  const s = size || 19;
  return fav
    ? `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`
    : `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
// Design B favourite marker: a small filled amber star next to the
// channel name, rendered only while favourited (the empty slot stays
// in the DOM so toggling paints in place, no list re-render).
function favMarkHtml(on, attr, key) {
  return `<span class="fav-mark${on ? ' on' : ''}" ${attr}="${esc(key)}"${on ? '' : ' hidden'}>`
    + (on ? starSvg(true, 13) : '') + '</span>';
}
function paintFavMark(el, on) {
  el.classList.toggle('on', on);
  el.hidden = !on;
  el.innerHTML = on ? starSvg(true, 13) : '';
}

// Play triangle for card hints — drawn SVG, never the U+25B6 glyph
// (it can present as an emoji; no-emoji rule).
const PLAY_SVG = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true" style="vertical-align:-1px"><path d="M8 5.14v13.72c0 .8.87 1.3 1.56.88l10.5-6.86a1.04 1.04 0 0 0 0-1.76L9.56 4.26A1.04 1.04 0 0 0 8 5.14z"/></svg>';

// Android v1.0.8 crest colour: stable name hash hue.
function crestHue(text) {
  let h = 0;
  const n = String(text || '?');
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360;
  return h;
}
function teamLogo(team, cls) {
  const name = (team && team.name) || '?';
  const letter = esc(name.trim().charAt(0).toUpperCase() || '?');
  const logo = team && team.logo;
  const fbStyle = ` style="background:hsl(${crestHue(name)},55%,38%)"`;
  if (logo) {
    const dim = cls === 'hero-crest' ? ' width="36" height="36"' : cls === 'mc-crest' ? ' width="28" height="28"' : '';
    return `<img class="${cls}" src="${esc(logo)}" alt=""${dim} loading="lazy" decoding="async" onerror="this.outerHTML='<span class=&quot;${cls} logo-fallback&quot;${fbStyle.replace(/"/g, '&quot;')}>${letter}</span>'">`;
  }
  return `<span class="${cls} logo-fallback"${fbStyle}>${letter}</span>`;
}

// Favourite toggle in place: flip every rendered favourite marker
// for the key, no full list re-render (which lost scroll + rebuilt
// hundreds of cards). Only the Favourites page itself re-renders,
// so the un-favourited row actually leaves that list.
// (Match cards carry no star at all since 2026-12-09 — favourite
// teams live in the kebab menu; this serves channels/highlights.)
function toggleFavourite(key) {
  const on = !state.favourites.has(key);
  if (on) state.favourites.add(key);
  else state.favourites.delete(key);
  saveFavs();
  state.favVersion++;
  document.querySelectorAll('[data-fav-mark]').forEach((s) => {
    if (s.dataset.favMark === key) paintFavMark(s, on);
  });
  scheduleNavReplace();
  if (state.tab === 'channels' && state.channelCategory === '__fav__') renderChannels();
  else if (state.tab === 'favourites') renderFavouritesPage();
}

// --- W7 features: IPTV favourites, team follow, match reminders,
// catch-up, channel zapping, highlight downloads ---------------------
// All state is localStorage (survives restart; reminders only fire
// while the app runs — there is no background service). Backend
// contracts (W4/W5): iptv_catchup_programs / iptv_resolve_catchup
// (startUtc/endUtc are unix SECONDS; the normaliser also accepts ms
// and ISO strings defensively), download_highlight /
// highlight_cached + the "highlight:progress" event {id,done,total},
// send_notification {title,body}. Archive facts on browse items are
// hasArchive / archiveDays (snake_case accepted too).

const IPTV_FAV_KEY = 'vertex.iptvFavs';
const FOLLOW_KEY = 'vertex.followedTeams';
const REMIND_KEY = 'vertex.reminders';

function loadJsonStore(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v == null ? fallback : v;
  } catch { return fallback; }
}
function saveJsonStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}
function errText(e) {
  const m = (e && e.message ? e.message : String(e || 'failed'))
    .replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  return m || 'failed';
}
// Nested interactive span inside a card/row <button> (same pattern as
// the star and the multi-view button): click + Enter/Space, never
// triggering the card's own play handler.
function nestedButton(el, onActivate) {
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  const go = (e) => { e.stopPropagation(); e.preventDefault(); onActivate(); };
  el.addEventListener('click', go);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  return el;
}
const SVG_STROKE = 'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const PLUS_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="M12 5v14M5 12h14"/></svg>`;
const CHECK_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="m4.5 12.5 5 5L19.5 7"/></svg>`;
const BELL_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;
const HISTORY_SVG = `<svg viewBox="0 0 24 24" width="17" height="17" ${SVG_STROKE}><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`;
const DOWNLOAD_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="M12 3v11m0 0 4.5-4.5M12 14 7.5 9.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`;

// --- team follow (33) -------------------------------------------------
// Followed team names persist as-is (display form); matching is by
// normalised name so feed spelling variants still match. On Home a
// followed team only breaks ties inside its league tier (round 24
// ordering); pinFollowedEvents stays exported for compatibility but
// no longer reorders the Home list.
let followedTeams = loadJsonStore(FOLLOW_KEY, []);
if (!Array.isArray(followedTeams)) followedTeams = [];
followedTeams = followedTeams.filter((t) => typeof t === 'string' && t.trim());

function isFollowedTeam(name) {
  const n = normName(name);
  return !!n && followedTeams.some((t) => normName(t) === n);
}
function eventTeamNames(ev) {
  return [(ev.team1 && ev.team1.name) || '', (ev.team2 && ev.team2.name) || ''].filter(Boolean);
}
function eventFollowed(ev) {
  return eventTeamNames(ev).some((t) => isFollowedTeam(t));
}
function pinFollowedEvents(list) {
  if (!followedTeams.length) return list;
  const pinned = [];
  const rest = [];
  list.forEach((ev) => (eventFollowed(ev) ? pinned : rest).push(ev));
  return pinned.concat(rest);
}
function toggleFollowTeam(name) {
  const team = String(name || '').trim();
  if (!team) return false;
  const on = !isFollowedTeam(team);
  followedTeams = on
    ? followedTeams.concat(team)
    : followedTeams.filter((t) => normName(t) !== normName(team));
  saveJsonStore(FOLLOW_KEY, followedTeams);
  // Followed teams' upcoming matches get reminders automatically;
  // unfollowing drops the auto ones (manual reminders stay).
  syncAutoReminders();
  if (on) checkLiveFavouriteNotifications();
  toast(on ? (state.favTeamNotify
      ? `Added ${team} to favourites — you will be notified before their matches and when they go live.`
      : `Added ${team} to favourites — match notifications are off in Settings.`)
    : `Removed ${team} from favourites.`);
  // Pinning changes row order, so Home re-renders (scroll position
  // is kept by the scroll container; expanded groups are state).
  if (!watchMounted() && state.tab === 'home' && state.loaded.home) renderEvents();
  else if (state.tab === 'favourites') renderFavouritesPage();
  return on;
}
// Design C (user pick 2026-12-09): no "+ Team" chips and no star
// on the card face — team names are plain text; adding/removing a
// favourite team lives in the card kebab menu (eventKebabItems
// below), which shows the current state in its labels.
function teamNameHtml(name, cls) {
  return `<span class="${cls}">${esc(name)}</span>`;
}

// --- match reminders (9) ----------------------------------------------
// Records: { eventId, title, kickoffUtc (ms), source: manual|follow,
// muted, firedEarly, firedKickoff }. The 30 s loop fires 5 minutes
// before kickoff; if that moment was missed (app closed) it fires
// at kickoff instead, as long as kickoff was within the last
// 10 minutes. After that the record is pruned silently. A bell
// toggled off on a followed team's match mutes the auto-reminder
// instead of deleting it, so the sync does not resurrect it.
let reminders = loadJsonStore(REMIND_KEY, []);
if (!Array.isArray(reminders)) reminders = [];
reminders = reminders.filter((r) => r && r.eventId != null && isFinite(r.kickoffUtc));
let lastReminderFired = null;

function eventKickoffMs(ev) {
  if (!ev) return NaN;
  if (ev.start_timestamp) return ev.start_timestamp * 1000;
  if (ev.start_time_utc) return Date.parse(ev.start_time_utc);
  return NaN;
}
function findReminder(eventId) {
  return reminders.find((r) => String(r.eventId) === String(eventId)) || null;
}
// The same match carries a different event id per source, so
// reminders / live notifications also dedupe on the normalized
// team pair (order-free): setting one in VertexTV and switching
// to another source must not create or fire a second one.
function matchPairKey(ev) {
  const names = eventTeamNames(ev).map(normName).filter(Boolean).sort();
  return names.length === 2 ? names.join('|') : '';
}
function reminderPairKey(rec) {
  if (!rec) return '';
  if (rec.pair) return rec.pair;
  const parts = String(rec.title || '').split(' vs ')
    .map(normName).filter(Boolean).sort();
  return parts.length === 2 ? parts.join('|') : '';
}
// Same pair + near kickoff = same match. The kickoff window
// keeps a later fixture between the same teams (or a live match
// vs tonight's rematch) from being treated as a duplicate.
const PAIR_KICKOFF_WINDOW_MS = 90 * 60000;
function findReminderByPair(pair, kickoffMs) {
  if (!pair) return null;
  return reminders.find((r) => reminderPairKey(r) === pair
    && (!isFinite(kickoffMs) || !isFinite(r.kickoffUtc)
      || Math.abs(r.kickoffUtc - kickoffMs) <= PAIR_KICKOFF_WINDOW_MS)) || null;
}
function reminderOn(eventId, ev) {
  const r = findReminder(eventId)
    || (ev ? findReminderByPair(matchPairKey(ev), eventKickoffMs(ev)) : null);
  return !!(r && !r.muted);
}
function saveReminders() { saveJsonStore(REMIND_KEY, reminders); }

function syncAutoReminders() {
  const now = Date.now();
  let changed = false;
  const byId = new Map();
  const byPair = new Map();
  ['live', 'upcoming', 'ended'].forEach((s) => {
    (state.events[s] || []).forEach((ev) => byId.set(String(ev.id), ev));
  });
  // Pair matching only against upcoming: a live/ended match
  // between the same teams must not hijack a future reminder.
  (state.events.upcoming || []).forEach((ev) => {
    const pair = matchPairKey(ev);
    if (pair && !byPair.has(pair)) byPair.set(pair, ev);
  });
  // Refresh known records from the feed (rescheduled kickoff moves
  // the reminder and re-arms it; a manual reminder is never dropped
  // just because its team was unfollowed).
  reminders = reminders.filter((r) => {
    let ev = byId.get(String(r.eventId));
    if (!ev) {
      const pairEv = byPair.get(reminderPairKey(r));
      const pairKickoff = pairEv ? eventKickoffMs(pairEv) : NaN;
      if (pairEv && (!isFinite(pairKickoff) || !isFinite(r.kickoffUtc)
          || Math.abs(pairKickoff - r.kickoffUtc) <= PAIR_KICKOFF_WINDOW_MS)) {
        ev = pairEv;
      }
    }
    if (!ev) return true;
    // Same match under the other source's id: rekey to this feed
    // so refresh / unfollow-drop keep working after a switch.
    if (String(r.eventId) !== String(ev.id)) {
      r.eventId = String(ev.id);
      r.pair = matchPairKey(ev);
      changed = true;
    }
    const kickoff = eventKickoffMs(ev);
    if (isFinite(kickoff) && Math.abs(kickoff - r.kickoffUtc) > 60000) {
      r.kickoffUtc = kickoff;
      r.firedEarly = false;
      r.firedKickoff = false;
      changed = true;
    }
    const title = eventTitleSub(ev).title;
    if (title && title !== r.title) { r.title = title; changed = true; }
    if (r.source === 'follow' && !r.muted && !eventFollowed(ev)) {
      changed = true;
      return false;
    }
    return true;
  });
  (state.events.upcoming || []).forEach((ev) => {
    if (!eventFollowed(ev)) return;
    const kickoff = eventKickoffMs(ev);
    if (!isFinite(kickoff) || kickoff < now - 10 * 60000) return;
    if (findReminder(ev.id) || findReminderByPair(matchPairKey(ev), kickoff)) return; // manual, auto or muted, either source: respect it
    reminders.push({
      eventId: String(ev.id), title: eventTitleSub(ev).title,
      pair: matchPairKey(ev),
      kickoffUtc: kickoff, source: 'follow',
      muted: false, firedEarly: false, firedKickoff: false,
    });
    changed = true;
  });
  if (changed) saveReminders();
  checkLiveFavouriteNotifications(now);
  return changed;
}

function reminderAction(rec, nowMs) {
  if (!rec || !isFinite(rec.kickoffUtc)) return 'prune';
  if (nowMs > rec.kickoffUtc + 10 * 60000) return 'prune';
  if (rec.muted) return null;
  if (!rec.firedEarly && nowMs >= rec.kickoffUtc - 5 * 60000 && nowMs < rec.kickoffUtc) return 'early';
  if (!rec.firedEarly && !rec.firedKickoff
      && nowMs >= rec.kickoffUtc && nowMs <= rec.kickoffUtc + 10 * 60000) return 'kickoff';
  return null;
}

function checkReminders(nowMs) {
  const now = nowMs == null ? Date.now() : nowMs;
  let changed = false;
  const fired = [];
  const firedPairs = new Set();
  reminders = reminders.filter((r) => {
    const action = reminderAction(r, now);
    if (action === 'prune') { changed = true; return false; }
    // Favourite-team notifications off in Settings: follow-source
    // reminders stay silent (record kept, so turning it back on
    // before kickoff still fires). Manual reminders always fire.
    if (action && r.source === 'follow' && !state.favTeamNotify) return true;
    if (action === 'early' || action === 'kickoff') {
      const pair = reminderPairKey(r);
      // Duplicate record for the same match (other source's id):
      // mark it fired silently instead of notifying twice.
      const dupe = pair && (firedPairs.has(pair)
        || reminders.some((o) => o !== r && reminderPairKey(o) === pair
          && Math.abs((o.kickoffUtc || 0) - r.kickoffUtc) <= PAIR_KICKOFF_WINDOW_MS
          && (action === 'early' ? o.firedEarly : o.firedKickoff)));
      if (action === 'early') r.firedEarly = true;
      else r.firedKickoff = true;
      changed = true;
      if (dupe) return true;
      if (pair) firedPairs.add(pair);
      const mins = Math.max(1, Math.round((r.kickoffUtc - now) / 60000));
      const body = action === 'early'
        ? `${r.title} starts in ${mins} minute${mins === 1 ? '' : 's'}.`
        : `${r.title} is starting now.`;
      lastReminderFired = { eventId: r.eventId, title: r.title, body, action, at: now };
      fired.push(lastReminderFired);
      toast(body);
      // Native notification is best-effort: the in-app toast above
      // is the guarantee while the app runs.
      invoke('send_notification', {
        title: r.source === 'follow' ? 'Favourite team match' : 'Match reminder', body,
      }).catch(() => {});
    }
    return true;
  });
  if (changed) saveReminders();
  return fired;
}

function paintReminderButtons(eventId, on) {
  document.querySelectorAll('[data-remind]').forEach((b) => {
    if (b.dataset.remind === String(eventId)) {
      b.classList.toggle('on', on);
      b.title = on ? 'Reminder on — tap to turn off' : 'Remind me before kickoff';
      b.setAttribute('aria-pressed', String(on));
    }
  });
}

function toggleReminder(ev) {
  const kickoff = eventKickoffMs(ev);
  if (!isFinite(kickoff)) { toast('This match has no kickoff time to remind about.'); return false; }
  const existing = findReminder(ev.id) || findReminderByPair(matchPairKey(ev), kickoff);
  let on;
  if (existing && !existing.muted) {
    if (existing.source === 'follow' && eventFollowed(ev)) {
      existing.muted = true; // bell off wins over the auto-reminder
    } else {
      reminders = reminders.filter((r) => r !== existing);
    }
    on = false;
  } else if (existing) {
    existing.muted = false;
    existing.source = 'manual';
    existing.eventId = String(ev.id);
    existing.pair = matchPairKey(ev);
    existing.kickoffUtc = kickoff;
    existing.title = eventTitleSub(ev).title;
    on = true;
  } else {
    reminders.push({
      eventId: String(ev.id), title: eventTitleSub(ev).title,
      pair: matchPairKey(ev),
      kickoffUtc: kickoff, source: 'manual',
      muted: false, firedEarly: false, firedKickoff: false,
    });
    on = true;
  }
  saveReminders();
  paintReminderButtons(ev.id, on);
  toast(on ? 'Reminder set — 5 minutes before kickoff, while VertexTV is running.'
    : 'Reminder off.');
  if (on) checkReminders(); // kickoff already inside the window: fire now
  return on;
}


// --- favourite-team goes-live notifications ---------------------------
// When a favourite team's match appears in the live list, notify
// once per match (persisted, so a restart never repeats it):
// in-app toast + native Windows toast via send_notification
// (tauri-plugin-notification in the Rust shell). Runs on every
// feed load (syncAutoReminders) and when a team is favourited.
// Skipped when the kickoff reminder already fired for the match
// ("starting now" + "live now" seconds apart would be a duplicate),
// when notifications are off in Settings, and for stale live
// entries whose kickoff was over 4 hours ago. Honest limit: only
// while VertexTV is running — there is no background service.
const FAV_LIVE_KEY = 'vertex.favLiveNotified';
let favLiveNotified = loadJsonStore(FAV_LIVE_KEY, {});
if (!favLiveNotified || typeof favLiveNotified !== 'object' || Array.isArray(favLiveNotified)) {
  favLiveNotified = {};
}
function checkLiveFavouriteNotifications(nowMs) {
  const now = nowMs == null ? Date.now() : nowMs;
  let changed = false;
  // Prune entries older than a day so the store stays tiny.
  Object.keys(favLiveNotified).forEach((id) => {
    if (!isFinite(favLiveNotified[id]) || now - favLiveNotified[id] > 24 * 3600000) {
      delete favLiveNotified[id]; changed = true;
    }
  });
  const fired = [];
  if (state.favTeamNotify && followedTeams.length) {
    (state.events.live || []).forEach((ev) => {
      if (!eventFollowed(ev)) return;
      const id = String(ev.id);
      const pair = matchPairKey(ev);
      const pairKey = pair ? 'pair:' + pair : '';
      const kickoff = eventKickoffMs(ev);
      if (favLiveNotified[id]
          || (pairKey && favLiveNotified[pairKey]
            && now - favLiveNotified[pairKey] < 4 * 3600000)) return;
      if (isFinite(kickoff) && now - kickoff > 4 * 3600000) return;
      favLiveNotified[id] = now; changed = true;
      if (pairKey) favLiveNotified[pairKey] = now;
      const rec = findReminder(ev.id) || findReminderByPair(pair, kickoff);
      if (rec && rec.firedKickoff) return; // already told at kickoff
      const body = `${eventTitleSub(ev).title} is live now.`;
      lastReminderFired = { eventId: id, title: eventTitleSub(ev).title, body, action: 'live', at: now };
      fired.push(lastReminderFired);
      toast(body);
      invoke('send_notification', { title: 'Favourite team match', body }).catch(() => {});
    });
  }
  if (changed) saveJsonStore(FAV_LIVE_KEY, favLiveNotified);
  return fired;
}

// The loop + one immediate pass (restart inside the fire window
// still reminds). Honest limit: only while the app runs.
setInterval(() => checkReminders(), 30000);
checkReminders();

// Auto-refresh (parity with Android): every 90 s, while the window is
// visible and the player is not fullscreen, quietly revalidate the
// current source's matches + channels and the IPTV playlist list.
// The watch page slot refreshes too (schedule + meta score/clock
// repaint; playback and scroll are never touched).
// Stale content stays on screen during/after a failed refresh
// (loaders keep cached lists; quiet mode suppresses the toast so a
// dead network does not nag every 90 s). IPTV forms are never
// repainted over — loadIptvPlaylists only repaints the list surface.
setInterval(() => {
  const P = playerApi();
  if (document.hidden || document.fullscreenElement || (P && P._fsOn)) return;
  if (state.loaded.home) loadEvents(true, true);
  if (watchSession.play && (watchSession.mounted || isMiniOpen())) {
    // Captured source may differ from the browsing source: its
    // schedule refreshes watch-locally, home state untouched.
    if (watchSource() !== state.source) ensureWatchScheduleEvents(true);
    refreshWatchScores();
  }
  if (state.loaded.channels) loadChannels(true, true);
  if (state.loaded.highlights) loadHighlights(true, true);
  if (state.tab === 'scores') loadScores(true);
  if (state.loaded.iptv && state.tab === 'iptv'
      && (state.iptv.sub === 'list' || state.iptv.sub === 'browse')) {
    loadIptvPlaylists();
  }
}, 90000);

// --- IPTV channel favourites (6) --------------------------------------
// Keyed playlistId + itemId with a name/group/logo/archive snapshot,
// so a favourite survives a catalog refresh (and even the channel
// leaving the catalog: the snapshot still plays by itemId). The
// browse surface is a "Favourites" pseudo-group at the top of the
// live list; global search lists them too. Star toggles paint in
// place — a re-render happens only when the pseudo-group itself
// appears/disappears or the open group is Favourites.
let iptvFavs = loadJsonStore(IPTV_FAV_KEY, {});
if (!iptvFavs || typeof iptvFavs !== 'object' || Array.isArray(iptvFavs)) iptvFavs = {};

function iptvFavKey(playlistId, itemId) {
  return String(playlistId) + '' + String(itemId);
}
function isIptvFav(playlistId, itemId) {
  return !!iptvFavs[iptvFavKey(playlistId, itemId)];
}
function iptvFavList(playlistId) {
  return Object.values(iptvFavs)
    .filter((f) => f && (playlistId == null || String(f.playlistId) === String(playlistId)))
    .sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
}
function hasArchive(item) {
  return !!(item && (item.hasArchive === true || item.has_archive === true
    || Number(item.archiveDays || item.archive_days || 0) > 0));
}
function archiveDaysOf(item) {
  return Number((item && (item.archiveDays != null ? item.archiveDays : item.archive_days)) || 0) || 0;
}
function iptvFavSnapshot(item, playlistId, playlistTitle, addedAt) {
  return {
    playlistId: String(playlistId),
    itemId: String(item.id),
    name: item.name || 'Channel',
    group: item.group || '',
    logo: item.logo || '',
    hasArchive: hasArchive(item),
    archiveDays: archiveDaysOf(item),
    playlistTitle: playlistTitle || '',
    addedAt: addedAt || Date.now(),
  };
}
// A favourite as a playable browse item (snapshot form).
function iptvFavItem(fav) {
  return {
    id: fav.itemId, name: fav.name, group: fav.group, logo: fav.logo,
    kind: 'live', hasArchive: !!fav.hasArchive, archiveDays: fav.archiveDays || 0,
  };
}
// Keep the snapshot current when the catalog still carries the
// channel (renamed/regrouped channels update their favourite).
function refreshIptvFavSnapshot(item, playlistId, playlistTitle) {
  const key = iptvFavKey(playlistId, item.id);
  const fav = iptvFavs[key];
  if (!fav) return;
  const next = iptvFavSnapshot(item, playlistId, playlistTitle || fav.playlistTitle, fav.addedAt);
  if (JSON.stringify(next) !== JSON.stringify(fav)) {
    iptvFavs[key] = next;
    saveJsonStore(IPTV_FAV_KEY, iptvFavs);
  }
}
function paintIptvStars(playlistId, itemId, on) {
  const key = iptvFavKey(playlistId, itemId);
  document.querySelectorAll('[data-iptv-star]').forEach((s) => {
    if (s.dataset.iptvStar === key) {
      s.classList.toggle('fav', on);
      s.innerHTML = starSvg(on);
      s.title = on ? 'Remove from favourites' : 'Add to favourites';
      s.setAttribute('aria-pressed', String(on));
    }
  });
  document.querySelectorAll('[data-iptv-fav-mark]').forEach((s) => {
    if (s.dataset.iptvFavMark === key) paintFavMark(s, on);
  });
}
function toggleIptvFav(item, playlistId, playlistTitle) {
  const key = iptvFavKey(playlistId, item.id);
  const before = iptvFavList(playlistId).length;
  const on = !iptvFavs[key];
  if (on) iptvFavs[key] = iptvFavSnapshot(item, playlistId, playlistTitle);
  else delete iptvFavs[key];
  saveJsonStore(IPTV_FAV_KEY, iptvFavs);
  paintIptvStars(playlistId, item.id, on);
  const after = iptvFavList(playlistId).length;
  // Structural changes only: the Favourites pseudo-group appearing
  // (0 -> 1) or disappearing (1 -> 0), or a row leaving the open
  // Favourites group. Scroll is preserved across that one render.
  const browse = state.iptv.browse;
  if (state.tab === 'iptv' && browse && String(browse.playlist.id) === String(playlistId)
      && state.iptv.kind === 'live'
      && (state.iptv.openGroup === '__fav__' || (before === 0) !== (after === 0))) {
    const scroll = els.mainScroll ? els.mainScroll.scrollTop : 0;
    renderIptvBrowse();
    if (els.mainScroll) els.mainScroll.scrollTop = scroll;
  }
  if (state.tab === 'favourites') renderFavouritesPage();
  return on;
}

// --- custom playlists (league lists) -----------------------------------
// The user's own named playlists (La Liga, UCL, Premier League…)
// built from individual channels picked anywhere channels appear:
// VertexTV Channels cards, IPTV live rows, Favourites and global
// search. Same persistence pattern as IPTV favourites: localStorage
// snapshots (vertex.customPlaylists), so a list survives restarts,
// catalog refreshes and the channel leaving its source list. Only
// identity + display fields are stored — never a stream URL or key:
// VertexTV entries re-resolve by channel id at play time (live feed
// object when loaded, so multi-server failover still applies), IPTV
// entries keep their source playlist id + item id and resolve
// through iptv_resolve_channel exactly like a favourite. If the
// source playlist was deleted the entry is marked unavailable
// honestly instead of pretending the snapshot can play. The same
// channel may sit in several custom playlists; duplicates inside
// one are refused with a toast. Order is the user's (up/down
// reorder), and zapping walks the list in that order.

const CUSTOM_PL_KEY = 'vertex.customPlaylists';
const CUSTOM_NAME_MAX = 60;
const LIST_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>`;
const LIST_PLUS_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="M11 6h10M11 12h10M11 18h6"/><path d="M3.5 6h.01M3.5 12h.01"/><path d="M5 15.5v5M2.5 18h5"/></svg>`;
const CHEV_UP_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="m6 15 6-6 6 6"/></svg>`;
const CHEV_DOWN_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="m6 9 6 6 6-6"/></svg>`;
const TRASH_SVG = `<svg viewBox="0 0 24 24" ${SVG_STROKE}><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7"/></svg>`;
const PENCIL_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';

function cleanCustomStr(v, max) {
  return typeof v === 'string' ? v.slice(0, max || 300) : '';
}
// Whitelist rebuild: anything else on the raw object (a stream URL,
// a streams array, a token) is dropped, never persisted.
function normalizeCustomEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const addedAt = Number(raw.addedAt) > 0 ? Number(raw.addedAt) : 0;
  if (raw.source === 'krira') {
    const channelId = raw.channelId != null ? String(raw.channelId) : '';
    if (!channelId || /^(?!crexify:|maxliv:|playz:|meda:|livxow:)[a-z]+:/i.test(channelId)) return null;
    return {
      key: 'krira:' + channelId, source: 'krira', channelId,
      // Which feed source the channel belongs to, so a channel in
      // a league list still resolves (and pings) against its own
      // source after switching back.
      feedSource: ['crexify', 'maxliv', 'playz', 'meda', 'livxow'].includes(raw.feedSource) ? raw.feedSource : 'crexify',
      name: cleanCustomStr(raw.name, 200) || 'Channel',
      category: cleanCustomStr(raw.category, 120),
      logo: cleanCustomStr(raw.logo, 2000),
      addedAt,
    };
  }
  if (raw.source === 'iptv') {
    const playlistId = raw.playlistId != null ? String(raw.playlistId) : '';
    const itemId = raw.itemId != null ? String(raw.itemId) : '';
    if (!playlistId || !itemId) return null;
    return {
      key: 'iptv:' + playlistId + '\u0001' + itemId, source: 'iptv',
      playlistId, itemId,
      playlistTitle: cleanCustomStr(raw.playlistTitle, 200),
      name: cleanCustomStr(raw.name, 200) || 'Channel',
      group: cleanCustomStr(raw.group, 120),
      logo: cleanCustomStr(raw.logo, 2000),
      hasArchive: raw.hasArchive === true,
      archiveDays: Number(raw.archiveDays) > 0 ? Number(raw.archiveDays) : 0,
      addedAt,
    };
  }
  return null;
}
function normalizeCustomPlaylists(raw) {
  const list = Array.isArray(raw) ? raw
    : (raw && Array.isArray(raw.playlists) ? raw.playlists : []);
  const seenIds = new Set();
  const playlists = [];
  list.forEach((pl) => {
    if (!pl || typeof pl !== 'object') return;
    const id = pl.id != null ? String(pl.id) : '';
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    const seenKeys = new Set();
    const items = [];
    (Array.isArray(pl.items) ? pl.items : []).forEach((rawEntry) => {
      const entry = normalizeCustomEntry(rawEntry);
      if (!entry || seenKeys.has(entry.key)) return;
      seenKeys.add(entry.key);
      items.push(entry);
    });
    playlists.push({
      id,
      name: cleanCustomStr(pl.name, CUSTOM_NAME_MAX).trim() || 'Custom playlist',
      createdAt: Number(pl.createdAt) > 0 ? Number(pl.createdAt) : 0,
      updatedAt: Number(pl.updatedAt) > 0 ? Number(pl.updatedAt) : 0,
      items,
    });
  });
  return { version: 1, playlists };
}
let customStore = normalizeCustomPlaylists(loadJsonStore(CUSTOM_PL_KEY, null));
function customPlaylists() { return customStore.playlists; }
function saveCustomPlaylists() { saveJsonStore(CUSTOM_PL_KEY, customStore); }
function findCustomPlaylist(id) {
  return customStore.playlists.find((pl) => String(pl.id) === String(id)) || null;
}
function customNameError(name, exceptId) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return 'Enter a playlist name.';
  if (trimmed.length > CUSTOM_NAME_MAX) {
    return `Playlist names can be up to ${CUSTOM_NAME_MAX} characters.`;
  }
  const dupe = customStore.playlists.some((pl) =>
    String(pl.id) !== String(exceptId || '')
    && pl.name.trim().toLowerCase() === trimmed.toLowerCase());
  return dupe ? `A custom playlist named “${trimmed}” already exists.` : null;
}
function createCustomPlaylist(name, opts) {
  const error = customNameError(name, null);
  if (error) return { ok: false, error };
  const now = Date.now();
  const playlist = {
    id: (opts && opts.id) || ('cp-' + now.toString(36) + '-'
      + Math.random().toString(36).slice(2, 8)),
    name: String(name).trim(),
    createdAt: now, updatedAt: now, items: [],
  };
  customStore.playlists.push(playlist);
  saveCustomPlaylists();
  return { ok: true, playlist };
}
function renameCustomPlaylist(id, name) {
  const playlist = findCustomPlaylist(id);
  if (!playlist) return { ok: false, error: 'That playlist no longer exists.' };
  const error = customNameError(name, id);
  if (error) return { ok: false, error };
  playlist.name = String(name).trim();
  playlist.updatedAt = Date.now();
  saveCustomPlaylists();
  return { ok: true, playlist };
}
function deleteCustomPlaylist(id) {
  const before = customStore.playlists.length;
  customStore.playlists = customStore.playlists
    .filter((pl) => String(pl.id) !== String(id));
  if (customStore.playlists.length === before) return false;
  saveCustomPlaylists();
  return true;
}
function customEntryForVertexTV(ch) {
  if (!ch) return null;
  return normalizeCustomEntry({
    source: 'krira', feedSource: state.source,
    channelId: ch.id != null ? ch.id : ch.name,
    name: ch.name, category: ch.category, logo: ch.logo,
  });
}
function customEntryForIptv(item, playlistId, playlistTitle) {
  if (!item) return null;
  return normalizeCustomEntry({
    source: 'iptv', playlistId, itemId: item.id,
    playlistTitle: playlistTitle || '',
    name: item.name, group: item.group, logo: item.logo,
    hasArchive: hasArchive(item), archiveDays: archiveDaysOf(item),
  });
}
function customPlaylistContains(playlist, key) {
  return !!(playlist && playlist.items.some((e) => e.key === key));
}
function customPlaylistsContaining(key) {
  return customStore.playlists.filter((pl) => customPlaylistContains(pl, key));
}
function addChannelToCustomPlaylist(id, rawEntry) {
  const playlist = findCustomPlaylist(id);
  if (!playlist) return { ok: false, error: 'That playlist no longer exists.' };
  const entry = normalizeCustomEntry(rawEntry);
  if (!entry) return { ok: false, error: 'This channel cannot be added to a playlist.' };
  if (customPlaylistContains(playlist, entry.key)) {
    return {
      ok: false, duplicate: true,
      error: `${entry.name} is already in ${playlist.name}.`,
    };
  }
  entry.addedAt = Date.now();
  playlist.items.push(entry);
  playlist.updatedAt = Date.now();
  saveCustomPlaylists();
  return { ok: true, playlist, entry };
}
function removeChannelFromCustomPlaylist(id, key) {
  const playlist = findCustomPlaylist(id);
  if (!playlist) return false;
  const before = playlist.items.length;
  playlist.items = playlist.items.filter((e) => e.key !== key);
  if (playlist.items.length === before) return false;
  playlist.updatedAt = Date.now();
  saveCustomPlaylists();
  return true;
}
// Reorder by one step (dir -1/+1) — the reliable control on a
// desktop list; returns the new index, or -1 when nothing moved.
function moveCustomChannel(id, key, dir) {
  const playlist = findCustomPlaylist(id);
  if (!playlist) return -1;
  const at = playlist.items.findIndex((e) => e.key === key);
  const to = at + (dir < 0 ? -1 : 1);
  if (at < 0 || to < 0 || to >= playlist.items.length) return -1;
  const [entry] = playlist.items.splice(at, 1);
  playlist.items.splice(to, 0, entry);
  playlist.updatedAt = Date.now();
  saveCustomPlaylists();
  return to;
}
function reorderCustomChannel(id, key, toIndex) {
  const playlist = findCustomPlaylist(id);
  if (!playlist) return -1;
  const at = playlist.items.findIndex((e) => e.key === key);
  if (at < 0) return -1;
  const to = Math.max(0, Math.min(playlist.items.length - 1, Math.floor(toIndex)));
  if (to === at) return at;
  const [entry] = playlist.items.splice(at, 1);
  playlist.items.splice(to, 0, entry);
  playlist.updatedAt = Date.now();
  saveCustomPlaylists();
  return to;
}
// Keep snapshots current when a source list still carries the
// channel (renamed/regrouped channels update their league lists,
// same as IPTV favourites). Display fields only — identity and
// position never move.
function refreshCustomSnapshot(rawEntry) {
  const fresh = normalizeCustomEntry(rawEntry);
  if (!fresh) return;
  let changed = false;
  customStore.playlists.forEach((pl) => {
    pl.items.forEach((entry) => {
      if (entry.key !== fresh.key) return;
      const next = { ...fresh, addedAt: entry.addedAt };
      if (JSON.stringify(next) !== JSON.stringify(entry)) {
        Object.assign(entry, next);
        changed = true;
      }
    });
  });
  if (changed) saveCustomPlaylists();
}
// One Set of every custom-entry key, built once per grid render:
// per card this replaces a scan of every playlist's items (400 cards
// x playlists x items) with one Set lookup. null = no custom entries
// at all, so callers skip the refresh entirely. Callers that pass no
// snapshot (undefined) keep the old scan behaviour.
function customKeyIndexSnapshot() {
  let set = null;
  customStore.playlists.forEach((pl) => {
    pl.items.forEach((entry) => {
      if (!set) set = new Set();
      set.add(entry.key);
    });
  });
  return set;
}
function refreshCustomFromVertexTV(ch, keySet) {
  if (keySet === null) return;
  if (keySet && !keySet.has('krira:' + String(ch.id != null ? ch.id : ch.name))) return;
  const entry = customEntryForVertexTV(ch);
  if (entry && (keySet || customPlaylistsContaining(entry.key).length)) {
    refreshCustomSnapshot(entry);
  }
}
function refreshCustomFromIptv(item, playlistId, playlistTitle, keySet) {
  if (keySet === null) return;
  if (keySet && !keySet.has('iptv:' + String(playlistId) + '\u0001' + String(item.id))) return;
  const entry = customEntryForIptv(item, playlistId, playlistTitle);
  if (entry && (keySet || customPlaylistsContaining(entry.key).length)) {
    refreshCustomSnapshot(entry);
  }
}
function liveVertexTVChannel(entry) {
  // state.channels is the CURRENT source's list: a custom entry
  // from the other source must never match a same-id channel here
  // (it resolves against its own feedSource instead).
  if ((entry.feedSource || 'crexify') !== state.source) return null;
  return state.channels.find((ch) =>
    String(ch.id != null ? ch.id : ch.name) === String(entry.channelId)) || null;
}
// Known-missing source: the IPTV playlist list has loaded and the
// entry's source is not in it (deleted). Unknown (not loaded yet)
// is not missing — resolve gets its honest chance.
function customSourceMissing(entry) {
  return entry.source === 'iptv' && state.loaded.iptv
    && !state.iptv.playlists.some((pl) => String(pl.id) === String(entry.playlistId));
}
function customEntryUnavailableReason(entry) {
  if (customSourceMissing(entry)) {
    return `${entry.name} cannot play — its source playlist`
      + `${entry.playlistTitle ? ` (${entry.playlistTitle})` : ''} was removed.`
      + ' Remove it here, or re-add the source playlist and add the channel again.';
  }
  if (entry.source === 'krira' && (entry.feedSource || 'crexify') === state.source
      && state.loaded.channels && !liveVertexTVChannel(entry)) {
    return `${entry.name} cannot play — it is no longer listed in Channels.`;
  }
  return null;
}
function customEntrySourceLine(entry) {
  if (entry.source === 'krira') {
    const where = entry.feedSource && entry.feedSource !== 'crexify'
      ? sourceName(entry.feedSource) + ' channels' : 'Channels';
    return [where, entry.category].filter(Boolean).join(' · ');
  }
  return [entry.playlistTitle || 'IPTV', entry.group].filter(Boolean).join(' · ');
}
// A custom entry as a player build ({descriptor, afterOpen}), or
// null when honestly unplayable right now. VertexTV re-resolves by
// channel id: the live feed object when loaded (full server list +
// failover), otherwise a resolve that loads the feed first and
// falls back to resolve_channel by id. IPTV resolves by source
// playlist id + item id, like a favourite snapshot.
function customPlayBuilt(entry, playlistName) {
  if (customEntryUnavailableReason(entry)) return null;
  if (entry.source === 'krira') {
    const live = liveVertexTVChannel(entry);
    if (live) {
      const built = channelPlayDescriptor(live);
      if (!built) return null;
      built.descriptor.sub = [playlistName, live.category || entry.category]
        .filter(Boolean).join(' · ');
      return built;
    }
    return {
      descriptor: {
        title: entry.name,
        sub: [playlistName, entry.category].filter(Boolean).join(' · '),
        isLive: true,
        streams: [{
          label: entry.name, available: true, health: 'unknown', latencyMs: null, pingMs: null, resolveMs: null, _resolveP: null,
          resolve: async () => {
            // Resolve against the source the channel came from,
            // even if the switch has moved since it was queued.
            const src = entry.feedSource || 'crexify';
            if (src === state.source) {
              try { await loadChannels(false); } catch { /* direct resolve below */ }
              const nowLive = liveVertexTVChannel(entry);
              if (nowLive) {
                const built = channelPlayDescriptor(nowLive);
                const opt = built && built.descriptor.streams[built.descriptor.index || 0];
                if (opt) { if (!opt._resolveP) opt._resolveP = opt.resolve(); return opt._resolveP; }
              }
              if (state.loaded.channels) {
                throw new Error('channel no longer listed in Channels');
              }
            }
            return invoke('resolve_channel', {
              channelId: entry.channelId, streamIndex: 0, source: src,
            });
          },
        }],
        index: 0, reconnect: true, key: 'ch:' + entry.channelId,
        watch: {
          kind: 'channel', source: entry.feedSource || 'crexify',
          channel: {
            id: entry.channelId, name: entry.name,
            category: entry.category || '', logo: entry.logo || '',
          },
        },
      },
      afterOpen: null,
    };
  }
  const descriptor = iptvPlayDescriptor(
    iptvFavItem(entry), 'live', entry.playlistTitle || 'IPTV', entry.playlistId);
  descriptor.sub = [playlistName, entry.group || entry.playlistTitle]
    .filter(Boolean).join(' · ');
  return { descriptor, afterOpen: null };
}
// A custom entry as a multi-view queue item: same resolve the play
// path uses (live VertexTV object / source playlist), never a stored URL.
function customMultiViewItem(entry) {
  // Servers/key for the tile chips + picker Added marks; built
  // fresh here for the chip list, while resolve rebuilds at play
  // time (the live object may have moved since queueing).
  let servers = [];
  let serverIndex = 0;
  let key = null;
  try {
    const built = customPlayBuilt(entry, null);
    if (built) {
      servers = built.descriptor.streams || [];
      serverIndex = built.descriptor.index || 0;
      key = built.descriptor.key || null;
    }
  } catch { /* resolve below reports the real failure */ }
  const item = {
    title: entry.name || 'Channel',
    sub: customEntrySourceLine(entry),
    key, servers, serverIndex, isLive: true,
    resolve: async () => {
      const built = customPlayBuilt(entry, null);
      const opt = built && built.descriptor.streams[built.descriptor.index || 0];
      if (!opt) throw new Error('This channel cannot play right now.');
      item.servers = built.descriptor.streams || item.servers;
      item.serverIndex = built.descriptor.index || 0;
      if (built.descriptor.key) item.key = built.descriptor.key;
      if (!opt._resolved && !opt._resolveP) opt._resolveP = opt.resolve();
      return opt._resolved || opt._resolveP;
    },
  };
  return item;
}
function customZapContext(playlist, index) {
  return {
    index,
    items: playlist.items.map((entry) => {
      let built = null;
      return {
        title: entry.name,
        makePlay: () => {
          built = customPlayBuilt(entry, playlist.name);
          return built ? built.descriptor : null;
        },
        afterOpen: () => { if (built && built.afterOpen) built.afterOpen(); },
      };
    }),
  };
}
function playCustomEntry(playlist, entry, index) {
  const reason = customEntryUnavailableReason(entry);
  if (reason) { toast(reason); return false; }
  const built = customPlayBuilt(entry, playlist.name);
  if (!built) {
    toast(`${entry.name} has no playable stream right now.`);
    return false;
  }
  playDescriptor(built.descriptor, {
    zap: customZapContext(playlist, index),
    afterOpen: built.afterOpen,
  });
  return true;
}
// After any custom mutation: refresh the IPTV list section + status
// line behind whatever surface made the change (cheap, local only —
// never the preset-restore invoke renderIptvList would fire).
function afterCustomMutation() {
  renderCustomList();
  if (els.iptvStatus) els.iptvStatus.textContent = iptvStatusLine();
}

// --- add-to-playlist picker ---------------------------------------------
// One modal for every surface: the custom playlists (count, Added
// state), plus an inline New playlist row that creates and adds in
// one step. Same floating-card pattern as catch-up.
let plPickerEl = null;
let plPickerBodyEl = null;
let plPickerSubEl = null;
let plPickerEntry = null;
function isCustomPickerOpen() {
  return !!(plPickerEl && !plPickerEl.classList.contains('hidden'));
}
function closeCustomPicker() {
  if (plPickerEl) plPickerEl.classList.add('hidden');
  plPickerEntry = null;
}
function ensureCustomPicker() {
  if (plPickerEl) return plPickerEl;
  const backdrop = document.createElement('div');
  backdrop.className = 'pl-picker-backdrop modal-backdrop hidden';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Add to playlist');
  const panel = document.createElement('div');
  panel.className = 'pl-picker modal';
  const head = document.createElement('div');
  head.className = 'pl-picker-head';
  const title = document.createElement('div');
  title.className = 'pl-picker-title m-title';
  title.textContent = 'Add to playlist';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'remind-btn';
  closeBtn.title = 'Close';
  closeBtn.setAttribute('aria-label', 'Close add to playlist');
  closeBtn.innerHTML = CLEAR_ICO_SVG;
  closeBtn.addEventListener('click', closeCustomPicker);
  head.appendChild(title);
  head.appendChild(closeBtn);
  plPickerSubEl = document.createElement('p');
  plPickerSubEl.className = 'pl-picker-sub m-sub';
  plPickerBodyEl = document.createElement('div');
  panel.appendChild(head);
  panel.appendChild(plPickerSubEl);
  panel.appendChild(plPickerBodyEl);
  backdrop.appendChild(panel);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeCustomPicker();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isCustomPickerOpen()) {
      e.stopPropagation();
      e.preventDefault();
      closeCustomPicker();
    }
  }, true);
  document.body.appendChild(backdrop);
  plPickerEl = backdrop;
  return backdrop;
}
function renderCustomPicker() {
  const entry = plPickerEntry;
  if (!entry || !plPickerBodyEl) return;
  plPickerSubEl.textContent = `${entry.name} · ${customEntrySourceLine(entry)}`;
  plPickerBodyEl.innerHTML = '';
  const frag = document.createDocumentFragment();
  const list = customPlaylists();
  if (!list.length) {
    const note = document.createElement('p');
    note.className = 'pl-picker-sub';
    note.textContent = 'No custom playlists yet. Create your first league list below — '
      + 'for example La Liga, UCL or Premier League.';
    frag.appendChild(note);
  }
  list.forEach((pl) => {
    const added = customPlaylistContains(pl, entry.key);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'pl-picker-row';
    row.setAttribute('aria-label', added
      ? `${entry.name} is already in ${pl.name}`
      : `Add ${entry.name} to ${pl.name}`);
    row.innerHTML = `<span class="custom-row-ico" aria-hidden="true">${LIST_SVG}</span>`
      + `<span class="pl-picker-name">${esc(pl.name)}</span>`
      + `<span class="pl-picker-count">${pl.items.length} channel${pl.items.length === 1 ? '' : 's'}</span>`
      + (added
        ? `<span class="pl-picker-added">${CHECK_SVG}Added</span>`
        : `<span class="pl-picker-added">${PLUS_SVG}Add</span>`);
    row.addEventListener('click', () => {
      const res = addChannelToCustomPlaylist(pl.id, entry);
      if (!res.ok) {
        // Duplicate: honest feedback, picker stays open so another
        // league can still be picked.
        toast(res.error);
        return;
      }
      toast(`Added ${entry.name} to ${pl.name}.`);
      closeCustomPicker();
      afterCustomMutation();
    });
    frag.appendChild(row);
  });
  const newRow = document.createElement('div');
  newRow.className = 'pl-picker-new';
  const input = document.createElement('input');
  input.className = 'iptv-input';
  input.type = 'text';
  input.placeholder = 'New playlist, e.g. La Liga';
  input.maxLength = CUSTOM_NAME_MAX;
  input.setAttribute('aria-label', 'New custom playlist name');
  const createBtn = document.createElement('button');
  createBtn.type = 'button';
  createBtn.className = 'btn primary';
  createBtn.textContent = 'Create & add';
  const error = document.createElement('p');
  error.className = 'pl-picker-error hidden';
  const create = () => {
    const made = createCustomPlaylist(input.value);
    if (!made.ok) {
      error.textContent = made.error;
      error.classList.remove('hidden');
      input.focus();
      return;
    }
    const res = addChannelToCustomPlaylist(made.playlist.id, entry);
    toast(res.ok
      ? `Created ${made.playlist.name} and added ${entry.name}.`
      : res.error);
    closeCustomPicker();
    afterCustomMutation();
  };
  createBtn.addEventListener('click', create);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); create(); }
  });
  newRow.appendChild(input);
  newRow.appendChild(createBtn);
  frag.appendChild(newRow);
  frag.appendChild(error);
  plPickerBodyEl.appendChild(frag);
}
function openAddToPlaylistPicker(rawEntry) {
  const entry = normalizeCustomEntry(rawEntry);
  if (!entry) { toast('This channel cannot be added to a playlist.'); return; }
  const modal = ensureCustomPicker();
  plPickerEntry = entry;
  renderCustomPicker();
  modal.classList.remove('hidden');
  const first = plPickerBodyEl.querySelector('.pl-picker-row, .pl-picker-new input');
  if (first && first.focus) first.focus();
}

// --- custom playlists on the IPTV page ----------------------------------
function renderCustomList() {
  if (!els.customListBody) return;
  const list = customPlaylists();
  if (els.customEmpty) els.customEmpty.classList.toggle('hidden', list.length > 0);
  // The source-playlist empty state only shows when there is
  // nothing at all — a custom-only user is not told "No playlists".
  if (els.iptvEmpty) {
    els.iptvEmpty.classList.toggle('hidden',
      state.iptv.playlists.length > 0 || list.length > 0
      || !!state.iptvLoadFailed); // error card is the single state
  }
  els.customListBody.innerHTML = '';
  const frag = document.createDocumentFragment();
  list.forEach((pl) => {
    const row = document.createElement('div');
    row.className = 'iptv-row custom-row';
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.setAttribute('aria-label', `Open custom playlist ${pl.name}`);
    const preview = pl.items.slice(0, 4).map((e) => e.name).join(', ');
    row.innerHTML = `
      <span class="custom-row-ico" aria-hidden="true">${LIST_SVG}</span>
      <span class="iptv-row-main">
        <span class="iptv-row-name">${esc(pl.name)}
          <span class="badge custom-badge">Custom</span>
        </span>
        <span class="iptv-row-sub">${pl.items.length} channel${pl.items.length === 1 ? '' : 's'} · Custom playlist${preview ? ' · ' + esc(preview) : ''}</span>
      </span>
      <button class="btn iptv-row-btn iptv-edit-btn" type="button" data-custom-rename="${esc(pl.id)}">${PENCIL_SVG}Rename</button>
      <button class="btn iptv-row-btn" type="button" data-custom-delete="${esc(pl.id)}">Delete</button>`;
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-custom-rename], [data-custom-delete]')) return;
      openCustomBrowse(pl.id);
    });
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.target.closest('button, input, label')) {
        openCustomBrowse(pl.id);
      }
    });
    row.querySelector('[data-custom-rename]').addEventListener('click', (e) => {
      e.stopPropagation();
      openCustomForm(pl.id, 'list');
    });
    const delBtn = row.querySelector('[data-custom-delete]');
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      // Two-step delete, same as source playlists.
      if (!delBtn.dataset.armed) {
        delBtn.dataset.armed = '1';
        delBtn.textContent = 'Confirm delete?';
        setTimeout(() => {
          delete delBtn.dataset.armed;
          delBtn.textContent = 'Delete';
        }, 4000);
        return;
      }
      deleteCustomPlaylist(pl.id);
      afterCustomMutation();
      toast(`Deleted custom playlist ${pl.name}.`);
    });
    frag.appendChild(row);
  });
  els.customListBody.appendChild(frag);
}
function openCustomBrowse(id) {
  state.iptv.customId = id;
  const entry = viewEntry('iptv', 'customBrowse');
  entry.ui.customId = id;
  pushNav(entry);
}
// The custom view needs two background facts to judge entries
// honestly: the source playlist list (deleted-source marking) and
// the VertexTV feed (live objects + no-longer-listed marking). Both
// load behind the snapshot list and re-render it when they land.
function ensureCustomBrowseFacts() {
  const stillHere = () => state.tab === 'iptv' && state.iptv.sub === 'customBrowse';
  if (!state.loaded.iptv) {
    loadIptvPlaylists().then(() => { if (stillHere()) renderCustomBrowse(); });
  }
  if (!state.loaded.channels) {
    loadChannels(false).then(() => { if (stillHere()) renderCustomBrowse(); });
  }
}
function customControlButton(svg, label, disabled, onActivate) {
  const b = document.createElement('span');
  b.className = 'remind-btn' + (disabled ? ' is-disabled' : '');
  b.title = label;
  b.setAttribute('aria-label', label);
  if (disabled) b.setAttribute('aria-disabled', 'true');
  b.innerHTML = svg;
  return nestedButton(b, () => { if (!disabled) onActivate(); });
}
function renderCustomBrowse() {
  if (!els.customBrowseBody) return;
  const pl = findCustomPlaylist(state.iptv.customId);
  const renameBtn = $('btnCustomRename');
  const deleteBtn = $('btnCustomDelete');
  els.customBrowseBody.innerHTML = '';
  if (!pl) {
    els.customBrowseTitle.textContent = 'Custom playlist';
    els.customBrowseStatus.textContent = '';
    if (els.customBrowseEmpty) els.customBrowseEmpty.classList.add('hidden');
    if (renameBtn) renameBtn.classList.add('hidden');
    if (deleteBtn) deleteBtn.classList.add('hidden');
    const note = document.createElement('p');
    note.className = 'muted empty';
    note.textContent = 'This custom playlist was deleted.';
    els.customBrowseBody.appendChild(note);
    return;
  }
  if (renameBtn) renameBtn.classList.remove('hidden');
  if (deleteBtn) {
    deleteBtn.classList.remove('hidden');
    if (!deleteBtn.dataset.armed) deleteBtn.textContent = 'Delete';
  }
  els.customBrowseTitle.textContent = pl.name;
  els.customBrowseStatus.textContent =
    `${pl.items.length} channel${pl.items.length === 1 ? '' : 's'} · Custom playlist`;
  if (els.customBrowseEmpty) {
    els.customBrowseEmpty.classList.toggle('hidden', pl.items.length > 0);
  }
  if (!pl.items.length) return;
  const list = document.createElement('div');
  list.className = 'custom-ch-list';
  const frag = document.createDocumentFragment();
  pl.items.forEach((entry, idx) => {
    const reason = customEntryUnavailableReason(entry);
    const live = entry.source === 'krira' ? liveVertexTVChannel(entry) : null;
    const feedStreams = live && Array.isArray(live.streams) ? live.streams : null;
    const offline = !!reason || (entry.source === 'krira'
      ? cardOfflineFor('krira', '', entry.channelId, feedStreams)
      : cardOfflineFor('iptv', entry.playlistId, entry.itemId));
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'custom-ch-row' + (offline ? ' is-offline' : '');
    const letter = esc((entry.name || '?').trim().charAt(0).toUpperCase());
    const logo = entry.logo
      ? `<img class="custom-ch-logo" src="${esc(entry.logo)}" alt="" width="44" height="44" loading="lazy" decoding="async" onerror="this.outerHTML='<span class=&quot;custom-ch-logo logo-fallback&quot;>${letter}</span>'">`
      : `<span class="custom-ch-logo logo-fallback">${letter}</span>`;
    const badge = reason
      ? '<span class="lat-badge inline offline" title="Source unavailable">Unavailable</span>'
      : (entry.source === 'krira'
        ? latBadgeHtml('krira', '', entry.channelId, { inline: true, feedStreams, feedSource: entry.feedSource })
        : latBadgeHtml('iptv', entry.playlistId, entry.itemId, { inline: true }));
    const sub = reason
      ? (customSourceMissing(entry) ? 'Source playlist removed' : 'No longer in Channels')
        + ' · ' + customEntrySourceLine(entry)
      : customEntrySourceLine(entry);
    row.innerHTML = `
      <span class="custom-ch-pos">${idx + 1}</span>
      ${logo}
      <span class="custom-ch-main">
        <span class="custom-ch-name">${esc(entry.name)}</span>
        <span class="custom-ch-sub">${esc(sub)}</span>
      </span>
      ${badge}
      <span class="custom-ch-controls"></span>`;
    const controls = row.querySelector('.custom-ch-controls');
    const rerender = () => {
      const scroll = els.mainScroll ? els.mainScroll.scrollTop : 0;
      renderCustomBrowse();
      afterCustomMutation();
      if (els.mainScroll) els.mainScroll.scrollTop = scroll;
    };
    controls.appendChild(customControlButton(CHEV_UP_SVG,
      `Move ${entry.name} up`, idx === 0, () => {
        if (moveCustomChannel(pl.id, entry.key, -1) >= 0) rerender();
      }));
    controls.appendChild(customControlButton(CHEV_DOWN_SVG,
      `Move ${entry.name} down`, idx === pl.items.length - 1, () => {
        if (moveCustomChannel(pl.id, entry.key, 1) >= 0) rerender();
      }));
    // Design B: playlist / multi-view / favourite / remove live in
    // the row kebab; only reorder (the row's own job) stays visible.
    controls.appendChild(kebabButton(entry.name, () => {
      const favOn = entry.source === 'krira'
        ? state.favourites.has('ch:' + entry.channelId)
        : isIptvFav(entry.playlistId, entry.itemId);
      return [
        { label: 'Add to playlist', icon: LIST_PLUS_SVG,
          onSelect: () => openAddToPlaylistPicker(entry) },
        { label: 'Add to multi-view', icon: MV_SVG,
          onSelect: () => addToMultiView(customMultiViewItem(entry)) },
        { label: favOn ? 'Unfavourite' : 'Favourite', icon: starSvg(favOn, 17),
          onSelect: () => {
            if (entry.source === 'krira') toggleFavourite('ch:' + entry.channelId);
            else toggleIptvFav({
              id: entry.itemId, name: entry.name, group: entry.group,
              logo: entry.logo, hasArchive: entry.hasArchive,
              archiveDays: entry.archiveDays,
            }, entry.playlistId, entry.playlistTitle);
          } },
        { label: `Remove from ${pl.name}`, icon: TRASH_SVG, danger: true,
          onSelect: () => {
            if (removeChannelFromCustomPlaylist(pl.id, entry.key)) {
              toast(`Removed ${entry.name} from ${pl.name}.`);
              rerender();
            }
          } },
      ];
    }));
    row.addEventListener('click', () => playCustomEntry(pl, entry, idx));
    frag.appendChild(row);
  });
  list.appendChild(frag);
  els.customBrowseBody.appendChild(list);
  scheduleLatencyMeasureAfterPaint();
}
// Create / rename form (centred card). returnTo remembers where
// the form was opened from so Save lands back there — creating
// opens the new (empty) playlist, ready for channels to be added.
let customFormReturn = 'list';
let customFormFor = undefined; // id the form DOM was prepared for
function prepareCustomForm(id) {
  customFormFor = id || null;
  state.iptv.customEditing = id || null;
  const pl = id ? findCustomPlaylist(id) : null;
  $('customFormTitle').textContent = pl ? 'Rename custom playlist' : 'New custom playlist';
  $('btnCustomSave').textContent = pl ? 'Save name' : 'Create playlist';
  $('btnCustomCancel').textContent = 'Back';
  $('customName').value = pl ? pl.name : '';
  $('customError').classList.add('hidden');
}
function openCustomForm(id, returnTo) {
  customFormReturn = returnTo || 'list';
  prepareCustomForm(id || null);
  // Push BEFORE showing the form: pushNav captures the place being
  // left (sub-view included), and showing first would overwrite
  // the list entry's sub with customForm, breaking Back.
  const entry = viewEntry('iptv', 'customForm');
  entry.ui.customEditing = id || null;
  pushNav(entry);
  const input = $('customName');
  if (input && input.focus) input.focus();
}
// Replace the current nav place (the form, or a deleted playlist's
// view) with the destination place, so Back never lands on a stale
// form or a deleted playlist. Mirrors iptvFinishForm.
function customReplacePlace(sub, customId) {
  const entry = viewEntry('iptv', sub);
  if (customId != null) {
    state.iptv.customId = customId;
    entry.ui.customId = customId;
  }
  const prev = navStack[navIdx - 1];
  const cur = navStack[navIdx];
  if (prev && prev.kind === 'view' && prev.tab === 'iptv'
      && cur && cur.kind === 'view' && cur.tab === 'iptv'
      && samePlace(prev, entry)) {
    navStack.splice(navIdx, 1);
    navIdx--;
    applyNav(navStack[navIdx], 'back');
  } else if (cur && cur.kind === 'view' && cur.tab === 'iptv') {
    navStack[navIdx] = entry;
    applyNav(entry, 'push');
  } else {
    pushNav(entry);
  }
}
function saveCustomForm() {
  const name = $('customName').value;
  const errorEl = $('customError');
  const editingId = state.iptv.customEditing;
  const res = editingId
    ? renameCustomPlaylist(editingId, name)
    : createCustomPlaylist(name);
  if (!res.ok) {
    errorEl.textContent = res.error;
    errorEl.classList.remove('hidden');
    $('customName').focus();
    return;
  }
  errorEl.classList.add('hidden');
  customFormFor = undefined;
  afterCustomMutation();
  if (editingId) {
    toast(`Renamed to ${res.playlist.name}.`);
    if (customFormReturn === 'customBrowse') {
      customReplacePlace('customBrowse', editingId);
    } else {
      customReplacePlace('list');
    }
  } else {
    toast(`Created custom playlist ${res.playlist.name}.`);
    customReplacePlace('customBrowse', res.playlist.id);
  }
}


// --- channel zapping (8) ----------------------------------------------
// While a VertexTV Channels list or an IPTV live list is playing, the
// app provides window.__zap = { next(), prev(), goto(n), label() }
// (the player half: ArrowUp = next, ArrowDown = prev, digits =
// channel number). The zap list is the visible rendered list in
// order, so numbering matches what the user saw. Zapping replaces
// the current player entry's descriptor in place — no new history
// entry per zap — and preserves mini mode. Matches, highlights,
// movies, series and catch-up clear __zap (playStreams without a
// zap context), as does closing the player. No wrap-around: at the
// ends next/prev return null and the player says so.
let currentZapCtx = null;
window.__zap = null;

function createZapProvider(ctx, onPlay) {
  const move = (dir) => {
    let i = ctx.index + dir;
    while (i >= 0 && i < ctx.items.length) {
      // Unplayable entries (a VertexTV channel with no streams) are
      // skipped, never a dead end the user cannot zap past.
      if (onPlay(ctx.items[i], i, ctx)) {
        ctx.index = i;
        return ctx.items[i].title;
      }
      i += dir;
    }
    return null;
  };
  return {
    next: () => move(1),
    prev: () => move(-1),
    goto: (n) => {
      const i = Math.floor(Number(n)) - 1;
      if (!isFinite(i) || i < 0 || i >= ctx.items.length) return null;
      if (i === ctx.index) return ctx.items[i].title; // already there: no reload
      if (!onPlay(ctx.items[i], i, ctx)) return null;
      ctx.index = i;
      return ctx.items[i].title;
    },
    label: () => {
      const item = ctx.items[ctx.index];
      return item ? `${ctx.index + 1} — ${item.title}` : null;
    },
  };
}

function setZapContext(ctx) {
  currentZapCtx = ctx || null;
  window.__zap = ctx ? createZapProvider(ctx, zapPlayItem) : null;
}

function zapPlayItem(item, index, ctx) {
  const descriptor = item.makePlay();
  if (!descriptor) return false;
  descriptor.zap = ctx;
  const wasMini = isMiniOpen();
  const entry = navStack.find((e) => e.kind === 'player');
  if (entry) {
    entry.plays[entry.activeSlot || 0] = descriptor;
    entry.mode = wasMini ? 'mini' : 'watch';
  }
  // Zap keeps the surface it started on: watch page in place, or
  // mini over the browsing page without mounting watch over it.
  descriptor._mountWatch = watchMounted() || !wasMini;
  openPlayerEntry(descriptor);
  if (wasMini) enterMiniPlayer(); // P.open exits mini; zap must not
  if (item.afterOpen) item.afterOpen();
  return true;
}

function channelZapContext(channels, index) {
  // Capture the list's source at build time: zapping after a
  // source switch must still resolve this list's channels
  // against the source they came from, not the new one.
  const src = state.source;
  return {
    index,
    source: src,
    items: channels.map((ch) => {
      let built = null;
      return {
        title: ch.name || 'Channel',
        makePlay: () => {
          built = channelPlayDescriptor(ch, src);
          return built ? built.descriptor : null;
        },
        afterOpen: () => { if (built && built.afterOpen) built.afterOpen(); },
      };
    }),
  };
}

// The zap items array is built ONCE per grid and shared by every
// card's context (only the index differs). Building it per card made
// a 400-card grid O(n^2) — 160k throwaway closures per render.
function iptvZapItems(items, playlistTitle, playlistId) {
  return items.map((item) => ({
    title: item.name || 'Channel',
    makePlay: () => iptvPlayDescriptor(item, 'live', playlistTitle, playlistId),
    afterOpen: null,
  }));
}
function iptvZapContext(items, playlistTitle, playlistId, index, sharedItems) {
  return {
    index,
    items: sharedItems || iptvZapItems(items, playlistTitle, playlistId),
  };
}

// --- catch-up (10) ------------------------------------------------------
// Archive channels (hasArchive / archiveDays from the browse view)
// get a history button opening a programme panel: past programmes
// with local times, click plays from the programme start via
// iptv_resolve_catchup, isLive=false (it is a recording, not live).
// The panel is built dynamically (index.html is not W7's to edit)
// with AniStation tokens via the existing CSS variables.
function catchupToMs(v) {
  if (v == null) return NaN;
  if (typeof v === 'number') {
    if (!isFinite(v) || v <= 0) return NaN;
    return v > 1e12 ? v : v * 1000; // ms vs unix seconds (W4 sends seconds)
  }
  const n = Number(v);
  if (isFinite(n) && n > 0) return n > 1e12 ? n : n * 1000;
  return Date.parse(v);
}
function normalizeCatchupPrograms(list, nowMs) {
  const now = nowMs == null ? Date.now() : nowMs;
  return (Array.isArray(list) ? list : [])
    .map((p) => {
      const startMs = catchupToMs(p.startUtc != null ? p.startUtc
        : p.start_utc != null ? p.start_utc
        : p.start_timestamp != null ? p.start_timestamp : p.start);
      const endMs = catchupToMs(p.endUtc != null ? p.endUtc
        : p.end_utc != null ? p.end_utc
        : p.end_timestamp != null ? p.end_timestamp : p.end);
      const durationMins = isFinite(endMs) && endMs > startMs
        ? Math.max(1, Math.round((endMs - startMs) / 60000)) : 60;
      return {
        title: p.title || 'Programme',
        description: p.description || '',
        startMs,
        endMs: isFinite(endMs) && endMs > startMs ? endMs : startMs + durationMins * 60000,
        durationMins,
      };
    })
    .filter((p) => isFinite(p.startMs) && p.startMs <= now)
    .sort((a, b) => b.startMs - a.startMs)
    .slice(0, 200);
}

function playCatchupProgram(item, playlistId, prog) {
  const when = new Date(prog.startMs).toLocaleString([], {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
  playStreams(item.name || 'Channel', `Catch-up · ${prog.title} · ${when}`, false,
    [{
      label: 'Catch-up',
      resolve: () => invoke('iptv_resolve_catchup', {
        playlistId,
        streamId: String(item.id),
        startUtc: Math.floor(prog.startMs / 1000),
        durationMins: prog.durationMins,
      }),
    }], 0,
    {
      key: `catchup:${playlistId}:${item.id}:${Math.floor(prog.startMs / 1000)}`,
      watch: {
        kind: 'catchup', source: state.source,
        item: { id: item.id, name: item.name || 'Channel', logo: item.logo || '' },
        prog: { title: prog.title || '', startMs: prog.startMs },
      },
    });
}

let catchupEl = null;
let catchupBodyEl = null;
let catchupTitleEl = null;
let catchupSeq = 0;
function isCatchupOpen() {
  return !!(catchupEl && !catchupEl.classList.contains('hidden'));
}
function closeCatchup() {
  catchupSeq++;
  if (catchupEl) catchupEl.classList.add('hidden');
}
function ensureCatchupModal() {
  if (catchupEl) return catchupEl;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop hidden';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Catch-up programmes');
  const panel = document.createElement('div');
  panel.className = 'modal wide';
  panel.style.cssText = 'width:min(92vw,560px);max-height:82vh;overflow:auto;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px;';
  catchupTitleEl = document.createElement('div');
  catchupTitleEl.className = 'm-title';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'remind-btn';
  closeBtn.title = 'Close catch-up';
  closeBtn.setAttribute('aria-label', 'Close catch-up');
  closeBtn.innerHTML = CLEAR_ICO_SVG;
  closeBtn.addEventListener('click', closeCatchup);
  head.appendChild(catchupTitleEl);
  head.appendChild(closeBtn);
  catchupBodyEl = document.createElement('div');
  panel.appendChild(head);
  panel.appendChild(catchupBodyEl);
  backdrop.appendChild(panel);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeCatchup(); });
  // Escape closes the panel first (capture, so a mini player behind
  // it does not also close).
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isCatchupOpen()) {
      e.stopPropagation();
      e.preventDefault();
      closeCatchup();
    }
  }, true);
  document.body.appendChild(backdrop);
  catchupEl = backdrop;
  return backdrop;
}

async function openCatchup(item, playlistId, playlistTitle) {
  const modal = ensureCatchupModal();
  const seq = ++catchupSeq;
  const days = archiveDaysOf(item);
  catchupTitleEl.textContent = `${item.name || 'Channel'} — Catch-up${days ? ` (${days} day${days === 1 ? '' : 's'})` : ''}`;
  modal.classList.remove('hidden');
  const note = (text) => {
    catchupBodyEl.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'muted';
    p.style.cssText = 'margin:8px 2px;font-size:14px;';
    p.textContent = text;
    catchupBodyEl.appendChild(p);
    return p;
  };
  note('Loading programmes…');
  try {
    const res = await invoke('iptv_catchup_programs', {
      playlistId, streamId: String(item.id),
    });
    if (seq !== catchupSeq) return; // closed / reopened meanwhile
    const progs = normalizeCatchupPrograms(res);
    if (!progs.length) {
      note('No catch-up programmes available for this channel.');
      return;
    }
    catchupBodyEl.innerHTML = '';
    const frag = document.createDocumentFragment();
    progs.forEach((prog) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.style.cssText = 'display:block;width:100%;text-align:left;background:var(--card2);'
        + 'color:var(--text);border:1px solid var(--line);border-radius:12px;'
        + 'padding:11px 14px;margin-bottom:8px;cursor:pointer;font-family:inherit;';
      const start = new Date(prog.startMs);
      const end = new Date(prog.endMs);
      const day = start.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
      const span = `${start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      row.innerHTML = `<span style="display:block;font-weight:700;font-size:14.5px;">${esc(prog.title)}</span>`
        + `<span style="display:block;color:var(--muted);font-size:12.5px;margin-top:2px;">${esc(day)} · ${esc(span)}</span>`
        + (prog.description
          ? `<span style="display:block;color:var(--muted);font-size:12.5px;margin-top:4px;">${esc(prog.description)}</span>` : '');
      row.addEventListener('click', () => {
        closeCatchup();
        playCatchupProgram(item, playlistId, prog);
      });
      frag.appendChild(row);
    });
    catchupBodyEl.appendChild(frag);
  } catch (e) {
    if (seq !== catchupSeq) return;
    note('Could not load catch-up programmes: ' + errText(e));
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn primary';
    retry.textContent = 'Retry';
    retry.addEventListener('click', () => openCatchup(item, playlistId, playlistTitle));
    catchupBodyEl.appendChild(retry);
  }
}


// --- highlight downloads (4) -------------------------------------------
// Cards show Download / Downloading N% / Cached. Cached state is
// checked per visible highlight in a small concurrent batch and
// remembered in JS, so rendering never blocks on it; progress comes
// from the "highlight:progress" Tauri event when the bridge offers
// it. Playback needs no change here: resolve_highlight prefers the
// cached file on the Rust side.
const hlCacheState = new Map(); // id -> 'cached' | 'downloading' | 'none'
const hlProgress = new Map(); // id -> percent | null (indeterminate)
const hlCheckQueue = [];
let hlCheckRunning = 0;

function hlProgressPct(done, total) {
  const d = Number(done);
  const t = Number(total);
  if (!isFinite(d) || !isFinite(t) || t <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((d / t) * 100)));
}
function hlDlPaint(el, id) {
  const st = hlCacheState.get(id) || 'none';
  const pct = hlProgress.get(id);
  el.classList.toggle('on', st === 'cached');
  el.setAttribute('aria-pressed', String(st === 'cached'));
  if (st === 'cached') {
    el.innerHTML = CHECK_SVG + 'Cached';
    el.title = 'Downloaded — playback uses the cached copy';
  } else if (st === 'downloading') {
    el.innerHTML = DOWNLOAD_SVG + (pct == null ? 'Downloading…' : `Downloading ${pct}%`);
    el.title = 'Downloading highlight';
  } else {
    el.innerHTML = DOWNLOAD_SVG + 'Download';
    el.title = 'Download for offline playback';
  }
}
function paintHlButtons(id) {
  document.querySelectorAll('[data-hl-dl]').forEach((el) => {
    if (el.dataset.hlDl === String(id)) hlDlPaint(el, String(id));
  });
}
// Current-source highlights (prefixed ids) can be archived for
// offline playback through the Rust downloader.
function hlDownloadable(h) {
  const id = h.id == null ? '' : String(h.id);
  return /^(crexify|maxliv|playz|meda|livxow):/.test(id);
}
function hlDownloadButton(h) {
  const id = String(h.id);
  const b = document.createElement('span');
  b.className = 'follow-chip';
  b.dataset.hlDl = id;
  b.setAttribute('aria-label', 'Download highlight');
  hlDlPaint(b, id);
  return nestedButton(b, () => { downloadHighlight(h); });
}
function pumpHlChecks() {
  while (hlCheckRunning < 6 && hlCheckQueue.length) {
    const id = hlCheckQueue.shift();
    if (hlCacheState.has(id)) continue;
    hlCheckRunning++;
    invoke('highlight_cached', { highlightId: id })
      .then((cached) => {
        if (!hlCacheState.has(id)) hlCacheState.set(id, cached ? 'cached' : 'none');
      })
      .catch(() => {
        // Unknown (old backend / transient): show Download; the
        // download attempt itself surfaces any real error.
        if (!hlCacheState.has(id)) hlCacheState.set(id, 'none');
      })
      .finally(() => {
        hlCheckRunning--;
        paintHlButtons(id);
        pumpHlChecks();
      });
  }
}
function scheduleHlCacheChecks(ids) {
  (ids || []).forEach((id) => {
    const key = String(id);
    if (key && !hlCacheState.has(key) && !hlCheckQueue.includes(key)) hlCheckQueue.push(key);
  });
  pumpHlChecks();
}
async function downloadHighlight(h) {
  const id = h && h.id != null ? String(h.id) : '';
  if (!id) { toast('This highlight has no downloadable video.'); return false; }
  const st = hlCacheState.get(id);
  if (st === 'cached' || st === 'downloading') return st === 'cached';
  hlCacheState.set(id, 'downloading');
  hlProgress.set(id, null);
  paintHlButtons(id);
  try {
    await invoke('download_highlight', { highlightId: id });
    hlCacheState.set(id, 'cached');
    hlProgress.set(id, 100);
    paintHlButtons(id);
    toast('Highlight downloaded — playback will use the cached copy.');
    return true;
  } catch (e) {
    hlCacheState.set(id, 'none');
    hlProgress.delete(id);
    paintHlButtons(id);
    toast('Download failed: ' + errText(e));
    return false;
  }
}
// Progress events (defensive: the bridge/event API may be absent in
// mock mode, and the payload may arrive wrapped or bare).
try {
  const listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
  if (typeof listen === 'function') {
    const p = listen('highlight:progress', (e) => {
      const payload = (e && e.payload) || e || {};
      if (payload.id == null) return;
      const id = String(payload.id);
      if (hlCacheState.get(id) !== 'cached') hlCacheState.set(id, 'downloading');
      hlProgress.set(id, hlProgressPct(payload.done, payload.total));
      paintHlButtons(id);
    });
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }
} catch { /* no event bridge — download still completes via invoke */ }

// Multi-view queue button (SVG grid, never emoji): event rows,
// channel cards and IPTV rows hand MultiView.add the same resolve
// closure play would use, with { queue: true } — queueing must NOT
// open the overlay on the first tap (that covered the list and made
// multi-tile unreachable). The floating "Multi-view (N)" pill opens
// the queued set; inside multi-view, "Add more" returns here with
// the tiles kept. A false return means the 4-stream cap, which
// multiview.js already toasted — do not toast over it.
const MV_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>';
function addToMultiView(item) {
  if (!window.MultiView || typeof window.MultiView.add !== 'function') {
    toast('Multi-view is not available yet.');
    return;
  }
  try {
    const r = window.MultiView.add(item, { queue: true });
    if (r !== false) {
      const n = typeof window.MultiView.pendingCount === 'function'
        ? window.MultiView.pendingCount() : null;
      toast(n
        ? `Queued for multi-view (${n}) — tap the Multi-view pill to open it.`
        : 'Queued for multi-view — tap the Multi-view pill to open it.');
    }
  } catch (e) {
    toast('Could not add to multi-view: ' + (e && e.message ? e.message : e));
  }
}
function mvButton(title, makeItem) {
  const b = document.createElement('span');
  b.className = 'mv-add remind-btn';
  b.setAttribute('role', 'button');
  b.tabIndex = 0;
  b.title = 'Add to multi-view queue';
  b.setAttribute('aria-label', 'Add to multi-view queue: ' + (title || 'stream'));
  b.innerHTML = MV_SVG;
  const go = (e) => { e.stopPropagation(); e.preventDefault(); addToMultiView(makeItem()); };
  b.addEventListener('click', go);
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  return b;
}

// --- Design B kebab menu -------------------------------------------------
// One shared popover for every channel card / row: the card face
// carries only logo, name, sub-line, Play pill and the latency badge;
// playlist / multi-view / favourite / catch-up live in this menu
// (AniStation-style floating card on the theme tokens, SVG icons).
// Closes on outside pointer-down, Escape, any scroll, and resize.
// Keyboard: Enter/Space/ArrowDown on the kebab opens and focuses the
// first item; ArrowUp/Down, Home/End and Tab move inside the menu;
// Enter/Space activates; Escape closes and refocuses the kebab.
const KEBAB_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">'
  + '<circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></svg>';
let cardMenuEl = null;
let cardMenuAnchor = null;
let cardMenuItemEls = [];
function isCardMenuOpen() {
  return !!(cardMenuEl && !cardMenuEl.classList.contains('hidden'));
}
function closeCardMenu(returnFocus) {
  if (!isCardMenuOpen()) return;
  const anchor = cardMenuAnchor;
  cardMenuEl.classList.add('hidden');
  cardMenuAnchor = null;
  cardMenuItemEls = [];
  if (anchor) {
    anchor.setAttribute('aria-expanded', 'false');
    if (returnFocus && anchor.focus) anchor.focus();
  }
}
function ensureCardMenu() {
  if (cardMenuEl) return cardMenuEl;
  const menu = document.createElement('div');
  menu.className = 'card-menu popover hidden';
  menu.setAttribute('role', 'menu');
  menu.addEventListener('keydown', (e) => {
    const items = cardMenuItemEls;
    if (!items.length) return;
    const at = items.indexOf(document.activeElement);
    const focusAt = (i) => { e.preventDefault(); items[(i + items.length) % items.length].focus(); };
    if (e.key === 'ArrowDown') focusAt(at + 1);
    else if (e.key === 'ArrowUp') focusAt(at - 1);
    else if (e.key === 'Home') focusAt(0);
    else if (e.key === 'End') focusAt(items.length - 1);
    else if (e.key === 'Tab') focusAt(at + (e.shiftKey ? -1 : 1));
  });
  document.body.appendChild(menu);
  cardMenuEl = menu;
  document.addEventListener('pointerdown', (e) => {
    if (!isCardMenuOpen()) return;
    const t = e.target;
    if (t && t.closest && (t.closest('.card-menu') || t === cardMenuAnchor
        || (cardMenuAnchor && cardMenuAnchor.contains && cardMenuAnchor.contains(t)))) return;
    closeCardMenu(false);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isCardMenuOpen()) {
      e.stopPropagation();
      e.preventDefault();
      closeCardMenu(true);
    }
  }, true);
  // Scrolling the list (or any scroller) dismisses the menu — it is
  // anchored to a card that is moving away. Passive: never blocks.
  document.addEventListener('scroll', () => closeCardMenu(false),
    { capture: true, passive: true });
  window.addEventListener('resize', () => closeCardMenu(false));
  return menu;
}
function openCardMenu(anchor, label, items) {
  const menu = ensureCardMenu();
  if (cardMenuAnchor && cardMenuAnchor !== anchor) {
    cardMenuAnchor.setAttribute('aria-expanded', 'false');
  }
  cardMenuAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  menu.setAttribute('aria-label', 'Actions for ' + (label || 'channel'));
  menu.innerHTML = '';
  cardMenuItemEls = items.map((item) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card-menu-item' + (item.danger ? ' danger' : '');
    b.setAttribute('role', 'menuitem');
    b.tabIndex = -1;
    b.innerHTML = `<span class="card-menu-ico mi-ico" aria-hidden="true">${item.icon || ''}</span>`
      + `<span class="card-menu-label mi-label">${esc(item.label)}</span>`;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCardMenu(false);
      item.onSelect();
    });
    menu.appendChild(b);
    return b;
  });
  // Measure off-screen, then place: right-aligned under the kebab,
  // flipping above near the viewport bottom, clamped to the edges.
  menu.classList.remove('hidden');
  menu.style.visibility = 'hidden';
  const r = anchor.getBoundingClientRect();
  const mw = menu.offsetWidth || 232;
  const mh = menu.offsetHeight || items.length * 42 + 12;
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  let left = Math.min(r.right - mw, vw - mw - 12);
  left = Math.max(12, left);
  let top = r.bottom + 8;
  if (top + mh > vh - 12 && r.top - mh - 8 >= 12) top = r.top - mh - 8;
  menu.style.left = left + 'px';
  menu.style.top = Math.max(12, Math.min(top, vh - 12)) + 'px';
  menu.style.maxHeight = Math.max(160, vh - 24) + 'px';
  menu.style.visibility = '';
  if (cardMenuItemEls.length) cardMenuItemEls[0].focus();
}
// The kebab control itself (nested-button pattern inside card/row
// <button>s). itemsFn is called at open time so stateful labels
// (Favourite/Unfavourite) are always current.
function kebabButton(label, itemsFn) {
  const b = document.createElement('span');
  b.className = 'card-kebab';
  b.title = 'More actions';
  b.setAttribute('aria-label', 'More actions for ' + (label || 'channel'));
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', 'false');
  b.innerHTML = KEBAB_SVG;
  const toggle = () => {
    if (isCardMenuOpen() && cardMenuAnchor === b) closeCardMenu(true);
    else openCardMenu(b, label, itemsFn());
  };
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    toggle();
  });
  b.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
      e.stopPropagation();
      e.preventDefault();
      if (!(isCardMenuOpen() && cardMenuAnchor === b)) openCardMenu(b, label, itemsFn());
    }
  });
  b.tabIndex = 0;
  b.setAttribute('role', 'button');
  return b;
}

function showSkeletons(el, n, cls, route, opts) {
  const v = VAF();
  if (v && route && el && typeof el.replaceChildren === 'function') {
    // Layout-matched per route/source (round 10): Channels boxes
    // mirror the source grid, Home mirrors featured + sections.
    v.paintSkeleton(el, route, Object.assign(
      { source: state.source, sections: sourceHasSections() }, opts || {}));
    return;
  }
  el.innerHTML = Array.from({ length: n }, () => `<div class="skel ${cls || ''}"></div>`).join('');
  el.classList.remove('hidden');
}

// --- cached page return -------------------------------------------------
// A tab that already has content never shows a skeleton again: the
// cached DOM stays on screen and the refetch happens behind it,
// swapping content in place (no enter animation, scroll kept).
// Skeletons are for the first-ever load only, when there is nothing
// cached to show. Render-skip keys capture every input a list
// renders from; switchTab re-renders only when the key moved.
const renderedKey = { home: null, channels: null, highlights: null, scores: null };
const visitedTabs = new Set(['home']);
const tabScroll = {}; // last scroll offset per tab (plain tab clicks)
const loadInFlight = {};

function homeRenderKey() {
  return [state.dataVersion.home, state.statusFilter, state.sportFilter,
    state.homeQuery, state.favVersion,
    [...state.expandedGroups].join(','), followedTeams.join(','),
    Object.keys(state.heroScores).map((k) => k + ':' + state.heroScores[k].length).join(','),
  ].join('|');
}
function channelsRenderKey() {
  return [state.dataVersion.channels, state.channelQuery,
    state.channelCategory, state.channelView, state.channelGroup,
    state.channelBroadcaster, state.channelCountry,
    state.favVersion].join('|');
}
function highlightsRenderKey() {
  return [state.dataVersion.highlights, state.hlQuery, state.hlShown].join('|');
}
function scoresRenderKey() {
  return [state.dataVersion.scores, state.scoreFilter, state.scoreDateOffset].join('|');
}
// Re-render without the staggered group/card enter effect, keeping
// the scroll offset the user is looking at.
let quietRendering = false;
function renderQuiet(container, render) {
  const scroll = els.mainScroll ? els.mainScroll.scrollTop : 0;
  container.classList.add('no-anim');
  quietRendering = true;
  try { render(); } finally { quietRendering = false; }
  if (els.mainScroll && els.mainScroll.scrollTop !== scroll) {
    els.mainScroll.scrollTop = scroll;
  }
  // no-anim stays on: removing it would re-apply (and replay) the
  // group enter animation on the swapped-in nodes. The next normal
  // render removes it before building fresh nodes (see below).
}
// Normal renders animate; quiet (background-refresh) renders don't.
function clearNoAnim(container) {
  if (!quietRendering) container.classList.remove('no-anim');
}

// --- progressive (chunked) rendering ----------------------------------
// Large lists (Home groups, Channels grid, IPTV browse) used to build
// every card synchronously: ~300 Upcoming rows blocked the tab switch
// for seconds on a throttled CPU. Now the first chunk builds in the
// render call itself (fast switch/paint), the rest append in rAF
// chunks under a small time budget, in order, until every item is in
// the DOM — search/filter already ran over the full data, so results
// are identical, just painted progressively. A per-surface token
// cancels pending chunks on re-render / tab / source switch; the
// surface's renderedKey is only stamped when the last chunk lands, so
// returning to a surface whose chunks were cancelled re-renders it
// instead of showing a truncated list. While chunking, the container
// keeps its previous height as min-height so scroll offset/height do
// not collapse and jump under the user.
const chunkState = {
  home: { token: 0, pending: false, container: null },
  channels: { token: 0, pending: false, container: null },
  iptv: { token: 0, pending: false, container: null },
  highlights: { token: 0, pending: false, container: null },
};
function chunkPending(surface) {
  return !!(chunkState[surface] && chunkState[surface].pending);
}
function cancelProgressive(surface) {
  const st = chunkState[surface];
  if (!st) return;
  st.token++;
  st.pending = false;
  if (st.container && st.container.style) st.container.style.minHeight = '';
  st.container = null;
}
function scheduleChunkStep(fn) {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fn);
  else setTimeout(fn, 0);
}
function chunkNow() {
  return (typeof performance !== 'undefined' && performance.now)
    ? performance.now() : Date.now();
}
// jobs: thunks appending one chunk each, in final DOM order.
// onDone runs after the last chunk (synchronously for a 1-chunk list).
function progressiveRender(surface, container, jobs, onDone, prevHeightHint) {
  const st = chunkState[surface];
  const token = ++st.token;
  st.container = container || null;
  if (!jobs.length) {
    st.pending = false;
    if (container && container.style) container.style.minHeight = '';
    if (onDone) onDone();
    return token;
  }
  // Callers clear the container before building jobs, so they pass
  // the height it had before the clear.
  const prevHeight = prevHeightHint != null ? prevHeightHint
    : (container && container.offsetHeight ? container.offsetHeight : 0);
  jobs[0]();
  if (jobs.length === 1) {
    st.pending = false;
    if (container && container.style) container.style.minHeight = '';
    if (onDone) onDone();
    return token;
  }
  st.pending = true;
  if (prevHeight > 0 && container && container.style) {
    container.style.minHeight = prevHeight + 'px';
  }
  let i = 1;
  const step = () => {
    if (token !== st.token) return; // superseded / tab / source switch
    const t0 = chunkNow();
    // At least one chunk per frame; more while inside the budget so
    // a fast machine finishes in a frame or two, a slow one yields.
    do { jobs[i++](); } while (i < jobs.length && chunkNow() - t0 < 10);
    if (i < jobs.length) {
      scheduleChunkStep(step);
      return;
    }
    st.pending = false;
    if (container && container.style) container.style.minHeight = '';
    if (onDone) onDone();
  };
  scheduleChunkStep(step);
  return token;
}
// Split items into chunk jobs: first chunk smaller (first paint),
// the rest larger. build(item, index) returns the node to append.
function chunkJobs(items, firstSize, restSize, append) {
  const jobs = [];
  let at = 0;
  let size = firstSize;
  while (at < items.length) {
    const slice = items.slice(at, at + size);
    const start = at;
    jobs.push(() => slice.forEach((item, k) => append(item, start + k)));
    at += slice.length;
    size = restSize;
  }
  return jobs;
}

// --- payload signatures + deferred (dirty) renders --------------------
// The 90 s auto-refresh and source switch used to re-render whole
// lists even when the payload was byte-for-byte the same cards, and
// rendered Home even while another tab was on screen. A cheap FNV
// signature over the render-relevant fields detects "unchanged":
// state still swaps in (play resolves read the fresh objects), only
// the DOM rebuild is skipped. A changed payload for a hidden tab
// marks it dirty instead of rendering; switchTab's render-key check
// (dataVersion moved) renders it on entry.
const payloadSig = { home: null, channels: null, highlights: null, scores: null };
const dirtyRender = { home: false, channels: false, highlights: false, scores: false };
function sigHash(parts) {
  let h = 0x811c9dc5;
  const feed = (s) => {
    const str = String(s == null ? '' : s);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x1f;
    h = Math.imul(h, 0x01000193);
  };
  parts.forEach(feed);
  return (h >>> 0).toString(36) + ':' + parts.length;
}
function streamsSig(streams) {
  return (Array.isArray(streams) ? streams : []).map((s) =>
    ((s && (s.id || s.label || s.title || s.type)) || '')
    + (streamAvailable(s) ? ':1' : ':0')).join(',');
}
function eventsSignature(events) {
  const parts = [events.live.length, events.upcoming.length, events.ended.length];
  ['live', 'upcoming', 'ended'].forEach((bucket) => {
    events[bucket].forEach((ev) => {
      parts.push([
        ev.id, ev.status, ev.start_timestamp || ev.start_time_utc || '',
        (ev.team1 && ev.team1.name) || '', (ev.team1 && ev.team1.logo) || '',
        (ev.team2 && ev.team2.name) || '', (ev.team2 && ev.team2.logo) || '',
        (ev.tournament && ev.tournament.name) || '',
        (ev.tournament && ev.tournament.logo) || '',
        (ev.sport && ev.sport.name) || '', streamsSig(ev.streams),
      ].join('~'));
    });
  });
  return sigHash(parts);
}
function channelsSignature(channels, dirs) {
  const parts = channels.map((ch) => [
    ch.id != null ? ch.id : ch.name, ch.name || '', ch.category || '',
    ch.logo || '', streamsSig(ch.streams),
  ].join('~'));
  // Category dirs carry box logo/count: a refresh changing only
  // dirs must still repaint the boxes.
  (dirs || []).forEach((d) => parts.push(['dir', d.name || '', d.logo || '',
    d.count != null ? d.count : '', d.lazy ? 1 : 0].join('~')));
  return sigHash(parts);
}
function highlightsSignature(highlights) {
  return sigHash(highlights.map((h) => {
    const f = hlFields(h);
    return [h.id, f.title, f.tourn, f.date, f.thumb].join('~');
  }));
}
function scoresSignature(data, source, offset) {
  // Cache and fresh of the same source are the same rows: the
  // '-cache' suffix must not force a repaint (flicker) when the
  // fresh chain lands with identical data.
  const parts = [String(source || '').replace(/-cache$/, ''), offset];
  (data || []).forEach((entry) => {
    const f = scoreFields(entry.m);
    const teams = (entry.m && entry.m.teams) || {};
    parts.push([
      entry.sport, f.t1, f.t2, f.s1, f.s2, f.scoreText, f.status, f.tourn,
      (entry.m && entry.m.sofascoreId) || '',
      (teams.home && teams.home.logo) || '',
      (teams.away && teams.away.logo) || '',
    ].join('~'));
  });
  return sigHash(parts);
}

// --- tabs + view history: back / forward -----------------------------------
// Entries are places, not just tabs:
//   { kind:'view', tab, sub, scroll, ui }   sub = IPTV sub-view
//                                           (list/m3u/xtream/browse)
//   { kind:'player', plays:[descriptor], activeSlot, mode }
//                                           descriptor = playStreams args
//                                           + key (stream identity) +
//                                           watch meta (captured source);
//                                           mode = watch | mini | closed
// Leaving a place captures its scroll + filter/search snapshot into
// its entry (captureCurrent), so Back/Forward restore exactly where
// the user was — IPTV sub-view, playlist, kind, query, open group,
// page search, chips and scroll included. Filters/search replace the
// current entry (debounced), they never push. Only places push: a
// tab, an IPTV sub-view, the player. Consecutive identical places
// collapse; the stack caps at 50.
//
// Player semantics (AniFam watch page, slice 2): the player lives
// in the watch page slot. Back from the watch page CLOSEs to the
// preserved view (Forward re-opens at the captured server index).
// Navigating AWAY any other way — tab click, favourites, settings,
// source switch, Forward to a mini-browsed view — enters mini
// instead of killing the stream (placeholder in the slot while the
// watch page stays mounted, else the mini card over the browsing
// page). Back/Forward to the player entry and mini restore remount
// the watch page with no reload; restoring moves the pointer onto
// the player entry without truncating Forward.

function playerApi() { return window.VertexPlayer || null; }
function isFullOpen() {
  const P = playerApi();
  return !!(P && P.isPlayerOpen && P.isPlayerOpen());
}
function isMiniOpen() {
  const P = playerApi();
  if (!P) return false;
  if (typeof P.isMini === 'function') return !!P.isMini();
  return !!P.mini;
}
function enterMiniPlayer() {
  const P = playerApi();
  if (!P) return;
  if (typeof P.enterMini === 'function') P.enterMini();
  else if (typeof P._enterMini === 'function') P._enterMini();
}
function exitMiniPlayer() {
  const P = playerApi();
  if (!P) return;
  blurActiveForPlayer(); // mini-restore button focus would eat Space
  if (typeof P.exitMini === 'function') P.exitMini();
  else if (typeof P._exitMini === 'function') P._exitMini();
}
function playerKeyNow() {
  const P = playerApi();
  if (!P || (!isFullOpen() && !isMiniOpen())) return null;
  return (P.ctx && P.ctx.key) || null;
}

function iptvSubNow() { return state.iptv.sub || 'list'; }

function snapshotUi(tab) {
  switch (tab) {
    case 'home':
      return {
        statusFilter: state.statusFilter, sportFilter: state.sportFilter,
        query: state.homeQuery,
        expandedGroups: [...state.expandedGroups],
      };
    case 'channels':
      return { category: state.channelCategory, view: state.channelView,
        broadcaster: state.channelBroadcaster, group: state.channelGroup,
        country: state.channelCountry, query: state.channelQuery };
    case 'highlights':
      return { query: state.hlQuery };
    case 'scores':
      return { filter: state.scoreFilter, dateOffset: state.scoreDateOffset };
    case 'iptv':
      return {
        kind: state.iptv.kind, query: state.iptv.query,
        openGroup: state.iptv.openGroup, openSeries: state.iptv.openSeries,
        editing: state.iptv.editing,
        customId: state.iptv.customId,
        customEditing: state.iptv.customEditing,
        playlistId: state.iptv.browse ? state.iptv.browse.playlist.id : null,
      };
    default:
      return {};
  }
}

function restoreUi(tab, ui) {
  if (!ui) return;
  if (tab === 'home') {
    if (ui.statusFilter) {
      state.statusFilter = ui.statusFilter;
      document.querySelectorAll('.side-match').forEach((x) =>
        x.classList.toggle('active', x.dataset.status === ui.statusFilter));
    }
    if (ui.sportFilter) state.sportFilter = ui.sportFilter;
    state.homeQuery = ui.query || '';
    setPageSearchValue(els.homeSearch, els.homeSearchClear, state.homeQuery);
    state.expandedGroups = new Set(ui.expandedGroups || []);
    buildSportChips();
  } else if (tab === 'channels') {
    if (ui.category) state.channelCategory = ui.category;
    if (ui.view) state.channelView = ui.view;
    state.channelBroadcaster = ui.broadcaster || null;
    state.channelGroup = ui.group || 'all';
    state.channelCountry = ui.country || 'all';
    state.channelQuery = ui.query || '';
    setPageSearchValue(els.channelSearch, els.channelSearchClear, state.channelQuery);
    buildChannelChips();
  } else if (tab === 'highlights') {
    state.hlQuery = ui.query || '';
    state.hlShown = 400;
    setPageSearchValue(els.hlSearch, els.hlSearchClear, state.hlQuery);
  } else if (tab === 'scores') {
    if (ui.filter) state.scoreFilter = ui.filter;
    if (ui.dateOffset != null) state.scoreDateOffset = ui.dateOffset;
    syncScoreControls();
  } else if (tab === 'iptv') {
    if (ui.kind) state.iptv.kind = ui.kind;
    state.iptv.query = ui.query || '';
    setPageSearchValue(els.iptvSearch, els.iptvSearchClear, state.iptv.query);
    state.iptv.openGroup = ui.openGroup || null;
    state.iptv.openSeries = ui.openSeries || null;
    state.iptv.editing = ui.editing || null;
    state.iptv.customId = ui.customId || null;
    state.iptv.customEditing = ui.customEditing || null;
  }
}

function viewEntry(tab, sub) {
  return {
    kind: 'view', tab,
    sub: tab === 'iptv' ? (sub || iptvSubNow()) : null,
    scroll: 0, ui: snapshotUi(tab),
  };
}
function playerEntry(play) {
  return { kind: 'player', plays: [play], activeSlot: 0, mode: 'watch' };
}
function activePlay(entry) {
  return entry && entry.plays ? entry.plays[entry.activeSlot || 0] : null;
}

const navStack = [{ kind: 'view', tab: 'home', sub: null, scroll: 0, ui: null }];
let navIdx = 0;
let navSeq = 0;
let suppressOnClose = false;

function syncNavButtons() {
  if (els.btnBack) els.btnBack.disabled = navIdx <= 0;
  if (els.btnForward) els.btnForward.disabled = navIdx >= navStack.length - 1;
}

// Capture-on-leave: scroll + ui into the entry being left. The
// player entry captures the live server index + mode, so Forward
// re-opens the server the user actually ended on, not the first.
function captureEntry(entry) {
  if (!entry) return;
  if (entry.kind === 'view') {
    if (entry.tab !== state.tab) return;
    // Watch page over this view: the scroll on screen is the watch
    // page's, not the preserved view's underneath.
    entry.scroll = watchMounted()
      ? watchSession.underScroll || 0
      : (entry.tab === 'scores' && scoreMatchOpen)
        ? scoreMatchOpen.scroll || 0
        : els.mainScroll ? els.mainScroll.scrollTop || 0 : 0;
    entry.ui = snapshotUi(entry.tab);
    if (entry.tab === 'iptv') entry.sub = iptvSubNow();
  } else if (entry.kind === 'player') {
    const play = activePlay(entry);
    const P = playerApi();
    // ctx survives close, so the final server index is capturable
    // from onPlayerClosed too, not only while still open.
    if (play && P && P.ctx && P.ctx.key === play.key) {
      if (P.ctx.streamIndex != null) play.index = P.ctx.streamIndex;
      if (isMiniOpen()) entry.mode = 'mini';
      else if (isFullOpen()) entry.mode = 'watch';
    }
  }
}
function captureCurrent() {
  captureEntry(navStack[navIdx]);
  // Sidebar filters can change while the full player is current; the
  // view underneath should still capture them for the step back.
  const cur = navStack[navIdx];
  if (cur && cur.kind === 'player') {
    const below = navStack[navIdx - 1];
    if (below && below.kind === 'view' && below.tab === state.tab) {
      below.ui = snapshotUi(below.tab);
      if (below.tab === 'iptv') below.sub = iptvSubNow();
    }
  }
}
// Filters/search replace the current entry (debounced), never push.
const scheduleNavReplace = debounce(() => captureCurrent(), 250);

function restoreScroll(entry, seq) {
  const apply = () => {
    if (seq !== navSeq) return;
    if (els.mainScroll) els.mainScroll.scrollTop = entry.scroll || 0;
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(apply);
  else setTimeout(apply, 0);
  // Async list loads (events/browse) can land after the first frame
  // and grow the page under the restored offset; one late retry
  // while this navigation is still current.
  setTimeout(apply, 350);
}

function switchTab(tab, navEntry, seq) {
  const prevTab = state.tab;
  if (prevTab === 'scores' && tab !== 'scores' && scoreMatchOpen) {
    closeScoreMatch(true);
  }
  // If a source ever lacks Highlights/Channels, a back/forward entry
  // for that tab lands on Home instead.
  if (!sourceHasHighlights() && tab === 'highlights') tab = 'home';
  if (!sourceHasChannels() && tab === 'channels') tab = 'home';
  if (state.tab !== tab && els.mainScroll && !watchMounted()) {
    tabScroll[state.tab] = els.mainScroll.scrollTop || 0;
  }
  // Any tab switch leaves the watch page (applyNav already entered
  // mini or closed the player); the VIEWS loop below hides it.
  if (watchMounted()) unmountWatchPage();
  state.tab = tab;
  // Pending chunks for a surface being left are cancelled: building
  // hundreds of hidden cards is the waste chunking exists to avoid.
  // Their renderedKey was never stamped, so re-entry re-renders.
  if (tab !== 'home') cancelProgressive('home');
  if (tab !== 'channels') cancelProgressive('channels');
  if (tab !== 'iptv') cancelProgressive('iptv');
  if (tab !== 'highlights') cancelProgressive('highlights');
  els.sideTabs.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  // The sidebar MATCHES section filters home events only, so it hides
  // on the other tabs.
  const homeOnly = tab === 'home';
  if (els.sideMatches) els.sideMatches.classList.toggle('hidden', !homeOnly || !sourceHasSections());
  // Cached sections + toggle only prev/current: walking every view
  // and forcing style work on hidden pages taxed each switch.
  if (!switchTab._secs) {
    switchTab._secs = {};
    Object.entries(VIEWS).forEach(([key, id]) => { switchTab._secs[key] = $(id); });
  }
  const prevSec = switchTab._secs[prevTab];
  const sec = switchTab._secs[tab];
  if (prevSec && prevTab !== tab && prevTab !== 'settings') prevSec.classList.add('hidden');
  if (sec && tab !== 'settings') {
    sec.classList.remove('hidden');
    sec.classList.remove('view-enter');
    if (!visitedTabs.has(tab)) visitedTabs.add(tab);
    /* AniFam page-enter + arrive cascade on route change only;
       deferred one frame so the page paints before animation
       tagging walks the DOM. */
    if (prevTab !== tab) {
      const enter = () => {
        if (state.tab !== tab) return;
        const v = VAF();
        if (v) v.pageEnter(sec);
        else { void sec.offsetWidth; sec.classList.add('view-enter'); }
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(enter);
      else enter();
    }
  }
  if (navEntry && navEntry.ui) restoreUi(tab, navEntry.ui);
  if (tab === 'channels' && !state.loaded.channels) loadChannels(false);
  if (tab === 'highlights' && !state.loaded.highlights) loadHighlights(false);
  if (tab === 'scores') loadScores(false, true); // entering: day-rollover resets to Today
  if (tab === 'favourites') {
    // Dedicated page (v0.4.33): paint from what is already
    // loaded, fetch the rest behind it, repaint when it lands.
    renderFavouritesPage();
    const again = () => { if (state.tab === 'favourites') renderFavouritesPage(); };
    if (!state.loaded.home) loadEvents(false).then(again).catch(() => {});
    if (!state.loaded.channels && sourceHasChannels()) {
      loadChannels(false).then(again).catch(() => {});
    }
    if (!state.loaded.highlights && sourceHasHighlights()) {
      loadHighlights(false).then(again).catch(() => {});
    }
  }
  if (tab === 'iptv') {
    // No longer forced to the playlist list: the entry (or the last
    // sub-view, for a plain tab click) decides where IPTV opens.
    const sub = navEntry ? (navEntry.sub || 'list') : iptvSubNow();
    state.iptv.sub = sub;
    showIptvSub(sub);
    if (sub === 'list') {
      // Custom playlists are local: paint them instantly, the
      // source list fills in behind them.
      renderCustomList();
      if (!state.loaded.iptv) loadIptvPlaylists();
      else renderIptvList();
    } else if (sub === 'browse') {
      ensureIptvBrowse(navEntry, seq);
    } else if (sub === 'customBrowse') {
      renderCustomBrowse();
      ensureCustomBrowseFacts();
    } else if (sub === 'customForm') {
      // Back/forward into the form: re-prepare only when it now
      // edits a different playlist than the DOM was built for, so
      // a typed name survives the round trip.
      if (customFormFor !== (state.iptv.customEditing || null)) {
        prepareCustomForm(state.iptv.customEditing || null);
      }
    }
    // Source forms: the DOM was prepared when the form was opened
    // and persists across back/forward; nothing to reload.
  }
  // Live list: refetch on entering the Live tab when the last fetch is
  // over a minute old, so newly live matches and newly added servers
  // appear without waiting out the 1-hour disk cache.
  if (tab === 'home') {
    // Cached rows are already in the DOM: show them instantly and
    // refresh behind them when stale. Only a changed render key
    // (filter/search/favourites moved while away) re-renders.
    if (dirtyRender.home || renderedKey.home !== homeRenderKey()) {
      dirtyRender.home = false;
      renderEvents();
    }
    if (!state.loaded.home || Date.now() - state.eventsFetchedAt > 60000) loadEvents(true);
  }
  if (tab === 'channels' && state.loaded.channels
      && (dirtyRender.channels || renderedKey.channels !== channelsRenderKey())) {
    dirtyRender.channels = false;
    renderChannels();
  }
  if (tab === 'highlights' && state.loaded.highlights
      && (dirtyRender.highlights || renderedKey.highlights !== highlightsRenderKey())) {
    dirtyRender.highlights = false;
    renderHighlights();
  }
  if (tab === 'settings') {
    loadProxySettings();
    loadHighlightCacheInfo();
  }
  if (!watchMounted()) restoreBrowseArtContext();
  // Cached DOM is already laid out, so the remembered offset can
  // apply in this same frame (restoreScroll's rAF retry still
  // covers async first loads that grow the page afterwards).
  if (navEntry && els.mainScroll) els.mainScroll.scrollTop = navEntry.scroll || 0;
  scheduleLatencyMeasureAfterPaint();
}

// The card/row button that opened the player keeps keyboard focus,
// and the player's Space handler deliberately leaves Space to a
// focused button — so Space after opening re-triggered the card
// instead of pausing. Blur whatever has focus when the full player
// takes over (never a text field the user is typing in — those are
// not how the player opens, but guard anyway); Space then toggles
// pause as expected.
function blurActiveForPlayer() {
  const ae = document.activeElement;
  if (!ae || ae === document.body || typeof ae.blur !== 'function') return;
  const tag = (ae.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable) return;
  ae.blur();
}

function openPlayerEntry(play) {
  const P = playerApi();
  if (!P) { toast('Player is not available.'); return; }
  blurActiveForPlayer();
  // Watch page first, so the root is in the slot before P.open
  // unhides it. Zap while mini-browsing sets _mountWatch=false:
  // the session updates, the browsing page stays on screen.
  const mountWatch = play._mountWatch !== false;
  delete play._mountWatch;
  if (mountWatch) mountWatchPage(play);
  else setWatchSession(play);
  // Zap provider follows the descriptor: set BEFORE P.open so the
  // player's media-key registration sees next/previous track.
  setZapContext(play.zap || null);
  if (P.setQualityPref) P.setQualityPref(state.qualityPref, state.forceLow);
  applyBufferPref();
  // One-shot fastest-server auto-pick: consumed on first open so
  // Forward re-opens the server the user ended on (manual switch
  // preserved), never re-races over their choice.
  const autoPick = play.autoPick || null;
  play.autoPick = null;
  P.open({
    title: play.title, sub: play.sub, isLive: play.isLive,
    streams: play.streams, streamIndex: play.index || 0,
    reconnect: !!play.reconnect, key: play.key, autoPick,
  });
  if (mountWatch) { paintWatchPage(); syncWatchPlaceholder(); }
}

// Drop the (single) player entry wherever it sits — opening a new
// stream supersedes the old one, so Back never re-opens it. (A player
// close is different: onPlayerClosed steps back but keeps the entry
// for Forward — see below.)
function removePlayerEntry() {
  const at = navStack.findIndex((e) => e.kind === 'player');
  if (at < 0) return;
  navStack.splice(at, 1);
  if (at <= navIdx) navIdx--;
  if (navIdx < 0) navIdx = 0;
  syncNavButtons();
}

function samePlace(a, b) {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'player') {
    const pa = activePlay(a);
    const pb = activePlay(b);
    return !!(pa && pb && pa.key === pb.key);
  }
  if (a.tab !== b.tab) return false;
  if (a.tab === 'channels') {
    const ca = a.ui || {}; const cb = b.ui || {};
    return (ca.category || 'all') === (cb.category || 'all')
      && (ca.view || 'boxes') === (cb.view || 'boxes')
      && (ca.broadcaster || null) === (cb.broadcaster || null);
  }
  if (a.tab !== 'iptv') return true;
  if ((a.sub || 'list') !== (b.sub || 'list')) return false;
  const ua = a.ui || {};
  const ub = b.ui || {};
  if (a.sub === 'browse') return ua.playlistId === ub.playlistId;
  if (a.sub === 'customBrowse') return (ua.customId || null) === (ub.customId || null);
  if (a.sub === 'customForm') return (ua.customEditing || null) === (ub.customEditing || null);
  if (a.sub === 'm3u' || a.sub === 'xtream') return (ua.editing || null) === (ub.editing || null);
  return true;
}

function applyNav(entry, via) {
  if (!entry) return;
  const seq = ++navSeq;
  if (entry.kind === 'player') {
    const play = activePlay(entry);
    const P = playerApi();
    if (play && P && P._mvAdopted && P.ctx && P.ctx.key === play.key) {
      // Adopted multi-view tile: the watch page remounts with its
      // placeholder; expanding the tile lands back in the slot.
      entry.mode = 'watch';
      mountWatchPage(play, { restoreScroll: true });
    } else if (play && playerKeyNow() === play.key && (isFullOpen() || isMiniOpen())) {
      // Same stream already playing: mini restore is just exiting
      // mini (the hook remounts the watch page) — never a reload.
      entry.mode = 'watch';
      if (isMiniOpen()) exitMiniPlayer();
      else if (!watchMounted()) mountWatchPage(play, { restoreScroll: true });
    } else if (play) {
      entry.mode = 'watch';
      openPlayerEntry(play);
    }
    syncNavButtons();
    return;
  }
  const pe = navStack.find((e) => e.kind === 'player');
  if (isFullOpen()) {
    if (via === 'back' || via === 'close') {
      // Back from the watch page closes to the preserved view
      // (Forward re-opens); suppression stops onClose stepping a
      // second time. switchTab unmounts the watch page.
      suppressOnClose = true;
      try { playerApi().close(); } finally { suppressOnClose = false; }
      if (pe) pe.mode = 'closed';
    } else {
      // Navigate-away (tab click / Forward to a browsed view):
      // AniFam mini, never a kill. switchTab unmounts the watch
      // page and detaches the root, so the mini card floats over
      // the browsing page.
      enterMiniPlayer();
      if (pe) pe.mode = 'mini';
    }
  } else if (isMiniOpen() && pe) {
    pe.mode = 'mini'; // mini placeholder / browsing: stays mini
  }
  switchTab(entry.tab, entry, seq);
  syncNavButtons();
  restoreScroll(entry, seq);
}

function pushNav(entry, opts) {
  if (!opts || !opts.skipCapture) captureCurrent();
  const cur = navStack[navIdx];
  if (cur && samePlace(cur, entry)) {
    // Collapse consecutive identical places. Re-playing the stream
    // that is already mini restores it (pointer moves, Forward kept).
    if (entry.kind === 'player') { restorePlayerEntry(); return cur; }
    cur.ui = entry.ui;
    cur.sub = entry.sub;
    applyNav(cur, 'push');
    return cur;
  }
  if (entry.kind === 'player') removePlayerEntry();
  navStack.length = navIdx + 1;
  entry._fresh = true;
  navStack.push(entry);
  navIdx = navStack.length - 1;
  while (navStack.length > 50) { navStack.shift(); navIdx--; }
  applyNav(entry, 'push');
  return entry;
}

function goTab(tab) {
  const cur = navStack[navIdx];
  if (cur && cur.kind === 'view' && cur.tab === tab) {
    // Clicking IPTV while inside a sub-view goes to the playlist
    // list (a place); clicking the active tab otherwise re-renders
    // in place — no duplicate history entry, scroll kept.
    if (tab === 'iptv' && cur.sub && cur.sub !== 'list') {
      pushNav(viewEntry('iptv', 'list'));
      return;
    }
    captureCurrent();
    if (tab === 'scores' && scoreMatchOpen) closeScoreMatch(true);
    switchTab(tab);
    syncNavButtons();
    return;
  }
  const entry = viewEntry(tab, tab === 'iptv' ? iptvSubNow() : null);
  entry.scroll = tabScroll[tab] || 0;
  pushNav(entry);
}

function goBack() {
  if (navIdx <= 0) {
    if (isFullOpen()) playerApi().close();
    return;
  }
  captureCurrent();
  navIdx--;
  applyNav(navStack[navIdx], 'back');
}

function goForward() {
  if (navIdx >= navStack.length - 1) return;
  captureCurrent();
  navIdx++;
  applyNav(navStack[navIdx], 'forward');
}

// Mini restore (the mini bar button, or re-playing the same stream):
// move the pointer onto the player entry WITHOUT truncating the
// forward entries browsed in mini mode.
function restorePlayerEntry() {
  const at = navStack.findIndex((e) => e.kind === 'player');
  if (at < 0) return false;
  if (at !== navIdx) {
    captureCurrent();
    navIdx = at;
  }
  navStack[at].mode = 'watch';
  const P = playerApi();
  if (isMiniOpen() || (P && P._mvAdopted)) exitMiniPlayer();
  else if (activePlay(navStack[at]) && !watchMounted()) {
    mountWatchPage(activePlay(navStack[at]), { restoreScroll: true });
  }
  syncNavButtons();
  return true;
}

// The player's own close paths (its back button, mini close, stop
// key) are a Back step. If the player entry is CURRENT, step back
// AND apply the view below (sub/scroll/ui restore — the pointer-only
// step was the desync), keeping the entry for Forward. If it is NOT
// current (mini closed while browsing), the entry is stale: remove
// it so Back never re-opens a dead player.
// (applyNav's own close is suppressed — see suppressOnClose.)
function onPlayerClosed() {
  setZapContext(null); // no player, no channel list to zap
  if (suppressOnClose) return;
  // Mini close / player back / stop: the watch page leaves with
  // the player (applyNav's suppressed close unmounts via
  // switchTab instead, so this never double-runs).
  unmountWatchPage();
  const at = navStack.findIndex((e) => e.kind === 'player');
  if (at < 0) return;
  captureEntry(navStack[at]); // final server index, for Forward
  navStack[at].mode = 'closed';
  if (at === navIdx) {
    if (navIdx > 0) {
      navIdx--;
      applyNav(navStack[navIdx], 'close');
    } else {
      navStack.splice(at, 1);
      const home = viewEntry('home');
      navStack.push(home);
      navIdx = navStack.length - 1;
      applyNav(home, 'close');
    }
  } else {
    navStack.splice(at, 1);
    if (at < navIdx) navIdx--;
    syncNavButtons();
  }
}
if (window.VertexPlayer) window.VertexPlayer.onClose = onPlayerClosed;

// Transient layers eat the first Back: search dropdown, player
// settings sheet, multi-view. Only then does history move.
function closeTransientLayer() {
  if (isSourceMenuOpen()) {
    closeSourceMenu(false);
    return true;
  }
  if (isCardMenuOpen()) {
    closeCardMenu(false);
    return true;
  }
  if (isCustomPickerOpen()) {
    closeCustomPicker();
    return true;
  }
  if (isCatchupOpen()) {
    closeCatchup();
    return true;
  }
  if (els.globalSearchResults && !els.globalSearchResults.classList.contains('hidden')) {
    gsClose();
    return true;
  }
  const P = playerApi();
  if (P && P.menuOpen && typeof P.closeMenu === 'function') {
    P.closeMenu();
    return true;
  }
  if (window.MultiView && typeof window.MultiView.isOpen === 'function' && window.MultiView.isOpen()) {
    // Back asks first (Close all / Minimize / Cancel); with the
    // add-stream picker up, Back closes only the picker.
    if (typeof window.MultiView.requestExit === 'function') window.MultiView.requestExit();
    else window.MultiView.close();
    return true;
  }
  return false;
}
function navBackAction() {
  if (closeTransientLayer()) return;
  if (isScoreMatchOpen()) { closeScoreMatch(true); return; }
  goBack();
}
function navForwardAction() { if (!closeTransientLayer()) goForward(); }

// Test / integrator hook: the live stack + drivers (tests/nav.test.js).
window.VertexNav = {
  stack: () => navStack,
  index: () => navIdx,
  goTab, goBack, goForward, pushNav, applyNav, onPlayerClosed,
  restorePlayerEntry, captureCurrent, state,
};


// --- Favourites page (v0.4.33) -----------------------------------------
// Dedicated page replacing the sidebar hold/toggle filter:
// clicking Favourites opens this page directly. Every stored
// favourite kind is listed grouped — followed teams, their
// matches (plus any saved ev: keys), starred channels,
// starred highlights (hl: keys), IPTV favourite snapshots and
// custom-playlist channels. Click plays/opens exactly like the
// item's home surface; the filled star removes it there.
// Stored data is untouched by the redesign (same localStorage
// keys: vertex.favs / vertex.followedTeams / vertex.iptvFavs /
// vertex.customPlaylists) and the backup export/import carries
// all four (collectFavouritesBackup / mergeFavouritesBackup).
let mockFavouritesSeeded = false;
function seedMockFavourites() {
  // Screenshot/mock harness only (?mockFavourites=1): one of
  // each kind so the grouped page can be exercised without a
  // desktop shell. Demo data, labelled in the status line.
  if (!MOCK || mockFavouritesSeeded) return;
  if (new URLSearchParams(location.search).get('mockFavourites') !== '1') return;
  mockFavouritesSeeded = true;
  state.favourites.add('ch:c1');
  state.favourites.add('hl:hl1');
  if (!isFollowedTeam('Real Madrid')) followedTeams = followedTeams.concat('Real Madrid');
  const iptvItem = { id: 'iptv-demo-1', name: 'Demo Sports HD', group: 'Sports', logo: '' };
  iptvFavs[iptvFavKey('demo-pl', iptvItem.id)] =
    iptvFavSnapshot(iptvItem, 'demo-pl', 'Demo IPTV');
  if (!customPlaylists().some((pl) => pl.id === 'demo-custom')) {
    customStore.playlists.push({
      id: 'demo-custom', name: 'La Liga', createdAt: Date.now(),
      updatedAt: Date.now(),
      items: [normalizeCustomEntry({
        source: 'krira', feedSource: state.source, channelId: 'c2',
        name: 'Sky Sports Football', category: 'Football', logo: '',
      })].filter(Boolean),
    });
  }
}

function favouritesGroups() {
  seedMockFavourites();
  const groups = [];
  const push = (title, items) => { if (items.length) groups.push({ title, items }); };

  push('Favourite teams', followedTeams.map((team) => ({
    title: team,
    sub: 'Team — tap for their scores',
    logo: '',
    onOpen: () => {
      state.scoreFilter = 'favourites';
      state.scoresCap = 60;
      goTab('scores');
    },
    onRemove: () => toggleFollowTeam(team),
    removeLabel: `Remove ${team} from favourites`,
  })));

  push('Followed on Scores', (typeof scoreFollows !== 'undefined'
    ? scoreFollows : []).map((f) => ({
    title: f.name,
    sub: f.type === 'player' ? 'Player — tap to open' : 'Team — tap to open',
    logo: f.logo || '',
    onOpen: () => {
      goTab('scores');
      if (f.type === 'player') openScorePlayer(f.id);
      else openScoreTeam(f.id);
    },
    onRemove: () => { toggleScoreFollow(f.type, f.id, f.name, f.logo); renderFavouritesPage(); },
    removeLabel: 'Unfollow ' + f.name,
  })));

  const seenEv = new Set();
  const matchItems = [];
  ['live', 'upcoming', 'ended'].forEach((status) => {
    (state.events[status] || []).forEach((ev) => {
      const saved = state.favourites.has('ev:' + ev.id);
      if (!saved && !eventFollowed(ev)) return;
      if (seenEv.has(String(ev.id))) return;
      seenEv.add(String(ev.id));
      const t1 = (ev.team1 && ev.team1.name) || '';
      const t2 = (ev.team2 && ev.team2.name) || '';
      matchItems.push({
        title: [t1, t2].filter(Boolean).join(' vs ') || 'Match',
        sub: [ev.tournament && ev.tournament.name,
          status === 'live' ? 'Live' : fmtTime(ev)].filter(Boolean).join(' · '),
        logo: (ev.team1 && ev.team1.logo) || '',
        onOpen: () => playEventFastest(ev),
        onRemove: saved ? () => toggleFavourite('ev:' + ev.id) : null,
        removeLabel: 'Remove match from favourites',
      });
    });
  });
  push('Matches', matchItems);

  const channelKeys = [...state.favourites].filter((k) => k.startsWith('ch:'));
  const favChannels = channelKeys
    .map((key) => state.channels.find((ch) =>
      'ch:' + (ch.id != null ? ch.id : ch.name) === key))
    .filter(Boolean);
  push('Channels', channelKeys.map((key) => {
    const ch = state.channels.find((c) =>
      'ch:' + (c.id != null ? c.id : c.name) === key);
    if (!ch) {
      return {
        title: key.slice(3),
        sub: 'Channel — not in the current source list',
        logo: '', onOpen: null,
        onRemove: () => toggleFavourite(key),
        removeLabel: 'Remove channel from favourites',
      };
    }
    return {
      title: ch.name || 'Channel',
      sub: [ch.category, sourceName()].filter(Boolean).join(' · '),
      logo: ch.logo || '',
      onOpen: () => openChannelStreams(ch,
        channelZapContext(favChannels, favChannels.indexOf(ch))),
      onRemove: () => toggleFavourite(key),
      removeLabel: `Remove ${ch.name || 'channel'} from favourites`,
    };
  }));

  const hlKeys = [...state.favourites].filter((k) => k.startsWith('hl:'));
  push('Highlights', hlKeys.map((key) => {
    const h = state.highlights.find((x) => 'hl:' + x.id === key);
    if (!h) {
      return {
        title: key.slice(3),
        sub: 'Highlight — not in the current list',
        logo: '', onOpen: null,
        onRemove: () => toggleFavourite(key),
        removeLabel: 'Remove highlight from favourites',
      };
    }
    const f = hlFields(h);
    return {
      title: f.title,
      sub: [f.tourn, f.date].filter(Boolean).join(' · '),
      logo: f.thumb || '',
      onOpen: () => playHighlight(h),
      onRemove: () => toggleFavourite(key),
      removeLabel: 'Remove highlight from favourites',
    };
  }));

  push('IPTV', iptvFavList().map((fav) => ({
    title: fav.name || 'Channel',
    sub: [fav.playlistTitle || 'IPTV', fav.group].filter(Boolean).join(' · '),
    logo: fav.logo || '',
    onOpen: () => playIptvItem(iptvFavItem(fav), 'live',
      fav.playlistTitle || 'IPTV', fav.playlistId),
    onRemove: () => toggleIptvFav(iptvFavItem(fav), fav.playlistId,
      fav.playlistTitle),
    removeLabel: `Remove ${fav.name || 'channel'} from favourites`,
  })));

  const customItems = [];
  customPlaylists().forEach((pl) => {
    pl.items.forEach((entry, idx) => {
      customItems.push({
        title: entry.name || 'Channel',
        sub: [pl.name, entry.category || entry.group].filter(Boolean).join(' · '),
        logo: entry.logo || '',
        onOpen: () => playCustomEntry(pl, entry, idx),
        onRemove: () => {
          if (removeChannelFromCustomPlaylist(pl.id, entry.key)) {
            toast(`Removed ${entry.name} from ${pl.name}.`);
            renderFavouritesPage();
          }
        },
        removeLabel: `Remove ${entry.name || 'channel'} from ${pl.name}`,
      });
    });
  });
  push('Custom playlists', customItems);

  // Any other saved key kind stays visible and removable —
  // nothing stored is silently dropped by the redesign.
  const known = (k) => k.startsWith('ch:') || k.startsWith('hl:')
    || k.startsWith('ev:');
  push('Saved', [...state.favourites].filter((k) => !known(k)).map((key) => ({
    title: key, sub: 'Saved item', logo: '', onOpen: null,
    onRemove: () => toggleFavourite(key),
    removeLabel: 'Remove from favourites',
  })));

  return groups;
}

function renderFavouritesPage() {
  if (!els.favList) return;
  const groups = favouritesGroups();
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  if (els.favStatus) {
    els.favStatus.textContent = total
      ? total + ' favourite' + (total === 1 ? '' : 's')
        + (MOCK ? ' · demo data (no desktop shell)' : '')
      : '';
  }
  els.favList.innerHTML = '';
  if (!total) {
    quietEmptyInto(els.favEmpty, 'No favourites yet.',
      'Star a channel, follow a team from a match menu, or save '
      + 'an IPTV channel — it will show up here.', 'star');
    return;
  }
  els.favEmpty.classList.add('hidden');
  const frag = document.createDocumentFragment();
  groups.forEach((g) => {
    const sec = document.createElement('div');
    sec.className = 'score-group';
    sec.innerHTML = '<div class="score-group-head">'
      + '<span class="score-league-badge" style="background:hsl('
      + crestHue(g.title) + ',45%,30%)">'
      + esc(scoreLeagueBadge(g.title, '')) + '</span>'
      + '<span class="score-league-name">' + esc(g.title) + '</span>'
      + '<span class="score-league-country">· ' + g.items.length + '</span>'
      + '</div>';
    g.items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'score-row fav-row';
      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'fav-main';
      main.disabled = !item.onOpen;
      main.innerHTML = scoreCrestHtml(item.title, item.logo)
        + '<span class="fav-text"><span class="team-name">'
        + esc(item.title) + '</span>'
        + (item.sub
          ? '<span class="fav-sub">' + esc(item.sub) + '</span>' : '')
        + '</span>';
      if (item.onOpen) main.addEventListener('click', item.onOpen);
      row.appendChild(main);
      if (item.onRemove) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'fav-remove';
        remove.title = item.removeLabel || 'Remove from favourites';
        remove.setAttribute('aria-label', remove.title);
        remove.innerHTML = starSvg(true, 18);
        remove.addEventListener('click', (e) => {
          e.stopPropagation();
          item.onRemove();
        });
        row.appendChild(remove);
      }
      sec.appendChild(row);
    });
    frag.appendChild(sec);
  });
  els.favList.appendChild(frag);
}

// Backup carries favourites too (v0.4.33): the four local
// stores ride inside the loaded-data bundle under `favourites`;
// import unions them in — nothing already saved is removed.
function collectFavouritesBackup() {
  return {
    favourites: [...state.favourites],
    followedTeams: [...followedTeams],
    iptvFavs: JSON.parse(JSON.stringify(iptvFavs)),
    customPlaylists: JSON.parse(JSON.stringify(customStore)),
  };
}
function mergeFavouritesBackup(data) {
  const counts = { favourites: 0, teams: 0, iptv: 0, custom: 0 };
  if (!data || typeof data !== 'object') return counts;
  if (Array.isArray(data.favourites)) {
    data.favourites.forEach((key) => {
      if (typeof key === 'string' && key && !/^(ev|ch|hl):(?!crexify:|maxliv:|playz:|meda:|livxow:)[a-z]+:/i.test(key) && !state.favourites.has(key)) {
        state.favourites.add(key);
        counts.favourites++;
      }
    });
    if (counts.favourites) saveFavs();
  }
  if (Array.isArray(data.followedTeams)) {
    data.followedTeams.forEach((team) => {
      if (typeof team === 'string' && team.trim() && !isFollowedTeam(team)) {
        followedTeams = followedTeams.concat(team.trim());
        counts.teams++;
      }
    });
    if (counts.teams) {
      saveJsonStore(FOLLOW_KEY, followedTeams);
      syncAutoReminders();
    }
  }
  if (data.iptvFavs && typeof data.iptvFavs === 'object'
      && !Array.isArray(data.iptvFavs)) {
    Object.values(data.iptvFavs).forEach((fav) => {
      if (!fav || fav.playlistId == null || fav.itemId == null) return;
      const key = iptvFavKey(fav.playlistId, fav.itemId);
      if (iptvFavs[key]) return;
      iptvFavs[key] = iptvFavSnapshot(
        { id: fav.itemId, name: fav.name, group: fav.group,
          logo: fav.logo, hasArchive: fav.hasArchive,
          archiveDays: fav.archiveDays },
        fav.playlistId, fav.playlistTitle, fav.addedAt);
      counts.iptv++;
    });
    if (counts.iptv) saveJsonStore(IPTV_FAV_KEY, iptvFavs);
  }
  const incoming = normalizeCustomPlaylists(data.customPlaylists);
  incoming.playlists.forEach((pl) => {
    const existing = findCustomPlaylist(pl.id);
    if (!existing) {
      customStore.playlists.push(pl);
      counts.custom += pl.items.length;
      return;
    }
    pl.items.forEach((entry) => {
      if (!existing.items.some((e) => e.key === entry.key)) {
        existing.items.push(entry);
        counts.custom++;
      }
    });
  });
  if (counts.custom) saveCustomPlaylists();
  const added = counts.favourites + counts.teams + counts.iptv + counts.custom;
  if (added) {
    state.favVersion++;
    if (state.tab === 'favourites') renderFavouritesPage();
  }
  return counts;
}

// Test / integrator hook for the W7 features (tests/app.features.test.js).
window.VertexFeatures = {
  iptvFavs: () => iptvFavs,
  followedTeams: () => followedTeams,
  reminders: () => reminders,
  lastReminderFired: () => lastReminderFired,
  zapContext: () => currentZapCtx,
  hlCacheState,
  isFollowedTeam, eventFollowed, pinFollowedEvents, toggleFollowTeam,
  eventKickoffMs, reminderOn, syncAutoReminders, reminderAction,
  checkReminders, toggleReminder, checkLiveFavouriteNotifications,
  favLiveNotified: () => favLiveNotified,
  iptvFavKey, isIptvFav, iptvFavList, toggleIptvFav, iptvFavItem,
  customPlaylists, findCustomPlaylist, createCustomPlaylist,
  renameCustomPlaylist, deleteCustomPlaylist, customNameError,
  normalizeCustomEntry, normalizeCustomPlaylists,
  customEntryForVertexTV, customEntryForIptv, customPlaylistContains,
  customPlaylistsContaining, addChannelToCustomPlaylist,
  removeChannelFromCustomPlaylist, moveCustomChannel,
  reorderCustomChannel, refreshCustomSnapshot, customSourceMissing,
  customEntryUnavailableReason, customPlayBuilt, customZapContext,
  playCustomEntry, openAddToPlaylistPicker, closeCustomPicker,
  isCustomPickerOpen, renderCustomList, renderCustomBrowse,
  openCustomBrowse, openCustomForm, saveCustomForm, iptvStatusLine,
  hasArchive, archiveDaysOf, normalizeCatchupPrograms,
  openCatchup, closeCatchup, isCatchupOpen, playCatchupProgram,
  createZapProvider, setZapContext, channelZapContext, iptvZapContext,
  channelPlayDescriptor, iptvPlayDescriptor, openChannelStreams, playIptvItem,
  hlProgressPct, scheduleHlCacheChecks, downloadHighlight,
  filteredEvents, gsLocalGroups, leagueRank, orderLeagueGroups, greetingForHour, homeHeroPick,
  compareHomeEvents, sortHomeEvents, subMatchGroups,
  openScoreTeam, switchTab,
  addToMultiView, renderChannels, filteredChannels, channelStatusText,
  renderIptvBrowse, iptvChannelCard, kebabButton, openCardMenu,
  closeCardMenu, isCardMenuOpen, toggleFavourite, eventKebabItems,
  blurActiveForPlayer,
  normalizeHealth, aggregateHealth, healthChipState, cardOfflineFor,
  healthEntryFor, latEntryStale, noteStreamHealth, ingestLatResult,
  measureLatency, latencyProbeOrder, latBadgeHtml, latPingStats, latQueueBadge, sortOptionsByLatency, pickPlayableIndex,
  backupFileName, backupImportMessage, latEntryKnown,
  renderFavouritesPage, favouritesGroups,
  collectFavouritesBackup, mergeFavouritesBackup,
  channelOptions, buildEventOptions, raceStreams, optionScore, optionQualityHeight,
  noteDeadHost, hostKnownDead, preconnectOrigin,
  eventMultiViewItem, channelMultiViewItem, customMultiViewItem,
  switchSource, syncSourceUi, openSourceMenu, closeSourceMenu,
  isSourceMenuOpen, sourceName, clearSourceCaches, mockInvoke,
  progressiveRender, cancelProgressive, chunkPending, chunkJobs,
  eventsSignature, channelsSignature, highlightsSignature,
  scoresSignature, patchRowScores, iptvZapItems, iptvBrowseRenderKey,
  customKeyIndexSnapshot, latScanRoots,
  payloadSig: () => payloadSig, dirtyRender: () => dirtyRender,
  renderedKey: () => renderedKey,
  iptvBrowseRenderedKey: () => iptvBrowseRenderedKey,
};

// --- watch page (AniFam v2.3.53 watch.js / styles-watch.css port) --------
// REFERENCE AniFam -> TARGET VertexTV mapping (slice 2):
//   .wp-slot            the player root moves into the page; the
//                       sidebar/topbar stay visible and usable
//   episodes panel      Servers (search + sort + .eprow cards)
//   Recommended column  Schedule (All/Live/Upcoming chips, crest
//                       pair thumbs, current match marked)
//   mini on navigate    tab/favourites/settings/source switch enter
//                       mini; placeholder in the slot while the
//                       watch page stays mounted, else the mini
//                       card floats over the browsing page
// The watch page is a layer over the underlying tab: state.tab
// never becomes 'watch', so the preserved view/scroll underneath
// is exactly what Back/close returns to. The descriptor carries
// watch:{kind,source,evId,ev snapshot|channel|highlight|item} —
// the captured source keys the schedule even after a source
// switch moves state.events to another source.

const watchSession = {
  play: null,          // current descriptor (nav player entry's)
  mounted: false,      // watch page on screen (full or placeholder)
  underScroll: 0,      // preserved view scroll under the watch page
  watchScroll: 0,      // watch page scroll, for mini restore
  chip: 'all',         // schedule chip: all | live | upcoming
  serverQuery: '',
  serverSort: 'fastest', // fastest | quality | name
  events: null,        // watch-local events (captured source != state.source)
  eventsSource: null,
  eventsAt: 0,
  fetchSeq: 0,
  scheduleById: new Map(), // rendered schedule rows, by event id
  serversBuiltFor: null,   // descriptor key the panel skeleton serves
  serverOrderFrozen: null, // stream objects in display order (anti-flicker)
  serverOrderFor: null,    // descriptor key the frozen order serves
  serverOrderDirty: true,  // explicit sort tap / new stream: re-rank once
};

function watchMounted() { return !!watchSession.mounted; }
function watchMeta(play) { return (play && play.watch) || null; }
function watchSource(play) {
  const w = watchMeta(play || watchSession.play);
  return (w && w.source) || state.source;
}

// Snapshot the render-relevant event fields: the schedule mark and
// the meta line must survive the match leaving the feed, and the
// snapshot's streams keep multiview/schedule counts real.
function snapshotWatchEvent(ev) {
  if (!ev) return null;
  const team = (t) => (t ? { name: t.name || '', logo: t.logo || '' } : null);
  return {
    id: ev.id,
    status: ev.status || '',
    team1: team(ev.team1),
    team2: team(ev.team2),
    tournament: ev.tournament
      ? { name: ev.tournament.name || '', logo: ev.tournament.logo || '' } : null,
    sport: ev.sport ? { name: ev.sport.name || '' } : null,
    start_timestamp: ev.start_timestamp || null,
    start_time_utc: ev.start_time_utc || null,
    score1: ev.score1 != null ? ev.score1 : null,
    score2: ev.score2 != null ? ev.score2 : null,
    streams: (Array.isArray(ev.streams) ? ev.streams : []).map((s) => ({
      id: s && s.id, title: (s && s.title) || '',
      stream_type: (s && s.stream_type) || '',
      has_token: s ? s.has_token : undefined,
    })),
  };
}
function watchMatchMeta(ev, source) {
  return {
    kind: 'match',
    evId: ev && ev.id != null ? String(ev.id) : null,
    source: source || state.source,
    ev: snapshotWatchEvent(ev),
  };
}

function watchPlayerRoot() { return document.getElementById('player-root'); }

// AniFam attachPlayerToWatch: root into the slot, .watch-page on,
// placeholder synced from mini state. Moving the fullscreen
// element would strand the app black, so a fullscreen root is
// left where it is (fullscreen is player-only anyway).
function attachPlayerToWatch() {
  const root = watchPlayerRoot();
  const slot = els.watchSlot;
  if (!root || !slot) return;
  if (document.fullscreenElement === root) return;
  if (root.parentNode !== slot && typeof slot.appendChild === 'function') {
    slot.appendChild(root);
  }
  root.classList.add('watch-page');
  const P = playerApi();
  // A stale fullscreen flag must not follow the player into the
  // watch slot: with _fsOn stuck true the slot exemption in
  // _syncTopBars is lost and a maximised window hides the top bar
  // + sidebar on idle, which reads as direct fullscreen on watch
  // (user report 2026-12-27). The root is in the slot here, not
  // the fullscreen element (that case returned above), so the
  // flag is provably stale.
  if (P && P._fsOn && document.fullscreenElement !== root) {
    P._fsOn = false;
    if (P._paintFullscreen) P._paintFullscreen();
    if (P._applyAspect) P._applyAspect();
  }
  if (P && P._syncPlayerTitlebar) P._syncPlayerTitlebar();
}
// AniFam detachPlayerRoot: root back to <body> (mini floats over
// the browsing page; a closed root just parks there).
function detachPlayerRoot() {
  const root = watchPlayerRoot();
  if (!root) return;
  if (document.fullscreenElement === root) return;
  root.classList.remove('watch-page');
  if (root.parentNode !== document.body
      && document.body && typeof document.body.appendChild === 'function') {
    document.body.appendChild(root);
  }
  const P = playerApi();
  if (P && P._syncPlayerTitlebar) P._syncPlayerTitlebar();
}

function setWatchSession(play) {
  if (!play) return;
  setWatchArtContext(play);
  if (!play.watch) play.watch = { kind: 'generic', source: state.source };
  const prev = watchSession.play;
  watchSession.play = play;
  if (!prev || prev.key !== play.key) {
    // A different stream: fresh panel search, schedule chip back
    // to All (the screenshot default), watch-local events keyed
    // to the new captured source.
    watchSession.serverQuery = '';
    watchSession.chip = 'all';
    watchSession.serversBuiltFor = null;
    if (watchSession.eventsSource !== watchSource(play)) {
      watchSession.events = null;
      watchSession.eventsSource = null;
      watchSession.eventsAt = 0;
    }
  }
}

// Mount (or update in place) the watch page for a descriptor.
// Already mounted (schedule click, search Watch, zap): the page
// stays exactly where it is — scroll kept, only content swaps.
// Fresh mount over a browsing page: preserve its scroll, hide the
// underlying section (state.tab unchanged), scroll to top — or
// back to the saved watch scroll on a mini restore.
function mountWatchPage(play, opts) {
  setWatchSession(play);
  const already = watchSession.mounted;
  if (!already) {
    watchSession.underScroll = els.mainScroll ? els.mainScroll.scrollTop || 0 : 0;
    watchSession.mounted = true;
    document.body.classList.add('watch-mode');
    Object.entries(VIEWS).forEach(([key, id]) => {
      if (key === 'settings') return; // popup sheet, not a page
      const sec = $(id);
      if (sec) sec.classList.toggle('hidden', key !== 'watch');
    });
    if (els.mainScroll) {
      els.mainScroll.scrollTop = (opts && opts.restoreScroll)
        ? watchSession.watchScroll || 0 : 0;
    }
  }
  attachPlayerToWatch();
  paintWatchPage();
  if (!already) {
    const v = VAF();
    if (v && els.watchView) v.pageEnter(els.watchView);
  }
  syncWatchPlaceholder();
  ensureWatchScheduleEvents(false);
}

// Leave the watch page: root detaches (mini keeps floating over
// the browsing page), the underlying section comes back. The
// caller (switchTab / applyNav / onPlayerClosed) owns which view
// shows and its scroll restore.
function unmountWatchPage() {
  if (!watchSession.mounted) return;
  restoreBrowseArtContext();
  if (els.mainScroll) watchSession.watchScroll = els.mainScroll.scrollTop || 0;
  watchSession.mounted = false;
  document.body.classList.remove('watch-mode');
  detachPlayerRoot();
  if (els.watchView) els.watchView.classList.add('hidden');
  syncWatchPlaceholder();
}

// Placeholder in the slot while playback lives elsewhere: mini
// card, or the adopted multi-view tile. AniFam copy, football
// noun; the pill restores through the nav-aware path.
function syncWatchPlaceholder() {
  const ph = els.watchMiniPlaceholder;
  if (!ph) return;
  const P = playerApi();
  const adopted = !!(P && P._mvAdopted);
  const inPip = !!(P && P._pipActive);
  const show = watchSession.mounted && !!(P && (P.mini || adopted || inPip));
  ph.hidden = !show;
  if (!show) return;
  if (els.watchMiniRestore) {
    els.watchMiniRestore.textContent = adopted
      ? 'Back to multi-view' : inPip ? 'Back from PiP' : 'Back to player';
  }
  if (els.watchMiniStrong) {
    els.watchMiniStrong.textContent = adopted
      ? 'Playing in multi-view' : inPip ? 'Playing in picture in picture' : 'Playing in the mini player';
  }
  if (els.watchMiniSpan) {
    const w = watchMeta(watchSession.play);
    const noun = w && w.kind === 'highlight' ? 'highlight'
      : w && w.kind === 'match' ? 'match' : 'stream';
    els.watchMiniSpan.textContent = adopted
      ? 'The ' + noun + ' keeps playing in its multi-view tile.'
      : inPip ? 'The ' + noun + ' keeps playing in the floating PiP window, over other apps.'
      : 'The ' + noun + ' keeps playing in the corner card.';
  }
  if (els.watchMiniPoster) {
    const art = watchArtUrl(watchSession.play);
    els.watchMiniPoster.style.backgroundImage = art
      ? 'url("' + String(art).replace(/"/g, '%22') + '")' : '';
    els.watchMiniPoster.style.backgroundColor = art ? '' : 'var(--bg-2)';
  }
}
function watchArtUrl(play) {
  const w = watchMeta(play);
  if (!w) return '';
  if (w.kind === 'match' && w.ev) {
    return (w.ev.team1 && w.ev.team1.logo)
      || (w.ev.tournament && w.ev.tournament.logo) || '';
  }
  if (w.kind === 'highlight' && w.highlight) return w.highlight.thumb || '';
  if (w.kind === 'channel' && w.channel) return w.channel.logo || '';
  if (w.kind === 'iptv' && w.item) return w.item.logo || '';
  return '';
}

// --- head: title / meta / action pills -------------------------------------

function watchCurrentEvent() {
  // Fresh feed object for the current match when it is still
  // listed (score/clock move), else the descriptor snapshot.
  const w = watchMeta(watchSession.play);
  if (!w || w.kind !== 'match') return null;
  const events = watchScheduleEvents();
  if (events && w.evId != null) {
    for (const bucket of ['live', 'upcoming', 'ended']) {
      const hit = (events[bucket] || [])
        .find((ev) => String(ev.id) === String(w.evId));
      if (hit) return hit;
    }
  }
  return w.ev;
}

function watchStatusLine(ev) {
  const status = String((ev && ev.status) || '').toLowerCase();
  const score = ev ? rowScoreFor(ev) : null;
  const scoreText = score
    ? (score.scoreText || (score.s1 + ' – ' + score.s2)) : '';
  if (status === 'live') {
    return ['Live', score && score.clock, scoreText].filter(Boolean).join(' · ');
  }
  if (status === 'ended' || status === 'finished' || status === 'ft') {
    return ['Ended', scoreText].filter(Boolean).join(' · ');
  }
  return 'Upcoming';
}

// Meta line under a LIVE chip (featured slide, watch schedule
// rows): clock + score only — the chip already says LIVE, so
// repeating "Live" here read as a duplicate (round 13). Empty
// when neither clock nor a real score is known; callers then
// show no meta line (the league pill still shows).
function featuredMetaLine(ev, scoreArg) {
  const score = scoreArg !== undefined ? scoreArg : (ev ? rowScoreFor(ev) : null);
  if (!score) return '';
  const clock = String(score.clock || '').trim();
  let scoreText = String(score.scoreText || '').trim();
  if (!scoreText && score.s1 != null && String(score.s1).trim() !== ''
      && score.s2 != null && String(score.s2).trim() !== '') {
    scoreText = String(score.s1).trim() + ' – ' + String(score.s2).trim();
  }
  if (/^[–—-]$/.test(scoreText)) scoreText = '';
  return [clock, scoreText].filter(Boolean).join(' · ');
}

function watchMetaText(play) {
  const w = watchMeta(play) || {};
  if (w.kind === 'match') {
    const ev = watchCurrentEvent() || w.ev || {};
    const league = (ev.tournament && ev.tournament.name) || '';
    return [league, watchStatusLine(ev), fmtTime(ev), sourceName(w.source)]
      .filter((x) => x && x !== '—').join(' · ');
  }
  if (w.kind === 'channel') {
    return [w.channel && w.channel.category, sourceName(w.source), 'Live']
      .filter(Boolean).join(' · ');
  }
  if (w.kind === 'highlight') {
    const h = w.highlight || {};
    return [h.tourn, h.date ? String(h.date).slice(0, 10) : '', 'Highlight']
      .filter(Boolean).join(' · ');
  }
  if (w.kind === 'iptv') {
    return [play.sub, w.iptvKind === 'live' ? 'Live' : ''].filter(Boolean).join(' · ');
  }
  if (w.kind === 'catchup') return play.sub || 'Catch-up';
  return play.sub || '';
}

function paintWatchHead() {
  const play = watchSession.play;
  if (!play) return;
  if (els.watchTitle) els.watchTitle.textContent = play.title || 'Stream';
  paintWatchMeta();
  paintWatchActions();
}
function paintWatchMeta() {
  const play = watchSession.play;
  if (!play || !els.watchMeta) return;
  els.watchMeta.textContent = watchMetaText(play);
}

function watchMultiViewItem(play) {
  const P = playerApi();
  const servers = (P && P.ctx && P.ctx.key === play.key && P.ctx.streams)
    || play.streams || [];
  const item = {
    title: play.title || 'Stream', sub: play.sub || '',
    key: play.key || null, servers,
    serverIndex: (P && P.ctx && P.ctx.key === play.key)
      ? P.ctx.streamIndex || 0 : play.index || 0,
    isLive: play.isLive !== false,
    resolve: () => {
      const cur = servers[item.serverIndex] || servers[0];
      if (!cur || typeof cur.resolve !== 'function') {
        return Promise.reject(new Error('No stream to resolve'));
      }
      if (!cur._resolved && !cur._resolveP) cur._resolveP = cur.resolve();
      return cur._resolved || cur._resolveP;
    },
  };
  return item;
}

function paintWatchActions() {
  const host = els.watchActions;
  const play = watchSession.play;
  if (!host || !play) return;
  const w = watchMeta(play) || {};
  let html = '';
  if (w.kind === 'match' && w.ev) {
    [w.ev.team1, w.ev.team2].forEach((team) => {
      const name = team && team.name;
      if (!name) return;
      const on = isFollowedTeam(name);
      html += '<button type="button" class="wp-pill' + (on ? ' on' : '')
        + '" data-watch-follow="' + esc(name) + '" aria-pressed="' + on + '">'
        + '<span class="wp-pill-ico">' + starSvg(on, 15) + '</span>'
        + (on ? 'Following ' : 'Follow ') + esc(name) + '</button>';
    });
  }
  html += '<button type="button" class="wp-pill" data-watch-mv="1">'
    + '<span class="wp-pill-ico">' + MV_SVG + '</span>Multi-view</button>';
  host.innerHTML = html;
}

// --- servers panel (= AniFam episodes) ---------------------------------------

function watchStreamQuality(stream) {
  const t = ((stream && stream.label) || '') + ' ' + ((stream && stream.sub) || '');
  const m = t.match(/\b(2160|1440|1080|720|480|360)\s*p?\b/i);
  if (m) {
    const h = Number(m[1]);
    return { height: h, label: h + 'p', plate: h >= 2160 ? '4K' : h >= 1080 ? 'FHD' : h >= 720 ? 'HD' : h + 'p' };
  }
  if (/\b(4k|uhd)\b/i.test(t)) return { height: 2160, label: '4K', plate: '4K' };
  if (/\b(fhd|full\s*hd)\b/i.test(t)) return { height: 1080, label: 'FHD', plate: 'FHD' };
  if (/\bhd\b/i.test(t)) return { height: 720, label: 'HD', plate: 'HD' };
  if (/\bsd\b/i.test(t)) return { height: 480, label: 'SD', plate: 'SD' };
  return { height: 0, label: '', plate: '' };
}
function watchFastestIndex(streams) {
  // Only the race-completion flag (markFastest, set once every
  // server has been tested or from a complete cache before Watch
  // opened). Computing it live from partial latencies made the
  // FASTEST badge hop rows while probes landed.
  let best = -1;
  (streams || []).forEach((s, i) => {
    if (!s || s.available === false || s.health === 'offline') return;
    if (s.fastest) best = i;
  });
  return best;
}
// Display order only — P.ctx.streams order (failover, settings
// popup, multi-view chips) never moves from the panel sort.
function watchServerOrder(streams, sort, query) {
  const q = String(query || '').trim().toLowerCase();
  const idx = (streams || []).map((s, i) => i).filter((i) => {
    if (!q) return true;
    const s = streams[i] || {};
    return ((s.label || '') + ' ' + (s.sub || '')).toLowerCase().includes(q);
  });
  const rank = (s) => (!s || s.available === false ? 3
    : s.health === 'offline' ? 2 : s.latencyMs != null ? 0 : 1);
  const lat = (s) => (s && s.latencyMs != null ? s.latencyMs : Infinity);
  idx.sort((a, b) => {
    const sa = streams[a];
    const sb = streams[b];
    if (sort === 'name') {
      return String((sa && sa.label) || '').localeCompare(String((sb && sb.label) || ''))
        || a - b;
    }
    if (sort === 'quality') {
      const qa = watchStreamQuality(sa).height;
      const qb = watchStreamQuality(sb).height;
      if (qa !== qb) return qb - qa;
      if (rank(sa) !== rank(sb)) return rank(sa) - rank(sb);
      return lat(sa) - lat(sb) || a - b;
    }
    // fastest: measured/health order, offline last, feed order ties
    if (rank(sa) !== rank(sb)) return rank(sa) - rank(sb);
    return lat(sa) - lat(sb) || a - b;
  });
  return idx;
}

const WATCH_SORTS = [
  { id: 'fastest', label: 'Fastest' },
  { id: 'quality', label: 'Quality' },
  { id: 'name', label: 'Name' },
];
const WATCH_SEARCH_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>';
const WATCH_SORT_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v13m0 0-3-3m3 3 3-3M17 20V7m0 0 3 3m-3-3-3 3"/></svg>';
const WATCH_PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72c0 .8.87 1.3 1.56.88l10.5-6.86a1.04 1.04 0 0 0 0-1.76L9.56 4.26A1.04 1.04 0 0 0 8 5.14z"/></svg>';

function watchStreamsNow() {
  const P = playerApi();
  const play = watchSession.play;
  if (P && P.ctx && play && P.ctx.key === play.key && Array.isArray(P.ctx.streams)) {
    return { streams: P.ctx.streams, index: P.ctx.streamIndex || 0 };
  }
  return { streams: (play && play.streams) || [], index: (play && play.index) || 0 };
}

// The panel skeleton (head/search/sort) is built once per stream
// so repaints on race/failover/health never eat the search input's
// focus or value; only the count + grid repaint.
function paintWatchServers() {
  const host = els.watchServersHost;
  const play = watchSession.play;
  if (!host || !play) return;
  if (watchSession.serversBuiltFor !== play.key) {
    watchSession.serversBuiltFor = play.key;
    const sort = WATCH_SORTS.find((s) => s.id === watchSession.serverSort)
      || WATCH_SORTS[0];
    host.innerHTML = '<div class="wp-panel wp-ep-panel">'
      + '<div class="an-sec-head"><div class="an-sec-title"><h2>Servers</h2>'
      + '<span class="an-count" data-watch-server-count></span></div>'
      + '<span class="grow"></span>'
      + '<span class="an-search-wrap"><span class="an-search-ico">'
      + WATCH_SEARCH_SVG + '</span>'
      + '<input class="an-search" type="search" placeholder="Search servers"'
      + ' aria-label="Search servers" data-watch-server-search value="'
      + esc(watchSession.serverQuery) + '"></span>'
      + '<button type="button" class="an-icon-btn" data-watch-server-sort'
      + ' title="Sort servers: ' + sort.label + '" aria-label="Sort servers: '
      + sort.label + '">' + WATCH_SORT_SVG + '<span data-watch-sort-label>'
      + sort.label + '</span></button></div>'
      + '<div class="an-eps" data-watch-server-grid></div></div>';
  }
  paintWatchServerGrid();
}

function watchServerBadgesHtml(s, i, index, fastest) {
  const q = watchStreamQuality(s);
  const offline = s.available === false || s.health === 'offline';
  const current = i === index;
  const label = s.label || ('Stream ' + (i + 1));
  const badges = [];
  if (current) badges.push('<span class="eb now">NOW PLAYING</span>');
  if (q.label && q.label !== q.plate) {
    badges.push('<span class="eb sub">' + esc(q.label) + '</span>');
  }
  const pingMs = s.pingMs != null ? s.pingMs : s.latencyMs;
  if (pingMs != null && !offline) {
    badges.push('<span class="eb">' + esc(fmtLatency(pingMs)) + '</span>');
  }
  if (i === fastest && !offline) badges.push('<span class="eb dub" title="Fastest playable-proven server">FASTEST</span>');
  if (offline) badges.push('<span class="eb offline">OFFLINE</span>');
  const sub = String(s.sub || '').trim();
  if (sub && !label.toLowerCase().includes(sub.toLowerCase())
      && sub.toLowerCase() !== q.label.toLowerCase()) {
    badges.push('<span class="eb">' + esc(sub) + '</span>');
  }
  return badges.join('');
}

// Anti-flicker (all sources): display order ranked ONCE at Watch
// open from cached measurements, then frozen. Probes update
// ms/offline/fastest badges in place; explicit sort re-ranks once.
function watchFrozenOrder(streams) {
  const play = watchSession.play;
  const key = play ? play.key : null;
  if (watchSession.serverOrderDirty
      || watchSession.serverOrderFor !== key
      || !Array.isArray(watchSession.serverOrderFrozen)) {
    watchSession.serverOrderFrozen = watchServerOrder(
      streams, watchSession.serverSort, '').map((i) => streams[i]);
    watchSession.serverOrderFor = key;
    watchSession.serverOrderDirty = false;
  }
  (streams || []).forEach((st) => {
    if (!watchSession.serverOrderFrozen.includes(st)) {
      watchSession.serverOrderFrozen.push(st);
    }
  });
  const q = String(watchSession.serverQuery || '').trim().toLowerCase();
  return watchSession.serverOrderFrozen
    .map((st) => streams.indexOf(st))
    .filter((i) => i >= 0)
    .filter((i) => {
      if (!q) return true;
      const st = streams[i] || {};
      return ((st.label || '') + ' ' + (st.sub || '')).toLowerCase().includes(q);
    });
}

function paintWatchServerGrid() {
  const host = els.watchServersHost;
  if (!host || typeof host.querySelector !== 'function') return;
  const grid = host.querySelector('[data-watch-server-grid]');
  const count = host.querySelector('[data-watch-server-count]');
  if (!grid) return;
  const { streams, index } = watchStreamsNow();
  const order = watchFrozenOrder(streams);
  const fastest = watchFastestIndex(streams);
  if (count) {
    const text = streams.length + (streams.length === 1 ? ' server' : ' servers')
      + (watchSession.serverQuery.trim()
        ? ' · ' + order.length + ' shown' : '');
    if (count.textContent !== text) count.textContent = text;
  }
  if (!order.length) {
    const empty = '<div class="wp-loading">'
      + (streams.length ? 'No servers match that search.'
        : 'No servers listed for this stream.') + '</div>';
    if (grid.innerHTML !== empty) grid.innerHTML = empty;
    return;
  }
  const rows = typeof grid.querySelectorAll === 'function'
    ? Array.from(grid.querySelectorAll('[data-watch-server]')) : [];
  const sameRows = rows.length === order.length
    && rows.every((r, pos) => Number(r.dataset.watchServer) === order[pos]);
  if (sameRows) {
    rows.forEach((row, pos) => {
      const i = order[pos];
      const s = streams[i] || {};
      const offline = s.available === false || s.health === 'offline';
      const current = i === index;
      if (row.classList) {
        row.classList.toggle('current', current);
        row.classList.toggle('is-offline', offline);
      }
      if (current) row.setAttribute('aria-current', 'true');
      else if (typeof row.removeAttribute === 'function') row.removeAttribute('aria-current');
      const badgeHost = typeof row.querySelector === 'function'
        ? row.querySelector('.eprow-badges') : null;
      if (badgeHost) {
        const html = watchServerBadgesHtml(s, i, index, fastest);
        if (badgeHost.innerHTML !== html) badgeHost.innerHTML = html;
      }
    });
    return;
  }
  grid.innerHTML = order.map((i) => {
    const s = streams[i] || {};
    const q = watchStreamQuality(s);
    const offline = s.available === false || s.health === 'offline';
    const current = i === index;
    const label = s.label || ('Stream ' + (i + 1));
    const plate = q.plate || (label.trim().charAt(0).toUpperCase() || 'S');
    return '<button type="button" class="eprow' + (current ? ' current' : '')
      + (offline ? ' is-offline' : '') + '" data-watch-server="' + i + '"'
      + (current ? ' aria-current="true"' : '')
      + ' title="' + esc(label) + '">'
      + '<span class="eprow-thumb" style="background:hsl('
      + crestHue(label) + ',55%,38%)">' + esc(plate) + '</span>'
      + '<span class="eprow-body"><span class="eprow-title">' + esc(label)
      + '</span><span class="eprow-badges">' + watchServerBadgesHtml(s, i, index, fastest) + '</span></span>'
      + '<span class="eprow-play">' + WATCH_PLAY_SVG + '</span></button>';
  }).join('');
}

// --- schedule (= AniFam Recommended) ----------------------------------------

function watchScheduleEvents() {
  const src = watchSource();
  if (src === state.source) return state.events;
  return watchSession.events;
}
// Captured-source events for the schedule. Same source: state.events
// is the list (loadEvents keeps it fresh). Another source (the user
// switched while watching): fetch that source into a watch-local
// list — home state is never disturbed.
function ensureWatchScheduleEvents(force) {
  const play = watchSession.play;
  if (!play) return Promise.resolve(null);
  const src = watchSource(play);
  if (src === state.source) {
    paintWatchSchedule();
    return Promise.resolve(state.events);
  }
  const fresh = watchSession.events && watchSession.eventsSource === src
    && Date.now() - watchSession.eventsAt < 90000;
  if (fresh && !force) { paintWatchSchedule(); return Promise.resolve(watchSession.events); }
  const seq = ++watchSession.fetchSeq;
  return invoke('get_live_events', { force: !!force, source: src })
    .then((res) => {
      if (seq !== watchSession.fetchSeq) return null;
      if (!watchSession.play || watchSource() !== src) return null;
      watchSession.events = {
        live: asArray(res && res.live),
        upcoming: asArray(res && res.upcoming),
        ended: asArray(res && res.ended),
      };
      watchSession.eventsSource = src;
      watchSession.eventsAt = Date.now();
      paintWatchSchedule();
      paintWatchMeta();
      return watchSession.events;
    })
    .catch(() => null); // snapshot row still paints; next refresh retries
}
// Before a source switch clears state.events: keep the captured
// source's list watch-local so the schedule never blanks.
function watchCaptureSourceEvents() {
  const play = watchSession.play;
  if (!play) return;
  const src = watchSource(play);
  if (src !== state.source) return;
  watchSession.events = state.events;
  watchSession.eventsSource = src;
  watchSession.eventsAt = state.eventsFetchedAt || Date.now();
}

function watchKickoffMs(ev) {
  const ts = ev && ev.start_timestamp ? ev.start_timestamp * 1000
    : ev && ev.start_time_utc ? Date.parse(ev.start_time_utc) : NaN;
  return isFinite(ts) ? ts : 0;
}
// All = live, then upcoming by kickoff, then ended recent-first.
// Cap 30, but the current match is always in: prepended from its
// snapshot when it left the feed (or fell outside the cap).
function watchScheduleItems(events, chip, currentId, snapshot) {
  const evs = events || { live: [], upcoming: [], ended: [] };
  const byKickoff = (a, b) => watchKickoffMs(a) - watchKickoffMs(b);
  const live = (evs.live || []).slice().sort(byKickoff);
  const upcoming = (evs.upcoming || []).slice().sort(byKickoff);
  const ended = (evs.ended || []).slice().sort((a, b) => byKickoff(b, a));
  let rows;
  if (chip === 'live') rows = live.map((ev) => ({ ev, bucket: 'live' }));
  else if (chip === 'upcoming') rows = upcoming.map((ev) => ({ ev, bucket: 'upcoming' }));
  else {
    rows = live.map((ev) => ({ ev, bucket: 'live' }))
      .concat(upcoming.map((ev) => ({ ev, bucket: 'upcoming' })))
      .concat(ended.map((ev) => ({ ev, bucket: 'ended' })));
  }
  const seen = new Set();
  rows = rows.filter(({ ev }) => {
    const id = String(ev && ev.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  rows = rows.slice(0, 30);
  if (currentId != null && snapshot
      && !rows.some(({ ev }) => String(ev.id) === String(currentId))) {
    const status = String(snapshot.status || '').toLowerCase();
    const bucket = status === 'live' ? 'live'
      : (status === 'ended' || status === 'finished' || status === 'ft')
        ? 'ended' : 'upcoming';
    if (chip === 'all' || chip === bucket) {
      rows = [{ ev: snapshot, bucket, snapshot: true }].concat(rows).slice(0, 30);
    }
  }
  return rows.map((r) => ({
    ...r,
    current: currentId != null && String(r.ev.id) === String(currentId),
  }));
}

function watchCrestHtml(team) {
  const name = (team && team.name) || '?';
  const letter = esc(name.trim().charAt(0).toUpperCase() || '?');
  const style = ' style="background:hsl(' + crestHue(name) + ',55%,38%)"';
  if (team && team.logo) {
    return '<img class="wp-crest" src="' + esc(team.logo) + '" alt=""'
      + ' loading="lazy" decoding="async" onerror="this.outerHTML=\''
      + '<span class=&quot;wp-crest&quot;' + style.replace(/"/g, '&quot;')
      + '>' + letter + '</span>\'">';
  }
  return '<span class="wp-crest"' + style + '>' + letter + '</span>';
}

function paintWatchSchedule() {
  const host = els.watchScheduleHost;
  const play = watchSession.play;
  if (!host || !play) return;
  const w = watchMeta(play) || {};
  const events = watchScheduleEvents();
  const currentId = w.kind === 'match' ? w.evId : null;
  const rows = watchScheduleItems(events, watchSession.chip, currentId,
    w.kind === 'match' ? w.ev : null);
  watchSession.scheduleById = new Map(rows.map((r) => [String(r.ev.id), r.ev]));
  const chips = (!sourceHasSections(watchSource(play)) ? []
    : [['all', 'All'], ['live', 'Live'], ['upcoming', 'Upcoming']])
    .map(([id, label]) => '<button type="button" class="wp-chip'
      + (watchSession.chip === id ? ' on' : '') + '" data-watch-chip="' + id
      + '" aria-pressed="' + (watchSession.chip === id) + '">' + label
      + '</button>').join('');
  let body;
  if (!events && !rows.length) {
    const v = VAF();
    body = (v && v.skeletonHtml) ? v.skeletonHtml('watch-schedule')
      : '<div class="wp-loading">Loading schedule…</div>';
  } else if (!rows.length) {
    body = '<div class="wp-loading">No '
      + (watchSession.chip === 'all' ? '' : watchSession.chip + ' ')
      + 'matches in the ' + esc(sourceName(watchSource(play))) + ' feed right now.</div>';
  } else {
    body = rows.map(({ ev, bucket, current }) => {
      const { title } = eventTitleSub(ev);
      const league = (ev.tournament && ev.tournament.name) || '';
      const nStreams = Array.isArray(ev.streams) ? ev.streams.length : 0;
      // Live rows carry a LIVE badge below, so their status text
      // drops the repeated "Live" word (same rule as featured).
      const line1 = [league, bucket === 'live' && !current
        ? featuredMetaLine(ev) : watchStatusLine(ev)].filter(Boolean).join(' · ');
      const line2 = [fmtTime(ev),
        nStreams ? nStreams + (nStreams === 1 ? ' stream' : ' streams') : '']
        .filter((x) => x && x !== '—').join(' · ');
      const badge = bucket === 'live' && !current
        ? ' <span class="eb live">LIVE</span>' : '';
      const nowBadge = current
        ? '<span class="eb now wp-rec-now">NOW PLAYING</span>' : '';
      const tint = crestHue(league || title);
      return '<button type="button" class="wp-rec' + (current ? ' current' : '')
        + '" data-watch-ev="' + esc(String(ev.id)) + '"'
        + (current ? ' aria-current="true"' : '') + '>'
        + '<span class="wp-rec-thumb" style="background:linear-gradient(135deg,'
        + 'hsl(' + tint + ',45%,26%),hsl(' + ((tint + 40) % 360) + ',45%,16%))">'
        + watchCrestHtml(ev.team1) + '<span class="wp-vs">vs</span>'
        + watchCrestHtml(ev.team2) + nowBadge + '</span>'
        + '<span class="wp-rec-body"><span class="wp-rec-title">' + esc(title)
        + '</span><span class="wp-rec-meta">' + esc(line1) + badge
        + '<br>' + esc(line2) + '</span></span></button>';
    }).join('');
  }
  host.innerHTML = '<div class="wp-chips" role="group" aria-label="Schedule filter">'
    + chips + '</div>' + body;
}

function paintWatchPage() {
  if (!watchSession.play) return;
  paintWatchHead();
  paintWatchServers();
  paintWatchSchedule();
}

// 90 s refresh while watching: scores/clock repaint without
// touching playback or scroll. Events themselves ride loadEvents
// (same source) or ensureWatchScheduleEvents (captured source).
function refreshWatchScores() {
  if (!watchSession.play) return Promise.resolve(null);
  return invoke('get_espn_scores', { date: scoresDateKey(0), allowCache: true })
    .then((res) => {
      const list = asArray(res);
      state.heroScores.football = list;
      state.rowScoreIndex.football = buildScoreIndex(list);
      if (watchSession.mounted) { paintWatchMeta(); paintWatchSchedule(); }
      return list;
    })
    .catch(() => null);
}

// --- watch wiring (delegated; rows repaint freely) ---------------------------

function wireWatchPage() {
  const page = els.watchPage;
  if (!page || page.dataset.watchWired) return;
  page.dataset.watchWired = '1';
  page.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    const follow = t.closest('[data-watch-follow]');
    if (follow) {
      toggleFollowTeam(follow.dataset.watchFollow);
      paintWatchActions();
      // Keep keyboard place only for keyboard activation
      // (detail 0): mouse click must not leave Space armed to
      // unfollow instead of pausing (bug hunt 2026-12-27).
      if (e.detail === 0) {
        const again = els.watchActions
          && els.watchActions.querySelector('[data-watch-follow="'
            + follow.dataset.watchFollow.replace(/"/g, '\\"') + '"]');
        if (again && typeof again.focus === 'function') again.focus();
      } else if (document.activeElement) document.activeElement.blur();
      return;
    }
    if (t.closest('[data-watch-mv]')) {
      if (watchSession.play) addToMultiView(watchMultiViewItem(watchSession.play));
      return;
    }
    const chip = t.closest('[data-watch-chip]');
    if (chip) {
      watchSession.chip = chip.dataset.watchChip;
      paintWatchSchedule();
      if (e.detail === 0) {
        const again = els.watchScheduleHost
          && els.watchScheduleHost.querySelector('[data-watch-chip="'
            + watchSession.chip + '"]');
        if (again && typeof again.focus === 'function') again.focus();
      } else if (document.activeElement) document.activeElement.blur();
      return;
    }
    const server = t.closest('[data-watch-server]');
    if (server) {
      const P = playerApi();
      if (P && typeof P.switchServer === 'function') {
        P.switchServer(Number(server.dataset.watchServer));
      }
      return;
    }
    const row = t.closest('[data-watch-ev]');
    if (row) {
      const ev = watchSession.scheduleById.get(String(row.dataset.watchEv));
      if (!ev) return;
      const w = watchMeta(watchSession.play) || {};
      if (w.kind === 'match' && String(ev.id) === String(w.evId)) {
        // Already playing: back to the player, no reload.
        if (isMiniOpen()) restorePlayerEntry();
        else if (els.watchSlot && typeof els.watchSlot.scrollIntoView === 'function') {
          els.watchSlot.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      // Another match: switch playback on the SAME watch page
      // (mountWatchPage updates in place; mini exits via open).
      playEventFastest(ev, watchSource());
    }
  });
  page.addEventListener('input', (e) => {
    const t = e.target;
    if (t && t.dataset && t.dataset.watchServerSearch != null) {
      watchSession.serverQuery = t.value || '';
      paintWatchServerGrid();
    }
  });
  const sortBtnHost = els.watchServersHost;
  if (sortBtnHost) {
    sortBtnHost.addEventListener('click', (e) => {
      const t = e.target;
      if (!t || typeof t.closest !== 'function') return;
      const btn = t.closest('[data-watch-server-sort]');
      if (!btn) return;
      const at = WATCH_SORTS.findIndex((s) => s.id === watchSession.serverSort);
      const next = WATCH_SORTS[(at + 1) % WATCH_SORTS.length];
      watchSession.serverSort = next.id;
      watchSession.serverOrderDirty = true; // explicit tap: re-rank once
      const label = btn.querySelector('[data-watch-sort-label]');
      if (label) label.textContent = next.label;
      btn.title = 'Sort servers: ' + next.label;
      btn.setAttribute('aria-label', 'Sort servers: ' + next.label);
      paintWatchServerGrid();
    });
  }
  if (els.watchMiniRestore) {
    els.watchMiniRestore.addEventListener('click', () => {
      const P = playerApi();
      if (P && P._mvAdopted) {
        // Adopted tile: reopen multi-view (expanding the tile
        // there restores into the slot). Restoring directly here
        // would orphan the tile session.
        if (window.MultiView && typeof window.MultiView.show === 'function') {
          window.MultiView.show();
        } else if (typeof P.restoreFromMultiView === 'function') {
          P.restoreFromMultiView('full');
        }
        return;
      }
      if (P && P._pipActive) { P.requestPipReturn(); return; }
      restorePlayerEntry();
    });
  }
  // Scroll relief (AniFam): frosted panel blur drops while moving.
  let scrollIdle = null;
  const relief = () => {
    document.body.classList.add('is-scrolling');
    clearTimeout(scrollIdle);
    scrollIdle = setTimeout(() => document.body.classList.remove('is-scrolling'), 350);
  };
  if (els.mainScroll && typeof els.mainScroll.addEventListener === 'function') {
    els.mainScroll.addEventListener('scroll', relief, { passive: true });
    els.mainScroll.addEventListener('wheel', relief, { passive: true });
  }
  const side = page.querySelector ? page.querySelector('.wp-side') : null;
  if (side && typeof side.addEventListener === 'function') {
    side.addEventListener('scroll', relief, { passive: true });
    side.addEventListener('wheel', relief, { passive: true });
  }
  // Settings is a popup over the watch page: opening it is a
  // navigate-away (AniFam), so playback drops to mini and the
  // placeholder shows behind the sheet.
  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver(() => {
      if (document.body.classList.contains('settings-open')
          && watchSession.mounted && isFullOpen()) {
        enterMiniPlayer();
      }
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
}

// Player hooks: mini transitions drive placeholder/remount from
// ANY path (player button, Esc, F, nav, multi-view), stream
// changes repaint the Servers panel, multi-view handoff/restore
// keeps the root landing back in the slot.
function wireWatchPlayerHooks() {
  const P = playerApi();
  if (!P || P._watchHooksWired) return;
  P._watchHooksWired = true;
  P.onEnterMini = () => {
    const entry = navStack.find((e) => e.kind === 'player');
    if (entry) entry.mode = 'mini';
    syncWatchPlaceholder();
    syncNavButtons();
  };
  P.onExitMini = () => {
    const entry = navStack.find((e) => e.kind === 'player');
    if (entry) entry.mode = 'watch';
    // Remount over the current page, no reload (openCount holds).
    if (watchSession.play && !watchSession.mounted) {
      mountWatchPage(watchSession.play, { restoreScroll: true });
    } else {
      attachPlayerToWatch();
      syncWatchPlaceholder();
    }
  };
  P.onStreamsChanged = () => {
    if (watchSession.mounted) paintWatchServerGrid();
  };
  P.onHandoffToMultiView = () => { syncWatchPlaceholder(); };
  P.onEnterPip = () => { syncWatchPlaceholder(); };
  P.onExitPip = () => { syncWatchPlaceholder(); };
  P.onRestoreFromMultiView = () => {
    const entry = navStack.find((e) => e.kind === 'player');
    if (entry) entry.mode = 'watch';
    if (watchSession.play && !watchSession.mounted) {
      mountWatchPage(watchSession.play, { restoreScroll: true });
    } else {
      attachPlayerToWatch();
      syncWatchPlaceholder();
    }
  };
}

window.VertexWatch = {
  session: () => watchSession,
  mounted: watchMounted,
  mount: mountWatchPage,
  unmount: unmountWatchPage,
  paint: paintWatchPage,
  paintServers: paintWatchServers,
  paintSchedule: paintWatchSchedule,
  serverOrder: watchServerOrder,
  frozenOrder: watchFrozenOrder,
  paintServerGrid: paintWatchServerGrid,
  streamQuality: watchStreamQuality,
  fastestIndex: watchFastestIndex,
  scheduleItems: watchScheduleItems,
  matchMeta: watchMatchMeta,
  snapshotEvent: snapshotWatchEvent,
  ensureScheduleEvents: ensureWatchScheduleEvents,
  statusLine: watchStatusLine,
};

// --- home: live events ------------------------------------------------------

function buildSportChips() {
  const sports = [...new Set(
    [...state.events.live, ...state.events.upcoming, ...state.events.ended]
      .map((e) => (e.sport && e.sport.name) || 'Other'),
  )].sort((a, b) => {
    /* Shihab 2026-12-28: Football, then Cricket first after
       All sports; the rest stay alphabetical (same as Android). */
    const rank = (s) => {
      const n = String(s).toLowerCase();
      if (n === 'football' || n === 'soccer') return 0;
      if (n === 'cricket') return 1;
      return 2;
    };
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  els.sportChips.innerHTML = '';
  const mk = (value, label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (state.sportFilter === value ? ' active' : '');
    b.textContent = label;
    b.onclick = () => { if (state.sportFilter === value) return; state.sportFilter = value; buildSportChips(); renderQuiet(els.eventList, renderEvents); scheduleNavReplace(); };
    return b;
  };
  els.sportChips.appendChild(mk('all', 'All sports'));
  sports.forEach((s) => els.sportChips.appendChild(mk(s, s)));
}

// Sidebar MATCHES rows are the Live / Upcoming / Ended filter (the
// v0.2.0 status pills moved here in v0.3.1). Same filter, same
// render — only the control moved.
function setStatusFilter(status) {
  state.statusFilter = status;
  document.querySelectorAll('.side-match').forEach((x) => x.classList.toggle('active', x.dataset.status === status));
  /* Home now shows Live/Upcoming/Ended sections together; the
     sidebar row jumps to its section instead of filtering. */
  const sec = document.getElementById('home-sec-' + status);
  if (sec && els.mainScroll) {
    els.mainScroll.scrollTo({ top: Math.max(0, sec.offsetTop - 12), behavior: 'smooth' });
    scheduleNavReplace();
    return;
  }
  // Quiet render (2026-12-10 flicker fix): the staggered group
  // animation painted groups visible, then blinked them out when
  // each animation-delay expired (no fill-mode backwards).
  // Tab switches now swap instantly, both sources, and start at
  // the top of the new list instead of carrying scroll over.
  renderQuiet(els.eventList, renderEvents);
  if (els.mainScroll) els.mainScroll.scrollTop = 0;
  scheduleNavReplace();
}

// Sidebar count badges show the live feed totals, not the filtered
// view — the numbers in the crop (21 / 593 / 38) are feed counts.
function updateMatchCounts() {
  if (els.countLive) els.countLive.textContent = state.events.live.length;
  if (els.countUpcoming) els.countUpcoming.textContent = state.events.upcoming.length;
  if (els.countEnded) els.countEnded.textContent = state.events.ended.length;
}

function filteredEvents(status) {
  const list = state.events[status || state.statusFilter] || [];
  const q = state.homeQuery.trim().toLowerCase();
  // No followed-team pin here (round 24): Home order is league tier
  // first on every source, followed teams only break ties inside a
  // tier (compareHomeEvents), so a followed match in a small league
  // never jumps above a top league.
  return list.filter((ev) => {
    if (state.sportFilter !== 'all' && ((ev.sport && ev.sport.name) || 'Other') !== state.sportFilter) return false;
    if (q) {
      const hay = [
        ev.team1 && ev.team1.name, ev.team2 && ev.team2.name,
        ev.tournament && ev.tournament.name, ev.sport && ev.sport.name,
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// --- row scores (v0.3.1 mini-cards) --------------------------------------
// The events feed carries no scores, so each row's big score comes
// from the Scores feed, joined on team names. Exact-name index per
// sport (O(1) per row, so a 600-row Upcoming list stays cheap); live
// rows fall back to the fuzzy join, since a live score is the one
// users watch.
function buildScoreIndex(list) {
  const idx = new Map();
  (list || []).forEach((m) => {
    const f = scoreFields(m);
    const a = normName(f.t1);
    const b = normName(f.t2);
    if (!a || !b) return;
    idx.set(a + '|' + b, m);
    idx.set(b + '|' + a, m);
  });
  return idx;
}

function rowScoreFor(ev) {
  // Some sources carry the score on the event itself; it wins over
  // the Scores-feed join (which may still add a clock below when the
  // teams match).
  const own = (ev.score1 != null && ev.score2 != null)
    ? { s1: String(ev.score1), s2: String(ev.score2), scoreText: '', clock: '' }
    : null;
  const sport = heroScoreSport(ev);
  const list = state.heroScores[sport];
  if (!list) return own;
  const idx = state.rowScoreIndex[sport];
  let m = null;
  if (idx) {
    const a = normName(ev.team1 && ev.team1.name);
    const b = normName(ev.team2 && ev.team2.name);
    m = (a && b) ? (idx.get(a + '|' + b) || null) : null;
  }
  // Live rows get the fuzzy join too — the exact index misses when
  // the feeds spell a team differently ("Man City" vs
  // "Manchester City"). Upcoming/ended lists are big, so they stay
  // exact-only; their rows show kickoff / FT without a score.
  if (!m && (ev.status || '').toLowerCase() === 'live') m = findScoreMatch(ev, list);
  if (!m) return own;
  const f = scoreFields(m);
  const elapsed = m.status && typeof m.status === 'object' ? m.status.elapsed : null;
  const clockMatch = String(f.status || '').match(/(\d+)'/);
  const clock = elapsed != null ? elapsed + "'" : (clockMatch ? clockMatch[0] : '');
  if (own) { own.clock = clock; return own; }
  return { s1: f.s1, s2: f.s2, scoreText: f.scoreText, clock };
}

// Patch scores/clocks into the rows already on screen instead of
// re-rendering the whole list when the Scores feed lands (that was a
// second full ~300-card build seconds after first paint). Rows not
// chunked in yet build with scores when their chunk runs, since
// eventCard reads rowScoreFor at build time. Returns false when the
// DOM shape is not patchable, so the caller falls back to a render.
function patchRowScores() {
  if (!els.eventList || !els.eventList.querySelectorAll) return false;
  const byId = new Map(filteredEvents().map((ev) => [String(ev.id), ev]));
  let ok = true;
  const setText = (el, text) => {
    if (el && el.textContent !== text) el.textContent = text;
  };
  els.eventList.querySelectorAll('.event-row').forEach((row) => {
    const ev = byId.get(row.dataset && row.dataset.eventId);
    if (!ev) return;
    const rs = rowScoreFor(ev);
    if (!rs) return;
    const hasScore = /^-?\d+$/.test((rs.s1 || '').trim())
      && /^-?\d+$/.test((rs.s2 || '').trim());
    const scores = row.querySelectorAll('.mc-score');
    if (!scores.length) { ok = false; return; }
    if (hasScore) {
      setText(scores[0], rs.s1);
      if (scores[1]) setText(scores[1], rs.s2);
    } else if (rs.scoreText) {
      setText(scores[0], rs.scoreText);
      if (scores[1]) setText(scores[1], '');
    }
    if (rs.clock) {
      const clockEl = row.querySelector('.mc-clock');
      if (clockEl) setText(clockEl, rs.clock);
      else {
        const timeCol = row.querySelector('.mc-time');
        if (!timeCol) { ok = false; return; }
        const span = document.createElement('span');
        span.className = 'mc-clock';
        span.textContent = rs.clock;
        timeCol.insertBefore(span, timeCol.firstChild || null);
      }
    }
  });
  els.eventList.querySelectorAll('.hero-card').forEach((card) => {
    const ev = byId.get(card.dataset && card.dataset.eventId);
    if (!ev) return;
    const rs = rowScoreFor(ev);
    if (!rs) return;
    const big = (/^-?\d+$/.test((rs.s1 || '').trim())
      && /^-?\d+$/.test((rs.s2 || '').trim()))
      ? `${rs.s1} \u2013 ${rs.s2}` : (rs.scoreText || '');
    if (big) {
      const scoreEl = card.querySelector('.hero-score');
      if (scoreEl) setText(scoreEl, big);
      else {
        const foot = card.querySelector('.hero-foot');
        if (!foot) { ok = false; return; }
        const span = document.createElement('span');
        span.className = 'hero-score';
        span.textContent = big;
        card.insertBefore(span, foot);
      }
    }
    if (rs.clock) {
      const clockEl = card.querySelector('.hero-clock');
      if (clockEl) setText(clockEl, rs.clock);
      else {
        const top = card.querySelector('.hero-top');
        const live = top && top.querySelector('.mc-live');
        if (!top) { ok = false; return; }
        const span = document.createElement('span');
        span.className = 'hero-clock';
        span.textContent = rs.clock;
        // After the LIVE pill, before the kebab slot.
        top.insertBefore(span, live ? live.nextSibling : top.firstChild || null);
      }
    }
  });
  // Featured live slide: clock/score meta (no repeated "Live").
  const feat = els.eventList.querySelector('.featured[data-feat-ev-id]');
  if (feat && feat.dataset.featEvId) {
    const ev = byId.get(feat.dataset.featEvId);
    const line = feat.querySelector('.featured-meta-line');
    if (ev && line) {
      const meta = featuredMetaLine(ev);
      setText(line, meta);
      line.hidden = !meta;
    }
  }
  return ok;
}

// Prefetch today's ESPN football scores once the events land, so
// row scores fill in without blocking the first render. Best-effort:
// a failure just leaves rows unscored (cricket/other rows keep any
// score the source itself carries).
let rowScoresInFlight = null; // { src, promise }
async function ensureRowScores(force) {
  const src = state.source;
  if (rowScoresInFlight && rowScoresInFlight.src === src) {
    return rowScoresInFlight.promise;
  }
  let fetched = false;
  const run = (async () => {
    if (force || !state.heroScores.football) {
      fetched = true;
      try {
        const list = asArray(await invoke('get_espn_scores',
          { date: scoresDateKey(0), allowCache: true }));
        if (src !== state.source) return; // switched mid-load: discard
        state.heroScores.football = list;
        state.rowScoreIndex.football = buildScoreIndex(list);
      } catch {
        if (src === state.source && !state.heroScores.football) state.heroScores.football = [];
      }
    }
    if (fetched && src === state.source && state.tab === 'home'
        && !watchMounted() && state.loaded.home) {
      if (patchRowScores()) {
        if (!chunkPending('home')) renderedKey.home = homeRenderKey();
      } else {
        renderQuiet(els.eventList, renderEvents);
      }
    }
  })();
  rowScoresInFlight = { src, promise: run };
  try { await run; } finally {
    if (rowScoresInFlight && rowScoresInFlight.promise === run) rowScoresInFlight = null;
  }
}

// Home live clock/score refresh (2026-12-28): row scores were
// fetched once, so the minute froze. Refetch ESPN every 60 s
// while Home is visible and patch rows in place.
setInterval(() => {
  if (document.hidden || state.tab !== 'home' || watchMounted()) return;
  if (state.loaded.home) ensureRowScores(true);
}, 60000);
function fmtKickoffTime(ev) {
  const ts = ev.start_timestamp ? ev.start_timestamp * 1000
    : ev.start_time_utc ? Date.parse(ev.start_time_utc) : NaN;
  if (!isFinite(ts)) return '—';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// --- stream availability ---------------------------------------------------
// The backend flags every stream with has_token / token_source; a
// missing flag (mock data only) counts as available so the demo still
// plays. A tokenless stream is listed, greyed out and never resolved.
function streamAvailable(s) {
  return !s || s.has_token !== false;
}

function streamAvailability(streams) {
  const list = Array.isArray(streams) ? streams : [];
  const available = list.filter(streamAvailable).length;
  return { total: list.length, available };
}

function streamsLabel(streams) {
  const { total, available } = streamAvailability(streams);
  if (!total) return 'No streams listed';
  if (available === total) return total + ' stream' + (total === 1 ? '' : 's');
  return `${total} stream${total === 1 ? '' : 's'} (${available} available)`;
}
// Compact card sub-line variant: the long "(0 available)" form
// squeezed the category out of the Design B sub-line entirely.
function cardStreamsLabel(streams) {
  const { total, available } = streamAvailability(streams);
  if (!total) return 'No streams';
  if (available === total) return total + ' stream' + (total === 1 ? '' : 's');
  return `${available}/${total} streams`;
}

// Degraded-feed banner: shown when the live list has streams but none
// of them carries a token anywhere the app can fetch — the feed is
// degraded upstream and no client-side retry will fix it. (v0.3.1: the
// dynamic-keys note is gone — that limitation is no longer announced,
// some servers just stay unplayable silently.)
function updateFeedBanner() {
  const liveStreams = state.events.live.flatMap((ev) => (Array.isArray(ev.streams) ? ev.streams : []));
  const { total, available } = streamAvailability(liveStreams);
  const notes = [];
  if (state.events.live.length > 0 && total > 0 && available === 0) {
    notes.push('Feed degraded: the live matches list ' + total + ' server' + (total === 1 ? '' : 's') + ' but none has a playable stream URL right now. This is an upstream feed problem — try again later.');
  }
  if (!notes.length) {
    els.feedBanner.classList.add('hidden');
    els.feedBanner.textContent = '';
    return;
  }
  els.feedBanner.textContent = notes.join(' ');
  els.feedBanner.classList.remove('hidden');
}

// The Scores-feed join (findScoreMatch + heroScoreSport) is shared
// by the row scores above — the rows are the only consumer now that
// the hero is gone (v0.3.1). A miss leaves the row unscored — never a
// guessed number.
function findScoreMatch(ev, list) {
  const a = normName(ev.team1 && ev.team1.name);
  const b = normName(ev.team2 && ev.team2.name);
  if (!a || !b) return null;
  const hit = (list || []).find((m) => {
    const f = scoreFields(m);
    const x = normName(f.t1);
    const y = normName(f.t2);
    if ((x === a && y === b) || (x === b && y === a)) return true;
    if (a.length >= 4 && b.length >= 4 && x.length >= 4 && y.length >= 4) {
      return ((x.includes(a) || a.includes(x)) && (y.includes(b) || b.includes(y)))
        || ((x.includes(b) || b.includes(x)) && (y.includes(a) || a.includes(y)));
    }
    return false;
  });
  return hit || null;
}

function heroScoreSport(ev) {
  const s = ((ev.sport && ev.sport.name) || '').toLowerCase();
  if (s.includes('cricket')) return 'cricket';
  if (s.includes('football') || s.includes('soccer')) return 'football';
  return 'other';
}

// Mini-card rows (v0.3.1, from the user's LIVE NOW rail; v0.3.1: a
// 2-per-row grid inside each league group): every match in every
// list — Live, Upcoming, Ended, every league group — is the same
// card: crest circles + two team names stacked on the left, a BIG
// score on the right, clock • streams underneath the score. Live
// shows the score (or dashes when the Scores feed has no join);
// upcoming shows the kickoff time instead of a score; ended shows
// the final score (or FT).
const GROUP_CAP = 5;

// --- Home ordering (round 24, user 2026-12-24) --------------------
// Top league/event matches always on top, on every source's Home
// (all five sources render through renderEvents below). Deterministic
// tiers, lower first:
//   0   World Cup finals (FIFA / ICC / T20, women's included)
//   10  major continental national finals (Euro, Copa America,
//       AFCON, AFC Asian Cup, Gold Cup, cricket Asia Cup)
//   20  UEFA Champions League
//   30-34 top-5 leagues: Premier League (England), LaLiga,
//       Serie A (Italy), Bundesliga (Germany), Ligue 1 (France)
//   40/41 Europa League / Conference League
//   45  Nations League + qualifiers (national, not finals)
//   50  major domestic cups (FA Cup, Copa del Rey, Coppa Italia,
//       DFB-Pokal, Coupe de France, EFL Cup, top-5 supercups)
//   60  other major Europe top flights (Eredivisie, Primeira Liga,
//       Scottish Premiership, Super Lig, Belgian Pro League, Swiss
//       Super League, Austrian Bundesliga), Copa Libertadores,
//       AFC Champions League, UEFA Women's Champions League
//   70  Bangladesh Premier League, Indian Super League, Indian
//       Premier League (cricket) — relevant here, after major Europe
//   80  other known leagues / second tiers / other countries'
//       Premier Leagues and Serie As
//   90  youth / reserve, 95 friendlies, 100 everything else
// Country words in the name (or the optional country argument,
// which Scores carries) guard the false positives: Bangladesh /
// Indian Premier League is never the English one, Serie A Brazil
// is not Italy, Austrian Bundesliga is not Germany, EFL League One
// is not Ligue 1. Name-only is all the Home feed carries, so a
// bare "Premier League" / "Serie A" keeps the usual feed meaning
// (England / Italy) and any qualifier moves it down.
function greetingForHour(h) {
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
function leagueRank(name, country) {
  const norm = (v) => String(v || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const n = norm(name);
  const c = norm(country);
  if (!n) return 100;
  const padded = ' ' + n + ' ';
  const has = (...phrases) => phrases.some((ph) => padded.includes(' ' + ph + ' '));
  const countryIs = (...cs) => cs.includes(c);
  // Youth/reserve and friendlies borrow senior names; keep them low.
  if (/\b(u1[5-9]|u2[0-3]|under \d+|youth|reserve|reserves|academy|primavera)\b/.test(n)
      || has('premier league 2')) return 90;
  if (has('friendly', 'friendlies')) return 95;
  // Regional leagues first, so their country word can never fall
  // through to the English Premier League rule below.
  if (has('bangladesh premier league') || n === 'bpl'
      || (has('premier league') && countryIs('bangladesh'))) return 70;
  if (has('indian super league', 'indian premier league')
      || n === 'isl' || n === 'ipl'
      || (has('premier league') && countryIs('india'))) return 70;
  // Qualifiers and the Nations League are national football, but
  // not finals: below Europa/Conference, above domestic cups.
  // (This also keeps "World Cup Qualification" out of tier 0 and
  // "Champions League Qualification" out of tier 20.)
  if (has('nations league', 'qualification', 'qualifier', 'qualifiers',
    'qualifying')) return 45;
  if (has('world cup')) return has('futsal', 'beach soccer') ? 80 : 0;
  if (has('african nations championship')) return 80; // CHAN, not AFCON
  if (has('copa america', 'africa cup of nations', 'afcon',
      'asian cup', 'asia cup', 'gold cup', 'uefa euro',
      'european championship', 'icc champions trophy', 'olympics',
      'olympic games')
      || /^euro( \d{4})?$/.test(n) || /\beuro \d{4}\b/.test(n)) return 10;
  // Champions Leagues that are not UEFA's senior men's one.
  if (has('womens champions league', 'women s champions league')) return 60;
  if (has('afc champions league')) return 60;
  if (has('caf champions league', 'concacaf champions league',
    'ofc champions league', 'afc cup')) return 80;
  if (n === 'ucl' || has('champions league')) return 20;
  // Top-5 leagues, country-guarded.
  if (has('premier league')) {
    if (n === 'premier league' || /^premier league( round| matchday| week)? \d+$/.test(n)
        || has('english premier league', 'england premier league')
        || countryIs('england')) return 30;
    return 80; // Russian/Egyptian/... Premier League
  }
  if (n === 'epl') return 30;
  if (has('la liga 2', 'laliga 2', 'segunda division', 'hypermotion')) return 80;
  if (has('la liga', 'laliga')) return 31;
  if (has('primera division')) {
    if (c && !countryIs('spain')) return 80;
    return (n === 'primera division' || has('spain', 'spanish')
      || countryIs('spain')) ? 31 : 80;
  }
  if (has('serie b', 'serie c')) return 80;
  if (has('serie a')) {
    if (has('brazil', 'brasileiro', 'brasileirao') || countryIs('brazil')) return 80;
    if (n === 'serie a' || has('italy', 'italian') || countryIs('italy')) return 32;
    return 80; // Serie A of Ecuador etc.
  }
  if (has('2 bundesliga', 'bundesliga 2')) return 80;
  if (has('bundesliga')) {
    if (has('austria', 'austrian') || countryIs('austria')) return 60;
    if (n === 'bundesliga' || has('germany', 'german', 'deutsche')
        || countryIs('germany')) return 33;
    return 80;
  }
  if (has('ligue 2')) return 80;
  if (has('ligue 1')) return countryIs('algeria') || has('algeria') ? 80 : 34;
  // Europa / Conference (Conference first: its full name contains
  // "Europa" in some feeds).
  if (has('conference league')) return 41;
  if (n === 'uel' || has('europa league')) return 40;
  // Major domestic cups.
  if (has('copa del rey', 'coppa italia', 'copa italia', 'dfb pokal',
      'coupe de france', 'efl cup', 'carabao cup', 'uefa super cup',
      'supercopa de espana', 'supercoppa italiana', 'dfl supercup',
      'trophee des champions', 'community shield')) return 50;
  if (has('fa cup', 'league cup')) {
    return (!c || countryIs('england')) && !has('scottish', 'welsh', 'irish')
      ? 50 : 80;
  }
  // Other major Europe + the big non-European club cups.
  if (has('eredivisie', 'primeira liga', 'liga portugal', 'danish superliga',
      'scottish premiership',
      'belgian pro league', 'jupiler pro league', 'copa libertadores')
      || (has('super lig') && (!c || countryIs('turkey', 'turkiye')))
      || (has('swiss super league', 'greek super league'))) return 60;
  // Other known leagues and second tiers.
  if (has('saudi pro league', 'major league soccer', 'liga mx',
      'brasileirao', 'j1 league', 'j league', 'k league', 'a league',
      'efl championship', 'league one', 'league two', 'copa sudamericana',
      'pakistan super league', 'big bash league', 'chinese super league',
      'nba', 'nfl', 'formula 1', 'wimbledon')
      || n === 'mls' || n === 'psl'
      || (has('championship') && countryIs('england'))) return 80;
  return 100;
}
function homeEventTimeMs(ev) {
  if (!ev) return NaN;
  if (ev.start_timestamp) return ev.start_timestamp * 1000;
  return ev.start_time_utc ? Date.parse(ev.start_time_utc) : NaN;
}
function homeEventMinute(ev) {
  if (!ev) return NaN;
  const raw = [ev.minute, ev.elapsed,
    ev.status && typeof ev.status === 'object' ? ev.status.elapsed : null];
  for (const v of raw) {
    const num = Number(v);
    if (v != null && v !== '' && isFinite(num)) return num;
  }
  const clock = String(ev.clock
    || (ev.status && typeof ev.status === 'object' ? ev.status.long : '')
    || '').match(/(\d+)\s*'/);
  return clock ? Number(clock[1]) : NaN;
}
// One deterministic order for Home rows, every source: league tier
// first, followed teams only as a tie-break inside the same tier
// (never above a top league), then time — live by earliest kickoff
// (furthest along; live minute breaks ties / missing kickoffs),
// upcoming soonest first, ended most recent first — then league,
// teams and id so refreshes never reshuffle equal rows.
function compareHomeEvents(a, b, status) {
  const ra = leagueRank(a.tournament && a.tournament.name,
    a.tournament && a.tournament.country);
  const rb = leagueRank(b.tournament && b.tournament.name,
    b.tournament && b.tournament.country);
  if (ra !== rb) return ra - rb;
  const followed = (ev) => (typeof eventFollowed === 'function'
    && eventFollowed(ev) ? 0 : 1);
  const fa = followed(a); const fb = followed(b);
  if (fa !== fb) return fa - fb;
  const st = String(status || a.status || b.status || '').toLowerCase();
  const ta = homeEventTimeMs(a); const tb = homeEventTimeMs(b);
  if (isFinite(ta) && isFinite(tb) && ta !== tb) {
    return st === 'ended' ? tb - ta : ta - tb;
  }
  if (st === 'live') {
    const ma = homeEventMinute(a); const mb = homeEventMinute(b);
    if (isFinite(ma) && isFinite(mb) && ma !== mb) return mb - ma;
    if (isFinite(ma) !== isFinite(mb)) return isFinite(ma) ? -1 : 1;
  }
  if (isFinite(ta) !== isFinite(tb)) return isFinite(ta) ? -1 : 1;
  const league = String((a.tournament && a.tournament.name) || '')
    .localeCompare(String((b.tournament && b.tournament.name) || ''));
  if (league) return league;
  const teams = String((a.team1 && a.team1.name) || '')
    .localeCompare(String((b.team1 && b.team1.name) || ''))
    || String((a.team2 && a.team2.name) || '')
      .localeCompare(String((b.team2 && b.team2.name) || ''));
  if (teams) return teams;
  return String(a.id || '').localeCompare(String(b.id || ''));
}
function sortHomeEvents(list, status) {
  return [...(list || [])].sort((a, b) => compareHomeEvents(a, b, status));
}
// groups: [{name, logo, items}] -> ordered copy with each group's
// rows in Home order. Groups sort by tier; inside one tier a group
// holding a followed team first, then live count, match count and
// name (the old rest-of-the-list order, now only a tie-break).
function orderLeagueGroups(groups) {
  const ordered = (groups || []).map((g) => ({
    ...g,
    items: sortHomeEvents(g.items,
      g.status || (g.items[0] && g.items[0].status)
        || (typeof state !== 'undefined' ? state.statusFilter : '')),
  }));
  const liveCount = (g) => g.items.filter((ev) =>
    String(ev.status || '').toLowerCase() === 'live').length;
  const hasFollowed = (g) => (typeof eventFollowed === 'function'
    && g.items.some((ev) => eventFollowed(ev)) ? 0 : 1);
  return ordered.sort((a, b) => {
    const ra = leagueRank(a.name, a.country);
    const rb = leagueRank(b.name, b.country);
    if (ra !== rb) return ra - rb;
    const fa = hasFollowed(a); const fb = hasFollowed(b);
    if (fa !== fb) return fa - fb;
    const la = liveCount(a); const lb = liveCount(b);
    if (la !== lb) return lb - la;
    if (a.items.length !== b.items.length) return b.items.length - a.items.length;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}
// Glass colour per league (design G cards): fixed hues for the top
// leagues, a stable hash hue for the rest. Colour is decoration
// only — every label/score still comes from the feed.
function leagueTint(name) {
  const rank = leagueRank(name);
  if (rank <= 10) return '45';
  if (rank === 20) return '262';
  if (rank === 30) return '212';
  if (rank === 31) return '338';
  if (rank === 32) return '205';
  if (rank === 33) return '0';
  if (rank === 34) return '152';
  let h = 0;
  const n = String(name || '');
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360;
  return String(h);
}
function setLeagueTint(el, ev) {
  const tint = leagueTint((ev.tournament && ev.tournament.name) || '');
  if (el.style && typeof el.style.setProperty === 'function') {
    el.style.setProperty('--league-tint', tint);
  }
}
// Featured head: the top live matches in Home order (tier, then
// followed inside the tier, then kickoff). Never while searching
// (that is a focused list, not a home page). The carousel continues
// in the same order — remaining live, then upcoming — in
// renderEvents, so no slide outranks the one before it.
function homeHeroPick(list) {
  if (state.homeQuery.trim()) return [];
  return sortHomeEvents(list, 'live').slice(0, 3);
}
function updateHomeGreeting(list) {
  if (!els.homeGreeting) return;
  els.homeGreeting.textContent = greetingForHour(new Date().getHours());
  if (!els.homeGreetingSub) return;
  const live = state.events.live.length;
  // Counts once, here under the greeting, with the source name in
  // the same line (round 13, user 2026-12-23): the old second
  // status line below the sport chips repeated these counts.
  els.homeGreetingSub.textContent = (!sourceHasSections()
    ? (live === 1 ? '1 live match right now' : live + ' live matches right now')
    : live + ' live · ' + state.events.upcoming.length + ' upcoming · '
      + state.events.ended.length + ' ended')
    + ' · ' + sourceName()
    + (MOCK ? ' · demo data (no desktop shell)' : '');
}
// Design C kebab for event cards (hero + league sections): one
// favourite entry per team reflecting current state, then the
// reminder (upcoming only, where the bell used to be) and
// multi-view entries. Items are built at open time so labels are
// always current. Favourite storage is the same followed-teams
// store as before — only the entry point moved.
function eventKebabItems(ev) {
  const items = [];
  const seen = new Set();
  eventTeamNames(ev).forEach((team) => {
    const key = normName(team);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const on = isFollowedTeam(team);
    items.push({
      label: on ? `Remove ${team} from favourites` : `Add ${team} to favourites`,
      icon: starSvg(on, 17),
      onSelect: () => toggleFollowTeam(team),
    });
  });
  const status = (ev.status || '').toLowerCase();
  const isLive = status === 'live' || state.statusFilter === 'live';
  const isEnded = status === 'ended' || status === 'finished' || status === 'ft';
  const kickoffMs = eventKickoffMs(ev);
  if (!isLive && !isEnded && isFinite(kickoffMs) && kickoffMs > Date.now()) {
    const on = reminderOn(ev.id, ev);
    items.push({
      label: on ? 'Reminder on — turn off' : 'Remind me',
      icon: BELL_SVG,
      onSelect: () => toggleReminder(ev),
    });
  }
  items.push({
    label: 'Add to multi-view',
    icon: MV_SVG,
    onSelect: () => addToMultiView(eventMultiViewItem(ev)),
  });
  return items;
}
function eventCard(ev) {
  const row = document.createElement('button');
  row.type = 'button';
  const streams = Array.isArray(ev.streams) ? ev.streams : [];
  // Every listed server tokenless: feed-known offline, muted
  // with an Offline chip (the player picker marks the servers
  // themselves the same way). A match with any token-bearing
  // server is never muted on probe evidence alone — servers
  // are only proven in the race/picker.
  const matchOffline = streams.length > 0 && !streams.some(streamAvailable);
  row.className = 'event-row' + (matchOffline ? ' is-offline' : '');
  row.dataset.eventId = String(ev.id);
  setLeagueTint(row, ev);
  const status = (ev.status || '').toLowerCase();
  const isLive = status === 'live' || state.statusFilter === 'live';
  const isEnded = status === 'ended' || status === 'finished' || status === 'ft';
  const rs = rowScoreFor(ev);
  // Design B (user pick 2026-12-10): compact row list — time/status
  // column, stacked crest+team rows, stacked scores, action pill,
  // kebab at the right edge. Same data/functions as before.
  const hasScore = rs && /^-?\d+$/.test((rs.s1 || '').trim()) && /^-?\d+$/.test((rs.s2 || '').trim());
  let timeCol = '';
  let score1 = '–';
  let score2 = '–';
  let action = '';
  if (isLive) {
    if (hasScore) { score1 = esc(rs.s1); score2 = esc(rs.s2); }
    else if (rs && rs.scoreText) { score1 = esc(rs.scoreText); score2 = ''; }
    timeCol = `${rs && rs.clock ? `<span class="mc-clock">${esc(rs.clock)}</span>` : ''}
      <span class="mc-live-pill"><span class="live-dot"></span>LIVE</span>
      <span class="mc-streams">${esc(streamsLabel(streams))}${matchOffline ? ' · Offline' : ''}</span>`;
    action = `<span class="mc-action is-watch">${PLAY_SVG} Watch</span>`;
  } else if (isEnded) {
    if (hasScore) { score1 = esc(rs.s1); score2 = esc(rs.s2); }
    else if (rs && rs.scoreText) { score1 = esc(rs.scoreText); score2 = ''; }
    timeCol = `<span class="mc-ft">FT</span><span class="mc-when">Ended</span>
      <span class="mc-streams">${esc(streamsLabel(streams))}${matchOffline ? ' · Offline' : ''}</span>`;
    action = '<span class="mc-action is-highlights">Highlights</span>';
  } else {
    const kickoffMs = eventKickoffMs(ev);
    const remindable = isFinite(kickoffMs) && kickoffMs > Date.now();
    timeCol = `<span class="mc-kickoff">${esc(fmtKickoffTime(ev))}</span>
      <span class="mc-when">${esc(fmtTime(ev))}</span>
      <span class="mc-streams">${esc(streamsLabel(streams))}${matchOffline ? ' · Offline' : ''}</span>`;
    action = remindable
      ? `<span class="mc-action is-remind" role="button" tabindex="0">${reminderOn(ev.id, ev) ? 'Reminder on' : 'Remind'}</span>`
      : `<span class="mc-action is-watch">${PLAY_SVG} Watch</span>`;
  }
  // Nameless events (snooker, darts) show tournament + sport
  // instead of two blank team names — the feed has nothing else.
  const t1name = (ev.team1 && ev.team1.name) || '';
  const t2name = (ev.team2 && ev.team2.name) || '';
  const nameless = !t1name && !t2name;
  const line1 = nameless ? ((ev.tournament && ev.tournament.name) || 'Live event') : t1name;
  const line2 = nameless ? ((ev.sport && ev.sport.name) || '') : t2name;
  row.innerHTML = `
    <span class="mc-time">${timeCol}</span>
    <span class="mc-teams">
      <span class="mc-team">${teamLogo(ev.team1, 'mc-crest')}<span data-team-slot="1"></span></span>
      ${line2 ? `<span class="mc-team">${teamLogo(ev.team2, 'mc-crest')}<span data-team-slot="2"></span></span>` : ''}
    </span>
    <span class="mc-scores">
      <span class="mc-score">${score1}</span>
      ${line2 ? `<span class="mc-score">${score2}</span>` : ''}
    </span>
    ${action}
    <span class="card-kebab-slot"></span>`;
  // Team names are plain text (design C — no "+ Team" chips);
  // favourite-team actions live in the kebab menu.
  const slot1 = row.querySelector('[data-team-slot="1"]');
  if (slot1) slot1.innerHTML = nameless
    ? `<span class="team-name">${esc(line1)}</span>` : teamNameHtml(line1, 'team-name');
  const slot2 = row.querySelector('[data-team-slot="2"]');
  if (slot2 && line2) slot2.innerHTML = nameless
    ? `<span class="team-name">${esc(line2)}</span>` : teamNameHtml(line2, 'team-name');
  const kebabSlot = row.querySelector('.card-kebab-slot');
  if (kebabSlot) {
    kebabSlot.appendChild(kebabButton(
      line2 ? `${line1} vs ${line2}` : line1, () => eventKebabItems(ev)));
  }
  const remindBtn = row.querySelector('.mc-action.is-remind');
  if (remindBtn) {
    const toggle = (e) => {
      e.stopPropagation();
      e.preventDefault();
      toggleReminder(ev);
      remindBtn.textContent = reminderOn(ev.id, ev) ? 'Reminder on' : 'Remind';
    };
    remindBtn.addEventListener('click', toggle);
    remindBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') toggle(e);
    });
  }
  row.addEventListener('click', () => playEventFastest(ev));
  row.addEventListener('pointerenter', () => prefetchEvent(ev));
  row.addEventListener('pointerdown', () => prefetchEvent(ev), { passive: true });
  return row;
}
function heroCard(ev) {
  const card = document.createElement('button');
  card.type = 'button';
  const streams = Array.isArray(ev.streams) ? ev.streams : [];
  const matchOffline = streams.length > 0 && !streams.some(streamAvailable);
  card.className = 'hero-card' + (matchOffline ? ' is-offline' : '');
  card.dataset.eventId = String(ev.id);
  setLeagueTint(card, ev);
  const rs = rowScoreFor(ev);
  const big = (rs && /^-?\d+$/.test((rs.s1 || '').trim()) && /^-?\d+$/.test((rs.s2 || '').trim()))
    ? `${esc(rs.s1)} – ${esc(rs.s2)}`
    : (rs && rs.scoreText ? esc(rs.scoreText) : '');
  const t1name = (ev.team1 && ev.team1.name) || '';
  const t2name = (ev.team2 && ev.team2.name) || '';
  const nameless = !t1name && !t2name;
  const line1 = nameless ? ((ev.tournament && ev.tournament.name) || 'Live event') : t1name;
  const line2 = nameless ? ((ev.sport && ev.sport.name) || '') : t2name;
  const league = (ev.tournament && ev.tournament.name) || '';
  card.innerHTML = `
    <span class="hero-top"><span class="mc-live"><span class="live-dot"></span>LIVE</span>
      ${rs && rs.clock ? `<span class="hero-clock">${esc(rs.clock)}</span>` : ''}
      <span class="card-kebab-slot"></span></span>
    <span class="hero-teams">
      <span class="hero-team">${teamLogo(ev.team1, 'hero-crest')}<span data-hero-slot="1"></span></span>
      ${line2 ? `<span class="hero-team">${teamLogo(ev.team2, 'hero-crest')}<span data-hero-slot="2"></span></span>` : ''}
    </span>
    ${big ? `<span class="hero-score">${big}</span>` : ''}
    <span class="hero-foot">
      <span class="hero-watch">${PLAY_SVG} Watch</span>
      <span class="hero-league">${esc(league)}${league ? ' · ' : ''}${esc(streamsLabel(streams))}${matchOffline ? ' · Offline' : ''}</span>
    </span>`;
  const slot1 = card.querySelector('[data-hero-slot="1"]');
  if (slot1) slot1.innerHTML = nameless
    ? `<span class="hero-name">${esc(line1)}</span>` : teamNameHtml(line1, 'hero-name');
  const slot2 = card.querySelector('[data-hero-slot="2"]');
  if (slot2 && line2) slot2.innerHTML = nameless
    ? `<span class="hero-name">${esc(line2)}</span>` : teamNameHtml(line2, 'hero-name');
  const kebabSlot = card.querySelector('.card-kebab-slot');
  if (kebabSlot) {
    kebabSlot.appendChild(kebabButton(
      line2 ? `${line1} vs ${line2}` : line1, () => eventKebabItems(ev)));
  }
  card.addEventListener('click', () => playEventFastest(ev));
  card.addEventListener('pointerenter', () => prefetchEvent(ev));
  card.addEventListener('pointerdown', () => prefetchEvent(ev), { passive: true });
  return card;
}

const FEATURED_MS = 7000; /* AniFam HERO_MS */
const FEATURED_POLL = 2000; /* AniFam HERO_POLL */
function featuredCountdown(ev) {
  const ts = ev.start_timestamp ? ev.start_timestamp * 1000 : Date.parse(ev.start_time_utc || '');
  if (!isFinite(ts)) return fmtTime(ev);
  const mins = Math.max(0, Math.round((ts - Date.now()) / 60000));
  if (mins < 60) return 'Starts in ' + mins + ' min · ' + fmtTime(ev);
  const h = Math.floor(mins / 60);
  return 'Starts in ' + h + 'h ' + (mins % 60) + 'm · ' + fmtTime(ev);
}
// Hand-drag for horizontal rows (Android v1.1.11 mirror, PC
// mouse): pointer drag scrolls, wheel translates to horizontal,
// scroll-snap settles, click after a real drag is suppressed so
// a swipe never opens a card.
function bindDragScroll(row) {
  if (!row || row.dataset.dragScroll) return;
  row.dataset.dragScroll = '1';
  let drag = null; let suppressUntil = 0;
  row.addEventListener('pointerdown', (e) => {
    if (e.button != null && e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY,
      left: row.scrollLeft, moved: false };
  }, { passive: true });
  row.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      drag.moved = true;
      row.classList.add('dragging');
    }
    if (drag.moved) row.scrollLeft = drag.left - dx;
  }, { passive: true });
  const end = () => {
    if (drag && drag.moved) suppressUntil = Date.now() + 400;
    drag = null;
    row.classList.remove('dragging');
  };
  row.addEventListener('pointerup', end, { passive: true });
  row.addEventListener('pointercancel', end, { passive: true });
  row.addEventListener('wheel', (e) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY)
      ? e.deltaX : e.deltaY;
    if (!delta || row.scrollWidth <= row.clientWidth) return;
    e.preventDefault();
    row.scrollLeft += delta;
  }, { passive: false });
  row.addEventListener('click', (e) => {
    if (Date.now() < suppressUntil) {
      e.preventDefault(); e.stopPropagation();
    }
  }, { capture: true });
}
function featuredCarousel(slides) {
  const root = document.createElement('div');
  root.className = 'featured';
  root.setAttribute('aria-roledescription', 'carousel');
  root.setAttribute('aria-label', 'Featured matches');
  const layers = [0, 1].map(() => {
    const d = document.createElement('div'); d.className = 'featured-bg'; root.appendChild(d); return d;
  });
  const info = document.createElement('div'); info.className = 'featured-info'; root.appendChild(info);
  let index = 0, front = 0, timer = null, hold = false;
  const reduced = document.body.classList.contains('reduce-motion')
    || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const dots = slides.map((ev, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hero-dot';
    b.setAttribute('aria-label', 'Show ' + eventTitleSub(ev).title);
    b.addEventListener('click', () => go(i));
    return b;
  });
  function arm() {
    clearTimeout(timer); timer = null;
    if (hold || reduced || slides.length < 2) return;
    if (document.hidden) { timer = setTimeout(arm, FEATURED_POLL); return; }
    timer = setTimeout(() => { if (root.isConnected) go(index + 1); }, FEATURED_MS);
  }
  function paint() {
    const ev = slides[index];
    const live = (byStatusLive(ev));
    const art = (ev.team1 && ev.team1.logo) || (ev.tournament && ev.tournament.logo) || '';
    layers[front].style.backgroundImage = art ? 'url("' + String(art).replace(/"/g, '%22') + '")' : '';
    layers[front].style.backgroundColor = leagueColour((ev.tournament && ev.tournament.name) || '');
    layers[front].classList.add('on'); layers[1 - front].classList.remove('on');
    front = 1 - front;
    const { title } = eventTitleSub(ev);
    const league = (ev.tournament && ev.tournament.name) || '';
    // Live meta is clock/score only (LIVE chip above); no meta
    // line at all when neither is known. Upcoming unchanged.
    const meta = live ? featuredMetaLine(ev) : featuredCountdown(ev);
    // Row scores land after first paint; patchRowScores fills
    // this line in by event id when they arrive.
    root.dataset.featEvId = live ? String(ev.id) : '';
    info.innerHTML = '<div class="featured-in"><div class="featured-meta">'
      + (live ? '<span class="pill accent">LIVE</span>' : '<span class="pill">Upcoming</span>')
      + (league ? '<span class="pill">' + esc(league) + '</span>' : '')
      + '</div><h1>' + esc(title) + '</h1>'
      + '<p class="featured-meta-line"' + (meta ? '' : ' hidden') + '>'
      + esc(meta) + '</p></div>'
      + '<div class="btns">' + (live
        ? '<button type="button" class="btn primary" data-feat-watch>Watch Now</button>'
        : '<span class="pill">' + esc(featuredCountdown(ev)) + '</span>')
      + '</div>';
    const watch = info.querySelector('[data-feat-watch]');
    if (watch) watch.addEventListener('click', () => playEventFastest(ev));
    dots.forEach((d, i) => d.classList.toggle('on', i === index));
    if (!watchMounted()) setHomeArtContext([ev]); /* colour follows slide */
    arm();
  }
  function byStatusLive(ev) {
    return String(ev.status || '').toLowerCase() === 'live'
      || (state.events.live || []).some((x) => String(x.id) === String(ev.id));
  }
  function go(next) {
    const i = ((next % slides.length) + slides.length) % slides.length;
    if (i === index && timer) { arm(); return; }
    index = i; paint();
  }
  if (slides.length > 1) {
    const ctrl = document.createElement('div'); ctrl.className = 'hero-ctrl';
    const prev = document.createElement('button');
    prev.type = 'button'; prev.className = 'hero-nav'; prev.setAttribute('aria-label', 'Previous');
    prev.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 5.5-7 6.5 7 6.5"/></svg>';
    prev.addEventListener('click', () => go(index - 1));
    const next = document.createElement('button');
    next.type = 'button'; next.className = 'hero-nav'; next.setAttribute('aria-label', 'Next');
    next.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5.5 7 6.5-7 6.5"/></svg>';
    next.addEventListener('click', () => go(index + 1));
    const dotRow = document.createElement('div'); dotRow.className = 'hero-dots';
    dots.forEach((d) => dotRow.appendChild(d));
    ctrl.appendChild(prev); ctrl.appendChild(next); ctrl.appendChild(dotRow); root.appendChild(ctrl);
  }
  root.addEventListener('pointerenter', () => { hold = true; arm(); });
  root.addEventListener('pointerleave', () => { hold = false; arm(); });
  // Hand swipe + wheel (Android v1.1.11 mirror, PC mouse):
  // drag moves the card info with the pointer, release past
  // the threshold changes slide, otherwise it snaps back.
  // Auto-rotate pauses for the gesture, then re-arms.
  if (slides.length > 1) {
    let swipe = null; let suppressUntil = 0;
    let wheelAcc = 0; let wheelAt = 0;
    root.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      if (e.target.closest('.hero-ctrl')) return;
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      hold = true; arm();
    }, { passive: true });
    root.addEventListener('pointermove', (e) => {
      if (!swipe || e.pointerId !== swipe.id) return;
      const dx = e.clientX - swipe.x; const dy = e.clientY - swipe.y;
      if (!swipe.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        swipe.moved = true;
        root.classList.add('dragging');
      }
      if (swipe.moved) {
        const damped = Math.max(-140, Math.min(140, dx * 0.55));
        info.style.transform = 'translateX(' + damped + 'px)';
      }
    }, { passive: true });
    const endSwipe = (e) => {
      if (!swipe) return;
      const dx = e.clientX - swipe.x;
      const wasMoved = swipe.moved;
      swipe = null;
      root.classList.remove('dragging');
      info.style.transform = '';
      hold = false;
      if (wasMoved) {
        suppressUntil = Date.now() + 400;
        if (dx <= -48) go(index + 1);
        else if (dx >= 48) go(index - 1);
        else arm(); // snap back, auto-rotate resumes
      } else {
        arm();
      }
    };
    root.addEventListener('pointerup', endSwipe, { passive: true });
    root.addEventListener('pointercancel', endSwipe, { passive: true });
    root.addEventListener('wheel', (e) => {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY)
        ? e.deltaX : e.deltaY;
      if (!delta) return;
      const nowMs = Date.now();
      if (nowMs - wheelAt > 450) wheelAcc = 0;
      wheelAt = nowMs;
      wheelAcc += delta;
      if (Math.abs(wheelAcc) < 48) return;
      e.preventDefault();
      hold = true; arm();
      go(index + (wheelAcc > 0 ? 1 : -1));
      wheelAcc = 0;
      hold = false; arm(); // auto-rotate resumes after wheel
    }, { passive: false });
    root.addEventListener('click', (e) => {
      if (Date.now() < suppressUntil) {
        e.preventDefault(); e.stopPropagation();
      }
    }, { capture: true });
  }
  root.addEventListener('focusin', () => { hold = true; arm(); });
  root.addEventListener('focusout', () => { hold = false; arm(); });
  paint();
  return root;
}

function renderEvents() {
  clearNoAnim(els.eventList);
  const sections = sourceHasSections()
    ? [['live', 'Live'], ['upcoming', 'Upcoming'], ['ended', 'Ended']]
    : [['live', '']]; /* fallback when a source has no live/upcoming sections */
  const byStatus = {};
  let list = [];
  sections.forEach(([st]) => { byStatus[st] = filteredEvents(st); list = list.concat(byStatus[st]); });
  if (list.length > 0 || !state.loaded.home) els.homeEmpty.classList.add('hidden');
  else if (state.homeQuery.trim()) {
    quietEmptyInto(els.homeEmpty, `No matches match “${state.homeQuery.trim()}”.`,
      'Try a different team, league or sport.', 'search');
  } else {
    quietEmptyInto(els.homeEmpty, 'No matches here',
      sourceHasSections() ? 'Try another sport.' : 'Matches appear here when they go live.', 'compass');
  }
  const prevHeight = els.eventList.offsetHeight || 0;
  els.eventList.innerHTML = '';
  updateMatchCounts();
  updateHomeGreeting(list);
  // Progressive: hero + league groups append in card-budgeted chunks
  // (first chunk synchronous for a fast tab switch, rest per frame).
  // Group order, the 5-row cap and View-all are unchanged; an
  // expanded group splits across chunks inside its own panel.
  const jobs = [];
  let jobCards = 0;
  let budget = 24; // first chunk: about a screenful of rows
  let units = [];
  const flush = () => {
    if (!units.length) return;
    const run = units;
    jobs.push(() => run.forEach((u) => u()));
    units = [];
    jobCards = 0;
    budget = 40;
  };
  const pushUnit = (fn, cards) => {
    if (jobCards > 0 && jobCards + cards > budget) flush();
    units.push(fn);
    jobCards += cards;
    if (jobCards >= budget) flush();
  };
  // Hero row from live; colour stage 1 = first hero match, else
  // first upcoming, else red/idle (AniFam featured-card stage).
  /* Featured carousel (AniFam heroCarousel values: 7000ms rotate,
     2000ms hidden poll, max 8 slides, hover hold, dots+arrows).
     Slides = live first then upcoming; colour follows the slide. */
  // Featured in Home order (round 24): live by tier/followed/
  // kickoff, then upcoming the same way — same for every source,
  // homeHeroPick is the
  // first three of that live order, so the whole carousel stays
  // strictly ranked slide to slide.
  const liveSorted = sortHomeEvents(byStatus.live || [], 'live');
  const heroPick = state.homeQuery.trim() ? [] : homeHeroPick(liveSorted);
  const featured = state.homeQuery.trim() ? []
    : [...heroPick,
       ...liveSorted.filter((ev) => !heroPick.includes(ev)),
       ...sortHomeEvents(byStatus.upcoming || [], 'upcoming')].slice(0, 8);
  const hero = featured;
  const heroIds = new Set();
  if (featured.length) {
    pushUnit(() => els.eventList.appendChild(featuredCarousel(featured)), 1);
  } else setHomeArtContext([]);
  sections.forEach(([status, label]) => {
    const rowsAll = (byStatus[status] || []).filter((ev) => !heroIds.has(ev.id));
    if (label) {
      pushUnit(() => {
        const head = document.createElement('div');
        head.className = 'home-section-head';
        head.id = 'home-sec-' + status;
        head.innerHTML = '<h2>' + label + '</h2><span class="t-count">'
          + (byStatus[status] || []).length + ' match'
          + ((byStatus[status] || []).length === 1 ? '' : 'es') + '</span>';
        els.eventList.appendChild(head);
        if (!rowsAll.length && !(status === 'live' && hero.length)) {
          const empty = document.createElement('p');
          empty.className = 'muted home-section-empty';
          empty.textContent = 'No ' + status + ' matches right now.';
          els.eventList.appendChild(empty);
        }
      }, 1);
    }
    const groups = new Map();
    rowsAll.forEach((ev) => {
      const name = (ev.tournament && ev.tournament.name) || 'Other';
      if (!groups.has(name)) groups.set(name, { name, logo: ev.tournament && ev.tournament.logo, items: [] });
      groups.get(name).items.push(ev);
    });
    orderLeagueGroups([...groups.values()]).forEach((g) => {
      const name = g.name;
      const groupKey = status + ':' + name;
      const expanded = state.expandedGroups.has(groupKey);
      const shown = expanded ? g.items : g.items.slice(0, GROUP_CAP);
      let gh = null; let rowsEl = null;
      const slices = [];
      for (let i = 0; i < shown.length; i += 40) slices.push(shown.slice(i, i + 40));
      if (!slices.length) slices.push([]);
      slices.forEach((slice, sliceIdx) => {
        const last = sliceIdx === slices.length - 1;
        pushUnit(() => {
          if (!gh) {
            gh = document.createElement('div');
            gh.className = 'tournament-group';
            const logo = g.logo
              ? `<img class="t-logo" src="${esc(g.logo)}" alt="" width="22" height="22" loading="lazy" decoding="async" onerror="this.remove()">`
              : '';
            gh.innerHTML = `<div class="t-head">${logo}<span class="t-name league-badge" style="background:hsl(${crestHue(name)},45%,30%)">${esc(name)}</span><span class="t-count">${g.items.length} match${g.items.length === 1 ? '' : 'es'}</span></div>`;
            rowsEl = document.createElement('div');
            rowsEl.className = 'event-rows';
            gh.appendChild(rowsEl);
            els.eventList.appendChild(gh);
          }
          slice.forEach((ev) => rowsEl.appendChild(eventCard(ev)));
          if (last && g.items.length > GROUP_CAP) {
            const va = document.createElement('button');
            va.type = 'button'; va.className = 't-viewall';
            va.textContent = expanded ? 'Show less' : `View all (${g.items.length}) \u203a`;
            va.addEventListener('click', () => {
              if (state.expandedGroups.has(groupKey)) state.expandedGroups.delete(groupKey);
              else state.expandedGroups.add(groupKey);
              renderEvents(); scheduleNavReplace();
            });
            gh.appendChild(va);
          }
        }, Math.max(slice.length, 1));
      });
    });
  });
  flush();
  progressiveRender('home', els.eventList, jobs, () => {
    renderedKey.home = homeRenderKey();
  }, prevHeight);
}

/* Resume instant (Android v1.1.14 mirror, PC): the last home
   payload is kept in localStorage (trimmed, size-guarded) and
   painted immediately on cold boot while the real fetch refreshes
   behind it — same page, no skeleton wait. Never-delete: a failed
   or empty refresh keeps the painted last-good list. */
const HOME_CACHE_KEY = 'vertex.homeCache.v1';
const HOME_CACHE_V2_KEY = 'vertex.homeCache.v2';
const CHANNELS_CACHE_KEY = 'vertex.channelsCache.v1';
const HIGHLIGHTS_CACHE_KEY = 'vertex.highlightsCache.v1';
const STARTUP_CACHE_MAX_AGE = 12 * 3600 * 1000;
// Stream URLs are runtime data: never persist them. Cached rows
// keep ids/titles only and resolve fresh on play.
function stripStreamUrls(list) {
  return (Array.isArray(list) ? list : []).slice(0, 12).map((st) => {
    if (!st || typeof st !== 'object') return st;
    const { url, link, file, stream_url, ...rest } = st;
    return rest;
  });
}
function readSourceCacheMap(key) {
  try {
    const map = JSON.parse(localStorage.getItem(key) || 'null');
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  } catch { return {}; }
}
function writeSourceCacheMap(key, src, entry, cap) {
  try {
    const map = readSourceCacheMap(key);
    map[src] = entry;
    let payload = JSON.stringify(map);
    // Quota guard: drop the oldest other source until it fits.
    while (payload.length >= cap) {
      const others = Object.keys(map).filter((k) => k !== src)
        .sort((a, b) => (map[a].ts || 0) - (map[b].ts || 0));
      if (!others.length) return;
      delete map[others[0]];
      payload = JSON.stringify(map);
    }
    localStorage.setItem(key, payload);
  } catch { /* quota/private mode: cache is best-effort */ }
}
function saveHomeCache(src, events) {
  const evs = events || state.events;
  const trim = (list, cap) => (list || []).slice(0, cap).map((ev) => ({
    ...ev, streams: stripStreamUrls(ev.streams),
  }));
  writeSourceCacheMap(HOME_CACHE_V2_KEY, src, {
    ts: Date.now(),
    live: trim(evs.live, 80),
    upcoming: trim(evs.upcoming, 40),
    ended: trim(evs.ended, 40),
  }, 1500000);
}
function readHomeCache(src) {
  const entry = readSourceCacheMap(HOME_CACHE_V2_KEY)[src];
  if (entry && Date.now() - (entry.ts || 0) <= STARTUP_CACHE_MAX_AGE) {
    const live = asArray(entry.live), upcoming = asArray(entry.upcoming),
      ended = asArray(entry.ended);
    if (live.length || upcoming.length || ended.length) {
      return { live, upcoming, ended, ts: entry.ts || 0 };
    }
  }
  // v1 single-slot cache (pre-v2.0.0) still paints its source.
  try {
    const c = JSON.parse(localStorage.getItem(HOME_CACHE_KEY) || 'null');
    if (c && c.source === src
        && Date.now() - (c.ts || 0) <= STARTUP_CACHE_MAX_AGE) {
      const live = asArray(c.live), upcoming = asArray(c.upcoming),
        ended = asArray(c.ended);
      if (live.length || upcoming.length || ended.length) {
        return { live, upcoming, ended, ts: c.ts || 0 };
      }
    }
  } catch { /* fall through */ }
  return null;
}
function paintHomeCache(src) {
  const c = readHomeCache(src);
  if (!c) return false;
  state.events = { live: c.live, upcoming: c.upcoming, ended: c.ended };
  state.eventsFetchedAt = c.ts; // stale: entry refresh still fires
  state.loaded.home = true;
  buildSportChips();
  updateMatchCounts();
  renderQuiet(els.eventList, renderEvents);
  updateHomeGreeting();
  const v = VAF(); if (v && v.markTiming) v.markTiming('homeCachePaintMs');
  return true;
}
function saveChannelsCache(src) {
  const channels = (state.channels || []).slice(0, 800).map((ch) => ({
    ...ch, streams: stripStreamUrls(ch.streams),
  }));
  writeSourceCacheMap(CHANNELS_CACHE_KEY, src, {
    ts: Date.now(), channels,
    categories: state.channelCategories || [],
    dirs: state.channelDirs || [],
  }, 1200000);
}
function paintChannelsCache(src) {
  const entry = readSourceCacheMap(CHANNELS_CACHE_KEY)[src];
  if (!entry || Date.now() - (entry.ts || 0) > STARTUP_CACHE_MAX_AGE) return false;
  const channels = asArray(entry.channels);
  const dirs = asArray(entry.dirs);
  if (!channels.length && !dirs.length) return false;
  state.channels = channels;
  state.channelCategories = asArray(entry.categories);
  state.channelDirs = dirs;
  state.loaded.channels = true;
  payloadSig.channels = channelsSignature(channels, dirs);
  buildChannelChips();
  if (state.tab === 'channels' && !watchMounted()) {
    renderQuiet(els.channelGrid, renderChannels);
  } else {
    dirtyRender.channels = true;
  }
  return true;
}
function saveHighlightsCache(src) {
  writeSourceCacheMap(HIGHLIGHTS_CACHE_KEY, src, {
    ts: Date.now(),
    highlights: (state.highlights || []).slice(0, 120),
  }, 600000);
}
function paintHighlightsCache(src) {
  const entry = readSourceCacheMap(HIGHLIGHTS_CACHE_KEY)[src];
  if (!entry || Date.now() - (entry.ts || 0) > STARTUP_CACHE_MAX_AGE) return false;
  const highlights = asArray(entry.highlights);
  if (!highlights.length) return false;
  state.highlights = highlights;
  state.loaded.highlights = true;
  payloadSig.highlights = highlightsSignature(highlights);
  if (state.tab === 'highlights' && !watchMounted()) {
    renderQuiet(els.hlGrid, renderHighlights);
  } else {
    dirtyRender.highlights = true;
  }
  return true;
}

async function loadEvents(force, quiet) {
  if (loadInFlight.home) return loadInFlight.home;
  const src = state.source;
  // Cold boot: paint the last list first, refresh behind it.
  if (!(state.events.live.length + state.events.upcoming.length
    + state.events.ended.length > 0)) paintHomeCache(src);
  // Cached content on screen: refresh behind it — no skeleton, no
  // status flash. Skeleton only when there is nothing to show yet.
  const cached = state.events.live.length + state.events.upcoming.length
    + state.events.ended.length > 0;
  if (!cached) {
    showSkeletons(els.homeLoading, 6, 'skel-row', 'home');
    els.homeStatus.classList.remove('hidden');
    els.homeStatus.textContent = `Loading ${sourceName(src)} matches…`;
  }
  els.homeError.classList.add('hidden');
  const run = (async () => {
  try {
    const res = await invoke('get_live_events', { force: !!force, source: src });
    if (src !== state.source) return; // switched mid-load: discard
    state.events = {
      live: asArray(res.live),
      upcoming: sourceHasSections(src) ? asArray(res.upcoming) : [],
      ended: sourceHasSections(src) ? asArray(res.ended) : [],
    };
    state.serverTime = res.server_time_utc || null;
    state.mirrorServerTime = res.mirror_server_time_utc || null;
    state.eventsFetchedAt = Date.now();
    const vt = VAF(); if (vt && vt.markTiming && !vt.timingSummary().homeFreshMs) vt.markTiming('homeFreshMs');
    state.loaded.home = true;
    saveHomeCache(src);
    feedOk('homeError');
    // Unchanged payload (the common 90 s auto-refresh): state above
    // already swapped in for play/search/counts, but the DOM rebuild
    // is skipped. Changed payload on a hidden Home tab defers to
    // entry (dirty) instead of rendering behind another tab.
    const sig = eventsSignature(state.events);
    const changed = sig !== payloadSig.home;
    if (changed) {
      payloadSig.home = sig;
      state.dataVersion.home++;
    }
    els.homeLoading.classList.add('hidden');
    if (changed) buildSportChips();
    updateMatchCounts(); // sidebar badges, even when the render defers
    syncAutoReminders(); // followed teams' upcoming matches + refresh
    if (changed || dirtyRender.home) {
      if (state.tab !== 'home' || watchMounted()) {
        dirtyRender.home = true;
      } else {
        dirtyRender.home = false;
        // Always quiet: the first-open render must not replay the
        // staggered group enter animation on top of the skeleton swap
        // (that two-step was the first-open flicker). Filter/search
        // re-renders after load still animate via renderEvents().
        renderQuiet(els.eventList, renderEvents);
      }
    }
    checkReminders();
    updateFeedBanner();
    // No second counts line below the chips (round 13): counts +
    // source live once under the greeting; status is loading/error
    // only. Greeting repaint covers unchanged-payload refreshes
    // where renderEvents() is skipped.
    els.homeStatus.classList.add('hidden');
    updateHomeGreeting();
    // Row scores fill in once the Scores feed answers; the first
    // render already happened above, this re-renders with scores.
    ensureRowScores();
    // Watch schedule/meta follow the same-source feed in place.
    if (watchSession.mounted && watchSource() === src) {
      paintWatchSchedule();
      paintWatchMeta();
    }
  } catch (e) {
    if (src !== state.source) return; // switched mid-load: discard
    els.homeLoading.classList.add('hidden');
    if (cached) {
      // Keep the cached list; a failed background refresh is a
      // toast, not an error page replacing good content. Hide the
      // loading status too — it starts visible in index.html, so
      // returning here left "Loading live events…" stuck forever
      // above the cached list (bug hunt 2026-12-27).
      els.homeStatus.classList.add('hidden');
      if (!quiet) toast(`Could not refresh ${sourceName(src)} matches — showing the last loaded list.`);
      return;
    }
    feedError(els.homeError, `Could not load ${sourceName(src)} matches`, e,
      () => loadEvents(true), 'btnRetryEvents');
    els.homeStatus.classList.remove('hidden');
    els.homeStatus.textContent = `Could not load ${sourceName(src)} matches — check your connection and retry.`;
  }
  })();
  loadInFlight.home = run;
  try { await run; } finally { if (loadInFlight.home === run) loadInFlight.home = null; }
}

/* Startup instant (v2.0.0): every source's Home is prefetched
   in the background (2 at a time, force=false so Rust caches
   answer), the visible/default source's Channels + Highlights
   prefetch in parallel, and Scores starts at boot beside Home
   instead of on first entry. Nothing here blocks first paint:
   visible tab loads first, prefetch starts after a short delay,
   and a source switch to a prefetched source restores from the
   session cache instantly while refresh runs behind it. */
const startupPrefetched = new Set();
async function prefetchSourceHome(src) {
  if (startupPrefetched.has('home:' + src)) return;
  startupPrefetched.add('home:' + src);
  try {
    const res = await invoke('get_live_events', { force: false, source: src });
    const events = {
      live: asArray(res.live),
      upcoming: sourceHasSections(src) ? asArray(res.upcoming) : [],
      ended: sourceHasSections(src) ? asArray(res.ended) : [],
    };
    if (!events.live.length && !events.upcoming.length && !events.ended.length) return;
    saveHomeCache(src, events);
    if (src === state.source) return; // visible load owns state
    const prev = sourceSessionCache[src] || {};
    sourceSessionCache[src] = {
      ...prev,
      events, serverTime: res.server_time_utc || null,
      mirrorServerTime: res.mirror_server_time_utc || null,
      eventsFetchedAt: Date.now(),
      channels: prev.channels || [], channelCategories: prev.channelCategories || [],
      channelDirs: prev.channelDirs || [], highlights: prev.highlights || [],
      loaded: { home: true, channels: !!(prev.loaded && prev.loaded.channels),
        highlights: !!(prev.loaded && prev.loaded.highlights) },
      sig: { home: eventsSignature(events),
        channels: prev.sig ? prev.sig.channels : null,
        highlights: prev.sig ? prev.sig.highlights : null },
    };
  } catch { /* background only: switch falls back to cache/network */ }
}
function scheduleStartupPrefetch() {
  const run = () => {
    // Default/visible source first: Channels + Highlights in
    // parallel with whatever tab is showing.
    if (!state.loaded.channels && sourceHasChannels()) loadChannels(false, true);
    if (!state.loaded.highlights && sourceHasHighlights()) loadHighlights(false, true);
    // Then every other source's Home, 2 at a time so the visible
    // source and playback keep the bandwidth.
    const others = Object.keys(SOURCE_NAMES).filter((k) => k !== state.source);
    let i = 0;
    const worker = async () => {
      while (i < others.length) await prefetchSourceHome(others[i++]);
    };
    worker(); worker();
  };
  // After first paint, never in front of it.
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 1500 });
  } else {
    setTimeout(run, 600);
  }
}

// --- stream picker + playback -----------------------------------------------

// --- fastest-play race -----------------------------------------------------
// Rank is measured LATENCY (resolve + manifest first-byte) adjusted
// for the quality the server advertises and the user's quality
// preference — never feed order. Bounded parallel: up to 4 available
// servers concurrently, 5 s cap (user order 2026-12-23: keep the
// race cap at 5 s, not 2.5 s). The first manifest starts a short
// 120 ms grace window so a near-as-fast higher-quality (or
// preference-matching) server can still win; the rest keep running
// in the background so their latencies still land for the settings
// server list and for failover order. The player shell opens
// instantly and only the attach waits (bounded, see player autoPick)
// for this winner. A server with no measurement yet shows no
// latency value — never a fake number.
const RACE_CAP_MS = 5000;
const RACE_SERVERS = 6;
const RACE_GRACE_MS = 120;
// Ping cache (Shihab 2026-12-24, desktop parity 2026-12-27):
// reopening the same match/channel within a minute reuses the
// measured ping/playable verdict instead of re-probing every server
// — winner first from cache, background probes only for servers with
// no fresh verdict. The winner still resolves fresh in the player, so
// tokens never go stale.
const pingCache = new Map(); // _pingKey -> {pingMs, latencyMs, playable, health, at}
const PING_CACHE_MS = 60 * 1000;

// Advertised height from the server label/type ("1080p", "FHD",
// "HD", "SD"), 0 when the feed does not say. Only a ranking hint —
// the engine still ABR-selects the real level after attach.
function optionQualityHeight(o) {
  const t = ((o && o.label) || '') + ' ' + ((o && o.sub) || '');
  const m = t.match(/\b(2160|1440|1080|720|480|360)\s*p?\b/i);
  if (m) return Number(m[1]);
  if (/\b(4k|uhd)\b/i.test(t)) return 2160;
  if (/\b(fhd|full\s*hd)\b/i.test(t)) return 1080;
  if (/\bhd\b/i.test(t)) return 720;
  if (/\bsd\b/i.test(t)) return 480;
  return 0;
}

// Effective score (lower wins): raw latency scaled by quality fit.
// Auto mildly prefers higher quality at near-equal latency; an
// explicit preference strongly prefers an exact match; Force Low
// prefers low rungs (they buffer least). Raw latencyMs is untouched
// so the settings list / Fastest badge stay truthful.
function optionScore(o) {
  if (!o || o.latencyMs == null) return Infinity;
  const h = optionQualityHeight(o);
  let f = 0.97; // unknown quality
  if (state.forceLow) {
    f = h && h <= 480 ? 0.8 : h >= 1080 ? 1.3 : h === 720 ? 1.1 : 1;
  } else if (state.qualityPref && state.qualityPref !== 'auto') {
    const want = parseInt(state.qualityPref, 10);
    f = h === want ? 0.78 : h && h < want ? 0.94 : h > want ? 1.08 : 0.97;
  } else if (h >= 1080) f = 0.88;
  else if (h === 720) f = 0.94;
  else if (h && h <= 480) f = 1;
  return o.latencyMs * f;
}

function buildEventOptions(ev, srcOverride) {
  // Capture the source at build time: a queued multi-view tile or
  // mini player must still resolve against its own source after
  // the user switches. srcOverride is the Scores Watch join: the
  // event comes from the live pool even under another source.
  const src = srcOverride || state.source;
  const streams = Array.isArray(ev.streams) ? ev.streams : [];
  return streams.map((s, i) => ({
    label: s.title || ('Stream ' + (i + 1)),
    sub: s.stream_type || '',
    available: streamAvailable(s),
    // Tokenless is feed-known offline; anything else starts
    // unknown until the race (or the player) proves it either way.
    health: streamAvailable(s) ? 'unknown' : 'offline',
    latencyMs: null,
    pingMs: null,
    resolveMs: null,
    fastest: false,
    failReason: null,
    _resolved: null,
    _resolveP: null,
    _pingKey: src + ':ev:' + ev.id + ':' + (s.id != null ? s.id : i),
    resolve: (force) => invoke('resolve_stream', { eventId: ev.id, streamId: s.id, source: src, force: !!force }),
  }));
}

// Playable-proven first (fastest first), then manifest-only
// measured, then available-but-unmeasured, then known-offline,
// then tokenless/unavailable last. Feed order only breaks ties
// between unmeasured servers. Offline servers stay listed and
// selectable (a probe can be stale) — they just never outrank a
// server that might work.
function optionHealthRank(o) {
  if (!o || o.available === false) return 4;
  if (o.health === 'offline') return 3;
  if (o.latencyMs == null) return 2;
  return o.playable ? 0 : 1;
}
function sortOptionsByLatency(options) {
  options.sort((a, b) => {
    const ra = optionHealthRank(a);
    const rb = optionHealthRank(b);
    if (ra !== rb) return ra - rb;
    const sa = optionScore(a);
    const sb = optionScore(b);
    if (sa !== sb) return sa - sb;
    if (a.latencyMs == null || b.latencyMs == null) return 0;
    return a.latencyMs - b.latencyMs;
  });
  return options;
}

function markFastest(options, complete) {
  // FASTEST only once every server probe has completed (or a
  // complete cached set at open); partial results clear it.
  const allDone = complete || (options.length > 0 && options.every((o) =>
    o.available === false || o.health === 'offline' || o.latencyMs != null
    || o.health === 'online'));
  if (!allDone) { options.forEach((o) => { o.fastest = false; }); return; }
  // FASTEST means fastest PLAYABLE: a 465 ms manifest whose
  // segments 403 must not wear the badge. Manifest-only servers
  // only take it when nothing proved playable.
  let best = null;
  options.forEach((o) => {
    o.fastest = false;
    if (o.available === false || o.health === 'offline' || o.latencyMs == null) return;
    if (!best || (o.playable && !best.playable)
        || (!!o.playable === !!best.playable && o.latencyMs < best.latencyMs)) best = o;
  });
  if (best) best.fastest = true;
}

// First server worth auto-playing: available and not known
// offline; failing that, any available server (an offline verdict
// can be stale — trying beats giving up); failing that, the first
// listed server (least-bad, the player handles the failure).
// -1 only when nothing is listed at all.
function pickPlayableIndex(options) {
  if (!options.length) return -1;
  // A measured online server (probe/race) outranks feed order even
  // before sorting: playable-proven first, then best score.
  let best = -1;
  options.forEach((o, i) => {
    if (o.available === false || o.health === 'offline' || o.latencyMs == null) return;
    if (best < 0 || (o.playable && !options[best].playable)
        || (!!o.playable === !!options[best].playable
          && optionScore(o) < optionScore(options[best]))) best = i;
  });
  if (best >= 0) return best;
  let i = options.findIndex((o) => o.available !== false && o.health !== 'offline');
  if (i >= 0) return i;
  i = options.findIndex((o) => o.available !== false);
  return i >= 0 ? i : 0;
}


// Session dead/slow-host memory (round 11): a host that hard-failed
// (403/404/451) or timed out in the race is deprioritised for the
// rest of the session so repeat plays skip it fast; it is never
// deleted and still races when it is the only option.
const deadHostUntil = new Map();
function streamHostOf(opt) {
  try { return new URL((opt && (opt.url || opt.streamUrl)) || '').host; } catch (_) { return ''; }
}
function noteDeadHost(opt, ms) {
  const h = streamHostOf(opt);
  if (h) deadHostUntil.set(h, Date.now() + (ms || 10 * 60 * 1000));
}
function hostKnownDead(opt) {
  const h = streamHostOf(opt);
  return !!h && (deadHostUntil.get(h) || 0) > Date.now();
}
function preconnectOrigin(url) {
  try {
    const origin = new URL(url).origin;
    if (document.querySelector('link[data-preconnect="' + origin + '"]')) return;
    const l = document.createElement('link');
    l.rel = 'preconnect'; l.href = origin; l.crossOrigin = 'anonymous';
    l.dataset.preconnect = origin;
    document.head.appendChild(l);
  } catch (_) { /* best-effort */ }
}
// --- playable proof (ping-ok-but-no-play fix, Shihab 2026-12-24) --
// A manifest TTFB ("465ms") only proves the playlist host answers.
// PlayZ-style links routinely serve the master playlist fast while
// the variant/segment/key host 403s, times out, or returns an HTML
// error page — the old race crowned that server, the player sat on
// "Reconnecting…", and in-place retries burned ~30 s before failover.
// The probe therefore walks one step further, through the same
// loopback proxy + headers the player will use (so CORS/Referer/UA
// are exactly the playback conditions): master -> first variant ->
// key/init/first segment, reading only the first chunk of media
// (Range-capped, cancelled immediately) so probing every server
// does not steal playback bandwidth. Only a server whose media
// actually arrived is "playable" and can win the race ahead of a
// manifest-only server.
function probeUri(base, uri) {
  try { return new URL(uri, base).toString(); } catch (_) { return uri; }
}
function playlistUris(text) {
  return String(text || '').split(/\r?\n/)
    .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}
function playlistAttrUri(text, tag) {
  const line = String(text || '').split(/\r?\n/)
    .find((l) => l.startsWith(tag));
  if (!line) return null;
  const m = line.match(/URI="([^"]+)"/);
  return m ? m[1] : null;
}
// First media chunk only: Range-capped, body cancelled after the
// first read. A host that 403s Range (seen in the wild; the Rust
// sniff retries plain for the same reason) gets one plain retry
// before it is declared blocked. Throws with the HTTP status in
// the message so shortFailReason classifies it like a manifest 403.
async function probeMediaChunk(url, deadline, ctrls) {
  const attempt = async (range) => {
    const ctrl = new AbortController();
    if (ctrls) ctrls.add(ctrl);
    const timer = setTimeout(() => ctrl.abort(),
      Math.max(1, deadline - performance.now()));
    try {
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: range ? { Range: 'bytes=0-65535' } : undefined,
      });
      if (!resp.ok) {
        if (resp.body && resp.body.cancel) { try { resp.body.cancel(); } catch (_) {} }
        throw new Error('segment HTTP ' + resp.status);
      }
      const ctype = (resp.headers && resp.headers.get
        ? resp.headers.get('content-type') : '') || '';
      let first = null;
      if (resp.body && resp.body.getReader) {
        const reader = resp.body.getReader();
        const { value } = await reader.read();
        first = value || null;
        try { await reader.cancel(); } catch (_) {}
      } else if (resp.body && resp.body.cancel) {
        try { resp.body.cancel(); } catch (_) {}
      }
      // A 200 HTML page is a block/landing page, not media: the
      // player would choke on it exactly like a 403.
      const head = first && first.length
        ? String.fromCharCode(...first.slice(0, 64)).trimStart() : '';
      if (/text\/html/i.test(ctype) || /^<!doctype|^<html/i.test(head)) {
        throw new Error('segment HTTP 403');
      }
      if (first && !first.length) throw new Error('segment empty');
      return true;
    } finally {
      clearTimeout(timer);
      if (ctrls) ctrls.delete(ctrl);
    }
  };
  try {
    return await attempt(true);
  } catch (e) {
    if (/segment HTTP (403|416)/.test(String(e && e.message))) {
      return attempt(false); // Range-hostile host: one plain try
    }
    throw e;
  }
}
// Walk a fetched manifest body to real media. Returns true when a
// segment/init/key chunk arrived, false when the manifest shape
// gives nothing to walk (DASH template without a parseable init,
// empty playlist) — manifest-only, never crowned over playable.
async function probePlayable(url, kind, bodyText, deadline, ctrls) {
  const text = String(bodyText || '');
  if (kind === 'mp4' || kind === 'ts') return true; // manifest fetch WAS media headers
  if (text.includes('#EXTM3U')) {
    let mediaText = text;
    let mediaBase = url;
    if (text.includes('#EXT-X-STREAM-INF')) {
      const variant = playlistUris(text)[0];
      if (!variant) return false;
      mediaBase = probeUri(url, variant);
      const ctrl = new AbortController();
      if (ctrls) ctrls.add(ctrl);
      const timer = setTimeout(() => ctrl.abort(),
        Math.max(1, deadline - performance.now()));
      try {
        const resp = await fetch(mediaBase, { signal: ctrl.signal });
        if (!resp.ok) {
          if (resp.body && resp.body.cancel) { try { resp.body.cancel(); } catch (_) {} }
          throw new Error('manifest HTTP ' + resp.status);
        }
        mediaText = resp.text ? await resp.text() : '';
      } finally {
        clearTimeout(timer);
        if (ctrls) ctrls.delete(ctrl);
      }
      if (!mediaText.includes('#EXTM3U')) return false;
    }
    const keyUri = playlistAttrUri(mediaText, '#EXT-X-KEY');
    if (keyUri && !/METHOD=NONE/i.test(mediaText)) {
      await probeMediaChunk(probeUri(mediaBase, keyUri), deadline, ctrls);
    }
    const mapUri = playlistAttrUri(mediaText, '#EXT-X-MAP');
    const seg = playlistUris(mediaText)[0];
    const mediaUri = mapUri || seg;
    if (!mediaUri) return false;
    await probeMediaChunk(probeUri(mediaBase, mediaUri), deadline, ctrls);
    return true;
  }
  if (text.includes('<MPD')) {
    // DASH: prove the segment host via the initialization template
    // with the first representation substituted. The proxy rewrote
    // templates to token URLs carrying $RepresentationID$/$Bandwidth$
    // as query placeholders, so substitution works on either shape.
    const init = (text.match(/initialization="([^"]+)"/) || [])[1];
    if (!init) return false;
    const rep = text.match(/<Representation[^>]*\bid="([^"]+)"[^>]*\bbandwidth="(\d+)"/)
      || text.match(/<Representation[^>]*\bbandwidth="(\d+)"[^>]*\bid="([^"]+)"/);
    let initUrl = init.replace(/&amp;/g, '&');
    if (rep) {
      const idFirst = /<Representation[^>]*\bid=/.test(rep[0])
        && rep[0].indexOf('id=') < rep[0].indexOf('bandwidth=');
      initUrl = initUrl
        .replace(/\$RepresentationID\$/g, idFirst ? rep[1] : rep[2])
        .replace(/\$Bandwidth\$/g, idFirst ? rep[2] : rep[1]);
    }
    if (initUrl.includes('$')) return false; // unsubstituted: manifest-only
    await probeMediaChunk(probeUri(url, initUrl), deadline, ctrls);
    return true;
  }
  return false;
}

async function raceStreams(options, onProbe) {
  // EVERY listed server is ping-tested when a match/channel opens
  // (Shihab 2026-12-24), not just the first 3 on mobile: the
  // Servers panel must show a measured ping or an honest offline
  // for each row, and failover needs a proven next server. Probes
  // run through a small concurrency queue (mobile 3 / desktop 6)
  // so the whole list is tested without a connection burst
  // stealing playback bandwidth; the winner is picked from the
  // first playable success + grace, and at that moment every
  // probe still in flight is aborted (v2.0.10) — nothing
  // downloads beside the playing stream. Known-offline /
  // dead-host servers queue last but are still tested — a stale
  // verdict must not leave a row unmeasured forever.
  const pool = options.filter((o) => o.available !== false);
  const racers = pool.filter((o) => o.health !== 'offline' && !hostKnownDead(o))
    .concat(pool.filter((o) => o.health === 'offline' || hostKnownDead(o)));
  const concurrency = document.documentElement.classList
    && document.documentElement.classList.contains('mobile') ? 3 : RACE_SERVERS;
  const successes = []; // { opt, playable }
  const raceCtrls = new Set();
  let settled = 0;
  let winnerSettled = false;
  let settleWinner = null;
  let graceTimer = null;
  const winnerP = new Promise((r) => { settleWinner = r; });
  const pickWinner = () => {
    if (winnerSettled) return;
    winnerSettled = true;
    if (graceTimer) clearTimeout(graceTimer);
    // Winner picked: abort every probe still in flight, not just
    // the queued ones. Up to RACE_SERVERS manifest/media probes
    // otherwise kept downloading beside the player's first
    // segments — the native apps give the one playing stream the
    // whole pipe. Aborted attempts are not failures: their catch
    // below returns without touching health/ping.
    for (const ctrl of raceCtrls) { try { ctrl.abort(); } catch (_) {} }
    // Playable-proven beats manifest-only at any latency; within a
    // class the quality-adjusted score decides. Null when every
    // racer failed (honest degrade: caller falls back to least-bad).
    const best = successes.slice().sort((a, b) =>
      (Number(b.playable) - Number(a.playable))
      || (optionScore(a.opt) - optionScore(b.opt)))[0];
    settleWinner(best ? best.opt : null);
  };
  const attempt = async (opt) => {
    const cachedPing = opt._pingKey ? pingCache.get(opt._pingKey) : null;
    if (cachedPing && Date.now() - cachedPing.at < PING_CACHE_MS
        && cachedPing.health === 'online') {
      opt.pingMs = cachedPing.pingMs;
      opt.latencyMs = cachedPing.latencyMs;
      opt.playable = cachedPing.playable;
      opt.health = 'online';
      successes.push({ opt, playable: !!opt.playable });
      settled++;
      const notify = onProbe || options._probeNotify;
      if (typeof notify === 'function') { try { notify(opt); } catch (_) {} }
      if (opt.playable && successes.filter((x) => x.playable).length === 1
          && racers.length > 1) graceTimer = setTimeout(pickWinner, RACE_GRACE_MS);
      if (settled >= racers.length) pickWinner();
      return opt;
    }
    const start = performance.now();
    // Per-attempt cap from when this server's turn starts, so a
    // queued server late in a long list still gets its full test.
    const deadline = start + RACE_CAP_MS;
    try {
      if (!opt._resolveP) opt._resolveP = opt.resolve(); // player reuses same resolve, no duplicate chain
      const resolved = await opt._resolveP;
      if (winnerSettled) return null; // playback owns the pipe now
      if (performance.now() > deadline) throw new Error('timed out');
      const url = resolved && (resolved.proxy_url || resolved.url);
      if (!url) throw new Error('no stream URL');
      // Manifest through the loopback proxy (CORS *, session
      // headers applied server-side): headers = ping. The body is
      // read (playlists are small; the proxy already buffered it)
      // because the playable walk needs the variant/segment URIs —
      // the old headers-only probe is exactly what let a fast
      // manifest with dead segments win.
      opt.resolveMs = Math.round(performance.now() - start);
      const pingStart = performance.now();
      const ctrl = new AbortController();
      raceCtrls.add(ctrl);
      const timer = setTimeout(() => ctrl.abort(),
        Math.max(1, deadline - performance.now()));
      let bodyText = '';
      try {
        const resp = await fetch(url, { signal: ctrl.signal });
        opt.pingMs = Math.round(performance.now() - pingStart); // true server ping (manifest TTFB), resolve excluded
        if (!resp.ok) {
          if (resp.body && resp.body.cancel) { try { resp.body.cancel(); } catch (_) {} }
          throw new Error('manifest HTTP ' + resp.status);
        }
        bodyText = resp.text ? await resp.text() : '';
        if (!resp.text && resp.body && resp.body.cancel) {
          try { resp.body.cancel(); } catch (_) {}
        }
      } finally {
        clearTimeout(timer);
        raceCtrls.delete(ctrl);
      }
      if (winnerSettled) return null; // no media probe beside playback
      const kind = String((resolved && resolved.kind) || '').toLowerCase();
      opt.playable = await probePlayable(url, kind, bodyText, deadline, raceCtrls);
      opt._resolved = resolved;
      preconnectOrigin(url);
      opt.health = 'online';
      opt.failReason = null;
      if (opt._healthKey) {
        noteStreamHealth(opt._healthKey.channelId, opt._healthKey.index,
          opt._healthKey.total, 'online', null);
      }
      // latencyMs = resolve + manifest + media proof: the honest
      // "time to playable" the ranking/failover order uses. The
      // displayed ping stays pingMs (manifest TTFB).
      opt.latencyMs = Math.round(performance.now() - start);
      if (opt._pingKey) pingCache.set(opt._pingKey, {
        pingMs: opt.pingMs, latencyMs: opt.latencyMs,
        playable: !!opt.playable, health: 'online', at: Date.now(),
      });
      successes.push({ opt, playable: !!opt.playable });
      if (opt.playable && successes.filter((s) => s.playable).length === 1
        && racers.length > 1) {
        graceTimer = setTimeout(pickWinner, RACE_GRACE_MS);
      }
      return opt;
    } catch (e) {
      // Aborted because a winner was picked: not a verdict on
      // this server. Leave health/ping/failReason exactly as
      // they were and keep the cached resolve for failover.
      if (winnerSettled && ((e && e.name === 'AbortError')
        || /abort/i.test(String((e && e.message) || '')))) {
        return null;
      }
      opt.playable = false;
      opt._resolveP = null; // failed resolve must not poison retry
      opt.failReason = shortFailReason(e);
      // A hard block (403/404, or 451 upstream-unavailable) on the
      // manifest OR its segment/key means this server cannot play
      // right now: it sorts last, is marked offline for the
      // chips/settings list, and is never picked while an
      // alternative exists. It is NOT deleted — when it is the
      // only server, playOptions still tries it in the player.
      // A timeout or other transient failure keeps the server
      // listed — it may still play when tried directly.
      if (/blocked \(403\)|not found \(404\)|unavailable \(451\)/.test(opt.failReason)) {
        opt.available = false;
        opt.health = 'offline';
        noteDeadHost(opt);
        if (opt._healthKey) {
          noteStreamHealth(opt._healthKey.channelId, opt._healthKey.index,
            opt._healthKey.total, 'offline', null);
        }
      }
      // An inconclusive race failure (timeout, resolve hiccup)
      // keeps the prior health verdict — it proves nothing either
      // way.
      if (/timed out/.test(opt.failReason || '') && !winnerSettled) noteDeadHost(opt, 2 * 60 * 1000);
      opt.latencyMs = null;
      return null;
    } finally {
      settled++;
      // Progressive panel paint: each row's ping lands as its
      // probe settles, not when the slowest server finishes.
      const notify = onProbe || options._probeNotify;
      if (typeof notify === 'function') {
        try { notify(opt); } catch (_) { /* paint is best-effort */ }
      }
      if (settled >= racers.length) pickWinner();
    }
  };
  const queue = racers.slice();
  const workers = [];
  const workerCount = Math.min(concurrency, queue.length);
  for (let i = 0; i < workerCount; i++) {
    workers.push((async () => {
      while (queue.length) {
        if (winnerSettled) {
          // Playback started: stop probing other servers entirely,
          // like the native source apps (one stream, full bandwidth
          // to the player). Background probes competed with segment
          // downloads and stalled playback on every source.
          return;
        }
        await attempt(queue.shift());
      }
    })());
  }
  if (!racers.length) pickWinner();
  const done = Promise.allSettled(workers).then(() => {
    // Do NOT sort `options` here: once the player is open this
    // array IS P.ctx.streams, and reordering it under a live
    // streamIndex silently repoints "now playing" (and failover)
    // at a different server until resortStreams remaps by object.
    // The player's resortStreams (called on done by playOptions /
    // channel descriptor) owns the reorder + index remap; the
    // watch panel sorts its display rows itself either way.
    markFastest(options, true);
    return options;
  });
  const won = await Promise.race([
    winnerP,
    // Winner wait is bounded: at the cap, crown the best success
    // so far (playable first) and abort the rest.
    new Promise((r) => setTimeout(() => { pickWinner(); r(winnerP); }, RACE_CAP_MS)),
  ]);
  return { winner: won, done };
}

// Background pre-resolve: hovering (or focusing) a match row starts the
// race early so a click usually only needs init + first segment. Cached
// per event for 60 s; a stale entry re-races on the next hover.
const prefetchCache = {};
/* Hover intent (200 ms), focus, or pointerdown starts prefetch;
   sweeping a grid does not fire a race per tile passed over. */
function bindHoverPrefetch(el, fn) {
  let timer = null;
  el.addEventListener('pointerenter', () => {
    timer = setTimeout(fn, 200);
  });
  el.addEventListener('pointerleave', () => { if (timer) clearTimeout(timer); });
  el.addEventListener('focus', fn);
  el.addEventListener('pointerdown', fn, { passive: true });
}
function prefetchEvent(ev) {
  if (!ev || !ev.id) return null;
  const hit = prefetchCache[ev.id];
  if (hit && Date.now() - hit.at < 60000) return hit.promise;
  const options = buildEventOptions(ev);
  const p = raceStreams(options).catch(() => null);
  prefetchCache[ev.id] = { at: Date.now(), promise: p, options };
  return p;
}

// --- direct play (v0.3.1) + instant player (v0.3.1) ----------------------
// Match click plays directly with the best server — there is no stream
// picker any more. INSTANT PLAYER: the shell opens SYNCHRONOUSLY in
// the click handler (playStreams → VertexPlayer.open unhides the root
// before its first await) — the latency race NEVER gates the shell.
// The race keeps running behind the spinner: when it settles, the
// player keeps the visible list stable (resortStreams) while
// failover ranks the fastest remaining server internally. The 5 s cap only
// bounds the race, never the shell. Servers known failed/blocked
// (403/404 in the race) are already marked unavailable and are
// skipped both here and by the player's failover.
async function playOptions(options, playCtx, racePromise) {
  sortOptionsByLatency(options);
  markFastest(options);
  options._probeNotify = () => {
    if (window.VertexPlayer && playerKeyNow() === playCtx.key
      && typeof window.VertexPlayer.probeUpdate === 'function') {
      window.VertexPlayer.probeUpdate();
    }
  };
  // Prefer a server that is not known offline/blocked; when every
  // server is, still try the least-bad one in the player instead
  // of giving up here: a probe verdict can be stale, and if it
  // truly fails the player's failover / error overlay handles it.
  const first = pickPlayableIndex(options);
  if (first < 0) {
    toast('No playable streams listed right now.');
    return;
  }
  // Open NOW — before the race settles: the shell/spinner is
  // instant, and the player waits a bounded 900 ms for the race
  // winner (autoPick) before attaching, so Watch lands on the
  // fastest/best server instead of feed order. No winner in time
  // (or none at all, upstream down) attaches `first` and the
  // normal failover/error path handles it honestly.
  playStreams(playCtx.title, playCtx.sub, playCtx.isLive, options, first, {
    key: playCtx.key,
    watch: playCtx.watch || null,
    autoPick: racePromise
      ? () => racePromise.catch(() => null).then((r) => r && r.winner)
      : null,
  });
  if (racePromise) {
    racePromise.catch(() => null).then((race) => {
      if (race && race.done) {
        // Notify only the player still showing THIS stream; no
        // visual re-sort, failover ranking stays internal.
        race.done.then(() => {
          if (window.VertexPlayer && playerKeyNow() === playCtx.key) {
            window.VertexPlayer.resortStreams();
          }
        });
      }
    });
  }
}

function eventTitleSub(ev) {
  const t1name = (ev.team1 && ev.team1.name) || '';
  const t2name = (ev.team2 && ev.team2.name) || '';
  return {
    title: (t1name && t2name) ? `${t1name} vs ${t2name}`
      : ((ev.tournament && ev.tournament.name) || 'Live event'),
    sub: `${(ev.tournament && ev.tournament.name) || ''} · ${fmtTime(ev)}`,
  };
}
function eventMultiViewItem(ev) {
  const { title, sub } = eventTitleSub(ev);
  const options = buildEventOptions(ev);
  const item = {
    title, sub,
    key: 'ev:' + ev.id,
    servers: options,
    serverIndex: Math.max(0, pickPlayableIndex(options)),
    isLive: (ev.status || '').toLowerCase() === 'live',
    resolve: async () => {
      const race = await raceStreams(options);
      const pick = race.winner || options[pickPlayableIndex(options)];
      if (!pick) throw new Error('No streams listed for this match yet.');
      item.serverIndex = options.indexOf(pick);
      if (!pick._resolved && !pick._resolveP) pick._resolveP = pick.resolve();
      return pick._resolved || pick._resolveP;
    },
  };
  return item;
}

// Multi-view add-stream picker source (multiview.js calls this on
// every picker open): the current live matches as multi-view
// items, reusing the same server options/race as card adds.
window.__mvLiveItems = () => (state.events.live || [])
  .filter((ev) => Array.isArray(ev.streams) && ev.streams.length)
  .map((ev) => eventMultiViewItem(ev));

// Multi-view expand-to-single / exit-minimize: open through the
// nav-aware play path so Back/Forward stay correct.
window.__mvPlaySingle = (item, opts) => {
  const servers = Array.isArray(item.servers) && item.servers.length
    ? item.servers
    : [{ label: 'Stream', resolve: item.resolve }];
  playStreams(item.title || 'Stream', item.sub || '', item.isLive !== false,
    servers, item.serverIndex || 0, { key: item.key || undefined });
  if (opts && opts.mini) enterMiniPlayer();
};

async function playEventFastest(ev, srcOverride) {
  const streams = Array.isArray(ev.streams) ? ev.streams : [];
  if (!streams.length) {
    toast('No streams listed for this match yet.');
    return;
  }
  const { title, sub } = eventTitleSub(ev);
  const playCtx = {
    title, sub,
    isLive: (ev.status || '').toLowerCase() === 'live',
    key: 'ev:' + ev.id,
    watch: watchMatchMeta(ev, srcOverride || state.source),
  };
  if (!streams.some(streamAvailable)) {
    toast('No playable streams listed for this match yet.');
    return;
  }
  const hit = (!srcOverride || srcOverride === state.source)
    ? prefetchCache[ev.id] : null;
  const fresh = hit && Date.now() - hit.at < 60000;
  const options = fresh ? hit.options : buildEventOptions(ev, srcOverride);
  const raceP = fresh ? hit.promise : raceStreams(options);
  await playOptions(options, playCtx, raceP);
}

function channelOptions(ch, feedSource) {
  const src = feedSource || state.source; // captured: see buildEventOptions
  const streams = Array.isArray(ch.streams) ? ch.streams : [];
  const chId = ch.id != null ? String(ch.id) : ch.name;
  const ordered = streams
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (streamAvailable(b.s) - streamAvailable(a.s)) || (a.i - b.i));
  const cached = healthEntryFor('krira', '', chId);
  return ordered.map(({ s, i }) => {
    const probed = cached && Array.isArray(cached.streams)
      ? cached.streams.find((st) => st.index === i) : null;
    return {
      label: (s && s.title) || ('Stream ' + (i + 1)),
      sub: (s && s.stream_type) || '',
      available: streamAvailable(s),
      // Probe verdict when known; tokenless is feed-known
      // offline; otherwise unknown until probed/raced.
      health: !streamAvailable(s) ? 'offline'
        : probed ? normalizeHealth(probed.health) : 'unknown',
      latencyMs: probed && probed.health === 'online' ? probed.ms : null,
      pingMs: probed && probed.health === 'online' ? probed.ms : null,
      resolveMs: null,
      fastest: false,
      failReason: null,
      _resolved: null,
      _resolveP: null,
      _pingKey: src + ':ch:' + chId + ':' + i,
      _healthKey: { channelId: chId, index: i, total: streams.length },
      resolve: (force) => invoke('resolve_channel', { channelId: chId, streamIndex: i, source: src, force: !!force }),
    };
  });
}
function channelMultiViewItem(ch) {
  const options = channelOptions(ch);
  const item = {
    title: ch.name || 'Channel', sub: ch.category || '',
    key: 'ch:' + (ch.id != null ? ch.id : ch.name),
    servers: options,
    serverIndex: Math.max(0, pickPlayableIndex(options)),
    isLive: true,
    resolve: async () => {
      const race = await raceStreams(options);
      const pick = race.winner || options[pickPlayableIndex(options)];
      if (!pick) throw new Error('No streams listed for this channel yet.');
      item.serverIndex = options.indexOf(pick);
      if (!pick._resolved && !pick._resolveP) pick._resolveP = pick.resolve();
      return pick._resolved || pick._resolveP;
    },
  };
  return item;
}

// A channel as a player descriptor (shared by click-to-play and
// zapping). Null when there is nothing playable — the click path
// toasts the reason, zap skips the channel. Multi-stream channels
// race their servers behind the already-open player shell (the race
// never gates the shell), then re-sort for failover.
function channelPlayDescriptor(ch, feedSource) {
  const streams = Array.isArray(ch.streams) ? ch.streams : [];
  if (!streams.length) return null;
  const chId = ch.id != null ? String(ch.id) : ch.name;
  const opts = channelOptions(ch, feedSource);
  if (opts.length === 1 && !opts[0].available) return null;
  sortOptionsByLatency(opts);
  markFastest(opts);
  // All offline/blocked: least-bad still tries in-player (a probe
  // verdict can be stale; the picker marks it Offline meanwhile).
  const first = pickPlayableIndex(opts);
  // One shared race, started lazily by whichever comes first: the
  // player's bounded autoPick wait on open, or afterOpen (stub /
  // zap paths). Building a descriptor alone never races, so
  // multi-view picker lists do not fire dozens of races.
  let raceP = null;
  const startRace = () => {
    if (!raceP) {
      const key = 'ch:' + chId;
      opts._probeNotify = () => {
        if (window.VertexPlayer && playerKeyNow() === key
          && typeof window.VertexPlayer.probeUpdate === 'function') {
          window.VertexPlayer.probeUpdate();
        }
      };
      raceP = raceStreams(opts).then((race) => {
        if (race && race.done) {
          race.done.then(() => {
            if (window.VertexPlayer && playerKeyNow() === key) {
              window.VertexPlayer.resortStreams();
            }
          });
        }
        return race;
      }).catch(() => null);
    }
    return raceP;
  };
  return {
    descriptor: {
      title: ch.name || 'Channel',
      sub: opts.length === 1 ? '' : (ch.category || ''),
      isLive: true, streams: opts, index: first,
      reconnect: false, key: 'ch:' + chId,
      watch: {
        kind: 'channel', source: feedSource || state.source,
        channel: {
          id: chId, name: ch.name || 'Channel',
          category: ch.category || '', logo: ch.logo || '',
        },
      },
      autoPick: opts.length > 1
        ? () => startRace().then((r) => r && r.winner)
        : null,
    },
    afterOpen: opts.length > 1 ? () => { startRace(); } : null,
  };
}

const channelPrefetchCache = {};
function prefetchChannel(ch, feedSource) {
  const src = feedSource || state.source;
  const chId = ch && ch.id != null ? String(ch.id) : ch && ch.name;
  if (!chId) return null;
  const key = src + ':' + chId;
  const hit = channelPrefetchCache[key];
  if (hit && Date.now() - hit.at < 60000) return hit.built;
  const built = channelPlayDescriptor(ch, src);
  if (!built) return null;
  channelPrefetchCache[key] = { at: Date.now(), built };
  if (built.afterOpen) built.afterOpen(); // start the shared race early
  return built;
}
function openChannelStreams(ch, zapCtx) {
  const streams = Array.isArray(ch.streams) ? ch.streams : [];
  if (!streams.length) {
    toast('No streams listed for this channel yet.');
    return;
  }
  const built = prefetchChannel(ch, zapCtx && zapCtx.source)
    || channelPlayDescriptor(ch, zapCtx && zapCtx.source);
  if (!built) {
    toast('This channel has no playable stream URL in the feed right now.');
    return;
  }
  playDescriptor(built.descriptor, { zap: zapCtx || null, afterOpen: built.afterOpen });
}

// The resolved server list is handed to the player whole (sorted by
// measured latency, winner first): server switching stays available
// inside the player settings, and its failover walks the same list.
// Opening the player is a history step: the descriptor (with its
// stream-identity key) is stored on the stack so Forward re-opens
// this same stream at the captured server index.
let diagAttemptId = null;
function playStreams(title, sub, isLive, streams, index, opts) {
  const v = VAF();
  if (v) {
    diagAttemptId = v.startPlaybackAttempt({
      kind: (opts && opts.watch && opts.watch.kind) || 'stream',
      source: (opts && opts.watch && opts.watch.source) || state.source,
      title: String(title || ''),
      live: !!isLive,
      servers: Array.isArray(streams) ? streams.length : 0,
      serverIndex: index || 0,
    });
    v.notePlayback(diagAttemptId, 'open', { servers: Array.isArray(streams) ? streams.length : 0 });
  }
  pushNav(playerEntry({
    title, sub, isLive, streams,
    index: index || 0,
    reconnect: !!(opts && opts.reconnect),
    key: (opts && opts.key) || (title + '|' + sub),
    // Zap context only for channel/IPTV live lists; anything else
    // (matches, highlights, movies, series, catch-up) clears __zap
    // in openPlayerEntry. The descriptor carries it so Forward
    // re-opening restores zapping at the same position.
    zap: (opts && opts.zap) || null,
    autoPick: (opts && opts.autoPick) || null,
    // Watch-page meta (kind + captured source + snapshot): the
    // schedule keys off this, never off the current source.
    watch: (opts && opts.watch) || null,
  }));
  if (opts && opts.afterOpen) {
    try { opts.afterOpen(); } catch { /* race is best-effort */ }
  }
}

function playDescriptor(descriptor, opts) {
  playStreams(descriptor.title, descriptor.sub, descriptor.isLive,
    descriptor.streams, descriptor.index, {
      key: descriptor.key,
      reconnect: descriptor.reconnect,
      zap: (opts && opts.zap) || null,
      afterOpen: opts && opts.afterOpen,
      autoPick: descriptor.autoPick || null,
      watch: descriptor.watch || null,
    });
}

// --- channels -----------------------------------------------------------------

function parseChannels(res) {
  const data = (res && res.data) || res || {};
  const categories = asArray(data.categories);
  const playlists = asArray(data.playlists);
  const channels = [];
  // Real feed: the categories carry the channels (each with streams);
  // the playlists are M3U lists, not channels.
  categories.forEach((cat) => {
    const catName = (cat && cat.name) || cat || '';
    asArray(cat && cat.channels).forEach((ch) => channels.push({ ...ch, category: ch.category || catName }));
  });
  // Mock / legacy shape: playlists carry the channels.
  if (!channels.length) {
    playlists.forEach((pl) => {
      if (pl && Array.isArray(pl.channels)) {
        pl.channels.forEach((ch) => channels.push({ ...ch, category: ch.category || pl.name || '' }));
      } else if (pl && pl.name) {
        channels.push(pl);
      }
    });
  }
  if (!channels.length) asArray(data.channels).forEach((ch) => channels.push(ch));
  if (!channels.length && Array.isArray(res)) res.forEach((ch) => channels.push(ch));
  const catNames = categories.map((c) => (c && c.name) || c).filter(Boolean);
  const dirs = categories
    .filter((c) => c && typeof c === 'object' && c.name)
    .map((c) => ({
      name: c.name,
      logo: c.logo || '',
      lazy: !!c.lazy,
      count: Number.isInteger(c.count) ? c.count : null,
      list: c.list || '',
      index: Number.isInteger(c.index) ? c.index : -1,
    }));
  return {
    channels,
    dirs,
    categories: catNames.length ? [...new Set(catNames)] : [...new Set(channels.map((c) => c.category).filter(Boolean))].sort(),
  };
}

// Round 9 (Drive-video parity): no duplicate category chip row and
// no status line — the boxes / back-header / Choose chips carry the
// navigation, like the source apps. Kept as a no-op for callers.
function buildChannelChips() {
  if (els.channelChips) { els.channelChips.innerHTML = ''; els.channelChips.classList.add('hidden'); }
}

function channelScrollSave(key) {
  if (els.mainScroll) state.channelScroll[key] = els.mainScroll.scrollTop || 0;
}
function channelScrollRestore(key) {
  const y = state.channelScroll[key] || 0;
  requestAnimationFrame(() => { if (els.mainScroll) els.mainScroll.scrollTop = y; });
}

function selectChannelCategory(value) {
  if (state.channelView === 'boxes') channelScrollSave('boxes');
  // Drill-in is a nav place: topbar Back returns to the category
  // grid, not the previous tab (bug hunt 2026-12-27). Capture the
  // grid state into the current entry before changing it.
  const drill = value !== 'all' && state.tab === 'channels' && !watchMounted();
  if (drill) captureCurrent();
  state.channelCategory = value;
  state.channelGroup = 'all';
  state.channelBroadcaster = null;
  state.channelCountry = 'all';
  if (value === 'all' && !state.channelQuery.trim()) {
    state.channelView = 'boxes';
  } else if (state.source === 'meda' && value !== '__fav__' && !state.channelQuery.trim()) {
    state.channelView = 'broadcasters'; // genre -> broadcasters -> channels
  } else {
    state.channelView = 'list';
  }
  renderChannels();
  if (drill) pushNav(viewEntry('channels'), { skipCapture: true });
  else scheduleNavReplace();
  loadLazyChannelCategory(value);
}

function channelBack() {
  const cur = navStack[navIdx];
  if (cur && cur.kind === 'view' && cur.tab === 'channels'
      && cur.ui && ((cur.ui.category && cur.ui.category !== 'all') || cur.ui.broadcaster)
      && navIdx > 0) {
    goBack();
    return;
  }
  if (state.channelView === 'list' && state.source === 'meda' && state.channelBroadcaster) {
    state.channelBroadcaster = null;
    state.channelView = 'broadcasters';
    renderChannels();
    channelScrollRestore('broadcasters');
  } else {
    state.channelCategory = 'all';
    state.channelGroup = 'all';
    state.channelBroadcaster = null;
    state.channelCountry = 'all';
    state.channelView = 'boxes';
    renderChannels();
    channelScrollRestore('boxes');
  }
  scheduleNavReplace();
}

// CrexiFy/PlayZ/LivXow/MaxLIV lazy categories arrive with no channels
// (`lazy: true`); the first selection fetches that one playlist.
// Duplicate category names (Sony IND x2) merge by name, like the
// source apps: every lazy dir with that name loads.
async function loadLazyChannelCategory(name) {
  const src = state.source;
  if (!['crexify', 'playz', 'livxow', 'maxliv'].includes(src) || !name || name === 'all' || name === '__fav__') return;
  const dirs = (state.channelDirs || []).filter((d) => d.name === name && d.lazy && d.index >= 0
    && !state.channelLazyLoaded.has(src + ':' + d.list + ':' + d.index));
  if (!dirs.length) return;
  if (state.channelLazyLoading.has(name)) return;
  state.channelLazyLoading.add(name);
  renderChannels(); // loading head
  try {
    const command = src === 'playz' ? 'get_playz_category_channels'
      : src === 'livxow' ? 'get_livxow_category_channels'
      : src === 'maxliv' ? 'get_maxliv_category_channels' : 'get_crexify_category_channels';
    let added = 0;
    for (const dir of dirs) {
      try {
        const res = await invoke(command, { list: dir.list, index: dir.index });
        if (src !== state.source) return;
        const chans = asArray(res && res.channels).map((ch) => ({ ...ch, category: ch.category || name }));
        state.channelLazyLoaded.add(src + ':' + dir.list + ':' + dir.index);
        if (chans.length) { state.channels = state.channels.concat(chans); added += chans.length; }
      } catch { /* one duplicate failing must not block the other */ }
    }
    if (!added) { toast(`${name} has no playable channels right now.`); return; }
    state.dataVersion.channels++;
    renderChannels();
  } catch (e) {
    if (src === state.source) toast(`Could not load ${name}: ${errText(e)}`);
  } finally {
    state.channelLazyLoading.delete(name);
    if (src === state.source && state.tab === 'channels') renderChannels();
  }
}

function filteredChannels() {
  const q = state.channelQuery.trim().toLowerCase();
  return state.channels.filter((ch) => {
    if (state.channelCategory === '__fav__' && !state.favourites.has('ch:' + (ch.id != null ? ch.id : ch.name))) return false;
    if (state.channelCategory !== 'all' && state.channelCategory !== '__fav__' && (ch.category || '') !== state.channelCategory) return false;
    if (state.channelBroadcaster && broadcasterOf(ch) !== state.channelBroadcaster) return false;
    if (state.source === 'meda' && state.channelCountry !== 'all'
        && (ch.country || '') !== state.channelCountry) return false;
    if (state.channelGroup !== 'all' && (ch.group || '') !== state.channelGroup) return false;
    if (q && !(ch.name || '').toLowerCase().includes(q)) return false;
    return true;
  });
}

// Header count text kept for the (hidden) status node / tests; the
// visible page carries no status line in round 9.
function channelStatusText(shown) {
  const total = state.channels.length;
  const base = shown === total
    ? `${total} channel${total === 1 ? '' : 's'}`
    : `${shown} of ${total} channels`;
  return base + ' · ' + sourceName() + (MOCK ? ' · demo data (no desktop shell)' : '');
}

/* Source-app placeholder logos (round 9): CrexiFy swirl, PlayZ black
   circle + white play, MaxLIV play logo, MEDA+ watermark initials.
   Real logo fields always win; no letter avatars. */
function channelPlaceholderHtml(name) {
  const src = state.source;
  if (src === 'playz' || src === 'livxow') {
    return '<span class="tile-logo tile-ph tile-ph-playz"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="#fff"/></svg></span>';
  }
  if (src === 'maxliv') {
    return '<span class="tile-logo tile-ph tile-ph-maxliv"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8l6 4-6 4z" fill="currentColor"/></svg></span>';
  }
  if (src === 'meda') {
    const ini = esc((name || 'TV').trim().slice(0, 2));
    return `<span class="tile-logo tile-ph tile-ph-meda">${ini}</span>`;
  }
  // CrexiFy swirl
  return '<span class="tile-logo tile-ph tile-ph-crexify"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v4h-4"/></svg></span>';
}
function channelLogoHtml(ch, cls) {
  const logo = ch.logo || '';
  if (!logo) return channelPlaceholderHtml(ch.name);
  return `<img class="${cls || 'tile-logo'}" src="${esc(logo)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML=channelPlaceholderHtml(${esc(JSON.stringify(ch.name || ''))})">`;
}

/* Shared channel tile grid (round 9): same 4-col tile component for
   every source; MaxLIV VOD categories use the poster variant. */
function isPosterCategory() {
  if (state.source !== 'maxliv') return false;
  const cat = (state.channelCategory || '').toLowerCase();
  return cat !== 'all' && cat !== '__fav__' && !cat.includes('sonyliv') && cat !== 'sports';
}
function channelTile(ch, idx, shownChannels, customKeys) {
  const key = 'ch:' + (ch.id != null ? ch.id : ch.name);
  const fav = state.favourites.has(key);
  const streams = Array.isArray(ch.streams) ? ch.streams : [];
  const chId = ch.id != null ? ch.id : ch.name;
  const poster = isPosterCategory();
  const card = document.createElement('button');
  card.type = 'button';
  card.className = (poster ? 'poster-tile' : 'chan-tile')
    + (cardOfflineFor('krira', '', chId, streams) ? ' is-offline' : '');
  const art = poster
    ? ((ch.poster || ch.logo)
      ? `<img class="poster-img" src="${esc(ch.poster || ch.logo)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML=channelPlaceholderHtml(${esc(JSON.stringify(ch.name || ''))})">`
      : channelPlaceholderHtml(ch.name))
    : channelLogoHtml(ch);
  card.innerHTML = `${art}<span class="tile-name">${esc(ch.name)}</span>`
    + (fav ? `<span class="tile-fav">${starSvg(true, 13)}</span>` : '')
    + `<span class="tile-badge">${latBadgeHtml('krira', '', chId, { inline: true, feedStreams: streams })}</span>`
    + '<span class="card-kebab-slot tile-kebab"></span>';
  refreshCustomFromVertexTV(ch, customKeys);
  const kebabSlot = card.querySelector('.card-kebab-slot');
  if (kebabSlot) {
    kebabSlot.appendChild(kebabButton(ch.name, () => {
      const on = state.favourites.has(key);
      return [
        { label: 'Add to playlist', icon: LIST_PLUS_SVG,
          onSelect: () => openAddToPlaylistPicker(customEntryForVertexTV(ch)) },
        { label: 'Add to multi-view', icon: MV_SVG,
          onSelect: () => addToMultiView(channelMultiViewItem(ch)) },
        { label: on ? 'Unfavourite' : 'Favourite', icon: starSvg(on, 17),
          onSelect: () => toggleFavourite(key) },
      ];
    }));
  }
  card.addEventListener('click', () => openChannelStreams(ch, channelZapContext(shownChannels, idx)));
  bindHoverPrefetch(card, () => prefetchChannel(ch));
  return card;
}
// Back-compat name for older callers/tests.
function channelCard(ch, idx, shownChannels, customKeys) {
  return channelTile(ch, idx, shownChannels, customKeys);
}

/* MEDA+ broadcaster derivation: real broadcaster field first, then
   known broadcaster prefixes, then the first name token. */
const KNOWN_BROADCASTERS = ['beIN Sports', 'beIN', 'DAZN', 'ESPN', 'Sky Sports', 'Sky', 'TNT Sports', 'TNT',
  'Canal+', 'Eurosport', 'Star Sports', 'Sony', 'Willow', 'SuperSport', 'Astro', 'Premier Sports',
  'LaLiga TV', 'Movistar', 'Ziggo Sport', 'Viaplay', 'Setanta', 'Sport TV', 'Arena Sport', 'Nova Sports',
  'Cosmote Sport', 'Eleven Sports', 'Fox Sports', 'NBC Sports', 'CBS Sports', 'Paramount', 'Peacock',
  'Fubo', 'Sling', 'DirecTV', 'Optus Sport', 'Stan Sport', 'Kayo', 'BT Sport', 'ITV', 'BBC', 'RTÉ'];
function broadcasterOf(ch) {
  if (ch.broadcaster && String(ch.broadcaster).trim()) return String(ch.broadcaster).trim();
  const name = (ch.name || '').trim();
  for (const b of KNOWN_BROADCASTERS) {
    if (name.toLowerCase().startsWith(b.toLowerCase())) return b;
  }
  const tok = name.split(/[\s|:\-]+/)[0] || '';
  return tok.length >= 2 && !/^\d+$/.test(tok) ? tok : 'Other';
}

const MEDA_GENRE_COLOURS = {
  sports: '#7b2d8b', news: '#b03a2e', movies: '#1f6f8b', entertainment: '#c2185b',
  kids: '#e67e22', music: '#5e35b1', documentary: '#2e7d32', lifestyle: '#00838f',
  religious: '#6d4c41', 'general tv': '#37474f', general: '#37474f',
};
function medaGenreColour(name) {
  return MEDA_GENRE_COLOURS[(name || '').trim().toLowerCase()] || '#4a2b5c';
}


/* Category box icon fallback: feed logo first, then first channel
   logo (channelCategoryBoxes), then this SVG genre icon. */
function categoryIconHtml(name) {
  const n = (name || '').toLowerCase();
  const paths = {
    sport: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.5 5.5c4 3 9 3 13 0M5.5 18.5c4-3 9-3 13 0"/>',
    news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 8h3v9a2 2 0 0 1-2 2"/><path d="M7 9h7M7 13h7M7 17h4"/>',
    movie: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M3 15h18M8 5v14M16 5v14"/>',
    kids: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r=".6" fill="currentColor"/><circle cx="15" cy="10" r=".6" fill="currentColor"/><path d="M8 15c1.2 1.4 6.8 1.4 8 0"/>',
    music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    doc: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/>',
    entertainment: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7 6.6 19.6l1.1-6L3.2 9.4l6.1-.8z"/>',
    lifestyle: '<path d="M12 21C7 17 4 13.5 4 9.8A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8 3.8C20 13.5 17 17 12 21z"/>',
    religious: '<path d="M12 3v18M7 8h10M5 21h14"/>',
    tv: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 3 4 4 4-4"/>',
  };
  let key = 'tv';
  if (/sport|football|cricket|tennis|golf|racing|f1/.test(n)) key = 'sport';
  else if (/news/.test(n)) key = 'news';
  else if (/movie|film|cinema|series|drama/.test(n)) key = 'movie';
  else if (/kid|child|cartoon|animation/.test(n)) key = 'kids';
  else if (/music/.test(n)) key = 'music';
  else if (/document|nature|science|history|discovery|national geo/.test(n)) key = 'doc';
  else if (/entertain|comedy|show/.test(n)) key = 'entertainment';
  else if (/lifestyle|food|travel|health|fashion|home/.test(n)) key = 'lifestyle';
  else if (/relig|islam|quran|church|spiritual/.test(n)) key = 'religious';
  return '<span class="cat-box-logo cat-box-genre" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths[key] + '</svg></span>';
}
function categoryLogoHtml(d) {
  if (!d.logo) return categoryIconHtml(d.name);
  return `<img class="cat-box-logo" src="${esc(d.logo)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML=categoryIconHtml(${esc(JSON.stringify(d.name || ''))})">`;
}

function channelCategoryBoxes() {
  const counts = new Map();
  const firstLogo = new Map();
  state.channels.forEach((ch) => {
    const cat = ch.category || '';
    counts.set(cat, (counts.get(cat) || 0) + 1);
    if (ch.logo && !firstLogo.has(cat)) firstLogo.set(cat, ch.logo);
  });
  const dirs = (state.channelDirs && state.channelDirs.length)
    ? state.channelDirs
    : state.channelCategories.map((name) => ({ name, logo: '', lazy: false }));
  // Duplicate names merge into one box (source behaviour); the
  // merged box loads every lazy dir with that name.
  const seen = new Set();
  const out = [];
  dirs.forEach((d) => {
    if (seen.has(d.name)) return;
    seen.add(d.name);
    out.push({ ...d, logo: d.logo || firstLogo.get(d.name) || '', count: d.count != null ? d.count : (counts.get(d.name) || 0) });
  });
  return out;
}

function renderChannelHead() {
  const head = els.channelHead;
  if (!head) return;
  head.innerHTML = '';
  const inCategory = state.channelView !== 'boxes' && state.channelCategory !== 'all';
  if (!inCategory) { head.classList.add('hidden'); return; }
  head.classList.remove('hidden');
  const title = state.channelCategory === '__fav__' ? 'Favourites'
    : state.channelBroadcaster || state.channelCategory;
  const row = document.createElement('div');
  row.className = 'chan-head-row';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'chan-back';
  back.setAttribute('aria-label', 'Back');
  back.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5.5-7 6.5 7 6.5"/></svg>';
  back.addEventListener('click', channelBack);
  const h = document.createElement('h2');
  h.className = 'chan-head-title';
  h.textContent = title;
  row.appendChild(back);
  row.appendChild(h);
  if (state.source === 'meda' && state.channelView === 'broadcasters') {
    const n = state.channels.filter((ch) => ch.category === state.channelCategory).length;
    const sub = document.createElement('span');
    sub.className = 'chan-head-sub';
    sub.textContent = `${n} channels playing now`;
    row.appendChild(sub);
  }
  if (state.channelLazyLoading.has(state.channelCategory)) {
    const sub = document.createElement('span');
    sub.className = 'chan-head-sub';
    sub.textContent = 'Loading…';
    row.appendChild(sub);
  }
  head.appendChild(row);
  // MEDA+ country chips on the broadcasters level.
  if (state.source === 'meda' && state.channelView === 'broadcasters') {
    const countries = [...new Set(state.channels
      .filter((ch) => ch.category === state.channelCategory && ch.country)
      .map((ch) => ch.country))].sort();
    if (countries.length) {
      const chips = document.createElement('div');
      chips.className = 'chips chan-choose';
      const mk = (value, label) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (state.channelCountry === value ? ' active' : '');
        b.textContent = label;
        b.onclick = () => { state.channelCountry = value; renderChannels(); };
        chips.appendChild(b);
      };
      mk('all', 'All countries');
      countries.forEach((c) => mk(c, c));
      head.appendChild(chips);
    }
  }
  // Choose sub-group chips (CrexiFy/PlayZ/MaxLIV-SonyLIV): only when
  // the category's channels actually carry groups. All keeps every
  // channel, duplicates included, like the source apps.
  if (state.channelView === 'list' && state.source !== 'meda') {
    const groups = [...new Set(state.channels
      .filter((ch) => ch.category === state.channelCategory && ch.group
        && ch.group !== 'Ungrouped')
      .map((ch) => ch.group))];
    if (groups.length >= 2 || (groups.length === 1 && groups[0] !== state.channelCategory)) {
      const label = document.createElement('span');
      label.className = 'chan-choose-label';
      label.textContent = 'Choose';
      const chips = document.createElement('div');
      chips.className = 'chips chan-choose';
      chips.appendChild(label);
      const mk = (value, text) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (state.channelGroup === value ? ' active' : '');
        b.textContent = text;
        b.onclick = () => { state.channelGroup = value; renderChannels(); };
        chips.appendChild(b);
      };
      mk('all', 'All');
      groups.forEach((g) => mk(g, g));
      head.appendChild(chips);
    }
  }
}

function renderChannelBoxes() {
  els.channelGrid.className = 'cat-box-grid src-' + state.source;
  const boxes = channelCategoryBoxes();
  boxes.forEach((d) => {
    const b = document.createElement('button');
    b.type = 'button';
    if (state.source === 'meda') {
      // MEDA+ genre box: fixed genre colour, name top-left, N live,
      // giant 2-letter watermark, no logo.
      b.className = 'cat-box meda-genre-box';
      b.style.background = `linear-gradient(135deg, ${medaGenreColour(d.name)}, color-mix(in srgb, ${medaGenreColour(d.name)} 55%, #000))`;
      b.innerHTML = categoryLogoHtml(d)
        + `<span class="meda-genre-main"><span class="cat-box-name">${esc(d.name)}</span>`
        + `<span class="meda-genre-live">${d.count} live</span></span>`;
    } else {
      b.className = 'cat-box';
      if (b.style.setProperty) b.style.setProperty('--box-tint', crestHue(d.name));
      const logoHtml = categoryLogoHtml(d);
      b.innerHTML = logoHtml
        + `<span class="cat-box-main"><span class="cat-box-name">${esc(d.name)}</span></span>`;
    }
    b.addEventListener('click', () => selectChannelCategory(d.name));
    els.channelGrid.appendChild(b);
  });
  // MEDA+ Popular now: only with real programme data, never faked.
  if (state.source === 'meda') {
    const popular = state.channels.filter((ch) => ch.programme).slice(0, 10);
    if (popular.length) {
      const sec = document.createElement('div');
      sec.className = 'meda-popular';
      sec.innerHTML = '<h3 class="meda-popular-title">Popular now</h3>';
      popular.forEach((ch, i) => {
        const r = document.createElement('button');
        r.type = 'button';
        r.className = 'meda-popular-row';
        r.innerHTML = `<span class="meda-popular-rank">${i + 1}</span>`
          + channelLogoHtml(ch, 'meda-popular-logo')
          + `<span class="meda-popular-main"><span class="meda-popular-name">${esc(ch.name)}</span>`
          + `<span class="meda-popular-prog">${esc(ch.programme)}</span></span>`;
        r.addEventListener('click', () => openChannelStreams(ch, channelZapContext(popular, i)));
        sec.appendChild(r);
      });
      els.channelGrid.appendChild(sec);
    }
  }
  if (els.channelStatus) {
    els.channelStatus.textContent = boxes.length + ' categories · ' + sourceName()
      + (MOCK ? ' · demo data (no desktop shell)' : '');
  }
  if (els.channelSearch) {
    els.channelSearch.placeholder = state.source === 'meda'
      ? `Search ${state.channels.length} channels` : 'Search channels…';
  }
  els.channelEmpty.classList.toggle('hidden', boxes.length > 0);
  if (!boxes.length) quietEmptyInto(els.channelEmpty, 'No categories here',
    'This source has no channel categories right now.', 'tv');
  renderedKey.channels = channelsRenderKey();
}

function renderBroadcasters() {
  els.channelGrid.className = 'broadcaster-grid';
  const inGenre = state.channels.filter((ch) => ch.category === state.channelCategory
    && (state.channelCountry === 'all' || (ch.country || '') === state.channelCountry));
  const byName = new Map();
  inGenre.forEach((ch) => {
    const b = broadcasterOf(ch);
    if (!byName.has(b)) byName.set(b, { name: b, count: 0, logo: '' });
    const rec = byName.get(b);
    rec.count++;
    if (ch.logo && !rec.logo) rec.logo = ch.logo;
  });
  const list = [...byName.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  list.forEach((rec) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'broadcaster-box';
    const logoHtml = rec.logo
      ? `<img class="broadcaster-logo" src="${esc(rec.logo)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML=channelPlaceholderHtml(${esc(JSON.stringify(rec.name))})">`
      : channelPlaceholderHtml(rec.name).replace('tile-logo', 'broadcaster-logo');
    b.innerHTML = logoHtml
      + `<span class="broadcaster-name">${esc(rec.name)}</span>`
      + `<span class="broadcaster-count">${rec.count} channel${rec.count === 1 ? '' : 's'}</span>`;
    b.addEventListener('click', () => {
      channelScrollSave('broadcasters');
      captureCurrent();
      state.channelBroadcaster = rec.name;
      state.channelView = 'list';
      renderChannels();
      if (els.mainScroll) els.mainScroll.scrollTop = 0;
      pushNav(viewEntry('channels'), { skipCapture: true });
    });
    els.channelGrid.appendChild(b);
  });
  els.channelEmpty.classList.toggle('hidden', list.length > 0);
  if (!list.length) quietEmptyInto(els.channelEmpty, 'No broadcasters here',
    'Try another country or genre.', 'tv');
  renderedKey.channels = channelsRenderKey();
}

function renderChannels() {
  clearNoAnim(els.channelGrid);
  if (!sourceHasChannels()) { els.channelGrid.innerHTML = ''; return; }
  buildChannelChips();
  if (els.channelStatus) els.channelStatus.classList.add('hidden');
  const boxesView = state.channelView === 'boxes' && state.channelCategory === 'all'
    && !state.channelQuery.trim() && state.loaded.channels;
  if (boxesView) {
    els.channelGrid.innerHTML = '';
    renderChannelHead();
    renderChannelBoxes();
    return;
  }
  if (state.channelView === 'broadcasters' && state.loaded.channels
      && !state.channelQuery.trim()) {
    els.channelGrid.innerHTML = '';
    renderChannelHead();
    renderBroadcasters();
    return;
  }
  const poster = isPosterCategory();
  els.channelGrid.className = poster ? 'poster-grid' : 'chan-tile-grid';
  renderChannelHead();
  const list = filteredChannels();
  if (state.loaded.channels) els.channelStatus.textContent = channelStatusText(list.length);
  if (list.length > 0 || !state.loaded.channels) els.channelEmpty.classList.add('hidden');
  else if (state.channelLazyLoading.has(state.channelCategory)) els.channelEmpty.classList.add('hidden');
  else {
    if (state.channelQuery.trim()) {
      quietEmptyInto(els.channelEmpty,
        `No channels match “${state.channelQuery.trim()}”.`,
        'Try a different search.', 'search');
    } else {
      quietEmptyInto(els.channelEmpty, 'Channels not available!',
        'Try another category.', 'search');
    }
  }
  const prevHeight = els.channelGrid.offsetHeight || 0;
  els.channelGrid.innerHTML = '';
  // Lazy category still fetching: tile/poster skeleton in the final
  // grid instead of a blank page under the head (round 10).
  if (!list.length && state.channelLazyLoading.has(state.channelCategory)) {
    const v = VAF();
    if (v && v.skeletonItems) {
      v.skeletonItems('channels-list', { poster }).forEach((n) => els.channelGrid.appendChild(n));
    }
    return;
  }
  const shownChannels = list.slice(0, 400);
  const customKeys = customKeyIndexSnapshot();
  const jobs = chunkJobs(shownChannels, 48, 64, (ch, idx) => {
    els.channelGrid.appendChild(channelTile(ch, idx, shownChannels, customKeys));
  });
  if (list.length > 400) {
    jobs.push(() => {
      const more = document.createElement('p');
      more.className = 'muted';
      more.textContent = `Showing 400 of ${list.length} — narrow the search or pick a category to see the rest.`;
      els.channelGrid.appendChild(more);
    });
  }
  progressiveRender('channels', els.channelGrid, jobs, () => {
    renderedKey.channels = channelsRenderKey();
    scheduleLatencyMeasure();
  }, prevHeight);
  if (jobs.length > 1) scheduleLatencyMeasureAfterPaint();
}


async function loadChannels(force, quiet) {
  if (loadInFlight.channels) return loadInFlight.channels;
  const src = state.source;
  if (!state.channels.length) paintChannelsCache(src);
  const cached = state.channels.length > 0 || state.channelDirs.length > 0;
  if (!cached) {
    showSkeletons(els.channelLoading, 12, 'skel-card', 'channels');
    els.channelStatus.textContent = `Loading ${sourceName(src)} channels…`;
  }
  els.channelError.classList.add('hidden');
  const run = (async () => {
  try {
    const res = await invoke('get_channels', { source: src, force: !!force });
    if (src !== state.source) return; // switched mid-load: discard
    const parsed = parseChannels(res);
    state.channels = parsed.channels;
    state.channelCategories = parsed.categories;
    state.channelDirs = parsed.dirs || [];
    state.loaded.channels = true;
    saveChannelsCache(src);
    feedOk('channelError');
    const sig = channelsSignature(state.channels, state.channelDirs);
    const changed = sig !== payloadSig.channels;
    if (changed) {
      payloadSig.channels = sig;
      state.dataVersion.channels++;
    }
    els.channelLoading.classList.add('hidden');
    if (changed) buildChannelChips();
    if (changed || dirtyRender.channels) {
      if (state.tab !== 'channels' || watchMounted()) {
        // Hidden tab (auto-refresh / search lazy-load / custom
        // facts): render on entry, not behind the current tab.
        dirtyRender.channels = true;
      } else {
        dirtyRender.channels = false;
        if (cached) renderQuiet(els.channelGrid, renderChannels);
        else renderChannels(); // sets the (filtered) header count
      }
    }
  } catch (e) {
    if (src !== state.source) return; // switched mid-load: discard
    els.channelLoading.classList.add('hidden');
    if (cached) {
      if (!quiet) toast(`Could not refresh ${sourceName(src)} channels — showing the last loaded list.`);
      return;
    }
    feedError(els.channelError, `Could not load ${sourceName(src)} channels`, e,
      () => loadChannels(true), 'btnRetryChannels');
    els.channelStatus.textContent = `Could not load ${sourceName(src)} channels — check your connection and retry.`;
  }
  })();
  loadInFlight.channels = run;
  try { await run; } finally { if (loadInFlight.channels === run) loadInFlight.channels = null; }
}

// --- highlights --------------------------------------------------------------

function hlFields(h) {
  const t1 = (h.team1 && h.team1.name) || h.team1 || h.home || '';
  const t2 = (h.team2 && h.team2.name) || h.team2 || h.away || '';
  const title = h.title || h.name || (t1 && t2 ? `${t1} vs ${t2}` : 'Highlight');
  const tourn = (h.tournament && h.tournament.name) || h.tournament || h.league || '';
  const date = h.date || h.start_time_utc || h.created_at || '';
  const thumb = h.thumbnail || h.poster || h.image || (h.team1 && h.team1.logo) || '';
  return { t1, t2, title, tourn, date, thumb };
}

const highlightPrefetchCache = {};
function prefetchHighlight(h) {
  const hid = h && h.id != null ? String(h.id) : '';
  if (!hid) return null;
  const hit = highlightPrefetchCache[hid];
  if (hit && Date.now() - hit.at < 60000) return hit.promise;
  const promise = invoke('resolve_highlight', { highlightId: hid })
    .catch((e) => { delete highlightPrefetchCache[hid]; throw e; });
  highlightPrefetchCache[hid] = { at: Date.now(), promise };
  return promise;
}
function playHighlight(h) {
  const f = hlFields(h);
  const hid = h.id != null ? String(h.id) : '';
  if (!hid) { toast('This highlight has no playable video.'); return; }
  playStreams(f.title, f.tourn || '', false,
    [{ label: 'Highlight', resolve: () => prefetchHighlight(h) }], 0,
    {
      key: 'hl:' + hid,
      watch: {
        kind: 'highlight', source: state.source,
        highlight: {
          id: hid, title: f.title, tourn: f.tourn, date: f.date,
          thumb: f.thumb, t1: f.t1, t2: f.t2,
        },
      },
    });
}

function renderHighlights() {
  clearNoAnim(els.hlGrid);
  // Header count follows the search filter (bug hunt 2026-12-27).
  if (state.loaded.highlights && els.hlStatus) {
    const q0 = state.hlQuery.trim().toLowerCase();
    const n = q0 ? state.highlights.filter((h) => {
      const f = hlFields(h);
      return [f.title, f.t1, f.t2, f.tourn].join(' ').toLowerCase().includes(q0);
    }).length : state.highlights.length;
    els.hlStatus.textContent = `${n} highlight${n === 1 ? '' : 's'}`
      + (q0 ? ` of ${state.highlights.length}` : '')
      + (MOCK ? ' · demo data (no desktop shell)' : '');
  }
  const q = state.hlQuery.trim().toLowerCase();
  const list = state.highlights.filter((h) => {
    if (!q) return true;
    const f = hlFields(h);
    return [f.title, f.t1, f.t2, f.tourn].join(' ').toLowerCase().includes(q);
  });
  if (list.length > 0 || !state.loaded.highlights) els.hlEmpty.classList.add('hidden');
  else if (q) {
    quietEmptyInto(els.hlEmpty, `No highlights match “${state.hlQuery.trim()}”.`,
      'Try a different team or league.', 'search');
  } else {
    quietEmptyInto(els.hlEmpty, 'No highlights available right now',
      'Check back after the next matches finish.', 'film');
  }
  const prevHeight = els.hlGrid.offsetHeight || 0;
  els.hlGrid.innerHTML = '';
  const shown = list.slice(0, state.hlShown);
  const jobs = chunkJobs(shown, 24, 48, (h) => {
    const f = hlFields(h);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card hl-card';
    const letter = esc((f.title || '?').trim().charAt(0).toUpperCase());
    const thumb = f.thumb
      ? `<img class="hl-thumb" src="${esc(f.thumb)}" alt="" width="640" height="360" loading="lazy" decoding="async" onerror="this.outerHTML='<span class=&quot;hl-thumb logo-fallback&quot;>${letter}</span>'">`
      : `<span class="hl-thumb logo-fallback">${letter}</span>`;
    card.innerHTML = `
      ${thumb}
      <span class="name">${esc(f.title)}</span>
      <span class="meta">${f.tourn ? `<span class="badge">${esc(f.tourn)}</span>` : ''}${f.date ? `<span>${esc(String(f.date).slice(0, 10))}</span>` : ''}</span>
      ${f.t1 && f.t2 ? `<span class="meta">${esc(f.t1)} vs ${esc(f.t2)}</span>` : ''}
      ${hlDownloadable(h) ? '<span class="meta hl-dl-row"></span>' : ''}`;
    const dlSlot = card.querySelector('.hl-dl-row');
    if (dlSlot) dlSlot.appendChild(hlDownloadButton(h));
    // Tap a highlight to play it (resolve_highlight -> MP4 via the
    // player). Highlights without an id have nothing to resolve.
    card.addEventListener('click', () => playHighlight(h));
    bindHoverPrefetch(card, () => { prefetchHighlight(h).catch(() => {}); });
    els.hlGrid.appendChild(card);
  });
  progressiveRender('highlights', els.hlGrid, jobs, () => {
    // Cached-state checks run after render, batched, never blocking it.
    scheduleHlCacheChecks(shown.filter(hlDownloadable).map((h) => h.id));
    renderedKey.highlights = highlightsRenderKey();
    appendShowMore(els.hlGrid, shown.length, list.length, () => {
      state.hlShown += 400;
      renderHighlights();
    });
  }, prevHeight);
}

async function loadHighlights(force, quiet) {
  if (!sourceHasHighlights()) return; // no highlights outside VertexTV
  const src = state.source;
  if (loadInFlight.highlights) return loadInFlight.highlights;
  if (!state.highlights.length) paintHighlightsCache(src);
  const cached = state.highlights.length > 0;
  if (!cached) {
    showSkeletons(els.hlLoading, 8, 'skel-card', 'highlights');
    els.hlStatus.textContent = 'Loading highlights…';
  }
  els.hlError.classList.add('hidden');
  const run = (async () => {
  try {
    const res = await invoke('get_highlights', { source: src, force: !!force });
    if (src !== state.source) return; // switched mid-load: discard
    state.highlights = asArray(res);
    state.loaded.highlights = true;
    saveHighlightsCache(src);
    feedOk('hlError');
    const sig = highlightsSignature(state.highlights);
    const changed = sig !== payloadSig.highlights;
    if (changed) {
      payloadSig.highlights = sig;
      state.dataVersion.highlights++;
    }
    els.hlLoading.classList.add('hidden');
    if (changed || dirtyRender.highlights) {
      if (state.tab !== 'highlights' || watchMounted()) {
        dirtyRender.highlights = true;
      } else {
        dirtyRender.highlights = false;
        if (cached) renderQuiet(els.hlGrid, renderHighlights);
        else renderHighlights();
      }
    }
    if (!state.hlQuery.trim()) els.hlStatus.textContent = `${state.highlights.length} highlight${state.highlights.length === 1 ? '' : 's'}${MOCK ? ' · demo data (no desktop shell)' : ''}`;
  } catch (e) {
    if (src !== state.source) return; // switched mid-load: discard
    els.hlLoading.classList.add('hidden');
    if (cached) {
      if (!quiet) toast('Could not refresh highlights — showing the last loaded list.');
      return;
    }
    feedError(els.hlError, 'Could not load highlights', e,
      () => loadHighlights(true), 'btnRetryHl');
    els.hlStatus.textContent = ''; // error card below is the single state
  }
  })();
  loadInFlight.highlights = run;
  try { await run; } finally { if (loadInFlight.highlights === run) loadInFlight.highlights = null; }
}

// --- scores -------------------------------------------------------------------

function scoreFields(m) {
  // Real feed (API-Sports shape): teams {home, away} with .name, goals
  // {home, away}, league {name, round}, status {long, short, elapsed}.
  // The legacy shape (team1/team2, score1/score2, status string,
  // tournament string) is accepted too.
  const home = (m.teams && m.teams.home) || m.team1 || m.home_team || m.home || '';
  const away = (m.teams && m.teams.away) || m.team2 || m.away_team || m.away || '';
  const t1 = (home && home.name) || home || '';
  const t2 = (away && away.name) || away || '';
  const goals = m.goals || {};
  const s1 = m.score1 != null ? String(m.score1)
    : (goals.home != null ? String(goals.home)
    : (m.home_score != null ? String(m.home_score)
    : (m.score && m.score.home != null ? String(m.score.home) : '')));
  const s2 = m.score2 != null ? String(m.score2)
    : (goals.away != null ? String(goals.away)
    : (m.away_score != null ? String(m.away_score)
    : (m.score && m.score.away != null ? String(m.score.away) : '')));
  const scoreText = m.scoreText || m.score_text
    || (typeof m.score === 'string' ? m.score : '');
  let status = '';
  if (typeof m.status === 'string') status = m.status;
  else if (m.status && typeof m.status === 'object') {
    status = m.status.long || m.status.short || '';
    if (m.status.elapsed != null && status) status += ' · ' + m.status.elapsed + "'";
  } else status = m.state || '';
  const league = m.league || m.tournament || '';
  const tournName = (league && league.name) || league || '';
  const round = (m.league && m.league.round) || '';
  return { t1, t2, s1, s2, scoreText, status, tourn: tournName + (round ? ' · ' + round : '') };
}

// Scores A (Android parity, user pick 2026-12-09; ESPN port
// 2026-12-10): date strip -3..+7 with real dates, filter chips
// (Live default / All / Football / Favourites),
// league-grouped score rows with crest logos and live minute.
// Source-independent: the source chip is never consulted.
// Football comes via Rust: Sofascore first (its rows carry
// sofascoreId for the match-detail panel), then Livescore
// (one request, every stage), then ESPN scoreboard (39
// curated leagues); on today the last-good caches come after
// every fresh source (Sofascore, Livescore, ESPN).
// Football by default; cricket loads lazily on its chip
// (user 2026-12-23). Scores never joins source matches:
// no Watch button here, watching stays on Home.
function scoresDateKey(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return '' + d.getFullYear() + mm + dd;
}
// Whole days between two YYYYMMDD keys (b - a); 0 if unparsable.
function scoresDayDiff(fromKey, toKey) {
  const parse = (k) => {
    const m = String(k || '').match(/^(\d{4})(\d{2})(\d{2})$/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  };
  const a = parse(fromKey); const b = parse(toKey);
  if (!isFinite(a) || !isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}
// Offset after a calendar-day rollover: entering Scores resets
// to Today (0); staying on the page keeps the same absolute
// date selected, so the offset shifts by the days elapsed.
function scoresRolloverOffset(offset, days, entering) {
  if (!days) return offset;
  if (entering) return 0;
  return Math.max(-30, Math.min(30, offset - days));
}
// Dedicated match page (user 2026-12-23): one match at a time,
// Back restores the list (date/filter/scroll). Detail payloads
// are cached by sofascoreId; live detail auto-refreshes.
let scoreMatchOpen = null; // { it, scroll } while the page is open
const scoreDetailCache = new Map(); // id -> { at, detail }
const scoreDetailFetching = new Set();
// Anchor the Scores page to the current calendar day. On a
// rollover the strip rebuilds (buildScoreDateStrip keys off
// the day), stale "today" data must not pass as fresh, and
// entering resets the selected date to Today.
function checkScoresDayRollover(entering) {
  const today = scoresDateKey(0);
  if (!state.scoresDayKey) { state.scoresDayKey = today; return false; }
  const days = scoresDayDiff(state.scoresDayKey, today);
  if (!days) return false;
  state.scoresDayKey = today;
  state.scoreDateOffset = scoresRolloverOffset(
    state.scoreDateOffset, days, entering);
  state.scoresCap = 60;
  state.scoresLoadedAt = 0; // force a fetch for the new day
  if (entering && scoreMatchOpen) closeScoreMatch(false);
  return true;
}
function scoreClassify(m) {
  const st = m.status && typeof m.status === 'object' ? m.status : {};
  const short = String(st.short || '').toUpperCase();
  const long = String(st.long || (typeof m.status === 'string' ? m.status : '') || '');
  const elapsed = st.elapsed != null ? st.elapsed : null;
  const clock = elapsed != null ? elapsed + "'"
    : ((long.match(/(\d+)'/) || [])[0] || '');
  const low = long.toLowerCase();
  if (short === 'HT' || low.indexOf('halftime') >= 0 || low.indexOf('half time') >= 0)
    return { kind: 'ht', label: 'Halftime' + (clock ? ' · ' + clock : '') };
  if (['FT', 'AET', 'PEN', 'AWD', 'WO'].indexOf(short) >= 0
      || low.indexOf('finished') >= 0 || low === 'ft')
    return { kind: 'ft', label: 'FT' + (clock ? ' · ' + clock : '') };
  if (['NS', 'TBD', 'PST', 'CANC', 'SUSP', 'INT', 'ABD'].indexOf(short) >= 0
      || low.indexOf('not started') >= 0 || low.indexOf('postponed') >= 0) {
    let ko = '';
    if (m.kickoff) {
      const kd = new Date(m.kickoff);
      if (!isNaN(kd)) ko = ' · ' + kd.toLocaleTimeString([], {
        hour: 'numeric', minute: '2-digit' });
    }
    return { kind: 'ns', label: (short === 'PST' || low.indexOf('postponed') >= 0
      ? 'Postponed' : 'Not Started') + ko };
  }
  if (['1H', '2H', 'ET', 'BT', 'P', 'LIVE'].indexOf(short) >= 0
      || low === 'live' || /^\d+'$/.test(long.trim())
      || low.indexOf('first half') >= 0 || low.indexOf('second half') >= 0
      || low.indexOf('in progress') >= 0 || low.indexOf('extra time') >= 0)
    return { kind: 'live', label: 'LIVE' + (clock ? ' · ' + clock : '') };
  return { kind: 'other', label: long || short || '' };
}
function scoreLeague(m) {
  let lg = m.league || m.tournament || {};
  if (typeof lg === 'string') lg = { name: lg };
  return { name: lg.name || 'Other', country: lg.country || '',
    round: lg.round || '', tournamentId: lg.tournamentId || null,
    logo: lg.logo || '' };
}
function scoreLeagueBadge(name, country) {
  const n = String(name || '').toLowerCase();
  if (n.indexOf('champions league') >= 0) return 'UCL';
  if (n === 'premier league'
      || (n.indexOf('premier league') >= 0 && country === 'England')) return 'PL';
  if (n.indexOf('la liga') >= 0 || n.indexOf('laliga') >= 0) return 'LL';
  if (n.indexOf('serie a') >= 0) return 'SA';
  if (n.indexOf('bundesliga') >= 0) return 'BL';
  if (n.indexOf('ligue 1') >= 0) return 'L1';
  if (n.indexOf('europa league') >= 0) return 'UEL';
  if (n.indexOf('world cup') >= 0) return 'WC';
  const words = String(name || '?').split(/\s+/).filter(Boolean);
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase() || '?';
}
// League group-head icon: the real unique-tournament image
// when the payload carries it, initials badge underneath as
// the fallback (same loaded-img pattern as team crests).
function scoreLeagueBadgeHtml(league) {
  return '<span class="score-league-badge" style="background:hsl('
    + crestHue(league.name) + ',45%,30%)">'
    + '<span class="score-crest-text">'
    + esc(scoreLeagueBadge(league.name, league.country)) + '</span>'
    + (league.logo
      ? '<img src="' + esc(league.logo) + '" alt="" width="28" height="28" '
        + 'loading="lazy" decoding="async" '
        + 'onload="this.classList.add(\'loaded\')" onerror="this.remove()">'
      : '') + '</span>';
}
// Competition box header (round23): league icon + name on the
// left, team-vs-team rows below it inside one box. Used by the
// Scores schedule and every sub-page match list.
function scoreCompetitionHeadHtml(league) {
  return '<div class="score-group-head">'
    + scoreLeagueBadgeHtml(league)
    + '<span class="score-league-name">' + esc(league.name
      + (league.round ? ' · ' + league.round : '')) + '</span>'
    + (league.country
      ? '<span class="score-league-country">· ' + esc(league.country)
        + '</span>' : '')
    + '</div>';
}
function scoreCrestText(name) {
  const words = String(name || '?').split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words[0].length >= 3) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}
function scoreNum(s) {
  const m = String(s == null ? '' : s).match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}
function buildScoreDateStrip() {
  const strip = els.scoreDateStrip;
  if (!strip) return;
  // Rebuild when the calendar day changes: the old guard
  // (children.length) kept yesterday's dates labelled Today.
  const todayKey = scoresDateKey(0);
  const sel = state.scoreDateOffset;
  const stripKey = todayKey + '|' + (sel < -3 || sel > 7 ? sel : '');
  if (strip.children.length && strip.dataset.day === stripKey) return;
  strip.innerHTML = '';
  strip.dataset.day = stripKey;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const base = new Date();
  const offsets = [];
  for (let offset = -3; offset <= 7; offset++) offsets.push(offset);
  if (sel < -3) offsets.unshift(sel);
  if (sel > 7) offsets.push(sel);
  for (const offset of offsets) {
    const date = new Date(base);
    date.setDate(date.getDate() + offset);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'score-date';
    b.dataset.dateOffset = offset;
    b.setAttribute('role', 'tab');
    b.innerHTML = '<span>' + (offset === 0 ? 'Today'
      : offset < -3 || offset > 7
        ? date.toLocaleDateString([], { month: 'short' })
        : days[date.getDay()])
      + '</span><b>' + date.getDate() + '</b>';
    b.addEventListener('click', () => {
      if (state.scoreDateOffset === offset) return;
      state.scoreDateOffset = offset;
      state.scoresCap = 60;
      syncScoreControls();
      loadScores(true);
      scheduleNavReplace();
    });
    strip.appendChild(b);
  }
  // Keep Today in view in the -3..+7 strip.
  requestAnimationFrame(() => {
    const today = strip.querySelector('[data-date-offset="0"]');
    if (today) strip.scrollLeft = Math.max(0,
      today.offsetLeft - strip.clientWidth / 2 + today.clientWidth / 2);
  });
}
function syncScoreControls() {
  buildScoreDateStrip();
  bindDragScroll(els.scoreDateStrip);
  bindDragScroll(els.scoreChips);
  if (els.scoreDateStrip) {
    els.scoreDateStrip.querySelectorAll('.score-date').forEach((x) => {
      const on = Number(x.dataset.dateOffset) === state.scoreDateOffset;
      x.classList.toggle('on', on);
      x.setAttribute('aria-selected', String(on));
    });
  }
  if (els.scoreChips) {
    els.scoreChips.querySelectorAll('.score-chip').forEach((c) => {
      const on = c.dataset.scoreFilter === state.scoreFilter;
      c.classList.toggle('on', on);
      c.setAttribute('aria-selected', String(on));
    });
  }
}
// Logo is NOT removed: the crest <img> sits over the initials
// but stays transparent until it really loads (onload adds
// .loaded). A blocked/hanging/failed CDN therefore shows the
// initials circle, never an empty circle.
function scoreCrestHtml(name, logo) {
  return '<span class="score-crest" style="background:hsl(' + crestHue(name)
    + ',55%,38%)"><span class="score-crest-text">'
    + esc(scoreCrestText(name)) + '</span>' + (logo
      ? '<img src="' + esc(logo) + '" alt="" width="40" height="40" loading="lazy" decoding="async" '
        + 'onload="this.classList.add(\'loaded\')" onerror="this.remove()">'
      : '') + '</span>';
}
function renderScores() {
  clearNoAnim(els.scoreList);
  renderScoreTrending();
  const data = state.scoresData || [];
  const favNorm = followedTeams.map(normName);
  const items = [];
  data.forEach((entry) => {
    const f = scoreFields(entry.m);
    // scoreFields falls back to the team object when name is '';
    // coerce so empty team-name rows are really skipped.
    f.t1 = typeof f.t1 === 'string' ? f.t1.trim() : '';
    f.t2 = typeof f.t2 === 'string' ? f.t2.trim() : '';
    if (!f.t1 || !f.t2) return;
    const cls = scoreClassify(entry.m);
    if (state.scoreFilter === 'live' && cls.kind !== 'live' && cls.kind !== 'ht') return;
    if (state.scoreFilter === 'football' && entry.sport !== 'football') return;
    if (state.scoreFilter === 'cricket' && entry.sport !== 'cricket') return;
    if (state.scoreFilter === 'favourites'
        && favNorm.indexOf(normName(f.t1)) < 0
        && favNorm.indexOf(normName(f.t2)) < 0) return;
    items.push({ sport: entry.sport, m: entry.m, f, cls,
      league: scoreLeague(entry.m) });
  });
  state.scoresShownCount = items.length;
  paintScoreStatus();
  const groups = [];
  const byKey = {};
  items.forEach((it) => {
    const key = it.sport + '|' + it.league.name + '|' + it.league.country
      + '|' + (it.league.round || '');
    if (!byKey[key]) {
      byKey[key] = { league: it.league, items: [], live: 0 };
      groups.push(byKey[key]);
    }
    byKey[key].items.push(it);
    if (it.cls.kind === 'live' || it.cls.kind === 'ht') byKey[key].live++;
  });
  groups.forEach((g) => {
    g.items.sort((a, b) => {
      const rank = { live: 0, ht: 1, ns: 2, other: 3, ft: 4 };
      return rank[a.cls.kind] - rank[b.cls.kind];
    });
  });
  groups.sort((a, b) => {
    const ra = leagueRank(a.league.name, a.league.country);
    const rb = leagueRank(b.league.name, b.league.country);
    if (ra !== rb) return ra - rb;
    if (a.live !== b.live) return b.live - a.live;
    return a.league.name.localeCompare(b.league.name);
  });
  // Quiet (background refresh) rebuild: hold the previous height
  // while chunks append, so a deep scroll offset cannot clamp /
  // jump when the list briefly shrinks to the first chunk.
  const prevListH = quietRendering ? els.scoreList.offsetHeight : 0;
  if (prevListH > 0) els.scoreList.style.minHeight = prevListH + 'px';
  els.scoreList.innerHTML = '';
  const frag = document.createDocumentFragment();
  const tailFrag = document.createDocumentFragment();
  let shown = 0;
  const total = items.length;
  // Chunked paint (round26): first 24 rows in this frame, the
  // rest in rAF chunks — entering Scores / switching date or
  // filter paints instantly instead of building the whole
  // capped list (60+) synchronously. Same DOM, same order.
  const flat = [];
  groups.forEach((g) => {
    g.items.forEach((it) => {
      if (flat.length < state.scoresCap) flat.push({ g, it });
    });
  });
  shown = flat.length;
  const secOf = new Map();
  const appendSlice = (slice, host) => {
    slice.forEach(({ g, it }) => {
      let sec = secOf.get(g);
      if (!sec) {
        sec = document.createElement('div');
        sec.className = 'score-group';
        sec.innerHTML = scoreCompetitionHeadHtml(g.league);
        secOf.set(g, sec);
        host.appendChild(sec);
      }
      sec.appendChild(scoreRow(it, true));
    });
  };
  if (!total && state.scoresLoadFailed && !data.length
      && state.scoreDateOffset === 0) {
    // Today load failed with nothing to show: the error card
    // above is the single state — never paint the quiet-empty
    // ("No live scores right now") underneath it as well.
  } else if (!total) {
    const title = state.scoreFilter === 'live'
      ? 'No live scores right now.'
      : state.scoreFilter === 'cricket'
        ? (state.cricketLoading ? 'Loading cricket…'
          : 'No cricket matches on this date.')
      : state.scoreFilter === 'favourites'
        ? 'No scores for your favourite teams right now.'
        : 'No scores right now.';
    const v = VAF();
    if (v && typeof document.createElement('div').replaceChildren === 'function') {
      tailFrag.appendChild(v.quietEmpty({
        title, iconName: 'chart',
        sub: state.scoreFilter === 'live'
          ? 'Matches that have not kicked off yet are under All scores.' : '',
        actionLabel: state.scoreFilter === 'live' ? 'Show all scores' : '',
        onAction: () => {
          state.scoreFilter = 'all';
          state.scoresCap = 60;
          syncScoreControls();
          renderScores();
        },
      }));
    } else {
      const empty = document.createElement('div');
      empty.className = 'score-empty';
      empty.innerHTML = '<p>' + title + '</p>'
        + (state.scoreFilter === 'live'
          ? '<button type="button" class="score-showall">Show all scores</button>' : '');
      const showAll = empty.querySelector('.score-showall');
      if (showAll) showAll.addEventListener('click', () => {
        state.scoreFilter = 'all';
        state.scoresCap = 60;
        syncScoreControls();
        renderScores();
      });
      tailFrag.appendChild(empty);
    }
  } else if (total > shown) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'score-more';
    more.textContent = 'Show more (' + (total - shown) + ' more)';
    more.addEventListener('click', () => {
      state.scoresCap += 60;
      renderScores();
    });
    tailFrag.appendChild(more);
  }
  appendSlice(flat.slice(0, 24), frag);
  els.scoreList.appendChild(frag);
  els.scoreEmpty.classList.add('hidden');
  renderedKey.scores = scoresRenderKey();
  // Remaining rows + tail (Show more) append in rAF chunks;
  // a newer render supersedes via the token.
  const token = ++scoresPaintToken;
  let at = 24;
  const step = () => {
    if (token !== scoresPaintToken) return;
    if (at < flat.length) {
      appendSlice(flat.slice(at, at + 30), els.scoreList);
      at += 30;
      scheduleChunkStep(step);
      return;
    }
    if (tailFrag.childNodes.length) els.scoreList.appendChild(tailFrag);
    els.scoreList.style.minHeight = '';
  };
  if (at < flat.length || tailFrag.childNodes.length) {
    // frag now holds only the tail node (empty / Show more):
    // it must land after the last chunk, not before it.
    if (at < flat.length) scheduleChunkStep(step);
    else { els.scoreList.appendChild(tailFrag); els.scoreList.style.minHeight = ''; }
  } else {
    els.scoreList.style.minHeight = '';
  }
}
let scoresPaintToken = 0;
// --- match page (dedicated detail view) ------------------------------------
// Clicking a score row opens a page with ONLY that match:
// header (score/minute/league/venue), scorers + events timeline
// + stats + lineups & ratings from get_sofascore_match_detail.
// Back (button, Esc, Alt+Left/BrowserBack, titlebar back)
// returns to the list with date/filter/scroll restored; another
// match then opens its own page. ESPN-only rows (no
// sofascoreId) show an honest note — no invented detail. Watch
// button clicks never open the page.
function sofascoreIdOf(m) {
  if (!m) return null;
  const id = m.sofascoreId != null ? m.sofascoreId : m.sofascore_id;
  return id == null || id === '' ? null : id;
}
function scoreDetailKey(it) {
  const id = sofascoreIdOf(it.m);
  return id != null ? 'sf:' + id : 'row:' + it.f.t1 + '|' + it.f.t2;
}
function detailSide(ev, it) {
  const team = String((ev && ev.team) || '').toLowerCase();
  if (team === 'home' || team === String(it.f.t1).toLowerCase()) return 'home';
  if (team === 'away' || team === String(it.f.t2).toLowerCase()) return 'away';
  return '';
}
function detailMinute(ev) {
  if (!ev || ev.minute == null || ev.minute === '') return '';
  const added = Number(ev.added) || 0;
  return String(ev.minute) + (added > 0 ? '+' + added : '') + "'";
}
function detailTypeLabel(type) {
  const t = String(type || '').toLowerCase().replace(/[\s_]+/g, '-');
  const labels = {
    goal: 'Goal', penalty: 'Penalty', 'penalty-goal': 'Penalty',
    'own-goal': 'Own goal', yellow: 'Yellow card',
    'yellow-card': 'Yellow card', red: 'Red card',
    'red-card': 'Red card', 'second-yellow': 'Second yellow',
    substitution: 'Substitution', sub: 'Substitution',
    var: 'VAR', 'missed-penalty': 'Missed penalty',
  };
  if (labels[t]) return labels[t];
  return t ? t.charAt(0).toUpperCase() + t.slice(1).replace(/-/g, ' ') : 'Event';
}
function detailIsGoal(type) {
  const t = String(type || '').toLowerCase();
  return t.indexOf('goal') >= 0 || t === 'penalty';
}
// Player ratings (Sofascore lineups): chip colour scale like
// Sofascore — green 7.0+, yellow 6.0-6.9, red under 6.0. No
// rating (pre-match, unused sub) shows a muted dash, never a
// made-up number.
function ratingChip(rating) {
  const r = Number(rating);
  if (rating == null || !isFinite(r)) {
    return '<span class="rating-chip none" title="No rating yet">–</span>';
  }
  const cls = r >= 7 ? 'good' : r >= 6 ? 'mid' : 'low';
  return '<span class="rating-chip ' + cls + '">' + r.toFixed(1) + '</span>';
}
// Pitch formation view (2026-12-23, user Sofascore screenshot):
// both teams on one pitch in the match page only — away top
// half (GK at the top), home bottom half (GK at the bottom),
// centre line + circle, player photo circles placed by
// formation lines, number + name under the photo, (c) for the
// captain, rating chip on the photo corner. Photos come from
// Sofascore's player image endpoint via Rust; a missing/failed
// photo falls back to an initials circle, never a fake face.
function playerInitials(pl) {
  const parts = String((pl && (pl.name || pl.shortName)) || '')
    .replace(/\./g, ' ').split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return (first + last).toUpperCase();
}
function playerPhotoHtml(pl, cls) {
  const initials = '<span class="player-initials">' + esc(playerInitials(pl)) + '</span>';
  if (!pl || !pl.photo) return '<span class="player-photo ' + cls + '">' + initials + '</span>';
  return '<span class="player-photo ' + cls + '">' + initials
    + '<img src="' + esc(pl.photo) + '" alt="" loading="lazy" decoding="async"'
    + ' referrerpolicy="no-referrer" onload="this.classList.add(\'loaded\')"'
    + ' onerror="this.remove()"></span>';
}

// Player event marks from incidents: goals, assists, cards and
// substitution in/out with minute + pairing. Matched to lineup
// players by Sofascore id first (real payload), then by name
// (mock / older cache): full name, else surname + first initial
// so "Frenkie de Jong" finds lineup "F. de Jong". Nothing is
// shown for a player the incidents do not mention.
function markNameKey(name) {
  return String(name || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function markNameMatch(a, b) {
  const ka = markNameKey(a); const kb = markNameKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const pa = ka.split(' '); const pb = kb.split(' ');
  const surname = (parts) => parts.slice(-2).join(' ');
  if (surname(pa) === surname(pb) || pa[pa.length - 1] === pb[pb.length - 1]) {
    return pa[0].charAt(0) === pb[0].charAt(0);
  }
  return false;
}
function playerMarks(events, it) {
  const sides = { home: [], away: [] };
  const entryFor = (side, id, name) => {
    if (!side || (!id && !name)) return null;
    let hit = sides[side].find((e) => (id != null && e.id != null
      && String(e.id) === String(id)) || markNameMatch(e.name, name));
    if (!hit) {
      hit = { id: id == null ? null : id, name: name || '',
        goals: [], ownGoals: [], assists: [], yellow: 0, red: 0,
        subIn: null, subOut: null };
      sides[side].push(hit);
    }
    return hit;
  };
  asArray(events).forEach((ev) => {
    const side = detailSide(ev, it);
    const type = String(ev.type || '').toLowerCase();
    const min = detailMinute(ev);
    if (detailIsGoal(type)) {
      const scorer = entryFor(side, ev.playerId, ev.player);
      if (scorer) {
        if (type.indexOf('own') >= 0 || ev.text === 'ownGoal') scorer.ownGoals.push(min);
        else scorer.goals.push(min);
      }
      const assister = entryFor(side, ev.assistId, ev.assist);
      if (assister && ev.assist) assister.assists.push(min);
    } else if (type.indexOf('yellow') >= 0 || type.indexOf('red') >= 0
        || type === 'card') {
      const booked = entryFor(side, ev.playerId, ev.player);
      if (booked) {
        if (type.indexOf('red') >= 0) booked.red += 1;
        else booked.yellow += 1;
      }
    } else if (type.indexOf('sub') === 0) {
      const on = entryFor(side, ev.playerId, ev.player);
      if (on) on.subIn = { minute: min, forName: ev.assist || '' };
      const off = entryFor(side, ev.assistId, ev.assist);
      if (off) off.subOut = { minute: min, forName: ev.player || '' };
    }
  });
  return sides;
}
function markFor(entries, pl) {
  if (!pl) return null;
  return asArray(entries).find((e) => (pl.id != null && e.id != null
    && String(pl.id) === String(e.id))
    || markNameMatch(e.name, pl.name)
    || markNameMatch(e.name, pl.shortName)) || null;
}
const BALL_SVG = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none"'
  + ' stroke="currentColor" stroke-width="2" aria-hidden="true">'
  + '<circle cx="12" cy="12" r="9"/><path d="M12 7l3 2.2-1.1 3.5H10.1L9 9.2z"'
  + ' fill="currentColor" stroke="none"/></svg>';
function playerBadgesHtml(mark) {
  if (!mark) return '';
  const parts = [];
  if (mark.goals.length) {
    parts.push('<span class="player-badge goal" title="Goal '
      + esc(mark.goals.join(', ')) + '">' + BALL_SVG
      + (mark.goals.length > 1 ? '<b>' + mark.goals.length + '</b>' : '')
      + '</span>');
  }
  if (mark.ownGoals.length) {
    parts.push('<span class="player-badge own" title="Own goal '
      + esc(mark.ownGoals.join(', ')) + '">OG</span>');
  }
  if (mark.assists.length) {
    parts.push('<span class="player-badge assist" title="Assist '
      + esc(mark.assists.join(', ')) + '">A'
      + (mark.assists.length > 1 ? '<b>' + mark.assists.length + '</b>' : '')
      + '</span>');
  }
  if (mark.yellow) {
    parts.push('<span class="player-badge booked yellow" title="Yellow card"></span>');
  }
  if (mark.red) {
    parts.push('<span class="player-badge booked red" title="Red card"></span>');
  }
  return parts.length
    ? '<span class="player-badges">' + parts.join('') + '</span>' : '';
}
function pitchRows(data) {
  const xi = asArray(data && data.players).filter((pl) => !pl.substitute);
  const lines = String((data && data.formation) || '')
    .split('-').map((n) => parseInt(n, 10)).filter((n) => n > 0);
  const counts = [1].concat(lines);
  if (xi.length && counts.reduce((a, b) => a + b, 0) === xi.length) {
    const rows = []; let at = 0;
    counts.forEach((n) => { rows.push(xi.slice(at, at + n)); at += n; });
    return rows;
  }
  // Formation missing/mismatched (predicted partial XI): group
  // by position instead of inventing a shape.
  const byPos = { G: [], D: [], M: [], F: [] };
  xi.forEach((pl) => {
    const pos = String(pl.position || 'M').charAt(0).toUpperCase();
    (byPos[pos] || byPos.M).push(pl);
  });
  return [byPos.G, byPos.D, byPos.M, byPos.F].filter((r) => r.length);
}
function pitchSideHtml(data, teamName, half, marks) {
  const rows = pitchRows(data);
  if (!rows.length) return '';
  // Away: GK row at the top, forwards nearest the centre.
  // Home: forwards nearest the centre, GK at the bottom.
  const ordered = half === 'away' ? rows : rows.slice().reverse();
  // Spacing (2026-12-23, user: players touching): each half
  // keeps clear of the centre line and the goal line, so the
  // two forward lines never meet in the middle.
  const top0 = half === 'away' ? 5 : 55;
  const span = 40;
  let html = '<div class="pitch-team ' + half + '"><b>' + esc(teamName) + '</b>'
    + (data && data.formation
      ? '<span>' + esc(data.formation) + '</span>' : '') + '</div>';
  ordered.forEach((row, ri) => {
    const y = ordered.length === 1 ? top0 + span / 2
      : top0 + (span * ri) / (ordered.length - 1);
    row.forEach((pl, ci) => {
      // Wide lines spread edge to edge so 5-player rows and
      // their name labels keep a real gap between neighbours.
      const spread = row.length >= 5 ? 80 : row.length === 4 ? 72
        : row.length === 3 ? 56 : row.length === 2 ? 30 : 0;
      let x = row.length > 1
        ? 50 - spread / 2 + (spread * ci) / (row.length - 1) : 50;
      // Sofascore lists each line right-to-left (RB first, LB
      // last; RW first, LW last — live-verified 2026-12-24,
      // Real Madrid XI). Home attacks up the pitch, so its
      // right side is the viewer's right: mirror the line.
      // Away attacks down, its right side is the viewer's
      // left: keep Sofascore order as-is.
      if (half === 'home') x = 100 - x;
      const rating = pl.rating == null ? ''
        : '<span class="pitch-rating">' + ratingChip(pl.rating) + '</span>';
      const mark = markFor(marks, pl);
      const subLine = mark && mark.subOut
        ? '<span class="pitch-subline">Off ' + esc(mark.subOut.minute)
          + (mark.subOut.forName ? ' for ' + esc(mark.subOut.forName) : '')
          + '</span>'
        : mark && mark.subIn
          ? '<span class="pitch-subline">On ' + esc(mark.subIn.minute)
            + (mark.subIn.forName ? ' for ' + esc(mark.subIn.forName) : '')
            + '</span>' : '';
      html += '<div class="pitch-player" style="left:' + x.toFixed(1)
        + '%;top:' + y.toFixed(1) + '%">'
        + '<span class="pitch-photo-wrap">' + playerPhotoHtml(pl, 'pitch')
        + playerBadgesHtml(mark) + rating + '</span>'
        + '<span class="pitch-name">'
        + (pl.number == null ? '' : esc(pl.number) + ' ')
        + esc(pl.shortName || pl.name || '')
        + (pl.captain ? ' (c)' : '') + '</span>' + subLine + '</div>';
    });
  });
  return html;
}
function scoreLineupsHtml(lineups, it, events) {
  const marks = playerMarks(events, it);
  const started = asArray(events).length > 0;
  const subsSide = (data, teamName, side) => {
    const subs = asArray(data && data.players).filter((pl) => pl.substitute);
    const coach = data && data.coach
      ? '<div class="lineup-coach">' + playerPhotoHtml({ name: data.coach, photo: data.coachPhoto }, 'coach')
        + '<span class="lineup-coach-text"><b>' + esc(data.coach)
        + '</b><span>Coach</span></span></div>' : '';
    const rows = subs.map((pl) => {
      const mark = markFor(marks[side], pl);
      const meta = mark && mark.subIn
        ? 'On ' + mark.subIn.minute
          + (mark.subIn.forName ? ' for ' + mark.subIn.forName : '')
        : pl.minutes != null && Number(pl.minutes) > 0
          ? 'Played ' + pl.minutes + ' min'
          : started ? 'Unused' : '';
      return '<div class="lineup-sub-row">'
        + '<span class="sub-photo-wrap">' + playerPhotoHtml(pl, 'sub')
        + playerBadgesHtml(mark) + '</span>'
        + '<span class="lineup-sub-text"><span class="lineup-sub-name">'
        + (pl.number == null ? '' : esc(pl.number) + ' ')
        + esc(pl.shortName || pl.name || '')
        + (pl.captain ? ' (c)' : '')
        + (pl.position ? ' <span class="lineup-pos">' + esc(pl.position) + '</span>' : '')
        + '</span>'
        + (meta ? '<span class="lineup-sub-meta">' + esc(meta) + '</span>' : '')
        + '</span>' + ratingChip(pl.rating) + '</div>';
    }).join('');
    return '<div class="lineup-side"><div class="lineup-head"><b>'
      + esc(teamName) + '</b>'
      + (data && data.formation
        ? '<span class="lineup-formation">' + esc(data.formation) + '</span>' : '')
      + '</div>' + coach
      + (subs.length
        ? '<div class="lineup-subs-label">Substitutions</div>' + rows : '')
      + '</div>';
  };
  const all = asArray(lineups.home && lineups.home.players)
    .concat(asArray(lineups.away && lineups.away.players));
  const anyRating = all.some((pl) => pl.rating != null);
  let html = '<div class="score-lineups"><div class="score-lineups-head">'
    + '<span>Lineups &amp; ratings</span>'
    + (lineups.confirmed ? '' : '<span class="lineup-predicted">Predicted</span>')
    + '</div>'
    + '<div class="score-pitch" role="img" aria-label="'
    + esc(it.f.t1) + ' and ' + esc(it.f.t2) + ' formations">'
    + '<span class="pitch-line halfway"></span>'
    + '<span class="pitch-circle"></span>'
    + '<span class="pitch-box top"></span>'
    + '<span class="pitch-box bottom"></span>'
    + pitchSideHtml(lineups.away, it.f.t2, 'away', marks.away)
    + pitchSideHtml(lineups.home, it.f.t1, 'home', marks.home)
    + '</div>'
    + '<div class="score-lineups-grid score-subs-grid">'
    + subsSide(lineups.home, it.f.t1, 'home') + subsSide(lineups.away, it.f.t2, 'away')
    + '</div>';
  if (!anyRating) {
    html += '<p class="score-detail-note lineup-note">'
      + 'Player ratings appear after kickoff.</p>';
  }
  return html + '</div>';
}
// Detail header truth (2026-12-28): header status/score from
// the fresh detail event, never the stale list row (Not
// Started over goals). Only paints when this match is open.
function applyDetailHeader(it, detail) {
  const ev = detail && detail.event;
  if (!ev || !scoreMatchOpen) return;
  if (scoreDetailKey(scoreMatchOpen.it) !== scoreDetailKey(it)) return;
  const f = scoreFields(ev);
  f.t1 = typeof f.t1 === 'string' ? f.t1.trim() : '';
  f.t2 = typeof f.t2 === 'string' ? f.t2.trim() : '';
  if (!f.t1 || !f.t2) return;
  scoreMatchOpen.it = { sport: scoreMatchOpen.it.sport, m: ev, f,
    cls: scoreClassify(ev), league: scoreLeague(ev) };
  paintScoreMatchHead(scoreMatchOpen.it);
}
function paintScoreDetail(panel, it, detail) {
  applyDetailHeader(it, detail);
  const events = asArray(detail && detail.events);
  const stats = asArray(detail && detail.stats);
  const lineups = detail && detail.lineups;
  const hasLineups = !!(lineups
    && ((lineups.home && asArray(lineups.home.players).length)
      || (lineups.away && asArray(lineups.away.players).length)));
  if (!events.length && !stats.length && !hasLineups && !(detail && detail.h2h)) {
    panel.innerHTML = '<p class="score-detail-note">'
      + 'No match detail available yet.</p>';
    return;
  }
  const scorers = { home: [], away: [] };
  events.forEach((ev) => {
    if (!detailIsGoal(ev.type)) return;
    const side = detailSide(ev, it);
    if (!side || !ev.player) return;
    scorers[side].push(esc(ev.player)
      + (detailMinute(ev) ? ' ' + esc(detailMinute(ev)) : ''));
  });
  // Match page option tabs like team/player pages (Android
  // round63, PC port 2026-12-28): Details / Lineup / Events /
  // Statistics, one panel at a time. Selected tab survives the
  // live repaint.
  const keepTabEl = panel.querySelector('[data-score-tab].on');
  const keepTab = keepTabEl ? keepTabEl.getAttribute('data-score-tab') : null;
  let html = '<div class="score-detail-head"><span>Match detail</span>'
    + '<span class="score-detail-src">Sofascore'
    + (MOCK ? ' · demo data' : '') + '</span></div>';
  let goalsHtml = '';
  if (scorers.home.length || scorers.away.length) {
    goalsHtml += '<section class="score-box"><div class="score-box-head"><h3>Goals</h3></div><div class="score-scorers">'
      + '<div><b>' + esc(it.f.t1) + '</b>'
      + (scorers.home.length
        ? scorers.home.map((s) => '<span>' + s + '</span>').join('')
        : '<span class="muted">No goals</span>') + '</div>'
      + '<div class="away"><b>' + esc(it.f.t2) + '</b>'
      + (scorers.away.length
        ? scorers.away.map((s) => '<span>' + s + '</span>').join('')
        : '<span class="muted">No goals</span>') + '</div></div></section>';
  }
  let eventsHtml = '';
  if (events.length) {
    eventsHtml += '<section class="score-box"><div class="score-box-head"><h3>Events</h3></div><div class="score-events">' + events.map((ev) => {
      const side = detailSide(ev, it);
      const label = detailTypeLabel(ev.type);
      const isSub = String(ev.type || '').toLowerCase().indexOf('sub') === 0;
      // Substitution text already reads "X on for Y"; goal text
      // is the class (penalty / ownGoal) and needs a real label.
      const main = (isSub && ev.text) ? ev.text : (ev.player || ev.text || label);
      const sub = [];
      if (!isSub && ev.player && ev.text && ev.text !== ev.player) {
        sub.push(ev.text === 'ownGoal' ? 'Own goal'
          : ev.text === 'penalty' ? 'Penalty' : ev.text);
      }
      if (ev.assist && !isSub) sub.push('assist: ' + ev.assist);
      else if (ev.assist && isSub && !ev.text) sub.push('for ' + ev.assist);
      const score = ev.homeScore != null && ev.awayScore != null
        ? '<span class="score-event-score">' + esc(ev.homeScore)
          + ' – ' + esc(ev.awayScore) + '</span>' : '';
      return '<div class="score-event ' + side + '">'
        + '<span class="score-event-min">' + esc(detailMinute(ev) || '–') + '</span>'
        + '<span class="score-event-body">'
        + '<span class="score-event-type ' + esc(String(ev.type || '').toLowerCase()) + '">'
        + esc(label) + '</span>'
        + '<span class="score-event-main">' + esc(main) + '</span>'
        + (sub.length
          ? '<span class="score-event-sub">' + esc(sub.join(' · ')) + '</span>' : '')
        + score + '</span></div>';
    }).join('') + '</div></section>';
  }
  const lineupsHtml = hasLineups ? scoreLineupsHtml(lineups, it, events) : '';
  const h2hHtml = scoreH2hHtml(detail && detail.h2h, it);
  let statsHtml = '';
  const xg = stats.find((st) => /expected goals|^xg$/i.test(String(st.name || '')));
  if (xg) {
    const h = scoreNum(xg.home) || 0; const a = scoreNum(xg.away) || 0;
    const hw = h + a > 0 ? Math.round((h / (h + a)) * 100) : 50;
    statsHtml += '<div class="score-xg-box"><div class="score-lineups-head">'
      + '<span>Expected goals (xG)</span></div>'
      + '<div class="score-stat"><span class="score-stat-val">'
      + esc(xg.home) + '</span><span class="score-stat-mid">'
      + '<span class="score-stat-name">' + esc(it.f.t1) + ' vs '
      + esc(it.f.t2) + '</span>'
      + '<span class="score-stat-bar score-xg-bar"><span class="home" style="width:'
      + hw + '%"></span><span class="away" style="width:' + (100 - hw)
      + '%"></span></span></span>'
      + '<span class="score-stat-val away">' + esc(xg.away) + '</span></div></div>';
  }
  if (stats.length) {
    statsHtml += '<section class="score-box"><div class="score-box-head"><h3>Statistics</h3></div><div class="score-stats">' + stats.filter((st) => !/expected goals|^xg$/i.test(String(st.name || ''))).map((st) => {
      const h = scoreNum(st.home); const a = scoreNum(st.away);
      const total = (h != null && a != null) ? Math.abs(h) + Math.abs(a) : 0;
      const hw = total > 0 ? Math.round((Math.abs(h) / total) * 100) : 50;
      return '<div class="score-stat">'
        + '<span class="score-stat-val">' + esc(st.home == null || st.home === '' ? '–' : st.home) + '</span>'
        + '<span class="score-stat-mid"><span class="score-stat-name">'
        + esc(st.name || '') + '</span>'
        + '<span class="score-stat-bar"><span class="home" style="width:' + hw + '%"></span>'
        + '<span class="away" style="width:' + (100 - hw) + '%"></span></span></span>'
        + '<span class="score-stat-val away">' + esc(st.away == null || st.away === '' ? '–' : st.away) + '</span>'
        + '</div>';
    }).join('') + '</div></section>';
  }
  const emptyNote = (text) => '<section class="score-box">'
    + '<p class="score-detail-note">' + text + '</p></section>';
  html += scoreTabsHtml([
    { key: 'details', label: 'Details',
      html: (goalsHtml + h2hHtml) || emptyNote('No match details available yet.') },
    { key: 'lineup', label: 'Lineup',
      html: lineupsHtml || emptyNote('Lineups not available yet.') },
    { key: 'events', label: 'Events',
      html: eventsHtml || emptyNote('No events yet.') },
    { key: 'statistics', label: 'Statistics',
      html: statsHtml || emptyNote('Statistics not available yet.') },
  ], keepTab);
  panel.innerHTML = html;
  bindScoreMatchRows(panel);
  bindScoreSubLinks(panel);
}
const scoreDetailPromises = new Map();
function fetchScoreDetail(it) {
  const id = sofascoreIdOf(it.m);
  if (id == null) return Promise.reject(new Error('no Sofascore id'));
  const key = String(id);
  if (scoreDetailPromises.has(key)) return scoreDetailPromises.get(key);
  const teams = it.m.teams || {};
  const promise = invoke('get_sofascore_match_detail', {
    id,
    homeId: teams.home && teams.home.id,
    awayId: teams.away && teams.away.id,
  }).then((detail) => {
    scoreDetailCache.set(key, { at: Date.now(), detail });
    return detail;
  }).finally(() => scoreDetailPromises.delete(key));
  scoreDetailPromises.set(key, promise);
  return promise;
}
let scorePrefetchBusy = false;
function prefetchScoreDetail(it) {
  const id = sofascoreIdOf(it.m);
  if (id == null) return;
  const cached = scoreDetailCache.get(String(id));
  if (cached && Date.now() - cached.at < 45000) return;
  if (scorePrefetchBusy && !scoreDetailPromises.has(String(id))) return;
  scorePrefetchBusy = true;
  fetchScoreDetail(it).catch(() => {})
    .finally(() => { scorePrefetchBusy = false; });
}
// Hover intent (250 ms) or pointerdown starts the fetch, so the
// click usually lands on data already in flight or cached.
// One hover prefetch at a time: sweeping the list must not
// queue pace slots ahead of the row actually opened.
function bindScorePrefetch(el, fn) {
  let timer = null;
  el.addEventListener('pointerenter', () => {
    timer = setTimeout(fn, 250);
  });
  el.addEventListener('pointerleave', () => {
    if (timer) clearTimeout(timer);
    timer = null;
  });
  el.addEventListener('pointerdown', fn);
}
function loadScoreDetail(panel, it, force) {
  const id = sofascoreIdOf(it.m);
  if (id == null) {
    panel.innerHTML = '<p class="score-detail-note">'
      + 'Match detail is not available for this match'
      + (it.m && it.m.livescoreId != null
        ? ' (Livescore row — no lineups or ratings).' : '.')
      + '</p>';
    return;
  }
  const key = String(id);
  const cached = scoreDetailCache.get(key);
  if (cached) paintScoreDetail(panel, it, cached.detail);
  else {
    panel.innerHTML = scoreDetailSkeleton();
    // Disk last-good paints first (restart case), fresh behind.
    invoke('get_sofascore_match_detail_cached', { id }).then((disk) => {
      if (!disk || scoreDetailCache.has(key)) return;
      scoreDetailCache.set(key, {
        at: (disk._cachedAt || 0) * 1000, detail: disk,
      });
      if (panel.isConnected && scoreMatchOpen
          && scoreDetailKey(scoreMatchOpen.it) === scoreDetailKey(it)) {
        paintScoreDetail(panel, scoreMatchOpen.it, disk);
      }
    }).catch(() => {});
  }
  const stale = !!force || !cached || Date.now() - cached.at >= 45000;
  if (!stale) return;
  fetchScoreDetail(it)
    .then((detail) => {
      if (panel.isConnected && scoreMatchOpen
          && scoreDetailKey(scoreMatchOpen.it) === scoreDetailKey(it)) {
        paintScoreDetail(panel, scoreMatchOpen.it, detail);
      }
    })
    .catch(() => {
      if (cached || !panel.isConnected) return; // keep last-good detail
      panel.innerHTML = '<p class="score-detail-note">'
        + 'Could not load match detail.</p>'
        + '<button type="button" class="score-detail-retry">Retry</button>';
      const retry = panel.querySelector('.score-detail-retry');
      if (retry) retry.addEventListener('click', () => loadScoreDetail(panel, it, true));
    });
}

function paintScoreMatchHead(it) {
  const f = it.f;
  const teams = it.m.teams || {};
  const logo1 = (teams.home && teams.home.logo) || '';
  const logo2 = (teams.away && teams.away.logo) || '';
  const leagueLine = [it.league.name, it.league.country, it.league.round]
    .filter(Boolean).join(' · ');
  const venue = String(it.m.venue || '').trim();
  let kickoff = '';
  if (it.m.kickoff) {
    const kd = new Date(it.m.kickoff);
    if (!isNaN(kd)) kickoff = kd.toLocaleString([], {
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  const meta = [venue, kickoff].filter(Boolean).join(' · ');
  const score = f.scoreText
    || ((f.s1 !== '' && f.s1 != null && f.s2 !== '' && f.s2 != null)
      ? f.s1 + ' – ' + f.s2 : 'vs');
  els.scoreMatchHead.innerHTML =
    '<div class="score-match-card">'
    + '<div class="score-match-league">'
    + scoreLeagueBadgeHtml(it.league)
    + '<span>' + esc(leagueLine) + '</span></div>'
    + '<div class="score-match-teams">'
    + '<div class="score-match-team">' + scoreCrestHtml(f.t1, logo1)
    + '<b>' + esc(f.t1) + '</b></div>'
    + '<div class="score-match-centre">'
    + '<span class="score-match-score">' + esc(score) + '</span>'
    + '<span class="score-status ' + it.cls.kind + '">'
    + (it.cls.kind === 'live' ? '<span class="score-chip-dot"></span>' : '')
    + esc(it.cls.label) + '</span></div>'
    + '<div class="score-match-team">' + scoreCrestHtml(f.t2, logo2)
    + '<b>' + esc(f.t2) + '</b></div>'
    + '</div>'
    + (meta ? '<p class="score-match-meta">' + esc(meta) + '</p>' : '')
    + '<div class="score-match-actions"></div>'
    + '</div>';
  els.scoreMatchHead.querySelector('.score-match-actions')
    .appendChild(bellBtn(it.m, f));
}
function openScoreMatch(it) {
  const scroll = scoreMatchOpen ? scoreMatchOpen.scroll
    : (els.mainScroll ? els.mainScroll.scrollTop || 0 : 0);
  scoreMatchOpen = { it, scroll };
  paintScoreMatchHead(it);
  els.scoreListView.classList.add('hidden');
  if (els.scoreSubView) els.scoreSubView.classList.add('hidden');
  els.scoreMatchView.classList.remove('hidden');
  if (els.mainScroll) els.mainScroll.scrollTop = 0;
  loadScoreDetail(els.scoreMatchBody, it);
}
function closeScoreMatch(restoreScroll) {
  if (!scoreMatchOpen) return false;
  const scroll = scoreMatchOpen.scroll || 0;
  scoreMatchOpen = null;
  els.scoreMatchView.classList.add('hidden');
  if (scoreSubOpen && scoreSubStack.length) paintScoreSub();
  else els.scoreListView.classList.remove('hidden');
  syncScoreControls();
  if (restoreScroll !== false && els.mainScroll) {
    els.mainScroll.scrollTop = scroll;
    requestAnimationFrame(() => {
      if (!scoreMatchOpen && state.tab === 'scores' && els.mainScroll) {
        els.mainScroll.scrollTop = scroll;
      }
    });
  }
  return true;
}
function isScoreMatchOpen() {
  return !!(scoreMatchOpen && state.tab === 'scores' && !watchMounted());
}
// Live auto-refresh while the page is open: fresh score/minute
// in the header from the polled list, fresh detail payload.
function refreshScoreMatch() {
  if (!isScoreMatchOpen()) return;
  const key = scoreDetailKey(scoreMatchOpen.it);
  const entry = (state.scoresData || []).find((e) => {
    const f = scoreFields(e.m);
    return scoreDetailKey({ m: e.m, f }) === key;
  });
  if (entry) {
    const f = scoreFields(entry.m);
    f.t1 = typeof f.t1 === 'string' ? f.t1.trim() : '';
    f.t2 = typeof f.t2 === 'string' ? f.t2.trim() : '';
    const entryCls = scoreClassify(entry.m);
    // Never downgrade a detail-proven header to a stale list
    // row (FT/live -> Not Started flicker, 2026-12-28).
    const downgrade = entryCls.kind === 'ns'
      && ['live', 'ht', 'ft'].includes(scoreMatchOpen.it.cls.kind);
    if (f.t1 && f.t2 && !downgrade) {
      scoreMatchOpen.it = { sport: entry.sport, m: entry.m, f,
        cls: entryCls, league: scoreLeague(entry.m) };
      paintScoreMatchHead(scoreMatchOpen.it);
    }
  }
  const it = scoreMatchOpen.it;
  const koPast = it.m.kickoff && Date.parse(it.m.kickoff) < Date.now();
  if (it.cls.kind === 'live' || it.cls.kind === 'ht'
      || (it.cls.kind === 'ns' && koPast)) {
    loadScoreDetail(els.scoreMatchBody, it, true);
  }
}
if (els.scoreMatchBack) {
  els.scoreMatchBack.addEventListener('click', () => closeScoreMatch(true));
}
// --- Scores expansion (2026-12-23, PC mirror of Android) -----
// Search suggestions with popular/recent preload, follow
// team/player, per-match bell, trending row, and goal /
// match-start / lineup-confirmed notifications (in-app toast
// + native Windows toast via send_notification, gated by the
// existing Settings favourite-team notifications toggle).
const SCORE_FOLLOW_KEY = 'vertex.scoreFollows';
const SCORE_BELL_KEY = 'vertex.scoreBells';
const SCORE_RECENT_KEY = 'vertex.scoreRecentSearches';
let scoreFollows = loadJsonStore(SCORE_FOLLOW_KEY, []);
if (!Array.isArray(scoreFollows)) scoreFollows = [];
let scoreBells = loadJsonStore(SCORE_BELL_KEY, []);
if (!Array.isArray(scoreBells)) scoreBells = [];
let scoreRecent = loadJsonStore(SCORE_RECENT_KEY, []);
if (!Array.isArray(scoreRecent)) scoreRecent = [];
function isScoreFollowed(type, id) {
  return scoreFollows.some((f) => f.type === type && String(f.id) === String(id));
}
function toggleScoreFollow(type, id, name, logo) {
  const on = !isScoreFollowed(type, id);
  scoreFollows = on
    ? scoreFollows.concat({ type, id, name, logo: logo || '' })
    : scoreFollows.filter((f) => !(f.type === type && String(f.id) === String(id)));
  saveJsonStore(SCORE_FOLLOW_KEY, scoreFollows);
  toast(on
    ? 'Following ' + name + ' — goal, match start and lineup alerts on.'
    : 'Unfollowed ' + name + '.');
  return on;
}
function followBtnHtml(type, id, name, logo) {
  const on = isScoreFollowed(type, id);
  return '<button type="button" class="score-follow-btn' + (on ? ' on' : '')
    + '" data-follow-type="' + esc(type) + '" data-follow-id="' + esc(id)
    + '" data-follow-name="' + esc(name) + '" data-follow-logo="' + esc(logo || '')
    + '" aria-pressed="' + on + '">'
    + (on ? 'Following' : 'Follow') + '</button>';
}
function bindFollowBtns(root) {
  root.querySelectorAll('[data-follow-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const on = toggleScoreFollow(btn.getAttribute('data-follow-type'),
        btn.getAttribute('data-follow-id'), btn.getAttribute('data-follow-name'),
        btn.getAttribute('data-follow-logo'));
      btn.classList.toggle('on', on);
      btn.textContent = on ? 'Following' : 'Follow';
      btn.setAttribute('aria-pressed', String(on));
    });
  });
}
const bellSvg = (on) => '<svg viewBox="0 0 24 24" width="17" height="17" fill="'
  + (on ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.75"'
  + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/>'
  + '<path d="M10 20a2 2 0 0 0 4 0"/></svg>';
function bellKeyOf(m, f) {
  const id = sofascoreIdOf(m);
  return id != null ? 'sf:' + id : 'row:' + normName(f.t1) + '|' + normName(f.t2);
}
function isBellOn(m, f) { return scoreBells.indexOf(bellKeyOf(m, f)) >= 0; }
let scoreBellLabels = loadJsonStore('vertex.scoreBellLabels', {});
if (!scoreBellLabels || typeof scoreBellLabels !== 'object') scoreBellLabels = {};
function toggleBell(m, f) {
  const key = bellKeyOf(m, f);
  const on = scoreBells.indexOf(key) < 0;
  scoreBells = on ? scoreBells.concat(key)
    : scoreBells.filter((k) => k !== key);
  if (on) scoreBellLabels[key] = f.t1 + ' vs ' + f.t2;
  else delete scoreBellLabels[key];
  saveJsonStore(SCORE_BELL_KEY, scoreBells);
  saveJsonStore('vertex.scoreBellLabels', scoreBellLabels);
  toast(on ? 'Alerts on for ' + f.t1 + ' vs ' + f.t2 + '.'
    : 'Alerts off for ' + f.t1 + ' vs ' + f.t2 + '.');
  return on;
}
function bellBtn(m, f) {
  const btn = document.createElement('button');
  btn.type = 'button';
  const paint = () => {
    const on = isBellOn(m, f);
    btn.className = 'score-bell-btn' + (on ? ' on' : '');
    btn.innerHTML = bellSvg(on);
    btn.title = on ? 'Match alerts on' : 'Alert me: goal, start, lineups';
    btn.setAttribute('aria-label', btn.title + ' — ' + f.t1 + ' vs ' + f.t2);
    btn.setAttribute('aria-pressed', String(on));
  };
  paint();
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleBell(m, f);
    paint();
  });
  return btn;
}
// Trending now: real live matches from the loaded scores,
// big leagues and goals first. No invented popularity.
function renderScoreTrending() {
  const host = els.scoreTrending;
  if (!host) return;
  const live = (state.scoresData || [])
    .map((entry) => scoreMatchItem(entry.m))
    .filter((it) => it.f.t1 && it.f.t2
      && (it.cls.kind === 'live' || it.cls.kind === 'ht'));
  live.sort((a, b) => {
    const goals = (it) => (Number(it.f.s1) || 0) + (Number(it.f.s2) || 0);
    return leagueRank(a.league.name, a.league.country)
      - leagueRank(b.league.name, b.league.country)
      || goals(b) - goals(a);
  });
  const top = live.slice(0, 6);
  if (!top.length || state.scoreDateOffset !== 0) {
    host.innerHTML = '';
    return;
  }
  host.innerHTML = '<div class="score-trending-head">Trending now</div>'
    + '<div class="score-trending-row">' + top.map((it) => {
      const teams = it.m.teams || {};
      return '<button type="button" class="score-trend-card" data-sub-match="'
        + esc(JSON.stringify(it.m)) + '">'
        + '<span class="score-trend-league">' + esc(it.league.name) + '</span>'
        + '<span class="score-trend-teams">'
        + scoreCrestHtml(it.f.t1, teams.home && teams.home.logo)
        + '<b>' + esc(it.f.scoreText
          || ((it.f.s1 === '' ? '–' : it.f.s1) + ' – '
            + (it.f.s2 === '' ? '–' : it.f.s2))) + '</b>'
        + scoreCrestHtml(it.f.t2, teams.away && teams.away.logo) + '</span>'
        + '<span class="score-trend-names">' + esc(it.f.t1) + ' vs '
        + esc(it.f.t2) + '</span>'
        + '<span class="score-status live"><span class="score-chip-dot"></span>'
        + esc(it.cls.label) + '</span></button>';
    }).join('') + '</div>';
  bindDragScroll(host.querySelector('.score-trending-row'));
  bindScoreMatchRows(host);
}
// Goal / start / lineup notifications for followed teams and
// bell matches, diffed against the previous scores snapshot.
const scorePrevSnap = new Map();
let scoreNotified = loadJsonStore('vertex.scoreNotified', []);
if (!Array.isArray(scoreNotified)) scoreNotified = [];
const lineupCheckedAt = new Map();
function scoreNotify(key, title, body) {
  if (scoreNotified.indexOf(key) >= 0) return;
  scoreNotified = scoreNotified.concat(key).slice(-200);
  saveJsonStore('vertex.scoreNotified', scoreNotified);
  toast(title + ': ' + body, 5200);
  invoke('send_notification', { title, body }).catch(() => {});
}
function checkScoreNotifications() {
  const followedNames = scoreFollows.filter((f) => f.type === 'team')
    .map((f) => normName(f.name))
    .concat(followedTeams.map(normName));
  (state.scoresData || []).forEach((entry) => {
    const it = scoreMatchItem(entry.m);
    if (!it.f.t1 || !it.f.t2) return;
    const key = bellKeyOf(entry.m, it.f);
    const goals = (Number(it.f.s1) || 0) + (Number(it.f.s2) || 0);
    const prev = scorePrevSnap.get(key);
    scorePrevSnap.set(key, { kind: it.cls.kind, goals });
    const watched = isBellOn(entry.m, it.f)
      || followedNames.indexOf(normName(it.f.t1)) >= 0
      || followedNames.indexOf(normName(it.f.t2)) >= 0;
    if (!watched || !state.favTeamNotify) return;
    const label = it.f.t1 + ' ' + (it.f.s1 || 0) + ' – '
      + (it.f.s2 || 0) + ' ' + it.f.t2;
    if (prev && goals > prev.goals
        && (it.cls.kind === 'live' || it.cls.kind === 'ht')) {
      scoreNotify('goal:' + key + ':' + goals, 'Goal', label
        + ' (' + it.cls.label + ')');
    }
    if (prev && prev.kind === 'ns'
        && (it.cls.kind === 'live' || it.cls.kind === 'ht')) {
      scoreNotify('start:' + key, 'Match started',
        it.f.t1 + ' vs ' + it.f.t2 + ' is live now.');
    }
    // Lineup confirmed: only for watched matches near kickoff,
    // one detail check per match per 10 minutes.
    const id = sofascoreIdOf(entry.m);
    if (id != null && it.cls.kind === 'ns' && entry.m.kickoff) {
      const mins = (new Date(entry.m.kickoff) - Date.now()) / 60000;
      const lastCheck = lineupCheckedAt.get(key) || 0;
      if (mins > -5 && mins < 120 && Date.now() - lastCheck > 600000
          && scoreNotified.indexOf('lineup:' + key) < 0) {
        lineupCheckedAt.set(key, Date.now());
        invoke('get_sofascore_match_detail', { id }).then((detail) => {
          if (detail && detail.lineups && detail.lineups.confirmed) {
            scoreNotify('lineup:' + key, 'Lineups confirmed',
              it.f.t1 + ' vs ' + it.f.t2 + ' starting XIs are out.');
          }
        }).catch(() => {});
      }
    }
  });
}
// Search suggestions: popular preload + recent on focus,
// live results while typing (debounced, one request at a
// time), All / Team / Player filter chips. Competitions ride
// along under All.
let scorePopular = null;
// Popular countries = Sofascore football categories (ids are
// the curated CATEGORIES in Rust sofascore.rs). Flag codes are
// ISO-ish; England is EN on Sofascore's flag CDN.
const sofaFlag = (code) => code
  ? 'https://img.sofascore.com/api/v1/country/' + code + '/flag' : '';
const SCORE_POPULAR_COUNTRIES = [
  { id: 32, name: 'Spain', code: 'ES' },
  { id: 1, name: 'England', code: 'EN' },
  { id: 30, name: 'Germany', code: 'DE' },
  { id: 31, name: 'Italy', code: 'IT' },
  { id: 7, name: 'France', code: 'FR' },
  { id: 44, name: 'Portugal', code: 'PT' },
  { id: 35, name: 'Netherlands', code: 'NL' },
  { id: 1088, name: 'Bangladesh', code: 'BD' },
  { id: 352, name: 'India', code: 'IN' },
  { id: 13, name: 'Brazil', code: 'BR' },
  { id: 48, name: 'Argentina', code: 'AR' },
  { id: 310, name: 'Saudi Arabia', code: 'SA' },
];
const scoreSearchCache = new Map(); // query -> results, session only
let suggestFilter = 'all';
let suggestSeq = 0;
let suggestTimer = null;
function rememberScoreRecent(item) {
  scoreRecent = [item].concat(scoreRecent.filter((r) =>
    !(r.type === item.type && String(r.id) === String(item.id)))).slice(0, 8);
  saveJsonStore(SCORE_RECENT_KEY, scoreRecent);
}
function suggestRowHtml(item) {
  const attr = item.type === 'team' ? 'data-team-id'
    : item.type === 'player' ? 'data-player-id'
    : item.type === 'country' ? 'data-country-id' : 'data-comp-id';
  const icon = item.type === 'player'
    ? playerPhotoHtml(item, 'sub') : scoreCrestHtml(item.name, item.logo);
  return '<button type="button" class="score-sub-row score-suggest-row" '
    + attr + '="' + esc(item.id) + '" data-suggest-type="' + esc(item.type)
    + '" data-suggest-name="' + esc(item.name) + '" data-suggest-logo="'
    + esc(item.logo || item.photo || '') + '">' + icon
    + '<span class="score-sub-row-text"><b>' + esc(item.name) + '</b>'
    + '<span>' + esc(item.sub || '') + '</span></span></button>';
}
function suggestItems(res) {
  const teams = asArray(res && res.teams).map((t) => ({
    type: 'team', id: t.id, name: t.name, logo: t.logo, sub: t.country || 'Team' }));
  const players = asArray(res && res.players).map((pl) => ({
    type: 'player', id: pl.id, name: pl.name, photo: pl.photo,
    sub: [pl.team, pl.position].filter(Boolean).join(' · ') || 'Player' }));
  const comps = asArray(res && res.competitions).map((c) => ({
    type: 'competition', id: c.id, name: c.name, logo: c.logo,
    sub: (c.country ? c.country + ' · ' : '') + 'Competition' }));
  const countries = asArray(res && res.countries).map((c) => ({
    type: 'country', id: c.id, name: c.name,
    logo: c.logo || sofaFlag(c.code), sub: 'Country' }));
  if (suggestFilter === 'team') return teams;
  if (suggestFilter === 'player') return players;
  if (suggestFilter === 'competition') return comps;
  if (suggestFilter === 'country') return countries;
  // All: cap each kind so popular countries are really visible
  // in the preload, not pushed past the slice by teams/players.
  return teams.slice(0, 4).concat(players.slice(0, 3),
    comps.slice(0, 2), countries.slice(0, 3));
}
function paintSuggest(title, res) {
  const host = els.scoreSuggest;
  if (!host) return;
  const chips = [['all', 'All'], ['team', 'Team'], ['player', 'Player'],
    ['competition', 'Competition'], ['country', 'Country']]
    .map(([key, label]) => '<button type="button" class="score-chip'
      + (suggestFilter === key ? ' on' : '') + '" data-suggest-filter="'
      + key + '">' + label + '</button>').join('');
  const items = suggestItems(res);
  host.innerHTML = '<div class="score-suggest-head"><span>' + esc(title)
    + '</span><span class="score-chips score-suggest-chips">' + chips
    + '</span></div>'
    + (items.length ? items.slice(0, 12).map(suggestRowHtml).join('')
      : '<p class="score-detail-note">No matches found.</p>');
  host.classList.remove('hidden');
  host.querySelectorAll('[data-suggest-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      suggestFilter = chip.getAttribute('data-suggest-filter');
      paintSuggest(title, res);
    });
  });
  host.querySelectorAll('.score-suggest-row').forEach((row) => {
    row.addEventListener('click', () => {
      rememberScoreRecent({
        type: row.getAttribute('data-suggest-type'),
        id: row.getAttribute('data-team-id') || row.getAttribute('data-player-id')
          || row.getAttribute('data-comp-id') || row.getAttribute('data-country-id'),
        name: row.getAttribute('data-suggest-name'),
        logo: row.getAttribute('data-suggest-logo'),
        photo: row.getAttribute('data-suggest-logo'),
        sub: '',
      });
      hideSuggest();
    });
  });
  bindScoreSubLinks(host);
}
function syncScoreSearchClear() {
  const btn = document.getElementById('scoreSearchClear');
  const show = !!(els.scoreSearchInput && (els.scoreSearchInput.value
    || document.activeElement === els.scoreSearchInput
    || (els.scoreSuggest && !els.scoreSuggest.classList.contains('hidden'))));
  if (btn) btn.classList.toggle('hidden', !show);
}
function closeScoreSearch() {
  if (!els.scoreSearchInput) return;
  els.scoreSearchInput.value = '';
  hideSuggest();
  els.scoreSearchInput.blur();
  syncScoreSearchClear();
}
function hideSuggest() {
  if (els.scoreSuggest) els.scoreSuggest.classList.add('hidden');
}
function showPopularSuggest() {
  const paint = () => {
    if (scoreRecent.length && suggestFilter === 'all') {
      paintSuggest('Recent', {
        teams: scoreRecent.filter((r) => r.type === 'team'),
        players: scoreRecent.filter((r) => r.type === 'player'),
        competitions: scoreRecent.filter((r) => r.type === 'competition'),
        countries: scoreRecent.filter((r) => r.type === 'country'),
      });
      const host = els.scoreSuggest;
      const extra = document.createElement('div');
      extra.innerHTML = '<div class="score-suggest-head"><span>Popular</span></div>'
        + suggestItems(scorePopular).slice(0, 12).map(suggestRowHtml).join('');
      host.appendChild(extra);
      extra.querySelectorAll('.score-suggest-row').forEach((row) => {
        row.addEventListener('click', hideSuggest);
      });
      bindScoreSubLinks(extra);
    } else {
      paintSuggest('Popular', scorePopular);
    }
  };
  if (scorePopular) { paint(); return; }
  invoke('get_sofascore_popular').then((res) => {
    scorePopular = res;
    if (!asArray(scorePopular.countries).length) {
      scorePopular.countries = SCORE_POPULAR_COUNTRIES;
    }
    if (document.activeElement === els.scoreSearchInput
        && !els.scoreSearchInput.value.trim()) paint();
  }).catch(() => {});
}
function onScoreSearchInput() {
  const q = els.scoreSearchInput.value.trim();
  clearTimeout(suggestTimer);
  if (q.length < 3) { showPopularSuggest(); return; } // 1-2 chars: local only, no API
  const seq = ++suggestSeq;
  const cached = scoreSearchCache.get(q.toLowerCase());
  if (cached) { paintSuggest('Results', cached); return; }
  suggestTimer = setTimeout(() => {
    invoke('get_sofascore_search', { query: q }).then((res) => {
      scoreSearchCache.set(q.toLowerCase(), res);
      if (seq !== suggestSeq) return;
      if (document.activeElement !== els.scoreSearchInput) return;
      paintSuggest('Results', res);
    }).catch(() => { if (seq === suggestSeq) hideSuggest(); });
  }, 450);
}
// --- Sofascore sub-pages: search, team, player, tables ---------------------
// One generic sub-view with its own back stack: Scores list ->
// search/team/player/table -> match page -> back returns here.
// Data from get_sofascore_search/team/player/table (Rust,
// last-good cached); honest empty/error states, nothing faked.
let scoreSubStack = []; // [{title, html, bind}] rendered pages
let scoreSubOpen = false;
function scoreSubShow(title, html, bind) {
  scoreSubStack.push({ title, html, bind });
  paintScoreSub();
}
function paintScoreSub() {
  const page = scoreSubStack[scoreSubStack.length - 1];
  if (!page) return;
  scoreSubOpen = true;
  els.scoreListView.classList.add('hidden');
  els.scoreMatchView.classList.add('hidden');
  els.scoreSubView.classList.remove('hidden');
  els.scoreSubBody.innerHTML = page.html;
  if (page.bind) page.bind(els.scoreSubBody);
  if (els.mainScroll) els.mainScroll.scrollTop = 0;
}
function closeScoreSub() {
  if (!scoreSubOpen) return false;
  scoreSubStack.pop();
  if (scoreSubStack.length) { paintScoreSub(); return true; }
  scoreSubOpen = false;
  els.scoreSubView.classList.add('hidden');
  if (scoreMatchOpen) els.scoreMatchView.classList.remove('hidden');
  else els.scoreListView.classList.remove('hidden');
  return true;
}
function scoreSubLoading(title) {
  // Skeleton partial paint (v0.4.50): hero + tab bar + cards in
  // the final shape, so the page reads as loading in place
  // instead of a bare "Loading…" line.
  return '<div class="score-sub-card score-sub-hero"><h3>' + esc(title)
    + '</h3><div class="skel skel-row" aria-hidden="true"></div></div>'
    + '<div class="score-sub-card"><div class="skel skel-card"'
    + ' aria-hidden="true"></div></div>'
    + '<div class="score-sub-card"><div class="skel skel-row"'
    + ' aria-hidden="true"></div><div class="skel skel-row"'
    + ' aria-hidden="true"></div></div>'
    + '<p class="score-detail-note">Loading…</p>';
}
function scoreDetailSkeleton() {
  return '<div class="score-sub-card"><div class="skel skel-card"'
    + ' aria-hidden="true"></div></div>'
    + '<div class="score-sub-card"><div class="skel skel-row"'
    + ' aria-hidden="true"></div><div class="skel skel-row"'
    + ' aria-hidden="true"></div></div>'
    + '<p class="score-detail-note">Loading match detail…</p>';
}
function sofaErrorText(err) {
  const msg = String((err && err.message) || err || '');
  if (/challenge|cooling down/i.test(msg)) {
    return 'Sofascore is rate-limiting this connection right now. '
      + 'Wait a few minutes, then tap Retry.';
  }
  if (/403/.test(msg)) return 'Sofascore refused the request (HTTP 403). Try again shortly.';
  if (/timeout|timed out|network|dns|connect/i.test(msg)) {
    return 'The connection to Sofascore did not answer. Check your internet, then tap Retry.';
  }
  return 'Could not load this from Sofascore.';
}
function scoreSubError(title, retry, err) {
  const detail = String((err && err.message) || err || '');
  return '<div class="score-sub-card"><h3>' + esc(title) + '</h3>'
    + '<p class="score-detail-note">' + esc(sofaErrorText(err)) + '</p>'
    + (detail ? '<p class="score-error-detail">' + esc(detail) + '</p>' : '')
    + '<button type="button" class="score-detail-retry" data-sub-retry>Retry</button></div>';
}
function bindSubRetry(root, fn) {
  const btn = root.querySelector('[data-sub-retry]');
  if (btn) btn.addEventListener('click', fn);
}
function scoreMatchItem(m) {
  const f = scoreFields(m);
  f.t1 = String(f.t1 || '').trim(); f.t2 = String(f.t2 || '').trim();
  return { sport: m.sport || 'football', m, f,
    cls: scoreClassify(m), league: scoreLeague(m) };
}
function bindScoreMatchRows(root) {
  root.querySelectorAll('[data-sub-match]').forEach((row) => {
    const open = () => {
      const m = JSON.parse(row.getAttribute('data-sub-match'));
      openScoreMatch(scoreMatchItem(m));
    };
    bindScorePrefetch(row, () => {
      try {
        prefetchScoreDetail(scoreMatchItem(
          JSON.parse(row.getAttribute('data-sub-match'))));
      } catch { /* row data is ours; ignore */ }
    });
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); open();
      }
    });
  });
  // Bell hosts (upcoming rows only): real bell button swaps in.
  root.querySelectorAll('[data-bell-host]').forEach((host) => {
    const m = JSON.parse(host.getAttribute('data-bell-host'));
    host.replaceChildren(bellBtn(m, scoreFields(m)));
  });
}
// Dedicated option tabs (Android v1.1.11 mirror): one page,
// sticky tab bar, tapping an option swaps only its panel —
// data already loaded, so the switch is instant, no refetch.
function scoreTabsHtml(tabs, activeKey) {
  const list = tabs.filter((t) => t && t.html != null);
  const active = Math.max(0, list.findIndex((t) => t.key === activeKey));
  return '<div class="score-tabs" data-score-tabs>'
    + '<div class="score-tabbar" role="tablist">'
    + list.map((t, i) => '<button type="button" role="tab" '
      + 'class="score-tab' + (i === active ? ' on' : '') + '" '
      + 'data-score-tab="' + esc(t.key) + '" aria-selected="'
      + (i === active) + '">' + esc(t.label) + '</button>').join('')
    + '</div>'
    + list.map((t, i) => '<div class="score-tab-panel" role="tabpanel" '
      + 'data-score-panel="' + esc(t.key) + '"'
      + (i === active ? '' : ' hidden') + '>' + t.html + '</div>').join('')
    + '</div>';
}
function bindScoreTabs(root, onOpen) {
  root.querySelectorAll('[data-score-tabs]').forEach((wrap) => {
    bindDragScroll(wrap.querySelector('.score-tabbar'));
    if (wrap.dataset.tabsBound) {
      // Already bound (bindScoreSubLinks); only the lazy-tab
      // callback is new, so attach just that.
      if (onOpen && !wrap.dataset.tabsOnOpen) {
        wrap.dataset.tabsOnOpen = '1';
        wrap.querySelectorAll('[data-score-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const key = btn.getAttribute('data-score-tab');
            onOpen(key, wrap.querySelector(
              '[data-score-panel="' + key + '"]'));
          });
        });
      }
      return;
    }
    wrap.dataset.tabsBound = '1';
    if (onOpen) wrap.dataset.tabsOnOpen = '1';
    const btns = wrap.querySelectorAll('[data-score-tab]');
    const panels = wrap.querySelectorAll('[data-score-panel]');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-score-tab');
        btns.forEach((b) => {
          const on = b === btn;
          b.classList.toggle('on', on);
          b.setAttribute('aria-selected', String(on));
        });
        panels.forEach((p) => {
          p.hidden = p.getAttribute('data-score-panel') !== key;
        });
        if (onOpen) {
          const panel = wrap.querySelector(
            '[data-score-panel="' + key + '"]');
          onOpen(key, panel);
        }
        const bar = wrap.querySelector('.score-tabbar');
        if (bar && els.mainScroll) {
          const top = bar.getBoundingClientRect().top;
          if (top < 0 || top > 180) {
            els.mainScroll.scrollTop += top - 76;
          }
        }
      });
    });
  });
}
function scoreBoxHtml(title, inner, note) {
  return '<div class="score-sub-card"><h3>' + esc(title) + '</h3>'
    + (note ? '<p class="score-detail-note">' + esc(note) + '</p>' : '')
    + inner + '</div>';
}
// Group sub-page matches into competition boxes (round23,
// team/national Matches verified round24): consecutive rows of
// the same competition = one box, header icon+name left,
// schedule rows below. Every competition type is kept — club
// (LaLiga/Copa/UCL/Supercopa) and national (Friendly/World Cup
// Group/Knockout) alike; grouping never filters and never
// re-sorts: Next stays soonest-first and Previous stays
// most-recent-first exactly as delivered, so the same
// competition appearing again later in date order gets its own
// box again (sorting by competition would break chronology).
// The round is NOT part of the box identity (round24 fix):
// consecutive LaLiga Round 19 + Round 20 rows are one LaLiga
// box, and the header drops the round label when a box spans
// rounds instead of naming only the first row's round.
function subMatchGroups(rows) {
  const groups = [];
  asArray(rows).forEach((m) => {
    const league = scoreLeague(m);
    const key = (league.tournamentId != null
      ? 'id:' + league.tournamentId
      : 'name:' + league.name) + '|' + league.country;
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.rows.push(m);
      if ((league.round || '') !== (last.league.round || '')) {
        last.league = { ...last.league, round: '' };
      }
    } else groups.push({ key, league, rows: [m] });
  });
  return groups;
}
function groupedSubMatchHtml(rows) {
  return subMatchGroups(rows).map((g) =>
    '<div class="score-comp-group" data-group-key="' + esc(g.key) + '">'
    + scoreCompetitionHeadHtml(g.league)
    + g.rows.map((m) => subMatchRowHtml(m, true)).join('')
    + '</div>').join('');
}
// Append one grouped chunk (round26): rows already on screen
// are never rebuilt. If the chunk starts with the competition
// box already last on screen, its rows join that box instead
// of opening a duplicate header. Only the new nodes get their
// click/bell bindings.
function appendGroupedSubMatches(list, rows) {
  if (!rows.length) return;
  const host = document.createElement('div');
  host.innerHTML = groupedSubMatchHtml(rows);
  bindScoreMatchRows(host);
  const first = host.firstElementChild;
  const last = list.lastElementChild;
  if (first && last && last.dataset
      && last.dataset.groupKey
      && last.dataset.groupKey === first.dataset.groupKey) {
    // Move only the match rows; the existing header stays.
    [...first.querySelectorAll(':scope > [data-sub-match]')]
      .forEach((row) => last.appendChild(row));
    first.remove();
  }
  while (host.firstElementChild) list.appendChild(host.firstElementChild);
}
// Schedule row (round23 detail): date/time left, teams stacked
// with crests, score right per team, W/L/D circle on finished
// matches, bell on upcoming only.
function scoreScheduleRowHtml(it, grouped) {
  const f = it.f;
  const teams = it.m.teams || {};
  const logo1 = (teams.home && teams.home.logo) || '';
  const logo2 = (teams.away && teams.away.logo) || '';
  const date = it.m.kickoff ? new Date(it.m.kickoff) : null;
  const valid = date && !isNaN(date);
  const day = valid ? date.toLocaleDateString([], {
    day: 'numeric', month: 'short',
    ...(date.getFullYear() !== new Date().getFullYear()
      ? { year: 'numeric' } : {}) }) : '';
  const time = valid ? date.toLocaleTimeString([], {
    hour: 'numeric', minute: '2-digit' }) : '';
  const status = it.cls.kind === 'live' || it.cls.kind === 'ht'
    ? '<span class="score-sub-match-live">'
      + (it.cls.kind === 'live'
        ? '<span class="score-chip-dot"></span>' : '')
      + esc(it.cls.label) + '</span>'
    : it.cls.kind === 'ft' ? '<span>FT</span>'
    : /postponed/i.test(it.cls.label) ? '<span>Postponed</span>' : '';
  const played = f.s1 !== '' && f.s1 != null
    && f.s2 !== '' && f.s2 != null;
  const n1 = Number(f.s1); const n2 = Number(f.s2);
  const result = (mine, theirs) => {
    if (it.cls.kind !== 'ft' || !played
        || !isFinite(n1) || !isFinite(n2)) return '';
    const code = mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
    return '<span class="score-result-circle '
      + code.toLowerCase() + '" aria-label="'
      + (code === 'W' ? 'Won' : code === 'L' ? 'Lost' : 'Draw')
      + '">' + code + '</span>';
  };
  const side = (name, logo, score, circle) =>
    '<span class="score-stack-team">'
    + scoreCrestHtml(name, logo)
    + '<span class="team-name">' + esc(name) + '</span>'
    + '<span class="score-side">'
    + (played
      ? '<b class="score-side-score">' + esc(score) + '</b>' : '')
    + circle + '</span></span>';
  return '<span class="score-when">'
    + (day ? '<b>' + esc(day) + '</b>' : '')
    + (time ? '<span>' + esc(time) + '</span>' : '')
    + status
    + (!grouped && it.league.name
      ? '<span class="score-when-league">'
        + esc(it.league.name) + '</span>' : '')
    + '</span>'
    + '<span class="score-stack">'
    + side(f.t1, logo1, f.s1, result(n1, n2))
    + side(f.t2, logo2, f.s2, result(n2, n1))
    + (f.scoreText
      ? '<span class="score-stack-text">' + esc(f.scoreText)
        + '</span>' : '')
    + '</span>';
}
function subMatchRowHtml(m, grouped) {
  const it = scoreMatchItem(m);
  const bell = it.cls.kind === 'ns'
    ? '<span class="score-row-actions" data-bell-host="'
      + esc(JSON.stringify(m)) + '"></span>' : '';
  return '<div role="button" tabindex="0" class="score-sub-match" '
    + 'data-sub-match="' + esc(JSON.stringify(m)) + '" '
    + 'aria-label="Match detail: ' + esc(it.f.t1) + ' vs '
    + esc(it.f.t2) + '">'
    + scoreScheduleRowHtml(it, grouped) + bell + '</div>';
}
function openScoreSearch(query) {
  const title = 'Search: ' + query;
  scoreSubShow(title, scoreSubLoading(title), null);
  invoke('get_sofascore_search', { query }).then((res) => {
    const teams = asArray(res && res.teams);
    const players = asArray(res && res.players);
    const comps = asArray(res && res.competitions);
    const countries = asArray(res && res.countries);
    let html = '<div class="score-sub-card"><h3>Countries</h3>';
    html += countries.length ? countries.map((c) =>
      '<button type="button" class="score-sub-row" data-country-id="' + esc(c.id) + '"'
      + ' data-suggest-name="' + esc(c.name) + '" data-suggest-logo="'
      + esc(sofaFlag(c.code)) + '">'
      + scoreCrestHtml(c.name, sofaFlag(c.code))
      + '<span class="score-sub-row-text"><b>' + esc(c.name) + '</b>'
      + '<span>Country</span></span></button>').join('')
      : '<p class="score-detail-note">No countries found.</p>';
    html += '</div><div class="score-sub-card"><h3>Competitions</h3>';
    html += comps.length ? comps.map((c) =>
      '<button type="button" class="score-sub-row" data-comp-id="' + esc(c.id) + '">'
      + scoreCrestHtml(c.name, c.logo)
      + '<span class="score-sub-row-text"><b>' + esc(c.name) + '</b>'
      + '<span>' + esc(c.country || 'Competition') + '</span></span></button>').join('')
      : '<p class="score-detail-note">No competitions found.</p>';
    html += '</div><div class="score-sub-card"><h3>Teams</h3>';
    html += teams.length ? teams.map((t) =>
      '<button type="button" class="score-sub-row" data-team-id="' + esc(t.id) + '">'
      + scoreCrestHtml(t.name, t.logo)
      + '<span class="score-sub-row-text"><b>' + esc(t.name) + '</b>'
      + '<span>' + esc(t.country || 'Team') + '</span></span></button>').join('')
      : '<p class="score-detail-note">No teams found.</p>';
    html += '</div><div class="score-sub-card"><h3>Players</h3>';
    html += players.length ? players.map((pl) =>
      '<button type="button" class="score-sub-row" data-player-id="' + esc(pl.id) + '">'
      + playerPhotoHtml(pl, 'sub')
      + '<span class="score-sub-row-text"><b>' + esc(pl.name) + '</b>'
      + '<span>' + esc([pl.team, pl.position].filter(Boolean).join(' · ')) + '</span></span></button>').join('')
      : '<p class="score-detail-note">No players found.</p>';
    html += '</div>';
    scoreSubStack[scoreSubStack.length - 1] = { title, html, bind: bindScoreSubLinks };
    paintScoreSub();
  }).catch((err) => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title, null, err),
      bind: (root) => bindSubRetry(root, () => { scoreSubStack.pop(); openScoreSearch(query); }),
    };
    paintScoreSub();
  });
}
function bindScoreSubLinks(root) {
  root.querySelectorAll('[data-team-id]').forEach((el) => {
    bindScorePrefetch(el, () =>
      prefetchScoreEntity('team', el.getAttribute('data-team-id')));
    el.addEventListener('click', () => openScoreTeam(
      el.getAttribute('data-team-id'),
      { name: el.getAttribute('data-suggest-name') || '',
        logo: el.getAttribute('data-suggest-logo') || '' }));
  });
  root.querySelectorAll('[data-player-id]').forEach((el) => {
    bindScorePrefetch(el, () =>
      prefetchScoreEntity('player', el.getAttribute('data-player-id')));
    el.addEventListener('click', () => openScorePlayer(el.getAttribute('data-player-id')));
  });
  root.querySelectorAll('[data-comp-id]').forEach((el) => {
    el.addEventListener('click', () => openScoreCompetition(
      el.getAttribute('data-comp-id'),
      { name: el.getAttribute('data-suggest-name') || '',
        logo: el.getAttribute('data-suggest-logo') || '' }));
  });
  root.querySelectorAll('[data-country-id]').forEach((el) => {
    el.addEventListener('click', () => openScoreCountry(
      el.getAttribute('data-country-id'),
      { name: el.getAttribute('data-suggest-name') || '',
        logo: el.getAttribute('data-suggest-logo') || '' }));
  });
  bindScoreMatchRows(root);
  bindScoreTabs(root);
}
const scoreTeamCache = new Map();
const scorePlayerCache = new Map();
const SCORE_DETAIL_TTL = 5 * 60 * 1000;
function fetchScoreEntity(kind, id) {
  const cache = kind === 'team' ? scoreTeamCache : scorePlayerCache;
  const key = String(id);
  const entry = cache.get(key);
  if (entry && entry.promise) return entry.promise;
  const promise = invoke('get_sofascore_' + kind, { id })
    .then((res) => {
      cache.set(key, { at: Date.now(), res });
      return res;
    })
    .catch((err) => {
      const cur = cache.get(key);
      if (cur && cur.promise === promise) cache.delete(key);
      throw err;
    });
  cache.set(key, { at: entry ? entry.at : 0, res: entry && entry.res, promise });
  return promise;
}
function prefetchScoreEntity(kind, id) {
  const cache = kind === 'team' ? scoreTeamCache : scorePlayerCache;
  const entry = cache.get(String(id));
  if (entry && entry.res && Date.now() - entry.at < SCORE_DETAIL_TTL) return;
  if (scorePrefetchBusy && !(entry && entry.promise)) return;
  scorePrefetchBusy = true;
  fetchScoreEntity(kind, id).catch(() => {})
    .finally(() => { scorePrefetchBusy = false; });
}
// Cache-first paint: memory (5 min TTL) or disk last-good shows
// instantly; fresh data replaces it only while the user is
// still on the first tab, so a late repaint never resets a
// tab they already opened.
function scoreEntityOpen(kind, id, paint, onError) {
  const cache = kind === 'team' ? scoreTeamCache : scorePlayerCache;
  const entry = cache.get(String(id));
  let painted = false;
  if (entry && entry.res) {
    paint(entry.res);
    painted = true;
    if (Date.now() - entry.at < SCORE_DETAIL_TTL) return;
  } else {
    invoke('get_sofascore_' + kind + '_cached', { id }).then((disk) => {
      if (!disk || painted) return;
      cache.set(String(id), { at: (disk._cachedAt || 0) * 1000, res: disk });
      paint(disk);
      painted = true;
    }).catch(() => {});
  }
  fetchScoreEntity(kind, id).then((res) => {
    if (!painted) { paint(res); painted = true; return; }
    const active = els.scoreSubBody
      && els.scoreSubBody.querySelector('[data-score-tab].on');
    if (!active || active.getAttribute('data-score-tab') === 'details') {
      paint(res);
    }
  }).catch((err) => { if (!painted) onError(err); });
}
function openScoreTeam(id, seed) {
  seed = seed || {};
  const title = seed.name || 'Team';
  const seedHero = seed.name
    ? '<div class="score-sub-card score-sub-hero">'
      + scoreCrestHtml(seed.name, seed.logo)
      + '<h3>' + esc(seed.name) + '</h3>'
      + '<div class="skel skel-row" aria-hidden="true"></div></div>'
      + '<div class="score-sub-card"><div class="skel skel-card"'
      + ' aria-hidden="true"></div></div>'
      + '<p class="score-detail-note">Loading from Sofascore…</p>'
    : scoreSubLoading(title);
  scoreSubShow(title, seedHero, null);
  const paintTeam = (res) => {
    const t = (res && res.team) || {};
    const teamId = t.id != null ? t.id : id;
    const meta = [t.league, t.country].filter(Boolean).join(' · ');
    const form = asArray(res && res.form);
    const st = res && res.standings;
    const competitions = asArray(res && res.competitions);
    let html = '<div class="score-sub-card score-sub-hero">'
      + scoreCrestHtml(t.name || 'Team', t.logo)
      + '<h3>' + esc(t.name || 'Team') + '</h3>'
      + (meta ? '<p class="score-detail-note">' + esc(meta) + '</p>' : '')
      + followBtnHtml('team', teamId, t.name || 'Team', t.logo)
      + '</div>';
    if (res && res.partial) {
      html += '<div class="score-sub-card"><p class="score-detail-note">'
        + 'Some sections could not load from Sofascore just now. '
        + 'What loaded is shown in the tabs below.'
        + '</p></div>';
    }
    const facts = [
      ['League', t.league], ['Country', t.country],
      ['Stadium', t.venue],
    ].filter(([, v]) => v !== '' && v != null);
    // Coach with real photo (manager/{id}/image from Rust),
    // initials fallback when Sofascore has no photo.
    const coachRow = t.manager
      ? '<div class="score-sub-row score-coach-row">'
        + playerPhotoHtml({ name: t.manager, photo: t.managerPhoto }, 'coach')
        + '<span class="score-sub-row-text"><b>' + esc(t.manager) + '</b>'
        + '<span>Coach</span></span></div>' : '';
    let detailsHtml = scoreBoxHtml('Details',
      (facts.length ? '<div class="score-facts">' + facts.map(([k, v]) =>
        '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
        + '</div>' : '')
      + coachRow
      + (!facts.length && !coachRow
        ? '<p class="score-detail-note">No details available.</p>' : ''));
    if (form.length) {
      detailsHtml += '<div class="score-sub-card"><h3>Form</h3>'
        + '<div class="score-form-row">' + form.map((r) =>
          '<span class="score-form-badge ' + esc(String(r).toLowerCase()) + '">'
          + esc(r) + '</span>').join('')
        + '<span class="score-detail-note">Last ' + form.length
        + ' finished matches</span></div></div>';
    }
    if (competitions.length) {
      detailsHtml += '<div class="score-sub-card"><h3>Competitions</h3>'
        + competitions.map((c) =>
          '<button type="button" class="score-sub-row" data-comp-id="'
          + esc(c.id) + '" data-suggest-name="' + esc(c.name)
          + '" data-suggest-logo="' + esc(c.logo || '') + '">'
          + scoreCrestHtml(c.name, c.logo)
          + '<span class="score-sub-row-text"><b>' + esc(c.name) + '</b>'
          + '<span>' + esc(c.country || 'Competition') + '</span></span></button>'
        ).join('') + '</div>';
    }
    // Trophies: probed 2026-12-23, Sofascore has no team
    // trophies endpoint (team/{id}/trophies 404) — honest
    // note, no invented honours list.
    detailsHtml += '<div class="score-sub-card"><h3>Trophies</h3>'
      + '<p class="score-detail-note">Trophy history is not available '
      + 'from Sofascore data.</p></div>';

    // Matches tab: Next/Previous toggle, competition filter,
    // Load more pagination (events/next|last/{page} in Rust).
    const matchesHtml = '<div class="score-sub-card"><h3>Matches</h3>'
      + '<div class="score-chips score-team-match-toggle" role="tablist" '
      + 'aria-label="Next or previous matches">'
      + '<button type="button" class="score-chip on" data-match-kind="next">Next</button>'
      + '<button type="button" class="score-chip" data-match-kind="last">Previous</button>'
      + '</div>'
      + '<div class="score-team-comp-filter" '
      + 'aria-label="Competition filter"></div>'
      + '<div data-team-match-list></div>'
      + '<p class="score-detail-note" data-team-match-note></p>'
      + '<button type="button" class="score-detail-retry" '
      + 'data-team-match-more hidden>Load more</button>'
      + '</div>';

    // Standings tab: separate box per competition, all of
    // them (not only LaLiga/UCL), loaded by the dedicated
    // Rust command on first tab open. No duplicate primary
    // slice box: the full table arrives in its own box.
    const standingsHtml = '<div class="score-sub-card '
      + 'score-standings-selector-card"><div data-standings-selector>'
      + '</div></div>'
      + '<div data-team-standings>'
      + (competitions.length
        ? competitions.map((c) =>
          '<div class="score-sub-card" data-comp-standings="' + esc(c.id) + '">'
          + '<div class="score-standing-head">' + scoreCrestHtml(c.name, c.logo)
          + '<span><h3>' + esc(c.name) + '</h3>'
          + '<p class="score-detail-note">' + esc(c.country || 'Competition')
          + '</p></span></div>'
          + '<p class="score-detail-note" data-standing-note>Loading table…</p>'
          + '</div>').join('')
        : '<div class="score-sub-card"><h3>Standings</h3>'
          + '<p class="score-detail-note" data-standing-note>Loading competitions…</p></div>')
      + '</div>';

    // Squad tab: Coach, Forward, Midfielder, Defender,
    // Goalkeeper — grouped in that order (user order).
    const starters = asArray(res && res.starters);
    const squad = asArray(res && res.squad);
    const posGroup = (pl) => {
      const pos = String(pl.position || '').toUpperCase();
      if (pos === 'F' || pos.indexOf('FORWARD') >= 0) return 'Forward';
      if (pos === 'M' || pos.indexOf('MIDFIELD') >= 0) return 'Midfielder';
      if (pos === 'D' || pos.indexOf('DEFENDER') >= 0) return 'Defender';
      if (pos === 'G' || pos.indexOf('GOALKEEPER') >= 0) return 'Goalkeeper';
      return 'Other';
    };
    const squadRow = (pl) =>
      '<button type="button" class="score-sub-row" data-player-id="'
      + esc(pl.id) + '">'
      + playerPhotoHtml(pl, 'sub')
      + '<span class="score-sub-row-text"><b>'
      + (pl.number != null ? esc(pl.number) + ' ' : '') + esc(pl.name) + '</b>'
      + '<span>' + esc([pl.position, pl.country].filter(Boolean).join(' · '))
      + '</span></span></button>';
    let squadHtml = (starters.length >= 7
      ? '<div class="score-sub-card"><h3>Regular starters</h3>'
        + '<p class="score-detail-note">Most-started XI from the last '
        + 'three finished matches.</p>'
        + startersPitchHtml(starters) + '</div>' : '');
    if (t.manager) {
      squadHtml += '<div class="score-sub-card"><h3>Coach</h3>'
        + '<div class="score-sub-row score-coach-row">'
        + playerPhotoHtml({ name: t.manager, photo: t.managerPhoto }, 'coach')
        + '<span class="score-sub-row-text"><b>' + esc(t.manager) + '</b>'
        + '<span>Coach</span></span></div></div>';
    }
    ['Forward', 'Midfielder', 'Defender', 'Goalkeeper', 'Other']
      .forEach((group) => {
        const members = squad.filter((pl) => posGroup(pl) === group);
        if (!members.length) return;
        squadHtml += '<div class="score-sub-card"><h3>' + group
          + (members.length === 1 ? '' : 's') + '</h3>'
          + '<div class="score-squad-grid">'
          + members.map(squadRow).join('') + '</div></div>';
      });
    if (!squad.length) {
      squadHtml += '<div class="score-sub-card"><h3>Squad</h3>'
        + '<p class="score-detail-note">Squad not available.</p></div>';
    }

    const topPlayersHtml = '<div class="score-sub-card"><h3>Top players</h3>'
      + '<div data-team-top-players>'
      + '<p class="score-detail-note">Open this tab to load top players.</p>'
      + '</div></div>';

    // Statistics tab: real aggregates from the loaded finished
    // matches, labelled with the sample size.
    const finished = asArray(res && res.last).filter((m) => {
      const f = scoreFields(m);
      return f.s1 !== '' && f.s2 !== ''
        && scoreClassify(m).kind === 'ft';
    });
    let statsHtml;
    if (finished.length) {
      let w = 0; let d = 0; let l = 0; let gf = 0; let ga = 0;
      let clean = 0; let blank = 0;
      finished.forEach((m) => {
        const f = scoreFields(m);
        const homeId = m.teams && m.teams.home && m.teams.home.id;
        const mine = String(homeId) === String(teamId)
          ? Number(f.s1) : Number(f.s2);
        const theirs = String(homeId) === String(teamId)
          ? Number(f.s2) : Number(f.s1);
        gf += mine; ga += theirs;
        if (mine > theirs) w++; else if (mine < theirs) l++; else d++;
        if (theirs === 0) clean++;
        if (mine === 0) blank++;
      });
      const cells = [
        ['Played', finished.length], ['Won', w], ['Drawn', d],
        ['Lost', l], ['Goals for', gf], ['Goals against', ga],
        ['Goal difference', (gf - ga > 0 ? '+' : '') + (gf - ga)],
        ['Clean sheets', clean], ['Failed to score', blank],
        ['Points per match',
          ((w * 3 + d) / finished.length).toFixed(2)],
      ];
      statsHtml = '<div class="score-sub-card"><h3>Statistics</h3>'
        + '<p class="score-detail-note">From the last ' + finished.length
        + ' finished matches loaded.</p>'
        + '<div class="score-facts">' + cells.map(([k, v]) =>
          '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
        + '</div></div>';
      if (form.length) {
        statsHtml += '<div class="score-sub-card"><h3>Form</h3>'
          + '<div class="score-form-row">' + form.map((r) =>
            '<span class="score-form-badge ' + esc(String(r).toLowerCase())
            + '">' + esc(r) + '</span>').join('') + '</div></div>';
      }
    } else {
      statsHtml = scoreBoxHtml('Statistics',
        '<p class="score-detail-note">No finished matches loaded yet.</p>');
    }

    html += scoreTabsHtml([
      { key: 'details', label: 'Details', html: detailsHtml },
      { key: 'matches', label: 'Matches', html: matchesHtml },
      { key: 'standings', label: 'Standings', html: standingsHtml },
      { key: 'squad', label: 'Squad', html: squadHtml },
      { key: 'top-players', label: 'Top players', html: topPlayersHtml },
      { key: 'statistics', label: 'Statistics', html: statsHtml },
    ]);
    scoreSubStack[scoreSubStack.length - 1] = { title: t.name || title, html,
      bind: (root) => {
        bindScoreSubLinks(root);
        bindFollowBtns(root);
        bindTeamMatches(root, res, teamId, competitions);
        bindStandingsSelector(root, competitions);
        bindScoreTabs(root, (key, panel) => {
          if (key === 'standings') loadTeamStandings(root, competitions, teamId);
          if (key === 'top-players') loadTeamTopPlayers(root, res, teamId);
        });
      } };
    paintScoreSub();
  };
  const onTeamError = (err) => {
    const hero = seed.name
      ? '<div class="score-sub-card score-sub-hero">'
        + scoreCrestHtml(seed.name, seed.logo)
        + '<h3>' + esc(seed.name) + '</h3>'
        + followBtnHtml('team', id, seed.name, seed.logo) + '</div>'
      : '';
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: hero + scoreSubError(title, null, err),
      bind: (root) => {
        bindSubRetry(root, () => { scoreSubStack.pop(); openScoreTeam(id, seed); });
        bindFollowBtns(root);
      },
    };
    paintScoreSub();
  };
  scoreEntityOpen('team', id, paintTeam, onTeamError);
}
// Matches tab controller: Next/Previous, competition filter,
// Load more. Rows already loaded stay on screen while a page
// fetches; a failed page keeps them and says so.
function bindTeamMatches(root, res, teamId, competitions) {
  const list = root.querySelector('[data-team-match-list]');
  if (!list) return;
  const note = root.querySelector('[data-team-match-note]');
  const moreBtn = root.querySelector('[data-team-match-more]');
  const filterHost = root.querySelector('.score-team-comp-filter');
  const pages = {
    next: { rows: asArray(res && res.next).slice(), page: 0,
      hasNext: !!(res && res.nextHasNext) },
    last: { rows: asArray(res && res.last).slice(), page: 0,
      hasNext: !!(res && res.lastHasNext) },
  };
  let kind = 'next';
  let compFilter = 'all';
  const compNames = competitions.length
    ? competitions.map((c) => c.name)
    : [...new Set(pages.next.rows.concat(pages.last.rows)
        .map((m) => scoreLeague(m).name).filter(Boolean))];
  // All competitions is a dropdown box (Android v1.1.14 mirror):
  // click opens a small floating popup listing every competition
  // with its icon; the popup scrolls inside, so all of them are
  // reachable without a tall chip wall.
  const renderFilter = () => {
    if (!filterHost) return;
    if (compNames.length < 2) { filterHost.innerHTML = ''; return; }
    const logoOf = (name) => {
      const c = competitions.find((x) => x.name === name);
      return (c && c.logo) || '';
    };
    const iconOf = (name) => scoreLeagueBadgeHtml(
      { name, country: '', logo: logoOf(name) });
    const check = '<span class="score-comp-check" aria-hidden="true">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="2.6" stroke-linecap="round" '
      + 'stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/>'
      + '</svg></span>';
    const compRow = (key, icon, name) =>
      '<button type="button" class="score-comp-row'
      + (compFilter === key ? ' on' : '') + '" data-match-comp="'
      + esc(key) + '" aria-current="'
      + (compFilter === key ? 'true' : 'false') + '">' + icon
      + '<span class="score-comp-row-name">' + esc(name) + '</span>'
      + check + '</button>';
    const selName = compFilter === 'all' ? 'All competitions' : compFilter;
    filterHost.innerHTML = '<div class="score-comp-filter">'
      + '<button type="button" class="score-comp-select" '
      + 'aria-haspopup="dialog" aria-expanded="false" '
      + 'aria-label="Competition: ' + esc(selName)
      + '. Change competition">'
      + (compFilter === 'all' ? '' : iconOf(compFilter))
      + '<span class="score-comp-select-lbl">' + esc(selName) + '</span>'
      + '<span class="score-comp-select-chev" aria-hidden="true">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="2.4" stroke-linecap="round" '
      + 'stroke-linejoin="round"><path d="m6 9.5 6 6 6-6"/></svg>'
      + '</span></button>'
      + '<div class="score-comp-backdrop" hidden>'
      + '<div class="score-comp-popup" role="dialog" aria-modal="true" '
      + 'aria-label="Competition">'
      + compRow('all', '<span class="score-comp-all-ico" '
        + 'aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" '
        + 'stroke="currentColor" stroke-width="2" stroke-linecap="round" '
        + 'stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 '
        + '0 1-10 0V4Z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 '
        + '0 1-2 4h-1"/></svg></span>', 'All competitions')
      + compNames.map((name) => compRow(name, iconOf(name), name)).join('')
      + '</div></div></div>';
    filterHost.querySelectorAll('[data-match-comp]').forEach((row) => {
      row.addEventListener('click', () => {
        compFilter = row.getAttribute('data-match-comp');
        renderFilter();
        paint();
      });
    });
    const compBtn = filterHost.querySelector('.score-comp-select');
    const compBackdrop = filterHost.querySelector('.score-comp-backdrop');
    if (compBtn && compBackdrop) {
      const popup = compBackdrop.querySelector('.score-comp-popup');
      const closeComp = () => {
        compBackdrop.hidden = true;
        compBtn.setAttribute('aria-expanded', 'false');
        document.removeEventListener('keydown', onCompKey, true);
      };
      const onCompKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); closeComp(); compBtn.focus(); }
      };
      compBtn.addEventListener('click', () => {
        if (!compBackdrop.hidden) { closeComp(); return; }
        compBackdrop.hidden = false;
        compBtn.setAttribute('aria-expanded', 'true');
        document.addEventListener('keydown', onCompKey, true);
        // Anchor the small popup under the box, clamped inside
        // the viewport; flip above when space below is short.
        // The list scrolls inside the popup.
        const r = compBtn.getBoundingClientRect();
        const w = popup.offsetWidth;
        const h = popup.offsetHeight;
        const left = Math.max(12,
          Math.min(r.left, window.innerWidth - w - 12));
        let top = r.bottom + 6;
        if (top + h > window.innerHeight - 12 && r.top - h - 6 > 12) {
          top = r.top - h - 6;
        }
        popup.style.left = left + 'px';
        popup.style.top = Math.max(12,
          Math.min(top, window.innerHeight - h - 12)) + 'px';
        const on = popup.querySelector('.score-comp-row.on');
        if (on) on.scrollIntoView({ block: 'nearest' });
      });
      compBackdrop.addEventListener('click', (e) => {
        if (e.target === compBackdrop) closeComp();
      });
    }
  };
  const inComp = (m) => {
    if (compFilter === 'all') return true;
    const league = scoreLeague(m);
    const comp = competitions.find((c) => c.name === compFilter);
    if (comp && league.tournamentId != null) {
      return String(league.tournamentId) === String(comp.id);
    }
    return league.name === compFilter
      || league.name.indexOf(compFilter) >= 0
      || compFilter.indexOf(league.name) >= 0;
  };
  // Chunked paint (round26): first 30 rows in this frame, the
  // rest in rAF chunks of 30 — switching to Previous with
  // 180 loaded rows no longer blocks on one giant innerHTML +
  // rebind. Load more appends only the new batch (25-50);
  // rows already shown are never rebuilt or rebound.
  let paintToken = 0;
  let painted = null; // {kind, comp, count} currently in DOM
  const paint = (appendFrom) => {
    const rows = pages[kind].rows.filter(inComp);
    moreBtn.hidden = !pages[kind].hasNext;
    moreBtn.textContent = 'Load more';
    if (appendFrom != null && painted
        && painted.kind === kind && painted.comp === compFilter
        && painted.count === appendFrom && rows.length > appendFrom) {
      paintToken++; // cancel any pending full-paint chunks
      appendGroupedSubMatches(list, rows.slice(appendFrom));
      painted.count = rows.length;
      return;
    }
    const token = ++paintToken;
    list.innerHTML = '';
    painted = { kind, comp: compFilter, count: 0 };
    if (!rows.length) {
      list.innerHTML = '<p class="score-detail-note">No '
        + (kind === 'next' ? 'upcoming' : 'previous') + ' matches'
        + (compFilter === 'all' ? '' : ' in ' + esc(compFilter)) + '.</p>';
      return;
    }
    let at = 0;
    const step = () => {
      if (token !== paintToken) return; // superseded paint
      const slice = rows.slice(at, at + 30);
      appendGroupedSubMatches(list, slice);
      at += slice.length;
      painted.count = at;
      if (at < rows.length) scheduleChunkStep(step);
    };
    step();
  };
  root.querySelectorAll('[data-match-kind]').forEach((chip) => {
    chip.addEventListener('click', () => {
      kind = chip.getAttribute('data-match-kind');
      root.querySelectorAll('[data-match-kind]').forEach((c) =>
        c.classList.toggle('on', c === chip));
      note.textContent = '';
      paint();
    });
  });
  moreBtn.addEventListener('click', () => {
    const statePage = pages[kind];
    const shownBefore = painted ? painted.count : null;
    moreBtn.disabled = true;
    moreBtn.textContent = 'Loading…';
    invoke('get_sofascore_team_matches', {
      id: teamId, kind, page: statePage.page + 1,
    }).then((pageRes) => {
      const seen = new Set(statePage.rows.map((m) => String(sofascoreIdOf(m))));
      asArray(pageRes && pageRes.rows).forEach((m) => {
        if (!seen.has(String(sofascoreIdOf(m)))) statePage.rows.push(m);
      });
      statePage.page += 1;
      statePage.hasNext = !!(pageRes && pageRes.hasNextPage);
      note.textContent = '';
      paint(shownBefore);
    }).catch(() => {
      note.textContent = 'Could not load more matches. '
        + 'The matches above are still shown.';
      moreBtn.textContent = 'Load more';
    }).finally(() => { moreBtn.disabled = false; });
  });
  renderFilter();
  paint();
}
// Standings selector box (top of the Standings tab): an
// All competitions dropdown listing every club/national
// competition the team plays in (UCL, LaLiga, Copa, Supercopa,
// World Cup Qualification…) with its icon. All shows every
// table box; picking one filters to that box only. Same
// floating popup pattern as the Matches competition filter.
function applyStandingsFilter(root, selected) {
  root.querySelectorAll('[data-comp-standings]').forEach((box) => {
    box.hidden = selected !== 'all'
      && String(box.getAttribute('data-comp-standings')) !== String(selected);
  });
}
function bindStandingsSelector(root, competitions) {
  const host = root.querySelector('[data-standings-selector]');
  if (!host) return;
  const seen = new Set();
  const comps = asArray(competitions).filter((c) => {
    if (!c || c.id == null || !c.name || seen.has(String(c.id))) return false;
    seen.add(String(c.id));
    return true;
  });
  const card = host.closest('.score-standings-selector-card');
  if (!comps.length) { if (card) card.hidden = true; return; }
  if (card) card.hidden = false;
  let selected = host.dataset.selected || 'all';
  if (selected !== 'all' && !comps.some((c) => String(c.id) === selected)) {
    selected = 'all';
  }
  const iconOf = (c) => scoreLeagueBadgeHtml(
    { name: c.name, country: c.country || '', logo: c.logo || '' });
  const check = '<span class="score-comp-check" aria-hidden="true">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
    + 'stroke-width="2.6" stroke-linecap="round" '
    + 'stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/>'
    + '</svg></span>';
  const compRow = (key, icon, name) =>
    '<button type="button" class="score-comp-row'
    + (selected === key ? ' on' : '') + '" data-standings-comp="'
    + esc(key) + '" aria-current="'
    + (selected === key ? 'true' : 'false') + '">' + icon
    + '<span class="score-comp-row-name">' + esc(name) + '</span>'
    + check + '</button>';
  const selComp = comps.find((c) => String(c.id) === selected);
  const selName = selComp ? selComp.name : 'All competitions';
  host.innerHTML = '<div class="score-comp-filter">'
    + '<button type="button" class="score-comp-select" '
    + 'aria-haspopup="dialog" aria-expanded="false" '
    + 'aria-label="Competition: ' + esc(selName)
    + '. Change competition">'
    + (selComp ? iconOf(selComp) : '')
    + '<span class="score-comp-select-lbl">' + esc(selName) + '</span>'
    + '<span class="score-comp-select-chev" aria-hidden="true">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
    + 'stroke-width="2.4" stroke-linecap="round" '
    + 'stroke-linejoin="round"><path d="m6 9.5 6 6 6-6"/></svg>'
    + '</span></button>'
    + '<div class="score-comp-backdrop" hidden>'
    + '<div class="score-comp-popup" role="dialog" aria-modal="true" '
    + 'aria-label="Competition">'
    + compRow('all', '<span class="score-comp-all-ico" '
      + 'aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" '
      + 'stroke="currentColor" stroke-width="2" stroke-linecap="round" '
      + 'stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 '
      + '0 1-10 0V4Z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 '
      + '0 1-2 4h-1"/></svg></span>', 'All competitions')
    + comps.map((c) => compRow(String(c.id), iconOf(c), c.name)).join('')
    + '</div></div></div>';
  host.dataset.selected = selected;
  applyStandingsFilter(root, selected);
  host.querySelectorAll('[data-standings-comp]').forEach((row) => {
    row.addEventListener('click', () => {
      host.dataset.selected = row.getAttribute('data-standings-comp');
      bindStandingsSelector(root, comps);
    });
  });
  const compBtn = host.querySelector('.score-comp-select');
  const compBackdrop = host.querySelector('.score-comp-backdrop');
  if (compBtn && compBackdrop) {
    const popup = compBackdrop.querySelector('.score-comp-popup');
    const closeComp = () => {
      compBackdrop.hidden = true;
      compBtn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('keydown', onCompKey, true);
    };
    const onCompKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeComp(); compBtn.focus(); }
    };
    compBtn.addEventListener('click', () => {
      if (!compBackdrop.hidden) { closeComp(); return; }
      compBackdrop.hidden = false;
      compBtn.setAttribute('aria-expanded', 'true');
      document.addEventListener('keydown', onCompKey, true);
      const r = compBtn.getBoundingClientRect();
      const w = popup.offsetWidth;
      const h = popup.offsetHeight;
      const left = Math.max(12,
        Math.min(r.left, window.innerWidth - w - 12));
      let top = r.bottom + 6;
      if (top + h > window.innerHeight - 12 && r.top - h - 6 > 12) {
        top = r.top - h - 6;
      }
      popup.style.left = left + 'px';
      popup.style.top = Math.max(12,
        Math.min(top, window.innerHeight - h - 12)) + 'px';
      const on = popup.querySelector('.score-comp-row.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
    });
    compBackdrop.addEventListener('click', (e) => {
      if (e.target === compBackdrop) closeComp();
    });
  }
}
// Standings for every competition: one dedicated Rust call
// returns one box per competition (paced/cached in Rust).
// The old path loaded the full competition page per box and
// capped at six, so tables often never arrived (PC verdict
// 2026-12-24). Per-host state, so another team's tab is not
// blocked by this one still loading.
async function loadTeamStandings(root, competitions, teamId) {
  const host = root.querySelector('[data-team-standings]');
  if (!host || host.dataset.loaded || host.dataset.loading) return;
  host.dataset.loading = '1';
  try {
    const res = await invoke('get_sofascore_team_standings', {
      id: teamId, competitions,
    });
    const boxes = asArray(res && res.boxes);
    if (!boxes.length) {
      host.innerHTML = '<div class="score-sub-card"><h3>Standings</h3>'
        + '<p class="score-detail-note">Standings not available.</p></div>';
    } else {
      host.innerHTML = boxes.map((box) => {
        const c = box.competition || {};
        const rows = asArray(box.rows);
        return '<div class="score-sub-card" data-comp-standings="'
          + esc(c.id) + '">'
          + '<button type="button" class="score-standing-head" data-comp-id="'
          + esc(c.id) + '" data-suggest-name="' + esc(c.name || '')
          + '" data-suggest-logo="' + esc(c.logo || '') + '">'
          + scoreCrestHtml(c.name || 'Competition', c.logo)
          + '<span><h3>' + esc(c.name || 'Competition') + '</h3>'
          + '<p class="score-detail-note">'
          + esc([c.country, box.season].filter(Boolean).join(' · '))
          + '</p></span></button>'
          + (rows.length
            ? scoreTableHtml(rows, teamId)
            : '<p class="score-detail-note">'
              + esc(box.note || 'No standings table for this competition.')
              + '</p>')
          + '</div>';
      }).join('');
      bindScoreSubLinks(host);
      // Selector lists every competition box that arrived
      // (covers teams whose competition list was empty at
      // first paint); the current selection filters the boxes.
      bindStandingsSelector(root,
        boxes.map((b) => b.competition).filter(Boolean));
    }
    host.dataset.loaded = '1';
  } catch (err) {
    host.innerHTML = '<div class="score-sub-card"><h3>Standings</h3>'
      + '<p class="score-detail-note">Standings could not load just now. '
      + esc(String(err || '')) + '</p>'
      + '<button type="button" class="score-detail-retry" '
      + 'data-standings-retry>Retry</button></div>';
    const btn = host.querySelector('[data-standings-retry]');
    if (btn) btn.addEventListener('click', () => {
      delete host.dataset.loaded;
      loadTeamStandings(root, competitions, teamId);
    });
  } finally {
    delete host.dataset.loading;
  }
}
// Top players from the primary competition's season top lists
// (lazy: the Rust payload is large, cached after first load).
async function loadTeamTopPlayers(root, res, teamId) {
  const host = root.querySelector('[data-team-top-players]');
  if (!host || host.dataset.loaded) return;
  host.dataset.loaded = '1';
  const competitions = asArray(res && res.competitions);
  const st = res && res.standings;
  const primary = (st && st.competitionId != null
      && competitions.find((c) => String(c.id) === String(st.competitionId)))
    || competitions.find((c) => c.name === (res.team && res.team.league))
    || competitions[0];
  if (!primary) {
    host.innerHTML = '<p class="score-detail-note">Top players not '
      + 'available for this team.</p>';
    return;
  }
  host.innerHTML = '<p class="score-detail-note">Loading top players from '
    + esc(primary.name) + '…</p>';
  try {
    const top = await invoke('get_sofascore_team_top_players', {
      id: teamId, competitionId: primary.id,
    });
    const players = asArray(top && top.players);
    host.innerHTML = '<p class="score-detail-note">'
      + esc([primary.name, top && top.season].filter(Boolean).join(' · '))
      + ' — players from this team in the competition top lists.</p>'
      + (players.length ? players.map((pl, i) =>
        '<button type="button" class="score-sub-row" data-player-id="'
        + esc(pl.id) + '">'
        + '<span class="score-top-rank">' + (i + 1) + '</span>'
        + playerPhotoHtml(pl, 'sub')
        + '<span class="score-sub-row-text"><b>' + esc(pl.name) + '</b>'
        + '<span>' + esc([
          pl.rating != null ? 'Rating ' + pl.rating : '',
          pl.goals != null ? pl.goals + ' goals' : '',
          pl.assists != null ? pl.assists + ' assists' : '',
          pl.appearances != null ? pl.appearances + ' apps' : '',
        ].filter(Boolean).join(' · ')) + '</span></span>'
        + (pl.rating != null ? ratingChip(pl.rating) : '')
        + '</button>').join('')
        : '<p class="score-detail-note">No player from this team is in '
          + 'the competition top lists yet.</p>');
    bindScoreSubLinks(host);
  } catch {
    host.dataset.loaded = '';
    host.innerHTML = '<p class="score-detail-note">Top players could '
      + 'not load just now.</p>'
      + '<button type="button" class="score-detail-retry" '
      + 'data-top-retry>Retry</button>';
    const retry = host.querySelector('[data-top-retry]');
    if (retry) retry.addEventListener('click', () =>
      loadTeamTopPlayers(root, res, teamId));
  }
}
function openScorePlayer(id) {
  const title = 'Player';
  scoreSubShow(title, scoreSubLoading(title), null);
  const paintPlayer = (res) => {
    const pl = (res && res.player) || {};
    const st = res && res.stats;
    const facts = [
      ['Team', pl.team], ['Position', pl.position],
      ['Number', pl.number], ['Country', pl.country],
      ['Age', pl.age], ['Height', pl.height ? pl.height + ' cm' : ''],
      ['Foot', pl.foot],
    ].filter(([, v]) => v !== '' && v != null);
    let html = '<div class="score-sub-card score-sub-hero">'
      + playerPhotoHtml(pl, 'hero')
      + '<h3>' + esc(pl.name || 'Player') + '</h3>'
      + (pl.team ? '<button type="button" class="score-sub-teamlink" data-team-id="'
        + esc(pl.teamId) + '">' + esc(pl.team) + '</button>' : '')
      + followBtnHtml('player', pl.id != null ? pl.id : id, pl.name || 'Player', pl.photo)
      + '</div>';
    const detailsHtml = scoreBoxHtml('Profile',
      facts.length ? '<div class="score-facts">' + facts.map(([k, v]) =>
        '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
        + '</div>'
        : '<p class="score-detail-note">No profile details available.</p>');
    const matches = asArray(res && res.matches);
    const matchesHtml = '<div class="score-sub-card"><h3>Matches</h3>'
      + (matches.length ? groupedSubMatchHtml(matches)
        : '<p class="score-detail-note">No recent matches available.</p>')
      + '</div>';
    let seasonHtml;
    if (st) {
      const cells = [
        ['Rating', st.rating], ['Goals', st.goals], ['Assists', st.assists],
        ['Appearances', st.appearances], ['Minutes', st.minutes],
        ['Yellow cards', st.yellowCards], ['Red cards', st.redCards],
      ].filter(([, v]) => v != null);
      seasonHtml = '<div class="score-sub-card"><h3>Season stats</h3>'
        + '<p class="score-detail-note">' + esc([st.tournament, st.season]
          .filter(Boolean).join(' · ')) + '</p>'
        + '<div class="score-facts">' + cells.map(([k, v]) =>
          '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
        + '</div></div>';
    } else {
      seasonHtml = scoreBoxHtml('Season stats',
        '<p class="score-detail-note">No season stats available.</p>');
    }
    html += scoreTabsHtml([
      { key: 'details', label: 'Details', html: detailsHtml },
      { key: 'matches', label: 'Matches', html: matchesHtml },
      { key: 'season', label: 'Season', html: seasonHtml },
    ]);
    scoreSubStack[scoreSubStack.length - 1] = { title: pl.name || title, html,
      bind: (root) => { bindScoreSubLinks(root); bindFollowBtns(root); } };
    paintScoreSub();
  };
  const onPlayerError = (err) => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title, null, err),
      bind: (root) => bindSubRetry(root, () => { scoreSubStack.pop(); openScorePlayer(id); }),
    };
    paintScoreSub();
  };
  scoreEntityOpen('player', id, paintPlayer, onPlayerError);
}

function scoreTableHtml(rows, highlightTeamId) {
  return '<div class="score-table-wrap"><table class="score-table"><thead><tr>'
    + '<th>#</th><th class="team">Team</th><th>P</th><th>W</th><th>D</th>'
    + '<th>L</th><th>GD</th><th>Pts</th></tr></thead><tbody>'
    + rows.map((r) => '<tr data-team-id="' + esc(r.teamId) + '" tabindex="0"'
      + (highlightTeamId != null && String(r.teamId) === String(highlightTeamId)
        ? ' class="score-table-me"' : '') + '>'
      + '<td>' + esc(r.position) + '</td>'
      + '<td class="team">' + scoreCrestHtml(r.team, r.logo)
      + '<span>' + esc(r.team) + '</span></td>'
      + '<td>' + esc(r.played) + '</td><td>' + esc(r.wins) + '</td>'
      + '<td>' + esc(r.draws) + '</td><td>' + esc(r.losses) + '</td>'
      + '<td>' + esc(r.gd) + '</td><td><b>' + esc(r.points) + '</b></td></tr>').join('')
    + '</tbody></table></div>';
}
// Regular-starters pitch: one team, rows by real position
// groups (G/D/M/F from Sofascore), photo + name like the
// match pitch. No invented formation numbers.
function startersPitchHtml(starters) {
  const rows = [['F', 16], ['M', 40], ['D', 64], ['G', 87]];
  let html = '<div class="score-pitch score-starters-pitch" role="img"'
    + ' aria-label="Regular starters pitch">'
    + '<span class="pitch-line halfway"></span><span class="pitch-circle"></span>'
    + '<span class="pitch-box top"></span><span class="pitch-box bottom"></span>';
  rows.forEach(([pos, top]) => {
    // Home orientation (GK bottom): Sofascore slot order is
    // right-to-left, so reverse each line for the viewer.
    const line = starters.filter((pl) => (pl.position || 'M') === pos)
      .slice().reverse();
    line.forEach((pl, i) => {
      const left = line.length === 1 ? 50
        : 14 + (72 * i) / (line.length - 1);
      html += '<span class="pitch-player" style="left:' + left
        + '%;top:' + top + '%">'
        + '<span class="pitch-photo-wrap">' + playerPhotoHtml(pl, 'pitch')
        + '</span><span class="pitch-name">'
        + (pl.number != null && pl.number !== '' ? esc(pl.number) + ' ' : '')
        + esc(pl.shortName || pl.name || '') + '</span></span>';
    });
  });
  return html + '</div>';
}
function openScoreCompetition(id, seed) {
  seed = seed || {};
  const title = seed.name || 'Competition';
  scoreSubShow(title, scoreSubLoading(title), null);
  invoke('get_sofascore_competition', { id }).then((res) => {
    const c = (res && res.competition) || {};
    const rows = asArray(res && res.rows);
    const next = asArray(res && res.next);
    const last = asArray(res && res.last);
    let html = '<div class="score-sub-card score-sub-hero">'
      + scoreCrestHtml(c.name || title, c.logo || seed.logo)
      + '<h3>' + esc(c.name || title) + '</h3>'
      + '<p class="score-detail-note">' + esc([c.country, c.season]
        .filter(Boolean).join(' · ')) + '</p></div>';
    const leader = rows[0];
    const overviewFacts = [
      ['Country', c.country], ['Season', c.season],
      ['Teams', rows.length || ''],
      ['Leader', leader ? leader.team : ''],
    ].filter(([, v]) => v !== '' && v != null);
    const overviewHtml = scoreBoxHtml('Overview',
      overviewFacts.length
        ? '<div class="score-facts">' + overviewFacts.map(([k, v]) =>
          '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
          + '</div>'
        : '<p class="score-detail-note">No overview available.</p>')
      + (last.length
        ? '<div class="score-sub-card"><h3>Latest matches</h3>'
          + groupedSubMatchHtml(last.slice(0, 5)) + '</div>'
        : '');
    const section = (label, list) => '<div class="score-sub-card"><h3>'
      + label + '</h3>'
      + (list.length ? groupedSubMatchHtml(list)
        : '<p class="score-detail-note">No matches available.</p>') + '</div>';
    html += scoreTabsHtml([
      { key: 'overview', label: 'Overview', html: overviewHtml },
      { key: 'standings', label: 'Standings',
        html: '<div class="score-sub-card"><h3>Standings</h3>'
          + (rows.length ? scoreTableHtml(rows, null)
            : '<p class="score-detail-note">Table not available.</p>') + '</div>' },
      { key: 'matches', label: 'Matches',
        html: section('Upcoming matches', next)
          + section('Recent matches', last) },
    ]);
    scoreSubStack[scoreSubStack.length - 1] = {
      title: c.name || title, html, bind: bindScoreSubLinks };
    paintScoreSub();
  }).catch((err) => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title, null, err),
      bind: (root) => bindSubRetry(root, () => {
        scoreSubStack.pop(); openScoreCompetition(id, seed); }),
    };
    paintScoreSub();
  });
}
function openScoreCountry(id, seed) {
  seed = seed || {};
  const title = seed.name || 'Country';
  const seedHero = seed.name
    ? '<div class="score-sub-card score-sub-hero">'
      + scoreCrestHtml(seed.name, seed.logo)
      + '<h3>' + esc(seed.name) + '</h3>'
      + '<p class="score-detail-note">Loading from Sofascore…</p></div>'
    : scoreSubLoading(title);
  scoreSubShow(title, seedHero, null);
  invoke('get_sofascore_country', { id }).then((res) => {
    const c = (res && res.country) || {};
    const name = c.name || title;
    const logo = seed.logo || sofaFlag(c.code);
    let html = '<div class="score-sub-card score-sub-hero">'
      + scoreCrestHtml(name, logo)
      + '<h3>' + esc(name) + '</h3>'
      + '<p class="score-detail-note">Country</p></div>';
    if (res && res.partial) {
      html += '<div class="score-sub-card"><p class="score-detail-note">'
        + 'Some sections could not load from Sofascore just now. '
        + 'What loaded is shown in the tabs below.</p></div>';
    }
    const leagues = asArray(res && res.leagues);
    const matches = asArray(res && res.matches);
    const teams = asArray(res && res.teams);
    const itemRow = (item, attr) => '<button type="button" class="score-sub-row" '
      + attr + '="' + esc(item.id) + '" data-suggest-name="' + esc(item.name)
      + '" data-suggest-logo="' + esc(item.logo || '') + '">'
      + scoreCrestHtml(item.name, item.logo)
      + '<span class="score-sub-row-text"><b>' + esc(item.name) + '</b>'
      + '<span>' + esc(name) + '</span></span></button>';
    const detailsHtml = scoreBoxHtml('Details',
      '<div class="score-facts">'
      + [['Country', name], ['Leagues', leagues.length || ''],
         ['Matches today', matches.length], ['Teams today', teams.length]]
        .filter(([, v]) => v !== '' && v != null)
        .map(([k, v]) => '<span><b>' + esc(v) + '</b><span>' + esc(k)
          + '</span></span>').join('')
      + '</div>'
      + '<p class="score-detail-note">Open a league for its standings '
      + 'and matches.</p>');
    html += scoreTabsHtml([
      { key: 'details', label: 'Details', html: detailsHtml },
      { key: 'leagues', label: 'Leagues',
        html: '<div class="score-sub-card"><h3>Leagues</h3>'
          + (leagues.length ? leagues.map((lg) => itemRow({
              id: lg.id, name: lg.name,
              logo: 'https://img.sofascore.com/api/v1/unique-tournament/'
                + lg.id + '/image' }, 'data-comp-id')).join('')
            : '<p class="score-detail-note">No leagues available.</p>')
          + '</div>' },
      { key: 'matches', label: 'Matches',
        html: '<div class="score-sub-card"><h3>Matches today</h3>'
          + (matches.length ? groupedSubMatchHtml(matches)
            : '<p class="score-detail-note">No matches today.</p>')
          + '</div>' },
      { key: 'teams', label: 'Teams',
        html: '<div class="score-sub-card"><h3>Teams</h3>'
          + (teams.length ? teams.map((t) => itemRow(t, 'data-team-id')).join('')
            : '<p class="score-detail-note">No teams available today.</p>')
          + '</div>' },
    ]);
    scoreSubStack[scoreSubStack.length - 1] = {
      title: name, html, bind: bindScoreSubLinks };
    paintScoreSub();
  }).catch((err) => {
    const hero = seed.name
      ? '<div class="score-sub-card score-sub-hero">'
        + scoreCrestHtml(seed.name, seed.logo)
        + '<h3>' + esc(seed.name) + '</h3></div>'
      : '';
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: hero + scoreSubError(title, null, err),
      bind: (root) => bindSubRetry(root, () => {
        scoreSubStack.pop(); openScoreCountry(id, seed); }),
    };
    paintScoreSub();
  });
}
const SCORE_TABLE_LEAGUES = [
  ['laliga', 'LaLiga'], ['ucl', 'Champions League'], ['epl', 'Premier League'],
  ['seriea', 'Serie A'], ['bundesliga', 'Bundesliga'], ['ligue1', 'Ligue 1'],
  ['isl', 'Indian Super League'],
];
function openScoreTable(league) {
  league = league || 'laliga';
  const title = 'Tables';
  if (!scoreSubOpen || !scoreSubStack.length
      || scoreSubStack[scoreSubStack.length - 1].title !== title) {
    scoreSubShow(title, scoreSubLoading(title), null);
  } else {
    scoreSubStack[scoreSubStack.length - 1] = { title, html: scoreSubLoading(title), bind: null };
    paintScoreSub();
  }
  invoke('get_sofascore_table', { league }).then((res) => {
    const rows = asArray(res && res.rows);
    const chips = SCORE_TABLE_LEAGUES.map(([key, label]) =>
      '<button type="button" class="score-chip' + (key === league ? ' on' : '')
      + '" data-table-league="' + key + '">' + esc(label) + '</button>').join('');
    let html = '<div class="score-sub-card"><h3>'
      + esc((res && res.league) || 'Table') + '</h3>'
      + '<p class="score-detail-note">' + esc((res && res.season) || '') + '</p>'
      + '<div class="score-chips score-table-chips">' + chips + '</div>';
    if (rows.length) {
      html += '<div class="score-table-wrap"><table class="score-table"><thead><tr>'
        + '<th>#</th><th class="team">Team</th><th>P</th><th>W</th><th>D</th>'
        + '<th>L</th><th>GD</th><th>Pts</th></tr></thead><tbody>'
        + rows.map((r) => '<tr data-team-id="' + esc(r.teamId) + '" tabindex="0">'
          + '<td>' + esc(r.position) + '</td>'
          + '<td class="team">' + scoreCrestHtml(r.team, r.logo)
          + '<span>' + esc(r.team) + '</span></td>'
          + '<td>' + esc(r.played) + '</td><td>' + esc(r.wins) + '</td>'
          + '<td>' + esc(r.draws) + '</td><td>' + esc(r.losses) + '</td>'
          + '<td>' + esc(r.gd) + '</td><td><b>' + esc(r.points) + '</b></td></tr>').join('')
        + '</tbody></table></div>';
      if (league === 'ucl') {
        html += '<p class="score-detail-note">League phase table, all 36 teams.</p>';
      }
    } else {
      html += '<p class="score-detail-note">Table not available.</p>';
    }
    html += '</div>';
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html,
      bind: (root) => {
        root.querySelectorAll('[data-table-league]').forEach((el) => {
          el.addEventListener('click', () => openScoreTable(el.getAttribute('data-table-league')));
        });
        bindScoreSubLinks(root);
      },
    };
    paintScoreSub();
  }).catch((err) => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title, null, err),
      bind: (root) => bindSubRetry(root, () => openScoreTable(league)),
    };
    paintScoreSub();
  });
}
if (els.scoreSubBack) {
  els.scoreSubBack.addEventListener('click', () => closeScoreSub());
}
if (els.scoreTablesBtn) {
  els.scoreTablesBtn.addEventListener('click', () => openScoreTable('laliga'));
}
// More: dedicated full page (no date strip / chips — the
// sub-view replaces the list) with Settings-style option
// boxes: Tables, Countries, Competitions, Follows, Alerts.
// List only, no Calendar (Android v1.1.14 mirror); the date
// strip stays the date control.
const scoreMoreIcon = (path) => '<svg viewBox="0 0 24 24" width="22" '
  + 'height="22" fill="none" stroke="currentColor" stroke-width="1.75" '
  + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + path + '</svg>';
function openScoreMore() {
  const boxes = [
    ['tables', 'Tables', 'League standings',
      '<path d="M4 6h16M4 12h16M4 18h16"/>'],
    ['countries', 'Countries', 'Popular countries',
      '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>'],
    ['competitions', 'Competitions', 'Leagues and cups',
      '<path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1"/>'],
    ['follows', 'Follows', 'Teams and players you follow',
      '<path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/>'],
    ['alerts', 'Alerts', 'Match bells and notifications',
      '<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10 20a2 2 0 0 0 4 0"/>'],
  ];
  const html = '<div class="score-sub-card"><h3>More</h3>'
    + '<div class="score-more-grid">'
    + boxes.map(([key, label, sub, icon]) =>
      '<button type="button" class="score-more-box" data-more-action="'
      + key + '"><span class="score-more-ico">' + scoreMoreIcon(icon)
      + '</span><b>' + label + '</b><span>' + sub + '</span></button>').join('')
    + '</div></div>';
  scoreSubShow('More', html, (root) => {
    root.querySelectorAll('[data-more-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-more-action');
        if (action === 'tables') openScoreTable('laliga');
        else if (action === 'countries') openScoreCountries();
        else if (action === 'competitions') openScoreCompetitions();
        else if (action === 'follows') openScoreFollows();
        else if (action === 'alerts') openScoreAlerts();
      });
    });
  });
}
if (els.scoreMoreBtn) {
  els.scoreMoreBtn.addEventListener('click', () => openScoreMore());
}
function openScoreCountries() {
  const html = '<div class="score-sub-card"><h3>Countries</h3>'
    + SCORE_POPULAR_COUNTRIES.map((c) =>
      '<button type="button" class="score-sub-row" data-country-id="'
      + esc(c.id) + '" data-suggest-name="' + esc(c.name)
      + '" data-suggest-logo="' + esc(sofaFlag(c.code)) + '">'
      + scoreCrestHtml(c.name, sofaFlag(c.code))
      + '<span class="score-sub-row-text"><b>' + esc(c.name) + '</b>'
      + '<span>Leagues, matches and teams</span></span></button>').join('')
    + '</div>';
  scoreSubShow('Countries', html, bindScoreSubLinks);
}
const SCORE_POPULAR_COMPETITIONS = [
  [8, 'LaLiga', 'Spain'], [17, 'Premier League', 'England'],
  [7, 'UEFA Champions League', 'Europe'], [23, 'Serie A', 'Italy'],
  [35, 'Bundesliga', 'Germany'], [34, 'Ligue 1', 'France'],
  [1900, 'Indian Super League', 'India'],
];
function openScoreCompetitions() {
  const html = '<div class="score-sub-card"><h3>Competitions</h3>'
    + SCORE_POPULAR_COMPETITIONS.map(([compId, name, country]) => {
      const logo = 'https://img.sofascore.com/api/v1/unique-tournament/'
        + compId + '/image';
      return '<button type="button" class="score-sub-row" data-comp-id="'
        + compId + '" data-suggest-name="' + esc(name)
        + '" data-suggest-logo="' + esc(logo) + '">'
        + scoreCrestHtml(name, logo)
        + '<span class="score-sub-row-text"><b>' + esc(name) + '</b>'
        + '<span>' + esc(country) + '</span></span></button>';
    }).join('')
    + '</div>';
  scoreSubShow('Competitions', html, bindScoreSubLinks);
}
function openScoreFollows() {
  const attrFor = (type) => type === 'team' ? 'data-team-id'
    : type === 'player' ? 'data-player-id'
    : type === 'country' ? 'data-country-id' : 'data-comp-id';
  const html = '<div class="score-sub-card"><h3>Follows</h3>'
    + (scoreFollows.length
      ? scoreFollows.map((f) =>
        '<div class="score-follow-row">'
        + '<button type="button" class="score-sub-row" '
        + attrFor(f.type) + '="' + esc(f.id)
        + '" data-suggest-name="' + esc(f.name)
        + '" data-suggest-logo="' + esc(f.logo || '') + '">'
        + scoreCrestHtml(f.name, f.logo)
        + '<span class="score-sub-row-text"><b>' + esc(f.name) + '</b>'
        + '<span>' + esc(f.type) + '</span></span></button>'
        + '<button type="button" class="score-detail-retry" '
        + 'data-unfollow="' + esc(f.type) + ':' + esc(f.id)
        + '">Unfollow</button></div>').join('')
      : '<p class="score-detail-note">Nothing followed yet. Open a team '
        + 'or player and tap Follow for goal, match-start and lineup '
        + 'alerts.</p>')
    + '</div>';
  scoreSubShow('Follows', html, (root) => {
    bindScoreSubLinks(root);
    root.querySelectorAll('[data-unfollow]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [type, fid] = btn.getAttribute('data-unfollow').split(':');
        const hit = scoreFollows.find((f) =>
          f.type === type && String(f.id) === String(fid));
        if (hit) toggleScoreFollow(type, hit.id, hit.name, hit.logo);
        scoreSubStack.pop();
        openScoreFollows();
      });
    });
  });
}
function openScoreAlerts() {
  const html = '<div class="score-sub-card"><h3>Alerts</h3>'
    + '<p class="score-detail-note">Bell matches and followed teams '
    + 'alert on goals, match start and confirmed lineups (in-app and '
    + 'Windows notifications, gated by the Settings toggle).</p>'
    + (scoreBells.length
      ? scoreBells.map((key) =>
        '<div class="score-follow-row"><span class="score-sub-row-text">'
        + '<b>' + esc(scoreBellLabels[key] || 'Match alert') + '</b>'
        + '<span>Goal, start and lineup alerts on</span></span>'
        + '<button type="button" class="score-detail-retry" '
        + 'data-bell-off="' + esc(key) + '">Turn off</button></div>').join('')
      : '<p class="score-detail-note">No match bells set. Tap the bell '
        + 'on any score row to follow that match.</p>')
    + '</div>';
  scoreSubShow('Alerts', html, (root) => {
    root.querySelectorAll('[data-bell-off]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-bell-off');
        scoreBells = scoreBells.filter((k) => k !== key);
        delete scoreBellLabels[key];
        saveJsonStore(SCORE_BELL_KEY, scoreBells);
        saveJsonStore('vertex.scoreBellLabels', scoreBellLabels);
        scoreSubStack.pop();
        openScoreAlerts();
      });
    });
  });
}
if (els.scoreSearchInput) {
  els.scoreSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeScoreSearch(); return; }
    if (e.key !== 'Enter') return;
    const q = els.scoreSearchInput.value.trim();
    if (q.length >= 2) { hideSuggest(); openScoreSearch(q); }
  });
  els.scoreSearchInput.addEventListener('input', () => {
    syncScoreSearchClear();
    onScoreSearchInput();
  });
  const clearBtn = document.getElementById('scoreSearchClear');
  if (clearBtn) {
    clearBtn.addEventListener('pointerdown', (e) => e.preventDefault());
    clearBtn.addEventListener('click', closeScoreSearch);
  }
  els.scoreSearchInput.addEventListener('focus', syncScoreSearchClear);
  els.scoreSearchInput.addEventListener('blur',
    () => setTimeout(syncScoreSearchClear, 0));
  els.scoreSearchInput.addEventListener('focus', () => {
    if (!els.scoreSearchInput.value.trim()) showPopularSuggest();
    else onScoreSearchInput();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.score-headbar')) hideSuggest();
  });
}
function scoreH2hHtml(h2h, it) {
  if (!h2h) return '';
  const meetings = asArray(h2h.meetings);
  if (h2h.homeWins == null && !meetings.length) return '';
  let html = '<div class="score-h2h"><div class="score-lineups-head">'
    + '<span>Head to head</span></div>';
  if (h2h.homeWins != null) {
    html += '<div class="score-h2h-summary">'
      + '<span><b>' + esc(h2h.homeWins) + '</b><span>' + esc(it.f.t1) + ' wins</span></span>'
      + '<span><b>' + esc(h2h.draws == null ? '–' : h2h.draws) + '</b><span>Draws</span></span>'
      + '<span><b>' + esc(h2h.awayWins == null ? '–' : h2h.awayWins) + '</b><span>'
      + esc(it.f.t2) + ' wins</span></span></div>';
  }
  if (meetings.length) {
    // Streaks from the real meeting list, newest first.
    const results = meetings.map((m) => {
      const f = scoreFields(m);
      const homeIsT1 = normName(f.t1) === normName(it.f.t1);
      const gh = Number(f.s1); const ga = Number(f.s2);
      if (!isFinite(gh) || !isFinite(ga)) return '';
      if (gh === ga) return 'D';
      return (gh > ga) === homeIsT1 ? 'H' : 'A';
    }).filter(Boolean);
    const streak = (code, label) => {
      let n = 0;
      for (const r of results) { if (r === code) n++; else break; }
      return n >= 2 ? label + ' ' + n + ' in a row' : '';
    };
    const unbeaten = (codes, label) => {
      let n = 0;
      for (const r of results) { if (codes.indexOf(r) >= 0) n++; else break; }
      return n >= 3 ? label + ' unbeaten in last ' + n + ' meetings' : '';
    };
    const notes = [
      streak('H', it.f.t1 + ' won'), streak('A', it.f.t2 + ' won'),
      streak('D', 'Drawn'), unbeaten(['H', 'D'], it.f.t1),
      unbeaten(['A', 'D'], it.f.t2),
    ].filter(Boolean);
    if (notes.length) {
      html += '<div class="score-h2h-streaks">' + notes.map((n) =>
        '<span class="score-form-badge streak">' + esc(n) + '</span>').join('')
        + '</div>';
    }
    html += '<div class="score-h2h-list">'
      + groupedSubMatchHtml(meetings) + '</div>';
  } else {
    html += '<p class="score-detail-note">Previous meetings not available.</p>';
  }
  return html + '</section>';
}
function scoreRow(it, grouped) {
  const f = it.f;
  const row = document.createElement('div');
  row.className = 'score-row';
  row.innerHTML = scoreScheduleRowHtml(it, grouped)
    + '<span class="score-meta"></span>';
  const item = document.createElement('div');
  item.className = 'score-item';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'score-detail-toggle';
  toggle.setAttribute('aria-label', 'Match detail: ' + f.t1 + ' vs ' + f.t2);
  toggle.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" '
    + 'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" '
    + 'stroke-linejoin="round"><path d="m9.5 5.5 7 6.5-7 6.5"/></svg>';
  // Bell on upcoming matches only (round23 detail).
  if (it.cls.kind === 'ns') {
    row.querySelector('.score-meta').appendChild(bellBtn(it.m, f));
  }
  row.querySelector('.score-meta').appendChild(toggle);
  bindScorePrefetch(row, () => prefetchScoreDetail(it));
  row.addEventListener('click', () => openScoreMatch(it));
  item.appendChild(row);
  return item;
}
function scoresStatusLine() {
  const total = (state.scoresData || []).length;
  const shown = state.scoresShownCount;
  const n = (state.scoreFilter !== 'all' && shown != null && shown !== total)
    ? shown + ' of ' + total : total;
  const origin = {
    sofascore: 'Sofascore', livescore: 'Livescore', espn: 'ESPN',
    'sofascore-cache': 'cached Sofascore',
    'livescore-cache': 'cached Livescore',
    'espn-cache': 'cached ESPN',
  }[state.scoresSource] || '';
  const when = state.scoreDateOffset === 0 ? ''
    : ' · ' + new Date(scoresDateKey(state.scoreDateOffset)
        .replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'))
        .toLocaleDateString([], { day: 'numeric', month: 'short' });
  return n + ' score' + (total === 1 ? '' : 's')
    + (origin ? ' · ' + origin : '') + when
    + (state.scoresDiag ? ' · ' + state.scoresDiag : '')
    + (MOCK ? ' · demo data (no desktop shell)' : '');
}
// Manual Sofascore retry (Android v1.1.14 mirror): when the
// challenge breaker is cooling down, a Retry now button clears
// it once instead of waiting. Guarded both sides (2 min).
let sofaRetryLastAt = 0;
function paintScoreStatus() {
  if (els.scoreStatus) els.scoreStatus.textContent = scoresStatusLine();
  if (els.scoreRetryNow) {
    const blocked = /challenge|cooling down/i
      .test(String(state.scoresDiag || ''));
    els.scoreRetryNow.classList.toggle('hidden', !blocked);
  }
}
async function retrySofascoreNow() {
  const btn = els.scoreRetryNow;
  const wait = 120000 - (Date.now() - sofaRetryLastAt);
  if (wait > 0) return;
  sofaRetryLastAt = Date.now();
  if (btn) { btn.disabled = true; btn.textContent = 'Retrying…'; }
  try {
    await invoke('reset_sofascore_breaker', {}).catch(() => {});
    state.scoresDiag = '';
    // Keep caches: retry probes live only, never re-bursts.
    state.scoresLoadedAt = 0;
    await loadScores(true);
  } finally {
    if (btn) {
      btn.textContent = 'Retry now';
      setTimeout(() => { btn.disabled = false; }, 120000);
    }
  }
}
// Per-date frontend cache: switching dates paints the cached
// rows instantly, then refreshes behind them.
const scoreDateCache = new Map(); // dateKey -> {data, source, at}
const cricketCache = new Map(); // dateKey -> {rows, partial, at}
let lastScoresOffset = null;
function cricketWanted() {
  return state.scoreFilter === 'cricket' || state.scoreFilter === 'all'
    || state.scoreFilter === 'live';
}
function cricketFresh(dateKey) {
  const hit = cricketCache.get(dateKey);
  return hit && Date.now() - hit.at < 30 * 60000 ? hit : null;
}
let cricketStaggerTimer = null;
function staggerCricket() {
  // Cricket 20 s behind football on All/Live: both bursts together
  // helped trip Sofascore's 403 challenge.
  if (cricketStaggerTimer) return;
  cricketStaggerTimer = setTimeout(() => {
    cricketStaggerTimer = null;
    if (state.tab === 'scores' && cricketWanted()) ensureCricket(false);
  }, 20000);
}
function mergeCricket(data, dateKey) {
  const hit = cricketCache.get(dateKey);
  const football = (data || []).filter((e) => e.sport !== 'cricket');
  if (!hit) return football;
  return football.concat(hit.rows.map((m) => ({ sport: 'cricket', m })));
}
// Cricket loads lazily (chip / All / Live) and caches five
// minutes, so the 45 s football poll never refetches its six
// paced categories. Failure is an honest empty cricket list,
// football rows stay.
async function ensureCricket(force) {
  const offset = state.scoreDateOffset;
  const dateKey = scoresDateKey(offset);
  if (!force && cricketFresh(dateKey)) {
    const before = (state.scoresData || []).length;
    state.scoresData = mergeCricket(state.scoresData, dateKey);
    if (state.scoresData.length !== before) {
      if (before) renderQuiet(els.scoreList, renderScores);
      else renderScores();
    }
    return;
  }
  if (state.cricketLoading) return;
  state.cricketLoading = true;
  if (state.scoreFilter === 'cricket') renderScores();
  try {
    const res = await invoke('get_sofascore_cricket', { date: dateKey });
    cricketCache.set(dateKey, {
      rows: asArray(res && res.rows),
      partial: !!(res && res.partial), at: Date.now(),
    });
  } catch {
    cricketCache.set(dateKey, { rows: [], partial: true, at: Date.now() });
  } finally {
    state.cricketLoading = false;
  }
  if (offset !== state.scoreDateOffset) return;
  state.scoresData = mergeCricket(state.scoresData, dateKey);
  const hit = scoreDateCache.get(dateKey);
  if (hit) hit.data = state.scoresData;
  state.dataVersion.scores++;
  // Cricket lands behind football rows already on screen: quiet
  // swap, no animation / scroll jump (flicker report).
  if ((state.scoresData || []).some((e) => e.sport === 'football')) {
    renderQuiet(els.scoreList, renderScores);
  } else renderScores();
  paintScoreStatus();
}
async function loadScores(force, entering) {
  checkScoresDayRollover(entering);
  syncScoreControls();
  const offset = state.scoreDateOffset;
  const dateKey = scoresDateKey(offset);
  // Instant paint from the per-date cache on a date switch,
  // then the refresh below replaces it.
  const dateHit = scoreDateCache.get(dateKey);
  if (dateHit && lastScoresOffset !== offset) {
    state.scoresData = dateHit.data;
    state.scoresSource = dateHit.source;
    state.scoresLoadedAt = dateHit.at;
    payloadSig.scores = scoresSignature(
      state.scoresData, state.scoresSource, offset);
    renderScores();
    paintScoreStatus();
  }
  lastScoresOffset = offset;
  if (!force && state.scoresData
      && Date.now() - state.scoresLoadedAt < 55000) {
    if (dirtyRender.scores || renderedKey.scores !== scoresRenderKey()) {
      dirtyRender.scores = false;
      renderScores();
    }
    if (state.scoreFilter === 'cricket' && !cricketFresh(dateKey)) ensureCricket(false);
    else if (cricketWanted() && !cricketFresh(dateKey)) staggerCricket();
    return;
  }
  const dayKey = state.scoresDayKey;
  const flightKey = 'scores:' + offset;
  if (loadInFlight[flightKey]) return loadInFlight[flightKey];
  let paintedFromCache = !!(dateHit && dateHit.data.length)
    || !!(state.scoresData && state.scoresData.length
      && state.scoresLoadedAt > 0 && offset === 0);
  const cached = !!(dateHit && dateHit.data.length)
    || !!(state.scoresData && state.scoresData.length
      && state.scoresLoadedAt > 0 && offset === 0);
  if (cached && (dirtyRender.scores || renderedKey.scores !== scoresRenderKey())) {
    // Stale-but-cached: paint now, fresh chain behind.
    dirtyRender.scores = false;
    renderQuiet(els.scoreList, renderScores);
  }
  if (!cached) {
    if (!dateHit) state.scoresData = [];
    showSkeletons(els.scoreLoading, 6, 'skel-row', 'scores');
    els.scoreStatus.textContent = 'Loading scores…';
  }
  els.scoreError.classList.add('hidden');
  const scoreRows = (list) => {
    if (!Array.isArray(list)) throw new Error('empty');
    return list.map((m) => ({ sport: 'football', m }));
  };
  // One fallback step: a miss, an error, or an empty list all
  // fall through to the next source in the chain.
  const tryScores = async (cmd, args) => {
    const rows = scoreRows(await invoke(cmd, args));
    if (!rows.length) throw new Error('empty');
    return rows;
  };
  const run = (async () => {
    let football = [];
    let source = '';
    // Fallback chain (2026-12-23: Sofascore 403 challenge +
    // ESPN ~0 events on a Christmas-break day emptied the page
    // because cached Sofascore was never asked and there was
    // no third fresh source). Today: every fresh source first
    // (allowCache true: Rust cache paints instantly, fresh behind),
    // then each source's last-good cache in the same order.
    // Other dates: fresh with cache allowed in Rust; a total
    // miss is an honest empty state on the selected date, no
    // bounce to today.
    const chain = offset === 0 ? [
      ['get_sofascore_scores',
        { date: scoresDateKey(0), allowCache: true }, 'sofascore'],
      ['get_livescore_scores',
        { date: scoresDateKey(0), allowCache: true }, 'livescore'],
      ['get_espn_scores',
        { date: scoresDateKey(0), allowCache: true }, 'espn'],
      ['get_sofascore_scores_cached',
        { date: scoresDateKey(0) }, 'sofascore-cache'],
      ['get_livescore_scores_cached',
        { date: scoresDateKey(0) }, 'livescore-cache'],
      ['get_espn_scores_cached',
        { date: scoresDateKey(0) }, 'espn-cache'],
    ] : [
      ['get_sofascore_scores',
        { date: scoresDateKey(offset), allowCache: true }, 'sofascore'],
      ['get_livescore_scores',
        { date: scoresDateKey(offset), allowCache: true }, 'livescore'],
      ['get_espn_scores',
        { date: scoresDateKey(offset), allowCache: true }, 'espn'],
    ];
    // Cache-first paint (round26, PC slow-load report): today
    // used to sit on skeletons for the whole paced fresh fetch
    // (21 categories x 400 ms) even with a 6 h disk cache on
    // hand. Paint the last-good cache instantly, then the
    // fresh chain below replaces it when it lands. Same number
    // of Sofascore requests — the cache read is local disk, so
    // no extra burst / 403 risk. scoresLoadedAt is NOT stamped,
    // so the fresh fetch is still due immediately.
    if (offset === 0 && !cached) {
      try {
        const hitRows = scoreRows(await invoke(
          'get_sofascore_scores_cached', { date: scoresDateKey(0) }));
        if (hitRows.length
            && offset === state.scoreDateOffset
            && dayKey === state.scoresDayKey) {
          state.scoresData = mergeCricket(hitRows, dateKey);
          state.scoresSource = 'sofascore-cache';
          scoreDateCache.set(dateKey, {
            data: state.scoresData, source: state.scoresSource,
            at: Date.now(),
          });
          els.scoreLoading.classList.add('hidden');
          paintedFromCache = true;
          // Stamp the signature of what is on screen: identical
          // fresh data then skips the repaint entirely.
          payloadSig.scores = scoresSignature(
            state.scoresData, state.scoresSource, offset);
          // Render even while another tab is showing: entering
          // Scores during the fresh fetch must find rows, not
          // skeletons (the in-flight load will not re-render).
          renderScores();
          paintScoreStatus();
        }
      } catch { /* no cache yet: skeletons stay, chain decides */ }
    }
    for (const [cmd, args, label] of chain) {
      try {
        football = await tryScores(cmd, args);
        source = label;
        if (label === 'sofascore') state.scoresDiag = '';
        break;
      } catch (err) {
        football = [];
        if (label === 'sofascore') {
          const msg = String((err && err.message) || err || '');
          state.scoresDiag = /challenge|cooling down/i.test(msg)
            ? 'Sofascore ' + msg.replace(/^Sofascore( request failed:)?\s+/i, '').replace(/^Sofascore\s+/i, '')
            : '';
        }
      }
    }
    // Cricket rides along when the chip wants it; its own
    // five-minute cache keeps polls cheap.
    if (state.scoreFilter === 'cricket' && !cricketFresh(dateKey)) {
      try {
        const res = await invoke('get_sofascore_cricket', { date: dateKey });
        cricketCache.set(dateKey, {
          rows: asArray(res && res.rows),
          partial: !!(res && res.partial), at: Date.now(),
        });
      } catch {
        cricketCache.set(dateKey, { rows: [], partial: true, at: Date.now() });
      }
    }
    if (cricketWanted() && state.scoreFilter !== 'cricket'
        && !cricketFresh(dateKey)) staggerCricket();
    const data = mergeCricket(football, dateKey);
    // A date change (or day rollover) mid-load owns the page
    // now; discard.
    if (offset !== state.scoreDateOffset || dayKey !== state.scoresDayKey) return;
    // Source label follows the rows actually shown: an empty
    // today refresh keeps last-good rows and their label; an
    // empty other date clears it with the rows.
    if (data.length) state.scoresSource = source;
    else if (offset !== 0) state.scoresSource = '';
    els.scoreLoading.classList.add('hidden');
    // Last-good: an empty today refresh never blanks the page;
    // an empty other date is honest, so it replaces the data
    // instead of showing today's rows under that date.
    if (data.length || !state.scoresData || offset !== 0) {
      state.scoresData = data;
    }
    if (state.scoresData.length || offset !== 0) {
      scoreDateCache.set(dateKey, {
        data: state.scoresData, source: state.scoresSource, at: Date.now(),
      });
    }
    // Single error state: flag before renderScores so the
    // quiet-empty never paints under the error card. Last-good
    // rows on screen (data empty, scoresData kept) clear it.
    state.scoresLoadFailed = offset === 0 && !state.scoresData.length;
    const sig = scoresSignature(state.scoresData, state.scoresSource, offset);
    const changed = sig !== payloadSig.scores;
    if (changed) {
      payloadSig.scores = sig;
      state.dataVersion.scores++;
    }
    state.scoresLoadedAt = Date.now();
    if (changed || dirtyRender.scores) {
      if (state.tab !== 'scores') {
        dirtyRender.scores = true;
      } else {
        dirtyRender.scores = false;
        if ((cached || paintedFromCache) && data.length) {
          renderQuiet(els.scoreList, renderScores);
        }
        else renderScores();
      }
    }
    if (state.scoresData.length) feedOk('scoreError');
    paintScoreStatus();
    refreshScoreMatch(); // live header/detail while page open
    checkScoreNotifications();
    // No +-1 day prefetch: it cost extra Sofascore requests per
    // cycle and helped trip the 403 block (Android v1.1.14).
    if (!state.scoresData.length && offset === 0) {
      feedError(els.scoreError, 'Could not load scores',
        new Error('The scores feed did not answer.'),
        () => loadScores(true), 'btnRetryScores');
    }
  })();
  loadInFlight[flightKey] = run;
  try { await run; } finally {
    if (loadInFlight[flightKey] === run) delete loadInFlight[flightKey];
  }
}
// Poll live scores every ~55 s while the Scores page is visible
// (2026-12-28: 180 s made minute/FT look frozen; live endpoint
// is one paced request, scheduled rows stay cached).
setInterval(() => {
  if (state.tab !== 'scores' || document.hidden || isFullOpen()) return;
  if (Date.now() - state.scoresLoadedAt >= 55000) loadScores(true);
}, 15000);

// --- IPTV (v0.3.3) ------------------------------------------------------------
// The user's own M3U / Xtream Codes playlists. Playlists persist in
// the Rust app-data file (vertex_iptv.json) and survive restarts;
// channels are fetched fresh on open/refresh and live only in Rust
// memory. Playback reuses the existing player (playStreams) —
// resolve goes through iptv_resolve_channel, which registers a
// loopback proxy session exactly like resolve_channel. Passwords are
// never logged here: the form value is passed straight to the invoke
// and never stored in state or localStorage.

function fmtDateTime(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function showIptvSub(which) {
  state.iptv.sub = which;
  if (which !== 'browse') cancelProgressive('iptv');
  els.iptvList.classList.toggle('hidden', which !== 'list');
  els.iptvFormM3u.classList.toggle('hidden', which !== 'm3u');
  els.iptvFormXtream.classList.toggle('hidden', which !== 'xtream');
  els.iptvBrowse.classList.toggle('hidden', which !== 'browse');
  if (els.iptvCustomForm) els.iptvCustomForm.classList.toggle('hidden', which !== 'customForm');
  if (els.iptvCustomBrowse) els.iptvCustomBrowse.classList.toggle('hidden', which !== 'customBrowse');
}

function iptvExpiryLine(pl) {
  const updated = pl.updated_at ? fmtDateTime(pl.updated_at) : '';
  const parts = [];
  if (updated) parts.push('Updated: ' + updated);
  if (pl.expires_at) parts.push('expires: ' + fmtDateTime(pl.expires_at));
  else if (pl.kind === 'xtream') parts.push('no expiry reported');
  return parts.join(', ');
}

function iptvStatusLine() {
  const n = state.iptv.playlists.length;
  const c = customPlaylists().length;
  const parts = [];
  if (n) parts.push(`${n} playlist${n === 1 ? '' : 's'}`);
  if (c) parts.push(`${c} custom playlist${c === 1 ? '' : 's'}`);
  return parts.length
    ? parts.join(' · ') + (MOCK ? ' · demo data (no desktop shell)' : '')
    : 'No playlists yet.';
}

// Stale-while-revalidate, like Home: a known playlist list paints
// instantly and the invoke (stored list only — Rust refreshes due
// playlists in the background and emits iptv:playlists-updated)
// updates it behind the paint. "Loading playlists…" shows only on
// the very first open, when there is nothing cached to paint. The
// sequence token keeps a slow earlier load from overwriting a
// newer one (form save / back-button reloads).
let iptvListLoadSeq = 0;
async function loadIptvPlaylists() {
  const seq = ++iptvListLoadSeq;
  els.iptvError.classList.add('hidden');
  if (state.loaded.iptv) {
    renderIptvList();
    els.iptvStatus.textContent = iptvStatusLine();
  } else {
    els.iptvStatus.textContent = 'Loading playlists…';
  }
  try {
    const list = await invoke('iptv_list_playlists');
    if (seq !== iptvListLoadSeq) return;
    state.iptv.playlists = Array.isArray(list) ? list : [];
    state.loaded.iptv = true;
    state.iptvLoadFailed = false;
    feedOk('iptvError');
    // Only repaint the list surface; a background revalidate must
    // not yank a browse/form the user already opened.
    if (state.tab === 'iptv' && state.iptv.sub === 'list') renderIptvList();
    els.iptvStatus.textContent = iptvStatusLine();
  } catch (e) {
    if (seq !== iptvListLoadSeq) return;
    if (state.loaded.iptv) return; // cached list stays; refresh retries later
    state.iptvLoadFailed = true;
    feedError(els.iptvError, 'Could not load playlists', e,
      () => loadIptvPlaylists(), 'btnRetryIptv');
    els.iptvStatus.textContent = 'Playlists failed to load.';
    renderCustomList(); // custom playlists are local; they still work
  }
}

// Restore rows for missing sports presets. Rust owns the preset
// list (iptv_missing_presets, matched by normalised URL), so this
// only renders what Rust reports missing — one row per preset, same
// card surface as a playlist row. Deleting a preset is never
// auto-undone; these rows are the manual way back. The token guards
// against a stale async render overwriting a newer list.
let presetRestoreToken = 0;
async function renderPresetRestore() {
  const token = ++presetRestoreToken;
  let missing = [];
  try {
    missing = await invoke('iptv_missing_presets');
  } catch (_) {
    missing = [];
  }
  if (token !== presetRestoreToken) return;
  els.iptvRestore.innerHTML = '';
  (Array.isArray(missing) ? missing : []).forEach((preset) => {
    const row = document.createElement('div');
    row.className = 'iptv-restore';
    row.innerHTML = `
      <span class="iptv-restore-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 2.64-6.36L3 8"/><path d="M3 3v5h5"/></svg></span>
      <span class="iptv-row-main">
        <span class="iptv-row-name">${esc(preset.title)}</span>
        <span class="iptv-row-sub">${esc(preset.description)}</span>
      </span>
      <button class="btn primary iptv-row-btn" type="button">Restore ${esc(preset.title)}</button>`;
    const btn = row.querySelector('button');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Restoring…';
      try {
        // Rust re-adds the preset (daily, on) and refreshes it
        // before returning, so the channel count is already filled.
        // Idempotent — an existing copy is returned, not duplicated.
        const restored = await invoke('iptv_restore_preset', { key: preset.key });
        if (!state.iptv.playlists.some((pl) => pl.id === restored.id)) {
          state.iptv.playlists.unshift(restored);
        }
        renderIptvList();
        els.iptvStatus.textContent = iptvStatusLine();
        toast(restored.count
          ? `${preset.title} restored — ${restored.count} channels.`
          : `${preset.title} restored. Its channels load on the next refresh.`);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'Restore ' + preset.title;
        toast(`Could not restore ${preset.title}: ` + (e && e.message ? e.message : e));
      }
    });
    els.iptvRestore.appendChild(row);
  });
}

function renderIptvList() {
  const list = state.iptv.playlists;
  renderCustomList();
  // Restore rows for missing sports presets (rendered from Rust's
  // preset list; matched by normalised URL there, so a renamed copy
  // counts as present and is never duplicated).
  renderPresetRestore();
  els.iptvListBody.innerHTML = '';
  const frag = document.createDocumentFragment();
  list.forEach((pl) => {
    const row = document.createElement('div');
    row.className = 'iptv-row';
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    const expired = pl.status === 'expired';
    const inactive = pl.status === 'inactive';
    row.innerHTML = `
      <span class="iptv-row-main">
        <span class="iptv-row-name">${esc(pl.title)}
          ${pl.kind === 'xtream' ? '<span class="badge">Xtream</span>' : '<span class="badge">M3U</span>'}
          ${expired ? '<span class="iptv-badge-exp">Expired</span>' : ''}
          ${inactive ? '<span class="iptv-badge-exp">Inactive</span>' : ''}
          ${pl.enabled ? '' : '<span class="iptv-badge-off">Off</span>'}
        </span>
        <span class="iptv-row-sub">${esc(pl.url || 'File import')}</span>
        <span class="iptv-row-sub">${esc(iptvExpiryLine(pl))}${pl.count ? ` · ${pl.count} channel${pl.count === 1 ? '' : 's'}` : ''}${pl.movie_count ? ` · ${pl.movie_count} movies` : ''}${pl.series_count ? ` · ${pl.series_count} series` : ''}</span>
      </span>
      <span class="iptv-row-btns">
      <button class="btn iptv-row-btn iptv-edit-btn" type="button" data-iptv-edit="${esc(pl.id)}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>Edit</button>
      <button class="btn iptv-row-btn" type="button" data-iptv-refresh="${esc(pl.id)}">Refresh</button>
      <button class="btn iptv-row-btn" type="button" data-iptv-delete="${esc(pl.id)}">Delete</button>
      </span>`;
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-iptv-edit], [data-iptv-refresh], [data-iptv-delete]')) return;
      openIptvBrowse(pl.id);
    });
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.target.closest('button, input, label')) openIptvBrowse(pl.id);
    });
    row.querySelector('[data-iptv-edit]').addEventListener('click', (e) => {
      e.stopPropagation();
      openIptvEdit(pl);
    });
    row.querySelector('[data-iptv-refresh]').addEventListener('click', async (e) => {
      e.stopPropagation();
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Refreshing…';
      try {
        const updated = await invoke('iptv_refresh_playlist', { id: pl.id });
        Object.assign(pl, updated);
        renderIptvList();
        toast(pl.stale ? `Refresh failed — showing last loaded ${pl.count} channels.` : `Refreshed — ${pl.count} channels.`);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Refresh';
        toast('Refresh failed: ' + (err && err.message ? err.message : err));
      }
    });
    const delBtn = row.querySelector('[data-iptv-delete]');
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      // Two-step delete: first click arms, second confirms.
      if (!delBtn.dataset.armed) {
        delBtn.dataset.armed = '1';
        delBtn.textContent = 'Confirm delete?';
        setTimeout(() => { delete delBtn.dataset.armed; delBtn.textContent = 'Delete'; }, 4000);
        return;
      }
      try {
        await invoke('iptv_delete_playlist', { id: pl.id });
        state.iptv.playlists = state.iptv.playlists.filter((p) => p.id !== pl.id);
        renderIptvList();
        els.iptvStatus.textContent = iptvStatusLine();
        toast('Playlist deleted.');
      } catch (err) {
        toast('Delete failed: ' + (err && err.message ? err.message : err));
      }
    });
    frag.appendChild(row);
  });
  els.iptvListBody.appendChild(frag);
}

// Opening a playlist is a place: push a browse entry carrying the
// playlist id + fresh browse ui. Back/Forward restore through
// ensureIptvBrowse, which reuses the cached browse data when the
// playlist still matches (exact scroll/ui) and only fetches when it
// does not — guarded by the nav sequence token against races.
function openIptvBrowse(id) {
  const entry = viewEntry('iptv', 'browse');
  entry.ui = {
    kind: 'live', query: '', openGroup: null, openSeries: null,
    editing: null, playlistId: id,
  };
  pushNav(entry);
}

function ensureIptvBrowse(entry, seq) {
  const ui = (entry && entry.ui) || snapshotUi('iptv');
  const playlistId = ui.playlistId
    || (state.iptv.browse && state.iptv.browse.playlist.id);
  if (!playlistId) {
    showIptvSub('list');
    if (!state.loaded.iptv) loadIptvPlaylists();
    else renderIptvList();
    return;
  }
  const fresh = !!(entry && entry._fresh);
  if (entry) entry._fresh = false;
  if (state.iptv.browse && state.iptv.browse.playlist.id === playlistId) {
    // Instant cached paint (fresh row click and Back/Forward
    // alike): apply the place's ui, paint what we have, then
    // revalidate behind it — no "Loading channels…" over a list
    // we already know. Back/Forward keep their exact ui/scroll;
    // a fresh open resets to the entry's ui as before.
    if (fresh) {
      state.iptv.kind = ui.kind || 'live';
      state.iptv.query = ui.query || '';
      setPageSearchValue(els.iptvSearch, els.iptvSearchClear, state.iptv.query);
      state.iptv.openGroup = ui.openGroup || null;
      state.iptv.openSeries = ui.openSeries || null;
      state.iptv.episodes = {};
      state.iptv.epg = {};
      state.iptv.limits = {};
    }
    showIptvSub('browse');
    renderIptvBrowse();
    // Scroll restore stays with applyNav (entry.scroll), as on the
    // old cached Back/Forward path.
    refreshIptvBrowseBehind(playlistId, seq);
    return;
  }
  loadIptvBrowseData(playlistId, ui, seq, entry, fresh);
}

// Silent browse revalidate behind the cached paint. Rust returns
// its cached catalog instantly and refreshes a stale one in the
// background (iptv:playlists-updated then triggers another pass),
// so this is cheap; it only repaints when the data actually moved
// (counts/updated time/total), preserving the user's current
// kind/query/group and scroll position.
let iptvBrowseRefreshSeq = 0;
async function refreshIptvBrowseBehind(id, seq) {
  const mySeq = ++iptvBrowseRefreshSeq;
  try {
    const data = await invoke('iptv_browse', { id });
    if (mySeq !== iptvBrowseRefreshSeq) return;
    if (seq != null && seq !== navSeq) return; // navigated away
    if (state.tab !== 'iptv' || state.iptv.sub !== 'browse') return;
    if (!state.iptv.browse || state.iptv.browse.playlist.id !== id) return;
    const before = state.iptv.browse;
    const moved = !data || !data.playlist
      || data.total !== before.total
      || (data.channels || []).length !== (before.channels || []).length
      || (data.movies || []).length !== (before.movies || []).length
      || (data.series || []).length !== (before.series || []).length
      || data.playlist.updated_at !== before.playlist.updated_at
      || data.playlist.count !== before.playlist.count;
    state.iptv.browse = data;
    if (moved) iptvBrowseDataVersion++;
    if (moved) {
      const scroller = els.mainScroll;
      const top = scroller ? scroller.scrollTop : 0;
      renderIptvBrowse();
      if (scroller) scroller.scrollTop = top;
    }
  } catch { /* cached paint stays; next open retries */ }
}

async function loadIptvBrowseData(id, ui, seq, entry, fresh) {
  els.iptvBrowseError.classList.add('hidden');
  // Cold open (nothing cached for this playlist): the title is
  // already known from the list, so paint it instantly; only the
  // channel grid waits on this playlist's own fetch.
  const known = state.iptv.playlists.find((pl) => String(pl.id) === String(id));
  if (known) els.iptvBrowseTitle.textContent = known.title;
  els.iptvBrowseStatus.textContent = 'Loading channels…';
  if (!state.iptv.browse || state.iptv.browse.playlist.id !== id) {
    showSkeletons(els.iptvBrowseBody, 12, 'skel-card', 'iptv');
  }
  showIptvSub('browse');
  try {
    const data = await invoke('iptv_browse', { id });
    state.iptv.browse = data;
    iptvBrowseDataVersion++;
    if (seq != null && seq !== navSeq) return; // navigated away mid-load
    state.iptv.kind = ui.kind || 'live';
    state.iptv.query = ui.query || '';
    setPageSearchValue(els.iptvSearch, els.iptvSearchClear, state.iptv.query);
    state.iptv.openGroup = ui.openGroup || null;
    state.iptv.openSeries = ui.openSeries || null;
    if (fresh) {
      state.iptv.episodes = {};
      state.iptv.epg = {};
    }
    state.iptv.limits = {};
    renderIptvBrowse();
    if (entry) restoreScroll(entry, seq);
  } catch (e) {
    if (seq != null && seq !== navSeq) return;
    feedError(els.iptvBrowseError, 'Could not open playlist', e,
      () => loadIptvBrowseData(id, ui, seq, entry, fresh), 'btnRetryIptvBrowse');
    els.iptvBrowseStatus.textContent = '';
  }
}

// In-page IPTV back/cancel: route through history when the previous
// place is the playlist list, so Back/Forward stay coherent;
// otherwise push the list as a new place.
function iptvGoList() {
  const prev = navStack[navIdx - 1];
  if (prev && prev.kind === 'view' && prev.tab === 'iptv' && (prev.sub || 'list') === 'list') {
    goBack();
    return;
  }
  pushNav(viewEntry('iptv', 'list'));
}
// After a form save the form place is done: drop it from history
// instead of leaving Back pointing at a stale edit form.
function iptvFinishForm() {
  const prev = navStack[navIdx - 1];
  const cur = navStack[navIdx];
  if (prev && prev.kind === 'view' && prev.tab === 'iptv' && (prev.sub || 'list') === 'list'
      && cur && cur.kind === 'view' && cur.tab === 'iptv') {
    navStack.splice(navIdx, 1);
    navIdx--;
    applyNav(navStack[navIdx], 'back');
  } else if (cur && cur.kind === 'view' && cur.tab === 'iptv') {
    const list = viewEntry('iptv', 'list');
    navStack[navIdx] = list;
    applyNav(list, 'push');
  } else {
    pushNav(viewEntry('iptv', 'list'));
  }
  loadIptvPlaylists();
}

function iptvNowNext(progs) {
  if (!Array.isArray(progs) || !progs.length) return '';
  const now = Math.floor(Date.now() / 1000);
  const cur = progs.find((p) => p.start_timestamp <= now && now < p.end_timestamp);
  const next = progs.find((p) => p.start_timestamp > now);
  const parts = [];
  if (cur) parts.push('Now: ' + cur.title);
  if (next) parts.push('Next: ' + next.title);
  return parts.join(' · ');
}

function iptvChannelCard(ch, kind, playlistTitle, playlistId, zapCtx, snap) {
  const card = document.createElement('button');
  card.type = 'button';
  const live = kind === 'live';
  card.className = 'card card-b' + (live ? ' has-epg' : '')
    + (live && cardOfflineFor('iptv', playlistId, ch.id) ? ' is-offline' : '');
  const letter = esc((ch.name || '?').trim().charAt(0).toUpperCase());
  const logo = ch.logo
    ? `<img class="logo" src="${esc(ch.logo)}" alt="" width="46" height="46" loading="lazy" decoding="async" onerror="this.outerHTML='<span class=&quot;logo logo-fallback&quot;>${letter}</span>'">`
    : `<span class="logo logo-fallback">${letter}</span>`;
  const sub = ch.group || (live ? 'Live channel' : kind === 'movie' ? 'Movie' : 'Series');
  const fav = live && (snap && snap.favKeys !== undefined
    ? !!(snap.favKeys && snap.favKeys.has(iptvFavKey(playlistId, ch.id)))
    : isIptvFav(playlistId, ch.id));
  // Design B, same geometry as VertexTV channel cards: kebab top-right,
  // Play pill bottom-left, latency badge in its fixed slot
  // bottom-right (live only; movies/series keep the empty slot so
  // every card foot aligns). EPG now/next keeps its reserved line.
  card.innerHTML = `
    <span class="card-top">${logo}<span class="card-main">
      <span class="card-name-row"><span class="name">${esc(ch.name)}</span>${live ? favMarkHtml(fav, 'data-iptv-fav-mark', iptvFavKey(playlistId, ch.id)) : ''}</span>
      <span class="card-sub"><span class="card-sub-main">${esc(sub)}</span></span>
      ${live ? `<span class="iptv-epg" id="epg-${esc(ch.id)}"></span>` : ''}
    </span><span class="card-kebab-slot"></span></span>
    <span class="card-foot"><span class="play-pill">${PLAY_SVG} Play</span><span class="badge-slot">${live ? latBadgeHtml('iptv', playlistId, ch.id, { inline: true }) : ''}</span></span>`;
  if (live) {
    // Favourite / custom snapshots stay current. With a grid
    // snapshot, non-members skip in O(1) and an empty index skips
    // the refresh entirely.
    if (fav) refreshIptvFavSnapshot(ch, playlistId, playlistTitle);
    refreshCustomFromIptv(ch, playlistId, playlistTitle,
      snap ? snap.customKeys : undefined);
  }
  const kebabSlot = card.querySelector('.card-kebab-slot');
  if (kebabSlot) {
    kebabSlot.appendChild(kebabButton(ch.name, () => {
      const items = [];
      if (live) {
        items.push({ label: 'Add to playlist', icon: LIST_PLUS_SVG,
          onSelect: () => openAddToPlaylistPicker(
            customEntryForIptv(ch, playlistId, playlistTitle)) });
      }
      items.push({ label: 'Add to multi-view', icon: MV_SVG,
        onSelect: () => addToMultiView({
          title: ch.name || 'Channel',
          sub: playlistTitle + (ch.group ? ' · ' + ch.group : ''),
          key: 'iptv:' + playlistId + ':' + ch.id,
          servers: [{
            label: ch.name || 'Stream', available: true,
            resolve: () => invoke('iptv_resolve_channel', { playlistId, itemId: ch.id, kind }),
          }],
          serverIndex: 0,
          isLive: live,
          resolve: () => invoke('iptv_resolve_channel', { playlistId, itemId: ch.id, kind }),
        }) });
      if (live) {
        const on = isIptvFav(playlistId, ch.id);
        items.push({ label: on ? 'Unfavourite' : 'Favourite', icon: starSvg(on, 17),
          onSelect: () => toggleIptvFav(ch, playlistId, playlistTitle) });
        if (hasArchive(ch)) {
          const days = archiveDaysOf(ch);
          items.push({
            label: days ? `Catch-up (${days} day${days === 1 ? '' : 's'})` : 'Catch-up',
            icon: HISTORY_SVG,
            onSelect: () => openCatchup(ch, playlistId, playlistTitle),
          });
        }
      }
      return items;
    }));
  }
  card.addEventListener('click', () => playIptvItem(ch, kind, playlistTitle, playlistId, zapCtx));
  bindHoverPrefetch(card, () => { prefetchIptvResolve(playlistId, ch.id, kind).catch(() => {}); });
  return card;
}

const iptvResolveCache = {};
function prefetchIptvResolve(pid, itemId, kind) {
  const key = pid + ':' + kind + ':' + itemId;
  const hit = iptvResolveCache[key];
  if (hit && Date.now() - hit.at < 60000) return hit.promise;
  const promise = invoke('iptv_resolve_channel', { playlistId: pid, itemId, kind })
    .catch((e) => { delete iptvResolveCache[key]; throw e; });
  iptvResolveCache[key] = { at: Date.now(), promise };
  return promise;
}
function iptvPlayDescriptor(item, kind, playlistTitle, playlistId) {
  const isLive = kind === 'live';
  const sub = playlistTitle + (item.group ? ' · ' + item.group : '');
  // playlistId is captured by value: Forward re-opening this entry
  // after browsing another playlist must resolve against THIS
  // playlist, not whatever browse state holds at call time.
  const pid = playlistId || (state.iptv.browse && state.iptv.browse.playlist.id);
  const hostHealth = kind === 'live' ? healthEntryFor('iptv', pid, item.id) : null;
  return {
    title: item.name || 'Channel', sub, isLive,
    streams: [{
      label: item.name || 'Stream',
      available: true,
      health: hostHealth ? normalizeHealth(hostHealth.health) : 'unknown',
      latencyMs: hostHealth && hostHealth.health === 'online' ? hostHealth.ms : null,
      resolve: () => prefetchIptvResolve(pid, item.id, kind),
    }],
    index: 0,
    // Custom IPTV is single-stream: no failover target exists, so
    // the player gets `reconnect` — a dropped stream re-resolves in
    // place with backoff (fresh proxy session) instead of dropping
    // to the error page until the user backs out and reopens it.
    reconnect: true,
    key: 'iptv:' + pid + ':' + kind + ':' + item.id,
    watch: {
      kind: 'iptv', source: state.source, playlistId: pid, iptvKind: kind,
      item: {
        id: item.id, name: item.name || 'Channel',
        group: item.group || '', logo: item.logo || '',
      },
    },
  };
}

function playIptvItem(item, kind, playlistTitle, playlistId, zapCtx) {
  playDescriptor(iptvPlayDescriptor(item, kind, playlistTitle, playlistId),
    { zap: kind === 'live' ? (zapCtx || null) : null });
}

// Fetch now/next EPG for the channels of one expanded group (Xtream
// only, load-EPG on): up to 8 channels, best-effort — a channel with
// no guide data simply shows no line. The spans are filled in place
// so the list does not re-render (and lose its scroll position).
async function fetchIptvEpgForGroup(groupChannels) {
  const browse = state.iptv.browse;
  if (!browse || browse.playlist.kind !== 'xtream' || !browse.playlist.load_epg) return;
  const playlistId = browse.playlist.id;
  // Parallel, not serial: 8 guide fetches used to queue behind each
  // other; they are independent best-effort reads.
  await Promise.all(groupChannels.slice(0, 8).map(async (ch) => {
    if (state.iptv.epg[ch.id]) return;
    try {
      const progs = await invoke('iptv_epg', { playlistId, channelId: ch.id });
      state.iptv.epg[ch.id] = Array.isArray(progs) ? progs : [];
      const span = document.getElementById('epg-' + ch.id);
      if (span) span.textContent = iptvNowNext(state.iptv.epg[ch.id]);
    } catch { /* no guide for this channel — leave the line empty */ }
  }));
}

// Render cap with show-more: no browse section ever builds more
// than 400 cards/rows in one render (a big Xtream panel can carry
// tens of thousands); each show-more click grows that section by
// another 400. Limits key on kind/group/query, so changing the
// filter starts back at 400.
function appendShowMore(container, shown, total, onMore) {
  if (shown >= total) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 't-viewall';
  b.style.gridColumn = '1 / -1';
  b.textContent = `Show more (${shown} of ${total})`;
  b.addEventListener('click', onMore);
  container.appendChild(b);
}
function iptvLimit(key) { return state.iptv.limits[key] || 400; }
function bumpIptvLimit(key) {
  state.iptv.limits[key] = iptvLimit(key) + 400;
  renderIptvBrowse();
}

// Browse render key: everything the browse DOM renders from.
// Re-entering IPTV (or a background revalidate that changed nothing)
// with the same key keeps the existing DOM instead of rebuilding up
// to 400 cards. The key is stamped only when chunking completes, so
// a cancelled render never masquerades as a complete one.
let iptvBrowseRenderedKey = null;
let iptvBrowseDataVersion = 0;
function iptvBrowseRenderKey() {
  const browse = state.iptv.browse;
  if (!browse) return null;
  const pl = browse.playlist;
  const openEps = state.iptv.openSeries
    ? (state.iptv.episodes[state.iptv.openSeries]
      ? state.iptv.episodes[state.iptv.openSeries].length : 'loading')
    : '';
  return [
    pl.id, pl.title, browse.total, pl.expires_at || '',
    (browse.channels || []).length, (browse.movies || []).length,
    (browse.series || []).length, (browse.groups || []).length,
    iptvBrowseDataVersion, state.iptv.kind, state.iptv.query,
    state.iptv.openGroup, state.iptv.openSeries, openEps,
    JSON.stringify(state.iptv.limits),
    iptvFavList(pl.id).map((f) => f.itemId).join(','),
  ].join('|');
}
function renderIptvBrowse(force) {
  const browse = state.iptv.browse;
  if (!browse) return false;
  const pl = browse.playlist;
  const renderKey = iptvBrowseRenderKey();
  if (!force && renderKey === iptvBrowseRenderedKey
      && !chunkPending('iptv')
      && els.iptvBrowseBody.children.length) {
    return false; // unchanged: keep the DOM (and its scroll) as-is
  }
  els.iptvBrowseTitle.textContent = pl.title;
  els.iptvSeg.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.kind === state.iptv.kind));
  const q = state.iptv.query.trim().toLowerCase();
  const matchQ = (ch) => !q || (ch.name || '').toLowerCase().includes(q);
  const prevHeight = els.iptvBrowseBody.offsetHeight || 0;
  els.iptvBrowseBody.innerHTML = '';
  // Progressive segments: weighted units in final DOM order, packed
  // into frame chunks below (first chunk synchronous).
  const units = [];
  const addUnit = (fn, cards) => units.push({ fn, cards: cards || 1 });
  const addNode = (node) => addUnit(() => els.iptvBrowseBody.appendChild(node));
  const addShowMore = (shown, total, onMore) => {
    if (shown < total) {
      addUnit(() => appendShowMore(els.iptvBrowseBody, shown, total, onMore));
    }
  };
  const cardGrid = (items, kind, spaced) => {
    const grid = document.createElement('div');
    grid.className = 'grid';
    if (spaced) grid.style.marginBottom = '12px';
    // Live grids zap over exactly the visible items, in order, over
    // ONE shared items array; movies/series never zap. Snapshot
    // indexes are built once per grid, not scanned per card.
    const zapItems = kind === 'live' ? iptvZapItems(items, pl.title, pl.id) : null;
    const snap = kind === 'live' ? {
      customKeys: customKeyIndexSnapshot(),
      favKeys: (() => {
        const favs = iptvFavList(pl.id);
        return favs.length
          ? new Set(favs.map((f) => iptvFavKey(pl.id, f.itemId))) : null;
      })(),
    } : null;
    if (!items.length) { addNode(grid); return; }
    let gridAppended = false;
    for (let at = 0; at < items.length;) {
      const size = at === 0 ? 40 : 64;
      const slice = items.slice(at, at + size);
      at += slice.length;
      const startAt = at;
      addUnit(() => {
        if (!gridAppended) { gridAppended = true; els.iptvBrowseBody.appendChild(grid); }
        slice.forEach((ch, k) => grid.appendChild(iptvChannelCard(
          ch, kind, pl.title, pl.id,
          kind === 'live'
            ? iptvZapContext(items, pl.title, pl.id, startAt + k, zapItems)
            : null, snap)));
      }, slice.length);
    }
  };
  const emptyNote = (text) => {
    const v = VAF();
    if (v) { addNode(v.emptyNode(text)); return; }
    const p = document.createElement('p');
    p.className = 'muted empty';
    p.textContent = text;
    addNode(p);
  };
  if (state.iptv.kind === 'live') {
    els.iptvBrowseStatus.textContent = `${browse.total} channels · ${pl.kind === 'xtream' ? 'Xtream Codes' : 'M3U'}${pl.expires_at ? ' · expires ' + fmtDateTime(pl.expires_at) : ''}`;
    if (q) {
      const hits = browse.channels.filter(matchQ);
      // Favourites whose channel left the catalog still surface in
      // search (snapshot), ahead of catalog hits.
      const hitIds = new Set(hits.map((ch) => String(ch.id)));
      const favHits = iptvFavList(pl.id)
        .filter((f) => !hitIds.has(String(f.itemId))
          && ((f.name || '') + ' ' + (f.group || '')).toLowerCase().includes(q))
        .map(iptvFavItem);
      const allHits = favHits.concat(hits);
      if (!allHits.length) {
        emptyNote(`No channels match “${state.iptv.query.trim()}”.`);
      } else {
        const key = 'live|search|' + q;
        const shown = allHits.slice(0, iptvLimit(key));
        cardGrid(shown, 'live');
        fetchIptvEpgForGroup(shown);
        addShowMore(shown.length, allHits.length, () => bumpIptvLimit(key));
      }
    } else {
      // Favourites pseudo-group, first, while any exist for this
      // playlist. Catalog items win over the snapshot when present.
      const favs = iptvFavList(pl.id);
      if (favs.length) {
        const favRow = document.createElement('button');
        favRow.type = 'button';
        favRow.className = 'iptv-cat' + (state.iptv.openGroup === '__fav__' ? ' open' : '');
        favRow.innerHTML = `<span class="iptv-cat-name">Favourites</span><span class="iptv-cat-count">${favs.length}</span><span class="iptv-cat-chev">›</span>`;
        favRow.addEventListener('click', () => {
          state.iptv.openGroup = state.iptv.openGroup === '__fav__' ? null : '__fav__';
          renderIptvBrowse();
          scheduleNavReplace();
        });
        addNode(favRow);
        if (state.iptv.openGroup === '__fav__') {
          const byId = new Map(browse.channels.map((ch) => [String(ch.id), ch]));
          const favItems = favs.map((f) => byId.get(String(f.itemId)) || iptvFavItem(f));
          const key = 'live|__fav__';
          const chans = favItems.slice(0, iptvLimit(key));
          cardGrid(chans, 'live', true);
          fetchIptvEpgForGroup(chans);
          addShowMore(chans.length, favItems.length, () => bumpIptvLimit(key));
        }
      }
      const allRow = document.createElement('button');
      allRow.type = 'button';
      allRow.className = 'iptv-cat' + (state.iptv.openGroup === '__all__' ? ' open' : '');
      allRow.innerHTML = `<span class="iptv-cat-name">All channels</span><span class="iptv-cat-count">${browse.total}</span><span class="iptv-cat-chev">›</span>`;
      allRow.addEventListener('click', () => {
        state.iptv.openGroup = state.iptv.openGroup === '__all__' ? null : '__all__';
        renderIptvBrowse();
        scheduleNavReplace();
      });
      addNode(allRow);
      if (state.iptv.openGroup === '__all__') {
        const key = 'live|__all__';
        const all = browse.channels.filter(matchQ);
        const chans = all.slice(0, iptvLimit(key));
        cardGrid(chans, 'live', true);
        fetchIptvEpgForGroup(chans);
        addShowMore(chans.length, all.length, () => bumpIptvLimit(key));
      }
      browse.groups.forEach(([group, count]) => {
        addUnit(() => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'iptv-cat' + (state.iptv.openGroup === group ? ' open' : '');
        row.innerHTML = `<span class="iptv-cat-name">${esc(group)}</span><span class="iptv-cat-count">${count}</span><span class="iptv-cat-chev">›</span>`;
        row.addEventListener('click', () => {
          state.iptv.openGroup = state.iptv.openGroup === group ? null : group;
          renderIptvBrowse();
          scheduleNavReplace();
        });
        els.iptvBrowseBody.appendChild(row);
        });
        if (state.iptv.openGroup === group) {
          const key = 'live|group|' + group;
          const all = browse.channels.filter((ch) => ch.group === group && matchQ(ch));
          const chans = all.slice(0, iptvLimit(key));
          cardGrid(chans, 'live', true);
          fetchIptvEpgForGroup(chans);
          addShowMore(chans.length, all.length, () => bumpIptvLimit(key));
        }
      });
      if (!browse.channels.length) emptyNote('No channels in this playlist.');
    }
  } else if (state.iptv.kind === 'movie') {
    els.iptvBrowseStatus.textContent = `${browse.movies.length} movies`;
    if (!browse.movies.length) {
      emptyNote(pl.kind === 'xtream'
        ? 'No movies — the panel returned none, or movies are disabled for this playlist.'
        : 'M3U playlists have no movies section.');
    } else {
      const hits = browse.movies.filter(matchQ);
      if (!hits.length) {
        emptyNote(`No movies match “${state.iptv.query.trim()}”.`);
      } else {
        const key = 'movie|' + q;
        const shown = hits.slice(0, iptvLimit(key));
        cardGrid(shown, 'movie');
        addShowMore(shown.length, hits.length, () => bumpIptvLimit(key));
      }
    }
  } else {
    els.iptvBrowseStatus.textContent = `${browse.series.length} series`;
    if (!browse.series.length) {
      emptyNote(pl.kind === 'xtream'
        ? 'No series — the panel returned none, or series are disabled for this playlist.'
        : 'M3U playlists have no series section.');
    } else if (q && !browse.series.some(matchQ)) {
      emptyNote(`No series match “${state.iptv.query.trim()}”.`);
    } else {
      const key = 'series|' + q;
      const all = browse.series.filter(matchQ);
      const shown = all.slice(0, iptvLimit(key));
      shown.forEach((s) => {
        let wrap = null;
        addUnit(() => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'iptv-cat' + (state.iptv.openSeries === s.id ? ' open' : '');
        row.innerHTML = `<span class="iptv-cat-name">${esc(s.name)}</span>${s.group ? `<span class="iptv-cat-count">${esc(s.group)}</span>` : ''}<span class="iptv-cat-chev">›</span>`;
        row.addEventListener('click', async () => {
          if (state.iptv.openSeries === s.id) {
            state.iptv.openSeries = null;
            renderIptvBrowse();
            scheduleNavReplace();
            return;
          }
          state.iptv.openSeries = s.id;
          renderIptvBrowse();
          scheduleNavReplace();
          try {
            const eps = await invoke('iptv_series_episodes', { playlistId: pl.id, seriesId: s.id });
            state.iptv.episodes[s.id] = Array.isArray(eps) ? eps : [];
          } catch {
            state.iptv.episodes[s.id] = [];
          }
          if (state.iptv.openSeries === s.id) renderIptvBrowse();
        });
        els.iptvBrowseBody.appendChild(row);
        if (state.iptv.openSeries === s.id) {
          const eps = state.iptv.episodes[s.id];
          wrap = document.createElement('div');
          wrap.className = 'iptv-ep-list';
          if (!eps) {
            const v = VAF();
            if (v) wrap.appendChild(v.loader('Loading episodes…'));
            else wrap.innerHTML = '<p class="muted">Loading episodes…</p>';
          } else if (!eps.length) {
            const v = VAF();
            if (v) wrap.appendChild(v.emptyNode('No episodes returned for this series.'));
            else wrap.innerHTML = '<p class="muted">No episodes returned for this series.</p>';
          }
          els.iptvBrowseBody.appendChild(wrap);
        }
        });
        if (state.iptv.openSeries === s.id) {
          const eps = state.iptv.episodes[s.id];
          if (eps && eps.length) {
            const buildEpRow = (ep) => {
              const item = { id: ep.id, name: `${s.name} — ${ep.title}`, group: `Season ${ep.season}` };
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'iptv-ep-row';
              b.innerHTML = `<span class="iptv-cat-name">S${ep.season} E${ep.episode} — ${esc(ep.title)}</span><span class="ep-mv"></span><span class="iptv-cat-chev"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px"><path d="m9 6 6 6-6 6"/></svg></span>`;
              const mvSlot = b.querySelector('.ep-mv');
              if (mvSlot) {
                mvSlot.appendChild(mvButton(item.name, () => ({
                  title: item.name,
                  sub: pl.title + ' · ' + item.group,
                  resolve: () => invoke('iptv_resolve_channel', { playlistId: pl.id, itemId: ep.id, kind: 'series' }),
                })));
              }
              b.addEventListener('click', () => playIptvItem(item, 'series', pl.title, pl.id));
              return b;
            };
            const v = VAF();
            if (v && eps.length > 80) {
              /* AniFam virtual list: threshold 80, overscan 700,
                 keyed reuse, focused row never removed. The
                 multi-column channel/movie grids keep progressive
                 rendering + content-visibility (single-column
                 windowing does not fit a grid). */
              addUnit(() => {
                if (!wrap) return;
                const vl = v.createVirtualList({
                  container: wrap, gap: 0,
                  estimateHeight: () => 44,
                  keyOf: (ep) => String(ep.id),
                  renderItem: buildEpRow,
                });
                wrap._vl = vl;
                vl.setItems(eps);
              });
            } else {
              for (let at = 0; at < Math.min(eps.length, 400); at += 64) {
                const slice = eps.slice(at, at + 64);
                addUnit(() => {
                  const epFrag = document.createDocumentFragment();
                  slice.forEach((ep) => epFrag.appendChild(buildEpRow(ep)));
                  if (wrap) wrap.appendChild(epFrag);
                }, slice.length);
              }
              if (eps.length > 400) {
                addUnit(() => {
                  const more = document.createElement('p');
                  more.className = 'muted';
                  more.textContent = `Showing 400 of ${eps.length} episodes.`;
                  if (wrap) wrap.appendChild(more);
                });
              }
            }
          }
        }
      });
      addShowMore(shown.length, all.length, () => bumpIptvLimit(key));
    }
  }
  // Pack units into chunks: first ~48 cards synchronous (fast entry
  // paint), then ~64 per frame until everything is in the DOM.
  const jobs = [];
  let budget = 48;
  let cur = [];
  let curCards = 0;
  const flush = () => {
    if (!cur.length) return;
    const run = cur;
    jobs.push(() => run.forEach((u) => u()));
    cur = [];
    curCards = 0;
    budget = 64;
  };
  units.forEach((u) => {
    if (curCards > 0 && curCards + u.cards > budget) flush();
    cur.push(u.fn);
    curCards += u.cards;
    if (curCards >= budget) flush();
  });
  flush();
  const restoreEpg = () => {
    // Restore already-fetched EPG lines after a re-render.
    Object.entries(state.iptv.epg).forEach(([id, progs]) => {
      const span = document.getElementById('epg-' + id);
      if (span) span.textContent = iptvNowNext(progs);
    });
  };
  progressiveRender('iptv', els.iptvBrowseBody, jobs, () => {
    iptvBrowseRenderedKey = renderKey;
    restoreEpg();
    scheduleLatencyMeasureAfterPaint();
  }, prevHeight);
  if (jobs.length > 1) {
    // First chunk is on screen: EPG lines + visible badges now,
    // not after the last chunk lands.
    restoreEpg();
    scheduleLatencyMeasureAfterPaint();
  }
  return true;
}
// --- latency + health badges ------------------------------------------------
// Every VertexTV channel card + IPTV live row carries a corner chip
// that morphs by health: "123ms" when online (fast <150 ms, slow
// >600 ms), "2/3 online" when a multi-stream channel is mixed,
// "Offline" when every stream (VertexTV) or the host (IPTV) is known
// offline — with the whole card muted grey — and "—" only while
// no verdict has ever landed. Last-known wins (ported from
// Android): a probe that fails (unknown, or offline over a
// last-known online stream) never overwrites the last
// online/offline state, the watchdog repaints the last-known chip
// (or the dash when there is none) instead of "Unknown", and
// known verdicts persist in localStorage so a cold start paints
// the last ms / Online / Offline instantly while a fresh probe
// runs behind it. Only offline shouts, and only in monochrome
// (no red/orange).
//
// Measurement discipline: probing starts the instant a badge page
// or playlist renders (no debounce/idle wait), visible chips first
// visible/near tiles only via IntersectionObserver, 5-minute JS cache (unknown results
// cached for 60 s so recovery shows quickly without hammering; a
// partial or partially-unchecked result retries after 15 s),
// re-measure on page enter (stale only — fresh cache paints
// instantly), on scroll, when the tab becomes visible again, and
// every 5 minutes while a badge page (or global search) is
// visible. Results stream back per card (latency:result events)
// and chips/card muting update in place the moment each lands —
// never a re-render, never a batch wait. The backend mirrors the
// cache/TTL and does the actual probing (per-stream manifest
// checks for VertexTV, host-level TCP for IPTV — never a stream
// fetch, never an Xtream slot).
const LAT_TTL_MS = 5 * 60 * 1000;
const LAT_RETRY_MS = 15 * 1000;
const LAT_UNKNOWN_RETRY_MS = 60 * 1000;
// A measure pass still running this long after it starts has
// hung or errored (the backend bounds queue + probe time well
// inside this): the watchdog repaints each visible chip from its
// last-known verdict, or the dash when there is none — never
// "Unknown".
const LAT_WATCHDOG_MS = 20 * 1000;
const latCache = new Map(); // kind:playlistId:id -> { ms, health, streams, at, complete }
// Last-known persistence: known (online/offline) verdicts survive
// restarts. `at` keeps its original time, so a restored entry is
// stale on arrival and re-probes behind the instant paint.
const LAT_STORE_KEY = 'vertex.latencyLastKnown.v1';
const LAT_STORE_MAX = 800;
function latEntryKnown(entry) {
  return !!entry && (entry.health === 'online' || entry.health === 'offline');
}
function loadLatLastKnown() {
  try {
    const raw = JSON.parse(localStorage.getItem(LAT_STORE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return;
    Object.entries(raw).forEach(([key, e]) => {
      if (!e || typeof e !== 'object') return;
      const streams = Array.isArray(e.streams) ? e.streams.map((st, i) => ({
        index: st && st.index != null ? st.index : i,
        ms: st && st.ms != null && isFinite(st.ms) ? st.ms : null,
        health: normalizeHealth(st && st.health),
        checked: !st || st.checked !== false,
      })) : [];
      const agg = streams.length ? aggregateHealth(streams) : null;
      const entry = {
        ms: agg ? agg.ms : (e.ms != null && isFinite(e.ms) ? e.ms : null),
        health: agg ? agg.health : normalizeHealth(e.health),
        streams,
        at: Number(e.at) || 0,
        complete: true,
      };
      if (latEntryKnown(entry)) latCache.set(key, entry);
    });
  } catch { /* private mode / corrupt store: dash path stands */ }
}
let latStoreTimer = null;
function persistLatLastKnown() {
  if (latStoreTimer) return;
  latStoreTimer = setTimeout(() => {
    latStoreTimer = null;
    try {
      const known = [...latCache.entries()]
        .filter(([, e]) => latEntryKnown(e))
        .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
        .slice(0, LAT_STORE_MAX);
      const out = {};
      known.forEach(([key, e]) => {
        out[key] = {
          ms: e.ms != null && isFinite(e.ms) ? Math.round(e.ms) : null,
          health: e.health,
          at: e.at || Date.now(),
          streams: (Array.isArray(e.streams) ? e.streams : []).map((st, i) => ({
            index: st && st.index != null ? st.index : i,
            ms: st && st.ms != null && isFinite(st.ms) ? Math.round(st.ms) : null,
            health: normalizeHealth(st && st.health),
            checked: !st || st.checked !== false,
          })),
        };
      });
      localStorage.setItem(LAT_STORE_KEY, JSON.stringify(out));
    } catch { /* quota/private mode: in-memory cache stands */ }
  }, 400);
}
// Visible-only ping queue (Shihab 2026-12-24): IntersectionObserver
// queues a tile only when it is on screen or within 240 px of it.
// No whole-list/background prefetch competing with playback or with
// the tiles actually being looked at. Two backend calls at a time,
// 12 ids per call; backend probe concurrency is capped separately.
const LAT_PING_CHUNK = 12;
const LAT_PING_CONCURRENCY = 2;
const LAT_VISIBLE_ROOT_MARGIN = '240px 0px';
let latObserver = null;
const latObservedTargets = new WeakSet();
const latTargetBadge = new WeakMap();
const latVisibleBadges = new Set();
const latQueued = new Map(); // queueKey -> item
const latInFlightKeys = new Set();
let latActiveJobs = 0;
let latPingRequests = 0;
let latPingIdsRequested = 0;
let latPumpScheduled = false;

function normalizeHealth(h) {
  return h === 'online' || h === 'offline' ? h : 'unknown';
}

// Aggregate per-stream health ({health, ms} entries) into the
// channel verdict + counts. Offline only when every stream is
// offline; online when at least one stream is online; unknown
// otherwise (offline + unknown is not offline — the unknown
// stream may still play). ms is the fastest online stream's.
function aggregateHealth(streams) {
  const list = Array.isArray(streams) ? streams : [];
  let online = 0;
  let offline = 0;
  let unknown = 0;
  let ms = null;
  list.forEach((st) => {
    const h = normalizeHealth(st && st.health);
    if (h === 'online') {
      online++;
      if (st.ms != null && isFinite(st.ms) && (ms == null || st.ms < ms)) ms = st.ms;
    } else if (h === 'offline') offline++;
    else unknown++;
  });
  const health = list.length && offline === list.length ? 'offline'
    : online > 0 ? 'online' : 'unknown';
  return { health, online, offline, unknown, total: list.length, ms };
}

loadLatLastKnown();

// The chip for one card/row. `entry` is the cached probe result
// (or null); `feedStreams` is the channel's raw feed streams when
// the caller has them, so a tokenless stream counts as
// feed-known offline even before any probe lands. Returns the
// chip text/class/title plus whether the card itself mutes.
function healthChipState(entry, feedStreams) {
  let streams = entry && Array.isArray(entry.streams) && entry.streams.length
    ? entry.streams : null;
  if (!streams && Array.isArray(feedStreams) && feedStreams.length) {
    streams = feedStreams.map((s) => ({
      health: streamAvailable(s) ? 'unknown' : 'offline', ms: null,
      // Tokenless is a feed-known verdict; a token-bearing stream
      // is unchecked until a probe lands (dash, not "Unknown").
      checked: !streamAvailable(s),
    }));
  }
  if (streams) {
    const agg = aggregateHealth(streams);
    if (agg.health === 'offline') {
      return {
        text: 'Offline', cls: 'offline', cardOffline: true,
        title: agg.total > 1 ? 'All ' + agg.total + ' streams offline' : 'Stream offline',
      };
    }
    if (agg.online > 0 && agg.offline > 0) {
      return {
        text: agg.online + '/' + (agg.online + agg.offline) + ' online',
        cls: 'mixed', cardOffline: false,
        title: agg.online + ' of ' + agg.total + ' streams online, '
          + agg.offline + ' offline'
          + (agg.unknown ? ', ' + agg.unknown + ' unknown' : ''),
      };
    }
    if (agg.online > 0) {
      if (agg.ms != null) {
        return {
          text: Math.round(agg.ms) + 'ms',
          cls: agg.ms < 150 ? 'fast' : agg.ms > 600 ? 'slow' : '',
          cardOffline: false, title: 'Stream online — channel latency',
        };
      }
      return { text: 'Online', cls: 'online', cardOffline: false, title: 'Stream online' };
    }
    if (agg.offline > 0) {
      // Some streams known offline, the rest unproven: say so
      // without muting the card (it may still play).
      return {
        text: agg.offline + ' offline', cls: 'mixed', cardOffline: false,
        title: agg.offline + ' of ' + agg.total + ' streams offline, '
          + agg.unknown + ' unknown',
      };
    }
    // No stream proven either way: keep the last-known ms when
    // the entry carries one, else the dash. A failed/inconclusive
    // probe is never painted as "Unknown" over a known state.
    if (entry && entry.ms != null && isFinite(entry.ms)) {
      return {
        text: Math.round(entry.ms) + 'ms',
        cls: entry.ms < 150 ? 'fast' : entry.ms > 600 ? 'slow' : '',
        cardOffline: false, title: 'Stream online — channel latency',
      };
    }
    return { text: '—', cls: '', cardOffline: false, title: 'Checking channel health' };
  }
  // Host-level result (IPTV) or nothing yet.
  const health = normalizeHealth(entry && entry.health);
  if (health === 'offline') {
    return { text: 'Offline', cls: 'offline', cardOffline: true, title: 'Host offline' };
  }
  if (health === 'online') {
    if (entry.ms != null && isFinite(entry.ms)) {
      return {
        text: Math.round(entry.ms) + 'ms',
        cls: entry.ms < 150 ? 'fast' : entry.ms > 600 ? 'slow' : '',
        cardOffline: false, title: 'Host online — channel latency',
      };
    }
    return { text: 'Online', cls: 'online', cardOffline: false, title: 'Host online' };
  }
  // Inconclusive host probe: last-known ms/Online when carried,
  // else the dash — never "Unknown".
  if (entry && entry.ms != null && isFinite(entry.ms)) {
    return {
      text: Math.round(entry.ms) + 'ms',
      cls: entry.ms < 150 ? 'fast' : entry.ms > 600 ? 'slow' : '',
      cardOffline: false, title: 'Host online — channel latency',
    };
  }
  return { text: '—', cls: '', cardOffline: false, title: 'Checking channel health' };
}

function latKey(kind, playlistId, id) {
  return kind + ':' + (playlistId || '') + ':' + id;
}
function healthEntryFor(kind, playlistId, id) {
  return latCache.get(latKey(kind, playlistId, id)) || null;
}
// Whether the card/row for this badge should render muted now
// (cached verdict or feed-known tokenless), before any probe.
function cardOfflineFor(kind, playlistId, id, feedStreams) {
  return healthChipState(healthEntryFor(kind, playlistId, id), feedStreams).cardOffline;
}
// A cached entry is stale when forced, past the TTL, or — for a
// partially unchecked result — past the short retry window, so
// streams the backend cap skipped get probed on the next pass
// instead of waiting out the TTL. A complete-but-unknown verdict
// retries after 60 s: it usually means a transient resolve
// failure, and recovery should not wait out the full TTL.
function latEntryStale(entry, now, force) {
  if (!entry || force) return true;
  // Offline/unknown verdicts retry after 60 s so a recovered
  // server flips back online promptly; online stays cached 5 min.
  const ttl = !entry.complete ? LAT_RETRY_MS
    : (entry.health === 'unknown' || entry.health === 'offline')
      ? LAT_UNKNOWN_RETRY_MS : LAT_TTL_MS;
  return now - entry.at >= ttl;
}
function latBadgeHtml(kind, playlistId, id, opts) {
  const o = opts || {};
  const chip = healthChipState(healthEntryFor(kind, playlistId, id), o.feedStreams);
  // The feed-known seed (tokenless = offline) rides on the element
  // so in-place repaints keep it without a re-render.
  const feed = Array.isArray(o.feedStreams) && o.feedStreams.length
    ? o.feedStreams.map((s) => (streamAvailable(s) ? 'u' : 'f')).join('') : '';
  const cls = 'lat-badge' + (o.inline ? ' inline' : '') + (chip.cls ? ' ' + chip.cls : '');
  // Which feed source to ping for this badge: the current source
  // for Channels cards, the entry's own source for a custom-list /
  // search channel from the other source.
  const feedSource = kind === 'krira'
    ? (SOURCE_NAMES[o.feedSource] ? o.feedSource : state.source)
    : '';
  return `<span class="${cls}" data-lat-badge data-lat-kind="${esc(kind)}" data-lat-playlist="${esc(playlistId || '')}" data-lat-id="${esc(id)}" data-lat-source="${esc(feedSource)}" data-lat-feed="${feed}" data-lat-offline="${chip.cardOffline ? '1' : '0'}" title="${esc(chip.title)}">${esc(chip.text)}</span>`;
}
const latCardCache = new WeakMap(); // badge el -> card el (closest() per paint was measurable at 400 badges)
function latCardOf(el) {
  let card = latCardCache.get(el);
  if (card === undefined) {
    card = el.closest ? el.closest('.card, .gs-row, .event-row, .custom-ch-row') : null;
    latCardCache.set(el, card);
  }
  return card;
}
function paintLatBadge(el, entry) {
  const feed = el.dataset.latFeed
    ? [...el.dataset.latFeed].map((c) => ({ has_token: c === 'u' })) : null;
  const chip = healthChipState(entry, feed);
  // Write only on change: streamed results repaint constantly, and
  // a same-value write still dirties style/layout for the next
  // scroll frame. That covers classList.toggle too — toggling a
  // class to the state it already has invalidates the card subtree,
  // and a measure pass repaints up to 400 badges on every
  // scroll-stop. The badge slot is fixed-width, so a real change
  // never shifts neighbouring content either.
  if (el.textContent !== chip.text) el.textContent = chip.text;
  if (el.title !== chip.title) el.title = chip.title;
  for (const cls of ['fast', 'slow', 'offline', 'mixed', 'online', 'unknown']) {
    const want = chip.cls === cls;
    if (el.classList.contains(cls) !== want) el.classList.toggle(cls, want);
  }
  // Card muting: only walk to the card when the verdict flipped
  // since this badge last painted (seeded at render in latBadgeHtml).
  const offlineMark = chip.cardOffline ? '1' : '0';
  if (el.dataset.latOffline !== offlineMark) {
    el.dataset.latOffline = offlineMark;
    const card = latCardOf(el);
    if (card && card.classList
        && card.classList.contains('is-offline') !== chip.cardOffline) {
      card.classList.toggle('is-offline', chip.cardOffline);
    }
  }
}
// Badge element index, rebuilt by each measure pass: a streamed
// result repaints only its own card(s) instead of scanning every
// badge in the DOM (400 badges x 400 results was quadratic work
// landing in the middle of scrolling).
let latBadgeIndex = new Map(); // latKey -> [el]
function rebuildLatBadgeIndex(badges) {
  latBadgeIndex = new Map();
  badges.forEach((el) => {
    const key = latKey(el.dataset.latKind, el.dataset.latPlaylist || '', el.dataset.latId);
    if (!latBadgeIndex.has(key)) latBadgeIndex.set(key, []);
    latBadgeIndex.get(key).push(el);
  });
}
function updateLatBadges(kind, playlistId, id) {
  const entry = healthEntryFor(kind, playlistId, id);
  const els = latBadgeIndex.get(latKey(kind, playlistId || '', id));
  if (els && els.length) {
    // Prune badges a re-render detached since the index was built.
    const live = els.filter((el) => el.isConnected !== false);
    if (live.length !== els.length) {
      latBadgeIndex.set(latKey(kind, playlistId || '', id), live);
    }
    if (live.length) {
      live.forEach((el) => paintLatBadge(el, entry));
      return;
    }
  }
  // No index yet (result before the first measure pass): scan the
  // visible container once. Hidden badges paint from cache on entry.
  latBadgesInRoots().forEach((el) => {
    if (el.dataset.latKind === kind
        && el.dataset.latId === String(id)
        && (el.dataset.latPlaylist || '') === String(playlistId || '')) {
      paintLatBadge(el, entry);
    }
  });
}
// Ingest one backend result into the cache + repaint its badges.
// Results stream in per card (latency:result events) as each probe
// lands; a `partial` snapshot still has streams in flight, so it
// merges over the previous entry instead of replacing it — a
// checked stream verdict is never downgraded back to unchecked,
// and a late partial never overwrites a fresh final result (event
// vs invoke-return ordering is not guaranteed).
function ingestLatResult(kind, playlistId, r) {
  if (!r || r.id == null) return;
  const key = latKey(kind, playlistId, r.id);
  const prev = latCache.get(key);
  const partial = r.partial === true;
  if (partial && prev && prev.complete && Date.now() - prev.at < LAT_RETRY_MS) return;
  let streams = Array.isArray(r.streams) ? r.streams : [];
  if (prev && Array.isArray(prev.streams) && prev.streams.length) {
    // Last-known wins per stream: a probe failure (unknown, or
    // offline over a stream last known online, or unchecked)
    // never overwrites a known online/offline stream state. A
    // fresh online verdict, or offline over unknown/offline,
    // still lands — recovery and first-known-offline show.
    streams = streams.map((st, i) => {
      const old = prev.streams[i];
      if (!old) return st;
      const oldHealth = normalizeHealth(old.health);
      const newHealth = normalizeHealth(st && st.health);
      if (oldHealth !== 'unknown'
          && (!st || st.checked === false || newHealth === 'unknown'
            || (oldHealth === 'online' && newHealth === 'offline'))) {
        return old;
      }
      return st;
    });
    if (prev.streams.length > streams.length) {
      streams = streams.concat(prev.streams.slice(streams.length));
    }
  }
  const agg = streams.length ? aggregateHealth(streams) : null;
  let health = agg ? agg.health : normalizeHealth(r.health);
  let ms = agg ? agg.ms : (r.ms != null && isFinite(r.ms) ? r.ms : null);
  if (!streams.length && latEntryKnown(prev)
      && (health === 'unknown'
        || (prev.health === 'online' && health === 'offline'))) {
    // Host-level (IPTV) failure over a known state: keep it.
    health = prev.health;
    ms = prev.ms != null ? prev.ms : ms;
  }
  if (health === 'online' && ms == null && prev && prev.ms != null) {
    ms = prev.ms; // chip keeps showing the last ms, never a blank
  }
  const keptKnown = latEntryKnown(prev) && health === prev.health
    && normalizeHealth(r.health) !== health;
  const entry = {
    ms,
    health,
    streams,
    // A kept last-known verdict retries after the short window
    // instead of waiting out the online TTL.
    at: keptKnown && health === 'online'
      ? Date.now() - Math.max(0, LAT_TTL_MS - LAT_UNKNOWN_RETRY_MS)
      : Date.now(),
    partial,
    // IPTV host results are always complete; a VertexTV result is
    // complete only when every stream was actually checked and
    // the snapshot is not partial.
    complete: !partial && (kind === 'iptv'
      || (streams.length > 0 && streams.every((st) => st.checked !== false))),
  };
  latCache.set(key, entry);
  if (latEntryKnown(entry)) persistLatLastKnown();
  updateLatBadges(kind, playlistId, r.id);
}
// A race/player verdict for one VertexTV stream updates the card
// cache immediately (the card the user returns to reflects what
// playback just proved). ms null keeps the probed connect time —
// race latency is resolve+manifest, a different measure.
function noteStreamHealth(channelId, index, total, health, ms) {
  const key = latKey('krira', '', channelId);
  let entry = latCache.get(key);
  if (!entry) {
    entry = { ms: null, health: 'unknown', streams: [], at: Date.now(), complete: false };
    latCache.set(key, entry);
  }
  const count = Math.max(total || 0, index + 1, entry.streams.length);
  // Seed slots the probe cache has not covered yet from the feed:
  // a tokenless stream is feed-known offline, so noting one
  // stream's race verdict never loses another's offline state.
  const feedCh = state.channels.find(
    (ch) => String(ch.id != null ? ch.id : ch.name) === String(channelId));
  const feedStreams = feedCh && Array.isArray(feedCh.streams) ? feedCh.streams : null;
  while (entry.streams.length < count) {
    const i = entry.streams.length;
    const tokenless = feedStreams && feedStreams[i]
      && !streamAvailable(feedStreams[i]);
    entry.streams.push({
      index: i, ms: null,
      health: tokenless ? 'offline' : 'unknown',
      checked: !!tokenless,
    });
  }
  const prev = entry.streams[index] || {};
  const nextHealth = normalizeHealth(health);
  // An inconclusive race verdict never overwrites a known
  // online/offline stream state (a real offline/online attempt
  // still lands).
  if (!(nextHealth === 'unknown'
      && normalizeHealth(prev.health) !== 'unknown')) {
    entry.streams[index] = {
      index,
      ms: ms != null ? ms : (prev.ms != null ? prev.ms : null),
      health: nextHealth,
      checked: true,
    };
  }
  const agg = aggregateHealth(entry.streams);
  entry.health = agg.health;
  entry.ms = agg.ms != null ? agg.ms : entry.ms;
  entry.at = Date.now();
  entry.complete = entry.streams.every((st) => st.checked !== false);
  if (latEntryKnown(entry)) persistLatLastKnown();
  updateLatBadges('krira', '', channelId);
}
function chunks(list, n) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

// Probe order for one measure pass: visible ids first (DOM order),
// then the rest of the rendered grid as background prefetch, deduped
// and capped. The backend queues probes FIFO on one shared budget,
// so this order is the priority order — visible chips fill first,
// scrolling then usually finds values already cached.
function latencyProbeOrder(visibleIds, prefetchIds, cap) {
  const seen = new Set();
  const out = [];
  for (const id of [...visibleIds, ...prefetchIds]) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= cap) break;
  }
  return out;
}

// Watchdog / batch-failure paint: repaint each badge from its
// last-known verdict (last ms / Online / Offline), or the dash
// when nothing is known yet — never "Unknown". Local paint only,
// no cache entry is written, so the next measure pass still
// probes for a fresh verdict.
function paintLatLastKnown(kind, ids, playlistId) {
  const pid = playlistId || '';
  const paint = (el) => {
    paintLatBadge(el, healthEntryFor(kind, pid, el.dataset.latId));
  };
  let indexed = false;
  ids.forEach((id) => {
    const els = latBadgeIndex.get(latKey(kind, pid, id));
    if (els && els.length) { indexed = true; els.forEach(paint); }
  });
  if (indexed) return;
  const wanted = new Set(ids.map(String));
  latBadgesInRoots().forEach((el) => {
    if (el.dataset.latKind === kind && wanted.has(el.dataset.latId)
        && (el.dataset.latPlaylist || '') === String(pid)) paint(el);
  });
}

// Badge scan scope: only the container actually on screen. Retained
// DOM from other tabs (Channels + IPTV grids can hold 800+ badges)
// is never walked, rect'd or painted while hidden; its badges paint
// from cache when that tab is entered and scanned then.
function latScanRoots() {
  const searchOpen = els.globalSearchResults
    && !els.globalSearchResults.classList.contains('hidden');
  if (searchOpen) return [els.globalSearchResults];
  if (state.tab === 'channels') return [els.channelGrid];
  if (state.tab === 'iptv') {
    if (state.iptv.sub === 'browse') return [els.iptvBrowseBody];
    if (state.iptv.sub === 'customBrowse' && els.customBrowseBody) {
      return [els.customBrowseBody];
    }
    return []; // playlist list / forms carry no badges
  }
  return [];
}
function latBadgesInRoots() {
  const out = [];
  latScanRoots().forEach((root) => {
    if (root && root.querySelectorAll) {
      out.push(...root.querySelectorAll('[data-lat-badge]'));
    }
  });
  return out;
}

function latQueueKey(item) {
  return [item.kind, item.pid || '', item.feedSource || '', item.id].join('|');
}
function latQueueBadge(el, force) {
  if (!el || !el.dataset || document.hidden || isFullOpen()) return false;
  const kind = el.dataset.latKind;
  const pid = el.dataset.latPlaylist || '';
  const id = el.dataset.latId;
  const feedSource = el.dataset.latSource || state.source;
  if (!kind || id == null) return false;
  const hit = healthEntryFor(kind, pid, id);
  if (hit) paintLatBadge(el, hit); // instant last-known / fresh cache
  if (hit && !latEntryStale(hit, Date.now(), force)) return false;
  const item = { kind, pid, id: String(id), feedSource };
  const key = latQueueKey(item);
  if (latQueued.has(key) || latInFlightKeys.has(key)) return false;
  latQueued.set(key, item);
  // Coalesce one observer batch into full 12-id chunks instead of
  // firing a backend call per tile as entries stream in.
  if (!latPumpScheduled) {
    latPumpScheduled = true;
    setTimeout(() => { latPumpScheduled = false; pumpLatPingQueue(); }, 0);
  }
  return true;
}
function pumpLatPingQueue() {
  while (latActiveJobs < LAT_PING_CONCURRENCY && latQueued.size) {
    const first = latQueued.values().next().value;
    const groupKey = [first.kind, first.pid || '', first.feedSource || ''].join('|');
    const batch = [];
    for (const [key, item] of [...latQueued.entries()]) {
      const k = [item.kind, item.pid || '', item.feedSource || ''].join('|');
      if (k !== groupKey) continue;
      batch.push(item);
      latQueued.delete(key);
      latInFlightKeys.add(key);
      if (batch.length >= LAT_PING_CHUNK) break;
    }
    if (!batch.length) break;
    latActiveJobs++;
    latPingRequests++;
    latPingIdsRequested += batch.length;
    const ids = batch.map((x) => x.id);
    const watchdog = setTimeout(
      () => paintLatLastKnown(first.kind, ids, first.pid), LAT_WATCHDOG_MS);
    (async () => {
      try {
        const res = first.kind === 'krira'
          ? await invoke('channel_latency', { channelIds: ids, source: first.feedSource })
          : await invoke('iptv_ping', { playlistId: first.pid, itemIds: ids });
        (Array.isArray(res) ? res : []).forEach((r) =>
          ingestLatResult(first.kind, first.pid, r));
      } catch {
        paintLatLastKnown(first.kind, ids, first.pid);
      } finally {
        clearTimeout(watchdog);
        batch.forEach((item) => latInFlightKeys.delete(latQueueKey(item)));
        latActiveJobs--;
        pumpLatPingQueue();
      }
    })();
  }
}
function ensureLatObserver() {
  if (latObserver || typeof IntersectionObserver !== 'function') return latObserver;
  latObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const badge = latTargetBadge.get(entry.target) || entry.target;
      if (!badge || badge.isConnected === false) {
        latVisibleBadges.delete(badge);
        return;
      }
      if (entry.isIntersecting) {
        latVisibleBadges.add(badge);
        latQueueBadge(badge, false);
      } else {
        latVisibleBadges.delete(badge);
      }
    });
  }, { root: null, rootMargin: LAT_VISIBLE_ROOT_MARGIN, threshold: 0 });
  return latObserver;
}
async function measureLatency(force) {
  if (document.hidden || isFullOpen()) return;
  const badges = latBadgesInRoots().filter((el) =>
    !(el.closest && el.closest('.hidden')));
  rebuildLatBadgeIndex(badges);
  // Prune detached visible badges from prior renders.
  [...latVisibleBadges].forEach((el) => {
    if (!el || el.isConnected === false) latVisibleBadges.delete(el);
  });
  const observer = ensureLatObserver();
  if (observer) {
    badges.forEach((el) => {
      const target = latCardOf(el) || el;
      latTargetBadge.set(target, el);
      if (!latObservedTargets.has(target)) {
        latObservedTargets.add(target);
        observer.observe(target);
      }
    });
    if (force) [...latVisibleBadges].forEach((el) => latQueueBadge(el, true));
    return;
  }
  // Fallback only where IntersectionObserver is unavailable:
  // visible + 240 px near, still never the whole list.
  const vh = window.innerHeight || 800;
  badges.forEach((el) => {
    const target = latCardOf(el) || el;
    const r = target.getBoundingClientRect ? target.getBoundingClientRect() : null;
    if (!r || (r.bottom >= -240 && r.top <= vh + 240)) latQueueBadge(el, force);
  });
}
function latPingStats() {
  return {
    requests: latPingRequests,
    idsRequested: latPingIdsRequested,
    queued: latQueued.size,
    inFlight: latInFlightKeys.size,
    activeJobs: latActiveJobs,
    visible: latVisibleBadges.size,
    chunk: LAT_PING_CHUNK,
    concurrency: LAT_PING_CONCURRENCY,
    rootMargin: LAT_VISIBLE_ROOT_MARGIN,
  };
}
// Probing starts the instant a badge page renders: same-tick calls
// coalesce into one microtask, no debounce delay. (Scroll keeps a
// short debounce below so a fast fling does not re-scan per frame.)
let latScheduleQueued = false;
function scheduleLatencyMeasure() {
  if (latScheduleQueued) return;
  latScheduleQueued = true;
  const run = () => {
    latScheduleQueued = false;
    measureLatency(false);
  };
  if (typeof queueMicrotask === 'function') queueMicrotask(run);
  else Promise.resolve().then(run);
}
// IPTV browse/custom renders defer the ping scan until after the
// first paint (double rAF): measureLatency walks every badge with
// getBoundingClientRect (up to the 400-card render cap), and doing
// that in a microtask forced layout before the grid ever painted.
// Badges still fill moments later; scroll/visibility re-measures
// keep the immediate path above.
let latAfterPaintQueued = false;
function scheduleLatencyMeasureAfterPaint() {
  if (latAfterPaintQueued) return;
  latAfterPaintQueued = true;
  const run = () => {
    latAfterPaintQueued = false;
    scheduleLatencyMeasure();
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(run));
  } else {
    setTimeout(run, 50);
  }
}
// Streamed per-card results: each chip repaints the moment its
// probe lands, long before the batch invoke returns.
try {
  const listen = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
  if (typeof listen === 'function') {
    const p = listen('latency:result', (e) => {
      const payload = (e && e.payload) || e || {};
      if (!payload.result) return;
      ingestLatResult(payload.kind || 'krira', payload.playlistId || '', payload.result);
    });
    if (p && typeof p.catch === 'function') p.catch(() => {});
    // Background auto-refresh landed (Rust stale-while-revalidate):
    // repaint playlist counts in place, and if that playlist is
    // open, silently re-browse so fresh channels replace the
    // cached paint without a loading state or scroll jump.
    const q = listen('iptv:playlists-updated', (e) => {
      const playlistId = (e && e.payload) || e || null;
      if (state.loaded.iptv) loadIptvPlaylists();
      if (playlistId && state.tab === 'iptv' && state.iptv.sub === 'browse'
          && state.iptv.browse
          && String(state.iptv.browse.playlist.id) === String(playlistId)) {
        refreshIptvBrowseBehind(playlistId, null);
      }
    });
    if (q && typeof q.catch === 'function') q.catch(() => {});
  }
} catch { /* no event bridge — batch return still ingests */ }
// Periodic refresh: every TTL while a badge surface is visible,
// force re-probing the viewport (the backend cache expires on
// the same TTL, so this is one probe per stream per 5 minutes).
setInterval(() => {
  if (document.hidden) return;
  const searchOpen = els.globalSearchResults
    && !els.globalSearchResults.classList.contains('hidden');
  if (state.tab === 'channels' || state.tab === 'iptv' || searchOpen) {
    measureLatency(true);
  }
}, LAT_TTL_MS);
if (els.mainScroll) {
  els.mainScroll.addEventListener('scroll', debounce(() => scheduleLatencyMeasure(), 50), { passive: true });
}
// Coming back to the window re-checks stale chips (fresh ones
// stay cached — no probe storm on every alt-tab).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) scheduleLatencyMeasure();
});

// --- universal search (titlebar) ----------------------------------------------
// Grouped dropdown: Matches / Channels / IPTV / Highlights. Local
// groups come from in-memory state (channels + highlights lazy-load
// on first open); IPTV hits come from search_iptv across every
// playlist and merge in when they land (sequence-guarded). Keyboard
// up/down/enter/esc, Ctrl+K focuses. Page searches stay as they are.
let gsSeq = 0;
let gsItems = [];
let gsActive = -1;
let gsLazyDone = false;

function gsClose() {
  if (els.globalSearchResults) els.globalSearchResults.classList.add('hidden');
  if (els.globalSearchInput) els.globalSearchInput.setAttribute('aria-expanded', 'false');
  gsActive = -1;
}
function gsEnsureLoaded() {
  if (gsLazyDone) return;
  gsLazyDone = true;
  if (!state.loaded.channels) loadChannels(false);
  if (sourceHasHighlights() && !state.loaded.highlights) loadHighlights(false);
}
function gsLocalGroups(q) {
  const groups = [];
  const matches = [];
  ['live', 'upcoming', 'ended'].forEach((status) => {
    (state.events[status] || []).forEach((ev) => {
      const hay = [
        ev.team1 && ev.team1.name, ev.team2 && ev.team2.name,
        ev.tournament && ev.tournament.name, ev.sport && ev.sport.name,
      ].filter(Boolean).join(' ').toLowerCase();
      if (hay.includes(q)) {
        const { title } = eventTitleSub(ev);
        const evStreams = Array.isArray(ev.streams) ? ev.streams : [];
        matches.push({
          art: (ev.team1 && ev.team1.logo) || (ev.tournament && ev.tournament.logo) || '',
          name: title,
          sub: `${status === 'live' ? 'Live' : status === 'upcoming' ? 'Upcoming' : 'Ended'} · ${(ev.tournament && ev.tournament.name) || ''} · ${fmtTime(ev)}`,
          offline: evStreams.length > 0 && !evStreams.some(streamAvailable),
          action: () => playEventFastest(ev),
        });
      }
    });
  });
  if (matches.length) groups.push({ title: 'Matches', items: matches.slice(0, 8) });
  // Custom playlist channels (league lists): local snapshots, so
  // they search even before the feeds load, and by playlist name
  // too ("la liga" finds its channels). A channel in several
  // custom playlists lists once, naming them all; the Channels /
  // Favourites / IPTV groups then skip it — one row per channel,
  // in its most specific home, playing with league zapping.
  const customItems = [];
  const customKeys = new Set();
  customPlaylists().forEach((pl) => {
    pl.items.forEach((entry, idx) => {
      if (customItems.length >= 8 || customKeys.has(entry.key)) return;
      const hay = [entry.name, entry.category, entry.group,
        entry.playlistTitle, pl.name].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return;
      customKeys.add(entry.key);
      const reason = customEntryUnavailableReason(entry);
      const live = entry.source === 'krira' ? liveVertexTVChannel(entry) : null;
      customItems.push({
        art: entry.logo || '',
        name: entry.name,
        sub: [customPlaylistsContaining(entry.key).map((p) => p.name).join(', '),
          'Custom playlist', customEntrySourceLine(entry),
          reason ? 'Unavailable' : ''].filter(Boolean).join(' · '),
        offline: !!reason,
        healthKey: reason ? null : (entry.source === 'krira'
          ? {
            kind: 'krira', playlistId: '', id: entry.channelId,
            feedSource: entry.feedSource,
            feedStreams: live && Array.isArray(live.streams) ? live.streams : null,
          }
          : { kind: 'iptv', playlistId: entry.playlistId, id: entry.itemId }),
        addEntry: entry,
        action: () => playCustomEntry(pl, entry, idx),
      });
    });
  });
  const channels = state.channels
    .filter((ch) => ((ch.name || '') + ' ' + (ch.category || '')).toLowerCase().includes(q)
      && !customKeys.has('krira:' + (ch.id != null ? ch.id : ch.name)))
    .slice(0, 8)
    .map((ch) => ({
      art: ch.logo || '',
      name: ch.name || 'Channel',
      sub: ch.category || '',
      healthKey: {
        kind: 'krira', playlistId: '',
        id: ch.id != null ? ch.id : ch.name,
        feedSource: state.source,
        feedStreams: Array.isArray(ch.streams) ? ch.streams : null,
      },
      addEntry: customEntryForVertexTV(ch),
      action: () => openChannelStreams(ch),
    }));
  if (channels.length) groups.push({ title: 'Channels', items: channels });
  if (customItems.length) groups.push({ title: 'Custom playlists', items: customItems });
  const favItems = iptvFavList(null)
    .filter((f) => ((f.name || '') + ' ' + (f.group || '')).toLowerCase().includes(q)
      && !customKeys.has('iptv:' + f.playlistId + '\u0001' + f.itemId))
    .slice(0, 8)
    .map((f) => {
      const siblings = iptvFavList(f.playlistId).map(iptvFavItem);
      const at = siblings.findIndex((it) => String(it.id) === String(f.itemId));
      return {
        art: f.logo || '',
        name: f.name || 'Channel',
        sub: [f.playlistTitle || 'IPTV', f.group, 'Favourite'].filter(Boolean).join(' · '),
        healthKey: { kind: 'iptv', playlistId: f.playlistId, id: f.itemId },
        addEntry: customEntryForIptv(iptvFavItem(f), f.playlistId, f.playlistTitle),
        action: () => playIptvItem(iptvFavItem(f), 'live', f.playlistTitle || 'IPTV', f.playlistId,
          iptvZapContext(siblings, f.playlistTitle || 'IPTV', f.playlistId, Math.max(0, at))),
      };
    });
  if (favItems.length) groups.push({ title: 'Favourites', items: favItems });
  const highlights = (!sourceHasHighlights() ? [] : state.highlights)
    .filter((h) => {
      const f = hlFields(h);
      return [f.title, f.t1, f.t2, f.tourn].join(' ').toLowerCase().includes(q);
    })
    .slice(0, 8)
    .map((h) => {
      const f = hlFields(h);
      return {
        art: f.thumb || '',
        name: f.title,
        sub: [f.tourn, f.date ? String(f.date).slice(0, 10) : ''].filter(Boolean).join(' · '),
        action: () => playHighlight(h),
      };
    });
  if (highlights.length) groups.push({ title: 'Highlights', items: highlights });
  return groups;
}
function gsRender(groups, query, iptvPending) {
  const box = els.globalSearchResults;
  if (!box) return;
  gsItems = [];
  box.innerHTML = '';
  const frag = document.createDocumentFragment();
  groups.forEach((g) => {
    if (!g.items.length) return;
    const group = document.createElement('div');
    group.className = 'gs-group';
    const title = document.createElement('div');
    title.className = 'gs-group-title';
    title.textContent = g.title;
    group.appendChild(title);
    g.items.forEach((item) => {
      const idx = gsItems.length;
      gsItems.push(item);
      const row = document.createElement('button');
      row.type = 'button';
      const hk = item.healthKey || null;
      const rowOffline = item.offline
        || (hk && cardOfflineFor(hk.kind, hk.playlistId, hk.id, hk.feedStreams));
      row.className = 'gs-row' + (idx === gsActive ? ' active' : '')
        + (rowOffline ? ' is-offline' : '');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(idx === gsActive));
      const artLetter = esc(String(item.name || '?').trim().charAt(0).toUpperCase() || '?');
      row.innerHTML = `<span class="gs-art" aria-hidden="true">${item.art
          ? `<img src="${esc(item.art)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML='${artLetter}'">`
          : artLetter}</span>`
        + `<span class="gs-row-main"><span class="gs-row-name" style="display:block">${esc(item.name)}</span>`
        + (item.sub ? `<span class="gs-row-sub" style="display:block">${esc(item.sub)}</span>` : '')
        + '</span>'
        + (hk
          ? latBadgeHtml(hk.kind, hk.playlistId, hk.id,
            { inline: true, feedStreams: hk.feedStreams, feedSource: hk.feedSource })
          : item.offline
            ? '<span class="lat-badge inline offline">Offline</span>' : '')
        + (item.addEntry ? '<span class="gs-pl"></span>' : '');
      if (item.addEntry) {
        // Design B consistency: same kebab as the cards, holding
        // Add to playlist (the row's only secondary action).
        const slot = row.querySelector('.gs-pl');
        if (slot) {
          slot.appendChild(kebabButton(item.name, () => [{
            label: 'Add to playlist', icon: LIST_PLUS_SVG,
            onSelect: () => { gsClose(); openAddToPlaylistPicker(item.addEntry); },
          }]));
        }
      }
      row.addEventListener('mouseenter', () => gsSetActive(idx));
      row.addEventListener('click', () => gsActivate(idx));
      group.appendChild(row);
    });
    frag.appendChild(group);
  });
  if (!gsItems.length) {
    const empty = document.createElement('div');
    empty.className = 'gs-empty';
    empty.textContent = iptvPending
      ? 'Searching…'
      : `No results for “${query.trim()}”.`;
    frag.appendChild(empty);
  }
  box.appendChild(frag);
  box.classList.remove('hidden');
  if (els.globalSearchInput) els.globalSearchInput.setAttribute('aria-expanded', 'true');
  // Search rows carry health chips too: measure the visible ones
  // under the same viewport/cache discipline as the cards.
  scheduleLatencyMeasure();
}
function gsSetActive(idx) {
  gsActive = idx;
  if (!els.globalSearchResults) return;
  els.globalSearchResults.querySelectorAll('.gs-row').forEach((row, i) => {
    row.classList.toggle('active', i === idx);
    row.setAttribute('aria-selected', String(i === idx));
    if (i === idx && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  });
}
function gsActivate(idx) {
  const item = gsItems[idx];
  if (!item) return;
  if (els.globalSearchInput) addRecentSearch(els.globalSearchInput.value);
  gsClose();
  closeSearchBar();
  if (els.globalSearchInput) els.globalSearchInput.blur();
  item.action();
}
/* Recent searches (AniFam store.js): newest first, capped at 8,
   plain strings in localStorage. */
const RECENT_SEARCH_KEY = 'vertex.recent-searches';
function getRecentSearches() {
  try {
    const rows = JSON.parse(localStorage.getItem(RECENT_SEARCH_KEY) || '[]');
    return Array.isArray(rows) ? rows.filter((q) => typeof q === 'string') : [];
  } catch { return []; }
}
function addRecentSearch(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return;
  const rows = getRecentSearches().filter((r) => r.toLowerCase() !== q.toLowerCase());
  rows.unshift(q);
  try { localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(rows.slice(0, 8))); } catch { /* private mode */ }
}
function clearRecentSearches() {
  try { localStorage.removeItem(RECENT_SEARCH_KEY); } catch { /* private mode */ }
}
const CLOCK_ICO_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12l3.1 1.9"/></svg>';
function renderRecentSearches() {
  const box = els.globalSearchResults;
  const form = document.getElementById('searchform');
  if (!box || (form && !form.classList.contains('open'))) return false;
  const recent = getRecentSearches();
  if (!recent.length) { gsClose(); return false; }
  gsItems = [];
  gsActive = -1;
  box.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'suggest-head';
  const headLabel = document.createElement('span');
  headLabel.textContent = 'Recent searches';
  const clearBtn = document.createElement('button');
  clearBtn.className = 'recent-clear';
  clearBtn.type = 'button';
  clearBtn.textContent = 'Clear';
  clearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    clearRecentSearches();
    gsClose();
    if (els.globalSearchInput) els.globalSearchInput.focus();
  });
  head.appendChild(headLabel);
  head.appendChild(clearBtn);
  box.appendChild(head);
  recent.forEach((q) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'gs-row recent';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    row.innerHTML = `<span class="recent-ico" aria-hidden="true">${CLOCK_ICO_SVG}</span>`
      + `<span class="gs-row-main"><span class="gs-row-name" style="display:block">${esc(q)}</span></span>`;
    row.addEventListener('click', () => {
      if (els.globalSearchInput) els.globalSearchInput.value = q;
      gsRun(q);
    });
    box.appendChild(row);
  });
  box.classList.remove('hidden');
  if (els.globalSearchInput) els.globalSearchInput.setAttribute('aria-expanded', 'true');
  return true;
}
/* Expanding bar (AniFam openSearch/closeSearch): query is kept, so
   reopening restores what was typed. */
function openSearchBar() {
  const form = document.getElementById('searchform');
  if (!form || form.classList.contains('open')) return;
  form.classList.add('open');
  const tog = document.getElementById('searchToggle');
  if (tog) tog.setAttribute('aria-expanded', 'true');
  if (els.globalSearchInput) {
    els.globalSearchInput.focus();
    els.globalSearchInput.select();
  }
}
function closeSearchBar() {
  const form = document.getElementById('searchform');
  if (!form || !form.classList.contains('open')) return;
  form.classList.remove('open');
  const tog = document.getElementById('searchToggle');
  if (tog) tog.setAttribute('aria-expanded', 'false');
  gsClose();
}
async function gsRun(rawQuery) {
  const seq = ++gsSeq;
  const src = state.source;
  const q = rawQuery.trim().toLowerCase();
  if (!q) { gsClose(); return; }
  gsEnsureLoaded();
  gsActive = -1;
  let groups = gsLocalGroups(q);
  gsRender(groups, rawQuery, true);
  try {
    const hits = await invoke('search_iptv', { query: rawQuery.trim() });
    if (seq !== gsSeq || src !== state.source) return;
    const iptvItems = (Array.isArray(hits) ? hits : [])
      // Favourites and custom-playlist channels already listed
      // from the local stores: no duplicates.
      .filter((hit) => !isIptvFav(hit.playlistId, hit.itemId)
        && !customPlaylistsContaining(
          'iptv:' + hit.playlistId + '\u0001' + hit.itemId).length)
      .slice(0, 8).map((hit) => ({
      art: hit.logo || '',
      name: hit.name || 'Channel',
      sub: [hit.playlistName, hit.group].filter(Boolean).join(' · '),
      healthKey: (hit.kind || 'live') === 'live'
        ? { kind: 'iptv', playlistId: hit.playlistId, id: hit.itemId } : null,
      addEntry: (hit.kind || 'live') === 'live'
        ? customEntryForIptv(
          { id: hit.itemId, name: hit.name, group: hit.group },
          hit.playlistId, hit.playlistName)
        : null,
      action: () => playIptvItem(
        { id: hit.itemId, name: hit.name, group: hit.group },
        hit.kind || 'live', hit.playlistName || 'IPTV', hit.playlistId),
    }));
    if (iptvItems.length) {
      // IPTV sits between Channels and Highlights.
      const at = groups.findIndex((g) => g.title === 'Highlights');
      const group = { title: 'IPTV', items: iptvItems };
      if (at < 0) groups.push(group);
      else groups.splice(at, 0, group);
    }
    gsRender(groups, rawQuery, false);
  } catch {
    if (seq === gsSeq && src === state.source) gsRender(groups, rawQuery, false);
  }
}
function wireGlobalSearch() {
  const input = els.globalSearchInput;
  if (!input) return;
  const form = document.getElementById('searchform');
  const toggle = document.getElementById('searchToggle');
  const closeBtn = document.getElementById('searchClose');
  if (toggle) toggle.addEventListener('click', () => {
    if (form && form.classList.contains('open')) { closeSearchBar(); input.blur(); }
    else openSearchBar();
  });
  if (closeBtn) closeBtn.addEventListener('click', () => { closeSearchBar(); input.blur(); });
  if (form) form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (gsItems.length) gsActivate(gsActive >= 0 ? gsActive : 0);
  });
  const debounced = debounce((v) => {
    if (v.trim().length < 2) { renderRecentSearches(); return; }
    gsRun(v);
  }, 150);
  input.addEventListener('input', () => debounced(input.value));
  input.addEventListener('focus', () => {
    gsEnsureLoaded();
    if (input.value.trim().length < 2) renderRecentSearches();
    else gsRun(input.value);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!gsItems.length) return;
      const next = e.key === 'ArrowDown'
        ? Math.min(gsActive + 1, gsItems.length - 1)
        : Math.max(gsActive - 1, 0);
      gsSetActive(next);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      gsActivate(gsActive >= 0 ? gsActive : 0);
    } else if (e.key === 'Escape') {
      /* AniFam layering: first Esc dismisses suggestions, second
         closes the bar (query kept). preventDefault stops the
         search input clearing itself natively. */
      e.preventDefault();
      e.stopPropagation();
      debounced.cancel();
      if (els.globalSearchResults && !els.globalSearchResults.classList.contains('hidden')) {
        gsClose();
      } else {
        closeSearchBar();
        input.blur();
      }
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!els.globalSearchResults || els.globalSearchResults.classList.contains('hidden')) return;
    if (e.target && e.target.closest
        && (e.target.closest('#searchform') || e.target.closest('.card-menu'))) return;
    gsClose();
  });
}

// --- settings: buffer / proxy / highlight cache / updates ---------------------
function applyBufferPref() {
  const P = playerApi();
  if (P && typeof P.setBufferPref === 'function') {
    try { P.setBufferPref(state.bufferPref); } catch { /* player stub */ }
  }
}

let proxyDirty = false;
function setProxyStatus(msg) {
  if (els.proxyStatus) els.proxyStatus.textContent = msg;
}
async function loadProxySettings() {
  if (!els.proxyEnabled || proxyDirty) return;
  try {
    const s = await invoke('get_proxy_settings');
    els.proxyEnabled.checked = !!s.enabled;
    els.proxyKind.value = s.kind === 'socks5' ? 'socks5' : 'http';
    els.proxyHost.value = s.host || '';
    els.proxyPort.value = s.port || 8080;
    els.proxyUsername.value = s.username || '';
    els.proxyPassword.value = '';
    els.proxyPassword.placeholder = s.hasPassword
      ? 'Leave blank to keep current password' : 'Optional';
    setProxyStatus('');
  } catch (e) {
    setProxyStatus('Could not load proxy settings: ' + (e && e.message ? e.message : e));
  }
}
async function saveProxySettings() {
  const port = parseInt(els.proxyPort.value, 10);
  const host = els.proxyHost.value.trim();
  if (els.proxyEnabled.checked && !host) {
    setProxyStatus('Enter a proxy host, or turn the proxy off.');
    return;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    setProxyStatus('Port must be between 1 and 65535.');
    return;
  }
  if (els.proxySave) els.proxySave.disabled = true;
  setProxyStatus('Saving…');
  try {
    await invoke('set_proxy_settings', {
      settings: {
        enabled: els.proxyEnabled.checked,
        kind: els.proxyKind.value,
        host,
        port,
        username: els.proxyUsername.value.trim(),
        // Blank keeps the stored password (it is never sent here).
        password: els.proxyPassword.value ? els.proxyPassword.value : null,
      },
    });
    proxyDirty = false;
    els.proxyPassword.value = '';
    setProxyStatus('Proxy settings saved.');
  } catch (e) {
    setProxyStatus('Could not save proxy settings: ' + (e && e.message ? e.message : e));
  } finally {
    if (els.proxySave) els.proxySave.disabled = false;
  }
}

function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
  if (v < 1024 * 1024 * 1024) return (v / (1024 * 1024)).toFixed(1) + ' MB';
  return (v / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}
async function loadHighlightCacheInfo() {
  if (!els.highlightCacheInfo) return;
  try {
    const info = await invoke('highlight_cache_info');
    const count = info.count || 0;
    els.highlightCacheInfo.textContent = count
      ? `${count} highlight${count === 1 ? '' : 's'} · ${fmtBytes(info.bytes)} of ${fmtBytes(info.capBytes)}`
      : 'No highlights downloaded.';
  } catch (e) {
    els.highlightCacheInfo.textContent = 'Cache info unavailable: ' + (e && e.message ? e.message : e);
  }
}

// --- backup export / import (Settings > Backup) ------------------------------
// Export/import of everything already loaded (matches, channels,
// servers, IPTV playlists + catalogs) via the Rust
// export_loaded_data / import_loaded_data commands. Export
// downloads the backup file; import merges into the loaded lists
// (never replaces them) and the lists reload behind the toast.
// The backup contains private stream links, so the card warns to
// keep the file private and the file content is never logged or
// shown here.
function backupFileName() {
  const d = new Date();
  const pad = (n) => (n < 10 ? '0' : '') + n;
  return 'vertextv-backup-' + d.getFullYear() + pad(d.getMonth() + 1)
    + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes())
    + '.json';
}
function setBackupStatus(msg) {
  if (els.backupStatus) els.backupStatus.textContent = msg;
}
function setBackupBusy(busy) {
  if (els.backupExport) els.backupExport.disabled = busy;
  if (els.backupImport) els.backupImport.disabled = busy;
}
async function exportBackup() {
  setBackupBusy(true);
  setBackupStatus('Preparing backup…');
  try {
    const result = await invoke('export_loaded_data', {});
    // Favourites (all four local stores) ride in the bundle.
    let bundle = null;
    try {
      bundle = typeof result === 'string' ? JSON.parse(result) : result;
    } catch { bundle = null; }
    if (bundle && typeof bundle === 'object') {
      bundle.favourites = collectFavouritesBackup();
    }
    const text = bundle && typeof bundle === 'object'
      ? JSON.stringify(bundle, null, 2)
      : (typeof result === 'string' ? result : JSON.stringify(result, null, 2));
    if (!text || text === 'null' || text === '{}') {
      throw new Error('nothing loaded to back up yet');
    }
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName();
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 4000);
    setBackupStatus('Backup downloaded — keep the file private.');
    toast('Backup exported — keep the file private.');
  } catch (e) {
    const msg = e && e.message ? e.message : String(e || 'failed');
    setBackupStatus('Export failed: ' + msg);
    toast('Export failed: ' + msg);
  } finally {
    setBackupBusy(false);
  }
}
function backupImportMessage(result, favCounts) {
  const parts = [];
  const pl = (result && result.iptv_playlists) || {};
  if (pl.total) parts.push(pl.total + ' playlists');
  const cat = (result && result.catalogs) || {};
  if (cat.items_total) parts.push(cat.items_total + ' IPTV items');
  const links = (result && result.stream_links) || {};
  if (links.total) parts.push(links.total + ' stream links');
  const favAdded = favCounts
    ? favCounts.favourites + favCounts.teams + favCounts.iptv
      + favCounts.custom : 0;
  if (favAdded) parts.push(favAdded + ' favourites');
  return parts.length
    ? 'Backup merged — ' + parts.join(', ') + '. Nothing was removed.'
    : 'Backup imported — lists merged. Nothing was removed.';
}
async function importBackupText(text) {
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  if (!parsed || typeof parsed !== 'object'
      || parsed.format !== 'vertextv-loaded-data') {
    setBackupStatus('Not a VertexTV backup file.');
    toast('That file is not a VertexTV backup.');
    return;
  }
  setBackupBusy(true);
  setBackupStatus('Importing backup…');
  try {
    const result = await invoke('import_loaded_data', { content: text });
    const favCounts = mergeFavouritesBackup(parsed.favourites);
    const msg = backupImportMessage(result, favCounts);
    setBackupStatus(msg);
    toast(msg);
    // Lists reload behind the toast; imported data unions in.
    state.loaded = { ...state.loaded, home: false, channels: false };
    loadEvents(true, true);
    loadChannels(true, true);
    loadIptvPlaylists();
  } catch (e) {
    const msg = e && e.message ? e.message : String(e || 'failed');
    setBackupStatus('Import failed: ' + msg);
    toast('Import failed: ' + msg);
  } finally {
    setBackupBusy(false);
  }
}

// --- refresh / settings --------------------------------------------------------

let refreshInFlight = false;
async function refreshAll() {
  if (refreshInFlight) return;
  refreshInFlight = true;
  els.refresh.disabled = true;
  els.refresh.classList.add('spinning');
  // Single network round, visible page only: the force load itself
  // bypasses feed cache (no sequential feed-refresh + load).
  // Spinner capped at 1.5 s; slower work finishes behind the page.
  const work = (async () => {
    if (state.tab === 'scores') await loadScores(true);
    else if (state.tab === 'channels') { state.loaded.channels = false; await loadChannels(true); }
    else if (state.tab === 'highlights') { state.loaded.highlights = false; await loadHighlights(true); }
    else if (state.tab === 'iptv') await loadIptvPlaylists();
    else { state.loaded.home = false; await loadEvents(true); }
  })();
  try {
    await Promise.race([work, new Promise((r) => setTimeout(r, 1500))]);
  } finally {
    els.refresh.disabled = false;
    els.refresh.classList.remove('spinning');
  }
  work.then(() => toast(`${sourceName()} feeds refreshed.`))
    .catch(() => {})
    .finally(() => { refreshInFlight = false; });
}

function applySettingsToPlayer() {
  const P = playerApi();
  if (P && P.setQualityPref) P.setQualityPref(state.qualityPref, state.forceLow);
  applyBufferPref();
}

// --- wiring -------------------------------------------------------------------

wireWatchPage();
wireWatchPlayerHooks();
els.sideTabs.forEach((b) => b.addEventListener('click', () => goTab(b.dataset.tab)));
document.querySelectorAll('.side-match').forEach((b) => b.addEventListener('click', () => {
  // From the watch page a sidebar filter is a navigate-away:
  // home (mini) first, then the filter applies there.
  if (watchMounted()) goTab('home');
  setStatusFilter(b.dataset.status);
}));
if (els.scoreChips) {
  els.scoreChips.querySelectorAll('.score-chip').forEach((b) =>
    b.addEventListener('click', () => {
      state.scoreFilter = b.dataset.scoreFilter;
      state.scoresCap = 60;
      syncScoreControls();
      renderScores();
      // Cricket (and All/Live with it) loads lazily on first
      // need for this date; five-minute cache after that.
      if (cricketWanted() && !cricketFresh(scoresDateKey(state.scoreDateOffset))) {
        ensureCricket(false);
      }
      scheduleNavReplace();
    }));
}
if (els.scoreRetryNow) {
  els.scoreRetryNow.addEventListener('click', retrySofascoreNow);
}
syncScoreControls();
// Highlights page search (created here — index.html ships only
// Channels / IPTV). Home has ONE search: the titlebar AniFam
// expanding search (user 2026-12-22 23:21 — the greeting-row
// duplicate field confused, removed). els.homeSearch stays null;
// clearPageSearch/setPageSearchValue are null-safe.
els.homeSearch = null;
els.homeSearchClear = null;
if (els.viewHighlights && !$('hlSearch')) {
  const row = document.createElement('div');
  row.className = 'filter-row';
  row.appendChild(makePageSearch('hlSearch', 'Search highlights…', 'Search highlights'));
  els.viewHighlights.insertBefore(row, els.viewHighlights.firstChild);
}
els.hlSearch = $('hlSearch');
els.hlSearchClear = $('hlSearchClear');
wirePageSearch(els.hlSearch, els.hlSearchClear, (value) => {
  state.hlQuery = value;
  state.hlShown = 400;
  renderHighlights();
  scheduleNavReplace();
});
wirePageSearch(els.channelSearch, els.channelSearchClear, (value) => {
  state.channelQuery = value;
  if (value.trim()) state.channelView = 'list';
  else if (state.channelCategory === 'all') state.channelView = 'boxes';
  else if (state.source === 'meda' && !state.channelBroadcaster) state.channelView = 'broadcasters';
  renderChannels();
  scheduleNavReplace();
});
wirePageSearch(els.iptvSearch, els.iptvSearchClear, (value) => {
  state.iptv.query = value;
  if (state.iptv.browse) renderIptvBrowse();
  scheduleNavReplace();
});
wireGlobalSearch();
/* Scroll frost (AniFam .lifted): home and watch share .app-main. */
if (els.mainScroll && els.topbar) {
  let liftRaf = 0;
  els.mainScroll.addEventListener('scroll', () => {
    if (liftRaf) return;
    liftRaf = requestAnimationFrame(() => {
      liftRaf = 0;
      els.topbar.classList.toggle('lifted', els.mainScroll.scrollTop > 6);
    });
  }, { passive: true });
}
/* Settings sheet opened (shell.js): refresh proxy + cache rows. */
document.addEventListener('vertex:settings-opened', () => {
  loadProxySettings();
  loadHighlightCacheInfo();
});
els.refresh.addEventListener('click', refreshAll);
// Titlebar Back/Forward take the same transient-layer-first path
// as Alt+arrows / mouse side buttons, so Back from a menu/sheet
// closes that layer before history moves.
if (els.btnBack) els.btnBack.addEventListener('click', navBackAction);
if (els.btnForward) els.btnForward.addEventListener('click', navForwardAction);
// Mini restore moves the nav pointer onto the player entry (the
// player's own handler exits mini; registration order makes this
// run after it — either order lands in the same place).
const miniRestoreBtn = $('p-mini-restore');
if (miniRestoreBtn) miniRestoreBtn.addEventListener('click', () => restorePlayerEntry());
const miniBtn = $('p-mini');
if (miniBtn) {
  miniBtn.addEventListener('click', () => {
    if (!isMiniOpen() && navStack[navIdx] && navStack[navIdx].kind !== 'player') {
      restorePlayerEntry();
    }
  });
}
// Global back/forward: Alt+arrows, BrowserBack/Forward keys, mouse
// side buttons 3/4. Transient layers first (navBackAction). The
// player's own BrowserBack handler preventDefaults, so a full-player
// BrowserBack closes once, never twice. Ctrl+K focuses search.
window.addEventListener('keydown', async (e) => {
  // F11: native window fullscreen toggle (user order 2026-12-10).
  // F11 again restores the previous size/position (OS/Tauri
  // setFullscreen(false) restores the pre-fullscreen geometry,
  // including maximised state). AniFam layering: F11 STACKS over
  // player element fullscreen — it never exits element fullscreen
  // first, so F (element) and F11 (window) unwind independently.
  if (e.key === 'F11' && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    if (e.repeat) return;
    try {
      const w = tbWindow();
      if (w && typeof w.setFullscreen === 'function') {
        const fs = typeof w.isFullscreen === 'function' ? await w.isFullscreen() : false;
        await w.setFullscreen(!fs);
        // Pure player fullscreen: player hides app title bar /
        // window controls / sidebar while F11 is over a full
        // player, and restores them when F11 unwinds. Element
        // fullscreen is never touched here (independent layers).
        const P = window.VertexPlayer;
        if (P && typeof P.setWindowFullscreen === 'function') {
          P.setWindowFullscreen(!fs);
        }
        syncTbWinMaxSoon();
      }
    } catch { /* no window api */ }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
    // Titlebar search is visible in the watch slot; only a detached
    // full player / fullscreen hides it.
    if (document.fullscreenElement) return;
    if (isFullOpen() && !watchMounted()) return;
    e.preventDefault();
    openSearchBar();
    if (els.globalSearchInput) {
      els.globalSearchInput.focus();
      if (els.globalSearchInput.select) els.globalSearchInput.select();
    }
    return;
  }
  if (e.defaultPrevented) return;
  const back = (e.altKey && e.key === 'ArrowLeft') || e.key === 'BrowserBack';
  const fwd = (e.altKey && e.key === 'ArrowRight') || e.key === 'BrowserForward';
  if (!back && !fwd) return;
  e.preventDefault();
  if (back) navBackAction();
  else navForwardAction();
});
/* AniFam layer stack (slice 3B).
   Esc: popover > dialog > settings > suggest > search > field >
   player (the player's own capture handler owns the last step;
   this handler only claims layers above it and stops there).
   Ctrl+W: dialog > settings > mini/watch. */
function closeTopDialog() {
  const v = VAF();
  if (v && v.isModalOpen()) { v.closeModal(); return true; }
  if (isCustomPickerOpen()) { closeCustomPicker(); return true; }
  if (isCatchupOpen()) { closeCatchup(); return true; }
  const reset = document.getElementById('resetModal');
  if (reset && !reset.hidden) {
    const cancel = document.getElementById('resetCancel');
    if (cancel) cancel.click(); else reset.hidden = true;
    return true;
  }
  if (document.querySelector('.upd-backdrop')) {
    /* The updater owns its Esc semantics (download cancel). */
    document.dispatchEvent(new KeyboardEvent('keydown',
      { key: 'Escape', bubbles: true, cancelable: true }));
    return true;
  }
  return false;
}
function settingsIsOpen() {
  return !!(window.VertexShell && window.VertexShell.isSettingsOpen
    && window.VertexShell.isSettingsOpen());
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'w' || e.key === 'W')) {
    e.preventDefault();
    if (closeTopDialog()) return;
    if (settingsIsOpen()) { window.VertexShell.closeSettings(); return; }
    if (isMiniOpen()) { const P = playerApi(); if (P && P.close) P.close(); return; }
    if (isScoreMatchOpen()) { closeScoreMatch(true); return; }
    if (watchMounted() || isFullOpen()) { navBackAction(); }
    return;
  }
  if (e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
  const v = VAF();
  /* popover */
  if (isCardMenuOpen()) { e.preventDefault(); e.stopPropagation(); closeCardMenu(true); return; }
  if (isSourceMenuOpen()) { e.preventDefault(); e.stopPropagation(); closeSourceMenu(true); return; }
  if (v && v.isMenuOpen()) { e.preventDefault(); e.stopPropagation(); v.closeMenus(); return; }
  /* dialog (updater/reset keep their own Esc semantics) */
  if (document.querySelector('.upd-backdrop')) return;
  const reset = document.getElementById('resetModal');
  if (reset && !reset.hidden) return; /* shell closes reset first */
  if (closeTopDialog()) { e.preventDefault(); e.stopPropagation(); return; }
  /* settings (its dropdown / search text keep first Esc) */
  if (settingsIsOpen()) {
    if (document.querySelector('.pf-dd[data-open="true"]')) return;
    const si = document.getElementById('settingsSearchInput');
    if (si && document.activeElement === si && si.value) return;
    e.preventDefault(); e.stopPropagation();
    window.VertexShell.closeSettings();
    return;
  }
  /* suggest, then search */
  if (els.globalSearchResults && !els.globalSearchResults.classList.contains('hidden')) {
    e.preventDefault(); e.stopPropagation(); gsClose(); return;
  }
  const form = document.getElementById('searchform');
  if (form && form.classList.contains('open')) {
    e.preventDefault(); e.stopPropagation(); closeSearchBar();
    if (els.globalSearchInput) els.globalSearchInput.blur();
    return;
  }
  /* scores match page: Esc returns to the list */
  if (isScoreMatchOpen()) {
    e.preventDefault(); e.stopPropagation(); closeScoreMatch(true); return;
  }
  /* field: page-search boxes clear their text first (their own
     handler); an empty field just blurs. Player keeps the rest. */
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') && !ae.value) {
    e.preventDefault(); e.stopPropagation(); ae.blur();
  }
}, true);

/* Gamepad (AniFam gamepad.js): zero cost with no pad connected.
   LB/RB zap in the player; X queues multi-view when the current
   stream can be queued, else cycles aspect. */
(function initPad() {
  const v = VAF();
  if (!v) return;
  const P = () => playerApi();
  v.initGamepad({
    isPlayerOpen: () => isFullOpen(),
    isMini: () => isMiniOpen(),
    isWatchOpen: () => watchMounted(),
    goBack: () => navBackAction(),
    playerToggle: () => { const p = P(); if (p && p._toggle) p._toggle(); },
    playerClose: () => { const p = P(); if (p && p.close) p.close(); },
    playerSeek: (d) => {
      const vid = document.getElementById('video');
      if (vid && isFinite(vid.duration)) {
        vid.currentTime = Math.max(0, Math.min(vid.duration, vid.currentTime + d));
      }
    },
    playerVolume: (d) => {
      const vid = document.getElementById('video');
      if (vid) { vid.volume = Math.max(0, Math.min(1, vid.volume + d)); vid.muted = vid.volume === 0; }
    },
    playerPrev: () => { if (window.__zap) window.__zap.prev(); },
    playerNext: () => { if (window.__zap) window.__zap.next(); },
    playerExtra: () => {
      const play = watchSession.play;
      const p = P();
      if (play && window.MultiView && typeof window.MultiView.add === 'function'
          && Array.isArray(play.streams) && play.streams.length) {
        addToMultiView({
          title: play.title, sub: play.sub,
          resolve: () => {
            const opt = play.streams[play.index || 0];
            return opt && opt.resolve ? opt.resolve() : Promise.reject(new Error('no server'));
          },
        });
      } else if (p && p._cycleAspect) p._cycleAspect(1);
    },
    playerSettings: () => {
      const p = P();
      if (p && p._openMenu) p._openMenu();
      else if (p && p.openMenu) p.openMenu();
    },
    playerFullscreen: () => { const p = P(); if (p && p._toggleFullscreen) p._toggleFullscreen(); },
  });
  /* Diagnostics: first frame + player-reported failure. */
  const vid = document.getElementById('video');
  if (vid) {
    vid.addEventListener('playing', () => {
      if (diagAttemptId != null) v.markPlaybackPlaying(diagAttemptId);
    });
  }
  const p = P();
  if (p && typeof p._showErrorWith === 'function' && !p._vafDiagWrapped) {
    p._vafDiagWrapped = true;
    const orig = p._showErrorWith.bind(p);
    p._showErrorWith = function (title, body, force) {
      if (diagAttemptId != null) {
        v.failPlayback(diagAttemptId, '', String(title || 'Playback failed'),
          { detail: String(body || '') });
      } else {
        v.logError('playback', String(title || 'Playback failed'));
      }
      return orig(title, body, force);
    };
  }
})();
window.addEventListener('mousedown', (e) => {
  if (e.button === 3 || e.button === 4) {
    e.preventDefault();
    if (e.button === 3) navBackAction();
    else navForwardAction();
  }
});
window.addEventListener('auxclick', (e) => {
  if (e.button === 3 || e.button === 4) e.preventDefault();
});
els.qualityPref.value = state.qualityPref;
els.forceLow.checked = state.forceLow;
els.qualityPref.addEventListener('change', () => {
  state.qualityPref = els.qualityPref.value;
  localStorage.setItem('vertex.quality', state.qualityPref);
  applySettingsToPlayer();
  toast('Preferred quality: ' + (state.qualityPref === 'auto' ? 'Auto' : state.qualityPref + 'p'));
});
els.forceLow.addEventListener('change', () => {
  state.forceLow = els.forceLow.checked;
  localStorage.setItem('vertex.forceLow', state.forceLow ? '1' : '0');
  applySettingsToPlayer();
  toast(state.forceLow ? 'Force low quality on' : 'Force low quality off');
});
if (els.bufferPref) {
  els.bufferPref.value = ['low', 'balanced', 'high'].includes(state.bufferPref)
    ? state.bufferPref : 'balanced';
  state.bufferPref = els.bufferPref.value;
  els.bufferPref.addEventListener('change', () => {
    state.bufferPref = els.bufferPref.value;
    try { localStorage.setItem('vertex.bufferPref', state.bufferPref); } catch { /* private mode */ }
    applyBufferPref();
    toast('Buffer size: ' + state.bufferPref);
  });
}
if (els.favTeamNotify) {
  els.favTeamNotify.checked = state.favTeamNotify;
  els.favTeamNotify.addEventListener('change', () => {
    state.favTeamNotify = els.favTeamNotify.checked;
    try { localStorage.setItem('vertex.favTeamNotify', state.favTeamNotify ? '1' : '0'); } catch { /* private mode */ }
    toast(state.favTeamNotify
      ? 'Favourite team notifications on — before kickoff and when the match goes live.'
      : 'Favourite team notifications off.');
    if (state.favTeamNotify) { syncAutoReminders(); checkReminders(); }
  });
}
[els.proxyEnabled, els.proxyKind, els.proxyHost, els.proxyPort, els.proxyUsername, els.proxyPassword]
  .forEach((el) => {
    if (el) el.addEventListener('input', () => { proxyDirty = true; });
    if (el) el.addEventListener('change', () => { proxyDirty = true; });
  });
if (els.proxySave) els.proxySave.addEventListener('click', saveProxySettings);
if (els.backupExport) els.backupExport.addEventListener('click', exportBackup);
if (els.backupImport && els.backupFile) {
  els.backupImport.addEventListener('click', () => els.backupFile.click());
  els.backupFile.addEventListener('change', async () => {
    const file = els.backupFile.files && els.backupFile.files[0];
    els.backupFile.value = '';
    if (!file) return;
    if (file.size > 128 * 1024 * 1024) {
      setBackupStatus('Backup file is too large.');
      toast('That backup file is too large.');
      return;
    }
    try {
      const text = file.text ? await file.text() : await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });
      await importBackupText(text);
    } catch {
      setBackupStatus('Could not read that file.');
      toast('Could not read that file.');
    }
  });
}
if (els.highlightCacheClear) {
  els.highlightCacheClear.addEventListener('click', async () => {
    els.highlightCacheClear.disabled = true;
    try {
      await invoke('clear_highlight_cache');
      hlCacheState.clear();
      hlProgress.clear();
      if (state.loaded.highlights) renderHighlights();
      await loadHighlightCacheInfo();
      toast('Highlight cache cleared.');
    } catch (e) {
      toast('Could not clear highlight cache: ' + (e && e.message ? e.message : e));
    } finally {
      els.highlightCacheClear.disabled = false;
    }
  });
}
if (els.updateCheckBtn) {
  els.updateCheckBtn.addEventListener('click', async () => {
    // Updater.init() wires this button itself when the real updater
    // is present; this handler is the fallback for the stub, so a
    // click never checks twice.
    if (els.updateCheckBtn.dataset.updaterWired) return;
    if (els.updateStatus) els.updateStatus.textContent = 'Checking for updates…';
    try {
      const info = window.Updater && typeof window.Updater.check === 'function'
        ? await window.Updater.check(true) : null;
      // The updater owns #updateStatus when it writes there; only
      // fill the line when it left our placeholder untouched (stub).
      if (els.updateStatus && els.updateStatus.textContent === 'Checking for updates…') {
        els.updateStatus.textContent = info && info.available
          ? 'Update available' + (info.latest ? ': ' + info.latest : '') + '.'
          : 'You are up to date.';
      }
    } catch (e) {
      if (els.updateStatus) {
        els.updateStatus.textContent = 'Update check failed: ' + (e && e.message ? e.message : e);
      }
    }
  });
}

// --- IPTV wiring (v0.3.3) -----------------------------------------------------
// The two "add" buttons open the matching form; the empty-state
// buttons do the same. Each playlist row's Edit button opens the SAME
// form prefilled (openIptvEdit) with editing wording — state.iptv
// .editing holds the playlist id, null when adding. Forms validate in
// Rust (M3U fetch + parse, Xtream get_account_info) and report the
// error inline — nothing is stored until the server answers, so a
// failed edit leaves the stored playlist untouched, and Cancel never
// invokes anything. The Xtream password is never sent to this
// frontend: the edit form starts it blank, blank keeps the stored
// password, a typed one replaces it. The typed value is passed
// straight to the invoke; it is never kept in state or localStorage.

function iptvSetSelect(el, value, fallback) {
  el.value = [...el.options].some((o) => o.value === value) ? value : fallback;
}

// Reset both forms to their "New" state: blank fields, default
// options, add wording. Runs before an add form opens (so a cancelled
// edit never leaks its prefill into a new playlist) and after a save.
function iptvResetForms() {
  state.iptv.editing = null;
  els.m3uName.value = '';
  els.m3uUrl.value = '';
  els.m3uUa.value = '';
  els.m3uEnabled.checked = true;
  els.m3uFile.value = '';
  $('m3uFileRow').classList.remove('hidden');
  $('m3uFormTitle').textContent = 'New M3U playlist';
  $('btnM3uSave').textContent = 'Add playlist';
  $('btnM3uCancel').textContent = 'Back';
  els.xtName.value = '';
  els.xtUser.value = '';
  els.xtPass.value = '';
  els.xtPass.placeholder = '';
  $('xtPassDesc').textContent = 'Stored on this computer only, never shown or logged.';
  els.xtServer.value = '';
  els.xtDefaultUa.checked = true;
  els.xtEnabled.checked = true;
  els.xtInterval.value = 'daily';
  els.xtEnableChannels.checked = true;
  els.xtEnableMovies.checked = true;
  els.xtEnableSeries.checked = true;
  els.xtStreamType.value = 'ts';
  els.xtArchive.value = 'auto';
  els.xtLoadEpg.checked = true;
  els.xtAllGuides.checked = true;
  $('xtFormTitle').textContent = 'New Xtream Codes playlist';
  $('btnXtreamSave').textContent = 'Check account & add playlist';
  $('btnXtreamCancel').textContent = 'Back';
}

function iptvShowForm(which) {
  iptvResetForms();
  els.m3uError.classList.add('hidden');
  els.xtError.classList.add('hidden');
  showIptvSub(which);
  // The form is a nav place: Back returns to the list, Forward
  // re-opens the form (its DOM persists).
  const entry = viewEntry('iptv', which);
  entry.ui.editing = null;
  pushNav(entry);
}

// Edit: the same form as New, prefilled from the playlist's public
// view (which never carries a password). Presets edit like any
// other M3U playlist; if a preset's URL is edited away from the
// preset one, its restore row may reappear — by design.
function openIptvEdit(pl) {
  iptvResetForms();
  state.iptv.editing = pl.id;
  els.m3uError.classList.add('hidden');
  els.xtError.classList.add('hidden');
  if (pl.kind === 'xtream') {
    els.xtName.value = pl.title || '';
    els.xtUser.value = pl.username || '';
    // Always blank: blank keeps the stored password on save.
    els.xtPass.value = '';
    els.xtPass.placeholder = 'Leave blank to keep current password';
    $('xtPassDesc').textContent = 'Leave blank to keep the current password. Stored on this computer only, never shown or logged.';
    els.xtServer.value = pl.url || '';
    els.xtDefaultUa.checked = pl.use_default_ua !== false;
    els.xtEnabled.checked = pl.enabled !== false;
    iptvSetSelect(els.xtInterval, pl.update_interval, 'daily');
    els.xtEnableChannels.checked = pl.enable_channels !== false;
    els.xtEnableMovies.checked = pl.enable_movies !== false;
    els.xtEnableSeries.checked = pl.enable_series !== false;
    iptvSetSelect(els.xtStreamType, pl.stream_type, 'ts');
    iptvSetSelect(els.xtArchive, pl.archive_duration, 'auto');
    els.xtLoadEpg.checked = pl.load_epg !== false;
    els.xtAllGuides.checked = pl.use_all_guides !== false;
    $('xtFormTitle').textContent = 'Edit Xtream Codes playlist';
    $('btnXtreamSave').textContent = 'Save changes';
    $('btnXtreamCancel').textContent = 'Cancel';
    showIptvSub('xtream');
    pushNav(viewEntry('iptv', 'xtream'));
  } else {
    els.m3uName.value = pl.title || '';
    els.m3uUrl.value = pl.url || '';
    els.m3uUa.value = pl.user_agent || '';
    els.m3uEnabled.checked = pl.enabled !== false;
    // Editing re-fetches the URL; the file picker is add-only.
    $('m3uFileRow').classList.add('hidden');
    $('m3uFormTitle').textContent = 'Edit M3U playlist';
    $('btnM3uSave').textContent = 'Save changes';
    $('btnM3uCancel').textContent = 'Cancel';
    showIptvSub('m3u');
    pushNav(viewEntry('iptv', 'm3u'));
  }
}

// IPTV 3-dot menu (Option A, Android mirror): New custom/M3U/
 // Xtream and Custom playlists live in the top-right dropdown;
 // picking Custom playlists opens the custom section below the
 // source playlists. Playlists themselves sit at the very top.
function closeIptvMenu() {
  const wrap = $('iptvMenuWrap');
  if (!wrap || !wrap.classList.contains('open')) return false;
  wrap.classList.remove('open');
  $('btnIptvMenu').setAttribute('aria-expanded', 'false');
  return true;
}
$('btnIptvMenu').addEventListener('click', (e) => {
  e.stopPropagation();
  const wrap = $('iptvMenuWrap');
  const open = wrap.classList.toggle('open');
  $('btnIptvMenu').setAttribute('aria-expanded', open ? 'true' : 'false');
});
$('iptvMenu').addEventListener('click', () => closeIptvMenu());
document.addEventListener('click', (e) => {
  if (!e.target.closest('#iptvMenuWrap')) closeIptvMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeIptvMenu();
});
$('btnIptvCustomShow').addEventListener('click', () => {
  const sec = $('iptvCustomSec');
  const open = sec.classList.toggle('open');
  if (open) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Custom playlists wiring: create/rename form, league-list view.
$('btnCustomNew').addEventListener('click', () => openCustomForm(null, 'list'));
$('btnCustomEmptyNew').addEventListener('click', () => openCustomForm(null, 'list'));
$('btnCustomCancel').addEventListener('click', () => {
  customFormFor = undefined;
  if (customFormReturn === 'customBrowse' && state.iptv.customId) {
    customReplacePlace('customBrowse', state.iptv.customId);
  } else {
    customReplacePlace('list');
  }
});
$('btnCustomSave').addEventListener('click', saveCustomForm);
$('customName').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); saveCustomForm(); }
});
$('btnCustomBack').addEventListener('click', () => {
  iptvGoList();
  if (!state.loaded.iptv) loadIptvPlaylists();
  else renderIptvList();
});
$('btnCustomRename').addEventListener('click', () => {
  if (state.iptv.customId) openCustomForm(state.iptv.customId, 'customBrowse');
});
$('btnCustomDelete').addEventListener('click', (e) => {
  const pl = findCustomPlaylist(state.iptv.customId);
  if (!pl) return;
  const btn = e.currentTarget;
  // Two-step delete, same as the playlist rows.
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'Confirm delete?';
    setTimeout(() => {
      delete btn.dataset.armed;
      btn.textContent = 'Delete';
    }, 4000);
    return;
  }
  delete btn.dataset.armed;
  btn.textContent = 'Delete';
  deleteCustomPlaylist(pl.id);
  state.iptv.customId = null;
  afterCustomMutation();
  toast(`Deleted custom playlist ${pl.name}.`);
  customReplacePlace('list');
});
$('btnCustomEmptyChannels').addEventListener('click', () => goTab('channels'));
$('btnCustomEmptyPlaylists').addEventListener('click', () => {
  iptvGoList();
  if (!state.loaded.iptv) loadIptvPlaylists();
  else renderIptvList();
});
$('btnIptvAddM3u').addEventListener('click', () => iptvShowForm('m3u'));
$('btnIptvEmptyM3u').addEventListener('click', () => iptvShowForm('m3u'));
$('btnIptvAddXtream').addEventListener('click', () => iptvShowForm('xtream'));
$('btnIptvEmptyXtream').addEventListener('click', () => iptvShowForm('xtream'));
// Cancel/Back: no invoke, nothing stored — the playlist is untouched.
$('btnM3uCancel').addEventListener('click', () => { iptvResetForms(); iptvGoList(); loadIptvPlaylists(); });
$('btnXtreamCancel').addEventListener('click', () => { iptvResetForms(); iptvGoList(); loadIptvPlaylists(); });
$('btnIptvBack').addEventListener('click', () => { iptvGoList(); loadIptvPlaylists(); });
els.iptvSeg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
  state.iptv.kind = b.dataset.kind;
  state.iptv.openGroup = null;
  state.iptv.openSeries = null;
  renderIptvBrowse();
  scheduleNavReplace();
}));

$('btnM3uSave').addEventListener('click', async () => {
  const btn = $('btnM3uSave');
  const editingId = state.iptv.editing;
  const name = els.m3uName.value.trim();
  const url = els.m3uUrl.value.trim();
  const ua = els.m3uUa.value.trim();
  els.m3uError.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = editingId ? 'Saving…' : 'Adding…';
  try {
    let saved;
    const file = !editingId && els.m3uFile.files && els.m3uFile.files[0];
    if (editingId) {
      saved = await invoke('iptv_update_m3u', { id: editingId, title: name, url, userAgent: ua || null, enabled: els.m3uEnabled.checked });
    } else if (file) {
      const text = await file.text();
      saved = await invoke('iptv_add_m3u_text', { title: name, text, userAgent: ua || null, enabled: els.m3uEnabled.checked });
    } else {
      saved = await invoke('iptv_add_m3u', { title: name, url, userAgent: ua || null, enabled: els.m3uEnabled.checked });
    }
    toast(editingId ? `Playlist updated — ${saved.count} channels.` : `Playlist added — ${saved.count} channels.`);
    iptvResetForms();
    iptvFinishForm();
  } catch (e) {
    // Validation failed in Rust: the stored playlist is untouched and
    // the form (with its prefill) stays open for correction.
    els.m3uError.textContent = e && e.message ? e.message : String(e);
    els.m3uError.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = state.iptv.editing ? 'Save changes' : 'Add playlist';
  }
});

$('btnXtreamSave').addEventListener('click', async () => {
  const btn = $('btnXtreamSave');
  const editingId = state.iptv.editing;
  els.xtError.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Checking account…';
  try {
    const form = {
      title: els.xtName.value.trim(),
      username: els.xtUser.value.trim(),
      // Editing: blank keeps the stored password (Rust-side), a typed
      // password replaces it. Adding: required, checked in Rust.
      password: els.xtPass.value,
      server: els.xtServer.value.trim(),
      use_default_ua: els.xtDefaultUa.checked,
      enabled: els.xtEnabled.checked,
      update_interval: els.xtInterval.value,
      enable_channels: els.xtEnableChannels.checked,
      enable_movies: els.xtEnableMovies.checked,
      enable_series: els.xtEnableSeries.checked,
      stream_type: els.xtStreamType.value,
      archive_duration: els.xtArchive.value,
      load_epg: els.xtLoadEpg.checked,
      use_all_guides: els.xtAllGuides.checked,
    };
    const saved = editingId
      ? await invoke('iptv_update_xtream', { id: editingId, form })
      : await invoke('iptv_add_xtream', { form });
    const exp = saved.expires_at ? ' · expires ' + fmtDateTime(saved.expires_at) : ' · no expiry reported';
    toast(editingId ? `Playlist updated — ${saved.count} channels${exp}.` : `Playlist added — ${saved.count} channels${exp}.`);
    iptvResetForms();
    iptvFinishForm();
  } catch (e) {
    // Validation failed in Rust: the stored playlist is untouched and
    // the form (with its prefill) stays open for correction.
    els.xtError.textContent = e && e.message ? e.message : String(e);
    els.xtError.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = state.iptv.editing ? 'Save changes' : 'Check account & add playlist';
  }
});

/* Resume instant (Android v1.1.14 mirror, PC): snapshot tab +
   source + filters + scores date + scroll on hide/pagehide (and a
   cheap change-check interval), restore on cold boot so reopening
   lands on the same page instead of Home. */
const SESSION_KEY = 'vertex.session.v1';
const SESSION_CLEAN_KEY = 'vertex.session.clean.v1';
let crashRecovery = null;
const RESTORE_TABS = ['home', 'channels', 'scores', 'highlights', 'iptv', 'favourites'];
let lastSessionJson = '';
function saveSession() {
  try {
    const tab = RESTORE_TABS.includes(state.tab) ? state.tab : 'home';
    const snap = {
      tab,
      source: state.source,
      scroll: els.mainScroll ? Math.round(els.mainScroll.scrollTop || 0) : 0,
      statusFilter: state.statusFilter || 'live',
      sportFilter: state.sportFilter || 'all',
      scoreFilter: state.scoreFilter || 'all',
      scoreDateOffset: state.scoreDateOffset || 0,
      player: watchSession.play ? {
        key: watchSession.play.key || null,
        title: watchSession.play.title || '',
        sub: watchSession.play.sub || '',
        watch: watchSession.play.watch || null,
      } : null,
      ts: Date.now(),
    };
    const json = JSON.stringify(snap);
    const stable = json.replace(/"ts":\d+/, '"ts":0');
    if (stable === lastSessionJson) return;
    lastSessionJson = stable;
    localStorage.setItem(SESSION_KEY, json);
  } catch { /* best-effort */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveSession();
});
window.addEventListener('pagehide', () => { saveSession(); try { localStorage.setItem(SESSION_CLEAN_KEY, '1'); } catch {} });
setInterval(() => { if (!document.hidden) saveSession(); }, 2000);
function restoreSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    const wasClean = localStorage.getItem(SESSION_CLEAN_KEY) === '1';
    try { localStorage.setItem(SESSION_CLEAN_KEY, '0'); } catch {}
    if (!snap || Date.now() - (snap.ts || 0) > 12 * 3600 * 1000) return null;
    if (!wasClean && snap.player && snap.player.watch) crashRecovery = snap.player;
    const snapSource = ['crexify', 'maxliv', 'playz', 'meda', 'livxow'].includes(snap.source)
      ? snap.source : (snap.source ? 'livxow' : state.source);
    if (snapSource !== state.source) {
      state.source = snapSource;
      try { localStorage.setItem('vertex.source', snapSource); } catch { /* private mode */ }
      syncSourceUi();
    }
    if (snap.statusFilter) state.statusFilter = snap.statusFilter;
    if (snap.sportFilter) state.sportFilter = snap.sportFilter;
    if (snap.scoreFilter) state.scoreFilter = snap.scoreFilter;
    if (typeof snap.scoreDateOffset === 'number') {
      state.scoreDateOffset = Math.max(-30, Math.min(30, snap.scoreDateOffset));
    }
    return snap;
  } catch { return null; }
}

function recoverCrashedPlayer() {
  if (!crashRecovery) return;
  const rec = crashRecovery;
  crashRecovery = null;
  const w = rec.watch || {};
  let tries = 0;
  const attempt = () => {
    if (w.kind === 'match' && w.evId != null) {
      const ev = [...(state.events.live || []), ...(state.events.upcoming || []), ...(state.events.ended || [])]
        .find((e) => String(e.id) === String(w.evId));
      if (ev) { toast('Recovered your last match after an unexpected close.'); playEventFastest(ev, w.source); return; }
    } else if (w.kind === 'channel' && w.channel) {
      const ch = (state.channels || []).find((c) => String(c.id != null ? c.id : c.name) === String(w.channel.id));
      if (ch) { toast('Recovered your last channel after an unexpected close.'); openChannelStreams(ch, { source: w.source }); return; }
    } else if (w.kind === 'highlight' && w.highlight) {
      const h = (state.highlights || []).find((x) => String(x.id) === String(w.highlight.id));
      if (h) { toast('Recovered your last highlight after an unexpected close.'); playHighlight(h); return; }
    }
    if (++tries < 24) setTimeout(attempt, 500);
    else toast('Recovered your last page. The previous stream is no longer listed.');
  };
  setTimeout(attempt, 600);
}

// --- start --------------------------------------------------------------------

(() => {
  syncNavButtons();
  if (MOCK) {
    const q0 = new URLSearchParams(location.search);
    const mockSource = q0.get('mockSource');
    if (SOURCE_NAMES[mockSource] && mockSource !== state.source) {
      state.source = mockSource;
      try { localStorage.setItem('vertex.source', mockSource); } catch { /* private mode */ }
      syncSourceUi();
    }
  }
  // app_version must not gate the first events load: fire both,
  // paint the version labels whenever the answer lands.
  invoke('app_version').then((v) => {
    if (v) state.version = v;
    els.aboutVersion.textContent = state.version;
    if (els.sideVersion) els.sideVersion.textContent = state.version;
  }).catch(() => { /* keep the default */ });
  invoke('warm_source_hosts').catch(() => {});
  const restoredSession = (MOCK
    && new URLSearchParams(location.search).get('mockTab'))
    ? null : restoreSession();
  loadEvents(false);
  // Scores beside Home, not on first entry: cache paints inside
  // loadScores, the paced fresh chain runs behind it, and the
  // 180 s fresh window makes the first Scores entry instant.
  // Sofascore request shape is unchanged (same pace/cache).
  if (!restoredSession || restoredSession.tab !== 'scores') {
    loadScores(false);
  }
  scheduleStartupPrefetch();
  recoverCrashedPlayer();
  if (restoredSession && restoredSession.tab
      && restoredSession.tab !== 'home'
      && RESTORE_TABS.includes(restoredSession.tab)) {
    goTab(restoredSession.tab);
  }
  if (restoredSession && restoredSession.scroll > 0) {
    let tries = 0;
    const applyScroll = () => {
      const main = els.mainScroll;
      if (main && main.scrollHeight > restoredSession.scroll + 200) {
        main.scrollTop = restoredSession.scroll;
        return;
      }
      if (++tries < 20) setTimeout(applyScroll, 250);
    };
    setTimeout(applyScroll, 60);
  }
  // Smoke-test deep link (mock mode only, like ?mockStream=):
  // ?mockTab=iptv&mockTheme=light opens straight
  // into a section so headless screenshots need no clicking.
  if (MOCK) {
    const q = new URLSearchParams(location.search);
    if (q.get('mockTheme') === 'light' || q.get('mockTheme') === 'dark') {
      applyTheme(q.get('mockTheme'));
    }
    const mockScoreFilter = q.get('mockScoreFilter');
    if (['live', 'all', 'football', 'cricket', 'favourites']
        .includes(mockScoreFilter)) {
      state.scoreFilter = mockScoreFilter;
    }
    const mockTab = q.get('mockTab');
    if (mockTab && VIEWS[mockTab]) {
      goTab(mockTab);
    }
    if (q.get('mockSourceMenu') === '1') openSourceMenu(false);
    if (q.get('mockIptvMenu') === '1') $('btnIptvMenu').click();
    if (q.get('mockMatch')) {
      // Harness: open a mock match detail (pitch screenshots).
      goTab('scores');
      let tries = 0;
      const openMock = () => {
        const row = [...document.querySelectorAll('.score-row')]
          .find((r) => r.textContent.includes('Real Madrid')
            && r.textContent.includes('Barcelona'));
        if (row) { row.click(); return; }
        if (++tries < 30) setTimeout(openMock, 200);
      };
      setTimeout(openMock, 300);
    }
    if (q.get('mockStandings') === '1') {
      // Harness: open a team page straight on the Standings
      // tab; &mockStandingsMenu=1 also opens the selector.
      goTab('scores');
      openScoreTeam(q.get('mockTeam') === 'national' ? 4705
          : q.get('mockTeam') === 'barca' ? 2817 : 2829,
        { name: q.get('mockTeam') === 'national' ? 'Bangladesh'
            : q.get('mockTeam') === 'barca' ? 'FC Barcelona' : 'Real Madrid', logo: '' });
      let tries = 0;
      const openStandings = () => {
        const btn = document.querySelector('[data-score-tab="'
          + (q.get('mockTeamTab') || 'standings') + '"]');
        if (btn) {
          btn.click();
          if (q.get('mockStandingsMenu') === '1') {
            setTimeout(() => {
              const sel = document.querySelector(
                '[data-standings-selector] .score-comp-select');
              if (sel) sel.click();
            }, 350);
          }
          return;
        }
        if (++tries < 30) setTimeout(openStandings, 200);
      };
      setTimeout(openStandings, 300);
    }
  }
  applyBufferPref();
  loadProxySettings();
  loadHighlightCacheInfo();
  // Quiet startup update check (manual check is the Settings button).
  try {
    if (window.Updater && typeof window.Updater.init === 'function') window.Updater.init();
  } catch { /* updater stub */ }
})();

