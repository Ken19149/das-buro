// Every text the system emails. Plain strings, so the office can correct them
// on the Texts page (keys get the prefix "email."). {{…}} is filled in when
// the email is sent. Blank lines between paragraphs are added by the code.

const da = {
  common: {
    greeting: "Hej {{name}}",
    signature: "Venlig hilsen\nHolbæk Marina",
    questionsPhone: "Spørgsmål? Ring til havnekontoret på {{phone}}.",
    questions: "Spørgsmål? Kontakt havnekontoret.",
    morning: "formiddag",
    afternoon: "eftermiddag",
    day: "Dag: {{date}} ({{period}})",
    crane: "Kran: {{crane}}",
    boat: "Båd: {{boat}}",
  },
  confirm: {
    subject: "Bekræftelse: kranbooking {{date}}",
    subjectChanged: "Ændret: kranbooking {{date}}",
    intro: "Tak for din booking. Her er de vigtigste oplysninger:",
    introChanged: "Din booking er flyttet. Her er den nye tid:",
    timeFinal: "Tid: kl. {{time}}",
    timeExpected: "Forventet tid: ca. kl. {{time}} eller lidt før",
    price: "Pris: {{price}}",
    free: "Gratis",
    freeLift: "Gratis (et af dine inkluderede kranløft)",
    payAtOffice: "{{price}} – betales på havnekontoret",
    noteFinal: "Tiden er endelig. Mød venligst op til tiden.",
    noteExpected:
      'Den endelige tid sender vi på e-mail {{hours}} timer før ({{deadline}}). Indtil da kan du ændre eller aflyse under "Mine bookinger".',
    link: "Se dine bookinger: {{link}}",
  },
  cancel: {
    subject: "Aflyst: kranbooking {{date}}",
    byOffice: "Havnekontoret har aflyst din kranbooking:",
    byCustomer: "Du har aflyst din kranbooking:",
    refunded:
      "Du får pengene tilbage på MobilePay. Det kan tage nogle dage, før de er på din konto.",
    notRefunded: "Betalingen refunderes ikke ved aflysning.",
    bookAgain: "Du kan booke en ny tid her: {{link}}",
  },
  time: {
    subject: "Din krantid: {{date}} kl. {{time}}",
    intro: "Din tid ved {{crane}} er nu fastlagt:",
    when: "{{date}} kl. {{time}}\nBåd: {{boat}}",
    note: "Mød venligst op til tiden. Kan du ikke komme, så ring til havnekontoret.",
  },
  invite: {
    subject: "Din konto til kranbooking hos Holbæk Marina",
    intro:
      "Havnekontoret har oprettet en konto til dig, så du kan se og booke krantider på nettet. Du logger ind med denne e-mail: {{email}}",
    link: "Vælg din adgangskode her (linket virker i 30 minutter):\n{{link}}",
    expired:
      'Er linket udløbet, så gå til {{loginUrl}}, tryk "Glemt din adgangskode?" og skriv din e-mail. Så får du et nyt link.',
    callPhone:
      "Du kan også bare ringe til havnekontoret, når du vil booke: {{phone}}",
    call: "Du kan også bare ringe til havnekontoret, når du vil booke.",
  },
  deleted: {
    subject: "Din konto hos Holbæk Marina er slettet",
    byCustomer: "Du har slettet din konto til kranbooking hos Holbæk Marina.",
    byOffice:
      "Havnekontoret har slettet din konto til kranbooking hos Holbæk Marina.",
    kept: "Dit login og din e-mail er fjernet, så du kan ikke længere logge ind. Bookinger, du har haft, gemmes i havnens regnskab.",
    again:
      "Vil du booke igen senere, kan du oprette en ny konto med samme e-mail.",
    notYouPhone: "Var det ikke dig, så kontakt havnekontoret på {{phone}}.",
    notYou: "Var det ikke dig, så kontakt havnekontoret.",
  },
  login: {
    time: "Tidspunkt: {{time}}",
    device: "Enhed: {{device}}",
    ip: "IP-adresse: {{ip}}",
    place: "Sted: {{place}}",
    approvalSubject: "Godkend dit login hos Holbæk Marina",
    approvalIntro:
      "Nogen er ved at logge ind på din medarbejderkonto til kranbookingen:",
    approvalYes:
      'Er det dig? Åbn linket og tryk "Ja, det er mig". Linket virker i {{minutes}} minutter, og du kan åbne det på en anden enhed, f.eks. din telefon:\n{{link}}',
    approvalNo:
      'Er det ikke dig, så åbn linket og tryk "Det var ikke mig". Så kender en anden din adgangskode: du bliver logget ud alle steder og kan vælge en ny.',
    noticeSubject: "Nyt login på din konto hos Holbæk Marina",
    noticeIntro: "Der er lige blevet logget ind på din konto til kranbooking:",
    noticeYes: "Var det dig, behøver du ikke gøre noget.",
    noticeNo:
      "Var det ikke dig, så åbn dette link. Så bliver du logget ud alle steder og kan vælge en ny adgangskode:\n{{link}}",
  },
  // These two are sent before we know the customer's language: Danish, with
  // one English line when English is switched on.
  verify: {
    subject: "Bekræft din e-mail – Holbæk Marina",
    intro: "Tak fordi du har oprettet en konto hos Holbæk Marina.",
    action:
      "Klik på knappen for at bekræfte din e-mail. Derefter kan du logge ind.",
    button: "Bekræft e-mail",
    english: "English: click the button to confirm your email address.",
  },
  reset: {
    subject: "Vælg ny adgangskode – Holbæk Marina",
    intro: "Du har bedt om at vælge en ny adgangskode.",
    action:
      "Klik på knappen for at vælge en ny. Har du ikke bedt om det, kan du se bort fra denne e-mail.",
    button: "Vælg ny adgangskode",
    english: "English: click the button to choose a new password.",
  },
  system: {
    appResetSubject: "Din godkendelses-app er nulstillet",
    appReset:
      '{{by}} har nulstillet godkendelses-appen på din konto. Indtil du sætter den op igen under "Min konto", godkender du hvert login via e-mail.',
    noticeSubject: "Ændring i bookingsystemet: {{what}}",
    notice: "{{who}} har ændret noget, som kun systemansvarlige kan ændre:",
    noticeWhat: "{{what}} ({{time}})",
    noticeCheck:
      'Var det ikke aftalt, så log ind og se "Historik", og kontakt {{who}}.',
    whatStripe: "Stripe-forbindelsen (betaling) er ændret",
    whatResend: "E-mail-forbindelsen er ændret",
    whatSender: "Afsenderen af e-mails er ændret til {{sender}}",
    whatRole: "{{user}} har fået rollen {{role}}",
    whatRemoved: "Medarbejderen {{user}} er fjernet",
    whatAppReset: "Godkendelses-appen for {{user}} er nulstillet",
    whatRestore: "Data er gendannet fra backuppen {{file}}",
    whatUpload: "En backup er lagt op: {{file}}",
    whatDownload: "Backuppen {{file}} er hentet ned",
    roleCUSTOMER: "Kunde",
    roleOPERATOR: "Kranfører",
    roleADMIN: "Kontor",
    roleOWNER: "Systemansvarlig",
  },
  button: {
    copyLink: "Virker knappen ikke? Kopiér dette link ind i din browser:",
  },
};

