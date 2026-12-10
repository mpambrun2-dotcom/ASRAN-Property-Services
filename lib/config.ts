import { DEFAULT_ZONES, type Zone } from "./zones";

// ASRAN Property Services - business configuration.
// Values in DEFAULT_SETTINGS can be changed from the owner dashboard (/admin) without rebuilding the site.

export const BUSINESS = {
  name: "ASRAN Property Services",
  owner: "Ray T.N. Pambrun Jr.",
  email: "ASRANproperty@hotmail.com",
  website: "asranlawn.com",
  serviceArea: "Onion Lake Cree Nation",
  timeZone: "America/Regina",
  // Saskatchewan does not observe daylight saving time, so the offset is fixed year-round.
  utcOffset: "-06:00",
};

export type Worker = {
  id: string;
  name: string;
  role: string;
  color: string;
  active: boolean;
};

// Each worker gets their own colour on the owner calendar. Cedrick is set up but inactive until he is added.
export const WORKERS: Worker[] = [
  { id: "ray", name: "Ray (ASRAN)", role: "Owner / operator - weekly cuts", color: "#d4a63a", active: true },
  { id: "cedrick", name: "Cedrick (CGC Landscaping)", role: "Dispatch partner - spring cleanup", color: "#2f8f9d", active: false },
];

export type Settings = {
  seasonYear: number;
  /** Opening day (YYYY-MM-DD). Until it is set, pre-booking prices stay in effect. */
  openingDay: string | null;
  /** Local time (America/Regina) when pre-booking prices end on opening day. */
  openingTime: string;
  /** First and last dates customers can request on the booking calendar. */
  calendarStart: string;
  calendarEnd: string;
  /** 0 = Sunday ... 6 = Saturday */
  operatingDays: number[];
  /** Maximum cuts that can be booked on any one day. */
  dailyCapacity: number;
  /** Pre-booking limit: number of homes that can pre-book week 1 at $40. */
  homeCap: number;
  /** How long an unpaid booking holds its spot. */
  holdHours: number;
  maxCutsPerBooking: number;
  etransferEmail: string;
  bookingOpen: boolean;
  /** Regular season ($55 weeks after week 1) is open for booking. Only the owner opens it. */
  regularOpen: boolean;
  regularOpenedAt: string | null;
  prices: {
    prebookResidentialFirst: number; // first cuts per house number before opening day
    prebookResidentialFirstCount: number; // how many cuts get the first-cut price
    prebookResidentialAfter: number;
    prebookBusiness: number;
    regularResidential: number;
    regularBusiness: number;
    addonTrim: number;
    addonBlow: number;
    /** Extra per cut for a large yard at the regular price (homes). Pre-booking stays the same for every yard. */
    largeYardExtra: number;
  };
  /** Dates closed for booking (holidays, ceremonies, equipment days). */
  blackoutDates: string[];
  /** Colour-coded service zones shown on the map. */
  zones: Zone[];
  /** Average minutes per home, trim and blow included (one person). */
  minutesPerHome: number;
  /** Days longer than this are flagged "long day" on the routes screen. Information only: days are limited by homes. */
  maxDayMinutes: number;
  /** Local time the day before when a day's route locks (America/Regina). */
  lockTime: string;
  /** Where each day starts and ends. */
  homeBase: [number, number];
};

export const DEFAULT_SETTINGS: Settings = {
  seasonYear: 2027,
  openingDay: null,
  openingTime: "07:00",
  calendarStart: "2027-05-03",
  calendarEnd: "2027-10-15",
  operatingDays: [1, 2, 3, 4, 5],
  dailyCapacity: 20,
  minutesPerHome: 32,
  maxDayMinutes: 720,
  lockTime: "06:00",
  homeBase: [53.645, -109.957], // Sesame Street area - set the exact spot in Settings
  homeCap: 100,
  holdHours: 6,
  maxCutsPerBooking: 24,
  etransferEmail: "ASRANproperty@hotmail.com",
  bookingOpen: true,
  regularOpen: false,
  regularOpenedAt: null,
  prices: {
    prebookResidentialFirst: 40,
    prebookResidentialFirstCount: 2,
    prebookResidentialAfter: 55,
    prebookBusiness: 60,
    regularResidential: 55,
    regularBusiness: 60,
    addonTrim: 5,
    addonBlow: 5,
    largeYardExtra: 10,
  },
  blackoutDates: [],
  zones: DEFAULT_ZONES,
};
