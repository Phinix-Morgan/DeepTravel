const SiteSetting = require("../models/SiteSetting");

const SETTINGS_KEY = "site";

const DEFAULT_HERO_IMAGE_URL =
  "/images/home-hero.jpg";

function isValidImageSource(value) {
  if (/^\/(?!\/)[^\s\\]+$/.test(value)) {
    return true;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "http:" ||
      url.protocol === "https:"
    );
  } catch {
    return false;
  }
}

async function getSettings(req, res) {
  try {
    const settings =
      await SiteSetting.findOne({
        key: SETTINGS_KEY,
      }).lean();

    return res.status(200).json({
      heroImageUrl:
        settings?.heroImageUrl ||
        DEFAULT_HERO_IMAGE_URL,
    });
  } catch (error) {
    console.error(
      "Get site settings error:",
      error
    );

    return res.status(500).json({
      message:
        "Unable to retrieve site settings.",
    });
  }
}

async function getAdminSettings(req, res) {
  try {
    const settings =
      await SiteSetting.findOne({
        key: SETTINGS_KEY,
      }).lean();

    return res.status(200).json({
      settings: {
        heroImageUrl:
          settings?.heroImageUrl || "",
      },
      defaultHeroImageUrl:
        DEFAULT_HERO_IMAGE_URL,
    });
  } catch (error) {
    console.error(
      "Get admin site settings error:",
      error
    );

    return res.status(500).json({
      message:
        "Unable to retrieve site settings.",
    });
  }
}

async function updateSettings(req, res) {
  try {
    if (
      !Object.prototype.hasOwnProperty.call(
        req.body || {},
        "heroImageUrl"
      )
    ) {
      return res.status(400).json({
        message: "heroImageUrl is required.",
      });
    }

    const heroImageUrl = String(
      req.body.heroImageUrl ?? ""
    ).trim();

    if (heroImageUrl.length > 2048) {
      return res.status(400).json({
        message:
          "Hero image URL is too long.",
      });
    }

    if (
      heroImageUrl &&
      !isValidImageSource(heroImageUrl)
    ) {
      return res.status(400).json({
        message:
          "Hero image URL must be a valid http or https URL or a path starting with /.",
      });
    }

    const settings = await SiteSetting.findOneAndUpdate(
      { key: SETTINGS_KEY },
      { $set: { heroImageUrl } },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    ).lean();

    return res.status(200).json({
      message:
        "Site settings updated successfully.",
      settings: {
        heroImageUrl: settings.heroImageUrl,
      },
      defaultHeroImageUrl:
        DEFAULT_HERO_IMAGE_URL,
    });
  } catch (error) {
    console.error(
      "Update site settings error:",
      error
    );

    return res.status(500).json({
      message:
        "Unable to update site settings.",
    });
  }
}

module.exports = {
  getSettings,
  getAdminSettings,
  updateSettings,
};
