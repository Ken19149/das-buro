import { fakerDA as faker } from "@faker-js/faker";
import type { PrismaClient } from "@prisma/client";
import {
  createProviderId,
  createUser,
  sanitizeAndSerializeProviderData,
} from "wasp/server/auth";

/**
 * Development seed: `wasp db seed`.
 *
 * Creates settings, cranes, a weekly schedule, seasons, prices, an imported
 * member list and a handful of test accounts. All numbers here (crane limits,
 * prices, season dates, opening hours) are PLACEHOLDERS until the marina
 * confirms the real values — they then get entered through the admin UI, not
 * here.
 *
 * Test logins (password for all: DEV_PASSWORD):
 *   admin@marina.test     ADMIN
 *   operator@marina.test  OPERATOR
 *   member@marina.test    CUSTOMER, linked to member no. 1001
 *   guest@marina.test     CUSTOMER, not a member
 *   pending@marina.test   CUSTOMER, membership claim waiting for approval
 */
const DEV_PASSWORD = "Marina1234!";

export async function seedDevData(prisma: PrismaClient) {
  if (await prisma.settings.findUnique({ where: { id: 1 } })) {
    console.log("Seed skipped: database already has settings.");
    return;
  }
  faker.seed(42);

  await prisma.settings.create({
    data: {
      id: 1,
      contactPhone: "+45 00 00 00 00",
      contactEmail: "havnekontor@example.dk",
    },
  });

  // --- Cranes: small < 3 t, big 3–8 t (per marina, to be confirmed). ---------
  // Length isn't a known constraint yet, so it is set high enough to not matter.
  const small = await prisma.crane.create({
    data: {
      name: "Lille kran",
      size: "SMALL",
      maxBoatWeightKg: 3000,
      maxBoatLengthCm: 2000,
      sortOrder: 1,
    },
  });
  const big = await prisma.crane.create({
    data: {
      name: "Stor kran",
      size: "BIG",
      maxBoatWeightKg: 8000,
      maxBoatLengthCm: 2000,
      sortOrder: 2,
    },
  });

  // --- Weekly schedule: Mon–Sat, 08:00–12:00 and 12:00–16:00, 30 min slots --
  for (const crane of [small, big]) {
    for (let weekday = 1; weekday <= 6; weekday++) {
      await prisma.scheduleTemplate.createMany({
        data: [
          {
            craneId: crane.id,
            weekday,
            period: "MORNING",
            startMinutes: 8 * 60,
            endMinutes: 12 * 60,
            slotMinutes: 30,
          },
          {
            craneId: crane.id,
            weekday,
            period: "AFTERNOON",
            startMinutes: 12 * 60,
            endMinutes: 16 * 60,
            slotMinutes: 30,
          },
        ],
      });
    }
  }

  await prisma.closure.create({
    data: { date: utcDate("2026-12-24"), reason: "Juleaften" },
  });

  // --- Seasons & prices (placeholders) --------------------------------------
  await prisma.season.createMany({
    data: [
      {
        name: "Vinter 2026/27",
        type: "OFF",
        startDate: utcDate("2026-11-01"),
        endDate: utcDate("2027-03-31"),
      },
      {
        name: "Sæson 2027",
        type: "MAIN",
        startDate: utcDate("2027-04-01"),
        endDate: utcDate("2027-10-31"),
      },
    ],
  });

  const dkk = (n: number) => n * 100;
  await prisma.price.createMany({
    data: [
      {
        seasonType: "MAIN",
        customerType: "MEMBER",
        craneSize: "SMALL",
        amountOre: 0,
      },
      {
        seasonType: "MAIN",
        customerType: "MEMBER",
        craneSize: "BIG",
        amountOre: 0,
      },
      {
        seasonType: "MAIN",
        customerType: "NON_MEMBER",
        craneSize: "SMALL",
        amountOre: dkk(600),
      },
      {
        seasonType: "MAIN",
        customerType: "NON_MEMBER",
        craneSize: "BIG",
        amountOre: dkk(900),
      },
      {
        seasonType: "OFF",
        customerType: "MEMBER",
        craneSize: "SMALL",
        amountOre: dkk(400),
      },
      {
        seasonType: "OFF",
        customerType: "MEMBER",
        craneSize: "BIG",
        amountOre: dkk(600),
      },
      {
        seasonType: "OFF",
        customerType: "NON_MEMBER",
        craneSize: "SMALL",
        amountOre: dkk(800),
      },
      {
        seasonType: "OFF",
        customerType: "NON_MEMBER",
        craneSize: "BIG",
        amountOre: dkk(1200),
      },
    ],
  });

  // --- Imported member list -------------------------------------------------
  const memberRows = Array.from({ length: 60 }, (_, i) => {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    return {
      memberNumber: String(1002 + i),
      fullName: `${firstName} ${lastName}`,
      email: faker.internet.email({ firstName, lastName }).toLowerCase(),
      phone: faker.phone.number(),
      status: i % 15 === 0 ? ("INACTIVE" as const) : ("ACTIVE" as const),
      importBatch: "dev-seed",
    };
  });
  await prisma.membership.createMany({ data: memberRows });

  // --- Test accounts --------------------------------------------------------
  await createTestUser("admin@marina.test", {
    role: "ADMIN",
    fullName: "Anna Admin",
    phone: "+45 11 11 11 11",
  });
  await createTestUser("operator@marina.test", {
    role: "OPERATOR",
    fullName: "Ole Operatør",
    phone: "+45 22 22 22 22",
  });

  const member = await createTestUser("member@marina.test", {
    role: "CUSTOMER",
    fullName: "Bent Bådejer",
    phone: "+45 33 33 33 33",
  });
  await prisma.membership.create({
    data: {
      memberNumber: "1001",
      fullName: "Bent Bådejer",
      email: "member@marina.test",
      status: "ACTIVE",
      importBatch: "dev-seed",
      userId: member.id,
      linkedAt: new Date(),
    },
  });
  await prisma.boat.createMany({
    data: [
      {
        ownerId: member.id,
        name: "Havfruen",
        type: "SAILBOAT",
        lengthCm: 820,
        weightKg: 2800,
        registrationNumber: "DK-1234",
      },
      {
        ownerId: member.id,
        name: "Store Bjørn",
        type: "MOTORBOAT",
        lengthCm: 1150,
        weightKg: 7000,
        weightIsEstimate: false,
      },
    ],
  });

  const guest = await createTestUser("guest@marina.test", {
    role: "CUSTOMER",
    fullName: "Gerda Gæst",
    phone: "+45 44 44 44 44",
  });
  await prisma.boat.create({
    data: {
      ownerId: guest.id,
      name: "Måge",
      type: "MOTORBOAT",
      lengthCm: 650,
      weightKg: 1500,
    },
  });

  const pending = await createTestUser("pending@marina.test", {
    role: "CUSTOMER",
    fullName: "Per Pending",
    phone: "+45 55 55 55 55",
  });
  await prisma.membershipClaim.create({
    data: {
      userId: pending.id,
      memberNumber: memberRows[3].memberNumber,
      message: "Jeg har ny e-mail siden sidste år.",
    },
  });

  console.log(
    `Seeded cranes, schedule, prices, ${
      memberRows.length + 1
    } members and 5 test users (password: ${DEV_PASSWORD}).`,
  );
}

async function createTestUser(
  email: string,
  fields: {
    role: "CUSTOMER" | "OPERATOR" | "ADMIN";
    fullName: string;
    phone: string;
  },
) {
  const providerData = await sanitizeAndSerializeProviderData<"email">({
    hashedPassword: DEV_PASSWORD,
    isEmailVerified: true,
    emailVerificationSentAt: null,
    passwordResetSentAt: null,
  });
  return createUser(createProviderId("email", email), providerData, {
    email,
    ...fields,
    onboardedAt: new Date(),
  });
}

/** A `@db.Date` value: midnight UTC of the given calendar date. */
function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}
