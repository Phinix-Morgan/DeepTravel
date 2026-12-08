const express = require("express");

const {
  getSettings,
} = require("../controllers/siteSettingsController");

const router = express.Router();

// --------------------------------------------------
// Public Site Settings Routes
// --------------------------------------------------

// Get public site settings
router.get("/", getSettings);

module.exports = router;