export type EmailTexts = typeof da;

const en: EmailTexts = {
  common: {
    greeting: "Hi {{name}}",
    signature: "Kind regards\nHolbæk Marina",
    questionsPhone: "Questions? Call the harbour office on {{phone}}.",
    questions: "Questions? Contact the harbour office.",
    morning: "morning",
    afternoon: "afternoon",
    day: "Day: {{date}} ({{period}})",
    crane: "Crane: {{crane}}",
    boat: "Boat: {{boat}}",
  },
  confirm: {
    subject: "Confirmation: crane booking {{date}}",
    subjectChanged: "Changed: crane booking {{date}}",
    intro: "Thank you for your booking. Here are the details:",
    introChanged: "Your booking has been moved. Here is the new time:",
    timeFinal: "Time: {{time}}",
    timeExpected: "Expected time: about {{time}} or a little earlier",
    price: "Price: {{price}}",
    free: "Free",
    freeLift: "Free (one of your included lifts)",
    payAtOffice: "{{price}} – paid at the harbour office",
    noteFinal: "This time is final. Please be there on time.",
    noteExpected:
      'We will email the final time {{hours}} hours before ({{deadline}}). Until then you can change or cancel under "My bookings".',
    link: "See your bookings: {{link}}",
  },
  cancel: {
    subject: "Cancelled: crane booking {{date}}",
    byOffice: "The harbour office has cancelled your crane booking:",
    byCustomer: "You have cancelled your crane booking:",
    refunded:
      "Your MobilePay payment will be refunded. It can take a few days to reach your account.",
    notRefunded: "Paid bookings are not refunded when cancelled.",
    bookAgain: "You can book a new time here: {{link}}",
  },
  time: {
    subject: "Your crane time: {{date}} at {{time}}",
    intro: "Your time at the {{crane}} is now fixed:",
    when: "{{date}} at {{time}}\nBoat: {{boat}}",
    note: "Please be there on time. If you can't come, call the harbour office.",
  },
  invite: {
    subject: "Your crane booking account at Holbæk Marina",
    intro:
      "The harbour office has created an account for you, so you can see and book crane times online. You log in with this email: {{email}}",
    link: "Choose your password here (the link works for 30 minutes):\n{{link}}",
    expired:
      'If the link has expired, go to {{loginUrl}}, press "Forgot your password?" and enter your email. You will get a new link.',
    callPhone:
      "You can also just call the harbour office when you want to book: {{phone}}",
    call: "You can also just call the harbour office when you want to book.",
  },
  deleted: {
    subject: "Your Holbæk Marina account has been deleted",
    byCustomer: "You have deleted your crane booking account at Holbæk Marina.",
    byOffice:
      "The harbour office has deleted your crane booking account at Holbæk Marina.",
    kept: "Your login and email have been removed, so you can no longer log in. Bookings you have had are kept for the harbour's records.",
    again:
      "If you want to book again later, you can create a new account with the same email.",
    notYouPhone:
      "If this wasn't you, please contact the harbour office on {{phone}}.",
    notYou: "If this wasn't you, please contact the harbour office.",
  },
  login: {
    time: "Time: {{time}}",
    device: "Device: {{device}}",
    ip: "IP address: {{ip}}",
    place: "Place: {{place}}",
    approvalSubject: "Approve your Holbæk Marina login",
    approvalIntro:
      "Someone is logging in to your staff account for crane booking:",
    approvalYes:
      'Is it you? Open the link and press "Yes, it\'s me". The link works for {{minutes}} minutes, and you can open it on another device, e.g. your phone:\n{{link}}',
    approvalNo:
      "If it isn't you, open the link and press \"It wasn't me\". Then someone else knows your password: you will be logged out everywhere and can choose a new one.",
    noticeSubject: "New login to your Holbæk Marina account",
    noticeIntro: "Someone just logged in to your crane booking account:",
    noticeYes: "If it was you, you don't need to do anything.",
    noticeNo:
      "If it wasn't you, open this link. You will be logged out everywhere and can choose a new password:\n{{link}}",
  },
  verify: {
    subject: "Confirm your email – Holbæk Marina",
    intro: "Thank you for creating an account at Holbæk Marina.",
    action: "Click the button to confirm your email. Then you can log in.",
    button: "Confirm email",
    english: "English: click the button to confirm your email address.",
  },
  reset: {
    subject: "Choose a new password – Holbæk Marina",
    intro: "You have asked to choose a new password.",
    action:
      "Click the button to choose a new one. If you didn't ask for it, you can ignore this email.",
    button: "Choose new password",
    english: "English: click the button to choose a new password.",
  },
  system: {
    appResetSubject: "Your authenticator app has been reset",
    appReset:
      '{{by}} has reset the authenticator app on your account. Until you set it up again under "My account", you approve each login by email.',
    noticeSubject: "Change in the booking system: {{what}}",
    notice:
      "{{who}} has changed something only system administrators can change:",
    noticeWhat: "{{what}} ({{time}})",
    noticeCheck:
      'If this wasn\'t agreed, log in, look at "History" and contact {{who}}.',
    whatStripe: "The Stripe connection (payments) was changed",
    whatResend: "The email connection was changed",
    whatSender: "The email sender was changed to {{sender}}",
    whatRole: "{{user}} was given the role {{role}}",
    whatRemoved: "The staff member {{user}} was removed",
    whatAppReset: "The authenticator app of {{user}} was reset",
    whatRestore: "Data was restored from the backup {{file}}",
    whatUpload: "A backup was uploaded: {{file}}",
    whatDownload: "The backup {{file}} was downloaded",
    roleCUSTOMER: "Customer",
    roleOPERATOR: "Crane operator",
    roleADMIN: "Office",
    roleOWNER: "System administrator",
  },
  button: {
    copyLink: "Doesn't the button work? Copy this link into your browser:",
  },
};

export const emailTexts = { da, en };
