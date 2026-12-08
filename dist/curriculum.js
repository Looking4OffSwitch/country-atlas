const lessons = [
  ['Northern South America', 'Americas', 'From the Caribbean coast to the Andes and the Guianas.', 'COL VEN GUY SUR ECU PER BRA', [-64, -2]],
  ['Southern South America', 'Americas', 'Follow the Andes south and place the inland countries and Atlantic neighbors.', 'BOL CHL ARG PRY URY', [-63, -30]],
  ['North & Central America', 'Americas', 'Start with the continent’s three largest countries and follow the isthmus to Panama.', 'CAN USA MEX BLZ GTM SLV HND NIC CRI PAN', [-97, 32]],
  ['Northern Caribbean', 'Americas', 'Find the Bahamas, the Greater Antilles, and the northern Lesser Antilles.', 'BHS CUB JAM HTI DOM ATG KNA', [-73, 21]],
  ['Southern Caribbean', 'Americas', 'Work down the island chain from Dominica to Trinidad and Tobago.', 'DMA LCA VCT BRB GRD TTO', [-60, 13]],
  ['Northern Europe', 'Europe', 'Learn the Nordic countries, the Baltic states, and the islands to their west.', 'ISL NOR SWE FIN DNK EST LVA LTU GBR IRL', [11, 58]],
  ['Western Europe', 'Europe', 'Connect the North Sea coast, the Alps, and the small states between them.', 'FRA BEL NLD LUX DEU CHE AUT LIE MCO', [7, 47]],
  ['Southern Europe & the Mediterranean', 'Europe', 'Place the Iberian and Italian peninsulas, Greece, Cyprus, and the microstates.', 'PRT ESP AND ITA SMR VAT MLT GRC CYP', [13, 40]],
  ['Central & Eastern Europe', 'Europe', 'Trace the broad stretch from Poland to the Black Sea and Russia.', 'POL CZE SVK HUN UKR BLR MDA ROU RUS', [35, 50]],
  ['The Balkans', 'Europe', 'Use the Adriatic and Black Sea coasts to orient yourself in southeastern Europe.', 'SVN HRV BIH SRB MNE ALB MKD BGR', [20, 43]],
  ['Northern Africa & the Sahel', 'Africa', 'Follow the Mediterranean coast and the countries at the Sahara’s southern edge.', 'MAR DZA TUN LBY EGY SDN MRT MLI NER', [15, 25]],
  ['West Africa’s Atlantic Coast', 'Africa', 'Follow the coast from Senegal to Benin, and find Cabo Verde offshore.', 'SEN GMB GNB GIN SLE LBR CIV GHA TGO BEN CPV', [-11, 11]],
  ['From the Sahel to the Gulf of Guinea', 'Africa', 'Place the inland countries, then follow the coast around the Gulf of Guinea.', 'BFA NGA TCD CMR CAF GNQ STP GAB', [12, 8]],
  ['Central Africa & the Horn', 'Africa', 'Learn the two Congos, then locate the Horn of Africa and its neighbors.', 'COG COD AGO SSD ERI DJI ETH SOM KEN UGA', [31, 1]],
  ['Eastern & Southern Africa', 'Africa', 'Connect the Great Lakes and the Indian Ocean coast with southern Africa.', 'RWA BDI TZA MWI MOZ ZMB ZWE BWA NAM ZAF', [30, -17]],
  ['African Islands & Enclaves', 'Africa', 'Find the Indian Ocean island states and the two small states near South Africa.', 'LSO SWZ MDG COM SYC MUS', [43, -20]],
  ['The Caucasus & Western Asia', 'Asia', 'Learn the countries between the Black Sea, the Caspian Sea, and the eastern Mediterranean.', 'TUR GEO ARM AZE IRN IRQ SYR LBN ISR PSE', [43, 35]],
  ['Arabian Peninsula & Neighbors', 'Asia', 'Use the Red Sea and Persian Gulf to place the peninsula’s countries and Jordan.', 'JOR SAU YEM OMN ARE QAT BHR KWT', [48, 24]],
  ['Central Asia & Its Southern Neighbors', 'Asia', 'Distinguish the five Central Asian states, Afghanistan, and Pakistan.', 'KAZ UZB TKM KGZ TJK AFG PAK', [67, 38]],
  ['South & East Asia', 'Asia', 'Use the Himalayas, the Indian Ocean, and the western Pacific as anchors.', 'IND NPL BTN BGD LKA MDV CHN MNG PRK KOR JPN', [104, 28]],
  ['Southeast Asia', 'Asia', 'Place the mainland countries and the island states across the South China Sea.', 'MMR THA LAO KHM VNM MYS SGP BRN IDN TLS PHL', [114, 9]],
  ['Australia & the South Pacific', 'Oceania', 'Find Australia and New Zealand, then follow the islands east into the Pacific.', 'AUS NZL PNG SLB VUT FJI WSM TON', [163, -22]],
  ['Micronesia & the Central Pacific', 'Oceania', 'Distinguish the small island states across the western and central Pacific.', 'PLW FSM MHL NRU KIR TUV', [165, 4]],
].map(([title, region, description, codes, center], index) => ({
  day: index + 1,
  title,
  region,
  description,
  codes: codes.split(' '),
  center,
  kind: 'learn',
  minutes: 15,
}));

