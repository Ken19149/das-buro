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
    bookingComingSoon: "Booking opens soon.",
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
