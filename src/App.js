// src/App.js
import React, { useState, useEffect, useRef } from 'react';
import './App.css';

const generateUUID = () => crypto.randomUUID();

const App = () => {
  const [seats, setSeats] = useState({});
  const [selectedSeats, setSelectedSeats] = useState(new Set());
  const [showId, setShowId] = useState('');
  const [userName, setUserName] = useState('');
  const [status, setStatus] = useState({ message: 'Select seats on the right to begin.', type: 'info' });
  const [userId, setUserId] = useState('');

  const statusRef = useRef();
  const wsRef = useRef(null);

  // Generate unique user ID per tab (simulate different users)
  useEffect(() => {
    const storedId = localStorage.getItem('userId');
    if (!storedId) {
      const newId = generateUUID();
      localStorage.setItem('userId', newId);
      setUserId(newId);
    } else {
      setUserId(storedId);
    }
  }, []);

  // Connect to WebSocket server and receive seat state
  useEffect(() => {
    if (!userId) return;

    const ws = new WebSocket('ws://localhost:3001');
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('✅ Connected to WebSocket server');
      showStatus('🔗 Connected to real-time booking system.', 'info');
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
          case 'INITIAL_STATE':
          case 'SEAT_UPDATE':
            setSeats(msg.data);
            break;
          case 'HOLD_SUCCESS':
            showStatus(`🔒 Held ${msg.data.heldCount} seat${msg.data.heldCount !== 1 ? 's' : ''}.`, 'warning');
            break;
          case 'HOLD_ERROR':
            showStatus(msg.data.message, 'error');
            break;
          default:
            break;
        }
      } catch (e) {
        console.error('Failed to parse WebSocket message:', e);
      }
    };

    ws.onclose = () => {
      console.log('⚠️ WebSocket disconnected');
      showStatus('⚠️ Disconnected from server.', 'error');
    };

    ws.onerror = (err) => {
      console.error('WebSocket error:', err);
      showStatus('❌ WebSocket error. Is server running?', 'error');
    };

    return () => {
      ws.close();
    };
  }, [userId]);

  // Initialize Show ID (for UI only — server manages seats)
  useEffect(() => {
    setShowId(generateUUID());
  }, []);

  // === UI Action Handlers ===

  const selectSeat = (seatId) => {
    setSelectedSeats(prev => {
      const newSet = new Set(prev);
      if (newSet.has(seatId)) {
        newSet.delete(seatId);
      } else {
        newSet.add(seatId);
      }
      updateSnapshot(newSet);
      return newSet;
    });
  };

  const updateSnapshot = (currentSelected) => {
    const list = Array.from(currentSelected);
    const el = document.getElementById('seatSnapshot');
    if (!el) return;

    if (list.length === 0) {
      el.textContent = '🔍 No seat selected.';
      return;
    }

    if (list.length === 1) {
      el.textContent = JSON.stringify(seats[list[0]], null, 2);
    } else {
      const summary = list.map(id => seats[id]);
      el.textContent = JSON.stringify(summary, null, 2);
    }
  };

  const holdSelectedSeats = () => {
    if (!userName.trim()) {
      showStatus('⚠️ Please enter customer name.', 'error');
      return;
    }

    const list = Array.from(selectedSeats);
    if (list.length === 0) {
      showStatus('ℹ️ Select at least one seat to hold.', 'error');
      return;
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'HOLD_SEATS',
        data: {
          userId: userName,
          seatIds: list,
        },
      }));
    } else {
      showStatus('❌ Not connected to server.', 'error');
    }
  };

  const confirmSelectedSeats = () => {
    let list = Array.from(selectedSeats);
    if (list.length === 0) {
      // If no selection, confirm all held seats
      list = Object.keys(seats).filter(id => seats[id].status === 'HELD');
    }

    if (list.length === 0) {
      showStatus('ℹ️ No held seats to confirm.', 'error');
      return;
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'CONFIRM_SEATS',
        data: { seatIds: list },
      }));
    }
  };

  const cancelSelectedHolds = () => {
    let list = Array.from(selectedSeats);
    if (list.length === 0) {
      // If no selection, cancel all held seats
      list = Object.keys(seats).filter(id => seats[id].status === 'HELD');
    }

    if (list.length === 0) {
      showStatus('ℹ️ No active holds to cancel.', 'error');
      return;
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'CANCEL_HOLDS',
        data: { seatIds: list },
      }));
    }
  };

  const showStatus = (message, type) => {
    setStatus({ message, type });
    if (statusRef.current) {
      statusRef.current.className = `status-banner ${type}`;
      statusRef.current.innerHTML = `
        <span class="status-icon">${
          type === 'success' ? '✅' :
          type === 'warning' ? '⚠️' :
          type === 'error' ? '❌' : 'ℹ️'
        }</span>
        <span>${message}</span>
      `;
    }
  };

  // Sort seats: A1, A2, ..., A30
  const sortedSeatIds = Object.keys(seats).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  return (
    <div className="container">
      <header className="app-header">
        <div className="logo">
          <span className="logo-icon">🎟️</span>
          <h1>Book My Show</h1>
        </div>
        <p className="subtitle">Real-time seat booking with 5-minute holds.</p>
      </header>

      <main className="layout">
        <aside className="sidebar">
          <section className="card form-section">
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="showId">Show ID</label>
                <input
                  type="text"
                  id="showId"
                  value={showId}
                  readOnly
                />
              </div>
              <div className="form-group">
                <label htmlFor="userName">Customer Name</label>
                <input
                  type="text"
                  id="userName"
                  placeholder="e.g., Alex Morgan"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                />
              </div>
            </div>

            <div className="button-group">
              <button className="btn hold" onClick={holdSelectedSeats}>
                🔒 Hold Selected Seats
              </button>
              <button className="btn confirm" onClick={confirmSelectedSeats}>
                ✅ Confirm Booking
              </button>
              <button className="btn cancel" onClick={cancelSelectedHolds}>
                ❌ Cancel Holds
              </button>
            </div>
          </section>

          <div
            ref={statusRef}
            className={`status-banner ${status.type}`}
            id="status"
          >
            <span className="status-icon">
              {status.type === 'success' ? '✅' :
               status.type === 'warning' ? '⚠️' :
               status.type === 'error' ? '❌' : 'ℹ️'}
            </span>
            <span>{status.message}</span>
          </div>

          <section className="card snapshot-section">
            <h2 className="section-title">📍 Seat Snapshot</h2>
            <pre id="seatSnapshot" className="snapshot">
              🔍 No seat selected.
            </pre>
          </section>
        </aside>

        <section className="main-content">
          <section className="card seat-panel">
            <div className="section-header">
              <h2 className="section-title">🪑 Seats A1–A30</h2>
              <div className="legend">
                <span><span className="swatch available"></span> Available</span>
                <span><span className="swatch held"></span> Held</span>
                <span><span className="swatch booked"></span> Booked</span>
              </div>
            </div>
            <div className="seat-grid">
              {sortedSeatIds.length > 0 ? (
                sortedSeatIds.map(seatId => {
                  const seat = seats[seatId];
                  const isSelected = selectedSeats.has(seatId);
                  const isSelectable = seat.status !== 'BOOKED';

                  return (
                    <div
                      key={seatId}
                      className={`seat ${seat.status.toLowerCase()} ${isSelected ? 'selected' : ''}`}
                      onClick={isSelectable ? () => selectSeat(seatId) : undefined}
                    >
                      <span className="seat-icon">🪑</span>
                      <span className="seat-number">{seatId}</span>
                      <span className="status-label">{seat.status}</span>
                    </div>
                  );
                })
              ) : (
                <div className="seat-grid-placeholder">Loading seats...</div>
              )}
            </div>
          </section>
        </section>
      </main>

      <footer className="app-footer">
        <p>© 2025 Book My Show — Real-Time Booking System | v1.3</p>
      </footer>
    </div>
  );
};

export default App;