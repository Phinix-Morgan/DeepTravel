const mongoose = require("mongoose");

const siteSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "site",
    },

    heroImageUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "SiteSetting",
  siteSettingSchema
);
