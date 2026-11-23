import type { Translations } from "./en";

// Danish strings (default language). Drafted by the dev team: have a native
// speaker from the marina review the wording before launch.
export const da: Translations = {
  common: {
    continue: "Fortsæt",
    back: "Tilbage",
    save: "Gem",
    cancel: "Annuller",
    optional: "valgfrit",
    loading: "Indlæser…",
    somethingWentWrong: "Noget gik galt. Prøv venligst igen.",
    language: "Sprog",
  },
  nav: {
    home: "Forside",
    logIn: "Log ind",
    logOut: "Log ud",
    myAccount: "Min konto",
    harbourOffice: "Havnekontor",
  },
  landing: {
    title: "Holbæk Marina",
    subtitle: "Book en krantid",
    logIn: "Log ind",
    createAccount: "Opret konto",
    welcome: "Velkommen, {{name}}",
    bookCrane: "Book krantid",
    bookingComingSoon: "Booking åbner snart.",
  },
  onboarding: {
    stepOf: "Trin {{step}} af {{total}}",
    profile: {
      title: "Om dig",
      intro:
        "Vi skal bruge dit navn og telefonnummer, så havnekontoret kan kontakte dig.",
      fullName: "Fulde navn",
      phone: "Telefonnummer",
      phoneHint: "Så vi kan ringe til dig, hvis din tid ændres.",
    },
    boat: {
      title: "Din båd",
      intro:
        "Vi bruger oplysningerne til at vælge den rigtige kran til din båd.",
    },
    membership: {
      title: "Medlemskab",
      question: "Er du medlem af Holbæk Marina?",
      checking: "Tjekker medlemslisten…",
      linked: "Du er registreret som medlem nr. {{memberNumber}}.",
      yes: "Ja, jeg er medlem",
      no: "Nej, jeg er gæst",
      memberNumber: "Medlemsnummer",
      memberNumberHint:
        "Du kan finde det på dit medlemskort eller din faktura.",
      message: "Er der noget, vi skal vide?",
      messagePlaceholder: "F.eks. hvis du har skiftet e-mail",
      claimSent:
        "Tak! Havnekontoret bekræfter dit medlemskab. Indtil da gælder gæstepriser.",
      submitClaim: "Send til havnekontoret",
    },
    done: {
      title: "Du er klar",
      craneFor: "{{boat}} bliver løftet med den {{crane}}.",
      noCrane:
        "{{boat}} er for tung til vores kraner. Ring venligst til havnekontoret.",
      callOffice: "Ring til havnekontoret: {{phone}}",
      goToBooking: "Gå til booking",
    },
  },
  boatForm: {
    name: "Bådens navn",
    type: "Bådtype",
    types: { SAILBOAT: "Sejlbåd", MOTORBOAT: "Motorbåd", OTHER: "Andet" },
    length: "Længde (meter)",
    lengthHint: "F.eks. 8,5",
    weight: "Vægt",
    weightHint:
      "Vælg det nærmeste interval, hvis du ikke kender den præcise vægt.",
    weightRanges: {
      upTo1: "Under 1 ton",
      "1to2": "1–2 ton",
      "2to3": "2–3 ton",
      "3to5": "3–5 ton",
      "5to8": "5–8 ton",
      over8: "Over 8 ton",
    },
    exactWeightToggle: "Jeg kender den præcise vægt",
    exactWeight: "Præcis vægt (kg)",
    registrationNumber: "Registreringsnummer",
    errors: {
      nameRequired: "Skriv venligst bådens navn.",
      lengthInvalid: "Skriv længden i meter, f.eks. 8,5",
      weightRequired: "Vælg venligst en vægt.",
      exactWeightInvalid: "Skriv vægten i kg, f.eks. 2500",
    },
  },
  account: {
    title: "Min konto",
    details: "Mine oplysninger",
    name: "Navn",
    email: "E-mail",
    phone: "Telefon",
    membership: "Medlemskab",
    memberNo: "Medlem nr. {{memberNumber}}",
    memberInactive: "Medlem nr. {{memberNumber}} (inaktiv)",
    claimPending:
      "Venter på at havnekontoret bekræfter medlem nr. {{memberNumber}}",
    notMember: "Gæst (ikke medlem)",
    boats: "Mine både",
    noBoats: "Ingen både endnu.",
    addBoat: "Tilføj en båd",
    crane: "Kran: {{crane}}",
    noCrane: "For tung til vores kraner. Ring til havnekontoret.",
  },
  cranes: { SMALL: "lille kran", BIG: "store kran" },
  validation: {
    fullNameRequired: "Skriv venligst dit fulde navn.",
    phoneInvalid: "Skriv et telefonnummer, f.eks. 12 34 56 78",
    memberNumberRequired: "Skriv venligst dit medlemsnummer.",
  },
};
