const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');
const { attachRooms } = require('./rooms');

const PORT = process.env.PORT || 3000;
const PAGE = path.join(__dirname, 'index.html');

const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] !== '/') { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(PAGE).on('error', () => res.end('Put the game next to server.js')).pipe(res);
});

attachRooms(new Server(server, { maxHttpBufferSize: 65536 }));
server.listen(PORT, () => console.log(`Game server: http://localhost:${PORT}`));
