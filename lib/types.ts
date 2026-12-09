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
  /** The day we actually come, once that day's route is locked (may differ from `date`, the zone's usual day that week). */
  serviceDate?: string;
};

export type Booking = {
  code: string;
  createdAt: string;
  updatedAt: string;
  status: BookingStatus;
  holdExpiresAt: string | null;
  phase: "prebook" | "regular";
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
  | "customerType"
  | "houseNumberDisplay"
  | "zoneId"
  | "name"
  | "addons"
  | "cuts"
  | "total"
  | "createdAt"
> & { etransferEmail: string; holdHours: number };
