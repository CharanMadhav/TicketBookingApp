const express = require("express");
const { getTheatres } = require("../controllers/theatre.controller");

const router = express.Router();

router.get("/", getTheatres);

module.exports = router;
