require("dotenv").config();

const mongoose = require("mongoose");

const Destination = require("../models/Destination");
const TourPackage = require("../models/TourPackage");
const Departure = require("../models/Departure");

/*
 * --------------------------------------------------
 * Image URLs: Wikimedia Commons photos of the REAL
 * places. Every URL verifies live (HTTP 200, image/*)
 * before anything is written to the database.
 * --------------------------------------------------
 */

const PACK_IMAGES = {
  goa: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Sunloungers_at_Palolem_beach.jpg/1920px-Sunloungers_at_Palolem_beach.jpg",
  himachal: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f5/Kee_monastery_Spiti_Valley_%28edited%29.jpg/1920px-Kee_monastery_Spiti_Valley_%28edited%29.jpg",
  meghalaya: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/NohKaLikai_Falls_V2_Wiki.jpg/1920px-NohKaLikai_Falls_V2_Wiki.jpg",
  rajasthan: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg/1920px-East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg",
  rishikesh: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b6/Rishikesh%2C_Lakshman_Jhula.jpg/1920px-Rishikesh%2C_Lakshman_Jhula.jpg",
  kashmir_gulmarg: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/Gulmarg_Gondola%2C_Cable_Car.JPG/1920px-Gulmarg_Gondola%2C_Cable_Car.JPG",
  kashmir_houseboat: "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Empty_shikara_on_Dal_Lake%2C_Srinagar%2C_India_2013-08-23_%28flickr_9967093983%29.jpg/1920px-Empty_shikara_on_Dal_Lake%2C_Srinagar%2C_India_2013-08-23_%28flickr_9967093983%29.jpg",
  kerala_munnar: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/Munnar_-_Tea_Plantations.jpg/1920px-Munnar_-_Tea_Plantations.jpg",
  kerala_kochi: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f2/Chinese_Fishing_Nets_-_3.jpg/1920px-Chinese_Fishing_Nets_-_3.jpg",
  ladakh_pangong: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8b/Pangong_Tso_2.jpg/1920px-Pangong_Tso_2.jpg",
  ladakh_nubra: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3f/Diskit_Gompa_Nubra_valley_India.jpg/1920px-Diskit_Gompa_Nubra_valley_India.jpg",
  goa_palolem2: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/GOA_Sunset_Beach_-_panoramio_%281%29.jpg/1920px-GOA_Sunset_Beach_-_panoramio_%281%29.jpg",
  goa_fontainhas: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/db/Road_along_Vasco-da-gama_residence_in_Fontainhas%2C_Panaji.jpg/1920px-Road_along_Vasco-da-gama_residence_in_Fontainhas%2C_Panaji.jpg",
  goa_dudhsagar: "https://upload.wikimedia.org/wikipedia/commons/f/f6/Dudhsagar_falls_Entry_gate_Goa.jpg",
  hp_kullu: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/57/Beas_Valley_-_Palchan_-_Kullu_2014-05-10_%28edit%29.jpg/1920px-Beas_Valley_-_Palchan_-_Kullu_2014-05-10_%28edit%29.jpg",
  hp_manali: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/28/Hadimba_Devi_Temple_Manali.jpg/1920px-Hadimba_Devi_Temple_Manali.jpg",
  hp_kinnaur: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ad/Baspa_Valley_at_Sangla%2C_Himachal_Pradesh%2C_India.jpg/1920px-Baspa_Valley_at_Sangla%2C_Himachal_Pradesh%2C_India.jpg",
  mgh_rootbridge: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/Living_root_bridge%2C_Maghalaya%2C_India1.jpg/1920px-Living_root_bridge%2C_Maghalaya%2C_India1.jpg",
  mgh_dawki: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d0/Dawki_Lake%2C_Meghalaya%2C_India.jpg/1920px-Dawki_Lake%2C_Meghalaya%2C_India.jpg",
  mgh_7sisters: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ac/Kynrem_Falls_in_monsoon.jpg/1920px-Kynrem_Falls_in_monsoon.jpg",
  raj_amber: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/Jaipur_03-2016_02_Amber_Fort.jpg/1920px-Jaipur_03-2016_02_Amber_Fort.jpg",
  raj_udaipur: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/City_Palace_Udaipur_Rajasthan_India.JPG/1920px-City_Palace_Udaipur_Rajasthan_India.JPG",
  raj_jaisalmer: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/35/Morning_tea_at_Sam_Sand_Dunes_in_the_Thar_desert.jpg/1920px-Morning_tea_at_Sam_Sand_Dunes_in_the_Thar_desert.jpg",
  rsh_rafting: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a3/Ganga_at_Kaudiayala.jpg/1920px-Ganga_at_Kaudiayala.jpg",
  rsh_ghat: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/39/Ganga_Arti_At_Triveni_Ghat_In_Rishikesh.jpg/1920px-Ganga_Arti_At_Triveni_Ghat_In_Rishikesh.jpg",
  rsh_valley: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/50/Valley_of_flowers_national_park%2C_Uttarakhand%2C_India_03_%28edit%29.jpg/1920px-Valley_of_flowers_national_park%2C_Uttarakhand%2C_India_03_%28edit%29.jpg",
};

