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
  const [bookingStep, setBookingStep] = useState('selection'); // 'selection' | 'payment' | 'confirmed'
  const [paymentStatus, setPaymentStatus] = useState(null); // 'processing' | 'success' | 'failed'

  const statusRef = useRef();
  const wsRef = useRef(null);
  const pendingPayment = useRef(false); // Tracks if hold was initiated for payment

  // Generate unique user ID per tab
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

  // Connect to WebSocket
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
            // Auto-deselect any seats that become BOOKED
            setSelectedSeats(prev => {
              const newSet = new Set(prev);
              for (let id of prev) {
                if (msg.data[id]?.status === 'BOOKED') {
                  newSet.delete(id);
                }
              }
              return newSet;
            });
            break;
          case 'HOLD_SUCCESS':
            showStatus(`🔒 Held ${msg.data.heldCount} seat${msg.data.heldCount !== 1 ? 's' : ''}.`, 'warning');
            if (pendingPayment.current) {
              setBookingStep('payment');
              pendingPayment.current = false;
            }
            break;
          case 'HOLD_ERROR':
            showStatus(msg.data.message, 'error');
            pendingPayment.current = false;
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

  // Initialize Show ID
  useEffect(() => {
    setShowId(generateUUID());
  }, []);

  // === UI Action Handlers ===

  const selectSeat = (seatId) => {
    if (bookingStep !== 'selection') return; // Prevent selection during payment/confirmation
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
      pendingPayment.current = true;
      wsRef.current.send(JSON.stringify({
        type: 'HOLD_SEATS',
        data: {
          userId: userName, // Note: using userName as customer identifier (for demo)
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

  const processPayment = async () => {
    setPaymentStatus('processing');
    showStatus('💳 Processing payment...', 'info');

    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 1500));

    // Simulate 80% success rate
    const isSuccess = Math.random() > 0.2;

    if (isSuccess) {
      setPaymentStatus('success');
      showStatus('✅ Payment successful! Confirming booking...', 'success');

      // Confirm all currently held seats
      const heldSeats = Object.keys(seats).filter(id => seats[id].status === 'HELD');
      if (heldSeats.length > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'CONFIRM_SEATS',
          data: { seatIds: heldSeats },
        }));
        setBookingStep('confirmed');
      }
    } else {
      setPaymentStatus('failed');
      showStatus('❌ Payment failed. Please try again.', 'error');
    }
  };

  const resetBooking = () => {
    setSelectedSeats(new Set());
    setUserName('');
    setBookingStep('selection');
    setPaymentStatus(null);
    showStatus('✅ Booking confirmed! Ready for new booking.', 'success');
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
            {bookingStep === 'selection' && (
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
            )}

            {bookingStep === 'payment' && (
              <div className="form-grid">
                <div className="form-group">
                  <label>Payment Summary</label>
                  <div className="snapshot">
                    <p><strong>Customer:</strong> {userName}</p>
                    <p><strong>Seats:</strong> {Array.from(selectedSeats).join(', ')}</p>
                    <p><strong>Amount:</strong> ${(Array.from(selectedSeats).length * 15).toFixed(2)} USD</p>
                  </div>
                </div>
              </div>
            )}

            <div className="button-group">
              {bookingStep === 'selection' ? (
                <>
                  <button className="btn hold" onClick={holdSelectedSeats}>
                    🔒 Hold & Proceed to Payment
                  </button>
                  <button className="btn cancel" onClick={cancelSelectedHolds}>
                    ❌ Cancel Holds
                  </button>
                </>
              ) : bookingStep === 'payment' ? (
                <>
                  <button
                    className={`btn ${paymentStatus === 'processing' ? 'disabled' : 'confirm'}`}
                    onClick={processPayment}
                    disabled={paymentStatus === 'processing'}
                  >
                    {paymentStatus === 'processing' ? '⏳ Processing...' : '💳 Pay Now ($15/seat)'}
                  </button>
                  <button
                    className="btn outline"
                    onClick={() => {
                      setBookingStep('selection');
                      setPaymentStatus(null);
                      cancelSelectedHolds();
                    }}
                  >
                    ← Back to Selection
                  </button>
                </>
              ) : bookingStep === 'confirmed' ? (
                <button className="btn primary" onClick={resetBooking}>
                  🎟️ Book Another Show
                </button>
              ) : null}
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
            <h2 className="section-title">
              {bookingStep === 'payment' ? '💳 Payment Details' : '📍 Seat Snapshot'}
            </h2>
            <pre id="seatSnapshot" className="snapshot">
              {bookingStep === 'confirmed'
                ? '🎉 Your booking is confirmed!\nThank you for your purchase.'
                : '🔍 No seat selected.'
              }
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
                  const isSelectable = seat.status !== 'BOOKED' && bookingStep === 'selection';

                  return (
                    <div
                      key={seatId}
                      className={`seat ${seat.status.toLowerCase()} ${isSelected ? 'selected' : ''}`}
                      onClick={isSelectable ? () => selectSeat(seatId) : undefined}
                      style={isSelectable ? {} : { cursor: 'not-allowed' }}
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