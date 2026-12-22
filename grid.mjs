import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createZstdDecompress } from 'node:zlib';

export const revision = 'af2355877299e99b27e247951415e6fb5a40fc82';
const base = new URL(`https://raw.githubusercontent.com/cloud9esports/stl-hackathon-2026-grid-starter/${revision}/`);

async function readArchive(path, consume) {
  for (const timeout of [60000, 120000]) {
    try {
      const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(timeout) });
      if (!response.ok) {
        await response.body?.cancel();
        throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
      }
      return await consume(response);
    } catch (error) {
      const code = error.cause?.code ?? error.code;
      const transient = error.name === 'TimeoutError' || [408, 429, 500, 502, 503, 504].includes(error.status) ||
        ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET',
          'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'].includes(code);
      if (!transient || timeout === 120000) throw new Error(`${path}: ${error.message}`, { cause: error });
      console.warn(`GRID read interrupted for ${path}. Retrying that file once.`);
      await delay(500);
    }
  }
}

export async function readIndex(path) {
  const contents = await readArchive(path, response => response.text());
  const lines = contents.trimEnd().split(/\r?\n/);
  const keys = lines.shift().split(',');
  return lines.map(line => {
    const fields = Array.from(line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g), match =>
      match[1]?.replaceAll('""', '"') ?? match[2]);
    if (fields.length !== keys.length) throw new Error(`Invalid CSV row in ${path}`);
    return Object.fromEntries(keys.map((key, index) => [key, fields[index]]));
  });
}

async function* readFeed(response, relevant = () => true) {
  const input = createZstdDecompress();
  const lines = createInterface({ input, crlfDelay: Infinity });
  // Observe the upstream error even if readline closes before it forwards it.
  const transfer = pipeline(Readable.fromWeb(response.body), input).catch(error => error);
  try {
    for await (const line of lines) {
      if (relevant(line)) yield JSON.parse(line);
    }
    const error = await transfer;
    if (error) throw error;
  } finally {
    lines.close();
    input.destroy();
    await transfer;
  }
}

const isPosition = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const isOperator = item => item?.id?.toLowerCase() === 'operator';

export async function readRounds(seriesId, mapName, teamId, { utilityOnly = false } = {}) {
  return readArchive(`val/events_${seriesId}_grid.jsonl.zst`, response =>
    parseRounds(response, seriesId, mapName, teamId, utilityOnly));
}

async function parseRounds(response, seriesId, mapName, teamId, utilityOnly) {
  const finished = [];
  let finalGames = [];
  let valid = false;
  let session = 0;
  let active;
  const relevant = utilityOnly ? line => /"type"\s*:\s*"(grid-|series-|tournament-|game-(?:!?started-round|ended-round)|round-ended-freezetime|player-used-ability)/.test(line) : undefined;
  for await (const envelope of readFeed(response, relevant)) {
    const time = Date.parse(envelope.occurredAt);
    for (const event of envelope.events) {
      const { type, actor, target, seriesState } = event;
      if (type === 'grid-started-feed') {
        if (++session !== 1) throw new Error(`Multiple feed sessions in ${seriesId}`);
      }
      if (event.includesFullState && seriesState) {
        finalGames = seriesState.games ?? [];
        valid = seriesState.valid;
      }
      const games = seriesState?.games ?? [];
      const game = games.find(g => g.id === actor?.id)
        ?? games.find(g => g.id === actor?.state?.game?.id)
        ?? games.at(-1);
      if (type === 'game-started-round') {
        const team = game?.teams?.find(t => t.id === teamId);
        active = undefined;
        if (game?.map?.name === mapName && team?.side === 'defender') {
          active = {
            seriesId, session, gameId: game.id, number: target.state.sequenceNumber, started: time,
            patch: game.titleVersion?.name, players: new Map(team.players.map(p => [p.id, p.character?.name])),
            castEvents: [], positions: [], operatorChanges: false
          };
        }
      }
      if (!active || game?.id !== active.gameId) continue;
      if (type === 'game-!started-round') {
        active = undefined;
        continue;
      }
      const team = game.teams?.find(t => t.id === teamId);
      if (type === 'round-ended-freezetime') {
        active.opening = time;
        active.inventoryKnown = team?.players?.length === 5 && team.players.every(p => Array.isArray(p.inventory?.items));
        active.holders = (team?.players ?? []).filter(p => p.inventory?.items?.some(isOperator)).map(p => p.id);
      }
      if (type === 'player-used-ability' && active.players.has(actor?.id)) {
        active.castEvents.push({ id: event.id, time, playerId: actor.id, abilityId: target?.id });
      }
      if (!utilityOnly && active.opening !== undefined && time >= active.opening && time < active.opening + 20000) {
        const holder = active.holders?.length === 1 && active.holders[0];
        const player = team?.players?.find(p => p.id === holder);
        if (player && isPosition(player.position) && !active.positions.some(p => p.time === time)) {
          active.positions.push({ time, ...player.position });
        }
        if ((type === 'player-pickedUp-item' || type === 'player-dropped-item') && isOperator(target?.state ?? target)) {
          active.operatorChanges = true;
        }
        if ((type === 'player-killed-player' && target?.id === holder) || (type === 'player-selfkilled-player' && actor?.id === holder)) {
          active.operatorChanges = true;
        }
      }
      if (type === 'game-ended-round' && active.number === target?.state?.sequenceNumber) {
        finished.push(active);
        active = undefined;
      }
    }
  }
  if (!valid) throw new Error(`GRID did not mark series ${seriesId} valid`);
  const maps = finalGames.filter(g => g.finished && g.map?.name === mapName);
  if (maps.length !== 1) throw new Error(`Expected one completed ${mapName} map in series ${seriesId}`);
  return finished.filter(round => round.gameId === maps[0].id);
}

export async function readAbilitySupplement(seriesId) {
  return readArchive(`val-ability-supplements/${seriesId}.jsonl.zst`, async response => {
    const casts = new Map();
    for await (const row of readFeed(response)) {
      if (!row.in_grid || !row.grid_event_id) continue;
      if (casts.has(row.grid_event_id)) throw new Error(`Duplicate ability supplement match in ${seriesId}`);
      casts.set(row.grid_event_id, row);
    }
    return casts;
  });
}

export async function readScoutingSeries(seriesId, mapName, teamId, options) {
  /** @type {[ReturnType<typeof readRounds>, ReturnType<typeof readAbilitySupplement>]} */
  const feeds = [readRounds(seriesId, mapName, teamId, options), readAbilitySupplement(seriesId)];
  const [rounds, supplement] = await Promise.all(feeds);
  return { rounds, supplement };
}

export function operatorCoverage(round) {
  if (!round.inventoryKnown || round.opening === undefined) return 'inventory_unknown';
  if (!round.holders.length) return 'no_operator';
  if (round.holders.length !== 1 || round.operatorChanges) return 'holding_changed';
  const times = [round.opening, ...round.positions.map(p => p.time), round.opening + 20000];
  return times.slice(1).every((time, index) => time - times[index] <= 5000) ? 'measurable' : 'position_gap';
}
