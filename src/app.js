const express = require("express");
const cors = require("cors");

const movieRoutes = require("./routes/movie.routes");
const theatreRoutes = require("./routes/theatre.routes");
const bookingRoutes = require("./routes/booking.routes");

const app = express();

app.use(cors());
app.use(express.json());

// Root route (important)
app.get("/", (req, res) => {
  res.send("🎬 BookMyShow Backend Running Successfully");
});

// API routes
app.use("/api/movies", movieRoutes);
app.use("/api/theatres", theatreRoutes);
app.use("/api/bookings", bookingRoutes);

module.exports = app;
