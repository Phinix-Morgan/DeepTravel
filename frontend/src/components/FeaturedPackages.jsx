import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getTourPackages } from "../services/packages";

const MAX_CARDS = 3;

function FeaturedPackages() {
  const [featuredPackages, setFeaturedPackages] =
    useState([]);

  useEffect(() => {
    let isActive = true;

    const load = async () => {
      try {
        let data = [];

        try {
          data = await getTourPackages({
            status: "active",
            featured: true,
          });
        } catch (featuredError) {
          console.warn(
            "Failed to load featured packages, using active packages instead:",
            featuredError
          );

          data = [];
        }

        if (
          !Array.isArray(data) ||
          data.length === 0
        ) {
          data = await getTourPackages({
            status: "active",
          });
        }

        if (!isActive) {
          return;
        }

        setFeaturedPackages(
          (Array.isArray(data) ? data : []).slice(
            0,
            MAX_CARDS
          )
        );
      } catch (error) {
        console.warn(
          "Failed to load featured packages:",
          error
        );
      }
    };

    load();

    return () => {
      isActive = false;
    };
  }, []);

  if (featuredPackages.length === 0) {
    return null;
  }

  return (
    <section className="featured-destinations section">
      <div className="container">
        <div className="featured-destinations__heading">
          <div>
            <p className="eyebrow">Available now</p>

            <h2 className="display-md">
              Journeys ready
              <br />
              to book.
            </h2>
          </div>

          <Link
            to="/explore"
            className="featured-destinations__view-all"
          >
            Explore all destinations
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="featured-destinations__grid">
          {featuredPackages.map(
            (tourPackage, index) => {
              const destination =
                tourPackage.destination || {};
              const fallbackImage =
                destination.imageUrl;
              const duration =
                tourPackage.duration || {};
              const price =
                tourPackage.pricePerPerson;

              return (
                <Link
                  key={tourPackage._id}
                  to={`/packages/${tourPackage._id}`}
                  className={`destination-card ${
                    index === 0
                      ? "destination-card--featured"
                      : ""
                  }`}
                >
                  <div className="destination-card__image">
                    <img
                      src={
                        tourPackage.imageUrl ||
                        fallbackImage
                      }
                      alt={`${tourPackage.title}${
                        destination.name
                          ? `, ${destination.name}`
                          : ""
                      }`}
                      loading="lazy"
                      onError={(event) => {
                        if (
                          fallbackImage &&
                          event.currentTarget
                            .src !==
                            fallbackImage
                        ) {
                          event.currentTarget.src =
                            fallbackImage;
                        } else {
                          event.currentTarget.style.display =
                            "none";
                        }
                      }}
                    />
                  </div>

                  <div className="destination-card__overlay" />

                  <div className="destination-card__content">
                    <div>
                      <h3>{tourPackage.title}</h3>

                      <p>{tourPackage.description}</p>

                      {(duration.days ||
                        price) && (
                        <span className="destination-card__meta">
                          {duration.days &&
                            duration.nights &&
                            `${duration.days}D · ${duration.nights}N`}
                          {duration.days &&
                          price
                            ? " — "
                            : ""}
                          {price &&
                            `from ₹${Number(
                              price
                            ).toLocaleString(
                              "en-IN"
                            )}`}
                        </span>
                      )}
                    </div>

                    <span
                      className="destination-card__arrow"
                      aria-hidden="true"
                    >
                      ↗
                    </span>
                  </div>
                </Link>
              );
            }
          )}
        </div>
      </div>
    </section>
  );
}

export default FeaturedPackages;