const reviewDays = [
  ['Americas & Oceania review', 'Americas + Oceania', 'Mix the Americas and Pacific islands in a single world-map round.', ['Americas', 'Oceania']],
  ['Europe review', 'Europe', 'Recall European countries from every part of the continent, including the microstates.', ['Europe']],
  ['Africa review', 'Africa', 'Mix the coasts, island states, and inland countries in one round.', ['Africa']],
  ['Asia review', 'Asia', 'Combine Central, Western, South, East, and Southeast Asia in one round.', ['Asia']],
  ['Countries you mix up', 'World', 'Practice easily confused neighbors and the countries you’ve missed most often.', []],
  ['World map rehearsal', 'World', 'Try a mixed set from every region in preparation for the final assessment.', []],
  ['The world map test', 'World', 'Find and name every country from memory. Each part can be paused and resumed.', []],
];

export const curriculum = [
  ...lessons,
  ...reviewDays.map(([title, region, description, regions], index) => ({
    day: 24 + index,
    title,
    region,
    description,
    codes: lessons.filter(lesson => regions.includes(lesson.region)).flatMap(lesson => lesson.codes),
    kind: index === 6 ? 'final' : 'review',
    minutes: index === 6 ? 50 : 20,
  })),
];

export const countryCodes = lessons.flatMap(lesson => lesson.codes);
export const lessonByCountry = Object.fromEntries(
  lessons.flatMap(lesson => lesson.codes.map(code => [code, lesson])),
);
export const confusionCodes = 'SVK SVN NER NGA COG COD GIN GNB GNQ GUY SUR LAO KHM BHR QAT LVA LTU DMA DOM MHL FSM PLW SMR VAT LSO SWZ'.split(' ');

export const geographicHints = {
  COL: 'Colombia is the northwest corner of South America, where the continent meets Panama.',
  VEN: 'Venezuela lies east of Colombia and west of Guyana, on the Caribbean coast.',
  GUY: 'Guyana lies between Venezuela and Suriname on the northeast coast of South America.',
  SUR: 'Suriname lies between Guyana and French Guiana, north of Brazil.',
  ECU: 'Ecuador sits on the Pacific coast between Colombia and Peru.',
  PER: 'Peru is on the Pacific coast south of Ecuador and north of Chile.',
  BRA: 'Brazil occupies much of eastern South America and borders every South American country except Chile and Ecuador.',
  BOL: 'Bolivia is landlocked, east of Peru and Chile and west of Brazil.',
  URY: 'Uruguay sits on the Atlantic between southern Brazil and Argentina.',
  PRY: 'Paraguay is landlocked between Bolivia, Brazil, and Argentina.',
  GMB: 'Senegal nearly surrounds The Gambia, which follows the Gambia River inland from the Atlantic.',
  NER: 'Niger is landlocked, directly north of coastal Nigeria.',
  NGA: 'Nigeria reaches the Gulf of Guinea directly south of Niger.',
  SVK: 'Slovakia is south of Poland and north of Hungary.',
  SVN: 'Slovenia shares a short stretch of the Adriatic coast with Italy and Croatia nearby.',
  DOM: 'The Dominican Republic occupies the eastern part of Hispaniola, beside Haiti.',
  DMA: 'Dominica is in the Lesser Antilles between Guadeloupe and Martinique.',
  COG: 'The Republic of the Congo lies mostly west of the Congo River and reaches the Atlantic.',
  COD: 'The Democratic Republic of the Congo is the larger of the two Congos. It extends east to the Great Lakes.',
  LSO: 'Lesotho is completely surrounded by South Africa.',
  SWZ: 'Eswatini lies between South Africa and Mozambique.',
  LVA: 'Latvia is the middle Baltic state, between Estonia and Lithuania.',
  LTU: 'Lithuania is the southernmost Baltic state, just north of Poland and Kaliningrad.',
  VAT: 'Vatican City is inside Rome, in central Italy.',
  SMR: 'San Marino is surrounded by Italy, close to the Adriatic coast.',
  BHR: 'Bahrain is an island country in the Persian Gulf, off Saudi Arabia’s eastern coast and west of Qatar.',
  QAT: 'Qatar is a peninsula extending north into the Persian Gulf from Saudi Arabia.',
};