const sampleDestinations = [
  {
    name: "Goa",
    country: "India",
    description:
      "Slow palm-lined beaches, heritage lanes, rivers, and the easy rhythm of India's west coast.",
    imageUrl: PACK_IMAGES.goa,
    highlights: [
      "Palolem",
      "Fontainhas",
      "Dudhsagar",
      "Cabo de Rama",
      "Old Goa",
    ],
  },
  {
    name: "Himachal Pradesh",
    country: "India",
    description:
      "Pine valleys, monastery deserts, apple orchards, and slow Himalayan mornings.",
    imageUrl: PACK_IMAGES.himachal,
    highlights: [
      "Manali",
      "Kullu",
      "Spiti",
      "Kinnaur",
      "Sangla",
    ],
  },
  {
    name: "Meghalaya",
    country: "India",
    description:
      "Rain-soaked hills, crystal rivers, living root bridges, and some of India's wildest green landscapes.",
    imageUrl: PACK_IMAGES.meghalaya,
    highlights: [
      "Cherrapunji",
      "Dawki",
      "Nongriat",
      "Mawlynnong",
      "Shillong",
    ],
  },
  {
    name: "Rajasthan",
    country: "India",
    description:
      "Pink city lanes, lake palaces, desert dunes, and fortresses glowing in golden evening light.",
    imageUrl: PACK_IMAGES.rajasthan,
    highlights: [
      "Jaipur",
      "Udaipur",
      "Jaisalmer",
      "Amber Fort",
      "Hawa Mahal",
    ],
  },
  {
    name: "Rishikesh",
    country: "India",
    description:
      "Ganga ghats, morning yoga, whitewater days, and temple mornings beneath Himalayan hills.",
    imageUrl: PACK_IMAGES.rishikesh,
    highlights: [
      "Triveni Ghat",
      "Lakshman Jhula",
      "Kaudiyala",
      "Kunjapuri",
      "Ganga Aarti",
    ],
  },
];

