require("dotenv").config();

const mongoose = require("mongoose");

const Destination = require("../models/Destination");
const TourPackage = require("../models/TourPackage");
const Departure = require("../models/Departure");

/*
 * --------------------------------------------------
 * Sample destinations
 * Image URLs verified working (HTTP 200).
 * --------------------------------------------------
 */

const sampleDestinations = [
  {
    name: "Kashmir",
    country: "India",
    description:
      "Lakes, valleys, alpine landscapes, and quiet mountain escapes.",
    imageUrl:
      "https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1600&q=85",
    highlights: [
      "Dal Lake",
      "Gulmarg",
      "Pahalgam",
      "Sonamarg",
      "Srinagar",
    ],
  },
  {
    name: "Ladakh",
    country: "India",
    description:
      "High-altitude roads, dramatic mountains, monasteries, and endless horizons.",
    imageUrl:
      "https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=1600&q=85",
    highlights: [
      "Leh",
      "Nubra Valley",
      "Pangong Lake",
      "Khardung La",
      "Thiksey Monastery",
    ],
  },
  {
    name: "Kerala",
    country: "India",
    description:
      "Backwaters, forests, coastal villages, and a slower way of travelling.",
    imageUrl:
      "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1600&q=85",
    highlights: [
      "Alleppey",
      "Munnar",
      "Wayanad",
      "Kovalam",
      "Thekkady",
    ],
  },
];

/*
 * --------------------------------------------------
 * Sample packages (one per sample destination)
 * --------------------------------------------------
 */

