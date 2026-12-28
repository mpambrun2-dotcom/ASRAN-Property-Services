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
  /** Which set of offer rules the saved settings were written for (see mergeSettings). */
  offerVersion: number;
  /** First and last dates customers can request on the booking calendar. */
  calendarStart: string;
  calendarEnd: string;
  /** 0 = Sunday ... 6 = Saturday */
  operatingDays: number[];
  /** Maximum cuts that can be booked on any one day. */
  dailyCapacity: number;
  /** Pre-booking limit: number of cuts sold at the pre-booking price. */
  homeCap: number;
  /** How many weeks from the start of the season are sold at the pre-booking price. */
  prebookWeeks: number;
  /** How long an unpaid booking holds its spot. */
  holdHours: number;
  maxCutsPerBooking: number;
  etransferEmail: string;
  bookingOpen: boolean;
  prices: {
    prebookResidentialFirst: number; // standard home yard, pre-booking weeks
    prebookLargeYard: number; // large home yard, pre-booking weeks
    prebookBusiness: number;
    regularResidential: number;
    regularBusiness: number;
    addonTrim: number;
    addonBlow: number;
    /** Extra per cut for a large home yard at the regular price. */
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

export const OFFER_VERSION = 2;

export const DEFAULT_SETTINGS: Settings = {
  seasonYear: 2027,
  offerVersion: OFFER_VERSION,
  calendarStart: "2027-05-03",
  calendarEnd: "2027-10-15",
  operatingDays: [1, 2, 3, 4, 5],
  dailyCapacity: 20,
  minutesPerHome: 32,
  maxDayMinutes: 720,
  lockTime: "06:00",
  homeBase: [53.645, -109.957], // Sesame Street area - set the exact spot in Settings
  homeCap: 200,
  prebookWeeks: 2,
  holdHours: 6,
  maxCutsPerBooking: 24,
  etransferEmail: "ASRANproperty@hotmail.com",
  bookingOpen: true,
  prices: {
    prebookResidentialFirst: 40,
    prebookLargeYard: 65,
    prebookBusiness: 60,
    regularResidential: 55,
    regularBusiness: 60,
    addonTrim: 5,
    addonBlow: 5,
    largeYardExtra: 20,
  },
  blackoutDates: [],
  zones: DEFAULT_ZONES,
};
