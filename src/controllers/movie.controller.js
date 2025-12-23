const getMovies = (req, res) => {
  res.json([
    { id: 1, name: "Leo", language: "Tamil" },
    { id: 2, name: "Jailer", language: "Tamil" },
    { id: 3, name: "Avatar", language: "English" }
  ]);
};

module.exports = { getMovies };
