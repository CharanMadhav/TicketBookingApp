const express = require("express");
const { bookSeat } = require("../controllers/booking.controller");

const router = express.Router();

router.post("/", bookSeat);

module.exports = router;
