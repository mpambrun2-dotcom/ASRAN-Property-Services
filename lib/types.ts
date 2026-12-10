export type CustomerType = "residential" | "business";

export type BookingStatus = "pending" | "confirmed" | "waitlist" | "expired" | "cancelled";

export type BookedCut = {
  date: string; // YYYY-MM-DD
  basePrice: number;
  /** "first" = pre-booking first-cut price, "prebook" = other pre-booking price, "regular" = in-season price */
  priceTier: "first" | "prebook" | "regular";
  addonTotal: number;
  total: number;
  status?: "scheduled" | "done" | "missed" | "skipped";
  /** The day we come, once the customer has been told (Ray confirmed the day, or the evening/same-day email went out). */
  serviceDate?: string;
  /** Paid as part of a package (pre-booking's 2nd cut, or a prepaid loyalty cut): shows as $0. */
  prepaid?: boolean;
};

/**
 * prebook  = week 1 package: $80 for 2 cuts (cut 2 is prepaid, week picked later)
 * waitlist = paid $55 cut after pre-booking filled; placed in week 2+ when the regular season opens
 * regular  = $55 per cut; one cut, or several prepaid (loyalty)
 * business = $60 per cut, weeks chosen
 */
export type BookingKind = "prebook" | "waitlist" | "regular" | "business";

export type Booking = {
  code: string;
  createdAt: string;
  updatedAt: string;
  status: BookingStatus;
  holdExpiresAt: string | null;
  phase: "prebook" | "regular";
  kind?: BookingKind;
  /** Paid for several cuts up front (pre-booking package or prepaid regular cuts). */
  loyalty?: boolean;
  customerType: CustomerType;
  houseNumber: string; // normalized
  houseNumberDisplay: string;
  /** Colour zone the customer picked (see lib/zones.ts). */
  zoneId: string;
  area: string;
  directions: string;
  /** True if the person booking owns the home. */
  isHomeowner: boolean;
  homeownerName: string;
  /** Housing-map home the customer tapped (null if they placed a pin where no home was mapped). */
  homeId: string | null;
  lat: number | null;
  lng: number | null;
  dogs: boolean;
  access: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  addons: { trim: boolean; blow: boolean };
  cuts: BookedCut[];
  total: number;
  workerId: string;
  notes: string;
  adminNotes: string;
  paidAt: string | null;
  paymentNote: string;
  history: { at: string; event: string }[];
};

export type PublicBooking = Pick<
  Booking,
  | "code"
  | "status"
  | "holdExpiresAt"
  | "phase"
  | "kind"
  | "loyalty"
  | "customerType"
  | "houseNumberDisplay"
  | "zoneId"
  | "name"
  | "addons"
  | "cuts"
  | "total"
  | "createdAt"
> & { etransferEmail: string; holdHours: number };
