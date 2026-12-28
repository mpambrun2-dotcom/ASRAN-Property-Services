export type CustomerType = "residential" | "business";

export type BookingStatus = "pending" | "confirmed" | "waitlist" | "expired" | "cancelled";

/** prebook = one cut in a pre-booking week at the $40 price; one-time = one regular week; prepaid = several regular cuts paid up front. */
export type BookingPlan = "prebook" | "one-time" | "prepaid";

export type BookedCut = {
  /** The week booked: the Monday of that week (YYYY-MM-DD). Customers book weeks, not days. */
  date: string;
  basePrice: number;
  /** "first" = $40 pre-booking cut, "prebook" = other pre-booking price, "regular" = $55 cut, "prepaid" = a cut already paid for (shows $0) */
  priceTier: "first" | "prebook" | "regular" | "prepaid";
  addonTotal: number;
  total: number;
  status?: "scheduled" | "done" | "missed" | "skipped";
  /** The day we come, set when the owner confirms that day's route (or a rain day slides it). */
  serviceDate?: string;
  /** When the "How did we do?" email was sent for this cut. */
  reviewAskedAt?: string;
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
  /** Yard size when booked (large yards cost more a cut and take 1.5 spots on a day). */
  yard?: "standard" | "large";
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
  /** What kind of booking this is (older bookings: treated as one-time). */
  plan?: BookingPlan;
  /** Cuts paid for but not booked into a week yet. The customer picks their weeks later. */
  credits?: number;
  /** Value of each prepaid cut (base + add-ons), for records. */
  creditValue?: number;
  /** Booked at the pre-booking price. */
  prebooked?: boolean;
  /** Paid for several cuts up front. */
  loyalty?: boolean;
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
  | "yard"
> & {
  plan: BookingPlan;
  credits: number;
  prebooked: boolean;
  loyalty: boolean;
  etransferEmail: string;
  holdHours: number;
  /** Paid and has prepaid cuts left. */
  canSchedule: boolean;
};