const samplePackages = [
  {
    destinationName: "Kashmir",
    title: "Kashmir Valley Escape",
    description:
      "A scenic journey through Srinagar, Gulmarg, Pahalgam, and the peaceful valleys of Kashmir.",
    duration: {
      days: 6,
      nights: 5,
    },
    pricePerPerson: 28999,
    groupLimit: {
      hasLimit: true,
      maxGroupSize: 12,
    },
    accommodation: {
      included: true,
      name: "Handpicked Hotels & Houseboat",
      description:
        "Comfortable stays in well-located hotels with one traditional Dal Lake houseboat experience.",
    },
    meals: {
      breakfast: true,
      lunch: false,
      dinner: true,
    },
    transportation: {
      included: true,
      description:
        "Private air-conditioned vehicle with an experienced local driver.",
    },
    activities: {
      included: true,
      description:
        "Shikara ride, local sightseeing, mountain excursions, and guided valley experiences.",
    },
    itinerary: [
      {
        day: 1,
        title: "Arrive in Srinagar",
        description:
          "Settle into Srinagar and spend a relaxed evening around Dal Lake.",
        places: ["Srinagar", "Dal Lake"],
        activities: ["Airport transfer", "Shikara ride"],
      },
      {
        day: 2,
        title: "Srinagar & Mughal Gardens",
        description:
          "Explore Srinagar's historic gardens, lakeside landscapes, and local culture.",
        places: [
          "Srinagar",
          "Nishat Garden",
          "Shalimar Garden",
        ],
        activities: ["Sightseeing", "Local exploration"],
      },
      {
        day: 3,
        title: "Gulmarg",
        description:
          "Head into the mountains for a full day among Gulmarg's alpine landscapes.",
        places: ["Gulmarg"],
        activities: [
          "Mountain sightseeing",
          "Gondola experience",
        ],
      },
      {
        day: 4,
        title: "Pahalgam",
        description:
          "Travel through Kashmir's countryside toward the forests and valleys of Pahalgam.",
        places: ["Pahalgam", "Betaab Valley"],
        activities: ["Valley sightseeing", "Nature walk"],
      },
      {
        day: 5,
        title: "Sonamarg",
        description:
          "Discover the dramatic landscapes of Sonamarg before returning to Srinagar.",
        places: ["Sonamarg"],
        activities: [
          "Mountain excursion",
          "Photography",
        ],
      },
      {
        day: 6,
        title: "Departure",
        description:
          "Enjoy a final morning in Srinagar before your departure.",
        places: ["Srinagar"],
        activities: ["Breakfast", "Airport transfer"],
      },
    ],
    inclusions: [
      "Accommodation",
      "Daily breakfast",
      "Selected dinners",
      "Private transportation",
      "Shikara ride",
      "Sightseeing as mentioned in itinerary",
    ],
    exclusions: [
      "Flights",
      "Personal expenses",
      "Travel insurance",
      "Activities not mentioned in the itinerary",
    ],
  },

  {
    destinationName: "Ladakh",
    title: "Ladakh High Road",
    description:
      "A high-altitude adventure through Leh, Nubra Valley, Pangong Lake, and the dramatic landscapes of Ladakh.",
    duration: {
      days: 7,
      nights: 6,
    },
    pricePerPerson: 34999,
    groupLimit: {
      hasLimit: true,
      maxGroupSize: 12,
    },
    accommodation: {
      included: true,
      name: "Mountain Hotels & Camps",
      description:
        "Comfortable mountain hotels in Leh and curated camps during the valley stays.",
    },
    meals: {
      breakfast: true,
      lunch: true,
      dinner: true,
    },
    transportation: {
      included: true,
      description:
        "Private SUV with experienced high-altitude driver.",
    },
    activities: {
      included: true,
      description:
        "Monastery visits, mountain drives, lake exploration, and guided sightseeing.",
    },
    itinerary: [
      {
        day: 1,
        title: "Arrive in Leh",
        description:
          "Arrive in Leh and spend the day resting and acclimatizing.",
        places: ["Leh"],
        activities: ["Airport transfer", "Acclimatization"],
      },
      {
        day: 2,
        title: "Leh Exploration",
        description:
          "Explore Leh's historic streets, palace, and surrounding monasteries.",
        places: ["Leh", "Leh Palace", "Thiksey"],
        activities: ["Sightseeing", "Monastery visit"],
      },
      {
        day: 3,
        title: "Leh to Nubra",
        description:
          "Cross the dramatic Khardung La route toward the desert landscapes of Nubra.",
        places: ["Khardung La", "Nubra Valley"],
        activities: ["Mountain drive", "Valley exploration"],
      },
      {
        day: 4,
        title: "Nubra Valley",
        description:
          "Discover the villages, monasteries, and unusual landscapes of Nubra.",
        places: ["Diskit", "Hunder", "Nubra Valley"],
        activities: ["Monastery visit", "Village exploration"],
      },
      {
        day: 5,
        title: "Nubra to Pangong",
        description:
          "Continue toward the extraordinary blue waters of Pangong Lake.",
        places: ["Nubra Valley", "Pangong Lake"],
        activities: ["Scenic drive", "Lake exploration"],
      },
      {
        day: 6,
        title: "Pangong to Leh",
        description:
          "Enjoy a final morning beside Pangong before returning to Leh.",
        places: ["Pangong Lake", "Leh"],
        activities: ["Photography", "Scenic drive"],
      },
      {
        day: 7,
        title: "Departure",
        description:
          "Transfer to Leh airport for your journey home.",
        places: ["Leh"],
        activities: ["Airport transfer"],
      },
    ],
    inclusions: [
      "Accommodation",
      "All meals",
      "Private SUV",
      "Driver",
      "Sightseeing",
      "Inner-line permits",
    ],
    exclusions: [
      "Flights",
      "Travel insurance",
      "Personal expenses",
      "Emergency evacuation",
    ],
  },

  {
    destinationName: "Kerala",
    title: "Kerala Backwater Escape",
    description:
      "A relaxed journey through Kerala's backwaters, tea country, forests, and tropical coastline.",
    duration: {
      days: 6,
      nights: 5,
    },
    pricePerPerson: 25999,
    groupLimit: {
      hasLimit: true,
      maxGroupSize: 12,
    },
    accommodation: {
      included: true,
      name: "Boutique Hotels & Houseboat",
      description:
        "Comfortable boutique stays with a private overnight houseboat experience.",
    },
    meals: {
      breakfast: true,
      lunch: false,
      dinner: true,
    },
    transportation: {
      included: true,
      description:
        "Private air-conditioned vehicle for transfers and sightseeing.",
    },
    activities: {
      included: true,
      description:
        "Houseboat cruise, tea estate visit, waterfall excursion, and local sightseeing.",
    },
    itinerary: [
      {
        day: 1,
        title: "Arrive in Kochi",
        description:
          "Begin your Kerala journey in historic Kochi.",
        places: ["Kochi", "Fort Kochi"],
        activities: ["Walking tour", "Local exploration"],
      },
      {
        day: 2,
        title: "Kochi to Munnar",
        description:
          "Travel inland through lush landscapes toward the tea-covered hills of Munnar.",
        places: ["Kochi", "Munnar"],
        activities: ["Scenic drive", "Tea estate visit"],
      },
      {
        day: 3,
        title: "Munnar Hills",
        description:
          "Explore Munnar's tea plantations, viewpoints, and mountain landscapes.",
        places: ["Munnar"],
        activities: ["Tea plantation visit", "Nature walk"],
      },
      {
        day: 4,
        title: "Munnar to Alleppey",
        description:
          "Descend toward Kerala's famous backwaters.",
        places: ["Munnar", "Alleppey"],
        activities: ["Scenic drive", "Houseboat check-in"],
      },
      {
        day: 5,
        title: "Backwater Cruise",
        description:
          "Slow down aboard a traditional Kerala houseboat.",
        places: ["Alleppey Backwaters"],
        activities: ["Houseboat cruise", "Village viewing"],
      },
      {
        day: 6,
        title: "Departure",
        description:
          "Transfer onward after breakfast.",
        places: ["Alleppey"],
        activities: ["Breakfast", "Transfer"],
      },
    ],
    inclusions: [
      "Accommodation",
      "Daily breakfast",
      "Selected dinners",
      "Private transportation",
      "Houseboat cruise",
      "Sightseeing",
    ],
    exclusions: [
      "Flights",
      "Lunches",
      "Personal expenses",
      "Travel insurance",
    ],
  },
];

