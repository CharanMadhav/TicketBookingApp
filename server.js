// server/server.js
const WebSocket = require('ws');
const http = require('http');
const mysql = require('mysql2/promise');

// ===== MySQL Connection =====
const dbConfig = {
  host: 'localhost',
  user: 'root',           // ← change if needed
  password: 'root',           // ← your MySQL password
  database: 'bookmyshow',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

// Create a connection pool
const pool = mysql.createPool(dbConfig);

// ===== HTTP + WebSocket Server =====
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<h1>WebSocket + MySQL Booking Server</h1>');
});

const wss = new WebSocket.Server({ server });

// Utility: Get all seats from DB
async function getAllSeats() {
  const [rows] = await pool.execute('SELECT * FROM seats ORDER BY seat_id');
  const seats = {};
  rows.forEach(row => {
    seats[row.seat_id] = {
      seatId: row.seat_id,
      status: row.status,
      bookedBy: row.booked_by || null,
      holdId: row.hold_id || null,
    };
  });
  return seats;
}

// Utility: Broadcast current seat state to all clients
async function broadcastSeats() {
  try {
    const seats = await getAllSeats();
    const message = JSON.stringify({ type: 'SEAT_UPDATE', data: seats });
    wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  } catch (err) {
    console.error('Broadcast error:', err);
  }
}

// Periodic cleanup: Release expired holds
async function cleanupExpiredHolds() {
  try {
    const now = new Date();
    const [result] = await pool.execute(
      `UPDATE seats 
       SET status = 'AVAILABLE', booked_by = NULL, hold_id = NULL, hold_expires_at = NULL 
       WHERE status = 'HELD' AND hold_expires_at <= ?`,
      [now]
    );
    if (result.affectedRows > 0) {
      console.log(`Released ${result.affectedRows} expired seat(s)`);
      await broadcastSeats();
    }
  } catch (err) {
    console.error('Hold cleanup error:', err);
  }
}

// Run cleanup every 30 seconds
setInterval(cleanupExpiredHolds, 30000);

// ===== WebSocket Connection Handler =====
wss.on('connection', async (ws, req) => {
  console.log('🆕 Client connected');

  try {
    // Send initial seat state
    const seats = await getAllSeats();
    ws.send(JSON.stringify({ type: 'INITIAL_STATE', data: seats }));
  } catch (err) {
    console.error('Failed to send initial state:', err);
    ws.close();
    return;
  }

  ws.on('message', async (data) => {
    try {
      const msg = JSON.parse(data);

      switch (msg.type) {
        case 'HOLD_SEATS': {
          const { userId, seatIds } = msg.data;
          if (!userId || !Array.isArray(seatIds) || seatIds.length === 0) {
            ws.send(JSON.stringify({ type: 'HOLD_ERROR', data: { message: 'Invalid request.' } }));
            return;
          }

          let heldCount = 0;
          const holdExpiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

          // Hold each available seat
          for (const seatId of seatIds) {
            const [result] = await pool.execute(
              `UPDATE seats 
               SET status = 'HELD', booked_by = ?, hold_id = ?, hold_expires_at = ? 
               WHERE seat_id = ? AND status = 'AVAILABLE'`,
              [userId, `hold_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, holdExpiresAt, seatId]
            );

            if (result.affectedRows > 0) {
              heldCount++;
            }
          }

          if (heldCount > 0) {
            await broadcastSeats();
            ws.send(JSON.stringify({ type: 'HOLD_SUCCESS', data: { heldCount } }));
          } else {
            ws.send(JSON.stringify({ type: 'HOLD_ERROR', data: { message: 'No available seats to hold.' } }));
          }
          break;
        }

        case 'CONFIRM_SEATS': {
          const seatIds = msg.data.seatIds || null;

          if (seatIds && seatIds.length > 0) {
            // Confirm specific seats (must be HELD)
            await pool.execute(
              `UPDATE seats 
               SET status = 'BOOKED', hold_id = NULL, hold_expires_at = NULL 
               WHERE seat_id IN (?) AND status = 'HELD'`,
              [seatIds]
            );
          } else {
            // Confirm all held seats
            await pool.execute(
              `UPDATE seats 
               SET status = 'BOOKED', hold_id = NULL, hold_expires_at = NULL 
               WHERE status = 'HELD'`
            );
          }

          await broadcastSeats();
          break;
        }

        case 'CANCEL_HOLDS': {
          const seatIds = msg.data.seatIds || null;

          if (seatIds && seatIds.length > 0) {
            await pool.execute(
              `UPDATE seats 
               SET status = 'AVAILABLE', booked_by = NULL, hold_id = NULL, hold_expires_at = NULL 
               WHERE seat_id IN (?) AND status = 'HELD'`,
              [seatIds]
            );
          } else {
            await pool.execute(
              `UPDATE seats 
               SET status = 'AVAILABLE', booked_by = NULL, hold_id = NULL, hold_expires_at = NULL 
               WHERE status = 'HELD'`
            );
          }

          await broadcastSeats();
          break;
        }

        default:
          console.warn('Unknown message type:', msg.type);
      }
    } catch (err) {
      console.error('Message processing error:', err);
      ws.send(JSON.stringify({ type: 'HOLD_ERROR', data: { message: 'Server error.' } }));
    }
  });

  ws.on('close', () => {
    console.log('🔚 Client disconnected');
  });
});

// ===== Start Server =====
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`✅ WebSocket server running on ws://localhost:${PORT}`);
  console.log(`💾 Connected to MySQL database: bookmyshow`);
});