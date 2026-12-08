import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import FeaturedPackages from "../components/FeaturedPackages";
import {
  DEFAULT_HERO_IMAGE_URL,
  getCachedSiteSettings,
  getSiteSettings,
} from "../services/settings";

const PRELOAD_TIMEOUT_MS = 4000;

function preloadImage(url) {
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;

    const settle = (result) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };

    const timeout = setTimeout(
      () => settle("timeout"),
      PRELOAD_TIMEOUT_MS
    );

    image.onload = () => settle("loaded");
    image.onerror = () => settle("error");
    image.src = url;
  });
}

function Home() {
  const [heroImageUrl, setHeroImageUrl] = useState(
    () => getCachedSiteSettings()?.heroImageUrl || null
  );

  useEffect(() => {
    let cancelled = false;

    async function loadHeroImage() {
      try {
        const settings = await getSiteSettings();
        const url =
          settings?.heroImageUrl ||
          DEFAULT_HERO_IMAGE_URL;
        const preload = await preloadImage(url);

        if (cancelled) {
          return;
        }

        if (
          preload === "error" &&
          url !== DEFAULT_HERO_IMAGE_URL
        ) {
          setHeroImageUrl(DEFAULT_HERO_IMAGE_URL);
        } else {
          setHeroImageUrl(url);
        }
      } catch (error) {
        console.error(
          "Failed to load hero image:",
          error
        );

        if (
          cancelled ||
          getCachedSiteSettings()?.heroImageUrl
        ) {
          return;
        }

        const preload = await preloadImage(
          DEFAULT_HERO_IMAGE_URL
        );

        if (
          !cancelled &&
          preload !== "error"
        ) {
          setHeroImageUrl(DEFAULT_HERO_IMAGE_URL);
        }
      }
    }

    loadHeroImage();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="home">
      {/* ─────────────────────────────────────
          HERO
      ───────────────────────────────────── */}

      <section className="hero">
        <div className="hero__background">
          {heroImageUrl && (
            <img
              src={heroImageUrl}
              alt="Hubsafari destination landscape"
              onError={() =>
                setHeroImageUrl(
                  DEFAULT_HERO_IMAGE_URL
                )
              }
            />
          )}
        </div>

        <div className="hero__overlay" />

        <div className="hero__content container">
          <div className="hero__copy">
            <p className="eyebrow">
              Discover deeper journeys
            </p>

            <h1 className="display-xl">
              Go somewhere
              <br />
              that changes you.
            </h1>

            <p className="hero__description">
              Discover extraordinary places, carefully crafted
              journeys, and experiences worth remembering.
            </p>

            <div className="hero__actions">
              <Link
                to="/explore"
                className="btn btn-primary"
              >
                Explore journeys
                <span aria-hidden="true">→</span>
              </Link>

              <Link
                to="/custom-trip"
                className="btn btn-secondary"
              >
                Plan a custom trip
              </Link>
            </div>
          </div>

          <div className="hero__meta">
            <span>01</span>

            <div className="hero__line">
              <span />
            </div>

            <span>KASHMIR</span>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────
          FEATURED PACKAGES
      ───────────────────────────────────── */}

      <FeaturedPackages />

      {/* ─────────────────────────────────────
          TRAVEL PHILOSOPHY
      ───────────────────────────────────── */}

      <section className="section intro">
        <div className="content-width intro__inner">
          <div>
            <p className="eyebrow">
              Travel differently
            </p>

            <h2 className="display-md">
              Not just places.
              <br />
              Stories waiting to happen.
            </h2>
          </div>

          <p className="intro__text text-soft">
            From mountain escapes to quiet coastal retreats,
            Hubsafari helps you discover journeys designed
            around the way you actually want to travel.
          </p>
        </div>
      </section>

      {/* ─────────────────────────────────────
          CUSTOM TRIP
      ───────────────────────────────────── */}

      <section className="custom-cta">
        <div className="custom-cta__content content-width">
          <p className="eyebrow">
            Your journey. Your way.
          </p>

          <h2 className="display-lg">
            Don't find your trip.
            <br />
            Create it.
          </h2>

          <p>
            Tell us where you want to go, how you want to
            travel, and what matters to you. We'll help shape
            the journey.
          </p>

          <Link
            to="/custom-trip"
            className="btn btn-primary"
          >
            Build my journey
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}

export default Home;