/*
 * --------------------------------------------------
 * Departures: three per package
 * --------------------------------------------------
 */

const departureTemplates = [
  {
    daysFromNow: 30,
    capacity: 8,
    notes: "Early season sample departure.",
  },
  {
    daysFromNow: 60,
    capacity: 10,
    notes: "Peak season sample departure.",
  },
  {
    daysFromNow: 90,
    capacity: 12,
    notes: "Late season sample departure.",
  },
];

async function seedSampleData() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB Connected");

    // --------------------------------------------------
    // Destinations: upsert by name (never deletes)
    // --------------------------------------------------

    const destinationMap = new Map();

    for (const destinationData of sampleDestinations) {
      const destination =
        await Destination.findOneAndUpdate(
          { name: destinationData.name },
          { $set: destinationData },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
          }
        );

      destinationMap.set(
        destination.name,
        destination
      );

      console.log(
        `✓ Destination: ${destination.name} (${destination._id})`
      );
    }

    // --------------------------------------------------
    // Packages: upsert by title, image = destination image
    // --------------------------------------------------

    const seededPackages = [];

    for (const packageData of samplePackages) {
      const destination = destinationMap.get(
        packageData.destinationName
      );

      if (!destination) {
        throw new Error(
          `Sample destination not found: ${packageData.destinationName}`
        );
      }

      const { destinationName, ...packageFields } =
        packageData;

      const tourPackage =
        await TourPackage.findOneAndUpdate(
          { title: packageFields.title },
          {
            $set: {
              ...packageFields,
              destination: destination._id,
              imageUrl: destination.imageUrl,
              status: "active",
            },
          },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
          }
        );

      seededPackages.push(tourPackage);

      console.log(
        `✓ Package: ${tourPackage.title} → ${destination.name} (${tourPackage._id})`
      );
    }

    // --------------------------------------------------
    // Departures: 3 per package
    // Only replaces future, unbooked departures for
    // the sample packages so real bookings stay safe.
    // --------------------------------------------------

    let createdDepartures = [];

    for (const tourPackage of seededPackages) {
      await Departure.deleteMany({
        tourPackage: tourPackage._id,
        departureDate: { $gt: new Date() },
        bookedSeats: 0,
      });

      const departures = departureTemplates.map(
        (template) => {
          const departureDate = new Date();
          departureDate.setDate(
            departureDate.getDate() +
              template.daysFromNow
          );
          departureDate.setHours(9, 0, 0, 0);

          return {
            tourPackage: tourPackage._id,
            departureDate,
            capacity: template.capacity,
            bookedSeats: 0,
            status: "open",
            notes: template.notes,
          };
        }
      );

      const inserted = await Departure.insertMany(
        departures
      );

      createdDepartures =
        createdDepartures.concat(inserted);

      console.log(
        `✓ Departures: ${inserted.length} for ${tourPackage.title}`
      );
    }

    console.log(
      `Sample data seeded: ${destinationMap.size} destinations, ${seededPackages.length} packages, ${createdDepartures.length} departures.`
    );

    await mongoose.disconnect();

    console.log("MongoDB Disconnected");
    process.exit(0);
  } catch (error) {
    console.error(
      "Sample data seeding failed:",
      error
    );

    await mongoose.disconnect().catch(() => {});

    process.exit(1);
  }
}

seedSampleData();
