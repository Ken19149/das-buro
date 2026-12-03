import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AuthUser } from "wasp/auth";
import {
  createCustomerByStaff,
  getAvailability,
  searchCustomers,
  staffCreateBooking,
  useQuery,
} from "wasp/client/operations";
import { Link } from "react-router";
import { routes } from "wasp/client/router";
import { DefaultLayout } from "../admin/layout/DefaultLayout";
import { Breadcrumb } from "../admin/layout/Breadcrumb";
import { BoatForm } from "../boats/BoatForm";
import { DayRow } from "../booking/BookPage";
import type { Period } from "../booking/engine";
import { MonthCalendar } from "../booking/MonthCalendar";
import {
  bookingErrorText,
  existingBookingParams,
  formatDay,
  formatKroner,
  formatMinutes,
} from "../booking/format";
import { addDays, type DateKey } from "../booking/time";
import { bigInputClass, ChoiceButton, Field } from "../client/components/Field";
import { Button } from "../client/components/ui/button";
import { useDebounce } from "../client/hooks/useDebounce";
import { fieldErrors, phoneSchema, withoutError } from "../onboarding/schemas";
import type { CustomerResult, StaffBookingDone } from "./operations";
import * as z from "zod";

type Done = StaffBookingDone;

/** /admin/book — book a crane time on behalf of a customer (phone bookings). */
export function StaffBookPage({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const [customer, setCustomer] = useState<CustomerResult | null>(null);
  const [boatId, setBoatId] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const reset = () => {
    setCustomer(null);
    setBoatId(null);
    setDone(null);
  };

  return (
    <DefaultLayout user={user} adminOnly>
      <Breadcrumb pageName={t("office.book.title")} />
      <div className="max-w-2xl">
        {done ? (
          <BookedSummary done={done} onAnother={reset} />
        ) : !customer ? (
          <CustomerStep
            onPick={(c) => {
              setCustomer(c);
              setBoatId(c.boats.length === 1 ? c.boats[0].id : null);
            }}
          />
        ) : (
          <>
            <Summary
              label={t("office.book.customer")}
              value={`${customer.name}${
                customer.phone ? ` · ${customer.phone}` : ""
              }`}
              onChange={reset}
            />
            {customer.boats.length === 0 && (
              <p className="text-lg">{t("office.book.noBoats")}</p>
            )}
            {!boatId ? (
              <section className="mb-6">
                <h2 className="mb-3 text-xl font-semibold">
                  {t("office.book.boat")}
                </h2>
                <div role="radiogroup" className="flex flex-col gap-3">
                  {customer.boats.map((b) => (
                    <ChoiceButton
                      key={b.id}
                      selected={false}
                      onClick={() => setBoatId(b.id)}
                    >
                      {b.name}
                    </ChoiceButton>
                  ))}
                </div>
              </section>
            ) : (
              <>
                {customer.boats.length > 1 && (
                  <Summary
                    label={t("office.book.boat")}
                    value={customer.boats.find((b) => b.id === boatId)!.name}
                    onChange={() => setBoatId(null)}
                  />
                )}
                <DayStep customer={customer} boatId={boatId} onDone={setDone} />
              </>
            )}
          </>
        )}
      </div>
    </DefaultLayout>
  );
}

/** Shown right after booking: everything to tell the customer on the phone. */
function BookedSummary({
  done,
  onAnother,
}: {
  done: Done;
  onAnother: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const rows: Array<[string, string]> = [
    [
      t("office.book.customer"),
      `${done.customerName}${
        done.customerPhone ? ` · ${done.customerPhone}` : ""
      }`,
    ],
    [t("booking.confirm.date"), formatDay(done.date, lang)],
  ];
  if (done.startMinutes !== null)
    rows.push(
      done.timeIsFinal
        ? [t("office.book.doneTime"), `kl. ${formatMinutes(done.startMinutes)}`]
        : [
            t("booking.confirm.expected"),
            t("booking.confirm.expectedValue", {
              time: formatMinutes(done.startMinutes),
            }),
          ],
    );
  rows.push(
    [t("booking.confirm.boat"), done.boatName],
    [t("booking.confirm.crane"), done.craneName],
    [
      t("booking.confirm.price"),
      done.priceOre > 0
        ? t("office.book.donePrice", {
            amount: formatKroner(done.priceOre, lang),
          })
        : t("office.book.free"),
    ],
  );
  return (
    <div className="flex flex-col gap-4">
      <div
        role="status"
        className="rounded-md border-2 border-green-600 bg-green-50 p-4 text-green-950"
      >
        <p className="mb-3 text-xl font-semibold">
          ✓ {t("office.book.doneTitle")}
        </p>
        <dl className="grid gap-x-4 gap-y-2 text-lg sm:grid-cols-[auto_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-semibold">{label}</dt>
              <dd className="mb-2 sm:mb-0">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-base">
          {done.emailedTo
            ? t("office.book.doneEmailed", { email: done.emailedTo })
            : t("office.book.doneNoEmail")}
        </p>
        {!done.timeIsFinal && (
          <p className="mt-2 text-base">{t("office.book.doneMayMove")}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" className="h-14 text-lg" onClick={onAnother}>
          {t("office.book.bookAnother")}
        </Button>
        <Link to={routes.AdminRoute.build({ search: { date: done.date } })}>
          <Button size="lg" variant="outline" className="h-14 text-lg">
            {t("office.book.seeDay")}
          </Button>
        </Link>
      </div>
    </div>
  );
}

function Summary({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="border-border mb-6 flex items-center justify-between gap-3 rounded-md border px-4 py-3">
      <div>
        <div className="text-muted-foreground text-sm">{label}</div>
        <div className="text-lg font-semibold">{value}</div>
      </div>
      <Button variant="outline" className="h-11" onClick={onChange}>
        {t("office.book.change")}
      </Button>
    </div>
  );
}

// --- Customer ----------------------------------------------------------------

function CustomerStep({ onPick }: { onPick: (c: CustomerResult) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const debounced = useDebounce(q, 300);
  const { data: results, isFetching } = useQuery(
    searchCustomers,
    { q: debounced ?? "" },
    { enabled: (debounced ?? "").trim().length >= 2 },
  );

  if (creating)
    return (
      <NewCustomerForm onCreated={onPick} onCancel={() => setCreating(false)} />
    );

  return (
    <section>
      <h2 className="mb-3 text-xl font-semibold">
        {t("office.book.findCustomer")}
      </h2>
      <input
        className={bigInputClass}
        placeholder={t("office.book.searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      <ul className="mt-4 flex flex-col gap-2">
        {results?.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onPick(c)}
              className="border-input hover:border-primary w-full rounded-md border-2 px-4 py-3 text-left"
            >
              <div className="text-lg font-semibold">{c.name}</div>
              <div className="text-muted-foreground text-base">
                {[
                  c.phone,
                  c.email,
                  c.memberNumber &&
                    `${t("office.book.memberNumber")} ${c.memberNumber}`,
                  !c.hasLogin && t("office.book.noLogin"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {c.boats.length > 0 && (
                <div className="text-base">
                  ⛵ {c.boats.map((b) => b.name).join(", ")}
                </div>
              )}
            </button>
          </li>
        ))}
      </ul>
      {(debounced ?? "").trim().length >= 2 &&
        !isFetching &&
        results?.length === 0 && (
          <p className="mt-3 text-lg">{t("office.book.noResults")}</p>
        )}
      <Button
        variant="outline"
        size="lg"
        className="mt-6 h-14 text-lg"
        onClick={() => setCreating(true)}
      >
        {t("office.book.newCustomer")}
      </Button>
    </section>
  );
}

const personSchema = z.object({
  fullName: z.string().trim().min(2, "validation.fullNameRequired"),
  phone: phoneSchema,
  email: z.union([
    z.literal(""),
    z.string().trim().pipe(z.email("validation.emailInvalid")),
  ]),
});

function NewCustomerForm({
  onCreated,
  onCancel,
}: {
  onCreated: (c: CustomerResult) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [memberNumber, setMemberNumber] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [errorKey, setErrorKey] = useState<string | null>(null);

  return (
    <section className="flex flex-col gap-8">
      <h2 className="text-xl font-semibold">
        {t("office.book.newCustomerTitle")}
      </h2>
      <Field
        id="nc-name"
        label={t("onboarding.profile.fullName")}
        error={errors.fullName}
      >
        <input
          id="nc-name"
          className={bigInputClass}
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            setErrors((x) => withoutError(x, "fullName"));
          }}
        />
      </Field>
      <Field
        id="nc-phone"
        label={t("onboarding.profile.phone")}
        error={errors.phone}
      >
        <input
          id="nc-phone"
          type="tel"
          className={bigInputClass}
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setErrors((x) => withoutError(x, "phone"));
          }}
        />
      </Field>
      <Field
        id="nc-email"
        label={t("office.book.email")}
        hint={t("office.book.emailHint")}
        error={errors.email}
        optional
      >
        <input
          id="nc-email"
          type="email"
          className={bigInputClass}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((x) => withoutError(x, "email"));
          }}
        />
      </Field>
      <Field id="nc-member" label={t("office.book.memberNumber")} optional>
        <input
          id="nc-member"
          inputMode="numeric"
          className={bigInputClass}
          value={memberNumber}
          onChange={(e) => setMemberNumber(e.target.value)}
        />
      </Field>
      <h3 className="text-lg font-semibold">{t("onboarding.boat.title")}</h3>
      {errorKey && (
        <p role="alert" className="text-destructive text-lg">
          {t(errorKey)}
        </p>
      )}
      <BoatForm
        submitLabel={t("office.book.createCustomer")}
        onSubmit={async (boat) => {
          const parsed = personSchema.safeParse({
            fullName,
            phone,
            email: email.trim(),
          });
          if (!parsed.success) {
            setErrors(fieldErrors(parsed.error));
            return;
          }
          setErrorKey(null);
          try {
            const c = await createCustomerByStaff({
              ...parsed.data,
              memberNumber: memberNumber.trim() || undefined,
              boat,
            });
            onCreated(c);
          } catch (err) {
            const code =
              (err as { data?: { code?: string } })?.data?.code ??
              (err as Error)?.message;
            setErrorKey(
              code === "MEMBER_NOT_FOUND" || code === "MEMBER_ALREADY_LINKED"
                ? `office.errors.${code}`
                : code === "EMAIL_TAKEN"
                  ? "office.userPage.emailTaken"
                  : "common.somethingWentWrong",
            );
          }
        }}
      />
      <Button
        variant="outline"
        size="lg"
        className="h-14 text-lg"
        onClick={onCancel}
      >
        {t("common.cancel")}
      </Button>
    </section>
  );
}

// --- Day & confirm -------------------------------------------------------------

function DayStep({
  customer,
  boatId,
  onDone,
}: {
  customer: CustomerResult;
  boatId: string;
  onDone: (d: Done) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [fromDate, setFromDate] = useState<DateKey | null>(null);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [selected, setSelected] = useState<{
    date: DateKey;
    period: Period;
  } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const availability = useQuery(getAvailability, {
    boatId,
    fromDate: fromDate ?? "1970-01-01",
    days: 14,
  });
  const data = availability.data;
  const existing = data?.existingBooking ?? null;
  const canPick = !!data?.crane && !existing;

  if (selected && data) {
    const day = data.days.find((d) => d.date === selected.date);
    const price = day?.priceOre ?? 0;
    const when = `${formatDay(selected.date, lang)}, ${t(
      `booking.periods.${selected.period}`,
    ).toLowerCase()}`;
    return (
      <section className="flex flex-col gap-6">
        <Summary
          label={t("booking.confirm.date")}
          value={when}
          onChange={() => setSelected(null)}
        />
        <p className="bg-muted rounded-md p-4 text-lg">
          {price > 0
            ? t("office.book.payAtOffice", {
                amount: formatKroner(price, lang),
              })
            : t("office.book.free")}
        </p>
        <Field id="staff-note" label={t("office.book.staffNote")} optional>
          <textarea
            id="staff-note"
            className={`${bigInputClass} h-24 py-3`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {errorText && (
          <p role="alert" className="text-destructive text-lg">
            {errorText}
          </p>
        )}
        <Button
          size="lg"
          className="h-16 text-lg"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErrorText(null);
            try {
              const res = await staffCreateBooking({
                customerId: customer.id,
                boatId,
                ...selected,
                staffNote: note || undefined,
              });
              onDone(res);
            } catch (err) {
              setErrorText(bookingErrorText(err, t, lang));
              setSelected(null);
              void availability.refetch();
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("office.book.confirm")}
        </Button>
      </section>
    );
  }

  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">
        {t("office.book.chooseDay")}
      </h2>
      {errorText && (
        <p role="alert" className="text-destructive mb-4 text-lg">
          {errorText}
        </p>
      )}
      {!data && <p className="text-lg">{t("common.loading")}</p>}
      {data && !data.crane && <p className="text-lg">{t("booking.noCrane")}</p>}
      {existing && (
        <div className="mb-4 rounded-md border-2 border-blue-700 bg-blue-50 p-4 text-lg text-blue-950">
          <p className="mb-3 font-medium">
            {t(
              "office.book.existing",
              existingBookingParams(existing, t, lang),
            )}
          </p>
          <Link
            to={routes.AdminRoute.build({ search: { date: existing.date } })}
          >
            <Button size="lg" className="h-14 text-lg">
              {t("office.book.seeDay")}
            </Button>
          </Link>
        </div>
      )}
      {canPick && (
        <div
          role="radiogroup"
          aria-label={t("booking.calendar.view")}
          className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3"
        >
          <ChoiceButton
            selected={view === "calendar"}
            onClick={() => setView("calendar")}
          >
            {t("booking.calendar.month")}
          </ChoiceButton>
          <ChoiceButton
            selected={view === "list"}
            onClick={() => setView("list")}
          >
            {t("booking.calendar.list")}
          </ChoiceButton>
        </div>
      )}
      {view === "calendar" && canPick && data && (
        <MonthCalendar
          boatId={boatId}
          today={data.today}
          horizonEnd={data.horizonEnd}
          isCurrent={() => false}
          onPick={(date, period) => setSelected({ date, period })}
        />
      )}
      {view === "list" && canPick && (
        <ul className="flex flex-col gap-4">
          {data?.days.map((day) => (
            <DayRow
              key={day.date}
              day={day}
              isCurrent={() => false}
              onPick={(period) => setSelected({ date: day.date, period })}
            />
          ))}
        </ul>
      )}
      {data && canPick && view === "list" && (
        <div className="mt-6 flex gap-3">
          {(fromDate ?? data.today) > data.today && (
            <Button
              variant="outline"
              size="lg"
              className="h-14 flex-1 text-lg"
              onClick={() => setFromDate(addDays(fromDate ?? data.today, -14))}
            >
              ← {t("booking.earlier")}
            </Button>
          )}
          <Button
            variant="outline"
            size="lg"
            className="h-14 flex-1 text-lg"
            onClick={() => setFromDate(addDays(fromDate ?? data.today, 14))}
          >
            {t("booking.later")} →
          </Button>
        </div>
      )}
    </section>
  );
}
