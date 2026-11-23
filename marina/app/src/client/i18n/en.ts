// English strings. This file is the source of truth for translation keys:
// `da.ts` must provide the same keys (TypeScript enforces it).
export const en = {
  common: {
    continue: "Continue",
    back: "Back",
    save: "Save",
    cancel: "Cancel",
    optional: "optional",
    loading: "Loading…",
    somethingWentWrong: "Something went wrong. Please try again.",
    language: "Language",
  },
  nav: {
    book: "Book",
    myBookings: "My bookings",
    home: "Home",
    logIn: "Log in",
    logOut: "Log out",
    myAccount: "My account",
    harbourOffice: "Harbour office",
  },
  landing: {
    title: "Holbæk Marina",
    subtitle: "Book a crane time",
    logIn: "Log in",
    createAccount: "Create account",
    welcome: "Welcome, {{name}}",
    bookCrane: "Book crane time",
  },
  onboarding: {
    stepOf: "Step {{step}} of {{total}}",
    profile: {
      title: "About you",
      intro:
        "We need your name and phone number so the harbour office can reach you.",
      fullName: "Full name",
      phone: "Phone number",
      phoneHint: "So we can call you if your time changes.",
    },
    boat: {
      title: "Your boat",
      intro: "We use this to choose the right crane for your boat.",
    },
    membership: {
      title: "Membership",
      question: "Are you a member of Holbæk Marina?",
      checking: "Checking the member list…",
      linked: "You are registered as member no. {{memberNumber}}.",
      yes: "Yes, I'm a member",
      no: "No, I'm a guest",
      memberNumber: "Member number",
      memberNumberHint: "You can find it on your membership card or invoice.",
      message: "Anything we should know?",
      messagePlaceholder: "E.g. if you have changed your email",
      claimSent:
        "Thanks! The harbour office will confirm your membership. Until then, guest prices apply.",
      submitClaim: "Send to the harbour office",
    },
    done: {
      title: "You're all set",
      craneFor: "{{boat}} will be lifted with the {{crane}}.",
      noCrane:
        "{{boat}} is too heavy for our cranes. Please call the harbour office.",
      callOffice: "Call the harbour office: {{phone}}",
      goToBooking: "Go to booking",
    },
  },
  boatForm: {
    name: "Boat name",
    type: "Type of boat",
    types: { SAILBOAT: "Sailboat", MOTORBOAT: "Motorboat", OTHER: "Other" },
    length: "Length (metres)",
    lengthHint: "E.g. 8.5",
    weight: "Weight",
    weightHint: "Choose the closest range if you don't know the exact weight.",
    weightRanges: {
      upTo1: "Under 1 tonne",
      "1to2": "1–2 tonnes",
      "2to3": "2–3 tonnes",
      "3to5": "3–5 tonnes",
      "5to8": "5–8 tonnes",
      over8: "Over 8 tonnes",
    },
    exactWeightToggle: "I know the exact weight",
    exactWeight: "Exact weight (kg)",
    registrationNumber: "Registration number",
    errors: {
      nameRequired: "Please enter the boat's name.",
      lengthInvalid: "Please enter the length in metres, e.g. 8.5",
      weightRequired: "Please choose a weight.",
      exactWeightInvalid: "Please enter the weight in kg, e.g. 2500",
    },
  },
  account: {
    title: "My account",
    details: "My details",
    name: "Name",
    email: "Email",
    phone: "Phone",
    membership: "Membership",
    memberNo: "Member no. {{memberNumber}}",
    memberInactive: "Member no. {{memberNumber}} (inactive)",
    claimPending:
      "Waiting for the harbour office to confirm member no. {{memberNumber}}",
    notMember: "Guest (not a member)",
    boats: "My boats",
    noBoats: "No boats yet.",
    addBoat: "Add a boat",
    crane: "Crane: {{crane}}",
    noCrane: "Too heavy for our cranes. Call the harbour office.",
  },
  booking: {
    title: "Book crane time",
    chooseBoat: "Which boat?",
    chooseDay: "Choose a day",
    dayIntro:
      "Choose morning or afternoon. Your exact time is sent by email {{hours}} hours before.",
    changingFrom: "You are moving your booking from {{date}}.",
    periods: { MORNING: "Morning", AFTERNOON: "Afternoon" },
    status: {
      AVAILABLE: "Available",
      FEW_LEFT: "Few places left",
      FULL: "Fully booked",
      CLOSED: "Closed",
      PAST: "Not possible",
    },
    closedDay: "closed",
    free: "Free",
    price: "{{amount}} kr.",
    earlier: "Earlier days",
    later: "Later days",
    noCrane:
      "Your boat is too heavy for our cranes. Please call the harbour office.",
    confirm: {
      title: "Check your booking",
      date: "Day",
      time: "Time",
      timeValue: "{{period}}, between {{start}} and {{end}}",
      boat: "Boat",
      crane: "Crane",
      price: "Price",
      timeInfo:
        "Your exact time is sent by email on {{date}}. Until then you can change or cancel the booking here.",
      timeInfoNow:
        "You get your exact time as soon as you have booked. Bookings this close to the day can no longer be changed online.",
      note: "Message to the harbour office",
      payButton: "Pay {{amount}} kr. with MobilePay",
      confirmButton: "Confirm booking",
      moveButton: "Move my booking here",
      chooseAnother: "Choose another day",
      redirecting: "Opening MobilePay…",
    },
    errors: {
      NO_CRANE:
        "Your boat is too heavy for our cranes. Please call the harbour office.",
      NOT_BOOKABLE:
        "That time can no longer be booked. Please choose another one.",
      FULL: "Sorry, it was just fully booked. Please choose another time.",
      ALREADY_BOOKED: "This boat is already booked at that time.",
      NO_PRICE: "Prices are not set up yet. Please call the harbour office.",
      TOO_LATE_TO_CHANGE:
        "It is too late to change this booking online. Please call the harbour office.",
      PRICE_DIFFERS:
        "The price is different on that day. Cancel your booking and book again, or call the harbour office.",
      HOLD_EXPIRED: "Your reservation timed out. Please book again.",
      PAYMENT_NOT_NEEDED: "This booking doesn't need payment.",
    },
  },
  myBookings: {
    title: "My bookings",
    none: "You have no upcoming bookings.",
    bookNew: "Book crane time",
    yourTime: "Your time: {{time}}",
    timePending: "Exact time sent by email on {{date}}",
    status: {
      CONFIRMED: "Confirmed",
      HELD: "Waiting for payment",
      COMPLETED: "Done",
      NO_SHOW: "Did not show up",
    },
    paid: "Paid {{amount}} kr.",
    refunded: "Refunded",
    free: "Free",
    payNow: "Pay now with MobilePay",
    payBefore: "Pay before {{time}}, otherwise the time is released.",
    change: "Change day",
    cancel: "Cancel booking",
    cancelTitle: "Cancel this booking?",
    cancelNoRefund: "Paid bookings are not refunded when you cancel.",
    cancelRefund: "You will get your money back.",
    cancelYes: "Yes, cancel it",
    cancelNo: "No, keep it",
    cannotChange:
      "Changes are no longer possible online. Please call the harbour office: {{phone}}",
    paidBanner:
      "Thank you! Your payment is received and the booking is confirmed.",
    waitingBanner: "Waiting for the payment confirmation…",
    unpaidBanner:
      "The payment was not completed. Your time is held for a short while, so you can pay below.",
    bookedBanner: "Your booking is confirmed.",
    cancelledBanner: "Your booking is cancelled.",
    refundedBanner:
      "Your booking is cancelled and your money is on its way back.",
    changedBanner: "Your booking has been moved.",
    earlier: "Earlier bookings",
  },
  cranes: { SMALL: "small crane", BIG: "big crane" },
  validation: {
    fullNameRequired: "Please enter your full name.",
    phoneInvalid: "Please enter a phone number, e.g. 12 34 56 78",
    memberNumberRequired: "Please enter your member number.",
  },
};

type DeepStringRecord<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringRecord<T[K]>;
};
export type Translations = DeepStringRecord<typeof en>;
