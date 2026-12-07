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
 * Creates settings, cranes, a weekly schedule, seasons, an imported member
 * list and a handful of test accounts. Crane limits and prices follow the
 * marina's website and tariff sheet 2026; opening hours are placeholders.
 * Real values are maintained in the admin UI (Prices and rules, Weekly
 * schedule, Cranes), not here.
 *
 * Test logins (password for all: DEV_PASSWORD):
 *   admin@marina.test     OWNER (system administrator)
 *   kontor@marina.test    ADMIN (harbour office)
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
      contactPhone: "+45 59 43 88 77",
      contactEmail: "kontor@holbækmarina.dk",
      contactAddress:
        "Holbæk Marina Dragerup Vig, Strandmøllevej 249, 4300 Holbæk",
    },
  });

  // --- Cranes (website + tariff 2026) ---------------------------------------
  // Yellow: < 8 t and max 3.75 m wide. Red: up to 35 t and max 4.65 m wide.
  const small = await prisma.crane.create({
    data: {
      name: "Gul kran",
      maxBoatWeightKg: 8000,
      maxBoatWidthCm: 375,
      nonResidentPriceOre: 200000,
      sortOrder: 1,
    },
  });
  const big = await prisma.crane.create({
    data: {
      name: "Rød kran",
      maxBoatWeightKg: 35000,
      maxBoatWidthCm: 465,
      nonResidentPriceOre: 300000,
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

  // --- Lifting seasons (website): launching and taking up -----------------
  await prisma.season.createMany({
    data: [
      {
        name: "Søsætning",
        startMonth: 4,
        startDay: 1,
        endMonth: 5,
        endDay: 31,
      },
      {
        name: "Optagning",
        startMonth: 10,
        startDay: 1,
        endMonth: 11,
        endDay: 30,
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
    role: "OWNER",
    fullName: "Anna Admin",
    phone: "+45 11 11 11 11",
  });
  await createTestUser("kontor@marina.test", {
    role: "ADMIN",
    fullName: "Karen Kontor",
    phone: "+45 44 44 44 44",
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
        model: "Bavaria 27",
        type: "SAILBOAT",
        lengthCm: 820,
        widthCm: 290,
        weightKg: 3000,
        registrationNumber: "DK-1234",
      },
      {
        ownerId: member.id,
        name: "Store Bjørn",
        model: "Nimbus 38",
        type: "MOTORBOAT",
        lengthCm: 1150,
        widthCm: 410, // too wide for the yellow crane → red
        weightKg: 8000,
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
      model: "Uttern 65",
      type: "MOTORBOAT",
      lengthCm: 650,
      widthCm: 250,
      weightKg: 3000,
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
    `Seeded cranes, schedule, seasons, ${
      memberRows.length + 1
    } members and 5 test users (password: ${DEV_PASSWORD}).`,
  );
}

async function createTestUser(
  email: string,
  fields: {
    role: "CUSTOMER" | "OPERATOR" | "ADMIN" | "OWNER";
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