const samplePackages = [
  {
    destinationName: "Kashmir",
    imageKey: "kashmir_gulmarg",
    title: "Gulmarg Gondola & Snow Trails",
    description:
      "A crisp mountain break built around the Gulmarg gondola, snowy alpine trails, and an evening shikara on Dal Lake.",
    duration: { days: 5, nights: 4 },
    pricePerPerson: 24999,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: {
      included: true,
      name: "Srinagar Hotel & Gulmarg Resort",
      description:
        "Comfortable city nights in Srinagar and warm mountain-near stays in Gulmarg.",
    },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: {
      included: true,
      description: "Private vehicle with local mountain driver throughout.",
    },
    activities: {
      included: true,
      description: "Gondola ride, snow trail walks, and a sunset shikara ride.",
    },
    days: [
      { t: "Arrive in Srinagar", d: "Meet your driver and travel up the pine ridges toward Gulmarg, settling in among the snow peaks.", p: ["Srinagar", "Gulmarg"], a: ["Airport pickup", "Scenic mountain drive"] },
      { t: "Gulmarg Gondola", d: "Ride the famous cable car toward Apharwat and walk the open snowfields with wide Himalayan views.", p: ["Apharwat Peak", "Gulmarg"], a: ["Gondola ride", "Snow viewpoint walk"] },
      { t: "Kongdoori Snow Trails", d: "Continue along the mountain terraces and easy snow trails at your own pace.", p: ["Kongdoori"], a: ["Snow trail walk", "Photography"] },
      { t: "Return to Srinagar", d: "Descend to the valley for a relaxed evening aboard a traditional shikara on Dal Lake.", p: ["Srinagar", "Dal Lake"], a: ["Shikara ride", "Lakeside evening"] },
      { t: "Departure", d: "Enjoy breakfast beside the lake before your onward transfer.", p: ["Srinagar"], a: ["Breakfast", "Airport transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Gondola ride", "Shikara ride"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Snow gear rental", "Travel insurance"],
  },
  {
    destinationName: "Kashmir",
    imageKey: "kashmir_houseboat",
    title: "Srinagar Houseboat Retreat",
    description:
      "Unhurried days on Dal Lake aboard a cedar houseboat, with Mughal gardens, old lanes, and slow golden evenings.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 18999,
    groupLimit: { hasLimit: true, maxGroupSize: 10 },
    accommodation: {
      included: true,
      name: "Heritage Dal Lake Houseboat",
      description: "A traditional carved-wood houseboat moored on the calm edges of Dal Lake.",
    },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle for sightseeing and transfers." },
    activities: { included: true, description: "Garden visits, old city walk, and unhurried lake time." },
    days: [
      { t: "Arrive in Srinagar", d: "Board your houseboat on Dal Lake and settle in with kahwa and sunset reflections.", p: ["Srinagar", "Dal Lake"], a: ["Houseboat check-in", "Sunset on the lake"] },
      { t: "Mughal Gardens", d: "Visit Nishat and Shalimar gardens before drifting through Srinagar's old lanes.", p: ["Nishat Garden", "Shalimar Garden", "Old Srinagar"], a: ["Garden walk", "Old city exploration"] },
      { t: "A Slow Lake Day", d: "Keep the day gentle: lakeside strolls, floating markets, and quiet water time.", p: ["Hazratbal", "Char Chinar"], a: ["Floating market visit", "Leisure"] },
      { t: "Departure", d: "Enjoy breakfast on deck before your onward journey.", p: ["Srinagar"], a: ["Breakfast", "Airport transfer"] },
    ],
    inclusions: ["Houseboat stay", "Daily breakfast", "Selected dinners", "Private transportation", "Garden visits"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Optional activities", "Travel insurance"],
  },
  {
    destinationName: "Kerala",
    imageKey: "kerala_munnar",
    title: "Munnar Tea Country Trails",
    description:
      "Rolling green tea estates, misty viewpoints, and quiet highland mornings in Kerala's hill country.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 17999,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Hillside Tea Estate Stays", description: "Comfortable boutique stays surrounded by tea gardens and cool hill air." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private air-conditioned vehicle through the hills." },
    activities: { included: true, description: "Tea estate walks, dam and viewpoint visits, and tea tasting." },
    days: [
      { t: "Kochi to Munnar", d: "Wind up the ghat roads past waterfalls and cardamom groves into the tea country.", p: ["Kochi", "Munnar"], a: ["Waterfall stop", "Scenic drive"] },
      { t: "Tea Estates & Lakes", d: "Walk among orderly green rows, visit Mattupetty dam, and pause beside Echo Point.", p: ["Mattupetty Dam", "Echo Point"], a: ["Estate walk", "Lakeside visit"] },
      { t: "Top Station", d: "Climb to Top Station for high overlooks before an easy afternoon in town.", p: ["Top Station", "Munnar town"], a: ["Viewpoint visit", "Tea tasting"] },
      { t: "Departure", d: "Descend back toward Kochi after breakfast.", p: ["Kochi"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Tea tasting"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Adventure activities", "Travel insurance"],
  },
  {
    destinationName: "Kerala",
    imageKey: "kerala_kochi",
    title: "Kochi Forts & Coastline",
    description:
      "A maritime wander through Fort Kochi's spice-era lanes, giant Chinese fishing nets, and heritage streets.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 15999,
    groupLimit: { hasLimit: true, maxGroupSize: 14 },
    accommodation: { included: true, name: "Heritage Fort Kochi Hotel", description: "A characterful colonial-era stay steps from the waterfront." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle with easy city transfers." },
    activities: { included: true, description: "Guided heritage walks and harbour evenings." },
    days: [
      { t: "Arrive in Kochi", d: "Settle into Fort Kochi and wander the sea-facing promenade at dusk.", p: ["Fort Kochi"], a: ["Heritage walk", "Sunset promenade"] },
      { t: "Nets & Palaces", d: "Watch the Chinese fishing nets haul in, then explore the Mattancherry quarter.", p: ["Chinese Fishing Nets", "Mattancherry Palace", "Jew Town"], a: ["Harbour visit", "Palace and antiques stroll"] },
      { t: "Island Heritage", d: "Visit Santa Cruz Basilica and finish the day along Marine Drive.", p: ["Santa Cruz Basilica", "Marine Drive Kochi"], a: ["City sightseeing", "Harbour drive"] },
      { t: "Departure", d: "Say goodbye to the coast after a final waterfront breakfast.", p: ["Kochi"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Heritage walks"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Boat cruises", "Travel insurance"],
  },
  {
    destinationName: "Ladakh",
    imageKey: "ladakh_pangong",
    title: "Pangong Lakeside Camp Escape",
    description:
      "The classic Ladakh combination: a gentle Leh arrival, the dramatic Chang La crossing, and nights beside the blue of Pangong.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 21999,
    groupLimit: { hasLimit: true, maxGroupSize: 10 },
    accommodation: { included: true, name: "Leh Hotel & Pangong Camps", description: "A comfortable Leh base plus waterside camps on Pangong Tso." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private SUV with an experienced high-altitude driver." },
    activities: { included: true, description: "Pass crossings, lakeside walks, and monastery stops." },
    days: [
      { t: "Arrive in Leh", d: "Rest and acclimatize with an easy walk around the old town.", p: ["Leh"], a: ["Acclimatization", "Old town wander"] },
      { t: "Chang La to Pangong", d: "Cross the great pass and watch the striking blue water appear between the ridgelines.", p: ["Chang La", "Pangong Lake"], a: ["High pass drive", "Lakeside arrival"] },
      { t: "Pangong Sunrise", d: "Wake up beside the lake, then return across the range toward Leh.", p: ["Pangong Lake", "Leh"], a: ["Sunrise photography", "Scenic return"] },
      { t: "Departure", d: "Transfer to Leh airport after breakfast.", p: ["Leh"], a: ["Breakfast", "Airport transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Private SUV", "Permits", "Oxygen support"],
    exclusions: ["Flights", "Personal expenses", "Travel insurance", "Emergency evacuation"],
  },
  {
    destinationName: "Ladakh",
    imageKey: "ladakh_nubra",
    title: "Nubra Dunes & Monasteries",
    description:
      "High passes, desert dunes, and thousand-year-old monasteries across the valleys of Nubra.",
    duration: { days: 5, nights: 4 },
    pricePerPerson: 26499,
    groupLimit: { hasLimit: true, maxGroupSize: 10 },
    accommodation: { included: true, name: "Leh Hotel & Nubra Boutique Camps", description: "Warm Leh stays plus a camp base in the Nubra valley." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private SUV with a high-altitude mountain driver." },
    activities: { included: true, description: "Camel ride over the dunes and monastery visits." },
    days: [
      { t: "Arrive in Leh", d: "A slow first day to breathe the altitude and visit the market.", p: ["Leh"], a: ["Acclimatization", "Market visit"] },
      { t: "Khardung La to Hunder", d: "Ride the legendary pass and drop into the desert dunes of Hunder.", p: ["Khardung La", "Hunder"], a: ["Pass crossing", "Camel ride"] },
      { t: "Diskit & Sumur", d: "Visit the great Diskit monastery and drift along quiet village roads.", p: ["Diskit Monastery", "Sumur"], a: ["Monastery visit", "Village walk"] },
      { t: "Back to Leh", d: "Cross back over the pass with relaxed time in Leh by evening.", p: ["Leh"], a: ["Scenic drive", "Leisure"] },
      { t: "Departure", d: "Breakfast and transfer to the airport.", p: ["Leh"], a: ["Breakfast", "Airport transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Private SUV", "Permits", "Camel ride"],
    exclusions: ["Flights", "Personal expenses", "Travel insurance", "Emergency evacuation"],
  },
  {
    destinationName: "Goa",
    imageKey: "goa_palolem2",
    title: "Palolem Shores Slow Escape",
    description:
      "Quiet southern beaches, headland forts, and warm sea evenings around Palolem's curving bay.",
    duration: { days: 5, nights: 4 },
    pricePerPerson: 19499,
    groupLimit: { hasLimit: true, maxGroupSize: 14 },
    accommodation: { included: true, name: "Palolem Beachside Villas", description: "Beachfront stays within walking distance of the sand." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle for the southern coast." },
    activities: { included: true, description: "Beach days, fort viewpoints, kayak afternoons." },
    days: [
      { t: "Arrive in Palolem", d: "Ease straight into the rhythm of the bay with a slow evening on the sand.", p: ["Palolem"], a: ["Beach sunset", "Check-in"] },
      { t: "Cabo de Rama", d: "Drive the headland road to the old fort watching over the Arabian Sea.", p: ["Cabo de Rama Fort"], a: ["Fort viewpoint", "Coastal drive"] },
      { t: "Agonda Day", d: "A quieter neighbouring beach for hammocks, sea shells, and open afternoons.", p: ["Agonda Beach"], a: ["Beach day", "Leisure"] },
      { t: "Butterfly Beach by boat", d: "Take a morning boat across to the secluded cove, swim, and return for the sunset.", p: ["Butterfly Beach", "Palolem"], a: ["Boat trip", "Swimming"] },
      { t: "Departure", d: "Final unhurried breakfast before your transfer.", p: ["Palolem"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Boat trip"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Water sports", "Travel insurance"],
  },
  {
    destinationName: "Goa",
    imageKey: "goa_fontainhas",
    title: "Fontainhas Heritage Wander",
    description:
      "Terracotta roofs, Portuguese-era facades, riverside cafés, and the painterly Latin quarter of Panaji.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 14999,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Panaji Heritage Boutique", description: "A restored heritage stay in the old quarter of Panaji." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle with relaxed city transfers." },
    activities: { included: true, description: "Guided Latin quarter walks and riverside evenings." },
    days: [
      { t: "Arrive in Panaji", d: "Settle into the riverside capital and enjoy a first evening along the Mandovi.", p: ["Panaji"], a: ["Riverside walk", "Check-in"] },
      { t: "Fontainhas Walk", d: "Wander the yellows and blues of the Latin quarter with a local storyteller.", p: ["Fontainhas", "Latin quarter"], a: ["Heritage walk", "Café stops"] },
      { t: "Old Goa & Divar", d: "Visit the grand churches of Old Goa and ferry across to sleepy Divar island.", p: ["Old Goa", "Divar Island"], a: ["Churches visit", "Ferry crossing"] },
      { t: "Departure", d: "One last breakfast among the heritage walls.", p: ["Panaji"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Guided walks"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Museum tickets", "Travel insurance"],
  },
  {
    destinationName: "Goa",
    imageKey: "goa_dudhsagar",
    title: "Dudhsagar Falls Waterside",
    description:
      "A monsoon-fed giant deep in the forest, with spice farms, jungle rivers, and the roar of Dudhsagar.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 16499,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Mollem Riverside Lodge", description: "A forest-edge lodge close to the sanctuary gates." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private vehicle plus jeep safari to the falls." },
    activities: { included: true, description: "Jeep safari, spice farm visits, and sanctuary walks." },
    days: [
      { t: "Arrive in Goa", d: "Travel inward from the coast to the forest lodges beyond Mollem.", p: ["Goa", "Mollem"], a: ["Scenic transfer", "Check-in"] },
      { t: "Dudhsagar Safari", d: "Ride the river bed by jeep to the base of the four-tier falls.", p: ["Dudhsagar Falls"], a: ["Jeep safari", "Falls viewpoint"] },
      { t: "Spice & Temple", d: "Walk through a working spice plantation and visit the ancient Tambdi Surla temple.", p: ["Spice Farm", "Tambdi Surla"], a: ["Spice farm tour", "Temple visit"] },
      { t: "Departure", d: "Leave the forest behind with breakfast packed and the falls still echoing.", p: ["Goa"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Private transportation", "Jeep safari", "Spice farm tour"],
    exclusions: ["Flights", "Personal expenses", "Sanctuary fees beyond included", "Travel insurance"],
  },
  {
    destinationName: "Himachal Pradesh",
    imageKey: "hp_kullu",
    title: "Kullu Valley Riversides",
    description:
      "Following the Beas through orchard country, wooden temples, and wide valley greens.",
    duration: { days: 5, nights: 4 },
    pricePerPerson: 18499,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Kullu Riverside Cottages", description: "Cottage stays overlooking the Beas river valley." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle through the valley." },
    activities: { included: true, description: "Riverside walks, castle visits, and park trails." },
    days: [
      { t: "Arrive in Kullu", d: "Arrive along the valley road and settle beside the river.", p: ["Kullu"], a: ["Valley drive", "Check-in"] },
      { t: "Beas Riverside", d: "Take the day along the water: gentle walks and optional river activities.", p: ["Beas River"], a: ["Riverside walk", "Optional rafting"] },
      { t: "Naggar", d: "Visit the old castle, art trails, and overlooks that watch the whole valley.", p: ["Naggar Castle", "Jagatsukh"], a: ["Castle visit", "Art trail"] },
      { t: "Great Himalayan Park", d: "Spend the day at the edges of the UNESCO park with forest trails.", p: ["Great Himalayan National Park"], a: ["Park trail", "Nature walk"] },
      { t: "Departure", d: "Travel onward after a valley breakfast.", p: ["Kullu"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Park entry"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Rafting fees", "Travel insurance"],
  },
  {
    destinationName: "Himachal Pradesh",
    imageKey: "hp_manali",
    title: "Old Manali Cafés & Forests",
    description:
      "Cedar groves, bridge-lit cafés, and temple mornings in the beloved upper lanes of Manali.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 15999,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Old Manali Boutique Stay", description: "Timber-and-stone lodge among the cafés of Old Manali." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle for arrival, departure, and day trips." },
    activities: { included: true, description: "Forest walks, temple visits, and café-hopping evenings." },
    days: [
      { t: "Arrive in Manali", d: "Cross the bridge into Old Manali and settle in with mountain views.", p: ["Manali", "Old Manali"], a: ["Check-in", "Café evening"] },
      { t: "Old Manali & Manu Temple", d: "Walk the lanes to the ridgetop temple and back through the cedar paths.", p: ["Manu Temple", "Old Manali"], a: ["Temple visit", "Town walk"] },
      { t: "Cedar Groves", d: "Wind through deodar forests to Hadimba and finish at the sulphur springs of Vashisht.", p: ["Hadimba Temple", "Vashisht"], a: ["Forest walk", "Springs visit"] },
      { t: "Departure", d: "Breakfast in the pines before your onward journey.", p: ["Manali"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Guided walks"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Adventure activities", "Travel insurance"],
  },
  {
    destinationName: "Himachal Pradesh",
    imageKey: "hp_kinnaur",
    title: "Kinnaur Apple Trail Journey",
    description:
      "Following the Sutlej and Baspa through apple country, cliff high-roads, and pine-fringed villages.",
    duration: { days: 6, nights: 5 },
    pricePerPerson: 27499,
    groupLimit: { hasLimit: true, maxGroupSize: 10 },
    accommodation: { included: true, name: "Kinnaur Mountain Guesthouses", description: "Family-run guesthouses along the Sutlej and Baspa routes." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private SUV with a mountain-route specialist driver." },
    activities: { included: true, description: "Village walks, orchard visits, and monastery stops." },
    days: [
      { t: "Shimla to Narkanda", d: "Climb from the ridge city through deodar forests to the orchard town of Narkanda.", p: ["Narkanda"], a: ["Scenic drive", "Ridge stroll"] },
      { t: "Into Baspa Valley", d: "Follow the switchbacks beside the Sutlej into the wide green folds of Sangla.", p: ["Sangla", "Baspa Valley"], a: ["Valley walk", "Riverside evening"] },
      { t: "Chitkul", d: "Reach the last inhabited village on the old trade road to Tibet.", p: ["Chitkul"], a: ["Village exploration", "Ancient temple visit"] },
      { t: "Kalpa & Kinner Kailash", d: "Continue through Choling to Kalpa with direct views of twin peak ranges.", p: ["Kalpa", "Kinner Kailash"], a: ["Viewpoint visit", "Monastery stop"] },
      { t: "Reckong Peo", d: "Spend the morning in the bazaar town before an easy descent evening.", p: ["Reckong Peo"], a: ["Bazaar visit", "Orchard walk"] },
      { t: "Departure", d: "Return road to Shimla with breakfast stops and big valley looks.", p: ["Shimla"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Private SUV", "Village walks", "Permits if required"],
    exclusions: ["Flights", "Personal expenses", "Travel insurance", "Emergency evacuation"],
  },
  {
    destinationName: "Meghalaya",
    imageKey: "mgh_rootbridge",
    title: "Nongriat Root Bridges Trek",
    description:
      "Down the thousand steps into the canyon, across living root bridges, and deep into the rainforest.",
    duration: { days: 5, nights: 4 },
    pricePerPerson: 22999,
    groupLimit: { hasLimit: true, maxGroupSize: 10 },
    accommodation: { included: true, name: "Shillong Hotel & Nongriat Homestay", description: "A city base plus a canyon homestay beside the living bridges." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private vehicle down to the trailhead with local guides." },
    activities: { included: true, description: "Guided canyon trek, bridge crossings, and waterfall swims." },
    days: [
      { t: "Guwahati to Shillong", d: "Roll through the pine ridges and settle into Shillong's hillside cafés.", p: ["Shillong"], a: ["Scenic drive", "Evening walk"] },
      { t: "Descend to Nongriat", d: "Trek the stone stairways deep to the double-decker living root bridge.", p: ["Nongriat", "Double-Decker Root Bridge"], a: ["Canyon trek", "Bridge crossing"] },
      { t: "Rainbow Falls", d: "Follow the gorge path for the long waterfall swim and back.", p: ["Rainbow Falls", "Nongriat"], a: ["Rainforest trek", "Swimming"] },
      { t: "Return & Cherrapunji", d: "Climb out the morning light and continue up to Cherrapunji's viewpoints.", p: ["Cherrapunji"], a: ["Return trek", "Viewpoint visit"] },
      { t: "Departure", d: "Return road to Guwahati with breakfast along the way.", p: ["Guwahati"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Private transportation", "Local trek guides", "Village fees"],
    exclusions: ["Flights", "Personal expenses", "Trek gear", "Travel insurance"],
  },
  {
    destinationName: "Meghalaya",
    imageKey: "mgh_dawki",
    title: "Dawki Crystal River Weekend",
    description:
      "Glassy Umngot waters, border-village boats, and the cleanest village in India beside it.",
    duration: { days: 3, nights: 2 },
    pricePerPerson: 13499,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Dawki Riverside Cottage", description: "A simple, scenic riverside base by the Umngot." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private vehicle for the weekend loop." },
    activities: { included: true, description: "Boating on the Umngot and village walks." },
    days: [
      { t: "Shillong to Dawki", d: "Descend into the gorge to find boats floating in air over glass-clear water.", p: ["Dawki", "Umngot River"], a: ["Boating", "Riverside evening"] },
      { t: "Mawlynnong", d: "Explore the famously tidy village, its sky-walk, and root bridges nearby.", p: ["Mawlynnong"], a: ["Village walk", "Sky-walk visit"] },
      { t: "Return", d: "A morning of quiet water before the climb back to Shillong or Guwahati.", p: ["Dawki"], a: ["Morning boat", "Transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Private transportation", "Boating"],
    exclusions: ["Flights", "Personal expenses", "Optional rides", "Travel insurance"],
  },
  {
    destinationName: "Meghalaya",
    imageKey: "mgh_7sisters",
    title: "Cherrapunji Waterfall Circuit",
    description:
      "Monsoon giants and plunge pools across the rain capital of India, from Kynrem to green gorge edges.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 17999,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Cherrapunji Cliffside Stay", description: "A comfortable stay with valley and cloud views." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle for the waterfall loop." },
    activities: { included: true, description: "Waterfall viewpoints, cave walks, and shower hikes." },
    days: [
      { t: "Guwahati to Shillong", d: "A gentle arrive and settle amid the pines of the hill capital.", p: ["Shillong"], a: ["Scenic drive", "Evening out"] },
      { t: "Nohkalikai Edge", d: "Watch India's tallest plunge waterfall drop through cloud and colour.", p: ["Nohkalikai Falls", "Cherrapunji"], a: ["Viewpoint visit", "Tea stop"] },
      { t: "Kynrem & Caves", d: "Track the giants inland and step through the limestone arches of Mawsmai.", p: ["Kynrem Falls", "Mawsmai Cave"], a: ["Waterfall circuit", "Cave walk"] },
      { t: "Departure", d: "Return to Guwahati after breakfast among the clouds.", p: ["Guwahati"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Entry fees"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Trek gear", "Travel insurance"],
  },
  {
    destinationName: "Rajasthan",
    imageKey: "raj_amber",
    title: "Jaipur Pink City Heritage",
    description:
      "Hilltop forts, honeycomb palaces, and bazaars of the rose-tinted capital of Rajasthan.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 17499,
    groupLimit: { hasLimit: true, maxGroupSize: 14 },
    accommodation: { included: true, name: "Jaipur Heritage Haveli", description: "A restored haveli stay in the old city's embrace." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private air-conditioned vehicle in and around the city." },
    activities: { included: true, description: "Guided fort and palace visits." },
    days: [
      { t: "Arrive in Jaipur", d: "Settle in and take an evening stroll through the glowing bazaars of the old city.", p: ["Jaipur"], a: ["Bazaar walk", "Check-in"] },
      { t: "Amber Fort", d: "Walk the ramparts of the great hill fort and gaze at Jal Mahal on the descent.", p: ["Amber Fort", "Jal Mahal"], a: ["Fort visit", "Lake stop"] },
      { t: "Palaces & Bazaars", d: "See the honeycombed Hawa Mahal, the City Palace, and craft quarters of the Pink City.", p: ["Hawa Mahal", "City Palace"], a: ["Palace tour", "Artisan bazaars"] },
      { t: "Departure", d: "A last Rajasthani breakfast and onward transfer.", p: ["Jaipur"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Fort entries"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Optional activities", "Travel insurance"],
  },
  {
    destinationName: "Rajasthan",
    imageKey: "raj_udaipur",
    title: "Udaipur Lakes & Palaces",
    description:
      "White palaces mirrored in Lake Pichola, garden nooks, and sunsets over the Aravalli ridges.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 19999,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Lakeview Udaipur Hotel", description: "A comfortable stay with rooftops over the lake." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle and a city-orientation boat ride." },
    activities: { included: true, description: "Palace visits, a Lake Pichola boat ride, and high sunset points." },
    days: [
      { t: "Arrive in Udaipur", d: "Arrive to the city of lakes and take an easy waterfront dinner.", p: ["Udaipur"], a: ["Check-in", "Waterfront evening"] },
      { t: "City Palace & Pichola", d: "Tour the lake palace complex and glide out across the water by boat.", p: ["City Palace", "Lake Pichola"], a: ["Palace tour", "Boat ride"] },
      { t: "Gardens & Sajjangarh", d: "Visit Saheliyon ki Bari and aim for the monsoon palace's golden hour.", p: ["Saheliyon Ki Bari", "Sajjangarh"], a: ["Garden walk", "Sunset drive"] },
      { t: "Departure", d: "One final lake view with breakfast in hand.", p: ["Udaipur"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Selected dinners", "Private transportation", "Boat ride"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Optional extras", "Travel insurance"],
  },
  {
    destinationName: "Rajasthan",
    imageKey: "raj_jaisalmer",
    title: "Jaisalmer Dunes Camp",
    description:
      "Golden fort lanes, carved havelis, and a night under desert stars at the Sam sand dunes.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 17999,
    groupLimit: { hasLimit: true, maxGroupSize: 14 },
    accommodation: { included: true, name: "Jaisalmer Fort Hotel & Dune Camp", description: "Intra-walls hotel plus a classic desert camp stay." },
    meals: { breakfast: true, lunch: false, dinner: true },
    transportation: { included: true, description: "Private vehicle and dune transfers." },
    activities: { included: true, description: "Camel ride, folk music evening, and fort walks." },
    days: [
      { t: "Arrive in Jaisalmer", d: "Enter the living golden fort and wander its winding interior lanes.", p: ["Jaisalmer Fort"], a: ["Fort walk", "Sunset rooftop"] },
      { t: "Havelis & Gadisar", d: "Trace the merchants' mansions and mirror-still lake of the old city.", p: ["Patwon Ki Haveli", "Gadisar Lake"], a: ["Haveli visit", "Lakeside walk"] },
      { t: "Sam Sand Dunes", d: "Ride camels to a ridge for sunset and sleep to folk songs in desert camp rooms.", p: ["Sam Sand Dunes"], a: ["Camel ride", "Folk evening"] },
      { t: "Departure", d: "Return through the dunes' morning quiet to your onward transfer.", p: ["Jaisalmer"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "Daily breakfast", "Dinner at camp", "Private transportation", "Camel ride"],
    exclusions: ["Flights", "Lunches", "Personal expenses", "Optional desert sports", "Travel insurance"],
  },
  {
    destinationName: "Rishikesh",
    imageKey: "rsh_rafting",
    title: "Ganga Rapids Adventure",
    description:
      "Grade-III whitewater days, suspension-bridge sunsets, and cold-water mornings on the young Ganga.",
    duration: { days: 4, nights: 3 },
    pricePerPerson: 14499,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Riverside Adventure Camp", description: "A riverside camp above the rafting stretch." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private vehicle and raft shuttles." },
    activities: { included: true, description: "Whitewater rafting with certified guides and safety kayaks." },
    days: [
      { t: "Arrive in Rishikesh", d: "Settle into the camp and acclimatize along the shore.", p: ["Rishikesh"], a: ["Camp check-in", "Evening at the river"] },
      { t: "Kaudiyala to Shivpuri", d: "Run the big rapids of the upper stretch, three hours of pure whitewater.", p: ["Kaudiyala", "Shivpuri"], a: ["Rafting", "Rapid briefing"] },
      { t: "Float & Rishikesh", d: "Gentler waters to town, then the suspension bridges and ghats of Rishikesh.", p: ["Lakshman Jhula", "Rishikesh"], a: ["Float section", "Town walk"] },
      { t: "Departure", d: "Breakfast in the riverside morning haze and onward transfer.", p: ["Rishikesh"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Rafting with gear", "Private transportation", "Certified guides"],
    exclusions: ["Flights", "Personal expenses", "Extreme sports beyond included", "Travel insurance"],
  },
  {
    destinationName: "Rishikesh",
    imageKey: "rsh_ghat",
    title: "Rishikesh Ashram Slow Days",
    description:
      "Morning yoga, Ganga aarti evenings, slow riverside days, and sunrise from Kunjapuri temple.",
    duration: { days: 5, nights: 4 },
    pricePerPerson: 16499,
    groupLimit: { hasLimit: true, maxGroupSize: 12 },
    accommodation: { included: true, name: "Riverside Wellness Stay", description: "A calm ashram-style stay with river views and a yoga shala." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private vehicle for sights and temple drives." },
    activities: { included: true, description: "Daily yoga, aarti evenings, temple morning drive." },
    days: [
      { t: "Arrive in Rishikesh", d: "Settle in with a slow first walk along the ghats.", p: ["Rishikesh", "Triveni Ghat"], a: ["Check-in", "Ghat walk"] },
      { t: "Yoga & Aarti", d: "Sunrise practice, a lazy afternoon, and the famous lamp ceremony at dusk.", p: ["Triveni Ghat", "Swarg Ashram"], a: ["Yoga session", "Ganga aarti"] },
      { t: "Caves & Forest", d: "Visit the Vashishtha cave and walk forest trails between temples.", p: ["Vashishtha Gufa", "Neelkanth Mahadev Temple"], a: ["Cave visit", "Forest walk"] },
      { t: "Kunjapuri Sunrise", d: "Drive before dawn to the ridge temple for a sun-up straight out of paintings.", p: ["Kunjapuri Temple"], a: ["Sunrise viewpoint", "Village stops"] },
      { t: "Departure", d: "A final riverside breakfast and onward transfer.", p: ["Rishikesh"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Daily yoga", "Private transportation", "Aarti experience"],
    exclusions: ["Flights", "Personal expenses", "Spa therapies", "Travel insurance"],
  },
  {
    destinationName: "Rishikesh",
    imageKey: "rsh_valley",
    title: "Valley of Flowers Trekcamp",
    description:
      "The UNESCO bloom valley and the lakes of Hemkund, on a classic Himalayan trek with warm basecamp nights.",
    duration: { days: 6, nights: 5 },
    pricePerPerson: 28999,
    groupLimit: { hasLimit: true, maxGroupSize: 10 },
    accommodation: { included: true, name: "Joshimath Hotel & Ghangaria Camps", description: "A valley-town hotel plus mountain camp nights at Ghangaria." },
    meals: { breakfast: true, lunch: true, dinner: true },
    transportation: { included: true, description: "Private vehicle to the trailhead with guided trek." },
    activities: { included: true, description: "Guided alpine trek with naturalist notes along the trail." },
    days: [
      { t: "Rishikesh to Joshimath", d: "Follow the Alaknanda valley up through the deep gorges to Joshimath.", p: ["Joshimath"], a: ["Scenic drive", "Valley stops"] },
      { t: "Govindghat to Ghangaria", d: "Trek in through pine and birch to the basecamp of the high valley trails.", p: ["Govindghat", "Ghangaria"], a: ["Trek-in", "Camp evening"] },
      { t: "Valley of Flowers", d: "The main day in the bloom valley itself, meadows to the glacial amphitheatre.", p: ["Valley of Flowers"], a: ["Alpine trek", "Wildlife spotting"] },
      { t: "Hemkund Sahib", d: "The steady climb to the glacial lake at 4,632 metres (optional for fast trekkers).", p: ["Hemkund Sahib"], a: ["High lake trek", "Gurudwara visit"] },
      { t: "Return to Joshimath", d: "Descend to the road and onward to the valley town.", p: ["Joshimath"], a: ["Return trek", "Hot meal"] },
      { t: "Departure", d: "The long road home through Rishikesh with valley memories.", p: ["Rishikesh"], a: ["Breakfast", "Transfer"] },
    ],
    inclusions: ["Accommodation", "All meals", "Trek permits and entry", "Certified trek guides", "Round-trip transport"],
    exclusions: ["Flights", "Personal expenses", "Porter services", "Travel insurance", "Emergency evacuation"],
  },
];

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

function buildItinerary(days) {
  return days.map((day, index) => ({
    day: index + 1,
    title: day.t,
    description: day.d,
    places: day.p,
    activities: day.a,
  }));
}

async function verifyImageUrl(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "HubsafariSeed/1.0" },
  });

  const contentType =
    response.headers.get("content-type") || "";

  if (response.status !== 200) {
    throw new Error(
      `Image verify failed (${response.status}): ${url}`
    );
  }

  if (!contentType.startsWith("image/")) {
    throw new Error(
      `Not an image (${contentType}): ${url}`
    );
  }
}

async function seedExpandedSampleData() {
  try {
    await mongoose.connect(
      process.env.MONGO_URI
    );

    console.log("MongoDB Connected");

    // --------------------------------------------------
    // Verify all image URLs BEFORE writing anything
    // --------------------------------------------------

    const uniqueUrls = [
      ...new Set(
        Object.values(PACK_IMAGES)
      ),
    ];

    console.log(
      `Verifying ${uniqueUrls.length} image URLs...`
    );

    for (const url of uniqueUrls) {
      await verifyImageUrl(url);
    }

    console.log("All image URLs verified (HTTP 200, image/*).");

    // --------------------------------------------------
    // Destinations: upsert by name (additive)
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
        `✓ Destination: ${destination.name}`
      );
    }

    // --------------------------------------------------
    // Packages: upsert by title, per-package image
    // --------------------------------------------------

    const seededPackages = [];

    for (const packageData of samplePackages) {
      let destination = destinationMap.get(
        packageData.destinationName
      );

      if (!destination) {
        destination =
          await Destination.findOne({
            name: packageData.destinationName,
          });
      }

      if (!destination) {
        throw new Error(
          `Destination not found: ${packageData.destinationName}`
        );
      }

      const {
        destinationName,
        imageKey,
        days,
        ...packageFields
      } = packageData;

      const imageUrl = PACK_IMAGES[imageKey];

      if (!imageUrl) {
        throw new Error(
          `Image key missing: ${imageKey}`
        );
      }

      const tourPackage =
        await TourPackage.findOneAndUpdate(
          { title: packageFields.title },
          {
            $set: {
              ...packageFields,
              itinerary: buildItinerary(days),
              destination: destination._id,
              imageUrl,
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
        `✓ Package: ${tourPackage.title} → ${destination.name}`
      );
    }

    // --------------------------------------------------
    // Departures: 3 per NEW package (existing untouched)
    // --------------------------------------------------

    let departureCount = 0;

    for (const tourPackage of seededPackages) {
      await Departure.deleteMany({
        tourPackage: tourPackage._id,
        departureDate: { $gt: new Date() },
        bookedSeats: 0,
      });

      const departures =
        departureTemplates.map(
          (template) => {
            const departureDate =
              new Date();
            departureDate.setDate(
              departureDate.getDate() +
                template.daysFromNow
            );
            departureDate.setHours(
              9,
              0,
              0,
              0
            );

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

      await Departure.insertMany(departures);

      departureCount += departures.length;
    }

    console.log(
      `Done: ${destinationMap.size} new destinations · ${seededPackages.length} packages · ${departureCount} departures.`
    );

    await mongoose.disconnect();

    console.log("MongoDB Disconnected");
    process.exit(0);
  } catch (error) {
    console.error(
      "Expanded sample seeding failed:",
      error
    );

    await mongoose.disconnect().catch(() => {});

    process.exit(1);
  }
}

seedExpandedSampleData();
