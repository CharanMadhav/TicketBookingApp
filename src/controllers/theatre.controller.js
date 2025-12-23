const getTheatres = (req, res) => {
  res.json([
    { id: 1, name: "PVR Cinemas", location: "Chennai" },
    { id: 2, name: "INOX", location: "Coimbatore" }
  ]);
};

module.exports = { getTheatres };
