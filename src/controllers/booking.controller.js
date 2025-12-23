const bookSeat = (req, res) => {
  const { movie, theatre, seat } = req.body;

  if (!movie || !theatre || !seat) {
    return res.status(400).json({ message: "Missing booking details" });
  }

  res.json({
    message: "🎟️ Seat booked successfully",
    bookingDetails: {
      movie,
      theatre,
      seat
    }
  });
};

module.exports = { bookSeat };
