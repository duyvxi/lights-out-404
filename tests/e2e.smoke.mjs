import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createAppServer } from '../dist/server/index.js';

function waitForMessage(ws, predicate, label = 'msg', timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', handler);
      reject(new Error(`Timed out waiting for WebSocket message: ${label}`));
    }, timeoutMs);
    const handler = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(msg);
      }
    };
    ws.on('message', handler);
  });
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

async function runSmoke() {
  const { server, roomManager, closeAll } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 3000;
  const baseHttp = `http://127.0.0.1:${port}`;
  const baseWs = `ws://127.0.0.1:${port}/ws`;

  const sockets = [];
  const openSocket = async () => {
    const ws = await connectWs(baseWs);
    sockets.push(ws);
    return ws;
  };

  try {
    // AC-02: /health & /
    const healthRes = await fetch(`${baseHttp}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(typeof healthJson.rooms, 'number');

    const rootRes = await fetch(`${baseHttp}/`);
    assert.equal(rootRes.status, 200);
    const html = await rootRes.text();
    assert.ok(html.includes('熄灯 404'));

    // AC-03: Verify 6-player max & 7th player receives ROOM_FULL
    const capSockets = [];
    const capHost = await openSocket();
    capSockets.push(capHost);
    const capLobbyP = waitForMessage(capHost, (m) => m.type === 'LOBBY_STATE');
    capHost.send(JSON.stringify({ type: 'CREATE_ROOM', nickname: '满员房主' }));
    const capCode = (await capLobbyP).lobby.roomCode;
    for (let i = 2; i <= 6; i++) {
      const s = await openSocket();
      capSockets.push(s);
      const lp = waitForMessage(s, (m) => m.type === 'LOBBY_STATE');
      s.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode: capCode, nickname: `成员${i}` }));
      await lp;
    }
    const seventh = await openSocket();
    const errP = waitForMessage(seventh, (m) => m.type === 'ERROR');
    seventh.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode: capCode, nickname: '第七人' }));
    const fullErr = await errP;
    assert.equal(fullErr.code, 'ROOM_FULL', 'AC-03: 7th player must receive ROOM_FULL');
    for (const s of capSockets) s.close();
    seventh.close();

    // AC-03 & AC-16: 2 real WS clients create + join by 4-digit code
    const ws1 = await openSocket();
    const ws2 = await openSocket();

    const lobby1Promise = waitForMessage(ws1, (m) => m.type === 'LOBBY_STATE');
    ws1.send(JSON.stringify({ type: 'CREATE_ROOM', nickname: '房主甲' }));
    const lobby1 = (await lobby1Promise).lobby;
    assert.match(lobby1.roomCode, /^\d{4}$/);
    assert.equal(lobby1.settings.mapId, 'abandoned_campus', 'AC-25: Default lobby map must be abandoned_campus');

    const lobby2Promise = waitForMessage(ws2, (m) => m.type === 'LOBBY_STATE');
    ws2.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode: lobby1.roomCode, nickname: '舍友乙' }));
    const lobby2 = (await lobby2Promise).lobby;
    assert.equal(lobby2.players.length, 2);

    // Host tests switching map -> classic_dorm -> back to abandoned_campus, designates player 1 as ghost ('wraith')
    const switchedClassicP = waitForMessage(ws1, (m) => m.type === 'LOBBY_STATE' && m.lobby.settings.mapId === 'classic_dorm', 'switch-classic');
    ws1.send(JSON.stringify({ type: 'UPDATE_SETTINGS', settings: { mapId: 'classic_dorm' } }));
    const switchedClassic = (await switchedClassicP).lobby;
    assert.equal(switchedClassic.settings.mapId, 'classic_dorm');

    const readyCampusP = waitForMessage(
      ws1,
      (m) => m.type === 'LOBBY_STATE' && m.lobby.selectedGhostType === 'wraith' && m.lobby.settings.mapId === 'abandoned_campus',
      'switch-campus-wraith',
    );
    ws1.send(JSON.stringify({ type: 'UPDATE_SETTINGS', settings: { mapId: 'abandoned_campus', ghostPlayerId: lobby1.myPlayerId, durationPreset: 'quick' } }));
    ws1.send(JSON.stringify({ type: 'SELECT_GHOST', ghostType: 'wraith' }));
    await readyCampusP;

    const start1 = waitForMessage(ws1, (m) => m.type === 'GAME_START');
    const start2 = waitForMessage(ws2, (m) => m.type === 'GAME_START');
    const state1 = waitForMessage(ws1, (m) => m.type === 'GAME_STATE');
    const state2 = waitForMessage(ws2, (m) => m.type === 'GAME_STATE');
    ws1.send(JSON.stringify({ type: 'START_GAME' }));

    const [gs1, gs2] = await Promise.all([start1, start2]);
    assert.equal(gs1.hostId, lobby1.myPlayerId);
    assert.equal(gs2.hostId, lobby1.myPlayerId);
    assert.equal(gs1.mapId, 'abandoned_campus');
    assert.equal(gs2.mapId, 'abandoned_campus');
    const gState = (await state1).state;
    const sState = (await state2).state;
    assert.equal(sState.mapId, 'abandoned_campus');

    // Verify AC-08: survivor snapshot never leaks ghostType, ghost snapshot has 'wraith'
    assert.equal(gState.players.find((p) => p.id === lobby1.myPlayerId)?.ghostType, 'wraith');
    for (const p of sState.players) {
      assert.equal(p.ghostType, undefined);
    }

    // Send movement input from survivor and verify coordinate changes
    const prevZ = sState.players.find((p) => p.id === lobby2.myPlayerId).z;
    const movedP = waitForMessage(ws2, (m) => m.type === 'GAME_STATE' && m.state.tick >= sState.tick + 4, 'moved');
    ws2.send(JSON.stringify({ type: 'PLAYER_INPUT', moveForward: 1, moveRight: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, interactHeld: false }));
    const movedState = (await movedP).state;
    const newZ = movedState.players.find((p) => p.id === lobby2.myPlayerId).z;
    assert.notEqual(newZ, prevZ, 'Survivor position should update via authoritative server');
    ws2.send(JSON.stringify({ type: 'PLAYER_INPUT', moveForward: 0, moveRight: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, interactHeld: false }));

    // F-08 + AC-27: Real WS B1 Blast Shutter interaction (INTERACT_PRESS drops open door_blast_west to bolted)
    const room = roomManager.rooms.get(lobby1.roomCode);
    const survPlayer = room.engine.players.get(lobby2.myPlayerId);
    const ghostPlayer = room.engine.players.get(lobby1.myPlayerId);
    survPlayer.x = -20.2;
    survPlayer.y = -3.6;
    survPlayer.z = 0;
    const shutterP = waitForMessage(
      ws2,
      (m) => m.type === 'GAME_STATE' && m.state.doors.find((d) => d.id === 'door_blast_west')?.state === 'bolted',
      'blast-shutter',
    );
    ws2.send(JSON.stringify({ type: 'INTERACT_PRESS' }));
    const shutterDroppedState = (await shutterP).state;
    assert.equal(shutterDroppedState.doors.find((d) => d.id === 'door_blast_west').state, 'bolted');

    // AC-04: Disconnect player 2 and reconnect via reconnectToken
    ws2.close();
    await new Promise((r) => setTimeout(r, 150));

    const ws2Reconnected = await openSocket();
    const reconnStart = waitForMessage(ws2Reconnected, (m) => m.type === 'GAME_START');
    const reconnState = waitForMessage(ws2Reconnected, (m) => m.type === 'GAME_STATE');
    ws2Reconnected.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode: lobby1.roomCode,
        nickname: '舍友乙',
        reconnectToken: lobby2.myReconnectToken,
      }),
    );
    const rs = await reconnStart;
    assert.equal(rs.myPlayerId, lobby2.myPlayerId);
    assert.equal(rs.hostId, lobby1.myPlayerId);
    const rst = (await reconnState).state;
    assert.equal(rst.players.length, 2, 'Reconnect must restore existing player without duplicates');

    // F-08 + F-01: Trigger real catch in open courtyard -> GAME_OVER over WS & verify Jumpscare has NO ghostType while GAME_OVER reveals 'wraith'
    survPlayer.x = 0.0;
    survPlayer.y = 0;
    survPlayer.z = 26.0;
    survPlayer.hasBeenTrapped = true; // Next catch turns sole survivor into minion -> Ghost Wins!
    ghostPlayer.attackCd = 0;
    ghostPlayer.x = survPlayer.x + 0.6;
    ghostPlayer.y = survPlayer.y;
    ghostPlayer.z = survPlayer.z;

    const scareP = waitForMessage(ws2Reconnected, (m) => m.type === 'JUMPSCARE');
    const over1P = waitForMessage(ws1, (m) => m.type === 'GAME_OVER');
    const over2P = waitForMessage(ws2Reconnected, (m) => m.type === 'GAME_OVER');
    ws1.send(JSON.stringify({ type: 'GHOST_ATTACK' }));

    const [scareMsg, over1, over2] = await Promise.all([scareP, over1P, over2P]);
    assert.equal('ghostType' in scareMsg.payload, false, 'F-01: Live WS JUMPSCARE must never leak ghostType');
    assert.equal(over1.summary.winner, 'ghost');
    assert.equal(over1.summary.revealedGhostType, 'wraith');
    assert.equal(over2.summary.revealedGhostType, 'wraith');
    assert.equal(over1.hostId, lobby1.myPlayerId);

    // F-03: Reconnect after ENDED must immediately replay GAME_OVER summary + host transfer when host leaves
    ws1.close();
    const promotedOver = await waitForMessage(ws2Reconnected, (m) => m.type === 'GAME_OVER' && m.hostId === lobby2.myPlayerId);
    assert.equal(promotedOver.hostId, lobby2.myPlayerId, 'F-03: Host must transfer to connected survivor on disconnect');

    const ws1AfterEnd = await openSocket();
    const replayedOverP = waitForMessage(ws1AfterEnd, (m) => m.type === 'GAME_OVER');
    ws1AfterEnd.send(
      JSON.stringify({
        type: 'JOIN_ROOM',
        roomCode: lobby1.roomCode,
        nickname: '房主甲',
        reconnectToken: lobby1.myReconnectToken,
      }),
    );
    const replayedOver = await replayedOverP;
    assert.equal(replayedOver.summary.revealedGhostType, 'wraith', 'F-03: ENDED reconnect must replay GAME_OVER');

    console.log('E2E SMOKE TEST PASSED (health, ROOM_FULL, 4-digit room, secret ghost, door interact, 90s reconnect, GAME_OVER & host failover)');
  } finally {
    for (const s of sockets) {
      try {
        s.close();
      } catch {
        // ignore
      }
    }
    await closeAll();
  }
}

runSmoke().catch((err) => {
  console.error('E2E SMOKE FAILED:', err);
  process.exit(1);
});
