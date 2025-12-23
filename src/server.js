// server.js
const WebSocket = require('ws');
const http = require('http');
const path = require('path');
const fs = require('fs');

// In-memory state for demo (replace with DB in prod)
let seats = {};
let holds = {}; // { seatId: { userId, expiresAt } }

// Initialize 30 seats
for (let i = 1; i <= 30; i++) {
  const seatId = `A${i}`;
  seats[seatId] = {
    seatId,
    status: 'AVAILABLE',
    bookedBy: null,
    holdId: null,
  };
}

// Create HTTP server
const server = http.createServer((req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<h1>WebSocket Server Running</h1>');
  } else {
    res.writeHead(404);
    res.end();
  }
});

// Create WebSocket server
const wss = new WebSocket.Server({ server });

// Broadcast updated seats to all clients
const broadcastSeats = () => {
  const message = JSON.stringify({
    type: 'SEAT_UPDATE',
    data: seats,
  });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
};

// Check expired holds every minute
setInterval(() => {
  const now = Date.now();
  Object.keys(holds).forEach(seatId => {
    if (holds[seatId].expiresAt < now) {
      console.log(`Expired hold on ${seatId} for user ${holds[seatId].userId}`);
      seats[seatId] = {
        ...seats[seatId],
        status: 'AVAILABLE',
        bookedBy: null,
        holdId: null,
      };
      delete holds[seatId];
      broadcastSeats();
    }
  });
}, 60000); // Every 60 seconds

wss.on('connection', (ws, req) => {
  console.log('Client connected');

  // Send initial seat state
  ws.send(JSON.stringify({
    type: 'INITIAL_STATE',
    data: seats,
  }));

  ws.on('message', (message) => {
    try {
      const msg = JSON.parse(message);

      switch (msg.type) {
        case 'HOLD_SEATS':
          const { userId, seatIds } = msg.data;
          let heldCount = 0;

          seatIds.forEach(seatId => {
            if (seats[seatId]?.status === 'AVAILABLE') {
              seats[seatId] = {
                ...seats[seatId],
                status: 'HELD',
                bookedBy: userId,
                holdId: `hold_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
              };
              holds[seatId] = {
                userId,
                expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes
              };
              heldCount++;
            }
          });

          if (heldCount > 0) {
            broadcastSeats();
            ws.send(JSON.stringify({
              type: 'HOLD_SUCCESS',
              data: { heldCount },
            }));
          } else {
            ws.send(JSON.stringify({
              type: 'HOLD_ERROR',
              data: { message: 'No available seats to hold.' },
            }));
          }
          break;

        case 'CONFIRM_SEATS':
          const confirmSeatIds = msg.data.seatIds || Object.keys(seats).filter(id => seats[id].status === 'HELD');
          confirmSeatIds.forEach(seatId => {
            if (seats[seatId]?.status === 'HELD') {
              seats[seatId] = {
                ...seats[seatId],
                status: 'BOOKED',
                holdId: null,
              };
              delete holds[seatId];
            }
          });
          broadcastSeats();
          break;

        case 'CANCEL_HOLDS':
          const cancelSeatIds = msg.data.seatIds || Object.keys(seats).filter(id => seats[id].status === 'HELD');
          cancelSeatIds.forEach(seatId => {
            if (seats[seatId]?.status === 'HELD') {
              seats[seatId] = {
                seatId,
                status: 'AVAILABLE',
                bookedBy: null,
                holdId: null,
              };
              delete holds[seatId];
            }
          });
          broadcastSeats();
          break;

        default:
          break;
      }
    } catch (e) {
      console.error('Error parsing message:', e);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🚀 WebSocket server running on ws://localhost:${PORT}`);
});