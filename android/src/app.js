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
const isMobileDoc = () => !!(document.documentElement.classList
  && document.documentElement.classList && document.documentElement.classList.contains('mobile'));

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
function mockInvoke(cmd, args) {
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
    case 'get_live_events': {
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
            { name: 'Entertainment', logo: '', channels: [ch('d10', 'E! Entertainment', 'Entertainment', { country: 'USA' })] },
            { name: 'Music', logo: '', channels: [ch('d11', 'MTV', 'Music', { country: 'USA' })] },
            { name: 'Documentary', logo: '', channels: [ch('d12', 'Discovery', 'Documentary', { country: 'USA' })] },
            { name: 'Lifestyle', logo: '', channels: [ch('d13', 'TLC', 'Lifestyle', { country: 'USA' })] },
            { name: 'Religious', logo: '', channels: [ch('d14', 'Peace TV', 'Religious', { country: 'UAE' })] },
            { name: 'General TV', logo: '', channels: [ch('d15', 'ITV', 'General TV', { country: 'UK' })] },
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
      // Harness: ?mockSofaBlocked=1 shows the blocked state
      // (status diag + Retry now) over Livescore rows.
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
        league: { name: league, country, round: '', id: 8, logo: 'https://img.sofascore.com/api/v1/unique-tournament/8/image' },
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
      ]);
    }
    case 'get_sofascore_cricket_scores': {
      return Promise.resolve([{
        sofascoreId: 9201,
        teams: { home: { name: 'India', logo: '' }, away: { name: 'Australia', logo: '' } },
        goals: { home: 287, away: 240 },
        league: { name: 'ICC World Cup', country: 'World', round: '', id: null, logo: '' },
        status: { short: '2H', long: 'Live', elapsed: null },
        kickoff: new Date(now * 1000).toISOString(), venue: '',
      }]);
    }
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
        home: { formation: '4-3-3', coach: 'Carlo Ancelotti', players: mkPlayers([
          [1, 'T. Courtois', 'G', false, 7.1, 67], [2, 'D. Carvajal', 'D', false, 6.8, 67],
          [3, 'E. Militao', 'D', false, 6.9, 67], [4, 'D. Alaba', 'D', false, 6.4, 67],
          [23, 'F. Mendy', 'D', false, 6.6, 67], [8, 'F. Valverde', 'M', false, 7.4, 67],
          [14, 'A. Tchouameni', 'M', false, 6.7, 67], [5, 'J. Bellingham', 'M', false, 7.9, 67],
          [11, 'Rodrygo', 'F', false, 7.2, 64], [9, 'K. Mbappe', 'F', false, 8.3, 67],
          [7, 'Vinicius Junior', 'F', false, 7.6, 67],
          [21, 'Brahim Diaz', 'F', true, 6.5, 3], [15, 'A. Guler', 'M', true, null, null],
          [13, 'A. Lunin', 'G', true, null, null],
        ]) },
        away: { formation: '4-2-3-1', coach: 'Hansi Flick', players: mkPlayers([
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
        { id: 2829, name: 'Real Madrid', logo: 'https://img.sofascore.com/api/v1/team/2829/image', country: 'Spain' },
        { id: 2817, name: 'FC Barcelona', logo: 'https://img.sofascore.com/api/v1/team/2817/image', country: 'Spain' },
      ].filter((t) => t.name.toLowerCase().includes(q) || q.length < 3);
      const players = [
        { id: 1402912, name: 'Lamine Yamal', photo: 'https://img.sofascore.com/api/v1/player/1402912/image', team: 'FC Barcelona', teamId: 2817, position: 'M' },
        { id: 826643, name: 'Kylian Mbappe', photo: 'https://img.sofascore.com/api/v1/player/826643/image', team: 'Real Madrid', teamId: 2829, position: 'F' },
        { id: 868812, name: 'Vinicius Junior', photo: '', team: 'Real Madrid', teamId: 2829, position: 'F' },
      ].filter((pl) => pl.name.toLowerCase().includes(q) || pl.team.toLowerCase().includes(q) || q.length < 3);
      return Promise.resolve({ teams, players });
    }
    case 'get_sofascore_team': {
      const sfIds = { 'Real Madrid': 2829, 'Barcelona': 2817, 'FC Barcelona': 2817 };
      const sfTeam = (n) => ({ id: sfIds[n] || null, name: n, shortName: n,
        logo: sfIds[n] ? 'https://img.sofascore.com/api/v1/team/' + sfIds[n] + '/image' : '' });
      const sfRow = (id, h, a, gh, ga, league, short, long, koMins) => ({
        sofascoreId: id,
        teams: { home: sfTeam(h), away: sfTeam(a) },
        goals: { home: gh, away: ga },
        league: { name: league, country: 'Spain', round: '' },
        status: { short, long, elapsed: null },
        kickoff: new Date((now + koMins * 60) * 1000).toISOString(),
        venue: '',
      });
      return Promise.resolve({
        team: { id: 2829, name: 'Real Madrid', logo: 'https://img.sofascore.com/api/v1/team/2829/image', country: 'Spain',
          league: 'LaLiga', manager: 'Carlo Ancelotti', venue: 'Santiago Bernabeu' },
        next: [sfRow(9001, 'Real Madrid', 'Barcelona', null, null, 'LaLiga', 'NS', 'Not Started', 2880),
               sfRow(9011, 'Real Madrid', 'Sevilla', null, null, 'LaLiga', 'NS', 'Not Started', 7200),
               sfRow(9015, 'Real Madrid', 'Bayern Munich', null, null, 'UEFA Champions League', 'NS', 'Not Started', 10080),
               sfRow(9016, 'Real Madrid', 'Real Zaragoza', null, null, 'Copa del Rey', 'NS', 'Not Started', 12960),
               sfRow(9017, 'Barcelona', 'Real Madrid', null, null, 'Supercopa de España', 'NS', 'Not Started', 15840)],
        last: [sfRow(9005, 'Real Madrid', 'Atletico Madrid', 2, 0, 'LaLiga', 'FT', 'Finished', -4320),
               sfRow(9006, 'Valencia', 'Real Madrid', 1, 2, 'LaLiga', 'FT', 'Finished', -10080),
               sfRow(9012, 'Real Madrid', 'Getafe', 1, 1, 'LaLiga', 'FT', 'Finished', -15840),
               sfRow(9013, 'Real Betis', 'Real Madrid', 1, 0, 'LaLiga', 'FT', 'Finished', -21600),
               sfRow(9014, 'Real Madrid', 'Girona', 3, 1, 'LaLiga', 'FT', 'Finished', -27360),
               sfRow(9018, 'Real Madrid', 'Arsenal', 2, 1, 'UEFA Europa League', 'FT', 'Finished', -33120),
               sfRow(9019, 'Real Madrid', 'AC Milan', 3, 2, 'Club Friendly Games', 'FT', 'Finished', -38880),
               sfRow(9020, 'Real Madrid', 'Atalanta', 2, 0, 'UEFA Super Cup', 'FT', 'Finished', -44640),
               sfRow(9021, 'Real Madrid', 'Pachuca', 3, 0, 'FIFA Intercontinental Cup', 'FT', 'Finished', -50400),
               sfRow(9022, 'Real Madrid', 'Manchester United', 2, 1, 'International Champions Cup', 'FT', 'Finished', -56160)]
          // Demo depth so Previous batching + Load more is
          // visible in the harness (mock data only).
          .concat(Array.from({ length: 40 }, (_, i) =>
            sfRow(9100 + i, 'Real Madrid', 'Demo Opponent ' + (i + 1),
              2, 1, 'LaLiga', 'FT', 'Finished', -60000 - i * 10080))),
        competitions: [
          { id: 8, league: 'LaLiga', logo: 'https://img.sofascore.com/api/v1/unique-tournament/8/image', season: 'LaLiga 26/27', position: 2,
            rows: [{ position: 1, teamId: 2817, team: 'FC Barcelona', logo: '', played: 18, wins: 15, draws: 2, losses: 1, gd: '+38', points: 47 },
                   { position: 2, teamId: 2829, team: 'Real Madrid', logo: '', played: 18, wins: 14, draws: 3, losses: 1, gd: '+30', points: 45 }] },
          { id: 7, league: 'UEFA Champions League', logo: 'https://img.sofascore.com/api/v1/unique-tournament/7/image', season: 'UCL 26/27', position: 3,
            rows: [{ position: 3, teamId: 2829, team: 'Real Madrid', logo: '', played: 6, wins: 5, draws: 0, losses: 1, gd: '+9', points: 15 }] },
          { id: 329, league: 'Copa del Rey', logo: '', season: 'Copa del Rey 26/27', position: null, rows: [] },
        ],
        trophies: { total: 105, items: [
          { name: 'LaLiga', id: 8, logo: 'https://img.sofascore.com/api/v1/unique-tournament/8/image', count: 36 },
          { name: 'UEFA Champions League', id: 7, logo: 'https://img.sofascore.com/api/v1/unique-tournament/7/image', count: 15 },
        ] },
        topPlayers: { rating: [{ id: 826643, name: 'Kylian Mbappe', photo: '', position: 'F', value: 7.91, appearances: 18 }],
          goals: [{ id: 826643, name: 'Kylian Mbappe', photo: '', position: 'F', value: 16, appearances: 18 }],
          assists: [{ id: 991011, name: 'Jude Bellingham', photo: '', position: 'M', value: 8, appearances: 17 }] },
        topPlayersCompetition: 'LaLiga',
        statistics: [{ label: 'Goals scored', value: 44 }, { label: 'Goals conceded', value: 14 },
          { label: 'Wins', value: 14 }, { label: 'Clean sheets', value: 9 }],
        squad: [
          { id: 1, name: 'Thibaut Courtois', photo: '', position: 'G', number: 1, country: 'Belgium' },
          { id: 991011, name: 'Jude Bellingham', photo: 'https://img.sofascore.com/api/v1/player/991011/image', position: 'M', number: 5, country: 'England' },
          { id: 7, name: 'Vinicius Junior', photo: '', position: 'F', number: 7, country: 'Brazil' },
          { id: 826643, name: 'Kylian Mbappe', photo: 'https://img.sofascore.com/api/v1/player/826643/image', position: 'F', number: 9, country: 'France' },
          { id: 11, name: 'Rodrygo', photo: '', position: 'F', number: 11, country: 'Brazil' },
          { id: 8, name: 'Federico Valverde', photo: '', position: 'M', number: 8, country: 'Uruguay' },
        ],
      });
    }
    case 'get_sofascore_player': {
      return Promise.resolve({
        player: { id: 1402912, name: 'Lamine Yamal', photo: 'https://img.sofascore.com/api/v1/player/1402912/image', team: 'FC Barcelona',
          teamId: 2817, teamLogo: '', position: 'M', number: '10',
          country: 'Spain', age: 19, height: 183, foot: 'Left' },
        stats: { tournament: 'LaLiga', season: 'LaLiga 26/27', rating: 7.93,
          goals: 16, assists: 11, appearances: 28, minutes: 2310,
          yellowCards: 3, redCards: 0 },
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
      return Promise.resolve('1.1.5');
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
    case 'iptv_list_playlists':
      return Promise.resolve([{
        id: 'mock-pl', kind: 'm3u', title: 'Sample IPTV', url: 'https://example.invalid/sample.m3u',
        username: '', enabled: true, use_default_ua: true, user_agent: '', update_interval: 'daily',
        enable_channels: true, enable_movies: false, enable_series: false, stream_type: 'm3u8',
        archive_duration: 'auto', load_epg: true, use_all_guides: true, count: 3, movie_count: 0,
        series_count: 0, updated_at: now, created_at: now, expires_at: null, status: null,
        epg_urls: [], server_timezone: null, allowed_formats: ['m3u8'],
      }]);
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
      return Promise.resolve({ current: '1.1.5', latest: null, available: false, url: null, asset: null, os: 'windows' });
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

// --- Sofascore WebView fetch (2026-12-23) ---------------------------
// Sofascore answers the Rust reqwest fingerprint with HTTP 403
// {"reason":"challenge"} even from a home IP (phone verdict
// 2026-12-23: Scores served by Livescore, status line showed the
// challenge). The WebView fetch carries the real Chrome TLS/UA
// fingerprint and the API sends Access-Control-Allow-Origin: *
// (probed 2026-12-23), so the frontend fetches the JSON itself
// and Rust ingest commands keep normalization/caching identical.
// Request budget unchanged: scheduled payload cached 10 min in
// JS, live set once per poll, one 5-min JS cooldown after a
// challenge (no hammering). Non-challenge failure falls back to
// the original Rust command; a challenge on scores throws with
// the same message shape so the Livescore/ESPN/cache chain and
// the status-line reason work exactly as before.
const SOFA_API = 'https://api.sofascore1.com/api/v1';
let sofaCooldownUntil = 0;
const sofaSchedCache = new Map(); // date -> {payload, at}

function sofaChallengeError() {
  const left = Math.max(1, Math.ceil((sofaCooldownUntil - Date.now()) / 60000));
  return new Error('Sofascore request failed: Sofascore HTTP 403 '
    + '(challenge) — cooling down, retry in ' + left + ' min');
}

// 2026-12-26 mirror relay: no hidden WebView / website load
// (www.sofascore.com session removed). Direct fetch to the
// api.sofascore1.com mirror only — probed live 200 with a
// browser UA too, CORS *. Rust stays primary for Scores;
// this JS path serves the notification-tap event lookup.
async function sofaFetch(path) {
  if (Date.now() < sofaCooldownUntil) throw sofaChallengeError();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  let resp;
  try {
    resp = await fetch(SOFA_API + path, {
      headers: { accept: 'application/json' },
      credentials: 'omit',
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    if (resp.status === 403 && /challenge/i.test(body)) {
      sofaCooldownUntil = Date.now() + 5 * 60000;
      throw sofaChallengeError();
    }
    throw new Error('Sofascore HTTP ' + resp.status);
  }
  return resp.json();
}

const sofaOrEmpty = (path) => sofaFetch(path).catch((e) => {
  if (/challenge/i.test(String(e && e.message))) throw e;
  return {};
});

async function sofaWebview(cmd, args) {
  args = args || {};
  if (cmd === 'get_sofascore_scores') {
    const date = String(args.date || '');
    const dashed = date.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
    let scheduled;
    const hit = sofaSchedCache.get(date);
    if (hit && Date.now() - hit.at < 10 * 60000) {
      scheduled = hit.payload;
    } else {
      scheduled = await sofaFetch(
        '/sport/football/scheduled-events/' + dashed);
      if (scheduled && Array.isArray(scheduled.events)
          && scheduled.events.length) {
        sofaSchedCache.set(date, { payload: scheduled, at: Date.now() });
      }
    }
    // Live set only for today-ish dates (same +-1 day rule as Rust).
    const reqDay = Date.parse(dashed + 'T00:00:00Z') / 86400000;
    const today = Math.floor(Date.now() / 86400000);
    let live = null;
    if (Math.abs(reqDay - today) <= 1) {
      live = await sofaFetch('/sport/football/events/live')
        .catch((e) => {
          if (/challenge/i.test(String(e && e.message))
              && !(scheduled && scheduled.events
                && scheduled.events.length)) throw e;
          return null;
        });
    }
    return tauriInvoke('ingest_sofascore_scores', {
      date, allowCache: args.allowCache, scheduled, live,
    });
  }
  if (cmd === 'get_sofascore_match_detail') {
    const id = args.id;
    const [incidents, statistics, lineups, event] = await Promise.all([
      sofaOrEmpty('/event/' + id + '/incidents'),
      sofaOrEmpty('/event/' + id + '/statistics'),
      sofaOrEmpty('/event/' + id + '/lineups'),
      sofaOrEmpty('/event/' + id),
    ]);
    if (!incidents.incidents && !statistics.statistics
        && !lineups.home && !lineups.away) {
      throw new Error('Sofascore match detail failed');
    }
    const ev = event.event || event;
    const homeId = ev.homeTeam && ev.homeTeam.id;
    let h2h = {};
    let last0 = {};
    let last1 = {};
    if (homeId) {
      [h2h, last0, last1] = await Promise.all([
        sofaOrEmpty('/event/' + id + '/h2h'),
        sofaOrEmpty('/team/' + homeId + '/events/last/0'),
        sofaOrEmpty('/team/' + homeId + '/events/last/1'),
      ]);
    }
    return tauriInvoke('ingest_sofascore_detail', {
      id, incidents, statistics, lineups, event, h2h, last0, last1,
    });
  }
  if (cmd === 'get_sofascore_search') {
    const payload = await sofaFetch('/search/all?q='
      + encodeURIComponent(String(args.query || '')) + '&page=0');
    return tauriInvoke('ingest_sofascore_search',
      { query: args.query, payload });
  }
  if (cmd === 'get_sofascore_team') {
    const id = args.id;
    const [info, next, last, players] = await Promise.all([
      sofaOrEmpty('/team/' + id),
      sofaOrEmpty('/team/' + id + '/events/next/0'),
      sofaOrEmpty('/team/' + id + '/events/last/0'),
      sofaOrEmpty('/team/' + id + '/players'),
    ]);
    if (!info.team && !next.events && !last.events) {
      throw new Error('Sofascore team failed');
    }
    return tauriInvoke('ingest_sofascore_team',
      { id, info, next, last, players });
  }
  if (cmd === 'get_sofascore_player') {
    const id = args.id;
    const [info, seasons] = await Promise.all([
      sofaFetch('/player/' + id),
      sofaOrEmpty('/player/' + id + '/statistics/seasons'),
    ]);
    let statsPayload = {};
    let tournament = '';
    let season = '';
    const first = seasons.uniqueTournamentSeasons
      && seasons.uniqueTournamentSeasons[0];
    const ut = first && first.uniqueTournament;
    const season0 = first && first.seasons && first.seasons[0];
    if (ut && ut.id && season0 && season0.id) {
      tournament = ut.name || '';
      season = season0.name || '';
      statsPayload = await sofaOrEmpty('/player/' + id
        + '/unique-tournament/' + ut.id + '/season/' + season0.id
        + '/statistics/overall');
    }
    return tauriInvoke('ingest_sofascore_player', {
      id, info, statsPayload, tournament, season,
    });
  }
  if (cmd === 'get_sofascore_table') {
    const tables = {
      laliga: 8, ucl: 7, epl: 17, seriea: 23,
      bundesliga: 35, ligue1: 34, isl: 1900,
    };
    const ut = tables[String(args.league || '').toLowerCase()];
    if (!ut) throw new Error('unknown league table');
    const seasons = await sofaFetch(
      '/unique-tournament/' + ut + '/seasons');
    const season0 = seasons.seasons && seasons.seasons[0];
    if (!season0 || !season0.id) throw new Error('no season');
    const payload = await sofaFetch('/unique-tournament/' + ut
      + '/season/' + season0.id + '/standings/total');
    return tauriInvoke('ingest_sofascore_table', {
      league: args.league, season: season0.name || '', payload,
    });
  }
  throw new Error('not a sofascore webview command');
}

const SOFA_WEBVIEW_CMDS = new Set([
  'get_sofascore_scores', 'get_sofascore_match_detail',
  'get_sofascore_search', 'get_sofascore_team',
  'get_sofascore_player', 'get_sofascore_table',
]);

async function invoke(cmd, args) {
  if (tauriInvoke) {
    // 2026-12-23 APK probe: official app is native HTTP, no
    // website load. 2026-12-26 mirror relay (PC v0.4.48):
    // api.sofascore1.com answers the same paths 200, so Rust
    // (own UA) stays primary; sofaWebview kept unused.
    if (false && SOFA_WEBVIEW_CMDS.has(cmd)) {
      try {
        return await sofaWebview(cmd, args || {});
      } catch (e) {
        // Challenge: scores keeps the honest error for the
        // fallback chain/status line; other surfaces go to Rust
        // once so their last-good cache can serve (Rust breaker
        // then stops repeat network calls). Any other failure:
        // Rust path may still work on this network.
        if (cmd === 'get_sofascore_scores'
            && /challenge/i.test(String(e && e.message))) throw e;
        return tauriInvoke(cmd, args || {});
      }
    }
    return tauriInvoke(cmd, args || {});
  }
  return mockInvoke(cmd, args || {});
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
  favFilter: $('btnFavFilter'),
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
  scoreMatchBackTitle: $('scoreMatchBackTitle'),
  scoreMatchBackSub: $('scoreMatchBackSub'),
  scoreMatchBellSlot: $('scoreMatchBellSlot'),
  scoreMatchHead: $('scoreMatchHead'),
  scoreMatchBody: $('scoreMatchBody'),
  scoreSearchInput: $('scoreSearchInput'),
  scoreSearchClear: $('scoreSearchClear'),
  scoreTablesBtn: $('scoreTablesBtn'),
  scoreNotifyBtn: $('scoreNotifyBtn'),
  scoreSuggest: $('scoreSuggest'),
  scoreSubView: $('scoreSubView'),
  scoreSubBack: $('scoreSubBack'),
  scoreSubBackTitle: $('scoreSubBackTitle'),
  scoreSubBackSub: $('scoreSubBackSub'),
  scoreSubBody: $('scoreSubBody'),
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

const VIEWS = { home: 'view-home', channels: 'view-channels', highlights: 'view-highlights', scores: 'view-scores', iptv: 'view-iptv', settings: 'view-settings', watch: 'view-watch' };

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
function sourceName(src) { return SOURCE_NAMES[src || state.source] || SOURCE_NAMES.crexify; }

const state = {
  tab: 'home',
  // Active feed source (Design D3 switch above Settings).
  // Default PlayZ TV on first launch / no saved source; a saved
  // vertex.source always wins, and an unknown saved source (a
  // removed source) migrates to its replacement, LivXow.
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
  favOnly: false,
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
  scoresLoadFailed: false, // today total miss: error card is the ONLY empty state
  scoreFilter: 'all', // all | football | cricket | favourite (Shihab 2026-12-23)
  scoreDateOffset: 0, // -3..+7 date strip; 0 = today
  // Calendar day the Scores page last anchored to (YYYYMMDD);
  // entering after it rolls over resets the strip to Today.
  scoresDayKey: scoresDateKey(0),
  scoresCap: 60,
  heroScores: {}, // sport -> ESPN score list, feeding the row scores
  rowScoreIndex: {}, // sport -> Map("normA|normB" -> score record), for row scores
  version: '2.0.22',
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
  // Default resolution 480p on phone (low-end decode); Settings >
  // Playback > Default resolution changes it, saved choice wins.
  qualityPref: localStorage.getItem('vertex.quality') || '480',
  forceLow: localStorage.getItem('vertex.forceLow') === '1',
  bufferPref: localStorage.getItem('vertex.bufferPref') || 'balanced',
  // Favourite-team match notifications: ON unless turned off in
  // Settings (vertex.favTeamNotify = '0').
  favTeamNotify: localStorage.getItem('vertex.favTeamNotify') !== '0',
};

/* AniFam final slice (3B): anifam-final.js owns feedback
   components, gamepad and diagnostics.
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
  // The painted tab is no longer dirty: leaving it dirty made the
  // background reload repaint the identical DOM (cache flicker).
  if (!watchMounted()) {
    if (state.tab === 'home' && c.loaded.home) {
      renderQuiet(els.eventList, renderEvents);
      dirtyRender.home = false;
    } else if (state.tab === 'channels' && c.loaded.channels && sourceHasChannels(src)) {
      renderQuiet(els.channelGrid, renderChannels);
      dirtyRender.channels = false;
    } else if (state.tab === 'highlights' && c.loaded.highlights && sourceHasHighlights(src)) {
      renderQuiet(els.hlGrid, renderHighlights);
      dirtyRender.highlights = false;
    }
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
  state.favOnly = false;
  state.expandedGroups.clear();
  if (els.favFilter) {
    els.favFilter.classList.remove('active');
    els.favFilter.setAttribute('aria-pressed', 'false');
  }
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
  // Events always reload (sidebar counts + search read them);
  // Channels reloads too when it is the tab on screen. Other tabs
  // lazy-load their source data on entry, as at startup.
  // Super-fast switch (2026-12-24): only the visible tab loads.
  // Scores is source-independent — never refetch it here (that
  // forced the full Sofascore chain on every source switch).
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
const pageSearchClosers = [];
function wirePageSearch(input, clearBtn, onChange) {
  if (!input) return;
  // X is the visible way out (Shihab 2026-12-24): show it as soon
  // as the box is focused, even before typing, not only with text.
  const sync = () => {
    if (clearBtn) clearBtn.classList.toggle('hidden',
      !input.value && document.activeElement !== input);
  };
  // 120 ms debounce: filtering a few hundred cards per keystroke is
  // wasted work; Escape / clear still apply immediately.
  const debounced = debounce((v) => onChange(v), 120);
  const closeSearch = () => {
    debounced.cancel();
    input.value = '';
    onChange(''); // unfiltered list returns
    input.blur(); // keyboard closes with the search
    sync();
  };
  pageSearchClosers.push(() => {
    if (document.activeElement !== input && !input.value) return false;
    closeSearch();
    return true;
  });
  input.addEventListener('input', () => { sync(); debounced(input.value); });
  input.addEventListener('focus', sync);
  input.addEventListener('blur', () => setTimeout(sync, 0));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSearch();
    }
  });
  if (clearBtn) {
    // Keep focus until click lands, otherwise blur hides the X
    // under the finger and the tap is lost.
    clearBtn.addEventListener('pointerdown', (e) => e.preventDefault());
    clearBtn.addEventListener('click', closeSearch);
  }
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
    + `<button id="${id}Clear" class="page-search-clear hidden" type="button" title="Close search" aria-label="Close search">${CLEAR_ICO_SVG}</button>`;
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
      // Maximise in player mode routes to fullscreen (AniStation app.js
      // pattern): in the player the maximise button is a fullscreen
      // entry, like F and the title-bar double-click. Outside the
      // player the plain toggleMaximize still applies.
      if (window.VertexPlayer && window.VertexPlayer.isPlayerOpen && window.VertexPlayer.isPlayerOpen()) {
        window.VertexPlayer.toggleFullscreen();
        return;
      }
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
  els.topbar.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, input, textarea, a, select, [data-tauri-drag-region="false"]')) return;
    // AniFam mechanism: the deep data-tauri-drag-region maximises on
    // double-click natively, so no JS maximise here (it would toggle
    // twice). In the player the drag region steps aside (shell.js)
    // and double-click = fullscreen, same entry as F.
    if (window.VertexPlayer && window.VertexPlayer.isPlayerOpen && window.VertexPlayer.isPlayerOpen()) {
      window.VertexPlayer.toggleFullscreen();
    }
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

/* Fixed colours only (Shihab 2026-12-24): crest/league/category
   fallbacks use one neutral disc, never a per-name hue. */
const FIXED_FALLBACK_BG = '#3a3542';
function teamLogo(team, cls) {
  const name = (team && team.name) || '?';
  const letter = esc(name.trim().charAt(0).toUpperCase() || '?');
  const logo = team && team.logo;
  const fbStyle = ` style="background:${FIXED_FALLBACK_BG}"`;
  if (logo) {
    const dim = cls === 'hero-crest' ? ' width="36" height="36"' : cls === 'mc-crest' ? ' width="28" height="28"' : '';
    return `<img class="${cls}" src="${esc(logo)}" alt=""${dim} loading="lazy" decoding="async" onerror="this.outerHTML='<span class=&quot;${cls} logo-fallback&quot;${fbStyle.replace(/"/g, '&quot;')}>${letter}</span>'">`;
  }
  return `<span class="${cls} logo-fallback"${fbStyle}>${letter}</span>`;
}

// Favourite toggle in place: flip every rendered favourite marker
// for the key, no full list re-render (which lost scroll + rebuilt
// hundreds of cards). Only a favourites-only filter needs the
// re-render, so the un-favourited row actually leaves the list.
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
  if (state.tab === 'home' && state.favOnly) renderEvents();
  else if (state.tab === 'channels' && (state.favOnly || state.channelCategory === '__fav__')) renderChannels();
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
// normalised name so feed spelling variants still pin. Followed
// matches pin first on Home: a stable partition of the filtered list
// before tournament grouping, so followed matches (and their groups)
// come first and everything else keeps feed order.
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
  const playing = !!(watchSession.play && (watchSession.mounted || isMiniOpen()));
  if (state.loaded.home && !playing) loadEvents(true, true);
  // Watch schedule/score refresh only while the watch page is
  // actually mounted. In mini/PiP the page is not visible, and
  // the fetch + repaint competed with decode on low-end phones.
  if (watchSession.play && watchSession.mounted && !isMiniOpen()) {
    // Captured source may differ from the browsing source: its
    // schedule refreshes watch-locally, home state untouched.
    if (watchSource() !== state.source) ensureWatchScheduleEvents(true);
    refreshWatchScores();
  }
  if (state.loaded.channels && !playing) loadChannels(true, true);
  if (state.loaded.highlights && !playing) loadHighlights(true, true);
  if (!playing && state.tab === 'scores'
      && Date.now() - state.scoresLoadedAt >= 55000) loadScores(true);
  if (!playing && state.loaded.iptv && state.tab === 'iptv'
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
          label: entry.name, available: true, health: 'unknown', latencyMs: null,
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
                if (opt) return opt.resolve();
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
      return opt._resolved || opt.resolve();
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
      state.iptv.playlists.length > 0 || list.length > 0);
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
      <span class="iptv-row-btns">
        <button class="btn iptv-row-btn iptv-edit-btn" type="button" data-custom-rename="${esc(pl.id)}">${PENCIL_SVG}Rename</button>
        <button class="btn iptv-row-btn" type="button" data-custom-delete="${esc(pl.id)}">Delete</button>
      </span>`;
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
    // Lazy script (startup speed): load on first use, then queue.
    if (window.__loadScriptOnce) {
      window.__loadScriptOnce('multiview.js')
        .then(() => addToMultiView(item))
        .catch(() => toast('Multi-view is not available yet.'));
    } else toast('Multi-view is not available yet.');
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
    state.homeQuery, state.favOnly, state.favVersion,
    [...state.expandedGroups].join(','), followedTeams.join(','),
    Object.keys(state.heroScores).map((k) => k + ':' + state.heroScores[k].length).join(','),
  ].join('|');
}
function channelsRenderKey() {
  return [state.dataVersion.channels, state.channelQuery,
    state.channelCategory, state.channelView, state.channelGroup,
    state.channelBroadcaster, state.channelCountry,
    state.favOnly, state.favVersion].join('|');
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
// Cache/background repaint guard for innerHTML panels (score
// detail/head): identical markup keeps the exact same DOM nodes
// (no crest reload, no flicker); changed markup swaps in place
// with the scroll offset preserved. Returns true when painted.
function paintHtmlQuiet(el, html) {
  if (!el) return false;
  if (el._paintedHtml === html && el.children && el.children.length) {
    return false;
  }
  const scroll = els.mainScroll ? els.mainScroll.scrollTop : 0;
  el.innerHTML = html;
  el._paintedHtml = html;
  if (els.mainScroll && els.mainScroll.scrollTop !== scroll) {
    els.mainScroll.scrollTop = scroll;
  }
  return true;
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
    do { jobs[i++](); } while (i < jobs.length && chunkNow() - t0 < (isMobileDoc() ? 6 : 10));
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
  // Category dirs ride along: a refresh that only brings category
  // logos/counts must still repaint the boxes (2026-12-24).
  const dirSig = (dirs || []).map((d) => [d.name || '', d.logo || '', d.count].join('~'));
  return sigHash(channels.map((ch) => [
    ch.id != null ? ch.id : ch.name, ch.name || '', ch.category || '',
    ch.logo || '', streamsSig(ch.streams),
  ].join('~')).concat(dirSig));
}
function highlightsSignature(highlights) {
  return sigHash(highlights.map((h) => {
    const f = hlFields(h);
    return [h.id, f.title, f.tourn, f.date, f.thumb].join('~');
  }));
}
function scoresSignature(data, source, offset) {
  // Source label is not row data: cached Sofascore rows refreshed
  // by fresh Sofascore (or a fallback with identical rows) must
  // not repaint the list — only the status line label moves.
  const parts = [offset];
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
        favOnly: state.favOnly, query: state.homeQuery,
        expandedGroups: [...state.expandedGroups],
      };
    case 'channels':
      return { category: state.channelCategory, query: state.channelQuery, favOnly: state.favOnly };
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

function syncFavBtn() {
  els.favFilter.classList.toggle('active', state.favOnly);
  els.favFilter.setAttribute('aria-pressed', String(state.favOnly));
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
    state.favOnly = !!ui.favOnly;
    syncFavBtn();
    state.homeQuery = ui.query || '';
    setPageSearchValue(els.homeSearch, els.homeSearchClear, state.homeQuery);
    state.expandedGroups = new Set(ui.expandedGroups || []);
    buildSportChips();
  } else if (tab === 'channels') {
    if (ui.category) state.channelCategory = ui.category;
    state.channelQuery = ui.query || '';
    setPageSearchValue(els.channelSearch, els.channelSearchClear, state.channelQuery);
    state.favOnly = !!ui.favOnly;
    syncFavBtn();
    buildChannelChips();
  } else if (tab === 'highlights') {
    state.hlQuery = ui.query || '';
    state.hlShown = 400;
    setPageSearchValue(els.hlSearch, els.hlSearchClear, state.hlQuery);
  } else if (tab === 'scores') {
    if (ui.filter) state.scoreFilter = ui.filter === 'live' ? 'all'
      : ui.filter === 'favourites' ? 'favourite' : ui.filter;
    if (ui.dateOffset != null && !isMobileDoc()) state.scoreDateOffset = ui.dateOffset;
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
  // on the other tabs; the Favourites item stays everywhere.
  const homeOnly = tab === 'home';
  if (els.sideMatches) els.sideMatches.classList.toggle('hidden', !homeOnly || !sourceHasSections());
  Object.entries(VIEWS).forEach(([key, id]) => {
    // Settings is a popup sheet, not a page: its visibility is owned
    // by the overlay (shell.js), never by tab switching. Hiding it
    // here left the sheet 0x0 after any watch -> home trip.
    if (key === 'settings') return;
    const sec = $(id);
    sec.classList.toggle('hidden', key !== tab);
    if (key === tab) {
      sec.classList.remove('view-enter');
      if (!visitedTabs.has(tab)) visitedTabs.add(tab);
      /* AniFam page-enter + arrive cascade on route change only;
         quiet/in-place re-renders (refresh, filter) never replay. */
      const v = VAF();
      if (v && prevTab !== tab && tab !== 'settings') v.pageEnter(sec);
      else if (!v && prevTab !== tab) {
        void sec.offsetWidth;
        sec.classList.add('view-enter');
      }
    }
  });
  if (navEntry && navEntry.ui) restoreUi(tab, navEntry.ui);
  if (tab === 'channels' && !state.loaded.channels) loadChannels(false);
  if (tab === 'highlights' && !state.loaded.highlights) loadHighlights(false);
  if (tab === 'scores') loadScores(false, true); // entering: day-rollover resets to Today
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
      // Changed while away: quiet swap, no enter animation replay.
      renderQuiet(els.eventList, renderEvents);
    }
    if (!state.loaded.home || Date.now() - state.eventsFetchedAt > 60000) loadEvents(true);
  }
  if (tab === 'channels' && state.loaded.channels
      && (dirtyRender.channels || renderedKey.channels !== channelsRenderKey())) {
    dirtyRender.channels = false;
    renderQuiet(els.channelGrid, renderChannels);
  }
  if (tab === 'highlights' && state.loaded.highlights
      && (dirtyRender.highlights || renderedKey.highlights !== highlightsRenderKey())) {
    dirtyRender.highlights = false;
    renderQuiet(els.hlGrid, renderHighlights);
  }
  if (tab === 'settings') {
    loadProxySettings();
    loadHighlightCacheInfo();
  }
  // Cached DOM is already laid out, so the remembered offset can
  // apply in this same frame (restoreScroll's rAF retry still
  // covers async first loads that grow the page afterwards).
  if (navEntry && els.mainScroll) els.mainScroll.scrollTop = navEntry.scroll || 0;
  scheduleLatencyMeasure();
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
  // mountWatchPage already painted head/servers; painting again
  // here rebuilt the whole server grid in the same click task,
  // before the browser could show the player page (low-end lag).
  if (mountWatch) syncWatchPlaceholder();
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

function pushNav(entry) {
  captureCurrent();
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
  if (typeof isScoreSuggestOpen === 'function' && isScoreSuggestOpen()) {
    closeScoreSuggest();
    return true;
  }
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
  addToMultiView, renderChannels, filteredChannels, channelStatusText,
  renderIptvBrowse, iptvChannelCard, kebabButton, openCardMenu,
  closeCardMenu, isCardMenuOpen, toggleFavourite, eventKebabItems,
  blurActiveForPlayer,
  normalizeHealth, aggregateHealth, healthChipState, cardOfflineFor,
  healthEntryFor, latEntryStale, noteStreamHealth, ingestLatResult,
  measureLatency, latencyProbeOrder, latBadgeHtml, sortOptionsByLatency, pickPlayableIndex,
  backupFileName, backupImportMessage, latEntryKnown,
  channelOptions, buildEventOptions, raceStreams, optionScore, optionQualityHeight,
  noteDeadHost, hostKnownDead, preconnectOrigin,
  eventMultiViewItem, channelMultiViewItem, customMultiViewItem,
  switchSource, syncSourceUi, openSourceMenu, closeSourceMenu,
  isSourceMenuOpen, sourceName, clearSourceCaches, mockInvoke,
  progressiveRender, cancelProgressive, chunkPending, chunkJobs,
  eventsSignature, channelsSignature, highlightsSignature,
  scoresSignature, patchRowScores, iptvZapItems, iptvBrowseRenderKey,
  paintHtmlQuiet, renderQuiet,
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
  // Stop building hidden lists the moment playback opens;
  // unstamped renderedKey re-renders them on return.
  cancelProgressive('home');
  cancelProgressive('channels');
  cancelProgressive('iptv');
  cancelProgressive('highlights');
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
  const show = watchSession.mounted && !!(P && (P.mini || adopted));
  ph.hidden = !show;
  if (!show) return;
  if (els.watchMiniRestore) {
    els.watchMiniRestore.textContent = adopted
      ? 'Back to multi-view' : 'Back to player';
  }
  if (els.watchMiniStrong) {
    els.watchMiniStrong.textContent = adopted
      ? 'Playing in multi-view' : 'Playing in the mini player';
  }
  if (els.watchMiniSpan) {
    const w = watchMeta(watchSession.play);
    const noun = w && w.kind === 'highlight' ? 'highlight'
      : w && w.kind === 'match' ? 'match' : 'stream';
    els.watchMiniSpan.textContent = adopted
      ? 'The ' + noun + ' keeps playing in its multi-view tile.'
      : 'The ' + noun + ' keeps playing in the corner card.';
  }
  if (els.watchMiniPoster) {
    /* Fixed placeholder surface: no blurred art poster. */
    els.watchMiniPoster.style.backgroundImage = '';
    els.watchMiniPoster.style.backgroundColor = 'var(--bg-2)';
  }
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
      return cur._resolved || cur.resolve();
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
  // server has been tested or from cache before Watch opened).
  // Computing it live from partial latencies made the FASTEST
  // badge hop rows while probes landed (Shihab 2026-12-24:
  // server list flicking) — the ms badges themselves tell the
  // user which is fast meanwhile.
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
function paintWatchServers(deferGrid) {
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
  if (!deferGrid) paintWatchServerGrid();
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
  // Badge is the server ping (manifest TTFB); latencyMs (resolve
  // + manifest + segment proof) only ranks failover internally.
  const ping = s.pingMs != null ? s.pingMs : s.latencyMs;
  if (ping != null && !offline) {
    badges.push('<span class="eb">' + esc(fmtLatency(ping)) + '</span>');
  }
  if (i === fastest && !offline) badges.push('<span class="eb dub">FASTEST</span>');
  if (offline) badges.push('<span class="eb offline">OFFLINE</span>');
  const sub = String(s.sub || '').trim();
  if (sub && !label.toLowerCase().includes(sub.toLowerCase())
      && sub.toLowerCase() !== q.label.toLowerCase()) {
    badges.push('<span class="eb">' + esc(sub) + '</span>');
  }
  return badges.join('');
}

// Anti-flicker (Shihab 2026-12-24, all sources): the display
// order is ranked ONCE — from whatever was already measured
// before Watch opened (hover prefetch / ping cache) — then
// frozen for the whole session. Probe results update each
// row's ms/offline badges IN PLACE; rows never move while the
// user is looking at them. Only an explicit sort-button tap
// re-ranks (once, at tap time). Failover ranking stays
// internal (player _nextAvailableStream), never visual.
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
  // Streams added after the freeze append at the end, in place.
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
    // The mobile enhancer rewrites "5 servers" to "5 available"
    // (player.js mEnhanceServers). Accept that form as already
    // painted: rewriting "5 servers" on every probe made the
    // count flip servers/available each time a ping landed —
    // the number flickered (Shihab 2026-12-25).
    const mobileText = text.replace(/ servers?\b/, ' available');
    if (count.textContent !== text && count.textContent !== mobileText) {
      count.textContent = text;
    }
  }
  if (!order.length) {
    const empty = '<div class="wp-loading">'
      + (streams.length ? 'No servers match that search.'
        : 'No servers listed for this stream.') + '</div>';
    if (grid.innerHTML !== empty) grid.innerHTML = empty;
    return;
  }
  // In-place paint: when the same rows are already on screen in
  // the same order, keep every DOM node and touch only the
  // badge strip / state classes that actually changed. A probe
  // landing therefore never rebuilds (flickers) the list.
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
      + '<span class="eprow-thumb" style="background:' + FIXED_FALLBACK_BG + '">' + esc(plate) + '</span>'
      + '<span class="eprow-body"><span class="eprow-title">' + esc(label)
      + '</span><span class="eprow-badges">'
      + watchServerBadgesHtml(s, i, index, fastest)
      + '</span></span>'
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
  const style = ' style="background:' + FIXED_FALLBACK_BG + '"';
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
      return '<button type="button" class="wp-rec' + (current ? ' current' : '')
        + '" data-watch-ev="' + esc(String(ev.id)) + '"'
        + (current ? ' aria-current="true"' : '') + '>'
        + '<span class="wp-rec-thumb" style="background:' + FIXED_FALLBACK_BG + '">'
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

// Run after the browser has painted once: a single rAF callback
// still runs BEFORE that frame's paint, so heavy below-the-fold
// work in it delays the player page itself on a low-end phone.
function deferAfterPaint(fn) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

function paintWatchPage() {
  if (!watchSession.play) return;
  paintWatchHead();
  if (isMobileDoc()) {
    // Player + title first frame; servers grid and Up next are
    // below the fold and build after that paint (Watch Now felt
    // slow to reach the player page, Shihab 2027-01-02).
    paintWatchServers(true);
    const play = watchSession.play;
    deferAfterPaint(() => {
      if (watchSession.play === play && watchSession.mounted) {
        paintWatchServerGrid();
        paintWatchSchedule();
      }
    });
  } else {
    paintWatchServers();
    paintWatchSchedule();
  }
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
      // Keep keyboard place: the repainted pill takes focus back.
      const again = els.watchActions
        && els.watchActions.querySelector('[data-watch-follow="'
          + follow.dataset.watchFollow.replace(/"/g, '\\"') + '"]');
      if (again && typeof again.focus === 'function') again.focus();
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
      const again = els.watchScheduleHost
        && els.watchScheduleHost.querySelector('[data-watch-chip="'
          + watchSession.chip + '"]');
      if (again && typeof again.focus === 'function') again.focus();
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
       All sports; the rest stay alphabetical. */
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
  // Followed teams' matches pin first (stable partition, within the
  // current status list) before tournament grouping in renderEvents.
  return pinFollowedEvents(list.filter((ev) => {
    if (state.favOnly && !state.favourites.has('ev:' + ev.id)) return false;
    if (state.sportFilter !== 'all' && ((ev.sport && ev.sport.name) || 'Other') !== state.sportFilter) return false;
    if (q) {
      const hay = [
        ev.team1 && ev.team1.name, ev.team2 && ev.team2.name,
        ev.tournament && ev.tournament.name, ev.sport && ev.sport.name,
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }));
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
    const line = feat.querySelector('.featured-info[data-feat-current="1"] .featured-meta-line')
      || feat.querySelector('.featured-meta-line');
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
  // Mini/PiP over Home: no score fetch/patch beside decode.
  if (watchSession.play && isMiniOpen()) return;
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

// --- Home design G+F (user pick 2026-12-09) -----------------------
// Greeting head + live glass colour cards (design G), then league
// sections (design F) with the best/top leagues on top: Champions
// League, La Liga, Premier League, Ligue 1, then the rest by
// live-first / match count. All data is the real events feed.
function greetingForHour(h) {
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
// Top league/event priority (Shihab 2026-12-24): Home featured
// and league sections always put the biggest competitions first,
// on every source. Lower = higher. Unknown leagues rank last and
// keep the live/count/name ordering in orderLeagueGroups.
function leagueRank(name) {
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!n) return 100;
  const has = (...words) => words.some((w) => n.includes(w));
  // Lower-tier variants first so substrings cannot promote them.
  if (has('world cup qual', 'qualifiers', 'qualifier')) return 12;
  if (has('afc champions', 'asian champions')) return 14;
  if (has('women', 'u17', 'u 17', 'u19', 'u 19', 'u20', 'u 20', 'u21', 'u 21', 'youth', 'futsal')) return 60;
  if (has('indian premier league') || n === 'ipl') return 10;
  if (has('bangladesh premier league') || n === 'bpl') return 11;
  if (has('icc', 'cricket world cup', 't20 world cup', 'champions trophy', 'asia cup')) return 9;
  if (has('fifa world cup', 'world cup')) return 0;
  if (has('champions league') || n === 'ucl' || has('uefa champions')) return 1;
  if (has('premier league') || n === 'epl' || has('english premier')) return 2;
  if (has('la liga', 'laliga')) return 3;
  if (has('serie a') && !has('brasil', 'brazil')) return 4;
  if (n === 'bundesliga' || has('german bundesliga')) return 5;
  if (has('ligue 1')) return 6;
  if (has('europa league')) return 7;
  if (has('uefa euro', 'european championship', 'copa america',
      'africa cup of nations', 'afcon', 'afc asian cup', 'gold cup')) return 8;
  if (has('nations league')) return 12;
  if (has('fa cup', 'copa del rey', 'coppa italia', 'dfb pokal',
      'efl cup', 'carabao cup', 'coupe de france', 'supercopa',
      'super cup', 'community shield')) return 13;
  if (has('conference league', 'libertadores', 'sudamericana')) return 14;
  if (has('eredivisie', 'primeira liga', 'portuguese', 'super lig',
      'scottish premiership', 'major league soccer', 'saudi pro',
      'brasileirao', 'brazilian serie', 'primera division',
      'liga mx', 'j1 league', 'k league')) return 15;
  if (has('pakistan super league', 'big bash', 'the hundred', 'sa20', 'psl')) return 16;
  if (has('international friendly', 'friendly')) return 17;
  return 100;
}
function evStartMs(ev) {
  if (!ev) return 0;
  if (ev.start_timestamp) return ev.start_timestamp * 1000;
  const t = Date.parse(ev.start_time_utc || '');
  return Number.isFinite(t) ? t : 0;
}
// Home match order: top league/event first, then followed teams,
// then kickoff (upcoming soonest first, ended most recent first,
// live earliest kickoff first). Used for featured + every source
// home section, so no source can bury a top match in feed order.
function sortHomeEvents(list, status) {
  return [...(list || [])].sort((a, b) => {
    const ra = leagueRank(a.tournament && a.tournament.name);
    const rb = leagueRank(b.tournament && b.tournament.name);
    if (ra !== rb) return ra - rb;
    const fa = (typeof eventFollowed === 'function' && eventFollowed(a)) ? 0 : 1;
    const fb = (typeof eventFollowed === 'function' && eventFollowed(b)) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const ta = evStartMs(a); const tb = evStartMs(b);
    if (ta && tb && ta !== tb) return status === 'ended' ? tb - ta : ta - tb;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}
// groups: [{name, logo, items}] -> ordered copy. Ranked leagues
// keep priority order; unranked sort live-first, then by count,
// then name (stable, no feed-order surprises on refresh).
function orderLeagueGroups(groups) {
  const liveCount = (g) => g.items.filter((ev) =>
    (ev.status || '').toLowerCase() === 'live' || state.statusFilter === 'live').length;
  return [...groups].sort((a, b) => {
    const ra = leagueRank(a.name); const rb = leagueRank(b.name);
    if (ra !== rb) return ra - rb;
    if (ra < 100) return a.name.localeCompare(b.name);
    const la = liveCount(a); const lb = liveCount(b);
    if (la !== lb) return lb - la;
    if (a.items.length !== b.items.length) return b.items.length - a.items.length;
    return a.name.localeCompare(b.name);
  });
}
// Hero live cards: up to 3, top leagues first, followed teams
// first within that. Only on the Live list, never while searching
// or in favourites-only (those are focused lists, not a home page).
function homeHeroPick(list) {
  if (state.homeQuery.trim() || state.favOnly) return [];
  const sorted = sortHomeEvents(list, 'live');
  // One card per league first, then
  // fill any remaining slots in the same order.
  const picked = [];
  const seenLeagues = new Set();
  sorted.forEach((ev) => {
    const lg = (ev.tournament && ev.tournament.name) || '';
    if (picked.length < 3 && !seenLeagues.has(lg)) { picked.push(ev); seenLeagues.add(lg); }
  });
  sorted.forEach((ev) => { if (picked.length < 3 && !picked.includes(ev)) picked.push(ev); });
  return picked;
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
// Hand-drag for horizontal rows (Shihab 2026-12-23: trending
// row + featured card auto-changed but could not be moved by
// hand — same touch-action root as the source chips). Native
// pan-x scrolling does the work on touch; pointer drag covers
// mouse/harness; snap settles; click after a real drag is
// suppressed so a swipe never opens a card.
function bindDragScroll(row) {
  if (!row || row.dataset.dragScroll) return;
  row.dataset.dragScroll = '1';
  let drag = null; let suppressUntil = 0;
  row.addEventListener('pointerdown', (e) => {
    // Touch/pen: native pan-x scroll only. Pointer-dragging on
    // touch fought the native scroller + mandatory snap and
    // the row would not move on Shihab's phone (2026-12-23).
    if (e.pointerType && e.pointerType !== 'mouse') return;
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
    if (drag && drag.moved) {
      suppressUntil = Date.now() + 400;
      /* Clean settle (Shihab 2026-12-23 video: trending drag left
         cards cut/overlapping): glide to the nearest card start
         instead of stopping mid-card. Native touch scroll keeps
         CSS mandatory snap; this covers pointer drag. */
      const cards = row.children;
      if (cards.length) {
        let best = 0; let bestDist = Infinity;
        for (let i = 0; i < cards.length; i++) {
          const target = cards[i].offsetLeft - row.offsetLeft;
          const dist = Math.abs(target - row.scrollLeft);
          if (dist < bestDist) { bestDist = dist; best = target; }
        }
        row.scrollTo({ left: best, behavior: 'smooth' });
      }
    }
    drag = null;
    row.classList.remove('dragging');
  };
  row.addEventListener('pointerup', end, { passive: true });
  row.addEventListener('pointercancel', end, { passive: true });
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
  /* True slide track (Shihab 2026-12-26 video): the old
     single-panel fade-out/fade-in left a blank card and ghost
     text between matches. Outgoing and incoming panels now sit
     side by side on one track and move together — no blank
     frame, no opacity overlap, swipe continues from the finger. */
  const track = document.createElement('div');
  track.className = 'featured-track';
  root.appendChild(track);
  let index = 0, front = 0, timer = null, hold = false, current = null;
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
    // No carousel rotation beside a playing stream (watch/mini/
    // PiP): the transform + crest repaint is pure decode rivals.
    const streamOpen = watchSession.play && (watchSession.mounted || isMiniOpen());
    if (document.hidden || streamOpen) { timer = setTimeout(arm, FEATURED_POLL); return; }
    timer = setTimeout(() => { if (document.hidden) { arm(); return; } if (root.isConnected) go(index + 1); }, FEATURED_MS);
  }
  function byStatusLive(ev) {
    return String(ev.status || '').toLowerCase() === 'live'
      || (state.events.live || []).some((x) => String(x.id) === String(ev.id));
  }
  function paintBg(ev) {
    const art = (ev.team1 && ev.team1.logo) || (ev.tournament && ev.tournament.logo) || '';
    layers[front].style.backgroundImage = art ? 'url("' + String(art).replace(/"/g, '%22') + '")' : '';
    layers[front].style.backgroundColor = '#17131c'; /* fixed featured surface */
    layers[front].classList.add('on'); layers[1 - front].classList.remove('on');
    front = 1 - front;
  }
  function buildPanel(ev) {
    const live = byStatusLive(ev);
    const panel = document.createElement('div');
    panel.className = 'featured-info';
    const { title } = eventTitleSub(ev);
    const league = (ev.tournament && ev.tournament.name) || '';
    // Live meta is clock/score only (LIVE chip above); no meta
    // line at all when neither is known. Upcoming unchanged.
    const meta = live ? featuredMetaLine(ev) : featuredCountdown(ev);
    panel.innerHTML = '<div class="featured-in"><div class="featured-meta">'
      + (live ? '<span class="pill accent">LIVE</span>' : '<span class="pill">Upcoming</span>')
      + (league ? '<span class="pill">' + esc(league) + '</span>' : '')
      + '</div><h1>' + esc(title) + '</h1>'
      + '<p class="featured-meta-line"' + (meta ? '' : ' hidden') + '>'
      + esc(meta) + '</p></div>'
      + '<div class="btns">' + (live
        ? '<button type="button" class="btn primary" data-feat-watch>Watch Now</button>'
        : '<span class="pill">' + esc(featuredCountdown(ev)) + '</span>')
      + '</div>';
    const watch = panel.querySelector('[data-feat-watch]');
    if (watch) watch.addEventListener('click', () => playEventFastest(ev));
    return panel;
  }
  function markCurrent(panel, ev) {
    if (current && current !== panel) delete current.dataset.featCurrent;
    current = panel;
    panel.dataset.featCurrent = '1';
    // Row scores land after first paint; patchRowScores fills
    // this panel's line in by event id when they arrive.
    root.dataset.featEvId = byStatusLive(ev) ? String(ev.id) : '';
    dots.forEach((d, i) => d.classList.toggle('on', i === index));
  }
  const warmedArt = new Set();
  function warmNeighbours() {
    [index + 1, index - 1].forEach((n) => {
      const ev = slides[((n % slides.length) + slides.length) % slides.length];
      const art = ev && ((ev.team1 && ev.team1.logo)
        || (ev.tournament && ev.tournament.logo));
      if (!art || warmedArt.has(art)) return;
      warmedArt.add(art);
      const img = new Image(); img.decoding = 'async'; img.src = art;
    });
  }
  function paint() {
    const ev = slides[index];
    paintBg(ev);
    const panel = buildPanel(ev);
    track.innerHTML = '';
    track.style.transform = '';
    track.appendChild(panel);
    markCurrent(panel, ev);
    warmNeighbours();
    arm();
  }
  let animating = false;
  function go(next, fromPx) {
    const i = ((next % slides.length) + slides.length) % slides.length;
    if (animating) return;
    if (i === index && timer) { arm(); return; }
    const dir = (i === (index + 1) % slides.length) ? 1 : -1;
    index = i;
    if (reduced || !root.isConnected || !current || !track.animate) { paint(); return; }
    const ev = slides[index];
    const old = current;
    const incoming = buildPanel(ev);
    old.setAttribute('aria-hidden', 'true');
    if (dir > 0) track.appendChild(incoming);
    else track.insertBefore(incoming, old);
    markCurrent(incoming, ev);
    paintBg(ev);
    const from = Math.round(fromPx || 0);
    const start = dir > 0
      ? 'translate3d(' + from + 'px,0,0)'
      : 'translate3d(calc(-100% + ' + from + 'px),0,0)';
    const end = dir > 0 ? 'translate3d(-100%,0,0)' : 'translate3d(0,0,0)';
    track.style.transform = start;
    const width = root.clientWidth || 360;
    const travelled = dir > 0 ? Math.max(0, -from) : Math.max(0, from);
    const duration = Math.max(300, Math.min(520,
      Math.round(520 * Math.max(0.4, 1 - travelled / width))));
    animating = true;
    clearTimeout(timer); timer = null;
    const anim = track.animate(
      [{ transform: start }, { transform: end }],
      { duration, easing: 'cubic-bezier(0.3,0.7,0.3,1)', fill: 'forwards' });
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (old.parentNode) old.remove();
      track.style.transform = '';
      try { anim.cancel(); } catch (_) {}
      animating = false;
      arm();
    };
    anim.onfinish = finish;
    setTimeout(finish, duration + 120);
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
  // Hand swipe (Shihab 2026-12-23): drag left/right moves the
  // card with the finger, release past the threshold changes
  // slide (dots sync in paint), otherwise it snaps back.
  // Auto-rotate pauses for the gesture, then re-arms.
  if (slides.length > 1) {
    let swipe = null; let suppressUntil = 0;
    root.addEventListener('pointerdown', (e) => {
      if (animating || e.target.closest('.hero-ctrl')) return;
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false,
        dx: 0, lastX: e.clientX, lastT: performance.now(), vx: 0 };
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
        const now = performance.now();
        if (now > swipe.lastT) {
          swipe.vx = 0.7 * swipe.vx + 0.3 * ((e.clientX - swipe.lastX) / (now - swipe.lastT));
        }
        swipe.lastX = e.clientX; swipe.lastT = now;
        swipe.dx = Math.max(-140, Math.min(140, dx * 0.55));
        track.style.transform = 'translate3d(' + swipe.dx + 'px,0,0)';
      }
    }, { passive: true });
    const endSwipe = (e) => {
      if (!swipe) return;
      const dx = e.clientX - swipe.x;
      const wasMoved = swipe.moved;
      const endDx = swipe.dx, endVx = swipe.vx;
      swipe = null;
      root.classList.remove('dragging');
      hold = false;
      if (wasMoved) {
        suppressUntil = Date.now() + 400;
        const flick = Math.abs(endVx) > 0.35 && Math.abs(dx) > 24;
        if (dx <= -48 || (flick && endVx < 0)) go(index + 1, endDx);
        else if (dx >= 48 || (flick && endVx > 0)) go(index - 1, endDx);
        else if (track.animate && endDx) {
          // Snap back on the same track, no jump.
          const from = 'translate3d(' + endDx + 'px,0,0)';
          const anim = track.animate(
            [{ transform: from }, { transform: 'translate3d(0,0,0)' }],
            { duration: 260, easing: 'cubic-bezier(0.3,0.7,0.3,1)', fill: 'forwards' });
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            track.style.transform = '';
            try { anim.cancel(); } catch (_) {}
            arm();
          };
          anim.onfinish = finish;
          setTimeout(finish, 380);
        } else { track.style.transform = ''; arm(); }
      } else {
        track.style.transform = '';
        arm();
      }
    };
    root.addEventListener('pointerup', endSwipe, { passive: true });
    root.addEventListener('pointercancel', endSwipe, { passive: true });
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
  let budget = isMobileDoc() ? 20 : 24; // first chunk: a screenful; the rest streams per frame so the tap paints instantly on a low-end phone
  let units = [];
  const flush = () => {
    if (!units.length) return;
    const run = units;
    jobs.push(() => run.forEach((u) => u()));
    units = [];
    jobCards = 0;
    budget = isMobileDoc() ? 16 : 40;
  };
  const pushUnit = (fn, cards) => {
    if (jobCards > 0 && jobCards + cards > budget) flush();
    units.push(fn);
    jobCards += cards;
    if (jobCards >= budget) flush();
  };
  /* Featured carousel (AniFam heroCarousel values: 7000ms rotate,
     2000ms hidden poll, max 8 slides, hover hold, dots+arrows).
     Slides = live first then upcoming; fixed card colour. */
  const heroPick = homeHeroPick(byStatus.live || []);
  const featured = (state.homeQuery.trim() || state.favOnly) ? []
    : [...heroPick,
       ...sortHomeEvents((byStatus.live || []).filter((ev) => !heroPick.includes(ev)), 'live'),
       ...sortHomeEvents(byStatus.upcoming || [], 'upcoming')].slice(0, 8);
  const hero = featured;
  const heroIds = new Set();
  if (featured.length) {
    pushUnit(() => els.eventList.appendChild(featuredCarousel(featured)), 1);
  }
  sections.forEach(([status, label]) => {
    const rowsAll = sortHomeEvents((byStatus[status] || []).filter((ev) => !heroIds.has(ev.id)), status);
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
            gh.innerHTML = `<div class="t-head">${logo}<span class="t-name league-badge" style="background:${FIXED_FALLBACK_BG}">${esc(name)}</span><span class="t-count">${g.items.length} match${g.items.length === 1 ? '' : 'es'}</span></div>`;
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

/* Resume instant (Shihab 2026-12-23): after a long minimize
   Android kills the process, so reopening is a cold boot. The
   last home payload is kept in localStorage (trimmed, size-
   guarded) and painted immediately on cold boot while the real
   fetch refreshes behind it — same page, no black/skeleton wait.
   Mobile only; desktop cold start is unchanged. */
const HOME_CACHE_KEY = 'vertex.homeCache.v1';
function saveHomeCache(src) {
  if (!isMobileDoc()) return;
  try {
    const trim = (list, cap) => (list || []).slice(0, cap).map((ev) => ({
      ...ev, streams: Array.isArray(ev.streams) ? ev.streams.slice(0, 12) : ev.streams,
    }));
    const payload = JSON.stringify({
      source: src, ts: Date.now(),
      live: trim(state.events.live, 80),
      upcoming: trim(state.events.upcoming, 40),
      ended: trim(state.events.ended, 40),
    });
    if (payload.length < 1500000) localStorage.setItem(HOME_CACHE_KEY, payload);
  } catch { /* quota/private mode: cache is best-effort */ }
}
function paintHomeCache(src) {
  if (!isMobileDoc()) return false;
  try {
    const raw = localStorage.getItem(HOME_CACHE_KEY);
    if (!raw) return false;
    const c = JSON.parse(raw);
    if (!c || c.source !== src || Date.now() - (c.ts || 0) > 12 * 3600 * 1000) return false;
    const live = asArray(c.live), upcoming = asArray(c.upcoming), ended = asArray(c.ended);
    if (!live.length && !upcoming.length && !ended.length) return false;
    state.events = { live, upcoming, ended };
    state.eventsFetchedAt = c.ts || 0; // stale: entry refresh still fires
    state.loaded.home = true;
    // Stamp the painted payload: if the fresh fetch returns the
    // same rows, loadEvents sees no change and keeps this DOM
    // untouched instead of repainting it (cache flicker).
    payloadSig.home = eventsSignature(state.events);
    dirtyRender.home = false;
    buildSportChips();
    updateMatchCounts();
    renderQuiet(els.eventList, renderEvents);
    updateHomeGreeting();
    return true;
  } catch { return false; }
}

/* Sofascore warm-up (Shihab 2026-12-26, optional faster):
   once Home has loaded and the main thread is idle, fetch
   today's Sofascore rows in the background so the first
   Scores tap paints from the Rust scheduled/live cache
   instead of waiting on 15 paced category requests. Same
   single cycle loadScores would run, just earlier; pace,
   cache TTLs and breaker unchanged. Once per session. */
let sofaWarmed = false;
function warmSofascoreToday() {
  if (sofaWarmed || MOCK) return;
  sofaWarmed = true;
  const go = () => {
    invoke('get_sofascore_scores',
      { date: scoresDateKey(0), allowCache: true }).catch(() => {});
  };
  if ('requestIdleCallback' in window) {
    requestIdleCallback(go, { timeout: 6000 });
  } else setTimeout(go, 3000);
}

async function loadEvents(force, quiet) {
  if (loadInFlight.home) return loadInFlight.home;
  const src = state.source;
  // Cold boot after process kill: paint the last list first.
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
    // Early fetch started in index.html head, parallel with
    // script parse (startup speed 2026-12-26): consume once
    // when it matches this source and this is not a forced
    // refresh; otherwise the normal invoke path.
    let res;
    const early = window.__vertexEarlyEvents;
    if (!force && early && early.source === src && early.promise) {
      window.__vertexEarlyEvents = null;
      res = await early.promise;
    } else {
      if (early && early.source === src) window.__vertexEarlyEvents = null;
      res = await invoke('get_live_events', { force: !!force, source: src });
    }
    if (src !== state.source) return; // switched mid-load: discard
    state.events = {
      live: asArray(res.live),
      upcoming: sourceHasSections(src) ? asArray(res.upcoming) : [],
      ended: sourceHasSections(src) ? asArray(res.ended) : [],
    };
    state.serverTime = res.server_time_utc || null;
    state.mirrorServerTime = res.mirror_server_time_utc || null;
    state.eventsFetchedAt = Date.now();
    if (window.__vertexTiming && !window.__vertexTiming.homeFresh) window.__vertexTiming.homeFresh = performance.now();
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
    warmSofascoreToday();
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
      // toast, not an error page replacing good content.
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
// Ping cache (Shihab 2026-12-24): reopening the same match/channel
// within a minute reuses the measured ping/playable verdict instead
// of re-probing every server — winner first from cache, background
// probes only for servers with no fresh verdict. The winner still
// resolves fresh in the player, so tokens never go stale.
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
  } else if (document.documentElement.classList.contains('mobile')) {
    // Low-end lag: Auto preferred the FHD server (0.88), and a
    // single-rung FHD stream cannot be capped down in the
    // player. On mobile HD wins ties; FHD is the fallback.
    f = h === 720 ? 0.88 : h && h <= 480 ? 0.94 : h > 1080 ? 1.2 : h >= 1080 ? 1.08 : 0.97;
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
    fastest: false,
    failReason: null,
    _resolved: null,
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

function markFastest(options) {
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
  for (let i = 0; i < Math.min(concurrency, queue.length); i++) {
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
    markFastest(options);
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
// player's list is re-sorted by measured latency (resortStreams) so
// failover tries the fastest remaining server next. The 5 s cap only
// bounds the race, never the shell. Servers known failed/blocked
// (403/404 in the race) are already marked unavailable and are
// skipped both here and by the player's failover.
async function playOptions(options, playCtx, racePromise) {
  sortOptionsByLatency(options);
  markFastest(options);
  // Every server is probe-tested in the background; paint each
  // row's ping as its probe settles (the race may have started as
  // a hover prefetch, before this player existed).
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
        // Race done: notify only the player still showing THIS
        // stream. No visual re-sort (anti-flicker) — failover
        // ranking is internal to the player.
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
      return pick._resolved || pick.resolve();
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
  // Phone: start the server race AFTER the player page paints.
  // Starting 3 resolve/probe chains inside the click task stole
  // the main thread + radio from the page transition itself.
  // autoPick still waits its bounded 900 ms from player open.
  const raceP = fresh ? hit.promise
    : isMobileDoc()
      ? new Promise((resolve) => deferAfterPaint(
          () => resolve(raceStreams(options).catch(() => null))))
      : raceStreams(options);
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
      fastest: false,
      failReason: null,
      _resolved: null,
      _healthKey: { channelId: chId, index: i, total: streams.length },
      _pingKey: src + ':ch:' + chId + ':' + i,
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
      return pick._resolved || pick.resolve();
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
      const runRace = () => raceStreams(opts);
      raceP = (isMobileDoc()
        ? new Promise((resolve) => deferAfterPaint(
            () => resolve(runRace().catch(() => null))))
        : runRace()).then((race) => {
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

function openChannelStreams(ch, zapCtx) {
  const streams = Array.isArray(ch.streams) ? ch.streams : [];
  if (!streams.length) {
    toast('No streams listed for this channel yet.');
    return;
  }
  const built = channelPlayDescriptor(ch, zapCtx && zapCtx.source);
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
  scheduleNavReplace();
  loadLazyChannelCategory(value);
}

function channelBack() {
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
    if (state.favOnly && !state.favourites.has('ch:' + (ch.id != null ? ch.id : ch.name))) return false;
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
/* Category box icon (Shihab 2026-12-24): MEDA+ genre rows carry no
   category logo in the feed (logo:"" in meda.rs), and lazy dirs on
   the other sources can arrive logo-less too — refresh could never
   conjure one, so the boxes showed giant watermark letters. Every
   category now gets a real SVG genre icon; a feed logo (or the
   first channel logo in that category) still wins where present. */
const CATEGORY_ICON_PATHS = [
  [/sport|football|soccer|cricket|tennis|golf|racing|f1|motogp|wwe|wrestl|boxing|ufc|mma|basket|baseball|hockey|rugby|olympic|athletic/,
    '<circle cx="12" cy="12" r="9"/><path d="m12 7 3.2 2.3-1.2 3.7h-4L8.8 9.3Z"/><path d="M12 3v4M20.6 9.3 16.2 9.3M17.5 19.3 14 16M6.5 19.3 10 16M3.4 9.3l5.4 0"/>'],
  [/news|headline|politic|world|current/,
    '<path d="M4 5h13v14H6a2 2 0 0 1-2-2Z"/><path d="M17 8h3v9a2 2 0 0 1-2 2"/><path d="M7 9h7M7 13h7M7 17h4"/>'],
  [/movie|film|cinema|hollywood|bollywood|vod/,
    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 10h4M3 15h4M17 10h4M17 15h4"/>'],
  [/kid|child|cartoon|anim|disney|nick/,
    '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>'],
  [/music|song|audio|radio|concert/,
    '<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>'],
  [/document|docu|history|science|nature|discovery|national geo|wild|animal|planet/,
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
  [/relig|islam|quran|christian|hindu|spiritual|faith/,
    '<path d="M12 21c-4-3.5-7-6.6-7-10a7 7 0 0 1 14 0c0 3.4-3 6.5-7 10Z"/><circle cx="12" cy="11" r="2.6"/>'],
  [/lifestyle|home|garden|fashion|beauty|health|fitness|yoga|food|cook|kitchen|travel|tour/,
    '<path d="m3 11 9-7 9 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>'],
  [/entertain|comedy|drama|series|show|reality|talk|variety|general|family/,
    '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="m8.5 3.5 3.5 3.5 3.5-3.5"/>'],
  [/business|finance|market|econom|stock|money/,
    '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'],
  [/game|gaming|esport/,
    '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7.5 10.5v3M6 12h3"/><path d="M16 10.8h.01M18.4 13.2h.01"/>'],
  [/education|learn|school|study|book/,
    '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'],
  [/bangla|bengali|india|hindi|urdu|arab|turk|spanish|french|german|italian|portuguese|language|regional|country|international/,
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
];
function categoryIconHtml(name, cls) {
  const n = String(name || '').toLowerCase();
  const hit = CATEGORY_ICON_PATHS.find(([re]) => re.test(n));
  const paths = hit ? hit[1]
    : '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="m8.5 3.5 3.5 3.5 3.5-3.5"/>';
  return `<span class="${cls || 'cat-box-logo'} cat-box-icon" aria-hidden="true">`
    + `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths}</svg></span>`;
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
    // Feed logo first, then the first channel logo in the category
    // (firstLogo was computed but never used — logo-less dirs stayed
    // blank/generic even after refresh).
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
      // MEDA+ genre box: genre icon (feed sends no category logo),
      // name, N live. No giant watermark letters.
      b.className = 'cat-box meda-genre-box';
      b.innerHTML = categoryIconHtml(d.name)
        + `<span class="meda-genre-main"><span class="cat-box-name">${esc(d.name)}</span>`
        + `<span class="meda-genre-live">${d.count} live</span></span>`;
    } else {
      b.className = 'cat-box';
      const logoHtml = d.logo
        ? `<img class="cat-box-logo" src="${esc(d.logo)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML=categoryIconHtml(${esc(JSON.stringify(d.name))})">`
        : categoryIconHtml(d.name);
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
      ? `<img class="broadcaster-logo" src="${esc(rec.logo)}" alt="" loading="lazy" decoding="async" onerror="this.outerHTML=categoryIconHtml(${esc(JSON.stringify(rec.name))},'broadcaster-logo')">`
      : categoryIconHtml(rec.name, 'broadcaster-logo');
    b.innerHTML = logoHtml
      + `<span class="broadcaster-name">${esc(rec.name)}</span>`
      + `<span class="broadcaster-count">${rec.count} channel${rec.count === 1 ? '' : 's'}</span>`;
    b.addEventListener('click', () => {
      channelScrollSave('broadcasters');
      state.channelBroadcaster = rec.name;
      state.channelView = 'list';
      renderChannels();
      if (els.mainScroll) els.mainScroll.scrollTop = 0;
      scheduleNavReplace();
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
    && !state.channelQuery.trim() && !state.favOnly && state.loaded.channels;
  if (boxesView) {
    els.channelGrid.innerHTML = '';
    renderChannelHead();
    renderChannelBoxes();
    return;
  }
  if (state.channelView === 'broadcasters' && state.loaded.channels
      && !state.channelQuery.trim() && !state.favOnly) {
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
    quietEmptyInto(els.channelEmpty, 'Channels not available!',
      'Try another category or search.', 'search');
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
  const jobs = chunkJobs(shownChannels, isMobileDoc() ? 24 : 48, isMobileDoc() ? 24 : 48, (ch, idx) => {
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
  const cached = state.channels.length > 0;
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

function playHighlight(h) {
  const f = hlFields(h);
  const hid = h.id != null ? String(h.id) : '';
  if (!hid) { toast('This highlight has no playable video.'); return; }
  playStreams(f.title, f.tourn || '', false,
    [{ label: 'Highlight', resolve: () => invoke('resolve_highlight', { highlightId: hid }) }], 0,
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
  const jobs = chunkJobs(shown, isMobileDoc() ? 12 : 24, 36, (h) => {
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
    els.hlStatus.textContent = `${state.highlights.length} highlights${MOCK ? ' · demo data (no desktop shell)' : ''}`;
  } catch (e) {
    if (src !== state.source) return; // switched mid-load: discard
    els.hlLoading.classList.add('hidden');
    if (cached) {
      if (!quiet) toast('Could not refresh highlights — showing the last loaded list.');
      return;
    }
    feedError(els.hlError, 'Could not load highlights', e,
      () => loadHighlights(true), 'btnRetryHl');
    els.hlStatus.textContent = 'Highlights failed to load — check your connection and retry.';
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
  const scoreText = m.score_text || (typeof m.score === 'string' ? m.score : '');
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
// (All default / Football / Cricket / Favourite),
// league-grouped score rows with crest logos and live minute.
// Source-independent: the source chip is never consulted.
// Football comes via Rust: Sofascore first (its rows carry
// sofascoreId for the match-detail panel), then Livescore
// (one request, every stage), then ESPN scoreboard (39
// curated leagues); on today the last-good caches come after
// every fresh source (Sofascore, Livescore, ESPN).
// Football only (user 2026-12-10): no cricket/other rows.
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
  return Math.max(-3, Math.min(7, offset - days));
}
// Dedicated match page (user 2026-12-23): one match at a time,
// Back restores the list (date/filter/scroll). Detail payloads
// are cached by sofascoreId; live detail auto-refreshes.
let scoreMatchOpen = null; // { it, scroll } while the page is open
const scoreDetailCache = new Map(); // id -> { at, detail }
const scoreDetailFetching = new Set();
const scoreDetailInflight = new Map(); // id -> full-detail promise
// Pointerdown prefetch (Shihab 2026-12-26, detail pages slow
// vs Sofascore instant): the fetch starts on finger-down, so
// by click/open it is already a tap-duration ahead. Only the
// row actually touched prefetches — no list-wide burst.
function prefetchScoreDetail(it) {
  const id = it && sofascoreIdOf(it.m);
  if (id == null) return;
  const key = String(id);
  const cached = scoreDetailCache.get(key);
  if (cached && Date.now() - cached.at < 120000) return;
  if (scoreDetailInflight.has(key)) return;
  const promise = invoke('get_sofascore_match_detail', { id })
    .then((detail) => {
      scoreDetailCache.set(key, { at: Date.now(), detail });
      return detail;
    });
  promise.catch(() => {});
  scoreDetailInflight.set(key, promise);
  promise.finally(() => {
    if (scoreDetailInflight.get(key) === promise) {
      scoreDetailInflight.delete(key);
    }
  });
}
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
    round: lg.round || '', id: lg.id != null ? lg.id : null,
    logo: lg.logo || (lg.id != null
      ? 'https://img.sofascore.com/api/v1/unique-tournament/' + lg.id + '/image' : '') };
}
function leagueIconHtml(league) {
  // Every league/division/cup carries its Sofascore icon
  // (unique-tournament image, verified 200); initials badge
  // only when no id/logo is known.
  if (league && league.logo) {
    return '<span class="score-league-icon">' + scoreCrestHtml(league.name, league.logo) + '</span>';
  }
  return '<span class="score-league-badge" style="background:' + FIXED_FALLBACK_BG + '">'
    + esc(scoreLeagueBadge(league ? league.name : '', league ? league.country : '')) + '</span>';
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
// Watch join pool: the ACTIVE source's live events, so the Scores
// page's Watch buttons resolve against the same source the user is
// browsing. state.events.live is reused when Home is loaded; a cold
// entry straight to Scores fetches the pool source-pinned (60 s).
let livePool = [];
let livePoolAt = 0;
let livePoolFlight = null;
function refreshLivePool(force) {
  if ((state.events.live || []).length) {
    livePool = state.events.live;
    livePoolAt = Date.now();
    return Promise.resolve(livePool);
  }
  if (!force && livePoolAt && Date.now() - livePoolAt < 60000) {
    return Promise.resolve(livePool);
  }
  if (livePoolFlight) return livePoolFlight;
  const src = state.source;
  livePoolFlight = invoke('get_live_events', { force: !!force, source: src })
    .then((res) => {
      if (src !== state.source) return livePool;
      livePool = asArray(res && res.live);
      livePoolAt = Date.now();
      if (state.tab === 'scores' && state.scoresData) renderScores();
      return livePool;
    })
    .catch(() => livePool) // Watch just stays absent
    .finally(() => { livePoolFlight = null; });
  return livePoolFlight;
}
function watchEventFor(t1, t2, aliases1, aliases2) {
  // Exact, fuzzy, and ESPN shortName/altName alias (RMA/ARS) joins.
  const live = livePool || [];
  const alias = (v) => (Array.isArray(v) ? v : [v]).map(normName).filter(Boolean);
  const namesA = [normName(t1)].concat(alias(aliases1)).filter(Boolean);
  const namesB = [normName(t2)].concat(alias(aliases2)).filter(Boolean);
  if (!namesA.length || !namesB.length) return null;
  const matchName = (pool, x) => pool.some((a) => a === x
    || (a.length >= 4 && x.length >= 4
      && (x.indexOf(a) >= 0 || a.indexOf(x) >= 0)));
  for (const ev of live) {
    if (!ev.streams || !ev.streams.length) continue;
    const x = normName(ev.team1 && ev.team1.name);
    const y = normName(ev.team2 && ev.team2.name);
    if ((matchName(namesA, x) && matchName(namesB, y))
        || (matchName(namesA, y) && matchName(namesB, x))) return ev;
  }
  return null;
}
function buildScoreDateStrip() {
  const strip = els.scoreDateStrip;
  if (!strip) return;
  // Rebuild when the calendar day changes: the old guard
  // (children.length) kept yesterday's dates labelled Today.
  const todayKey = scoresDateKey(0);
  if (strip.children.length && strip.dataset.day === todayKey) return;
  strip.innerHTML = '';
  strip.dataset.day = todayKey;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const base = new Date();
  for (let offset = -3; offset <= 7; offset++) {
    const date = new Date(base);
    date.setDate(date.getDate() + offset);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'score-date';
    b.dataset.dateOffset = offset;
    b.setAttribute('role', 'tab');
    b.innerHTML = '<span>' + (offset === 0 ? 'Today' : days[date.getDay()])
      + '</span><b>' + date.getDate() + '</b>';
    b.addEventListener('click', () => {
      if (state.scoreDateOffset === offset) return;
      state.scoreDateOffset = offset;
      state.scoresCap = 60;
      syncScoreControls();
      // Instant paint from the date cache (Sofascore-like
      // fast date change), then refresh behind it.
      const hit = scoresDateCache[offset];
      if (hit) {
        state.scoresData = hit.data;
        state.scoresSource = hit.source;
        state.scoresLoadedAt = hit.at;
        // Stamp + quiet paint: identical fresh rows keep this
        // DOM, changed rows swap without animation/skeleton.
        payloadSig.scores = scoresSignature(hit.data, hit.source, offset);
        dirtyRender.scores = false;
        renderQuiet(els.scoreList, renderScores);
        paintScoreStatus();
      }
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
// Logo is NOT removed: the crest <img> (img.sofascore.com) sits
// over the initials but stays transparent until it really loads
// (onload adds .loaded). A blocked/hanging/failed CDN therefore
// shows the initials circle, never an empty circle; a loaded
// crest covers the initials. onerror removes the dead img.
function scoreCrestHtml(name, logo) {
  return '<span class="score-crest" style="background:' + FIXED_FALLBACK_BG + '"><span class="score-crest-text">'
    + esc(scoreCrestText(name)) + '</span>' + (logo
      ? '<img src="' + esc(logo) + '" alt="" width="40" height="40" loading="lazy" decoding="async" '
        + 'fetchpriority="low" referrerpolicy="no-referrer" '
        + 'onload="this.classList.add(\'loaded\')" onerror="this.remove()">'
      : '') + '</span>';
}
let cricketByOffset = {}; // offset -> [{sport:'cricket', m}]
let cricketLoading = {};
function loadCricketScores() {
  const offset = state.scoreDateOffset;
  if (cricketByOffset[offset] || cricketLoading[offset]) return;
  cricketLoading[offset] = true;
  invoke('get_sofascore_cricket_scores', { date: scoresDateKey(offset) })
    .then((rows) => {
      cricketByOffset[offset] = asArray(rows).map((m) => ({ sport: 'cricket', m }));
    })
    .catch(() => { cricketByOffset[offset] = []; })
    .finally(() => {
      delete cricketLoading[offset];
      if (state.tab === 'scores'
          && ['cricket', 'all', 'favourite'].includes(state.scoreFilter)) {
        // Empty cricket on All/Favourite changes nothing on
        // screen — keep the DOM. Otherwise quiet swap.
        const rows = cricketByOffset[offset] || [];
        if (rows.length || state.scoreFilter === 'cricket') {
          renderQuiet(els.scoreList, renderScores);
        }
      }
    });
}
function renderScores() {
  clearNoAnim(els.scoreList);
  const football = state.scoresData || [];
  const cricket = cricketByOffset[state.scoreDateOffset] || [];
  if (['cricket', 'favourite'].includes(state.scoreFilter)) {
    loadCricketScores();
  } else if (state.scoreFilter === 'all'
      && !cricketByOffset[state.scoreDateOffset]
      && !cricketLoading[state.scoreDateOffset]) {
    // Stagger cricket 3 s behind football on All (was 20 s,
    // read as very slow): football paints first, the Rust
    // pace gate still spaces every request start.
    cricketLoading[state.scoreDateOffset] = 'delayed';
    const off = state.scoreDateOffset;
    setTimeout(() => {
      if (cricketLoading[off] === 'delayed') delete cricketLoading[off];
      if (state.tab === 'scores') loadCricketScores();
    }, 3000);
  }
  const data = state.scoreFilter === 'cricket' ? cricket
    : state.scoreFilter === 'football' ? football
    : football.concat(cricket);
  const favNorm = followedTeams.map(normName)
    .concat(scoreFollows.filter((x) => x.type === 'team')
      .map((x) => normName(x.name)));
  const favIds = scoreFollows
    .filter((x) => x.type === 'team' || x.type === 'player')
    .map((x) => String(x.type === 'player' ? x.teamId : x.id))
    .filter((x) => x !== 'undefined' && x !== 'null');
  const favMatchIds = scoreFollows.filter((x) => x.type === 'match')
    .map((x) => String(x.id));
  const hasFavourites = followedTeams.length > 0 || scoreFollows.length > 0;
  const items = [];
  data.forEach((entry) => {
    const f = scoreFields(entry.m);
    // scoreFields falls back to the team object when name is '';
    // coerce so empty team-name rows are really skipped.
    f.t1 = typeof f.t1 === 'string' ? f.t1.trim() : '';
    f.t2 = typeof f.t2 === 'string' ? f.t2.trim() : '';
    if (!f.t1 || !f.t2) return;
    const cls = scoreClassify(entry.m);
    if (state.scoreFilter === 'football' && entry.sport !== 'football') return;
    if (state.scoreFilter === 'cricket' && entry.sport !== 'cricket') return;
    const favNameHit = (name) => favNorm.some((n) => n
      && (n === name || (n.length >= 4 && name.length >= 4
        && (name.indexOf(n) >= 0 || n.indexOf(name) >= 0))));
    if (state.scoreFilter === 'favourite'
        && !favNameHit(normName(f.t1))
        && !favNameHit(normName(f.t2))
        && favIds.indexOf(String(entry.m.teams && entry.m.teams.home
          && entry.m.teams.home.id)) < 0
        && favIds.indexOf(String(entry.m.teams && entry.m.teams.away
          && entry.m.teams.away.id)) < 0
        && favMatchIds.indexOf(String(entry.m.sofascoreId != null
          ? entry.m.sofascoreId : entry.m.id)) < 0) return;
    items.push({ sport: entry.sport, m: entry.m, f, cls,
      league: scoreLeague(entry.m) });
  });
  const groups = [];
  const byKey = {};
  items.forEach((it) => {
    const key = it.sport + '|' + it.league.name + '|' + it.league.country;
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
    const ra = leagueRank(a.league.name);
    const rb = leagueRank(b.league.name);
    if (ra !== rb) return ra - rb;
    if (a.live !== b.live) return b.live - a.live;
    return a.league.name.localeCompare(b.league.name);
  });
  els.scoreList.innerHTML = '';
  const frag = document.createDocumentFragment();
  // Trending now (video rec 4): no Sofascore trending endpoint
  // exists (probed 404), so this ranks today's live rows we
  // already have — top leagues first, then most goals.
  if (state.scoreDateOffset === 0
      && state.scoreFilter === 'all') {
    const trending = items
      .filter((it) => it.cls.kind === 'live' || it.cls.kind === 'ht')
      .sort((a, b) => (leagueRank(a.league.name) - leagueRank(b.league.name))
        || (((scoreNum(b.f.s1) || 0) + (scoreNum(b.f.s2) || 0))
          - ((scoreNum(a.f.s1) || 0) + (scoreNum(a.f.s2) || 0))))
      .slice(0, 6);
    if (trending.length >= 2) {
      const sec = document.createElement('section');
      sec.className = 'score-box score-trending';
      sec.innerHTML = '<div class="score-box-head"><h3>Trending now</h3>'
        + '<span>Live</span></div><div class="score-trending-row"></div>';
      const rowEl = sec.querySelector('.score-trending-row');
      trending.forEach((it) => {
        const teams = it.m.teams || {};
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'score-trending-card';
        card.innerHTML = '<span class="score-trending-league">'
          + leagueIconHtml(it.league)
          + '<span class="score-trending-league-name">'
          + esc(it.league.name) + '</span></span>'
          + '<span class="score-trending-teams">'
          + scoreCrestHtml(it.f.t1, (teams.home && teams.home.logo) || '')
          + '<b>' + esc(it.f.t1) + '</b>'
          + '<span class="score-trending-score">'
          + esc((it.f.s1 === '' ? '–' : it.f.s1) + ' – '
            + (it.f.s2 === '' ? '–' : it.f.s2)) + '</span>'
          + '<b>' + esc(it.f.t2) + '</b>'
          + scoreCrestHtml(it.f.t2, (teams.away && teams.away.logo) || '')
          + '</span><span class="score-status ' + it.cls.kind + '">'
          + '<span class="score-chip-dot"></span>' + esc(it.cls.label)
          + '</span>';
        card.addEventListener('pointerdown', () => prefetchScoreDetail(it));
        card.addEventListener('click', () => openScoreMatch(it));
        rowEl.appendChild(card);
      });
      bindDragScroll(rowEl);
      frag.appendChild(sec);
    }
  }
  let shown = 0;
  const total = items.length;
  groups.forEach((g) => {
    if (shown >= state.scoresCap) return;
    const sec = document.createElement('div');
    sec.className = 'score-group';
    sec.innerHTML = '<div class="score-group-head">'
      + leagueIconHtml(g.league)
      + '<span class="score-league-name">' + esc(g.league.name) + '</span>'
      + (g.league.country
        ? '<span class="score-league-country">· ' + esc(g.league.country) + '</span>' : '')
      + '</div>';
    g.items.forEach((it) => {
      if (shown >= state.scoresCap) return;
      shown++;
      sec.appendChild(scoreRow(it));
    });
    frag.appendChild(sec);
  });
  if (!total && state.scoresLoadFailed && !data.length
      && state.scoreDateOffset === 0) {
    // Today load failed with nothing to show: the error card
    // above is the single state — never paint the quiet-empty
    // ("No live scores right now") underneath it as well.
  } else if (!total) {
    const title = state.scoreFilter === 'favourite'
      ? (hasFavourites
        ? 'No favourite matches on this date.'
        : 'No favourites yet.')
      : state.scoreFilter === 'cricket'
        ? (cricketLoading[state.scoreDateOffset]
          ? 'Loading cricket scores…' : 'No cricket scores right now.')
        : 'No scores right now.';
    const v = VAF();
    if (v && typeof document.createElement('div').replaceChildren === 'function') {
      frag.appendChild(v.quietEmpty({
        title, iconName: 'chart',
        sub: state.scoreFilter === 'favourite' && !hasFavourites
          ? 'Follow a team or player from search, and their matches will show here.' : '',
        actionLabel: state.scoreFilter === 'favourite' ? 'Show all scores' : '',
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
        + (state.scoreFilter === 'favourite'
          ? '<button type="button" class="score-showall">Show all scores</button>' : '');
      const showAll = empty.querySelector('.score-showall');
      if (showAll) showAll.addEventListener('click', () => {
        state.scoreFilter = 'all';
        state.scoresCap = 60;
        syncScoreControls();
        renderScores();
      });
      frag.appendChild(empty);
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
    frag.appendChild(more);
  }
  els.scoreList.appendChild(frag);
  els.scoreEmpty.classList.add('hidden');
  renderedKey.scores = scoresRenderKey();
}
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
  const top0 = half === 'away' ? 6 : 56;
  const span = 38;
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
      if (half === 'away') x = 100 - x; // facing the home side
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
  let html = '<section class="score-box score-lineups-box"><div class="score-lineups"><div class="score-lineups-head">'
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
  return html + '</div></section>';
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
    paintHtmlQuiet(panel, '<p class="score-detail-note">'
      + 'No match detail available yet.</p>');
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
  // Match page option tabs like team/player pages (Shihab
  // 2026-12-28): Details / Lineup / Events / Statistics, one
  // panel at a time instead of one long scroll. Data is
  // already loaded, switching is instant, no refetch.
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
  if (stats.length) {
    statsHtml += '<section class="score-box"><div class="score-box-head"><h3>Statistics</h3></div><div class="score-stats">' + stats.map((st) => {
      const h = scoreNum(st.home); const a = scoreNum(st.away);
      const total = (h != null && a != null) ? Math.abs(h) + Math.abs(a) : 0;
      const hw = total > 0 ? Math.round((Math.abs(h) / total) * 100) : 50;
      const isXg = /expected goals/i.test(st.name || '');
      return '<div class="score-stat' + (isXg ? ' xg' : '') + '">'
        + '<span class="score-stat-val">' + esc(st.home == null || st.home === '' ? '–' : st.home) + '</span>'
        + '<span class="score-stat-mid"><span class="score-stat-name">'
        + esc(isXg ? 'Expected goals (xG)' : (st.name || '')) + '</span>'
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
  if (paintHtmlQuiet(panel, html)) {
    bindScoreMatchRows(panel);
    bindScoreSubLinks(panel);
  }
}
function loadScoreDetail(panel, it, force) {
  const id = sofascoreIdOf(it.m);
  if (id == null) {
    paintHtmlQuiet(panel, '<p class="score-detail-note">'
      + 'Match detail is not available for this match'
      + (it.m && it.m.livescoreId != null
        ? ' (Livescore row — no lineups or ratings).' : '.')
      + '</p>');
    return;
  }
  const key = String(id);
  const cached = scoreDetailCache.get(key);
  if (cached) paintScoreDetail(panel, it, cached.detail);
  else paintHtmlQuiet(panel, '<p class="score-detail-note">Loading match detail…</p>');
  const stale = !!force || !cached || Date.now() - cached.at >= 45000;
  if (!stale || scoreDetailFetching.has(key)) return;
  scoreDetailFetching.add(key);
  // Cold open: core detail (one wave, no H2H) paints first,
  // full detail merges behind it. Prefetched/cached/refresh
  // loads go straight to the full payload.
  const inflight = scoreDetailInflight.get(key);
  if (!cached && !inflight) {
    invoke('get_sofascore_match_detail', { id, fast: true })
      .then((detail) => {
        if (panel.isConnected && scoreMatchOpen
            && scoreDetailKey(scoreMatchOpen.it) === scoreDetailKey(it)
            && !scoreDetailCache.has(key)) {
          paintScoreDetail(panel, scoreMatchOpen.it, detail);
        }
      })
      .catch(() => {});
  }
  (inflight || invoke('get_sofascore_match_detail', { id }))
    .then((detail) => {
      scoreDetailCache.set(key, { at: Date.now(), detail });
      if (panel.isConnected && scoreMatchOpen
          && scoreDetailKey(scoreMatchOpen.it) === scoreDetailKey(it)) {
        paintScoreDetail(panel, scoreMatchOpen.it, detail);
      }
    })
    .catch(() => {
      if (cached || !panel.isConnected) return; // keep last-good detail
      paintHtmlQuiet(panel, '<p class="score-detail-note">'
        + 'Could not load match detail.</p>'
        + '<button type="button" class="score-detail-retry">Retry</button>');
      const retry = panel.querySelector('.score-detail-retry');
      if (retry) retry.addEventListener('click', () => loadScoreDetail(panel, it, true));
    })
    .finally(() => scoreDetailFetching.delete(key));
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
  paintHtmlQuiet(els.scoreMatchHead,
    '<div class="score-match-card">'
    + '<div class="score-match-league">'
    + '<span class="score-league-badge" style="background:' + FIXED_FALLBACK_BG + '">'
    + esc(scoreLeagueBadge(it.league.name, it.league.country)) + '</span>'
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
    + '</div>');
  // No Watch/source matches in Scores (Shihab 2026-12-23).
}
// Back bar: circular chevron + title, sticky. Instant tap on
// pointerdown (click kept for keyboard; the trailing click is
// swallowed so one tap steps back exactly once).
function bindScoreBack(btn, fn) {
  if (!btn) return;
  let last = 0;
  btn.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    last = Date.now();
    fn();
  });
  btn.addEventListener('click', () => {
    if (Date.now() - last < 500) return;
    fn();
  });
}
function paintScoreBackbar(titleEl, subEl, title, sub) {
  if (titleEl) titleEl.textContent = title || 'Scores';
  if (subEl) subEl.textContent = sub || '';
}
function openScoreMatch(it) {
  const scroll = scoreMatchOpen ? scoreMatchOpen.scroll
    : (els.mainScroll ? els.mainScroll.scrollTop || 0 : 0);
  scoreMatchOpen = { it, scroll };
  paintScoreBackbar(els.scoreMatchBackTitle, els.scoreMatchBackSub,
    it.f.t1 + ' vs ' + it.f.t2,
    [it.league.name, it.league.country].filter(Boolean).join(' · '));
  paintScoreMatchBell(it);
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
bindScoreBack(els.scoreMatchBack, () => closeScoreMatch(true));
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
function paintScoreSub(keep) {
  const page = scoreSubStack[scoreSubStack.length - 1];
  if (!page) return;
  // keep=true: background merge repaint (core -> full payload)
  // must not yank the user back to Details/top mid-read.
  let keepTab = null;
  let keepScroll = 0;
  if (keep && els.scoreSubBody) {
    const on = els.scoreSubBody.querySelector('[data-score-tab].on');
    keepTab = on ? on.getAttribute('data-score-tab') : null;
    keepScroll = els.mainScroll ? els.mainScroll.scrollTop || 0 : 0;
  }
  scoreSubOpen = true;
  paintScoreBackbar(els.scoreSubBackTitle, els.scoreSubBackSub,
    page.title, page.sub || 'Scores');
  els.scoreListView.classList.add('hidden');
  els.scoreMatchView.classList.add('hidden');
  els.scoreSubView.classList.remove('hidden');
  els.scoreSubBody.innerHTML = page.html;
  if (page.bind) page.bind(els.scoreSubBody);
  if (keep && keepTab && keepTab !== 'details') {
    const btn = els.scoreSubBody.querySelector(
      '[data-score-tab="' + keepTab + '"]');
    if (btn) btn.click();
  }
  if (els.mainScroll) els.mainScroll.scrollTop = keep ? keepScroll : 0;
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
  return scoreBoxHtml(title, '<p class="score-detail-note">Loading…</p>');
}
function scoreSubError(title, retry) {
  return scoreBoxHtml(title,
    '<p class="score-detail-note">Could not load this from Sofascore.</p>'
    + '<button type="button" class="score-detail-retry" data-sub-retry>Retry</button>');
}
function bindSubRetry(root, fn) {
  const btn = root.querySelector('[data-sub-retry]');
  if (btn) btn.addEventListener('click', fn);
}
function scoreMatchItem(m) {
  const f = scoreFields(m);
  f.t1 = String(f.t1 || '').trim(); f.t2 = String(f.t2 || '').trim();
  return { sport: 'football', m, f, cls: scoreClassify(m), league: scoreLeague(m) };
}
function bindScoreMatchRows(root) {
  root.querySelectorAll('[data-sub-match]').forEach((row) => {
    row.addEventListener('pointerdown', () => {
      try {
        prefetchScoreDetail(scoreMatchItem(
          JSON.parse(row.getAttribute('data-sub-match'))));
      } catch (err) { /* stale row */ }
    });
    row.addEventListener('click', () => {
      const m = JSON.parse(row.getAttribute('data-sub-match'));
      openScoreMatch(scoreMatchItem(m));
    });
  });
}
// --- Scores search preload, follows, notifications -------------------------
// Dedicated boxes like Settings: every option group is its own
// card (Recent / Popular teams / Popular players, Notifications /
// Following, hero / Next / Last / Squad, Profile / Season stats).
// Follow contract for the native notification worker:
//   localStorage vertex.scoreFollows = [{type,id,name,logo,teamId?}]
//   localStorage vertex.scoreNotify  = {goal,start,lineup}
// Every change syncs to VertexNative.syncScoreFollows (guarded).
const SCORE_FOLLOWS_KEY = 'vertex.scoreFollows';
const SCORE_NOTIFY_KEY = 'vertex.scoreNotify';
const SCORE_RECENT_KEY = 'vertex.scoreSearchRecent';
const sofaTeamLogo = (id) => 'https://img.sofascore.com/api/v1/team/' + id + '/image';
const sofaPlayerPhoto = (id) => 'https://img.sofascore.com/api/v1/player/' + id + '/image';
const sofaCompLogo = (id) => 'https://img.sofascore.com/api/v1/unique-tournament/' + id + '/image';
const sofaFlag = (code) => code
  ? 'https://img.sofascore.com/api/v1/country/' + code + '/flag' : '';
// Popular preload. Ids verified live 2026-12-23 via
// api.sofascore1.com mirror search (UA "VertexTV Android", HTTP 200):
// Barcelona/Real/Messi/Ronaldo/Yamal/Mbappe from the parent
// probe, Arsenal 42 / Man City 17 / Liverpool 44 / PSG 1644 /
// Bayern 2672 / Haaland 839956 / Bellingham 991011 re-probed here.
const SCORE_POPULAR = [
  { type: 'team', id: 2817, name: 'FC Barcelona', sub: 'Spain' },
  { type: 'team', id: 2829, name: 'Real Madrid', sub: 'Spain' },
  { type: 'team', id: 42, name: 'Arsenal', sub: 'England' },
  { type: 'team', id: 17, name: 'Manchester City', sub: 'England' },
  { type: 'team', id: 44, name: 'Liverpool FC', sub: 'England' },
  { type: 'team', id: 1644, name: 'Paris Saint-Germain', sub: 'France' },
  { type: 'team', id: 2672, name: 'FC Bayern München', sub: 'Germany' },
  { type: 'player', id: 12994, name: 'Lionel Messi', sub: 'Player' },
  { type: 'player', id: 750, name: 'Cristiano Ronaldo', sub: 'Player' },
  { type: 'player', id: 1402912, name: 'Lamine Yamal', sub: 'FC Barcelona', teamId: 2817 },
  { type: 'player', id: 826643, name: 'Kylian Mbappé', sub: 'Real Madrid', teamId: 2829 },
  { type: 'player', id: 839956, name: 'Erling Haaland', sub: 'Manchester City', teamId: 17 },
  { type: 'player', id: 991011, name: 'Jude Bellingham', sub: 'Real Madrid', teamId: 2829 },
].map((x) => ({ ...x, logo: x.type === 'team' ? sofaTeamLogo(x.id) : sofaPlayerPhoto(x.id) }));
// Popular competitions (ids from the tables picker, probed
// 2026-12-23; search/all returns these as uniqueTournament).
const SCORE_POPULAR_COMPS = [
  { type: 'competition', id: 8, name: 'LaLiga', sub: 'Spain' },
  { type: 'competition', id: 17, name: 'Premier League', sub: 'England' },
  { type: 'competition', id: 7, name: 'Champions League', sub: 'Europe' },
  { type: 'competition', id: 23, name: 'Serie A', sub: 'Italy' },
  { type: 'competition', id: 35, name: 'Bundesliga', sub: 'Germany' },
  { type: 'competition', id: 34, name: 'Ligue 1', sub: 'France' },
].map((x) => ({ ...x, logo: sofaCompLogo(x.id) }));
// Popular countries = Sofascore football categories (ids are
// the curated CATEGORIES in Rust sofascore.rs, verified there;
// category/{id}/unique-tournaments is the documented-shape
// endpoint for a country's leagues). Flag codes are ISO-ish;
// England is EN on Sofascore's flag CDN.
const SCORE_POPULAR_COUNTRIES = [
  { type: 'country', id: 32, name: 'Spain', code: 'ES' },
  { type: 'country', id: 1, name: 'England', code: 'EN' },
  { type: 'country', id: 30, name: 'Germany', code: 'DE' },
  { type: 'country', id: 31, name: 'Italy', code: 'IT' },
  { type: 'country', id: 7, name: 'France', code: 'FR' },
  { type: 'country', id: 44, name: 'Portugal', code: 'PT' },
  { type: 'country', id: 35, name: 'Netherlands', code: 'NL' },
  { type: 'country', id: 1088, name: 'Bangladesh', code: 'BD' },
  { type: 'country', id: 352, name: 'India', code: 'IN' },
  { type: 'country', id: 13, name: 'Brazil', code: 'BR' },
  { type: 'country', id: 48, name: 'Argentina', code: 'AR' },
  { type: 'country', id: 310, name: 'Saudi Arabia', code: 'SA' },
].map((x) => ({ ...x, sub: 'Country', logo: sofaFlag(x.code) }));

function scoreItemNorm(s) {
  return String(s || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}
// Subsequence match so "Br" surfaces FC Barcelona at once
// (b..r inside "fcbarcelona"), "RM" Real Madrid, "ym" Yamal.
function scoreSuggestMatch(query, name) {
  const q = scoreItemNorm(query);
  const n = scoreItemNorm(name);
  if (!q) return 0;
  if (n.startsWith(q)) return 100 - n.length;
  const words = String(name || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some((w) => w.startsWith(q))) return 90 - n.length;
  if (n.includes(q)) return 80 - n.length;
  let at = 0; let first = -1; let last = -1;
  for (let i = 0; i < n.length && at < q.length; i++) {
    if (n[i] === q[at]) { if (first < 0) first = i; last = i; at++; }
  }
  if (at < q.length) return -1;
  return 60 - (last - first) - first;
}
function scoreLocalSuggestions(query) {
  const seen = new Set();
  const pool = [];
  scoreRecent().concat(SCORE_POPULAR, SCORE_POPULAR_COMPS,
    SCORE_POPULAR_COUNTRIES).forEach((x) => {
    const k = x.type + ':' + x.id;
    if (!seen.has(k)) { seen.add(k); pool.push(x); }
  });
  if (!String(query || '').trim()) return pool;
  return pool.map((x) => ({ x, s: scoreSuggestMatch(query, x.name) }))
    .filter((r) => r.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((r) => r.x);
}
function scoreRecent() {
  const v = loadJsonStore(SCORE_RECENT_KEY, []);
  return Array.isArray(v)
    ? v.filter((x) => x && (x.type === 'team' || x.type === 'player'
        || x.type === 'competition' || x.type === 'country')
        && x.id != null && x.name).slice(0, 8)
    : [];
}
function saveScoreRecent(item) {
  const entry = { type: item.type, id: item.id, name: item.name,
    logo: item.logo || '', sub: item.sub || '' };
  if (item.type === 'player' && item.teamId != null) entry.teamId = item.teamId;
  const rest = scoreRecent().filter(
    (x) => !(x.type === entry.type && String(x.id) === String(entry.id)));
  saveJsonStore(SCORE_RECENT_KEY, [entry].concat(rest).slice(0, 8));
}

let scoreFollows = loadJsonStore(SCORE_FOLLOWS_KEY, []);
if (!Array.isArray(scoreFollows)) scoreFollows = [];
scoreFollows = scoreFollows.filter((x) => x
  && (x.type === 'team' || x.type === 'player' || x.type === 'match')
  && x.id != null && x.name);
let scoreNotify = loadJsonStore(SCORE_NOTIFY_KEY, null);
scoreNotify = {
  goal: !scoreNotify || scoreNotify.goal !== false,
  start: !scoreNotify || scoreNotify.start !== false,
  lineup: !scoreNotify || scoreNotify.lineup !== false,
};
function isScoreFollowed(type, id) {
  return scoreFollows.some(
    (x) => x.type === type && String(x.id) === String(id));
}
function syncScoreFollowsNative() {
  try {
    window.VertexNative?.syncScoreFollows?.(
      JSON.stringify({ follows: scoreFollows, notify: scoreNotify }));
  } catch (e) { /* native bridge absent (harness/desktop) */ }
}
function paintScoreFollowButtons() {
  document.querySelectorAll('[data-score-follow]').forEach((btn) => {
    let item = null;
    try { item = JSON.parse(btn.getAttribute('data-score-follow')); } catch (e) { /* stale */ }
    if (!item) return;
    const on = isScoreFollowed(item.type, item.id);
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    if (btn.classList.contains('score-follow-btn')) {
      btn.innerHTML = (on ? CHECK_SVG : PLUS_SVG)
        + '<span>' + (on ? 'Following' : 'Follow') + '</span>';
    } else if (btn.classList.contains('score-match-bell')) {
      btn.setAttribute('aria-label',
        (on ? 'Match alerts on: ' : 'Match alerts off: ') + item.name);
      btn.title = on ? 'Match alerts on' : 'Get match alerts';
    } else if (btn.classList.contains('score-follow-star')) {
      btn.innerHTML = starSvg(on, 20);
      btn.setAttribute('aria-label',
        (on ? 'Unfollow ' : 'Follow ') + item.name);
    }
  });
  paintScoreNotifyBadge();
}
function paintScoreNotifyBadge() {
  if (!els.scoreNotifyBtn) return;
  const badge = els.scoreNotifyBtn.querySelector('.score-notify-count');
  if (badge) {
    badge.textContent = String(scoreFollows.length);
    badge.hidden = !scoreFollows.length;
  }
  els.scoreNotifyBtn.classList.toggle('has-follows', !!scoreFollows.length);
}
function toggleScoreFollow(item) {
  const on = !isScoreFollowed(item.type, item.id);
  if (on) {
    const entry = { type: item.type, id: item.id, name: item.name,
      logo: item.logo || '' };
    if (item.type === 'player' && item.teamId != null) {
      entry.teamId = item.teamId;
    }
    if (item.type === 'match') {
      if (item.homeId != null) entry.homeId = item.homeId;
      if (item.awayId != null) entry.awayId = item.awayId;
    }
    scoreFollows = scoreFollows.concat(entry);
    try { window.VertexNative?.requestNotificationPermission?.(); }
    catch (e) { /* guarded */ }
  } else {
    scoreFollows = scoreFollows.filter(
      (x) => !(x.type === item.type && String(x.id) === String(item.id)));
  }
  saveJsonStore(SCORE_FOLLOWS_KEY, scoreFollows);
  saveJsonStore(SCORE_NOTIFY_KEY, scoreNotify);
  syncScoreFollowsNative();
  paintScoreFollowButtons();
  toast(item.type === 'match'
    ? (on ? 'Match alerts on: ' : 'Match alerts off: ') + item.name
    : (on ? 'Following ' : 'Unfollowed ') + item.name);
  if (state.tab === 'scores' && state.scoreFilter === 'favourite'
      && state.scoresData) renderScores();
  return on;
}
function setScoreNotify(key, on) {
  scoreNotify = { ...scoreNotify, [key]: !!on };
  saveJsonStore(SCORE_NOTIFY_KEY, scoreNotify);
  saveJsonStore(SCORE_FOLLOWS_KEY, scoreFollows);
  syncScoreFollowsNative();
  if (on) {
    try { window.VertexNative?.requestNotificationPermission?.(); }
    catch (e) { /* guarded */ }
  }
}
function scoreFollowBtnHtml(item) {
  const on = isScoreFollowed(item.type, item.id);
  return '<button type="button" class="score-follow-btn' + (on ? ' on' : '')
    + '" data-score-follow="' + esc(JSON.stringify(item))
    + '" aria-pressed="' + on + '">'
    + (on ? CHECK_SVG : PLUS_SVG)
    + '<span>' + (on ? 'Following' : 'Follow') + '</span></button>';
}
function scoreFollowStarHtml(item) {
  const on = isScoreFollowed(item.type, item.id);
  return '<button type="button" class="score-follow-star' + (on ? ' on' : '')
    + '" data-score-follow="' + esc(JSON.stringify(item))
    + '" aria-pressed="' + on + '" aria-label="'
    + esc((on ? 'Unfollow ' : 'Follow ') + item.name) + '">'
    + starSvg(on, 20) + '</button>';
}
const SCORE_BELL_SVG = '<svg viewBox="0 0 24 24" fill="none" '
  + 'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" '
  + 'stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>'
  + '<path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
// Per-match bell (video recommendation 2): follows this one
// match for goal/start/lineup alerts, stored as type 'match'
// with both team ids so the native worker can watch it without
// following either team for every other match.
function scoreMatchFollowItem(it) {
  const id = sofascoreIdOf(it && it.m);
  const teams = (it && it.m && it.m.teams) || {};
  const home = teams.home || {};
  const away = teams.away || {};
  if (id == null || home.id == null || away.id == null) return null;
  return { type: 'match', id, homeId: home.id, awayId: away.id,
    name: it.f.t1 + ' vs ' + it.f.t2, logo: home.logo || '' };
}
function scoreMatchBellHtml(it) {
  const item = scoreMatchFollowItem(it);
  if (!item) return '';
  const on = isScoreFollowed('match', item.id);
  return '<button type="button" class="score-match-bell' + (on ? ' on' : '')
    + '" data-score-follow="' + esc(JSON.stringify(item))
    + '" aria-pressed="' + on + '" aria-label="'
    + esc((on ? 'Match alerts on: ' : 'Match alerts off: ') + item.name)
    + '" title="' + (on ? 'Match alerts on' : 'Get match alerts') + '">'
    + SCORE_BELL_SVG + '</button>';
}
function paintScoreMatchBell(it) {
  if (!els.scoreMatchBellSlot) return;
  els.scoreMatchBellSlot.innerHTML = scoreMatchBellHtml(it);
  bindScoreItemRows(els.scoreMatchBellSlot);
}
function scoreItemAvatarHtml(item) {
  return item.type === 'team' || item.type === 'match'
    || item.type === 'competition' || item.type === 'country'
    ? scoreCrestHtml(item.name, item.logo)
    : playerPhotoHtml({ name: item.name, photo: item.logo }, 'sub');
}
function scoreItemRowHtml(item) {
  return '<div class="score-item-row">'
    + '<button type="button" class="score-item-main" data-score-open="'
    + esc(JSON.stringify(item)) + '">'
    + scoreItemAvatarHtml(item)
    + '<span class="score-sub-row-text"><b>' + esc(item.name) + '</b>'
    + '<span>' + esc(item.sub || (item.type === 'team' ? 'Team' : 'Player'))
    + '</span></span></button>'
    + (item.type === 'competition' || item.type === 'country'
      ? '' : scoreFollowStarHtml(item))
    + '</div>';
}
function scoreBoxHtml(title, inner, note) {
  return '<section class="score-box"><div class="score-box-head"><h3>'
    + esc(title) + '</h3>'
    + (note ? '<span>' + esc(note) + '</span>' : '')
    + '</div>' + inner + '</section>';
}
// Dedicated option tabs (Shihab 2026-12-23, like the Sofascore
// video): one page, sticky tab bar under the back bar, tapping
// an option swaps only its panel — data already loaded, so the
// switch is instant and nothing refetches.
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
function bindScoreTabs(root) {
  root.querySelectorAll('[data-score-tabs]').forEach((wrap) => {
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
        // Keep the tab bar in view when switching from deep in
        // a long panel; instant, no smooth-scroll lag.
        const bar = wrap.querySelector('.score-tabbar');
        if (bar && els.mainScroll) {
          const top = bar.getBoundingClientRect().top;
          if (top < 0 || top > 140) {
            els.mainScroll.scrollTop += top - 64;
          }
        }
      });
    });
  });
}
function bindScoreItemRows(root) {
  root.querySelectorAll('[data-score-open]').forEach((el) => {
    el.addEventListener('click', () => {
      let item = null;
      try { item = JSON.parse(el.getAttribute('data-score-open')); } catch (e) { /* stale */ }
      if (item) openScoreItem(item);
    });
  });
  root.querySelectorAll('[data-score-follow]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      let item = null;
      try { item = JSON.parse(btn.getAttribute('data-score-follow')); } catch (err) { /* stale */ }
      if (!item) return;
      toggleScoreFollow(item);
      // Notification sheet list shrinks in place when unfollowed.
      if (btn.closest('[data-notify-following]')) openScoreNotify(true);
    });
  });
}
function openScoreItem(item) {
  saveScoreRecent(item);
  closeScoreSuggest();
  if (els.scoreSearchInput) els.scoreSearchInput.blur();
  if (item.type === 'country') openScoreCountry(item.id, item);
  else if (item.type === 'competition') openScoreCompetition(item.id, item);
  else if (item.type === 'match') window.__vertexOpenScoreEvent(item.id);
  else if (item.type === 'team') openScoreTeam(item.id, item);
  else openScorePlayer(item.id, item);
}

// Suggestion panel under the toolbar: preload on focus, instant
// local filter while typing, debounced live API merged in.
let scoreSuggestOpen = false;
let scoreSearchFilter = 'all'; // all | team | player (video rec 1)
function scoreSearchFilterHtml() {
  return '<div class="score-search-filters" role="tablist" '
    + 'aria-label="Search filter">'
    + [['all', 'All'], ['team', 'Team'], ['player', 'Player'],
       ['competition', 'Competition'], ['country', 'Country']]
      .map(([key, label]) => '<button type="button" '
        + 'class="score-search-filter'
        + (scoreSearchFilter === key ? ' on' : '') + '" '
        + 'data-score-search-filter="' + key + '" role="tab" '
        + 'aria-selected="' + (scoreSearchFilter === key) + '">'
        + label + '</button>').join('')
    + '</div>';
}
function scoreFilterItems(items) {
  return scoreSearchFilter === 'all' ? items
    : items.filter((x) => x.type === scoreSearchFilter);
}
let scoreSuggestSeq = 0;
let scoreSuggestTimer = null;
let scoreSuggestLive = null; // {query, teams:[], players:[]} | 'loading'
function isScoreSuggestOpen() { return scoreSuggestOpen; }
function closeScoreSuggest() {
  if (!scoreSuggestOpen) return false;
  scoreSuggestOpen = false;
  scoreSuggestSeq++;
  if (scoreSuggestTimer) clearTimeout(scoreSuggestTimer);
  scoreSuggestTimer = null;
  if (els.scoreSuggest) els.scoreSuggest.classList.add('hidden');
  syncScoreSearchClear();
  return true;
}
function syncScoreSearchClear() {
  if (!els.scoreSearchClear || !els.scoreSearchInput) return;
  const show = scoreSuggestOpen || !!els.scoreSearchInput.value
    || document.activeElement === els.scoreSearchInput;
  els.scoreSearchClear.classList.toggle('hidden', !show);
}
// Visible X / Android back / Escape all land here: clear the
// query, close suggestions + keyboard, return to the scores list
// (Shihab 2026-12-24 — search opened with no way to close it).
function closeScoreSearch() {
  const input = els.scoreSearchInput;
  if (!scoreSuggestOpen && !(input && (input.value
      || document.activeElement === input))) return false;
  closeScoreSuggest();
  if (input) input.value = '';
  scoreSuggestLive = null;
  // A full "Search: …" results page returns to the list too.
  while (scoreSubStack.length
      && /^Search: /.test(scoreSubStack[scoreSubStack.length - 1].title)) {
    if (!closeScoreSub()) break;
  }
  if (input) input.blur();
  syncScoreSearchClear();
  return true;
}
// Android back (mobile.js) closes an open search before any
// tab/page navigation.
window.__vertexCloseOpenSearch = function () {
  if (closeScoreSearch()) return true;
  return pageSearchClosers.some((close) => close());
};
function scoreSuggestHtml() {
  const q = els.scoreSearchInput ? els.scoreSearchInput.value.trim() : '';
  let html = scoreSearchFilterHtml();
  if (!q) {
    const recent = scoreFilterItems(scoreRecent());
    if (recent.length) {
      html += scoreBoxHtml('Recent', recent.map(scoreItemRowHtml).join(''));
    }
    if (scoreSearchFilter === 'all' || scoreSearchFilter === 'team') {
      html += scoreBoxHtml('Popular teams',
        SCORE_POPULAR.filter((x) => x.type === 'team')
          .map(scoreItemRowHtml).join(''));
    }
    if (scoreSearchFilter === 'all' || scoreSearchFilter === 'player') {
      html += scoreBoxHtml('Popular players',
        SCORE_POPULAR.filter((x) => x.type === 'player')
          .map(scoreItemRowHtml).join(''));
    }
    if (scoreSearchFilter === 'all'
        || scoreSearchFilter === 'competition') {
      html += scoreBoxHtml('Popular competitions',
        SCORE_POPULAR_COMPS.map(scoreItemRowHtml).join(''));
    }
    if (scoreSearchFilter === 'all'
        || scoreSearchFilter === 'country') {
      html += scoreBoxHtml('Popular countries',
        SCORE_POPULAR_COUNTRIES.map(scoreItemRowHtml).join(''));
    }
    return html;
  }
  const local = scoreFilterItems(scoreLocalSuggestions(q));
  if (local.length) {
    html += scoreBoxHtml('Suggestions', local.map(scoreItemRowHtml).join(''));
  }
  const live = scoreSuggestLive;
  if (live && live !== 'loading' && live.query === q) {
    const seen = new Set(local.map((x) => x.type + ':' + x.id));
    const teams = (scoreSearchFilter === 'all'
        || scoreSearchFilter === 'team')
      ? live.teams.filter((x) => !seen.has('team:' + x.id)) : [];
    const players = (scoreSearchFilter === 'all'
        || scoreSearchFilter === 'player')
      ? live.players.filter((x) => !seen.has('player:' + x.id)) : [];
    const comps = (scoreSearchFilter === 'all'
        || scoreSearchFilter === 'competition')
      ? asArray(live.competitions)
        .filter((x) => !seen.has('competition:' + x.id)) : [];
    const countries = (scoreSearchFilter === 'all'
        || scoreSearchFilter === 'country')
      ? asArray(live.countries)
        .filter((x) => !seen.has('country:' + x.id)) : [];
    if (teams.length) {
      html += scoreBoxHtml('Teams', teams.map(scoreItemRowHtml).join(''));
    }
    if (players.length) {
      html += scoreBoxHtml('Players', players.map(scoreItemRowHtml).join(''));
    }
    if (comps.length) {
      html += scoreBoxHtml('Competitions', comps.map(scoreItemRowHtml).join(''));
    }
    if (countries.length) {
      html += scoreBoxHtml('Countries', countries.map(scoreItemRowHtml).join(''));
    }
    if (!local.length && !teams.length && !players.length && !comps.length
        && !countries.length) {
      html += scoreBoxHtml('Search',
        '<p class="score-detail-note">No teams or players found for "'
        + esc(q) + '".</p>');
    }
  } else if (q.length >= 2) {
    html += scoreBoxHtml('Search',
      '<p class="score-detail-note">Searching Sofascore…</p>');
  } else if (!local.length) {
    html += scoreBoxHtml('Search',
      '<p class="score-detail-note">Keep typing to search Sofascore.</p>');
  }
  return html;
}
function paintScoreSuggest() {
  if (!els.scoreSuggest) return;
  els.scoreSuggest.innerHTML = scoreSuggestHtml();
  els.scoreSuggest.classList.remove('hidden');
  scoreSuggestOpen = true;
  syncScoreSearchClear();
  bindScoreItemRows(els.scoreSuggest);
  els.scoreSuggest.querySelectorAll('[data-score-search-filter]')
    .forEach((chip) => {
      chip.addEventListener('pointerdown', (e) => e.preventDefault());
      chip.addEventListener('click', () => {
        scoreSearchFilter = chip.getAttribute('data-score-search-filter');
        paintScoreSuggest();
        if (els.scoreSearchInput) els.scoreSearchInput.focus();
      });
    });
}
function scoreSearchItems(res) {
  return {
    countries: asArray(res && res.countries).map((c) => ({
      type: 'country', id: c.id, name: c.name,
      logo: sofaFlag(c.code), sub: 'Country' })),
    competitions: asArray(res && res.competitions).map((c) => ({
      type: 'competition', id: c.id, name: c.name,
      logo: sofaCompLogo(c.id), sub: c.country || 'Competition' })),
    teams: asArray(res && res.teams).map((t) => ({
      type: 'team', id: t.id, name: t.name,
      logo: t.logo || sofaTeamLogo(t.id), sub: t.country || 'Team' })),
    players: asArray(res && res.players).map((pl) => ({
      type: 'player', id: pl.id, name: pl.name,
      logo: pl.photo || sofaPlayerPhoto(pl.id),
      sub: [pl.team, pl.position].filter(Boolean).join(' · ') || 'Player',
      ...(pl.teamId != null ? { teamId: pl.teamId } : {}) })),
  };
}
const scoreSearchCache = new Map(); // query -> {at, items}
const scoreSearchFlight = new Map(); // query -> promise (dedup)
function onScoreSearchInput() {
  const q = els.scoreSearchInput.value.trim();
  scoreSuggestSeq++;
  if (scoreSuggestTimer) clearTimeout(scoreSuggestTimer);
  scoreSuggestTimer = null;
  scoreSuggestLive = null;
  paintScoreSuggest(); // instant local filter (1 char: local only)
  if (q.length < 3) return; // 1-2 chars: local only, no API
  const hit = scoreSearchCache.get(q.toLowerCase());
  if (hit && Date.now() - hit.at < 300000) {
    scoreSuggestLive = { query: q, ...hit.items };
    paintScoreSuggest();
    return;
  }
  const seq = scoreSuggestSeq;
  scoreSuggestLive = 'loading';
  scoreSuggestTimer = setTimeout(() => {
    let flight = scoreSearchFlight.get(q.toLowerCase());
    if (!flight) {
      flight = invoke('get_sofascore_search', { query: q });
      scoreSearchFlight.set(q.toLowerCase(), flight);
      flight.catch(() => {}).finally(() =>
        scoreSearchFlight.delete(q.toLowerCase()));
    }
    flight.then((res) => {
      if (seq !== scoreSuggestSeq || !scoreSuggestOpen) return; // stale
      if (!els.scoreSearchInput
          || els.scoreSearchInput.value.trim() !== q) return;
      const items = scoreSearchItems(res);
      scoreSearchCache.set(q.toLowerCase(), { at: Date.now(), items });
      if (scoreSearchCache.size > 40) scoreSearchCache.delete(scoreSearchCache.keys().next().value);
      scoreSuggestLive = { query: q, ...items };
      paintScoreSuggest();
    }).catch(() => {
      if (seq !== scoreSuggestSeq || !scoreSuggestOpen) return;
      scoreSuggestLive = { query: q, teams: [], players: [] };
      paintScoreSuggest();
    });
  }, 450);
}
if (els.scoreSearchInput) {
  els.scoreSearchInput.addEventListener('focus', paintScoreSuggest);
  els.scoreSearchInput.addEventListener('click', paintScoreSuggest);
  els.scoreSearchInput.addEventListener('input', () => {
    syncScoreSearchClear();
    onScoreSearchInput();
  });
  els.scoreSearchInput.addEventListener('blur',
    () => setTimeout(syncScoreSearchClear, 0));
  if (els.scoreSearchClear) {
    els.scoreSearchClear.addEventListener('pointerdown',
      (e) => e.preventDefault());
    els.scoreSearchClear.addEventListener('click', closeScoreSearch);
  }
  els.scoreSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      closeScoreSearch();
      return;
    }
    if (e.key !== 'Enter') return;
    const q = els.scoreSearchInput.value.trim();
    if (q.length >= 2) { closeScoreSuggest(); openScoreSearch(q); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!scoreSuggestOpen) return;
    if (e.target.closest('#scoreSuggest, .score-toolbar')) return;
    closeScoreSuggest();
  }, true);
}

// Notification settings: bell in the toolbar opens a dedicated
// page of Settings-style boxes (toggles + followed list).
function scoreNotifyHtml() {
  const toggle = (key, title, sub) =>
    '<label class="score-notify-row"><span class="score-notify-text"><b>'
    + esc(title) + '</b><span>' + esc(sub) + '</span></span>'
    + '<span class="score-switch"><input type="checkbox" data-notify-toggle="'
    + key + '"' + (scoreNotify[key] ? ' checked' : '')
    + '><span class="score-switch-track"></span></span></label>';
  let html = scoreBoxHtml('Notifications',
    '<p class="score-detail-note score-notify-note">Alerts for the teams '
    + 'and players you follow.</p>'
    + toggle('goal', 'Goal', 'When a followed team scores')
    + toggle('start', 'Match start', 'When their match kicks off')
    + toggle('lineup', 'Lineup', 'When the starting lineup is out'));
  html += '<div data-notify-following>'
    + scoreBoxHtml('Following',
      scoreFollows.length
        ? scoreFollows.map((x) => scoreItemRowHtml({
            ...x, sub: x.type === 'team' ? 'Team' : x.type === 'match' ? 'Match alerts' : 'Player' })).join('')
        : '<p class="score-detail-note">Nothing followed yet. '
          + 'Tap the star on a team or player to follow them.</p>',
      scoreFollows.length ? String(scoreFollows.length) : '')
    + '</div>';
  return html;
}
function openScoreNotify(replace) {
  closeScoreSuggest();
  const page = {
    title: 'Notifications',
    html: scoreNotifyHtml(),
    bind: (root) => {
      root.querySelectorAll('[data-notify-toggle]').forEach((input) => {
        input.addEventListener('change', () => {
          setScoreNotify(input.getAttribute('data-notify-toggle'),
            input.checked);
        });
      });
      bindScoreItemRows(root);
    },
  };
  if (replace && scoreSubOpen && scoreSubStack.length
      && scoreSubStack[scoreSubStack.length - 1].title === 'Notifications') {
    scoreSubStack[scoreSubStack.length - 1] = page;
    paintScoreSub();
  } else {
    scoreSubShow(page.title, page.html, page.bind);
  }
}
if (els.scoreNotifyBtn) {
  els.scoreNotifyBtn.addEventListener('click', () => openScoreNotify(false));
}
paintScoreNotifyBadge();
syncScoreFollowsNative();

// Notification tap entry (native): open that match's detail page.
// Finds the row in today's scores first; otherwise fetches the
// event itself so the header carries real teams/score.
window.__vertexOpenScoreEvent = async function (eventId) {
  const id = String(eventId == null ? '' : eventId).trim();
  if (!id) return false;
  closeScoreSuggest();
  if (state.tab !== 'scores') goTab('scores');
  const findRow = () => (state.scoresData || []).find(
    (e) => String(sofascoreIdOf(e.m)) === id);
  let entry = findRow();
  if (!entry) {
    try { await loadScores(false, true); } catch (e) { /* list may still load */ }
    entry = findRow();
  }
  if (entry) { openScoreMatch(scoreMatchItem(entry.m)); return true; }
  try {
    const payload = await sofaFetch('/event/' + encodeURIComponent(id));
    const ev = (payload && payload.event) || payload || {};
    if (ev.homeTeam && ev.awayTeam) {
      const statusType = String((ev.status && ev.status.type) || '');
      const m = {
        sofascoreId: ev.id != null ? ev.id : id,
        teams: {
          home: { id: ev.homeTeam.id, name: ev.homeTeam.name,
            logo: sofaTeamLogo(ev.homeTeam.id) },
          away: { id: ev.awayTeam.id, name: ev.awayTeam.name,
            logo: sofaTeamLogo(ev.awayTeam.id) },
        },
        goals: {
          home: ev.homeScore && ev.homeScore.current != null
            ? ev.homeScore.current : null,
          away: ev.awayScore && ev.awayScore.current != null
            ? ev.awayScore.current : null,
        },
        league: { name: (ev.tournament && ev.tournament.name) || 'Match',
          country: '', round: '' },
        status: {
          short: statusType === 'inprogress' ? 'LIVE'
            : statusType === 'finished' ? 'FT' : 'NS',
          long: (ev.status && ev.status.description) || '',
          elapsed: null,
        },
        kickoff: ev.startTimestamp
          ? new Date(ev.startTimestamp * 1000).toISOString() : '',
        venue: '',
      };
      openScoreMatch(scoreMatchItem(m));
      return true;
    }
  } catch (e) { /* fall through to the honest note */ }
  scoreSubShow('Match', scoreBoxHtml('Match',
    '<p class="score-detail-note">This match is not in today\'s scores '
    + 'right now.</p>'), null);
  return false;
};
// Cold-start notification tap: native held the event id until
// the handler above exists; pull it once now.
try {
  const pendingScoreEvent = window.VertexNative?.consumeScoreEvent?.();
  if (pendingScoreEvent > 0) {
    window.__vertexOpenScoreEvent(pendingScoreEvent);
  }
} catch (e) { /* native bridge absent (harness/desktop) */ }

function subMatchRowHtml(m) {
  const it = scoreMatchItem(m);
  const teams = m.teams || {};
  const logoOf = (side) => {
    const t = teams[side] || {};
    return t.logo || (t.id != null ? sofaTeamLogo(t.id) : '');
  };
  const date = m.kickoff ? new Date(m.kickoff) : null;
  const valid = date && !isNaN(date);
  // Clean one-line meta (Shihab 2026-12-23): short date + time
  // (year only when it is not this year), then league. Status
  // shows only when it says something new: LIVE minute / FT.
  // The not-started label repeated on every row is noise
  // already says it.
  const when = valid ? date.toLocaleDateString([], {
      day: 'numeric', month: 'short',
      ...(date.getFullYear() !== new Date().getFullYear()
        ? { year: 'numeric' } : {}) })
    + ' · ' + date.toLocaleTimeString([], {
      hour: 'numeric', minute: '2-digit' }) : '';
  const played = it.f.s1 !== '' && it.f.s2 !== '';
  const centre = played
    ? '<span class="score-sub-match-score">'
      + esc(it.f.s1 + ' – ' + it.f.s2) + '</span>'
    : '<span class="score-sub-match-vs">vs</span>';
  const status = it.cls.kind === 'live' || it.cls.kind === 'ht'
    ? '<span class="score-sub-match-live">' + esc(it.cls.label) + '</span>'
    : it.cls.kind === 'ft' ? '<span>FT</span>' : '';
  const meta = [status, when ? '<span>' + esc(when) + '</span>' : '',
    it.league.name ? '<span class="score-meta-league">' + leagueIconHtml(it.league)
      + esc(it.league.name) + '</span>' : '']
    .filter(Boolean).join('<span class="score-meta-dot">·</span>');
  return '<button type="button" class="score-sub-match" data-sub-match="'
    + esc(JSON.stringify(m)) + '">'
    + '<span class="score-sub-match-teams">'
    + scoreCrestHtml(it.f.t1, logoOf('home'))
    + '<b>' + esc(it.f.t1) + '</b>'
    + centre
    + '<b class="away">' + esc(it.f.t2) + '</b>'
    + scoreCrestHtml(it.f.t2, logoOf('away'))
    + '</span>'
    + (meta ? '<span class="score-sub-match-meta">' + meta + '</span>' : '')
    + '</button>';
}
// Last-5 form chips (W/D/L) from the team's recent results.
function teamFormHtml(last, teamId, teamName) {
  const chips = [];
  asArray(last).forEach((m) => {
    if (chips.length >= 5) return;
    const f = scoreFields(m);
    const teams = m.teams || {};
    const isHome = (teamId != null && teams.home
        && String(teams.home.id) === String(teamId))
      || scoreItemNorm(f.t1) === scoreItemNorm(teamName);
    const isAway = (teamId != null && teams.away
        && String(teams.away.id) === String(teamId))
      || scoreItemNorm(f.t2) === scoreItemNorm(teamName);
    if (!isHome && !isAway) return;
    const gf = scoreNum(isHome ? f.s1 : f.s2);
    const ga = scoreNum(isHome ? f.s2 : f.s1);
    if (gf == null || ga == null) return;
    const r = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
    chips.push('<span class="score-form-chip ' + r.toLowerCase()
      + '" title="' + esc((isHome ? f.t1 : f.t2) + ' ' + gf + ' – ' + ga
        + ' ' + (isHome ? f.t2 : f.t1)) + '">' + r + '</span>');
  });
  return chips.length
    ? '<div class="score-form"><span>Form</span>' + chips.join('') + '</div>'
    : '';
}
function openScoreSearch(query) {
  const title = 'Search: ' + query;
  scoreSubShow(title, scoreSubLoading(title), null);
  invoke('get_sofascore_search', { query }).then((res) => {
    const items = scoreSearchItems(res);
    let html = '';
    if (scoreSearchFilter === 'all' || scoreSearchFilter === 'team') {
      html += scoreBoxHtml('Teams',
        items.teams.length ? items.teams.map(scoreItemRowHtml).join('')
          : '<p class="score-detail-note">No teams found.</p>');
    }
    if (scoreSearchFilter === 'all' || scoreSearchFilter === 'player') {
      html += scoreBoxHtml('Players',
        items.players.length ? items.players.map(scoreItemRowHtml).join('')
          : '<p class="score-detail-note">No players found.</p>');
    }
    if (scoreSearchFilter === 'all'
        || scoreSearchFilter === 'competition') {
      html += scoreBoxHtml('Competitions',
        items.competitions.length
          ? items.competitions.map(scoreItemRowHtml).join('')
          : '<p class="score-detail-note">No competitions found.</p>');
    }
    if (scoreSearchFilter === 'all' || scoreSearchFilter === 'country') {
      html += scoreBoxHtml('Countries',
        items.countries.length
          ? items.countries.map(scoreItemRowHtml).join('')
          : '<p class="score-detail-note">No countries found.</p>');
    }
    scoreSubStack[scoreSubStack.length - 1] = { title, html, bind: bindScoreSubLinks };
    paintScoreSub();
  }).catch(() => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title),
      bind: (root) => bindSubRetry(root, () => { scoreSubStack.pop(); openScoreSearch(query); }),
    };
    paintScoreSub();
  });
}
function scoreLinkKnown(el) {
  const img = el.querySelector('img');
  const b = el.querySelector('b');
  return {
    name: (b ? b.textContent : el.textContent || '').trim(),
    logo: img ? img.getAttribute('src') || '' : '',
  };
}
function bindScoreSubLinks(root) {
  root.querySelectorAll('[data-team-id]').forEach((el) => {
    el.addEventListener('pointerdown', () => {
      prefetchScoreTeam(el.getAttribute('data-team-id'));
    });
    el.addEventListener('click', () => openScoreTeam(
      el.getAttribute('data-team-id'), scoreLinkKnown(el)));
  });
  root.querySelectorAll('[data-player-id]').forEach((el) => {
    el.addEventListener('pointerdown', () => {
      prefetchScorePlayer(el.getAttribute('data-player-id'));
    });
    el.addEventListener('click', () => openScorePlayer(
      el.getAttribute('data-player-id'), scoreLinkKnown(el)));
  });
  bindMatchesPanels(root);
  bindStandingsPanels(root);
  bindScoreItemRows(root);
  bindScoreMatchRows(root);
  bindScoreTabs(root);
}

// --- Matches panel: Next/Previous dedicated options, all
// matches, competition filter, list only (Shihab
// 2026-12-23 voice list 3/9/16; List/Calendar option
// removed ~23:55 Dhaka, list view stays) ---
let scoreMatchesRegistry = {};
let scoreMatchesSeq = 0;
const PREVIOUS_MATCHES_BATCH = 30;
function scoreMatchesPanelHtml(next, last, focus) {
  const key = 'm' + (++scoreMatchesSeq);
  scoreMatchesRegistry[key] = {
    next: asArray(next), last: asArray(last),
    mode: asArray(next).length ? 'next' : 'previous',
    comp: 'all', focus: focus || null,
    // Previous matches render in batches (Shihab 2026-12-24):
    // all-at-once made team/player pages heavy and laggy.
    shownPrevious: PREVIOUS_MATCHES_BATCH,
  };
  return '<div data-matches-key="' + key + '"></div>';
}
function matchesCompetitions(reg) {
  const seen = {};
  const out = [];
  reg.next.concat(reg.last).forEach((m) => {
    const lg = scoreLeague(m);
    const k = lg.id != null ? 'id:' + lg.id : 'name:' + lg.name;
    if (!seen[k]) { seen[k] = true; out.push({ key: k, league: lg }); }
  });
  return out;
}
function renderMatchesPanel(el) {
  const reg = scoreMatchesRegistry[el.getAttribute('data-matches-key')];
  if (!reg) return;
  const comps = matchesCompetitions(reg);
  const rows = (reg.mode === 'next' ? reg.next : reg.last).filter((m) => {
    if (reg.comp === 'all') return true;
    const lg = scoreLeague(m);
    return (lg.id != null ? 'id:' + lg.id : 'name:' + lg.name) === reg.comp;
  });
  const seg = (attr, val, label) => '<button type="button" class="score-seg'
    + (reg[attr] === val ? ' on' : '') + '" data-match-' + attr + '="' + val
    + '">' + label + '</button>';
  let html = '<div class="score-match-controls">'
    + '<div class="score-seg-group" role="tablist" aria-label="Matches">'
    + seg('mode', 'next', 'Next matches')
    + seg('mode', 'previous', 'Previous matches') + '</div></div>';
  if (comps.length > 1) {
    // All competitions is a dropdown box (Shihab 2026-12-23
    // ~23:47 Dhaka, Sofascore reference): tap opens a small
    // floating popup listing every competition with its icon;
    // the popup scrolls inside, so all of them are reachable
    // without the tall full-height list Sofascore shows.
    const sel = comps.find((c) => c.key === reg.comp) || null;
    const check = '<span class="score-comp-check" aria-hidden="true">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="2.6" stroke-linecap="round" '
      + 'stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/>'
      + '</svg></span>';
    const compRow = (key, icon, name) =>
      '<button type="button" class="score-comp-row'
      + (reg.comp === key ? ' on' : '') + '" data-match-comp="'
      + esc(key) + '" aria-current="'
      + (reg.comp === key ? 'true' : 'false') + '">' + icon
      + '<span class="score-comp-row-name">' + esc(name) + '</span>'
      + check + '</button>';
    html += '<div class="score-comp-filter">'
      + '<button type="button" class="score-comp-select" '
      + 'aria-haspopup="dialog" aria-expanded="false" '
      + 'aria-label="Competition: '
      + esc(sel ? sel.league.name : 'All competitions')
      + '. Change competition">'
      + (sel ? leagueIconHtml(sel.league) : '')
      + '<span class="score-comp-select-lbl">'
      + esc(sel ? sel.league.name : 'All competitions') + '</span>'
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
      + comps.map((c) => compRow(c.key, leagueIconHtml(c.league),
        c.league.name)).join('')
      + '</div></div></div>';
  }
  if (!rows.length) {
    html += scoreBoxHtml(reg.mode === 'next' ? 'Next matches' : 'Previous matches',
      '<p class="score-detail-note">No matches available.</p>');
  } else {
    // Schedule grouping (Shihab 2026-12-24 ~01:04 Dhaka,
    // Sofascore reference): consecutive matches of the same
    // competition share one box headed by its icon + name +
    // country; a different competition starts a new box.
    // Works for every Sofascore competition type the data
    // carries (club leagues/cups, UCL, World Cup, Euro,
    // Copa, international friendlies...) because grouping
    // keys on the competition id/name, not a fixed list.
    const shown = reg.mode === 'previous'
      ? rows.slice(0, reg.shownPrevious || PREVIOUS_MATCHES_BATCH)
      : rows;
    html += '<h3 class="score-matches-count">'
      + (reg.mode === 'next' ? 'Next matches' : 'Previous matches')
      + ' (' + (shown.length < rows.length
          ? shown.length + ' of ' + rows.length : rows.length)
      + ')</h3>'
      + groupedMatchesHtml(shown, reg.focus);
    if (shown.length < rows.length) {
      html += '<button type="button" class="score-load-more" '
        + 'data-match-load-more>Load more matches ('
        + (rows.length - shown.length) + ' more)</button>';
    }
  }
  el.innerHTML = html;
  el.querySelectorAll('[data-match-mode]').forEach((b) =>
    b.addEventListener('click', () => { reg.mode = b.dataset.matchMode; renderMatchesPanel(el); bindScoreMatchRows(el); }));
  el.querySelectorAll('[data-match-comp]').forEach((b) =>
    b.addEventListener('click', () => { reg.comp = b.dataset.matchComp; reg.shownPrevious = PREVIOUS_MATCHES_BATCH; renderMatchesPanel(el); bindScoreMatchRows(el); }));
  const loadMoreBtn = el.querySelector('[data-match-load-more]');
  if (loadMoreBtn) loadMoreBtn.addEventListener('click', () => {
    reg.shownPrevious = (reg.shownPrevious || PREVIOUS_MATCHES_BATCH)
      + PREVIOUS_MATCHES_BATCH;
    renderMatchesPanel(el);
    bindScoreMatchRows(el);
  });
  bindScoreItemRows(el);
  const compBtn = el.querySelector('.score-comp-select');
  const compBackdrop = el.querySelector('.score-comp-backdrop');
  if (compBtn && compBackdrop) {
    const popup = compBackdrop.querySelector('.score-comp-popup');
    const closeComp = () => {
      compBackdrop.hidden = true;
      compBtn.setAttribute('aria-expanded', 'false');
    };
    compBtn.addEventListener('click', () => {
      if (!compBackdrop.hidden) { closeComp(); return; }
      compBackdrop.hidden = false;
      compBtn.setAttribute('aria-expanded', 'true');
      // Anchor the small popup under the box, clamped inside
      // the viewport; flip above the box when space below is
      // short. The list scrolls inside the popup.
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
    compBackdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeComp();
    });
  }
}

function groupedMatchRowHtml(m, focus) {
  const it = scoreMatchItem(m);
  const teams = m.teams || {};
  const logoOf = (side) => {
    const t = teams[side] || {};
    return t.logo || (t.id != null ? sofaTeamLogo(t.id) : '');
  };
  const date = m.kickoff ? new Date(m.kickoff) : null;
  const valid = date && !isNaN(date);
  const pad = (n) => String(n).padStart(2, '0');
  const dateLine = valid
    ? pad(date.getDate()) + '/' + pad(date.getMonth() + 1) + '/'
      + pad(date.getFullYear() % 100) : '';
  const played = it.f.s1 !== '' && it.f.s2 !== '';
  const live = it.cls.kind === 'live' || it.cls.kind === 'ht';
  const timeLine = live ? it.cls.label
    : it.cls.kind === 'ft' ? 'FT'
    : valid ? date.toLocaleTimeString([], {
        hour: 'numeric', minute: '2-digit' }) : '';
  // W/D/L chip from the focused team's side, played only.
  let result = '';
  if (played && focus) {
    const home = teams.home || {}; const away = teams.away || {};
    const isHome = (focus.id != null && home.id != null
        && String(home.id) === String(focus.id))
      || scoreItemNorm(it.f.t1) === scoreItemNorm(focus.name);
    const isAway = (focus.id != null && away.id != null
        && String(away.id) === String(focus.id))
      || scoreItemNorm(it.f.t2) === scoreItemNorm(focus.name);
    if (isHome || isAway) {
      const gf = scoreNum(isHome ? it.f.s1 : it.f.s2);
      const ga = scoreNum(isHome ? it.f.s2 : it.f.s1);
      if (gf != null && ga != null) {
        const r = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
        result = '<span class="score-form-chip ' + r.toLowerCase()
          + ' score-grouped-result" aria-label="'
          + (r === 'W' ? 'Win' : r === 'L' ? 'Loss' : 'Draw')
          + '">' + r + '</span>';
      }
    }
  }
  const bell = !played && !live ? scoreMatchBellHtml(it) : '';
  const teamLine = (name, logo, score) =>
    '<span class="score-grouped-team">' + scoreCrestHtml(name, logo)
    + '<b>' + esc(name) + '</b>'
    + (played ? '<span class="score-grouped-score">'
      + esc(score) + '</span>' : '') + '</span>';
  return '<div class="score-grouped-row">'
    + '<button type="button" class="score-grouped-main" data-sub-match="'
    + esc(JSON.stringify(m)) + '">'
    + '<span class="score-grouped-when"><span>' + esc(dateLine)
    + '</span><span class="' + (live ? 'live' : '') + '">'
    + esc(timeLine) + '</span></span>'
    + '<span class="score-grouped-teams">'
    + teamLine(it.f.t1, logoOf('home'), it.f.s1)
    + teamLine(it.f.t2, logoOf('away'), it.f.s2)
    + '</span></button>'
    + result + bell + '</div>';
}
function groupedMatchesHtml(rows, focus) {
  const groups = [];
  rows.forEach((m) => {
    const lg = scoreLeague(m);
    const k = lg.id != null ? 'id:' + lg.id : 'name:' + lg.name;
    const lastG = groups[groups.length - 1];
    if (lastG && lastG.key === k) lastG.rows.push(m);
    else groups.push({ key: k, league: lg, rows: [m] });
  });
  return groups.map((g) =>
    '<section class="score-box score-comp-group">'
    + '<div class="score-comp-group-head">' + leagueIconHtml(g.league)
    + '<span class="score-comp-group-text"><b>' + esc(g.league.name)
    + '</b>' + (g.league.country
      ? '<span>' + esc(g.league.country) + '</span>' : '')
    + '</span></div>'
    + g.rows.map((m) => groupedMatchRowHtml(m, focus)).join('')
    + '</section>').join('');
}
function bindMatchesPanels(root) {
  root.querySelectorAll('[data-matches-key]').forEach((el) => {
    renderMatchesPanel(el);
  });
}
// Standings for every competition (not just primary/3), with
// an all-competitions select box on top (Shihab 2026-12-24
// ~19:51 Dhaka): tap the box, pick any event the club or
// national team is in (UCL / LaLiga / Copa / World Cup /
// Euro / Copa America... whatever Sofascore's
// unique-tournaments list carries), only that table shows
// below instead of every table stacked in one long scroll.
let scoreStandingsRegistry = {};
let scoreStandingsSeq = 0;
function competitionsStandingsHtml(competitions, highlightTeamId) {
  const list = asArray(competitions);
  if (!list.length) {
    return scoreBoxHtml('Standings',
      '<p class="score-detail-note">Standings not available.</p>');
  }
  const key = 's' + (++scoreStandingsSeq);
  const firstWithRows = list.findIndex((c) => asArray(c.rows).length);
  scoreStandingsRegistry[key] = {
    list, highlightTeamId,
    sel: firstWithRows >= 0 ? firstWithRows : 0,
  };
  return '<div data-standings-key="' + key + '"></div>';
}
function renderStandingsPanel(el) {
  const reg = scoreStandingsRegistry[el.getAttribute('data-standings-key')];
  if (!reg) return;
  const list = reg.list;
  const c = list[reg.sel] || list[0];
  const rows = asArray(c.rows);
  const check = '<span class="score-comp-check" aria-hidden="true">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
    + 'stroke-width="2.6" stroke-linecap="round" '
    + 'stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/>'
    + '</svg></span>';
  let html = '';
  if (list.length > 1) {
    html += '<div class="score-comp-filter">'
      + '<button type="button" class="score-comp-select" '
      + 'aria-haspopup="dialog" aria-expanded="false" '
      + 'aria-label="Competition: ' + esc(c.league)
      + '. Change competition">'
      + leagueIconHtml({ name: c.league, logo: c.logo, id: c.id })
      + '<span class="score-comp-select-lbl">' + esc(c.league) + '</span>'
      + '<span class="score-comp-select-chev" aria-hidden="true">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="2.4" stroke-linecap="round" '
      + 'stroke-linejoin="round"><path d="m6 9.5 6 6 6-6"/></svg>'
      + '</span></button>'
      + '<div class="score-comp-backdrop" hidden>'
      + '<div class="score-comp-popup" role="dialog" aria-modal="true" '
      + 'aria-label="Competition">'
      + list.map((item, i) =>
        '<button type="button" class="score-comp-row'
        + (i === reg.sel ? ' on' : '') + '" data-standings-comp="' + i
        + '" aria-current="' + (i === reg.sel ? 'true' : 'false') + '">'
        + leagueIconHtml({ name: item.league, logo: item.logo, id: item.id })
        + '<span class="score-comp-row-name">' + esc(item.league)
        + (item.season ? '<span class="score-comp-row-sub">'
          + esc(item.season) + '</span>' : '')
        + '</span>' + check + '</button>').join('')
      + '</div></div></div>';
  }
  const head = '<span class="score-comp-head">' + leagueIconHtml(
    { name: c.league, logo: c.logo, id: c.id }) + esc(c.league) + '</span>';
  html += '<section class="score-box"><div class="score-box-head"><h3>'
    + head + '</h3><span>' + esc(c.season || '') + '</span></div>'
    + (rows.length ? scoreTableHtml(rows, reg.highlightTeamId, true)
      : '<p class="score-detail-note">Table not available for this competition.</p>')
    + '</section>';
  el.innerHTML = html;
  el.querySelectorAll('[data-standings-comp]').forEach((b) =>
    b.addEventListener('click', () => {
      reg.sel = Number(b.dataset.standingsComp) || 0;
      renderStandingsPanel(el);
      bindScoreSubLinks(el);
    }));
  const compBtn = el.querySelector('.score-comp-select');
  const compBackdrop = el.querySelector('.score-comp-backdrop');
  if (compBtn && compBackdrop) {
    const popup = compBackdrop.querySelector('.score-comp-popup');
    const closeComp = () => {
      compBackdrop.hidden = true;
      compBtn.setAttribute('aria-expanded', 'false');
    };
    compBtn.addEventListener('click', () => {
      if (!compBackdrop.hidden) { closeComp(); return; }
      compBackdrop.hidden = false;
      compBtn.setAttribute('aria-expanded', 'true');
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
    compBackdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeComp();
    });
  }
}
function bindStandingsPanels(root) {
  root.querySelectorAll('[data-standings-key]').forEach((el) => {
    if (!el.innerHTML) renderStandingsPanel(el);
  });
}
function topPlayersHtml(top, competition) {
  const groups = [['rating', 'Top rated'], ['goals', 'Top scorers'],
    ['assists', 'Top assists']];
  const any = groups.some(([k]) => asArray(top && top[k]).length);
  if (!any) {
    return scoreBoxHtml('Top players',
      '<p class="score-detail-note">Top players not available.</p>');
  }
  return groups.map(([k, label]) => {
    const rows = asArray(top[k]);
    if (!rows.length) return '';
    return scoreBoxHtml(label, rows.map((pl, i) =>
      '<button type="button" class="score-sub-row" data-player-id="'
      + esc(pl.id) + '">' + playerPhotoHtml(pl, 'sub')
      + '<span class="score-sub-row-text"><b>' + (i + 1) + '. '
      + esc(pl.name) + '</b><span>' + esc([pl.position,
        pl.appearances != null ? pl.appearances + ' apps' : '']
        .filter(Boolean).join(' · ')) + '</span></span>'
      + '<b class="score-top-value">'
      + esc(k === 'rating' && pl.value != null
        ? Number(pl.value).toFixed(2) : pl.value) + '</b></button>').join(''),
      competition || '');
  }).join('');
}
function statisticsHtml(facts, note) {
  const list = asArray(facts);
  if (!list.length) {
    return scoreBoxHtml('Statistics',
      '<p class="score-detail-note">Statistics not available.</p>');
  }
  return scoreBoxHtml('Statistics',
    '<div class="score-facts">' + list.map((f) =>
      '<span><b>' + esc(typeof f.value === 'number'
        ? Math.round(f.value * 100) / 100 : f.value)
      + '</b><span>' + esc(f.label) + '</span></span>').join('') + '</div>',
    note || '');
}
function trophiesHtml(trophies) {
  const items = asArray(trophies && trophies.items);
  if (!items.length && !(trophies && trophies.total)) return '';
  return scoreBoxHtml('Trophies',
    (trophies.total != null
      ? '<p class="score-trophy-total"><b>' + esc(trophies.total)
        + '</b> trophies</p>' : '')
    + items.map((t) => '<div class="score-trophy-row">'
      + leagueIconHtml({ name: t.name, logo: t.logo, id: t.id })
      + '<span>' + esc(t.name) + '</span>'
      + (t.count != null ? '<b>× ' + esc(t.count) + '</b>' : '')
      + '</div>').join(''));
}
// Squad order: Coach, Forward, Midfielder, Defender, Goalkeeper.
function squadGroupsHtml(squad, manager, managerPhoto) {
  const groups = [['F', 'Forwards'], ['M', 'Midfielders'],
    ['D', 'Defenders'], ['G', 'Goalkeepers']];
  const row = (pl) => '<button type="button" class="score-sub-row" data-player-id="'
    + esc(pl.id) + '">' + playerPhotoHtml(pl, 'sub')
    + '<span class="score-sub-row-text"><b>'
    + (pl.number != null ? esc(pl.number) + ' ' : '') + esc(pl.name) + '</b>'
    + '<span>' + esc([pl.position, pl.country].filter(Boolean).join(' · '))
    + '</span></span></button>';
  let html = '';
  if (manager) {
    html += scoreBoxHtml('Coach',
      '<div class="score-sub-row score-coach-row">'
      + playerPhotoHtml({ name: manager, photo: managerPhoto }, 'sub')
      + '<span class="score-sub-row-text"><b>'
      + esc(manager) + '</b><span>Head coach</span></span></div>');
  }
  const placed = new Set();
  groups.forEach(([pos, label]) => {
    const rows = squad.filter((pl) => pl.position === pos);
    rows.forEach((pl) => placed.add(pl));
    if (rows.length) {
      html += scoreBoxHtml(label,
        '<div class="score-squad-grid">' + rows.map(row).join('') + '</div>');
    }
  });
  const rest = squad.filter((pl) => !placed.has(pl));
  if (rest.length) {
    html += scoreBoxHtml('Squad',
      '<div class="score-squad-grid">' + rest.map(row).join('') + '</div>');
  }
  if (!html) {
    html = scoreBoxHtml('Squad',
      '<p class="score-detail-note">Squad not available.</p>');
  }
  return html;
}

// Team/player detail speed (Shihab 2026-12-26): core payload
// paints first (one parallel wave), full payload (standings
// fan-out, top players, starters) merges behind it keeping
// tab/scroll; reopening paints from memory cache instantly
// and refreshes behind when stale; pointerdown prefetches.
const scoreTeamCache = new Map(); // id -> { at, res }
const scorePlayerCache = new Map();
const scoreTeamInflight = new Map(); // id -> { fast, full }
const scorePlayerInflight = new Map();
const SCORE_SUB_FRESH_MS = 120000;
function fetchScoreSub(cache, inflight, cmd, id) {
  const key = String(id);
  let entry = inflight.get(key);
  if (entry) return entry;
  const fast = invoke(cmd, { id, fast: true });
  fast.catch(() => {});
  const full = invoke(cmd, { id }).then((res) => {
    cache.set(key, { at: Date.now(), res });
    return res;
  });
  full.catch(() => {});
  entry = { fast, full };
  inflight.set(key, entry);
  full.finally(() => {
    if (inflight.get(key) === entry) inflight.delete(key);
  });
  return entry;
}
function prefetchScoreTeam(id) {
  if (id == null || id === '') return;
  const cached = scoreTeamCache.get(String(id));
  if (cached && Date.now() - cached.at < SCORE_SUB_FRESH_MS) return;
  fetchScoreSub(scoreTeamCache, scoreTeamInflight,
    'get_sofascore_team', id);
}
function prefetchScorePlayer(id) {
  if (id == null || id === '') return;
  const cached = scorePlayerCache.get(String(id));
  if (cached && Date.now() - cached.at < SCORE_SUB_FRESH_MS) return;
  fetchScoreSub(scorePlayerCache, scorePlayerInflight,
    'get_sofascore_player', id);
}
function scoreSubHeroLoading(title, known, isPlayer) {
  const logo = (known && known.logo) || '';
  return '<section class="score-box score-team-hero'
    + (isPlayer ? ' score-player-hero' : '') + '">'
    + (isPlayer
      ? playerPhotoHtml({ name: title, photo: logo }, 'hero')
      : scoreCrestHtml(title, logo))
    + '<h3>' + esc(title) + '</h3>'
    + '<p class="score-detail-note">Loading…</p></section>';
}
function openScoreSubFast(opts) {
  const cached = opts.cache.get(String(opts.id));
  const page = {
    title: opts.title,
    html: cached ? opts.render(cached.res).html
      : scoreSubHeroLoading(opts.title, opts.known, opts.isPlayer),
    bind: bindScoreSubLinks,
  };
  if (cached) page.title = opts.render(cached.res).title;
  scoreSubStack.push(page);
  paintScoreSub();
  if (cached && Date.now() - cached.at < SCORE_SUB_FRESH_MS) return;
  const entry = fetchScoreSub(opts.cache, opts.inflight, opts.cmd, opts.id);
  let painted = !!cached;
  const apply = (res, keep) => {
    const rendered = opts.render(res);
    page.title = rendered.title;
    page.html = rendered.html;
    painted = true;
    if (scoreSubStack[scoreSubStack.length - 1] === page) {
      paintScoreSub(keep);
    }
  };
  if (!cached) entry.fast.then((res) => apply(res, true)).catch(() => {});
  entry.full.then((res) => apply(res, true)).catch(() => {
    if (painted) return; // keep last-good page
    page.html = scoreSubError(opts.title);
    page.bind = (root) => bindSubRetry(root, () => {
      const idx = scoreSubStack.indexOf(page);
      if (idx >= 0) scoreSubStack.splice(idx, 1);
      opts.reopen();
    });
    if (scoreSubStack[scoreSubStack.length - 1] === page) paintScoreSub();
  });
}
function scoreTableHtml(rows, highlightTeamId, compact) {
  if (!rows.length) {
    return '<p class="score-detail-note">Table not available.</p>';
  }
  return '<div class="score-table-wrap"><table class="score-table'
    + (compact ? ' compact' : '') + '"><thead><tr>'
    + '<th>#</th><th class="team">Team</th><th>P</th><th>W</th><th>D</th>'
    + '<th>L</th><th>GD</th><th>Pts</th></tr></thead><tbody>'
    + rows.map((r) => '<tr data-team-id="' + esc(r.teamId) + '" tabindex="0"'
      + (highlightTeamId != null
        && String(r.teamId) === String(highlightTeamId)
        ? ' class="score-table-me"' : '') + '>'
      + '<td>' + esc(r.position) + '</td>'
      + '<td class="team">' + scoreCrestHtml(r.team, r.logo)
      + '<span>' + esc(r.team) + '</span></td>'
      + '<td>' + esc(r.played) + '</td><td>' + esc(r.wins) + '</td>'
      + '<td>' + esc(r.draws) + '</td><td>' + esc(r.losses) + '</td>'
      + '<td>' + esc(r.gd) + '</td><td><b>' + esc(r.points)
      + '</b></td></tr>').join('')
    + '</tbody></table></div>';
}
// Regular starters pitch (video rec 8): most starts across the
// team's last few matches (Rust counts them), laid out by the
// latest formation lines, GK at the bottom.
function regularStartersHtml(rs, teamName) {
  const players = asArray(rs && rs.players).slice(0, 11);
  if (players.length < 7) return '';
  const lines = String((rs && rs.formation) || '')
    .split('-').map((n) => parseInt(n, 10)).filter((n) => n > 0);
  const gk = players.filter((pl) => pl.position === 'G').slice(0, 1);
  const rest = players.filter((pl) => pl !== gk[0]);
  const rows = [];
  if (lines.length && lines.reduce((a, b) => a + b, 0) >= rest.length - 1) {
    let at = 0;
    lines.forEach((n) => { rows.push(rest.slice(at, at + n)); at += n; });
    if (at < rest.length) rows[rows.length - 1].push(...rest.slice(at));
  } else {
    const byPos = (pos) => rest.filter((pl) => pl.position === pos);
    rows.push(byPos('D'), byPos('M'), byPos('F'));
    const placed = new Set(rows.flat());
    const left = rest.filter((pl) => !placed.has(pl));
    if (left.length) rows[1].push(...left);
  }
  const cell = (pl) => '<button type="button" class="score-starter" '
    + 'data-player-id="' + esc(pl.id) + '">'
    + playerPhotoHtml({ name: pl.name, photo: pl.photo }, 'sub')
    + '<span>' + esc(pl.name) + '</span>'
    + (pl.starts != null
      ? '<small>' + esc(pl.starts) + ' starts</small>' : '')
    + '</button>';
  const html = '<div class="score-starters-pitch" role="img" aria-label="'
    + esc(teamName + ' regular starters') + '">'
    + rows.slice().reverse().map((row) =>
      '<div class="score-starters-row">' + row.map(cell).join('')
      + '</div>').join('')
    + '<div class="score-starters-row">' + gk.map(cell).join('') + '</div>'
    + '</div>'
    + '<p class="score-detail-note">Most starts in the last '
    + esc((rs && rs.basedOn) || 3) + ' matches'
    + ((rs && rs.formation) ? ' · ' + esc(rs.formation) : '') + '.</p>';
  return scoreBoxHtml('Regular starters', html);
}
function renderScoreTeam(id, known, res) {
  const title = (known && known.name) || 'Team';
  const t = (res && res.team) || {};
  const teamId = t.id != null ? t.id : id;
  const name = t.name || title;
  const logo = t.logo || sofaTeamLogo(teamId);
  const meta = [t.league, t.country, t.venue, t.manager ? 'Coach: ' + t.manager : '']
    .filter(Boolean).join(' · ');
  const last = asArray(res && res.last);
  let html = '<section class="score-box score-team-hero">'
    + scoreCrestHtml(name, logo)
    + '<h3>' + esc(name) + '</h3>'
    + (meta ? '<p class="score-detail-note">' + esc(meta) + '</p>' : '')
    + teamFormHtml(last, teamId, name)
    + scoreFollowBtnHtml({ type: 'team', id: teamId, name, logo })
    + '</section>';
  const section = (label, rows) => scoreBoxHtml(label,
    rows.length ? rows.map(subMatchRowHtml).join('')
      : '<p class="score-detail-note">No matches available.</p>');
  const standings = res && res.standings;
  const facts = [
    ['League', t.league], ['Country', t.country],
    ['Stadium', t.venue], ['Coach', t.manager],
  ].filter(([, v]) => v !== '' && v != null);
  const detailsHtml = scoreBoxHtml('Details',
    facts.length ? '<div class="score-facts">' + facts.map(([k, v]) =>
      '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
      + '</div>'
      : '<p class="score-detail-note">No details available.</p>')
    + trophiesHtml(res && res.trophies);
  const partialNote = scoreBoxHtml('Standings',
    '<p class="score-detail-note">Loading…</p>');
  const standingsHtml = res && res.partial ? partialNote
    : asArray(res && res.competitions).length
    ? competitionsStandingsHtml(res.competitions, teamId)
    : standings && asArray(standings.rows).length
      ? scoreBoxHtml('Standings',
          scoreTableHtml(asArray(standings.rows), teamId, true),
          [standings.league, standings.season].filter(Boolean).join(' · '))
      : scoreBoxHtml('Standings',
          '<p class="score-detail-note">Standings not available.</p>');
  const squad = asArray(res && res.squad);
  const squadHtml = regularStartersHtml(res && res.regularStarters, name)
    + squadGroupsHtml(squad, t.manager, t.managerPhoto);
  html += scoreTabsHtml([
    { key: 'details', label: 'Details', html: detailsHtml },
    { key: 'matches', label: 'Matches',
      html: scoreMatchesPanelHtml(asArray(res && res.next), last,
        { id: teamId, name }) },
    { key: 'standings', label: 'Standings', html: standingsHtml },
    { key: 'squad', label: 'Squad', html: squadHtml },
    { key: 'top', label: 'Top players',
      html: res && res.partial
        ? scoreBoxHtml('Top players',
            '<p class="score-detail-note">Loading…</p>')
        : topPlayersHtml(res && res.topPlayers,
            res && res.topPlayersCompetition) },
    { key: 'statistics', label: 'Statistics',
      html: res && res.partial
        ? scoreBoxHtml('Statistics',
            '<p class="score-detail-note">Loading…</p>')
        : statisticsHtml(res && res.statistics, t.league) },
  ]);
  return { title: name, html };
}
function openScoreTeam(id, known) {
  openScoreSubFast({
    id, known, isPlayer: false,
    title: (known && known.name) || 'Team',
    cache: scoreTeamCache, inflight: scoreTeamInflight,
    cmd: 'get_sofascore_team',
    render: (res) => renderScoreTeam(id, known, res),
    reopen: () => openScoreTeam(id, known),
  });
}
function renderScorePlayer(id, known, res) {
  const title = (known && known.name) || 'Player';
  const pl = (res && res.player) || {};
  const st = res && res.stats;
  const playerId = pl.id != null ? pl.id : id;
  const name = pl.name || title;
  const photo = pl.photo || sofaPlayerPhoto(playerId);
  const teamId = pl.teamId != null ? pl.teamId
    : (known && known.teamId != null ? known.teamId : null);
  const facts = [
    ['Team', pl.team], ['Number', pl.number],
    ['Country', pl.country],
    ['Age', pl.age], ['Height', pl.height ? pl.height + ' cm' : ''],
    ['Foot', pl.foot],
  ].filter(([, v]) => v !== '' && v != null);
  const followItem = { type: 'player', id: playerId, name, logo: photo,
    ...(teamId != null ? { teamId } : {}) };
  let html = '<section class="score-box score-team-hero score-player-hero">'
    + playerPhotoHtml({ name, photo }, 'hero')
    + '<h3>' + esc(name) + '</h3>'
    + (pl.team ? '<button type="button" class="score-sub-teamlink" data-team-id="'
      + esc(teamId) + '">' + esc(pl.team) + '</button>' : '')
    + scoreFollowBtnHtml(followItem)
    + '</section>';
  const profileHtml = scoreBoxHtml('Profile',
    facts.length ? '<div class="score-facts">' + facts.map(([k, v]) =>
      '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
      + '</div>'
      : '<p class="score-detail-note">No profile details available.</p>');
  const playerMatches = asArray(res && res.matches);
  const matchesHtml = scoreMatchesPanelHtml([], playerMatches);
  let seasonHtml;
  if (st) {
    const cells = [
      ['Rating', st.rating], ['Goals', st.goals], ['Assists', st.assists],
      ['Appearances', st.appearances], ['Minutes', st.minutes],
      ['Yellow cards', st.yellowCards], ['Red cards', st.redCards],
    ].filter(([, v]) => v != null);
    seasonHtml = scoreBoxHtml('Season stats',
      '<p class="score-detail-note">' + esc([st.tournament, st.season]
        .filter(Boolean).join(' · ')) + '</p>'
      + '<div class="score-facts">' + cells.map(([k, v]) =>
        '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
      + '</div>');
  } else {
    seasonHtml = scoreBoxHtml('Season stats',
      '<p class="score-detail-note">No season stats available.</p>');
  }
  html += scoreTabsHtml([
    { key: 'details', label: 'Details', html: profileHtml },
    { key: 'matches', label: 'Matches', html: matchesHtml },
    { key: 'standings', label: 'Standings',
      html: res && res.partial
        ? scoreBoxHtml('Standings',
            '<p class="score-detail-note">Loading…</p>')
        : competitionsStandingsHtml(res && res.competitions, teamId) },
    { key: 'statistics', label: 'Statistics', html: seasonHtml },
  ]);
  return { title: name, html };
}
function openScorePlayer(id, known) {
  openScoreSubFast({
    id, known, isPlayer: true,
    title: (known && known.name) || 'Player',
    cache: scorePlayerCache, inflight: scorePlayerInflight,
    cmd: 'get_sofascore_player',
    render: (res) => renderScorePlayer(id, known, res),
    reopen: () => openScorePlayer(id, known),
  });
}
function openScoreCompetition(id, known) {
  const title = (known && known.name) || 'Competition';
  scoreSubShow(title, scoreSubLoading(title), null);
  invoke('get_sofascore_competition', { id }).then((res) => {
    const c = (res && res.competition) || {};
    const name = c.name || title;
    let html = '<section class="score-box score-team-hero">'
      + scoreCrestHtml(name, sofaCompLogo(id))
      + '<h3>' + esc(name) + '</h3>'
      + '<p class="score-detail-note">'
      + esc([c.country, res && res.season].filter(Boolean).join(' · '))
      + '</p></section>';
    const rows = asArray(res && res.rows);
    const matches = asArray(res && res.matches);
    const leader = rows[0];
    const overviewFacts = [
      ['Country', c.country], ['Season', res && res.season],
      ['Round', (res && res.round) ? 'Round ' + res.round : ''],
      ['Teams', rows.length || ''],
      ['Leader', leader ? leader.team : ''],
    ].filter(([, v]) => v !== '' && v != null);
    const overviewHtml = scoreBoxHtml('Overview',
      overviewFacts.length
        ? '<div class="score-facts">' + overviewFacts.map(([k, v]) =>
          '<span><b>' + esc(v) + '</b><span>' + esc(k) + '</span></span>').join('')
          + '</div>'
        : '<p class="score-detail-note">No overview available.</p>')
      + (matches.length
        ? scoreBoxHtml('Latest matches',
            matches.slice(0, 5).map(subMatchRowHtml).join(''),
            (res && res.round) ? 'Round ' + res.round : '')
        : '');
    html += scoreTabsHtml([
      { key: 'overview', label: 'Overview', html: overviewHtml },
      { key: 'standings', label: 'Standings',
        html: scoreBoxHtml('Standings',
          scoreTableHtml(rows, null), (res && res.season) || '') },
      { key: 'matches', label: 'Matches',
        html: scoreBoxHtml('Matches',
          matches.length ? matches.map(subMatchRowHtml).join('')
            : '<p class="score-detail-note">No matches available.</p>',
          (res && res.round) ? 'Round ' + res.round : '') },
    ]);
    scoreSubStack[scoreSubStack.length - 1] = {
      title: name, html, bind: bindScoreSubLinks };
    paintScoreSub();
  }).catch(() => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title),
      bind: (root) => bindSubRetry(root, () => {
        scoreSubStack.pop(); openScoreCompetition(id, known); }),
    };
    paintScoreSub();
  });
}
function openScoreCountry(id, known) {
  const title = (known && known.name) || 'Country';
  scoreSubShow(title, scoreSubLoading(title), null);
  Promise.all([
    invoke('get_sofascore_country', { id }),
    invoke('get_sofascore_search', { query: title }).catch(() => null),
  ]).then(([res, search]) => {
    const c = (res && res.country) || {};
    const name = c.name || title;
    const logo = (known && known.logo) || sofaFlag(c.code);
    let html = '<section class="score-box score-team-hero">'
      + scoreCrestHtml(name, logo)
      + '<h3>' + esc(name) + '</h3>'
      + '<p class="score-detail-note">Country</p></section>';
    const leagues = asArray(res && res.leagues);
    const matches = asArray(res && res.matches);
    const teams = asArray(res && res.teams);
    const national = asArray(search && search.teams).find((t) =>
      t.national && scoreItemNorm(t.name) === scoreItemNorm(name))
      || asArray(search && search.teams).find((t) =>
        scoreItemNorm(t.name) === scoreItemNorm(name));
    if (national) {
      html += scoreBoxHtml('National team', scoreItemRowHtml({
        type: 'team', id: national.id, name: national.name,
        logo: national.logo || sofaTeamLogo(national.id), sub: name }));
    }
    html += scoreTabsHtml([
      { key: 'leagues', label: 'Leagues',
        html: scoreBoxHtml('Leagues',
          leagues.length ? leagues.map((lg) => scoreItemRowHtml({
              type: 'competition', id: lg.id, name: lg.name,
              logo: sofaCompLogo(lg.id), sub: name })).join('')
            : '<p class="score-detail-note">No leagues available.</p>') },
      { key: 'matches', label: 'Matches',
        html: scoreMatchesPanelHtml(matches, []) },
      { key: 'teams', label: 'Teams',
        html: scoreBoxHtml('Teams',
          teams.length ? teams.map((t) => scoreItemRowHtml({
              type: 'team', id: t.id, name: t.name,
              logo: t.logo || sofaTeamLogo(t.id), sub: name })).join('')
            : '<p class="score-detail-note">No teams available today.</p>') },
    ]);
    scoreSubStack[scoreSubStack.length - 1] = {
      title: name, html, bind: bindScoreSubLinks };
    paintScoreSub();
  }).catch(() => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title),
      bind: (root) => bindSubRetry(root, () => {
        scoreSubStack.pop(); openScoreCountry(id, known); }),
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
    let html = scoreBoxHtml('League',
      '<div class="score-chips score-table-chips">' + chips + '</div>');
    html += '<section class="score-box"><div class="score-box-head"><h3>'
      + esc((res && res.league) || 'Table') + '</h3>'
      + '<span>' + esc((res && res.season) || '') + '</span></div>';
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
    html += '</section>';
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
  }).catch(() => {
    scoreSubStack[scoreSubStack.length - 1] = {
      title, html: scoreSubError(title),
      bind: (root) => bindSubRetry(root, () => openScoreTable(league)),
    };
    paintScoreSub();
  });
}
bindScoreBack(els.scoreSubBack, () => closeScoreSub());
if (els.scoreTablesBtn) {
  els.scoreTablesBtn.addEventListener('click', () => openScoreTable('laliga'));
}
function h2hForm(meetings, teamId, teamName) {
  // Meetings arrive most-recent first; form reads oldest -> newest
  // left to right, streak counts from the latest meeting back.
  const results = [];
  meetings.forEach((m) => {
    const f = scoreFields(m);
    const teams = m.teams || {};
    const isHome = (teamId != null && teams.home
        && String(teams.home.id) === String(teamId))
      || scoreItemNorm(f.t1) === scoreItemNorm(teamName);
    const isAway = (teamId != null && teams.away
        && String(teams.away.id) === String(teamId))
      || scoreItemNorm(f.t2) === scoreItemNorm(teamName);
    if (!isHome && !isAway) return;
    const gf = scoreNum(isHome ? f.s1 : f.s2);
    const ga = scoreNum(isHome ? f.s2 : f.s1);
    if (gf == null || ga == null) return;
    results.push(gf > ga ? 'W' : gf < ga ? 'L' : 'D');
  });
  let streak = null;
  if (results.length) {
    let count = 0;
    while (count < results.length && results[count] === results[0]) count++;
    streak = { kind: results[0], count };
  }
  return { form: results.slice(0, 5).reverse(), streak };
}
function scoreH2hHtml(h2h, it) {
  if (!h2h) return '';
  const meetings = asArray(h2h.meetings);
  if (h2h.homeWins == null && !meetings.length) return '';
  let html = '<section class="score-box score-h2h"><div class="score-lineups-head">'
    + '<span>Head to head</span></div>';
  if (meetings.length) {
    const teams = it.m.teams || {};
    const sides = [
      [it.f.t1, h2hForm(meetings, teams.home && teams.home.id, it.f.t1)],
      [it.f.t2, h2hForm(meetings, teams.away && teams.away.id, it.f.t2)],
    ];
    const streakText = (st) => !st || st.count < 2 ? ''
      : st.kind === 'W' ? 'Won last ' + st.count + ' meetings'
      : st.kind === 'L' ? 'Lost last ' + st.count + ' meetings'
      : 'Drew last ' + st.count + ' meetings';
    html += '<div class="score-h2h-form">' + sides.map(([name, r]) =>
      '<div class="score-h2h-form-row"><span class="score-h2h-form-name">'
      + esc(name) + '</span><span class="score-form-chips">'
      + r.form.map((x) => '<span class="score-form-chip '
        + x.toLowerCase() + '">' + x + '</span>').join('')
      + '</span>'
      + (streakText(r.streak)
        ? '<span class="score-h2h-streak">' + esc(streakText(r.streak))
          + '</span>' : '')
      + '</div>').join('') + '</div>';
  }
  if (h2h.homeWins != null) {
    html += '<div class="score-h2h-summary">'
      + '<span><b>' + esc(h2h.homeWins) + '</b><span>' + esc(it.f.t1) + ' wins</span></span>'
      + '<span><b>' + esc(h2h.draws == null ? '–' : h2h.draws) + '</b><span>Draws</span></span>'
      + '<span><b>' + esc(h2h.awayWins == null ? '–' : h2h.awayWins) + '</b><span>'
      + esc(it.f.t2) + ' wins</span></span></div>';
  }
  if (meetings.length) {
    html += '<div class="score-h2h-list">'
      + meetings.map(subMatchRowHtml).join('') + '</div>';
  } else {
    html += '<p class="score-detail-note">Previous meetings not available.</p>';
  }
  return html + '</section>';
}
function scoreRow(it) {
  const f = it.f;
  const teams = it.m.teams || {};
  const logo1 = (teams.home && teams.home.logo) || '';
  const logo2 = (teams.away && teams.away.logo) || '';
  const n1 = scoreNum(f.s1), n2 = scoreNum(f.s2);
  const win1 = n1 != null && n2 != null && n1 > n2;
  const win2 = n1 != null && n2 != null && n2 > n1;
  const num = (s, win) => '<span class="score-num' + (win ? ' win' : '') + '">'
    + esc(s === '' || s == null ? '–' : s) + '</span>';
  const row = document.createElement('div');
  row.className = 'score-row';
  row.innerHTML =
    '<span class="score-teams">'
    + scoreCrestHtml(f.t1, logo1)
    + '<span class="team-name">' + esc(f.t1) + '</span>'
    + (f.scoreText ? '' : num(f.s1, win1))
    + '<span class="ev-vs">vs</span>'
    + scoreCrestHtml(f.t2, logo2)
    + '<span class="team-name">' + esc(f.t2) + '</span>'
    + (f.scoreText ? '' : num(f.s2, win2))
    + (f.scoreText ? '<span class="score-text">' + esc(f.scoreText) + '</span>' : '')
    + '</span>'
    + '<span class="score-meta"><span class="score-status ' + it.cls.kind + '">'
    + (it.cls.kind === 'live' ? '<span class="score-chip-dot"></span>' : '')
    + esc(it.cls.label) + '</span>'
    + (it.league.round
      ? '<span class="score-round">' + esc(it.league.round) + '</span>' : '')
    + '</span>';
  // Row click (or the chevron, for keyboard) opens the
  // dedicated match page for this match only.
  const item = document.createElement('div');
  item.className = 'score-item';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'score-detail-toggle';
  toggle.setAttribute('aria-label', 'Match detail: ' + f.t1 + ' vs ' + f.t2);
  toggle.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" '
    + 'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" '
    + 'stroke-linejoin="round"><path d="m9.5 5.5 7 6.5-7 6.5"/></svg>';
  const bellHtml = scoreMatchBellHtml(it);
  if (bellHtml) {
    const wrap = document.createElement('span');
    wrap.innerHTML = bellHtml;
    const bell = wrap.firstChild;
    bell.addEventListener('click', (e) => {
      e.stopPropagation(); // bell alerts; it never opens the match page
      let item = null;
      try { item = JSON.parse(bell.getAttribute('data-score-follow')); }
      catch (err) { /* stale */ }
      if (item) toggleScoreFollow(item);
    });
    row.querySelector('.score-meta').appendChild(bell);
  }
  row.querySelector('.score-meta').appendChild(toggle);
  row.addEventListener('pointerdown', () => prefetchScoreDetail(it));
  row.addEventListener('click', () => openScoreMatch(it));
  item.appendChild(row);
  return item;
}
function scoresStatusLine() {
  const n = (state.scoresData || []).length;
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
  return n + ' score' + (n === 1 ? '' : 's')
    + (origin ? ' · ' + origin : '') + when
    + (state.scoresSource !== 'sofascore' && state.scoresDiag
      ? ' · ' + state.scoresDiag : '')
    + (MOCK ? ' · demo data (no desktop shell)' : '');
}
// Manual Sofascore retry (Shihab 2026-12-23): when the
// challenge breaker is cooling down ("retry in 3-4 min"), a
// Retry now button clears it once instead of waiting. Guarded
// both sides (30 s) so tapping cannot hammer Sofascore.
let sofaRetryLastAt = 0;
function paintScoreStatus() {
  els.scoreStatus.textContent = scoresStatusLine();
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
    sofaCooldownUntil = 0;
    // Keep caches: retry probes live only, never re-bursts.
    state.scoresLoadedAt = 0;
    await loadScores(true);
  } finally {
    if (btn) {
      btn.textContent = 'Retry now';
      // Stay disabled 30 s: one manual probe, no hammering.
      setTimeout(() => { btn.disabled = false; }, 120000);
    }
  }
}
let scoresDateCache = {}; // offset -> {data, source, at}
function prefetchScoreDates(offset) {
  [offset - 1, offset + 1].forEach((o) => {
    if (o < -3 || o > 7 || scoresDateCache[o]) return;
    invoke('get_sofascore_scores',
      { date: scoresDateKey(o), allowCache: true })
      .then((rows) => {
        if (Array.isArray(rows) && rows.length) {
          scoresDateCache[o] = {
            data: rows.map((m) => ({ sport: 'football', m })),
            source: 'sofascore', at: Date.now() };
        }
      }).catch(() => {});
  });
}
const SCORES_CACHE_KEY = 'vertex.scoresCache.v1';
function saveScoresCache() {
  try {
    const payload = JSON.stringify({
      ts: Date.now(), source: state.scoresSource,
      dayKey: state.scoresDayKey,
      data: (state.scoresData || []).slice(0, 220),
    });
    if (payload.length < 1200000) {
      localStorage.setItem(SCORES_CACHE_KEY, payload);
    }
  } catch { /* best-effort */ }
}
function paintScoresCache() {
  try {
    const raw = localStorage.getItem(SCORES_CACHE_KEY);
    if (!raw) return false;
    const c = JSON.parse(raw);
    if (!c || c.dayKey !== state.scoresDayKey
        || Date.now() - (c.ts || 0) > 12 * 3600 * 1000
        || !Array.isArray(c.data) || !c.data.length) return false;
    state.scoresData = c.data;
    state.scoresSource = c.source || 'sofascore-cache';
    state.scoresLoadedAt = c.ts || 0; // stale: refresh still fires
    // Stamp the painted rows so an identical fresh payload keeps
    // this DOM; a changed one swaps quietly (no animation).
    payloadSig.scores = scoresSignature(state.scoresData,
      state.scoresSource, 0);
    dirtyRender.scores = false;
    if (state.tab === 'scores') {
      renderQuiet(els.scoreList, renderScores);
      paintScoreStatus();
    }
    return true;
  } catch { return false; }
}
async function loadScores(force, entering) {
  // Android: Scores always opens on Today (a restored/stale
  // offset showed yesterday + "no live" while Home had live).
  if (entering && isMobileDoc()
      && state.scoreDateOffset !== 0) {
    state.scoreDateOffset = 0;
    state.scoresCap = 60;
    state.scoresLoadedAt = 0;
  }
  checkScoresDayRollover(entering);
  syncScoreControls();
  if (!force && state.scoresData
      && Date.now() - state.scoresLoadedAt < 55000) {
    if (dirtyRender.scores || renderedKey.scores !== scoresRenderKey()) {
      dirtyRender.scores = false;
      renderQuiet(els.scoreList, renderScores);
    }
    return;
  }
  const offset = state.scoreDateOffset;
  // Cache paint instant (Shihab 2026-12-24, Sofascore load
  // very slow): last today rows from localStorage paint now,
  // fresh fetch refreshes behind them. No extra requests.
  if (offset === 0 && !(state.scoresData && state.scoresData.length)) {
    paintScoresCache();
  } else if (state.scoresData && state.scoresData.length
      && (dirtyRender.scores || renderedKey.scores !== scoresRenderKey())) {
    // Stale-but-cached: paint now, fresh chain behind (never
    // wait on network to show Scores).
    dirtyRender.scores = false;
    renderQuiet(els.scoreList, renderScores);
  }
  const dayKey = state.scoresDayKey;
  const flightKey = 'scores:' + offset;
  if (loadInFlight[flightKey]) return loadInFlight[flightKey];
  const cached = !!(state.scoresData && state.scoresData.length);
  if (!cached) {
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
    // (allowCache false, so Rust never serves stale rows here),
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
    state.scoresDiag = '';
    for (const [cmd, args, label] of chain) {
      try {
        football = await tryScores(cmd, args);
        source = label;
        break;
      } catch (e) {
        football = [];
        if (label === 'sofascore') {
          state.scoresDiag = 'Sofascore: '
            + String((e && e.message) || e || 'failed').slice(0, 90);
        }
      }
    }
    const data = football;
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
    if (state.scoresData.length) {
      scoresDateCache[offset] = { data: state.scoresData,
        source: state.scoresSource, at: state.scoresLoadedAt };
      // No +-1 day prefetch: it cost ~58 Sofascore
      // requests per cycle and helped trip the 403 block.
      if (offset === 0) saveScoresCache();
    }
    if (changed || dirtyRender.scores) {
      if (state.tab !== 'scores') {
        dirtyRender.scores = true;
      } else {
        dirtyRender.scores = false;
        // Cached rows on screen (incl. last-good after an empty
        // refresh): quiet swap only, never animation/skeleton.
        if (cached) renderQuiet(els.scoreList, renderScores);
        else renderScores();
      }
    }
    if (state.scoresData.length) feedOk('scoreError');
    paintScoreStatus();
    refreshScoreMatch(); // live header/detail while page open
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
// (Android parity; the 90 s auto-refresh also revalidates).
setInterval(() => {
  if (state.tab !== 'scores' || document.hidden || isFullOpen()) return;
  // Mini/PiP playing over Scores: no poll beside decode.
  if (watchSession.play && (watchSession.mounted || isMiniOpen())) return;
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
    feedOk('iptvError');
    // Only repaint the list surface; a background revalidate must
    // not yank a browse/form the user already opened.
    if (state.tab === 'iptv' && state.iptv.sub === 'list') renderIptvList();
    els.iptvStatus.textContent = iptvStatusLine();
  } catch (e) {
    if (seq !== iptvListLoadSeq) return;
    if (state.loaded.iptv) return; // cached list stays; refresh retries later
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
        <span class="iptv-row-sub iptv-row-url">${esc(pl.url || 'File import')}</span>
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
      // Changed catalog: quiet swap, scroll preserved by
      // renderQuiet; unchanged keeps the exact same DOM above.
      renderQuiet(els.iptvBrowseBody, () => renderIptvBrowse());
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
  return card;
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
      resolve: () => invoke('iptv_resolve_channel', { playlistId: pid, itemId: item.id, kind }),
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
// then the rest of the rendered grid as background prefetch, one
// pass in flight per source, 5-minute JS cache (unknown results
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
const latInFlight = { krira: false, iptv: false };
// CrexiFy lists hundreds of channels: the first probe pass after a
// load caps smaller so visible chips land fast; later passes
// (scroll / periodic) use the normal cap and fill the rest.
let latencyFirstPass = true;
let latPending = false;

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

async function measureLatency(force) {
  if (document.hidden || isFullOpen()) return;
  // Mini/PiP playing over the list: badge probes + rect scans
  // compete with decode; badges refresh after playback closes.
  if (watchSession.play && (watchSession.mounted || isMiniOpen())) return;
  const now = Date.now();
  const kriraBySource = new Map(); // source -> { visible: [], prefetch: [] }
  const iptvByPlaylist = new Map(); // pid -> { visible: [], prefetch: [] }
  // Read phase first, write phase after: interleaving badge paints
  // (writes) with getBoundingClientRect (reads) forced a fresh
  // layout per badge — hundreds of reflows inside one scroll pass.
  const badges = latBadgesInRoots();
  rebuildLatBadgeIndex(badges);
  const vh = window.innerHeight || 800;
  const scanned = [];
  badges.forEach((el) => {
    if (el.closest && el.closest('.hidden')) return;
    // Rect of the card, not the badge: the card is the
    // content-visibility element, so its rect uses the intrinsic
    // size, while a badge rect forces layout of every skipped
    // card's contents (measured ~2.6x the scan cost at 400 cards,
    // and it defeats the skipping the scroll relies on).
    const card = latCardOf(el);
    const target = card || el;
    const r = target.getBoundingClientRect ? target.getBoundingClientRect() : null;
    scanned.push({
      el,
      visible: !r || (r.bottom >= -120 && r.top <= vh + 120),
      kind: el.dataset.latKind,
      pid: el.dataset.latPlaylist || '',
      id: el.dataset.latId,
      feedSource: el.dataset.latSource || state.source,
    });
  });
  scanned.forEach(({ el, visible, kind, pid, id, feedSource }) => {
    const hit = healthEntryFor(kind, pid, id);
    // Stale last-known still paints (last ms / Online / Offline)
    // while its re-probe queues below — never a dash/Unknown
    // flash over a known state.
    if (hit && visible && latEntryStale(hit, now, force)) {
      paintLatBadge(el, hit);
    }
    if (hit && !latEntryStale(hit, now, force)) {
      // Fresh cache paints instantly (page revisit) — no probe.
      // Visible only: offscreen chips rendered with the cached
      // value already, and painting 400 of them on every
      // scroll-stop invalidates card subtrees for nothing.
      if (visible) paintLatBadge(el, hit);
      return;
    }
    // Visible only (Shihab 2026-12-24): channels on screen ping
    // instantly; off-screen ones are NOT probed as a whole-list
    // batch — scrolling brings them into view and the scroll
    // re-measure queues exactly those.
    if (!visible) return;
    if (kind === 'krira') {
      if (!kriraBySource.has(feedSource)) kriraBySource.set(feedSource, { visible: [], prefetch: [] });
      kriraBySource.get(feedSource).visible.push(id);
    }
    else {
      if (!iptvByPlaylist.has(pid)) iptvByPlaylist.set(pid, { visible: [], prefetch: [] });
      iptvByPlaylist.get(pid).visible.push(id);
    }
  });
  const jobs = [];
  // VertexTV: visible + up to ~2 more screenfuls of prefetch per pass
  // (the whole 142-channel grid fills over a couple of passes /
  // scrolls, all cached for 5 minutes). Chunks go out SEQUENTIALLY
  // in priority order: concurrent chunks let prefetch channels
  // compete with visible ones for the backend's shared probe and
  // resolve budgets, which is how visible chips waited behind the
  // whole grid. Results still stream back per card via
  // latency:result events, so no chip waits for a batch to finish.
  // Grouped by feed source: the current source's grid is the bulk,
  // a custom-list/search badge from the other source pings its own.
  const kriraWork = [...kriraBySource.entries()]
    .map(([feedSource, g]) => [feedSource,
      latencyProbeOrder(g.visible, [], g.visible.length),
      g.visible])
    .filter(([, ids]) => ids.length);
  if (kriraWork.length) latencyFirstPass = false;
  if (kriraWork.length) {
    if (latInFlight.krira) latPending = true;
    else {
      latInFlight.krira = true;
      const visibleIds = [...new Set(kriraWork.flatMap(([, , v]) => v))];
      setTimeout(() => paintLatLastKnown('krira', visibleIds), LAT_WATCHDOG_MS);
      jobs.push((async () => {
        try {
          for (const [feedSource, kriraIds] of kriraWork) {
            for (const chunk of chunks(kriraIds, 64)) {
              try {
                const res = await invoke('channel_latency', { channelIds: chunk, source: feedSource });
                (Array.isArray(res) ? res : []).forEach((r) => ingestLatResult('krira', '', r));
              } catch {
                // Batch failed (feed load): chips keep their
                // last-known verdict (or dash); later chunks would
                // fail the same way, so stop and let the retry
                // pass re-probe.
                paintLatLastKnown('krira', chunk);
                break;
              }
            }
          }
        } finally {
          latInFlight.krira = false;
          if (latPending) { latPending = false; scheduleLatencyMeasure(); }
        }
      })());
    }
  }
  const iptvWork = [...iptvByPlaylist.entries()]
    .map(([pid, g]) => [pid, latencyProbeOrder(g.visible, [], g.visible.length)])
    .filter(([, ids]) => ids.length);
  if (iptvWork.length) {
    if (latInFlight.iptv) latPending = true;
    else {
      latInFlight.iptv = true;
      jobs.push((async () => {
        try {
          await Promise.all(iptvWork.flatMap(([pid, ids]) =>
            chunks(ids, 200).map(async (chunk) => {
              const res = await invoke('iptv_ping', { playlistId: pid, itemIds: chunk });
              (Array.isArray(res) ? res : []).forEach((r) => ingestLatResult('iptv', pid, r));
            })));
        } catch { /* chips keep their last verdict */ } finally {
          latInFlight.iptv = false;
          if (latPending) { latPending = false; scheduleLatencyMeasure(); }
        }
      })());
    }
  }
  await Promise.all(jobs);
}
// Probing starts the instant a badge page renders: same-tick calls
// coalesce into one microtask, no debounce delay. (Scroll keeps a
// short debounce below so a fast fling does not re-scan per frame.)
let latScheduleQueued = false;
function scheduleLatencyMeasure() {
  // Phone: the badge scan (getBoundingClientRect over up to 400
  // cards) must never run in the tap's microtask — it froze page
  // switches and Channels on a low-end phone (Shihab 2026-12-23).
  // After paint, badges fill in behind the already-shown page.
  if (isMobileDoc()) {
    scheduleLatencyMeasureAfterPaint();
    return;
  }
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
    // Direct measure: scheduleLatencyMeasure() on mobile routes
    // back here, which looped forever and channel ping never ran
    // on the phone (Shihab 2026-12-24: ping only in player).
    measureLatency(false);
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
  // No badge probes beside a playing stream (mini/PiP included).
  if (watchSession.play && (watchSession.mounted || isMiniOpen())) return;
  const searchOpen = els.globalSearchResults
    && !els.globalSearchResults.classList.contains('hidden');
  if (state.tab === 'channels' || state.tab === 'iptv' || searchOpen) {
    measureLatency(true);
  }
}, LAT_TTL_MS);
if (els.mainScroll) {
  els.mainScroll.addEventListener('scroll', debounce(() => scheduleLatencyMeasure(), 60), { passive: true });
}
// Coming back to the window re-checks stale chips (fresh ones
// stay cached — no probe storm on every alt-tab).
document.addEventListener('visibilitychange', () => {
  // Resume: let the first frame paint before any badge scan /
  // repaint — an immediate probe burst read as flicker on
  // minimize -> reopen (Shihab video 2026-12-23).
  if (!document.hidden) setTimeout(scheduleLatencyMeasure, 900);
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
    const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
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
function backupImportMessage(result) {
  const parts = [];
  const pl = (result && result.iptv_playlists) || {};
  if (pl.total) parts.push(pl.total + ' playlists');
  const cat = (result && result.catalogs) || {};
  if (cat.items_total) parts.push(cat.items_total + ' IPTV items');
  const links = (result && result.stream_links) || {};
  if (links.total) parts.push(links.total + ' stream links');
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
    const msg = backupImportMessage(result);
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

async function refreshAll() {
  els.refresh.disabled = true;
  els.refresh.classList.add('spinning');
  try {
    await invoke('refresh_feeds', { source: state.source }).catch(() => {});
    state.loaded = { home: false, channels: false, highlights: false, scores: false, iptv: state.loaded.iptv };
    await loadEvents(true);
    if (state.tab === 'channels') await loadChannels(true);
    if (sourceHasHighlights() && state.tab === 'highlights') await loadHighlights(true);
    if (state.tab === 'scores') await loadScores(true);
    toast(`${sourceName()} feeds refreshed.`);
  } finally {
    els.refresh.disabled = false;
    els.refresh.classList.remove('spinning');
  }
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
els.favFilter.addEventListener('click', () => {
  // Favourites lives in the sidebar on every tab. From another tab
  // (or the watch page over Home) it jumps home — mini from watch —
  // and turns the filter on; on Home it toggles.
  const toHome = state.tab !== 'home' || watchMounted();
  if (toHome) goTab('home');
  state.favOnly = toHome ? true : !state.favOnly;
  syncFavBtn();
  if (state.tab === 'home') renderEvents();
  else if (state.tab === 'channels') renderChannels();
  scheduleNavReplace();
});
els.refresh.addEventListener('click', refreshAll);

/* Pull-to-refresh (mobile, Shihab 2026-12-24): refresh only the
   page on screen, quiet in place — no skeleton, scroll kept by
   the renderers. Scores goes through loadScores, so the Sofascore
   pacing/cache/breaker rules still apply (no burst on pull). */
let pullRefreshing = false;
window.__vertexPullRefresh = async function () {
  if (pullRefreshing) return false;
  pullRefreshing = true;
  try {
    // No sequential feed-refresh + load double-network: the
    // force load itself bypasses feed cache. Spinner waits at
    // most 1.5s; slower refresh finishes behind the page.
    const work = (async () => {
      if (state.tab === 'scores') await loadScores(true);
      else if (state.tab === 'channels') await loadChannels(true, true);
      else if (state.tab === 'highlights') await loadHighlights(true, true);
      else if (state.tab === 'iptv') {
        await loadIptvPlaylists();
        if (state.iptv.sub === 'browse' && state.iptv.currentId) refreshIptvBrowseBehind(state.iptv.currentId, null);
      } else await loadEvents(true, true);
    })();
    await Promise.race([work,
      new Promise((r) => setTimeout(r, 1500))]);
    return true;
  } catch (e) { return false; }
  finally { pullRefreshing = false; }
};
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
  if (typeof isScoreSuggestOpen === 'function' && isScoreSuggestOpen()) {
    e.preventDefault(); e.stopPropagation(); closeScoreSuggest(); return;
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
  toast('Default resolution: ' + (state.qualityPref === 'auto' ? 'Auto' : state.qualityPref + 'p'));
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
      // Lazy script (startup speed): load before checking.
      // init() wires the button for later clicks, but this click
      // must still run its check now - returning here swallowed
      // the first tap and no popup ever opened for it.
      if (!window.Updater && window.__loadScriptOnce) {
        await window.__loadScriptOnce('updater.js').catch(() => {});
        try { if (window.Updater) window.Updater.init(); } catch { /* stub */ }
      }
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

// IPTV 3-dot menu (mobile Option A): New custom/M3U/Xtream and
// Custom playlists live in the dropdown under the kebab; picking
// Custom playlists opens the custom section below the source
// playlists. Desktop shows the same buttons inline and the custom
// section on the page, so the toggle only matters on mobile.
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
  loadEvents(false);
  // Smoke-test deep link (mock mode only, like ?mockStream=):
  // ?mockTab=iptv&mockTheme=light opens straight
  // into a section so headless screenshots need no clicking.
  if (MOCK) {
    const q = new URLSearchParams(location.search);
    if (q.get('mockTheme') === 'light' || q.get('mockTheme') === 'dark') {
      applyTheme(q.get('mockTheme'));
    }
    const mockTab = q.get('mockTab');
    if (mockTab && VIEWS[mockTab]) {
      goTab(mockTab);
    }
    if (q.get('mockSourceMenu') === '1') openSourceMenu(false);
  }
  applyBufferPref();
  loadProxySettings();
  loadHighlightCacheInfo();
  // Quiet startup update check (manual check is the Settings button).
  try {
    if (window.Updater && typeof window.Updater.init === 'function') window.Updater.init();
  } catch { /* updater stub */ }
})();

