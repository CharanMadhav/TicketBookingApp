const express = require("express");
const { getMovies } = require("../controllers/movie.controller");

const router = express.Router();

router.get("/", getMovies);

module.exports = router;
