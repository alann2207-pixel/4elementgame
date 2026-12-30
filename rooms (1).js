// Room logic: create, join, leave and relay movement.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const ELEMENTS = ['fire', 'air', 'earth', 'water'];
const MAX_PLAYERS = 4;

function cleanName(name) {
  return String(name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Bender';
}

function attachRooms(io) {
  const rooms = new Map(); // code -> Map(socketId -> player)

  function newCode() {
    let code;
    do code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    while (rooms.has(code));
    return code;
  }

  io.on('connection', socket => {
    let code = null;
    // The host is whoever has been in the room longest
    const hostId = () => rooms.get(code)?.keys().next().value;

    function leave() {
      const room = rooms.get(code);
      if (!room) return;
      const wasHost = hostId() === socket.id;
      room.delete(socket.id);
      socket.leave(code);
      socket.to(code).emit('player-left', socket.id);
      if (wasHost && room.size) socket.to(code).emit('host', hostId());
      if (!room.size) rooms.delete(code);
      code = null;
    }

    function enter(target, data, reply) {
      leave();
      const room = rooms.get(target);
      const player = {
        id: socket.id,
        name: cleanName(data.name),
        element: ELEMENTS.includes(data.element) ? data.element : 'fire',
        slot: [0, 1, 2, 3].find(n => ![...room.values()].some(p => p.slot === n)),
        state: null
      };
      room.set(socket.id, player);
      code = target;
      socket.join(code);
      socket.to(code).emit('player-joined', player);
      reply({ ok: true, code, you: player, host: hostId(), players: [...room.values()] });
    }

    socket.on('create-room', (data, reply) => {
      if (typeof reply !== 'function') return;
      leave();
      const target = newCode();
      rooms.set(target, new Map());
      enter(target, data || {}, reply);
    });

    socket.on('join-room', (data, reply) => {
      if (typeof reply !== 'function') return;
      const target = String(data?.code ?? '').trim().toUpperCase();
      const room = rooms.get(target);
      if (!room) return reply({ ok: false, error: 'Room not found' });
      if (target !== code && room.size >= MAX_PLAYERS) return reply({ ok: false, error: 'Room is full' });
      if (target === code) return reply({ ok: true, code, you: room.get(socket.id), host: hostId(), players: [...room.values()] });
      enter(target, data, reply);
    });

    // Movement: feet position, look direction and velocity
    socket.on('state', s => {
      const player = rooms.get(code)?.get(socket.id);
      if (!player || !s) return;
      const keys = ['x', 'y', 'z', 'yaw', 'pitch', 'vx', 'vz', 'block', 'av'];
      if (!keys.every(k => Number.isFinite(s[k]))) return;
      player.state = Object.fromEntries(keys.map(k => [k, s[k]]));
      socket.volatile.to(code).emit('player-state', socket.id, player.state);
    });

    // Game events. Only room members can send them.
    const inRoom = () => rooms.get(code)?.has(socket.id);
    const isHost = () => inRoom() && hostId() === socket.id;
    socket.on('cast', data => { if (inRoom() && data) socket.to(code).emit('cast', socket.id, data); });
    socket.on('enemies', data => { if (isHost() && data) socket.volatile.to(code).emit('enemies', data); });
    for (const name of ['shot', 'dead'])
      socket.on(name, data => { if (isHost() && data) socket.to(code).emit(name, data); });
    socket.on('melee', data => { if (isHost() && rooms.get(code).has(data?.to)) socket.to(data.to).emit('melee', data); });
    socket.on('hit', data => { if (inRoom() && !isHost() && data) socket.to(hostId()).emit('hit', data); });

    socket.on('leave-room', leave);
    socket.on('disconnect', leave);
  });

  return rooms;
}

module.exports = { attachRooms };
