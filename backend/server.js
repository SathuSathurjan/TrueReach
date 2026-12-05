require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const Reservation = require('./models/Reservation');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes (we'll add more as we build them)
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/profile', require('./routes/profileRoutes'));
app.use('/api/cities', require('./routes/cityRoutes'));
app.use('/api/boards', require('./routes/boardRoutes'));
app.use('/api/timeslots', require('./routes/timeslotRoutes'));
app.use('/api/reservations', require('./routes/reservationRoutes'));
app.use('/api/impressions', require('./routes/impressionRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use("/api/public", require("./routes/publicRoutes"));

// Test route
app.get('/', (req, res) => {
  res.send('TrueReach API is running');
});

let latestCounts = {
  camera_id: 'entrance-1',
  counts: { people: 0, vehicles: 0 },
  timestamp: null,
};

const countClients = new Set();

function broadcastCounts() {
  const message = `data: ${JSON.stringify(latestCounts)}\n\n`;

  for (const client of countClients) {
    client.write(message);
  }
}

app.post('/api/counts', async (req, res) => {
  const payload = req.body || {};
  const people = Number(payload.people_count ?? payload.counts?.people ?? 0);
  const vehicles = Number(payload.vehicle_count ?? payload.counts?.vehicles ?? 0);
  const reservationId = payload.reservation_id;
  let reservation = null;

  if (reservationId) {
    reservation = await Reservation.findById(reservationId)
      .populate('board', 'name location')
      .populate('timeslot', 'startTime endTime')
      .populate('advertiser', 'name companyName');
  }

  latestCounts = {
    camera_id: payload.camera_id || payload.board_id || reservation?.board?._id?.toString() || 'entrance-1',
    board_id: payload.board_id || reservation?.board?._id?.toString() || null,
    board: reservation?.board
      ? { name: reservation.board.name, location: reservation.board.location }
      : null,
    reservation_id: reservationId || reservation?._id?.toString() || null,
    timeslot: reservation?.timeslot
      ? { startTime: reservation.timeslot.startTime, endTime: reservation.timeslot.endTime }
      : null,
    advertiser: reservation?.advertiser
      ? (reservation.advertiser.companyName || reservation.advertiser.name)
      : null,
    adCreativeUrl: reservation?.adCreativeUrl || payload.adCreativeUrl || null,
    counts: {
      people: Number.isFinite(people) ? people : 0,
      vehicles: Number.isFinite(vehicles) ? vehicles : 0,
    },
    timestamp: payload.timestamp || new Date().toISOString(),
  };
  broadcastCounts();
  res.json({ ok: true });
});

app.get('/api/counts/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  countClients.add(res);
  res.write(`data: ${JSON.stringify(latestCounts)}\n\n`);

  req.on('close', () => {
    countClients.delete(res);
  });
});

// Connect to MongoDB then start server
const PORT = process.env.PORT || 5000;

if (!process.env.MONGO_URI) {
  console.error('MONGO_URI is not set. Copy backend/.env.example to backend/.env and configure it.');
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy backend/.env.example to backend/.env and configure it.');
  process.exit(1);
}

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });

// 404 handler for unknown API routes
app.use('/api', (req, res) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Central error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: err.message || 'Internal server error' });
});
